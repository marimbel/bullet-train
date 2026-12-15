// Bullet-Train API: research search, AI training planner, and a live-training relay for VELA.
// Deploy to Cloud Run (see README). All keys stay here, never in the browser.
import express from 'express';
import http from 'node:http';
import { WebSocketServer } from 'ws';
import Anthropic from '@anthropic-ai/sdk';
import { XMLParser } from 'fast-xml-parser';
import { timingSafeEqual } from 'node:crypto';

const {
  PORT = 8080,
  ANTHROPIC_API_KEY,
  PLAN_MODEL = 'claude-sonnet-5-5',      // quality planner
  FAST_MODEL = 'claude-haiku-5-5',       // cheap paper summaries
  S2_API_KEY = '',                       // optional, Semantic Scholar
  GITHUB_TOKEN = '',                     // optional, raises GitHub search limits
  HF_TOKEN = '',                         // optional, raises Hugging Face limits
  RELAY_KEY = '',                        // trainers must send this to publish; publishing is off until it is set
  ALLOWED_ORIGINS = 'http://localhost:5173,https://marimbel.github.io',
  PLANS_PER_HOUR = '20',                 // per IP, protects your API bill
  AI_CALLS_PER_DAY = '500',              // across all visitors: a hard ceiling on Claude spend
} = process.env;
if (!RELAY_KEY) console.warn('RELAY_KEY is not set: trainers cannot publish to the relay.');

const app = express();
app.set('trust proxy', 1); // Cloud Run sits behind one Google front end: use the real client IP for rate limits
app.disable('x-powered-by');
app.use(express.json({ limit: '200kb' }));
const origins = ALLOWED_ORIGINS.split(',').map((s) => s.trim());
app.use((req, res, next) => {
  const o = req.headers.origin;
  if (o && origins.includes(o)) {
    res.set('Access-Control-Allow-Origin', o);
    res.set('Vary', 'Origin');
    res.set('Access-Control-Allow-Headers', 'content-type');
  }
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ---------- Small TTL cache: repeated searches cost nothing and spare rate limits ----------
const cache = new Map();
async function cached(key, ttlMs, fn) {
  const hit = cache.get(key);
  if (hit && hit.until > Date.now()) return hit.value;
  const value = await fn();
  cache.set(key, { value, until: Date.now() + ttlMs });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return value;
}
const getJSON = async (url, headers = {}) => {
  const r = await fetch(url, { headers: { 'user-agent': 'Bullet-Train/1.0', ...headers } });
  if (!r.ok) throw new Error(`${new URL(url).host} ${r.status}`);
  return r.json();
};

// Semantic Scholar: keyed requests are limited to 1 per second, so queue them and retry once on 429.
let s2Next = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function s2JSON(url) {
  const headers = S2_API_KEY ? { 'x-api-key': S2_API_KEY } : {};
  for (let attempt = 0; attempt < 2; attempt++) {
    const wait = s2Next - Date.now();
    s2Next = Math.max(Date.now(), s2Next) + 1100;
    if (wait > 0) await sleep(wait);
    try { return await getJSON(url, headers); }
    catch (e) { if (!/ 429$/.test(e.message) || attempt) throw e; await sleep(1500); }
  }
}

// ---------- arXiv: one shared queue, at most one request every 3 seconds (arXiv terms) ----------
let arxivChain = Promise.resolve(), arxivLast = 0;
function arxivFetch(url) {
  const run = arxivChain.then(async () => {
    const wait = arxivLast + 3100 - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    arxivLast = Date.now();
    const r = await fetch(url, { headers: { 'user-agent': 'Bullet-Train/1.0 (research planner)' } });
    if (!r.ok) throw new Error(`arxiv ${r.status}`);
    return r.text();
  });
  arxivChain = run.catch(() => {});
  return run;
}
const xml = new XMLParser({ ignoreAttributes: false });
async function searchArxiv(q, { cat = '', sort = 'relevance', n = 10 } = {}) {
  const terms = q.split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}._-]/gu, '')).filter(Boolean).slice(0, 12)
    .map((w) => `all:${encodeURIComponent(w)}`).join('+AND+') || 'all:robot';
  const query = cat ? `(${terms})+AND+cat:${cat}` : terms;
  const url = `https://export.arxiv.org/api/query?search_query=${query}&sortBy=${sort === 'latest' ? 'submittedDate' : 'relevance'}&sortOrder=descending&max_results=${n}`;
  return cached(url, 3600e3, async () => {
    const feed = xml.parse(await arxivFetch(url)).feed;
    const entries = [].concat(feed.entry || []);
    return entries.map((e) => ({
      source: 'arXiv',
      id: String(e.id).split('/abs/')[1],
      title: String(e.title).replace(/\s+/g, ' ').trim(),
      summary: String(e.summary).replace(/\s+/g, ' ').trim().slice(0, 600),
      date: String(e.published).slice(0, 10),
      authors: [].concat(e.author || []).map((a) => a.name).slice(0, 4),
      url: String(e.id),
    }));
  });
}

