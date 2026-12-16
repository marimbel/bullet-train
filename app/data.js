// Every mode: dataset checker (Hugging Face, CSV/JSONL, image folders), share links, build diffs.
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;
const HFS='https://datasets-server.huggingface.co';
const pct=x=>(x*100).toFixed(x<.01&&x>0?2:1)+'%';
const nf=n=>n==null?'—':Number(n).toLocaleString();

// ---------- Hugging Face check ----------
async function j(u){const r=await fetch(u);if(!r.ok){let m='HTTP '+r.status;try{const e=await r.json();if(e.error)m=e.error}catch(x){}throw new Error(m)}return r.json()}
async function checkHF(id){id=id.trim().replace(/^https?:\/\/huggingface\.co\/datasets\//,'').replace(/\/$/,'');
  if(!/^[\w.-]+(\/[\w.-]+)?$/.test(id))throw new Error('Use the dataset id, like “lerobot/pusht” or “cifar10”.');
  const q='dataset='+encodeURIComponent(id),valid=await j(`${HFS}/is-valid?${q}`);
  if(!valid.preview&&!valid.viewer)throw new Error('The Hugging Face viewer is not available for this dataset (private, gated, or not processed yet).');
  const [sp,size]=await Promise.all([j(`${HFS}/splits?${q}`),j(`${HFS}/size?${q}`).catch(()=>null)]);
  const splits=sp.splits||[],cfg=(splits.find(s=>s.config==='default')||splits[0]||{}).config;
  const cs=splits.filter(s=>s.config===cfg),sizes={};for(const s of (size?.size?.splits||[]))if(s.config===cfg)sizes[s.split]=s.num_rows;
  const main=cs.find(s=>s.split==='train')||cs[0];let stats=null,first=null;
  if(main){const qq=`${q}&config=${encodeURIComponent(cfg)}&split=${encodeURIComponent(main.split)}`;
    [stats,first]=await Promise.all([valid.statistics?j(`${HFS}/statistics?${qq}`).catch(()=>null):null,j(`${HFS}/first-rows?${qq}`).catch(()=>null)])}
  return {id,cfg,configs:[...new Set(splits.map(s=>s.config))],splits:cs.map(s=>({split:s.split,rows:sizes[s.split]})),bytes:size?.size?.dataset?.num_bytes_original_files,stats,first,main:main&&main.split}}
function hfReport(r){const W=[],total=r.splits.reduce((s,x)=>s+(x.rows||0),0),train=(r.splits.find(s=>s.split==='train')||{}).rows;
  const hasTest=r.splits.some(s=>/test|valid|val|eval/.test(s.split));if(!hasTest)W.push(['mid','No validation or test split','Hold out 10–20% yourself, split by recording session or source, not by row, to avoid leakage.']);
  const cols=r.stats?.statistics||[];const feats=r.first?.features||[];
  for(const c of cols){const s=c.column_statistics||{};if(s.nan_proportion>.05)W.push(['mid',`${c.column_name}: ${pct(s.nan_proportion)} missing`,'Drop, impute, or check how the data was collected.']);
    if((c.column_type==='class_label'||c.column_type==='string_label')&&s.frequencies){const f=Object.values(s.frequencies),mx=Math.max(...f),mn=Math.min(...f);if(mn>0&&mx/mn>=10)W.push(['mid',`${c.column_name}: classes are imbalanced ${Math.round(mx/mn)}:1`,'Use a weighted loss or sampler, and report per-class or balanced accuracy.'])}}
  if(train!=null&&BT.S.size&&train<BT.S.size*.5)W.push(['low',`Smaller than your build assumes`,`Train has ${nf(train)} rows; the build plans for ${nf(BT.S.size)}.`]);
  if(r.stats?.partial)W.push(['info','Statistics are from a sample','Hugging Face computed them on the first part of a large split.']);
  if(!W.length)W.push(['ok','No obvious problems','Still look at 20 random examples by eye before training.']);
  const balance=cols.filter(c=>(c.column_type==='class_label'||c.column_type==='string_label')&&c.column_statistics?.frequencies).slice(0,2);
  return `<section class="box"><div class="toolbar" style="justify-content:space-between"><h2><a href="https://huggingface.co/datasets/${esc(r.id)}" target="_blank" rel="noopener">${esc(r.id)}</a></h2>${train!=null?`<button type="button" class="btn sm dcuse" data-n="${train}">Use ${nf(train)} examples in my build</button>`:''}</div>
   <dl class="kv"><dt>Config</dt><dd>${esc(r.cfg||'default')}${r.configs.length>1?` <span class="why">(${r.configs.length} configs)</span>`:''}</dd><dt>Splits</dt><dd>${r.splits.map(s=>`${esc(s.split)}: ${nf(s.rows)}`).join(' · ')}</dd><dt>Total rows</dt><dd>${nf(total)}</dd>${r.bytes?`<dt>Download size</dt><dd>${(r.bytes/1e9).toFixed(r.bytes<1e9?3:1)} GB</dd>`:''}<dt>Columns</dt><dd>${(cols.length?cols.map(c=>`${esc(c.column_name)} <span class="why">${esc(c.column_type)}</span>`):feats.map(f=>`${esc(f.name)} <span class="why">${esc(f.type?._type||'')}</span>`)).join(', ')||'—'}</dd></dl>
   ${verdicts(W)}
   ${balance.map(c=>{const f=Object.entries(c.column_statistics.frequencies).sort((a,b)=>b[1]-a[1]),mx=f[0][1];return `<h3 style="font-size:16px;margin:8px 0 0">${esc(c.column_name)}: ${f.length} classes</h3><div style="display:grid;gap:4px">${f.slice(0,20).map(([k,v])=>`<div style="display:grid;grid-template-columns:minmax(80px,200px) 1fr 70px;gap:8px;align-items:center;font-size:13px"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k)}</span><div class="qbar"><i style="width:${v/mx*100}%"></i></div><span class="n" style="text-align:right">${nf(v)}</span></div>`).join('')}${f.length>20?`<p class="why">…and ${f.length-20} more.</p>`:''}</div>`}).join('')}</section>`}
const verdicts=W=>`<div style="display:grid;gap:8px">${W.map(([s,t,d])=>`<div class="verdict ${s==='ok'?'yes':s==='mid'?'no':'maybe'}"><b style="font-size:16px">${esc(t)}</b><span class="why">${esc(d)}</span></div>`).join('')}</div>`;

// ---------- Local files ----------
async function checkTable(file){let text=await file.slice(0,30e6).text(),rows=[],cols=[];
  if(/\.jsonl?$/i.test(file.name)){const lines=text.split(/\r?\n/).filter(Boolean);if(text.trim()[0]==='['){rows=JSON.parse(text)}else rows=lines.map(l=>{try{return JSON.parse(l)}catch(e){return null}}).filter(Boolean);cols=[...new Set(rows.slice(0,200).flatMap(r=>Object.keys(r||{})))]}
  else{const lines=text.split(/\r?\n/).filter(l=>l.length),sep=lines[0].includes('\t')&&!lines[0].includes(',')?'\t':',';const split=l=>{const o=[];let f='',q=false;for(let i=0;i<l.length;i++){const c=l[i];if(q){if(c==='"'){if(l[i+1]==='"'){f+='"';i++}else q=false}else f+=c}else if(c==='"')q=true;else if(c===sep){o.push(f);f=''}else f+=c}o.push(f);return o};
    cols=split(lines[0]).map(s=>s.trim());rows=lines.slice(1).map(l=>{const v=split(l),o={};cols.forEach((c,i)=>o[c]=v[i]??'');return o})}
  const n=rows.length,W=[],info=cols.map(c=>{let miss=0,lens=[],vals=new Map(),numeric=0;for(const r of rows){const v=r[c];if(v==null||v===''){miss++;continue}const s=typeof v==='string'?v:JSON.stringify(v);lens.push(s.length);if(isFinite(+s))numeric++;if(vals.size<=2000)vals.set(s,(vals.get(s)||0)+1)}
    lens.sort((a,b)=>a-b);return {c,miss,uniq:vals.size>2000?'2000+':vals.size,vals,numeric:numeric>(n-miss)*.9,p50:lens[lens.length>>1]||0,p95:lens[Math.floor(lens.length*.95)]||0}});
  const seen=new Set();let dup=0;for(const r of rows){const k=JSON.stringify(r);if(seen.has(k))dup++;else seen.add(k)}
  if(dup)W.push(['mid',`${nf(dup)} duplicate rows (${pct(dup/n)})`,'Duplicates inflate scores if they land in both train and test. Deduplicate before splitting.']);
  for(const x of info){if(x.miss/n>.05)W.push(['mid',`${x.c}: ${pct(x.miss/n)} empty`,'Drop or fill, and check whether missing values cluster in one class.']);if(!x.numeric&&x.p95>4000)W.push(['low',`${x.c}: long text (95th percentile ${nf(x.p95)} characters)`,'About 4 characters per token: set max length so few examples are truncated.'])}
  const label=info.find(x=>/^(label|labels|class|category|target|y)$/i.test(x.c))||info.find(x=>!x.numeric&&typeof x.uniq==='number'&&x.uniq>1&&x.uniq<=50&&x.uniq<n/5);
  if(label){const f=[...label.vals.values()],mx=Math.max(...f),mn=Math.min(...f);if(mn>0&&mx/mn>=10)W.push(['mid',`${label.c}: classes are imbalanced ${Math.round(mx/mn)}:1`,'Use class weights or a balanced sampler; report balanced accuracy or per-class F1.'])}
  if(n<100)W.push(['low','Very small dataset','Under 100 examples: use a pretrained model with a frozen backbone, or few-shot prompting for text.']);
  if(file.size>30e6)W.push(['info','Checked the first 30 MB','Large file: the counts cover only the start of it.']);
  if(!W.length)W.push(['ok','No obvious problems','Still read 20 random rows by eye.']);
  return `<section class="box"><h2>${esc(file.name)}</h2><dl class="kv"><dt>Rows</dt><dd>${nf(n)}</dd><dt>Columns</dt><dd>${cols.length}</dd></dl>${verdicts(W)}
   <div class="tw"><table class="tbl"><thead><tr><th>Column</th><th>Type</th><th class="n">Empty</th><th class="n">Unique</th><th class="n">Length p50 / p95</th></tr></thead><tbody>${info.slice(0,40).map(x=>`<tr><td>${esc(x.c)}${x===label?' <span class="tag">label?</span>':''}</td><td>${x.numeric?'number':'text'}</td><td class="n">${pct(x.miss/(n||1))}</td><td class="n">${nf(x.uniq)}</td><td class="n">${x.numeric?'—':nf(x.p50)+' / '+nf(x.p95)}</td></tr>`).join('')}</tbody></table></div>
   ${label?`<h3 style="font-size:16px;margin:4px 0 0">${esc(label.c)}</h3><div style="display:grid;gap:4px">${[...label.vals.entries()].sort((a,b)=>b[1]-a[1]).slice(0,20).map(([k,v],i,a)=>`<div style="display:grid;grid-template-columns:minmax(80px,200px) 1fr 70px;gap:8px;align-items:center;font-size:13px"><span>${esc(k)}</span><div class="qbar"><i style="width:${v/a[0][1]*100}%"></i></div><span style="text-align:right">${nf(v)}</span></div>`).join('')}</div>`:''}
   <div><button type="button" class="btn sm dcuse" data-n="${n}">Use ${nf(n)} examples in my build</button></div></section>`}
function checkFolder(files){const by=new Map(),ext=new Map();let bytes=0,small=0;const IMG=/\.(jpe?g|png|webp|bmp|gif|tiff?)$/i,VID=/\.(mp4|mov|webm|mkv|avi)$/i;
  for(const f of files){const parts=(f.webkitRelativePath||f.name).split('/');if(parts.some(p=>p.startsWith('.')))continue;const cls=parts.length>2?parts[parts.length-2]:'(top level)';const e=(f.name.match(/\.\w+$/)||['(none)'])[0].toLowerCase();
    ext.set(e,(ext.get(e)||0)+1);if(!IMG.test(f.name)&&!VID.test(f.name))continue;by.set(cls,(by.get(cls)||0)+1);bytes+=f.size;if(IMG.test(f.name)&&f.size<4000)small++}
  const n=[...by.values()].reduce((a,b)=>a+b,0),f=[...by.entries()].sort((a,b)=>b[1]-a[1]),W=[];
  if(!n)return '<p class="empty2">No images or videos found in that folder.</p>';
  if(f.length>1){const mx=f[0][1],mn=f[f.length-1][1];if(mx/mn>=10)W.push(['mid',`Classes are imbalanced ${Math.round(mx/mn)}:1`,'Collect more of the small classes, or use a weighted sampler.']);if(mn<20)W.push(['mid',`“${f[f.length-1][0]}” has only ${mn} files`,'Aim for 100+ per class when fine-tuning, 20+ with a frozen backbone.'])}
  if(small)W.push(['low',`${small} very small image files`,'Under 4 KB is often a thumbnail or a broken download. Open a few to check.']);
  if(!W.length)W.push(['ok','No obvious problems','Look at a random grid of 50 images for wrong labels.']);
  return `<section class="box"><h2>Folder: ${nf(n)} files in ${f.length} ${f.length===1?'group':'groups'}</h2><dl class="kv"><dt>Size</dt><dd>${(bytes/1e6).toFixed(1)} MB</dd><dt>File types</dt><dd>${[...ext.entries()].sort((a,b)=>b[1]-a[1]).slice(0,8).map(([e,c])=>`${esc(e)} ${nf(c)}`).join(' · ')}</dd></dl>${verdicts(W)}
   <div style="display:grid;gap:4px">${f.slice(0,30).map(([k,v])=>`<div style="display:grid;grid-template-columns:minmax(80px,200px) 1fr 70px;gap:8px;align-items:center;font-size:13px"><span>${esc(k)}</span><div class="qbar"><i style="width:${v/f[0][1]*100}%"></i></div><span style="text-align:right">${nf(v)}</span></div>`).join('')}</div>
   <div><button type="button" class="btn sm dcuse" data-n="${n}">Use ${nf(n)} examples in my build</button></div></section>`}

function checkerHTML(compact,p){return `<section class="box${compact?' dcbox':''}"><h${compact?3:2}${compact?' style="font-size:18px;margin:0"':''}>Check a dataset</h${compact?3:2}><p class="why">Counts, splits, missing values, duplicates and class balance, before you spend GPU time. Files are read in your browser and never uploaded.</p>
  <div class="formg"><div><label for="${p}HF">Hugging Face dataset</label><input id="${p}HF" placeholder="lerobot/pusht" value="${esc(st.get('bt-dc-last',''))}"></div><div><button class="btn fill sm" type="button" id="${p}Go">Check on Hugging Face</button></div></div>
  <div class="formg"><div><label for="${p}F">Or a CSV, TSV or JSONL file</label><input id="${p}F" type="file" accept=".csv,.tsv,.json,.jsonl,text/csv"></div><div><label for="${p}D">Or an image or video folder (one subfolder per class)</label><input id="${p}D" type="file" webkitdirectory multiple></div></div>
  <div id="${p}Out" role="status" aria-live="polite"></div></section>`}
function wireChecker(p){const out=$(p+'Out');if(!out)return;
  const use=()=>{const b=out.querySelector('.dcuse');if(b)b.onclick=()=>{const S=BT.S;S.size=+b.dataset.n;BT.fill();BT.update();b.textContent='Updated your build';b.disabled=true}};
  $(p+'Go').onclick=async()=>{const id=$(p+'HF').value.trim();if(!id){$(p+'HF').focus();return}st.set('bt-dc-last',id);out.innerHTML='<p class="why">Checking…</p>';
    try{const r=await checkHF(id);out.innerHTML=hfReport(r);use();BT.journal('data',`Checked dataset ${r.id}`,'#datacheck')}catch(e){out.innerHTML=`<p class="warnline">${esc(e.message)}</p>`}};
  $(p+'HF').onkeydown=e=>{if(e.key==='Enter')$(p+'Go').click()};
  $(p+'F').onchange=async()=>{const f=$(p+'F').files[0];if(!f)return;out.innerHTML='<p class="why">Reading…</p>';try{out.innerHTML=await checkTable(f);use()}catch(e){out.innerHTML=`<p class="warnline">Could not read that file: ${esc(e.message)}</p>`}};
  $(p+'D').onchange=()=>{out.innerHTML=checkFolder([...$(p+'D').files]);use()}}
BT.page('datacheck',/^datacheck$/,el=>{el.innerHTML=`<h1>Dataset checker</h1><p class="lead">Most failed training runs are data problems. Check size, splits, balance and duplicates first.</p>${checkerHTML(false,'dcp')}`;wireChecker('dcp')});
BT.onRender(()=>{const p=document.querySelector('[data-step="2"]');if(!p||p.querySelector('.dcbox'))return;const d=document.createElement('div');d.style.marginTop='16px';d.innerHTML=checkerHTML(true,'dcs');p.appendChild(d);wireChecker('dcs')});

// ---------- Share links ----------
const b64u=s=>btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
const ub64u=s=>decodeURIComponent(escape(atob(s.replace(/-/g,'+').replace(/_/g,'/'))));
BT.shareURL=()=>location.origin+location.pathname+'#share='+b64u(JSON.stringify({v:1,s:BT.pick(BT.S)}));
BT.share=async()=>{const u=BT.shareURL();try{await navigator.clipboard.writeText(u);BT.say('Share link copied');return true}catch(e){prompt('Copy this link',u);return false}};
BT.page('share',/^share=[\w-]{4,12000}$/,(el,h)=>{try{const d=JSON.parse(ub64u(h.slice(6)));if(!d||!d.s)throw 0;
    BT.S={...BT.BASE,...BT.clean(d.s)};BT.S.name=(BT.S.name||'Shared build')+' (shared)';BT.curId=null;BT.psec=0;BT.fill();BT.update();BT.goStep(4);
    BT.addMsg('assistant',`Opened a shared build: **${BT.S.name}**. It is a copy; save it to keep it.`);location.replace('#build')}
  catch(e){el.innerHTML='<h1>That share link is broken</h1><p class="lead">It may have been cut off when it was copied. Ask for the link again.</p>'}});
const ttl=document.querySelector('#v-build .ttl');
if(ttl&&!$('shareB')){const b=document.createElement('button');b.className='btn sm';b.id='shareB';b.type='button';b.textContent='Share link';b.title='Copy a link that opens a copy of this build';$('dupB').before(b);
  b.onclick=async()=>{const ok=await BT.share();b.textContent=ok?'Link copied':'Share link';setTimeout(()=>b.textContent='Share link',2000)}}

// ---------- Diff two builds ----------
const FIELDS=[['dom','Domain'],['task','Task'],['robot','Robot'],['lab','Training material'],['size','Amount'],['len','Length'],['pri','Optimize for'],['dep','Runs on'],['bud','Budget'],['tier','Hardware tier'],['gpu','GPU'],['goal','Target']];
let dA='current',dB='';
BT.page('diff',/^diff$/,el=>{const opts=[['current','Current build: '+(BT.S.name||'Untitled')],...BT.BUILDS.map(b=>[b.id,'Saved: '+(b.s.name||'Untitled')]),...BT.EXAMPLES.map(b=>[b.id,'Example: '+b.s.name])];
  if(!dB)dB=(BT.BUILDS.find(b=>b.id!==BT.curId)||BT.EXAMPLES[0]).id;
  const get=id=>id==='current'?{...BT.S}:{...BT.BASE,...((BT.BUILDS.find(b=>b.id===id)||BT.EXAMPLES.find(b=>b.id===id)||{}).s||{})};
  const A=get(dA),B=get(dB),pa=BT.plan(A),pb=BT.plan(B),lab=(k,v)=>k==='bud'?BT.money(v):k==='dom'?(BT.DOMS.find(d=>d[0]===v)||[,v])[1]:k==='task'?((BT.TASKS[A.dom]||[]).concat(BT.TASKS[B.dom]||[]).find(t=>t[0]===v)||[,v])[1]:k==='gpu'?(BT.GPUS[v]?.n||v):String(v??'—');
  const rows=FIELDS.filter(([k])=>k!=='robot'||A.dom==='robot'||B.dom==='robot').map(([k,n])=>[n,lab(k,A[k]),lab(k,B[k]),String(A[k])!==String(B[k])]);
  const prow=[['Method',pa.title,pb.title],['Training cost (3 runs)',BT.money(pa.cost.total),BT.money(pb.cost.total)],['GPU time per run',BT.hrs(pa.cost.gpuH),BT.hrs(pb.cost.gpuH)],['GPUs',pa.cost.gpus+'×',pb.cost.gpus+'×'],['Memory needed','~'+Math.round(pa.cost.mem)+' GB','~'+Math.round(pb.cost.mem)+' GB'],['Starting models',pa.models.map(m=>m[0]).join(', '),pb.models.map(m=>m[0]).join(', ')]];
  const hpN=[...new Set([...pa.hp,...pb.hp].map(h=>h[0]))],hv=(o,n)=>(o.hp.find(h=>h[0]===n)||[,'—'])[1];
  el.innerHTML=`<h1>Diff builds</h1><p class="lead">See exactly what changes between two builds: the inputs, and what the planner does with them. To compare training logs, use <a href="#runs">Runs &amp; Doctor</a>.</p>
   <div class="formg"><div><label for="dfA">Build A</label><select id="dfA">${opts.map(([k,l])=>`<option value="${k}"${k===dA?' selected':''}>${esc(l)}</option>`).join('')}</select></div><div><label for="dfB">Build B</label><select id="dfB">${opts.map(([k,l])=>`<option value="${k}"${k===dB?' selected':''}>${esc(l)}</option>`).join('')}</select></div><label class="chk"><input type="checkbox" id="dfOnly" checked> Only show differences</label></div>
   <section class="box"><h2>Inputs</h2><div class="tw"><table class="tbl" id="dfT"><thead><tr><th>Field</th><th>A</th><th>B</th></tr></thead><tbody>${rows.map(([n,a,b,d])=>`<tr data-same="${!d}"${d?' style="background:var(--sel)"':''}><td>${esc(n)}</td><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}</tbody></table></div></section>
   <section class="box"><h2>Plan</h2><div class="tw"><table class="tbl"><thead><tr><th></th><th>A</th><th>B</th></tr></thead><tbody>${prow.map(([n,a,b])=>`<tr data-same="${a===b}"${a!==b?' style="background:var(--sel)"':''}><td>${esc(n)}</td><td>${esc(a)}</td><td>${esc(b)}</td></tr>`).join('')}${hpN.map(n=>{const a=hv(pa,n),b=hv(pb,n);return `<tr data-same="${a===b}"${a!==b?' style="background:var(--sel)"':''}><td>${esc(n)}</td><td>${esc(a)}</td><td>${esc(b)}</td></tr>`}).join('')}</tbody></table></div></section>`;
  const only=()=>el.querySelectorAll('tr[data-same="true"]').forEach(r=>r.hidden=$('dfOnly').checked);only();
  $('dfOnly').onchange=only;$('dfA').onchange=()=>{dA=$('dfA').value;BT.route()};$('dfB').onchange=()=>{dB=$('dfB').value;BT.route()}});
})();
