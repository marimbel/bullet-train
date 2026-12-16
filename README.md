# Bullet-Train stack

Four parts, one picture:

```
Bullet-Train app (GitHub Pages) ──HTTPS──▶ api/ on Cloud Run ──▶ arXiv · Semantic Scholar · Hugging Face · GitHub · Claude API
                              ◀──WSS───  /ws/train relay  ◀── trainer/train_stream.py (your GPU / laptop)
VELA (GitHub Pages) ──────────◀──WSS───  /ws/train relay
```

| Folder | What it is |
|---|---|
| `index.html` | The Bullet-Train app: builds library, five guided steps (Goal, Data, Hardware, Train, Deploy), build assistant chat, rig recommender, research and live training. Builds save in the browser (localStorage) with JSON backup and import. The Build flow is six steps (Goal, Data, Hardware, Plan, Train, Deploy); the plan's sections are read one at a time from a dropdown, and the build assistant opens as a side panel from **Ask**. The app talks to the deployed API by default; add `?dev` to the page URL to show the backend bar and point it at another API (for example `http://localhost:8080`). GitHub Pages serves it from the repo root: Settings → Pages → Deploy from a branch → main, / (root). |
| `api/` | Node/Express backend: `/api/search`, `/api/plan` (streams a Claude-written plan), `/api/chat` (the build assistant; it can change build fields), `/api/summarize`, `/api/authors` (Semantic Scholar author search), `/api/news` (the RAG feed: Hugging Face daily papers, new arXiv papers, Hacker News, new GitHub repos), and the `/ws/train` relay. Keeps every key server-side. |
| `trainer/` | PPO trainer for VELA's Unitree G1 (balance under pushes) that streams reward, 10 s replays and policy weights live. |
| `vela-patch/` | Adds a **Live training** panel to VELA's Simulation tab: watch replays or run the policy in VELA's own MuJoCo physics. |

## 1. Run everything locally

```bash
# API + relay
cd api && npm install && cp .env.example .env    # add ANTHROPIC_API_KEY
node --env-file=.env server.js                    # http://localhost:8080

# Trainer (Python 3.10+)
cd trainer && pip install -r requirements.txt
python train_stream.py --model ../../vela/public/models/unitree_g1/scene.xml \
  --relay ws://localhost:8080/ws/train --run g1-balance   # reads RELAY_KEY from the environment

# VELA with the patch
cd vela && git apply ../bullet-train/vela-patch/live-training.patch && npm run dev
# Simulation tab → Live training → Connect → Replay or Run policy
```

Serve the app with `python3 -m http.server 5173` in this folder, open `localhost:5173`, expand the backend bar and enter `http://localhost:8080`.

## 2. Deploy the API to Cloud Run

```bash
cd api
gcloud secrets create anthropic-key --data-file=- <<< "sk-ant-..."
gcloud run deploy bullet-train-api --source . --region us-west1 --allow-unauthenticated \
  --set-secrets ANTHROPIC_API_KEY=anthropic-key:latest \
  --set-env-vars RELAY_KEY=$(openssl rand -hex 16),ALLOWED_ORIGINS=https://marimbel.github.io,AI_CALLS_PER_DAY=500 \
  --timeout 3600 --max-instances 1
```

- `--max-instances 1`: the relay keeps runs in memory, so trainer and viewers must reach the same instance. Move run state to Redis or Firestore before scaling out.
- `--timeout 3600`: Cloud Run closes WebSockets after the request timeout; the trainer reconnects by itself, and viewers press Connect again.
- Then use `wss://bullet-train-api-xxxxx.run.app/ws/train` as the relay URL in VELA, the Bullet-Train page and `--relay`.

## 3. What it costs

| Item | Cost |
|---|---|
| arXiv, Semantic Scholar, Hugging Face Hub, GitHub search | Free. Limits: arXiv one request every 3 s (queued in the API); add free `S2_API_KEY`, `HF_TOKEN`, `GITHUB_TOKEN` for more headroom. |
| Claude planner, per plan (~12k in, 3k out) | Haiku 5.5 ≈ $0.003 · Sonnet 5.5 ≈ $0.054 · Opus 5.5 ≈ $0.108 (list prices, Dec 2026) |
| Paper takeaways (Haiku, cached 7 days) | Fractions of a cent each |
| Cloud Run | Usually inside the free tier at student-project traffic |