async function searchS2(q, n = 10) {
  const url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(q)}&limit=${n}&fields=title,year,citationCount,url,abstract,externalIds`;
  return cached(url, 3600e3, async () => {
    const j = await s2JSON(url);
    return (j.data || []).map((p) => ({
      source: 'Semantic Scholar', title: p.title, date: String(p.year || ''),
      citations: p.citationCount, summary: (p.abstract || '').slice(0, 600),
      url: p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : p.url,
    }));
  });
}

const hfHeaders = () => (HF_TOKEN ? { authorization: `Bearer ${HF_TOKEN}` } : {});
async function searchHF(kind, q, n = 10) {
  const url = `https://huggingface.co/api/${kind}?search=${encodeURIComponent(q)}&sort=downloads&direction=-1&limit=${n}`;
  return cached(url, 1800e3, async () => (await getJSON(url, hfHeaders())).map((m) => ({
    source: kind === 'models' ? 'HF model' : 'HF dataset', title: m.id,
    downloads: m.downloads, likes: m.likes, date: String(m.lastModified || m.createdAt || '').slice(0, 10),
    tags: (m.tags || []).filter((t) => !t.includes(':')).slice(0, 6),
    license: (m.tags || []).find((t) => t.startsWith('license:'))?.slice(8) || '',
    url: `https://huggingface.co/${kind === 'datasets' ? 'datasets/' : ''}${m.id}`,
  })));
}

async function hfDailyPapers() {
  return cached('daily', 3600e3, async () => (await getJSON('https://huggingface.co/api/daily_papers', hfHeaders()))
    .slice(0, 15).map((d) => ({
      source: 'HF Daily Papers', title: d.paper?.title || d.title, date: String(d.publishedAt || '').slice(0, 10),
      upvotes: d.paper?.upvotes, summary: (d.paper?.summary || '').slice(0, 600),
      url: `https://arxiv.org/abs/${d.paper?.id}`,
    })));
}

async function searchGitHub(q, n = 8) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${n}`;
  return cached(url, 3600e3, async () => {
    const j = await getJSON(url, { accept: 'application/vnd.github+json', ...(GITHUB_TOKEN ? { authorization: `Bearer ${GITHUB_TOKEN}` } : {}) });
    return (j.items || []).map((r) => ({
      source: 'GitHub', title: r.full_name, summary: r.description || '', stars: r.stargazers_count,
      date: String(r.pushed_at).slice(0, 10), license: r.license?.spdx_id || '', url: r.html_url,
    }));
  });
}

const SOURCES = {
  arxiv: (q, o) => searchArxiv(q, o),
  arxiv_latest: (q, o) => searchArxiv(q, { ...o, sort: 'latest' }),
  s2: (q) => searchS2(q),
  hf_models: (q) => searchHF('models', q),
  hf_datasets: (q) => searchHF('datasets', q),
  hf_daily: () => hfDailyPapers(),
  github: (q) => searchGitHub(q),
};

// GET /api/search?q=vla+fine-tuning&sources=arxiv_latest,hf_models,hf_datasets,github&cat=cs.RO
app.get('/api/search', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 200).trim();
  if (!q) return res.status(400).json({ error: 'q is required' });
  const want = String(req.query.sources || 'arxiv_latest,s2,hf_models,hf_datasets,github').split(',').filter((s) => SOURCES[s]);
  const opts = { cat: String(req.query.cat || '').replace(/[^\w.-]/g, '') };
  const out = await Promise.all(want.map(async (s) => {
    try { return [s, { items: await SOURCES[s](q, opts) }]; } catch (e) { return [s, { items: [], error: e.message }]; }
  }));
  res.json(Object.fromEntries(out));
});



// GET /api/authors?q=Chelsea+Finn → Semantic Scholar author search with recent papers (for the Papers & authors index)
app.get('/api/authors', async (req, res) => {
  const q = String(req.query.q || '').slice(0, 100).trim();
  if (!q) return res.status(400).json({ error: 'q is required' });
  const url = `https://api.semanticscholar.org/graph/v1/author/search?query=${encodeURIComponent(q)}&limit=5&fields=name,affiliations,paperCount,citationCount,hIndex,papers.title,papers.year,papers.url,papers.externalIds`;
  try {
    const j = await cached(url, 86400e3, () => s2JSON(url));
    res.json({ items: (j.data || []).map((a) => ({
      name: a.name, affiliations: (a.affiliations || []).join(', '), paperCount: a.paperCount,
      citationCount: a.citationCount, hIndex: a.hIndex,
      papers: (a.papers || []).sort((x, y) => (y.year || 0) - (x.year || 0)).slice(0, 8).map((p) => ({
        title: p.title, year: p.year,
        url: p.externalIds?.ArXiv ? `https://arxiv.org/abs/${p.externalIds.ArXiv}` : p.url,
      })),
    })) });
  } catch (e) { res.status(502).json({ error: e.message }); }
});

// ---------- RAG news feed: GET /api/news?topic=robotics ----------
const NEWS_TOPICS = {
  ai: { q: 'large language model', cat: 'cs.LG', gh: 'llm' },
  robotics: { q: 'robot learning', cat: 'cs.RO', gh: 'robotics' },
  llm: { q: 'LLM', cat: 'cs.CL', gh: 'llm' },
  vision: { q: 'computer vision', cat: 'cs.CV', gh: 'computer-vision' },
  efficient: { q: 'inference efficiency quantization', cat: 'cs.LG', gh: 'inference' },
};
async function hnSearch(q, n = 8) {
  const since = Math.floor(Date.now() / 1000) - 14 * 86400;
  const url = `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(q)}&tags=story&numericFilters=created_at_i>${since},points>20&hitsPerPage=${n}`;
  return cached(url, 1800e3, async () => ((await getJSON(url)).hits || []).map((h) => ({
    source: 'Hacker News', title: h.title, date: String(h.created_at || '').slice(0, 10), points: h.points,
    url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
  })));
}
async function githubNew(topic, n = 8) {
  const since = new Date(Date.now() - 30 * 86400e3).toISOString().slice(0, 10);
  return searchGitHub(`topic:${topic} created:>${since}`, n);
}
app.get('/api/news', async (req, res) => {
  const t = NEWS_TOPICS[String(req.query.topic)] || NEWS_TOPICS.ai;
  const jobs = {
    hf_daily: () => hfDailyPapers(),
    arxiv_latest: () => searchArxiv(t.q, { cat: t.cat, sort: 'latest', n: 8 }),
    hn: () => hnSearch(t.q),
    github_new: () => githubNew(t.gh),
  };
  const out = await Promise.all(Object.entries(jobs).map(async ([k, fn]) => {
    try { return [k, { items: await fn() }]; } catch (e) { return [k, { items: [], error: e.message }]; }
  }));
  res.json(Object.fromEntries(out));
});

// ---------- AI planner (Claude), streamed as server-sent events ----------
const claude = ANTHROPIC_API_KEY ? new Anthropic({ apiKey: ANTHROPIC_API_KEY }) : null;
const SYSTEM = `You are Bullet-Train, an ML training architect for deep learning, LLMs, computer vision and robotics.
Given a use case, training data, desired outcome, deployment target and budget, plus retrieved papers, models,
datasets and repos, write a concrete training plan in Markdown with these sections:
## Approach  ## Base models  ## Data plan  ## Algorithm and losses (with formulas)  ## Hyperparameters (table)
## Compute and cost (show the FLOPs or GPU-hour arithmetic)  ## Evaluation  ## Risks  ## Sources
Rules: cite only items from the RETRIEVED list, by their URL; never invent papers, repos or numbers.
Say plainly when retrieved evidence is thin. Prefer the cheapest approach that can hit the target.`;

const hits = new Map();
let day = new Date().toISOString().slice(0, 10), dayCalls = 0;
function allowPlan(ip) {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== day) { day = today; dayCalls = 0; }
  if (dayCalls >= +AI_CALLS_PER_DAY) return false;
  const now = Date.now(), list = (hits.get(ip) || []).filter((t) => now - t < 3600e3);
  if (list.length >= +PLANS_PER_HOUR) return false;
  list.push(now); hits.set(ip, list); dayCalls++; return true;
}
setInterval(() => { // forget visitors with no calls in the last hour
  const now = Date.now();
  for (const [ip, list] of hits) if (!list.some((t) => now - t < 3600e3)) hits.delete(ip);
}, 600e3).unref();