`PLANS_PER_HOUR` caps plans per visitor IP so a public page can't run up your bill. Set a monthly spend limit in the Claude Console too.

## 4. The live-training protocol

The trainer publishes JSON over `/ws/train?role=pub&run=<id>&key=<RELAY_KEY>`; viewers connect to `/ws/train?run=<id>` and first receive the run so far.

| type | when | fields |
|---|---|---|
| `hello` | start | `task, algo, envs, joints[], ctrl_hz, action_scale, obs` |
| `metrics` | every PPO rollout | `step, reward, ep_seconds, wall` |
| `policy` | every N rollouts | MLP `layers[{W,b}]`, `obs_mean`, `obs_std`, `clip_obs` (~2 MB) |
| `rollout` | every N rollouts | `fps, joints[], frames[[base7..., joints...]]` |

Observation (97 values, identical in Python and `trainBridge.js`): projected gravity 3, base linear velocity (body frame) 3, base angular velocity 3, pelvis height 1, joint positions minus stand pose 29, joint velocities × 0.05 29, previous action 29. Action: 29 joint-target offsets × 0.25 rad, at 50 Hz.

Notes
- Training uses `scene.xml`; VELA runs the policy in `world.xml` (same robot plus props). Joints are matched by name, so the policy runs fine there; small physics differences between the two scenes can still show up.
- Balance is a first task that trains on a CPU. For walking, move to GPU-parallel simulation (MuJoCo Playground / MJX or Isaac Lab) and keep the same message format.

## Workspace (app/)

The page is `index.html` plus modules in `app/`, loaded after the main script. They talk to it through `window.BT`
(state, planner, data tables, `registerView`, `onRoute`, `onRender`). Everything they store lives in the browser's localStorage.

| File | What it adds |
|---|---|
| `app/shell.js` | Five-group navigation (Build, Learn, Labs, Train, News), Home with "Continue where you left off", Beginner / Student / Expert modes, Ctrl/⌘ K search, pins, projects with a dated journal |
| `app/modes.js` | Glossary and hover terms, plain-words plan (Beginner); why-this-value notes, notebook download, learning paths (Student); first projects |
| `app/expert.js` | Runs import + Doctor + run diff, sanity checks, sweep planner (W&B / Optuna), deploy targets and model card |
| `app/data.js` | Dataset checker (Hugging Face viewer API, CSV/JSONL, image folders), share links (`#share=`), build diff |
| `app/labs.js` | Experiment lab (Welch t-test, 95% CI, verdict, next experiment) and Architecture composer |
| `app/video.js` | Video → Robot lab: MediaPipe hand tracking in the browser, clip QA, retarget preview, JSON + `to_lerobot.py` export |
| `app/sim.js` | Sim playground: randomization scenarios, side-by-side policies, failure gallery, eval suites for `trainer/train_stream.py --eval-suite` |
| `app/map.js` | Research map (lineage, trend, new since last visit) and "Try this paper" |

`notebooks/` holds the four first-project notebooks. The trainer now takes `--push-force`, `--friction`, `--mass-scale`,
`--obs-noise`, `--action-delay` and `--eval-suite`, and streams `eval` messages that the Sim playground shows.

## Security notes

- The relay refuses publishers until `RELAY_KEY` is set. Trainers send the key in the `x-relay-key` header; use `wss://` for any remote relay.
- `PLANS_PER_HOUR` limits Claude calls per visitor and `AI_CALLS_PER_DAY` caps them for everyone. Also set a monthly spend limit in the Claude Console.
- Only load `*_vecnorm.pkl` files you made yourself: pickle files can run code when loaded.
- Policies received from the relay run in VELA's simulation only. Never forward them to a physical robot without a key you control and a safety stop.