app.post('/api/plan', async (req, res) => {
  if (!claude) return res.status(503).json({ error: 'ANTHROPIC_API_KEY not set' });
  if (!allowPlan(req.ip)) return res.status(429).json({ error: 'Hourly plan limit reached' });
  const { form = {}, query = '' } = req.body || {};
  const q = String(query || form.desc || '').slice(0, 200);
  const found = await Promise.all(['arxiv', 'arxiv_latest', 'hf_models', 'hf_datasets', 'github']
    .map((s) => SOURCES[s](q, {}).catch(() => [])));
  const retrieved = found.flat().slice(0, 40)
    .map((r) => `- [${r.source}] ${r.title} (${r.date || 'n.d.'}) ${r.url}${r.summary ? ' :: ' + r.summary.slice(0, 300) : ''}`).join('\n');

  res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  send({ type: 'sources', count: found.flat().length });
  try {
    const stream = claude.messages.stream({
      model: PLAN_MODEL,
      max_tokens: 4000,
      system: [{ type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `USE CASE\n${JSON.stringify(form, null, 2)}\n\nRETRIEVED\n${retrieved}` }],
    });
    stream.on('text', (t) => send({ type: 'text', t }));
    const final = await stream.finalMessage();
    send({ type: 'done', usage: final.usage });
  } catch (e) {
    send({ type: 'error', error: e.message });
  }
  res.end();
});

// POST /api/chat {messages:[{role,content}], context} → streamed reply; the page applies any ```build {...}``` block it ends with.
const CHAT_SYSTEM = `You are Bullet-Train's build assistant for deep learning, LLMs, vision and robots, including home training rigs
(GPUs, robot kits, cameras, controllers, edge boards). Answer in under 150 words, plainly, with concrete numbers from the context.
Weigh accuracy, speed, training method, training and inference hardware, and cost together; favor the cheapest path only when
the user asks for it or the build's pri is cost. Mention efficiency options (distillation, quantization, LoRA, MoE offloading
such as Colibrì) when they fit the goal.
Never invent products, prices, papers or results; say when something needs checking. When the user's message means the build
should change, end your reply with one fenced block: \`\`\`build {"field": value} \`\`\` (JSON on its own lines) containing only the
fields to change, using only the allowed values listed in the context. If nothing should change, add no block.`;
app.post('/api/chat', async (req, res) => {
  if (!claude) return res.status(503).json({ error: 'ANTHROPIC_API_KEY not set' });
  if (!allowPlan(req.ip)) return res.status(429).json({ error: 'Hourly limit reached' });
  const { messages = [], context = '' } = req.body || {};
  const msgs = messages.slice(-12)
    .filter((m) => ['user', 'assistant'].includes(m.role) && typeof m.content === 'string')
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (msgs.length && msgs[0].role !== 'user') msgs.shift();
  if (!msgs.length || msgs[msgs.length - 1].role !== 'user') return res.status(400).json({ error: 'last message must be from the user' });
  msgs[msgs.length - 1] = { role: 'user', content: `${String(context).slice(0, 6000)}\n\nUSER: ${msgs[msgs.length - 1].content}` };
  res.set({ 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
  const send = (o) => res.write(`data: ${JSON.stringify(o)}\n\n`);
  try {
    const stream = claude.messages.stream({
      model: process.env.CHAT_MODEL || PLAN_MODEL, max_tokens: 800,
      system: [{ type: 'text', text: CHAT_SYSTEM, cache_control: { type: 'ephemeral' } }],
      messages: msgs,
    });
    stream.on('text', (t) => send({ type: 'text', t }));
    const final = await stream.finalMessage();
    send({ type: 'done', usage: final.usage });
  } catch (e) { send({ type: 'error', error: e.message }); }
  res.end();
});

// POST /api/summarize {url,title,summary} → 3-line takeaway for a paper card, using the cheap model.
app.post('/api/summarize', async (req, res) => {
  if (!claude) return res.status(503).json({ error: 'ANTHROPIC_API_KEY not set' });
  if (!allowPlan(req.ip)) return res.status(429).json({ error: 'Hourly limit reached' });
  const title = String(req.body?.title || '').slice(0, 300), summary = String(req.body?.summary || '').slice(0, 3000);
  if (!title) return res.status(400).json({ error: 'title is required' });
  const key = 'sum:' + title;
  try {
    const text = await cached(key, 7 * 86400e3, async () => {
      const m = await claude.messages.create({
        model: FAST_MODEL, max_tokens: 200,
        messages: [{ role: 'user', content: `In 3 short bullets for an ML engineer: what this paper changes about training (method, loss, data, compute). Title: ${title}\nAbstract: ${summary}` }],
      });
      return m.content.map((c) => c.text || '').join('');
    });
    res.json({ text });
  } catch (e) { res.status(500).json({ error: e.message }); }
});

app.get('/healthz', (_, res) => res.send('ok'));
// Cloud Run's front end reserves some paths ending in "z", so /healthz can 404 there; /health always reaches the app
app.get('/health', (req, res) => (req.query.v !== undefined
  ? res.json({ ok: true, semanticScholarKey: Boolean(S2_API_KEY), huggingFaceToken: Boolean(HF_TOKEN), githubToken: Boolean(GITHUB_TOKEN) })
  : res.send('ok')));
// A plain page at the API's own address, so opening it in a browser shows that it is running
app.get('/', (_, res) => {
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Bullet-Train API</title>
<meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;background:#1a0f1f;color:#fff;font:16px/1.5 system-ui,sans-serif">
<main style="max-width:520px;padding:32px;text-align:center">
<h1 style="margin:0 0 8px;font-size:28px">Bullet-Train API is running</h1>
<p style="margin:0 0 20px;color:#c6b6d2">This server powers search, plans, chat, news and live training for the Bullet-Train app. There is nothing to use here directly.</p>
<a href="https://marimbel.github.io/bullet-train/" style="display:inline-block;padding:12px 20px;border-radius:10px;background:#c6f36b;color:#1a0f1f;font-weight:600;text-decoration:none">Open the app</a>
</main></body></html>`);
});

// ---------- Live training relay: trainer publishes, VELA and Bullet-Train subscribe ----------
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws/train', maxPayload: 16 * 1024 * 1024 });
const runs = new Map(); // run -> { subs:Set, hello, policy, rollout, metrics:[] }
const MAX_RUNS = 100, MAX_SUBS = 200, TYPES = new Set(['hello', 'metrics', 'policy', 'rollout']);
const runOf = (id) => {
  if (!runs.has(id)) { if (runs.size >= MAX_RUNS) return null; runs.set(id, { subs: new Set(), hello: null, policy: null, rollout: null, metrics: [] }); }
  return runs.get(id);
};
const keyOk = (k) => { // constant-time compare, so the key can't be guessed from response timing
  if (!RELAY_KEY || typeof k !== 'string') return false;
  const a = Buffer.from(k), b = Buffer.from(RELAY_KEY);
  return a.length === b.length && timingSafeEqual(a, b);
};
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  const name = u.searchParams.get('run') || 'default';
  if (!/^[\w.-]{1,64}$/.test(name)) return ws.close(4002, 'bad run name');
  const run = runOf(name);
  if (!run) return ws.close(4003, 'too many runs');
  if (u.searchParams.get('role') === 'pub') {
    // Prefer the x-relay-key header: query strings end up in request logs.
    if (!keyOk(req.headers['x-relay-key'] || u.searchParams.get('key'))) return ws.close(4001, 'bad key');
    ws.on('message', (raw) => {
      let m; try { m = JSON.parse(raw); } catch { return; }
      if (!m || !TYPES.has(m.type)) return;
      if (m.type === 'metrics') { run.metrics.push(m); if (run.metrics.length > 1000) run.metrics.shift(); }
      else if (['hello', 'policy', 'rollout'].includes(m.type)) run[m.type] = m;
      const s = raw.toString();
      for (const c of run.subs) if (c.readyState === 1) c.send(s);
    });
    return;
  }
  // Subscriber: catch up on the run so far, then receive live messages.
  if (run.subs.size >= MAX_SUBS) return ws.close(4004, 'run is full');
  run.subs.add(ws);
  if (run.hello) ws.send(JSON.stringify(run.hello));
  for (const m of run.metrics) ws.send(JSON.stringify(m));
  if (run.policy) ws.send(JSON.stringify(run.policy));
  if (run.rollout) ws.send(JSON.stringify(run.rollout));
  ws.on('close', () => run.subs.delete(ws));
});

server.listen(PORT, () => console.log(`Bullet-Train API on :${PORT}`));
