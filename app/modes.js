// Mode features. Beginner: glossary + hover terms, first projects, plain-words plan.
// Student: notebooks (download / Colab), why-this-value notes, learning paths.
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;
const slug=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');

// ---------- Glossary ----------
const G=BT.GLOSSARY=[
['Epoch','One full pass over the training data.'],
['Batch size','How many examples the model sees before each weight update. Bigger batches are smoother but need more GPU memory.'],
['Learning rate','How big a step the optimizer takes each update. Too high and training blows up; too low and it crawls.'],
['Warmup','Starting with a tiny learning rate and raising it over the first steps, so early updates do not wreck the weights.'],
['Weight decay','A small pull of every weight toward zero, which discourages memorizing the training set.'],
['Optimizer','The rule that turns gradients into weight changes. AdamW is the usual default.'],
['Gradient','For each weight, which direction (and how strongly) to change it to lower the loss.'],
['Loss','One number that says how wrong the model is on a batch. Training pushes it down.'],
['Overfitting','When a model learns the training examples by heart and does worse on new ones.'],
['Validation set','Examples held back from training and used to check the model honestly.'],
['Fine-tuning','Continuing to train a model that already learned a lot, on your smaller dataset.'],
['LoRA','Fine-tuning by training small add-on matrices instead of the whole model, which needs far less memory.'],
['QLoRA','LoRA on top of a model stored in 4-bit numbers, so big models fit on one GPU.'],
['Transformer','A network built from attention layers; the basis of modern language and vision models.'],
['Attention','A layer that lets each token look at every other token and decide which ones matter.'],
['Token','A chunk of text (or image patch) the model reads as one unit.'],
['Embedding','A list of numbers that represents a word, image or state so similar things end up close together.'],
['CNN','Convolutional network: slides small filters over an image; good for vision with little data.'],
['ViT','Vision Transformer: cuts an image into patches and treats them like tokens.'],
['Backbone','The pretrained main part of a model that turns raw input into features.'],
['Encoder','The part of a model that turns input (pixels, text) into features.'],
['Policy','In robotics and RL, the model that picks the next action from what the robot sees.'],
['Behavior cloning','Teaching a robot by copying recorded demonstrations, like supervised learning on actions.'],
['Reinforcement learning','Learning by trial and error from a reward signal instead of labeled answers.'],
['PPO','A popular, stable reinforcement learning algorithm that limits how much the policy changes per update.'],
['Reward','The score an RL agent gets for what it did; the agent tries to collect as much as it can.'],
['Simulation','A physics program (like MuJoCo or Isaac) where a robot can practice safely and fast.'],
['Sim-to-real','Getting a policy trained in simulation to work on the physical robot.'],
['Domain randomization','Varying friction, mass, lighting and noise in simulation so the policy copes with the real world.'],
['Action chunking','Predicting several future actions at once, which makes robot motion smoother (ACT does this).'],
['Diffusion policy','A policy that generates actions by gradually removing noise, good when there are several valid ways to do a task.'],
['VLA','Vision-language-action model: a vision-language model extended to output robot actions from camera images and instructions.'],
['Teleoperation','A person controlling the robot remotely to record demonstrations.'],
['Retargeting','Mapping a human hand or body motion onto a robot with different shape and joints.'],
['Data augmentation','Making extra training examples by randomly shifting, cropping or recoloring the ones you have.'],
['GPU-hour','One GPU running for one hour; the unit cloud providers charge for.'],
['VRAM','The GPU\'s own memory. The model, its gradients and a batch must fit in it.'],
['bf16','A 16-bit number format that halves memory with little accuracy loss on modern GPUs.'],
['Quantization','Storing weights in fewer bits (8 or 4) so the model is smaller and faster to run.'],
['Inference','Running a trained model to get predictions, as opposed to training it.'],
['Latency','How long one prediction takes. Robots usually need it under about 50 ms.'],
['Checkpoint','A saved copy of the model weights during training, so you can resume or roll back.'],
['Hyperparameter','A setting you choose before training, like learning rate or batch size, rather than one the model learns.'],
['Seed','The starting number for randomness. Running several seeds shows whether a result is luck.'],
['Confidence interval','A range that likely contains the true value; narrower means more certain.'],
['MFU','Model FLOPs utilization: the share of the GPU\'s peak speed your training actually uses.'],
['FLOPs','Floating-point operations: a count of the arithmetic a model needs.'],
['RAG','Retrieval-augmented generation: look up relevant documents first, then have the model answer using them.'],
['Distillation','Training a small model to imitate a big one.'],
['Hand pose estimation','Finding the 3D positions of hand joints in images or video.'],
];
const GMAP=new Map(G.map(([t,d])=>[t.toLowerCase(),[t,d]]));
BT.page('glossary',/^glossary(-[a-z0-9-]+)?$/,(el,h)=>{
  el.innerHTML=`<h1>Glossary</h1><p class="lead">Every term in one or two sentences. In Beginner mode, dotted words across the site show these on hover or tap.</p>
   <label for="glQ" class="vh">Filter terms</label><input id="glQ" type="search" placeholder="Filter terms" style="max-width:420px">
   <dl class="kv" id="glL" style="grid-template-columns:minmax(140px,220px) minmax(0,1fr);gap:12px 18px">${G.map(([t,d])=>`<dt id="g-${slug(t)}"><b style="color:var(--ink)">${esc(t)}</b></dt><dd>${esc(d)}</dd>`).join('')}</dl>`;
  $('glQ').oninput=()=>{const q=$('glQ').value.toLowerCase();el.querySelectorAll('#glL dt').forEach(dt=>{const show=(dt.textContent+' '+dt.nextElementSibling.textContent).toLowerCase().includes(q);dt.hidden=dt.nextElementSibling.hidden=!show})};
  const t=h.slice(9);if(t){const d=$('g-'+t);if(d){setTimeout(()=>d.scrollIntoView({block:'center'}),0);d.style.outline='2px solid var(--lime)';d.style.borderRadius='6px'}}});

// Hover terms (Beginner): wrap the first mention of each term in visible prose.
const TERM_RE=new RegExp('\\b('+G.map(g=>g[0].replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).sort((a,b)=>b.length-a.length).join('|')+')\\b','i');
function wrapTerms(root){if(BT.mode()!=='beginner'||!root)return;const seen=new Set([...root.querySelectorAll('.term')].map(b=>b.dataset.t));
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>{const p=n.parentElement;if(!p||p.closest('a,button,code,pre,input,textarea,select,label,.term,h1,h2,h3,dt,.tip,script,style,svg,.palbox,.secrow'))return NodeFilter.FILTER_REJECT;return /\w{3}/.test(n.nodeValue)?NodeFilter.FILTER_ACCEPT:NodeFilter.FILTER_REJECT}});
  const nodes=[];while(w.nextNode())nodes.push(w.currentNode);let n=0;
  for(const node of nodes){if(n>40)break;const m=node.nodeValue.match(TERM_RE);if(!m)continue;const key=m[1].toLowerCase();if(seen.has(key))continue;seen.add(key);n++;
    const after=node.splitText(m.index);after.nodeValue=after.nodeValue.slice(m[1].length);const b=document.createElement('button');b.type='button';b.className='term';b.dataset.t=key;b.textContent=m[1];after.before(b)}}
function unwrapTerms(){document.querySelectorAll('.term').forEach(b=>b.replaceWith(document.createTextNode(b.textContent)))}
let tip=null;
function showTip(b){hideTip();const g=GMAP.get(b.dataset.t);if(!g)return;tip=document.createElement('div');tip.className='tip';tip.id='termTip';tip.setAttribute('role','tooltip');
  tip.innerHTML=`<b>${esc(g[0])}</b>${esc(g[1])} <a href="#glossary-${slug(g[0])}">Glossary</a>`;document.body.appendChild(tip);b.setAttribute('aria-describedby','termTip');
  const r=b.getBoundingClientRect(),w=Math.min(320,innerWidth-24);tip.style.left=Math.max(12,Math.min(innerWidth-w-12,r.left+scrollX))+'px';tip.style.top=(r.bottom+scrollY+8)+'px'}
function hideTip(){if(tip){tip.remove();tip=null}document.querySelectorAll('.term[aria-describedby]').forEach(b=>b.removeAttribute('aria-describedby'))}
document.addEventListener('mouseover',e=>{const b=e.target.closest('.term');if(b)showTip(b);else if(tip&&!e.target.closest('.tip'))hideTip()});
document.addEventListener('focusin',e=>{const b=e.target.closest('.term');if(b)showTip(b)});
document.addEventListener('click',e=>{const b=e.target.closest('.term');if(b){e.preventDefault();showTip(b)}else if(!e.target.closest('.tip'))hideTip()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideTip()});
const curMain=()=>document.querySelector('main[data-view]:not([hidden])');
let wt=null;const termsSoon=()=>{clearTimeout(wt);wt=setTimeout(()=>wrapTerms(curMain()),120)};
BT.onRoute(termsSoon);BT.onRender(termsSoon);
new MutationObserver(ms=>{if(BT.mode()==='beginner'&&ms.some(m=>m.addedNodes.length&&![...m.addedNodes].every(n=>n.nodeType===1&&n.classList&&(n.classList.contains('term')||n.classList.contains('tip')))))termsSoon()}).observe(document.body,{childList:true,subtree:true});
BT.onMode(m=>{if(m!=='beginner'){unwrapTerms();hideTip()}else termsSoon()});

// ---------- Plain-words plan (Beginner) and why-this-value notes (Student, Expert) ----------
const THING={llm:'language model',vision:'vision model',robot:'robot policy',mm:'vision-language model'};
const PLAIN={
 overview:(S,o)=>`You will teach a ${THING[S.dom]||'model'} to do “${(S.goal||S.desc||o.title).slice(0,120)}”. One training try costs about ${BT.money(o.cost.run)} and uses ${BT.hrs(o.cost.gpuH)} of GPU time. The total plans for three tries, because the first try almost always needs a fix.`,
 strategy:()=>'Think of it as five moves: gather good examples, start from a model that already knows a lot, show it your examples, test it on examples it has never seen, then put it to use. The list below is the same thing with the technical names.',
 cost:()=>'GPUs are rented by the hour, like a taxi meter. The bigger the model and the more data, the longer the meter runs. “GPU memory needed” decides which GPU you must rent; the rest decides how long.',
 stack:()=>'These are free tools you install with pip. PyTorch does the math, the others handle data, tracking and saving. You do not need all of them on day one: start with the first.',
 risks:()=>'The usual ways a first project goes wrong. Read them once before you start; each one has saved someone a week.'};
const WHY=[[/learning rate|^lr|DPO β/i,'Fine-tuning a pretrained model uses a small rate so it adjusts without forgetting what it knows; training from scratch tolerates larger rates. If loss jumps or turns NaN, divide by 3; if it barely moves, multiply by 3.'],
 [/warmup/i,'Warmup avoids huge first updates while Adam\'s statistics are still noise; 1–10% of steps is the usual range.'],
 [/batch/i,'Batch size trades memory for smoother gradients. If you change it a lot, scale the learning rate roughly with it (linear for SGD, square root for Adam).'],
 [/epoch/i,'Large pretrained models overfit fast, so fine-tunes use few epochs; small datasets from scratch need more. Early stopping on the validation set decides the real number.'],
 [/weight decay/i,'A light pull toward zero that regularizes; 0.01–0.1 with AdamW is standard. Usually not applied to norms and biases.'],
 [/adapter|lora/i,'Rank 16 with α = 2× rank is a robust default: enough capacity for most tasks while training under 1% of the weights. Raise the rank if the task is far from pretraining.'],
 [/optimizer/i,'AdamW is forgiving across architectures; β2 = 0.95 is more stable than 0.999 for large models and noisy batches.'],
 [/precision|bf16/i,'bf16 halves memory and speeds up math on Ampere and newer GPUs, with the same range as fp32 so it rarely overflows.'],
 [/max length|sequence|packing/i,'Length sets memory per example. Packing several short examples into one sequence avoids paying for padding.'],
 [/temperature/i,'Lower temperature sharpens the contrastive softmax, which makes hard negatives count more; too low and training becomes unstable.'],
 [/augment/i,'Augmentation fights overfitting on small image datasets and teaches the invariances you expect at test time.'],
 [/group size|clip|kl/i,'GRPO compares several answers to the same prompt; more samples give a better baseline but cost more generation. The KL term keeps the model close to where it started.'],
 [/parallel envs|rollout|updates|γ/i,'Massively parallel simulation makes PPO sample-efficient in wall-clock terms; γ near 0.99 values rewards about 100 steps ahead.'],
 [/image size/i,'Higher resolution helps small objects but cost grows with the square of the side length.'],
 [/control rate/i,'50 Hz is fast enough for balance and manipulation while leaving the low-level PD loop to track targets at a higher rate.'],
 [/context|prediction|waypoint/i,'A few past frames give motion; predicting a short chunk of future waypoints makes trajectories smoother than one step at a time.']];
BT.whyFor=(name,val)=>{for(const [re,t] of WHY)if(re.test(name)||re.test(val||''))return t;return ''};
function planDecor(o){const S=BT.S,m=BT.mode();
  document.querySelectorAll('.plain,.whybox,.nbbox').forEach(x=>x.remove());
  if(m==='beginner'){for(const id of Object.keys(PLAIN)){const el=id==='overview'?$('sum'):$('p-'+id);if(!el)continue;const d=document.createElement('div');d.className='plain';
    d.innerHTML=`<span class="lab">In plain words</span><p style="margin:0">${esc(PLAIN[id](S,o))}</p>`;const h=el.querySelector('h2,h3');h?h.after(d):el.prepend(d)}}
  else{const r=$('p-recipe');if(r&&o.hp.length){const notes=o.hp.map(([n,v])=>[n,BT.whyFor(n,v)]).filter(x=>x[1]);
    if(notes.length){const d=document.createElement('details');d.className='whybox box';d.open=m==='student';d.innerHTML=`<summary><b>Why these values</b></summary><dl class="kv" style="margin-top:10px">${notes.map(([n,t])=>`<dt>${esc(n)}</dt><dd>${esc(t)}</dd>`).join('')}</dl>`;r.appendChild(d)}}}
  if(m!=='beginner'){const c=$('p-code');if(c){const d=document.createElement('div');d.className='nbbox box';
    d.innerHTML=`<h3 style="font-size:17px">Notebook for this build</h3><p class="why">A runnable starting notebook with this plan's model, data loading, loop and evaluation. Upload it to Colab with File › Upload notebook.</p><div class="toolbar"><button class="btn fill sm" type="button" id="nbDl">Download notebook</button><a class="btn sm" href="https://colab.research.google.com/#create=true" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Open Colab</a></div>`;
    c.appendChild(d);$('nbDl').onclick=()=>{const S=BT.S;BT.dl((S.name||'bullet-train build').replace(/[^\w -]/g,'').trim()+'.ipynb',notebookFor(S,o),'application/json');BT.journal('build',`Downloaded notebook for “${S.name||o.title}”`,'#build')}}}}
BT.onRender(planDecor);BT.onMode(()=>{try{BT.render()}catch(e){}});

// ---------- Notebook generator ----------
const cell=(t,src)=>({cell_type:t,metadata:{},source:src.split('\n').map((l,i,a)=>i<a.length-1?l+'\n':l),...(t==='code'?{outputs:[],execution_count:null}:{})});
const nb=cells=>JSON.stringify({nbformat:4,nbformat_minor:5,metadata:{kernelspec:{name:'python3',display_name:'Python 3'},language_info:{name:'python'},accelerator:'GPU'},cells},null,1);
BT.nb=nb;BT.cell=cell;
const CODE={
 vision:`import torch, torch.nn as nn
from torchvision import datasets, transforms, models
dev = 'cuda' if torch.cuda.is_available() else 'cpu'
tf = transforms.Compose([transforms.Resize(224), transforms.ToTensor(), transforms.Normalize([0.485,0.456,0.406],[0.229,0.224,0.225])])
# Replace with your own folder: datasets.ImageFolder('data/train', tf)
train = datasets.CIFAR10('data', train=True, download=True, transform=tf)
test = datasets.CIFAR10('data', train=False, download=True, transform=tf)
dl = torch.utils.data.DataLoader(train, batch_size=64, shuffle=True, num_workers=2)
tl = torch.utils.data.DataLoader(test, batch_size=128, num_workers=2)
model = models.resnet18(weights='IMAGENET1K_V1'); model.fc = nn.Linear(512, 10); model.to(dev)`,
 llm:`!pip -q install transformers peft datasets accelerate
import torch
from datasets import load_dataset
from transformers import AutoTokenizer, AutoModelForCausalLM
from peft import LoraConfig, get_peft_model
name = 'HuggingFaceTB/SmolLM2-360M-Instruct'   # swap for the model in your plan
tok = AutoTokenizer.from_pretrained(name)
model = AutoModelForCausalLM.from_pretrained(name, torch_dtype=torch.bfloat16, device_map='auto')
model = get_peft_model(model, LoraConfig(r=16, lora_alpha=32, lora_dropout=0.05, target_modules='all-linear', task_type='CAUSAL_LM'))
model.print_trainable_parameters()
ds = load_dataset('yahma/alpaca-cleaned', split='train[:2000]')   # replace with your data`,
 robot:`!pip -q install lerobot
# Behavior cloning on a public LeRobot dataset; replace the repo id with your own recordings.
import torch
from lerobot.datasets.lerobot_dataset import LeRobotDataset   # older versions: lerobot.common.datasets.lerobot_dataset
ds = LeRobotDataset('lerobot/pusht')
print(ds)
dl = torch.utils.data.DataLoader(ds, batch_size=64, shuffle=True, num_workers=2)`,
 mm:`!pip -q install transformers peft datasets accelerate
import torch
from transformers import AutoProcessor, AutoModelForVision2Seq
name = 'HuggingFaceTB/SmolVLM-256M-Instruct'   # swap for the model in your plan
proc = AutoProcessor.from_pretrained(name)
model = AutoModelForVision2Seq.from_pretrained(name, torch_dtype=torch.bfloat16, device_map='auto')`};
const LOOP={
 vision:`opt = torch.optim.AdamW(model.parameters(), lr=3e-4, weight_decay=0.05)
lossf = nn.CrossEntropyLoss(label_smoothing=0.1)
for epoch in range(3):
    model.train()
    for i, (x, y) in enumerate(dl):
        x, y = x.to(dev), y.to(dev)
        loss = lossf(model(x), y)
        opt.zero_grad(); loss.backward(); opt.step()
        if i % 100 == 0: print(epoch, i, round(loss.item(), 4))`,
 llm:`from transformers import Trainer, TrainingArguments, DataCollatorForLanguageModeling
def fmt(e): return tok(f"### Instruction\\n{e['instruction']}\\n### Input\\n{e['input']}\\n### Response\\n{e['output']}", truncation=True, max_length=512)
data = ds.map(fmt, remove_columns=ds.column_names)
args = TrainingArguments('out', per_device_train_batch_size=8, gradient_accumulation_steps=2, learning_rate=2e-4, lr_scheduler_type='cosine', warmup_ratio=0.03, num_train_epochs=1, bf16=torch.cuda.is_available(), logging_steps=10, report_to='none')
Trainer(model=model, args=args, train_dataset=data, data_collator=DataCollatorForLanguageModeling(tok, mlm=False)).train()`,
 robot:`import torch.nn as nn
sample = ds[0]
obs_dim, act_dim = sample['observation.state'].numel(), sample['action'].numel()
policy = nn.Sequential(nn.Linear(obs_dim, 256), nn.ReLU(), nn.Linear(256, 256), nn.ReLU(), nn.Linear(256, act_dim))
opt = torch.optim.AdamW(policy.parameters(), lr=1e-4, weight_decay=1e-4)
for epoch in range(5):
    for i, b in enumerate(dl):
        loss = nn.functional.mse_loss(policy(b['observation.state']), b['action'])
        opt.zero_grad(); loss.backward(); opt.step()
    print(epoch, round(loss.item(), 5))
# Next: swap the MLP for ACT or a diffusion policy with lerobot/scripts/train.py`,
 mm:`# Fine-tune with LoRA as in the LLM notebook, passing images through proc(images=..., text=...).
print(model.config.architectures)`};
const EVAL={vision:`model.eval(); ok = n = 0
with torch.no_grad():
    for x, y in tl:
        ok += (model(x.to(dev)).argmax(1).cpu() == y).sum().item(); n += len(y)
print('test accuracy', ok / n)`,llm:`prompt = '### Instruction\\nExplain LoRA in one sentence.\\n### Input\\n\\n### Response\\n'
ids = tok(prompt, return_tensors='pt').to(model.device)
print(tok.decode(model.generate(**ids, max_new_tokens=80)[0], skip_special_tokens=True))`,robot:`# Hold out episodes for evaluation, then roll the policy out in simulation (gym-pusht) and report success rate over 50 episodes.`,mm:`# Evaluate on held-out image-question pairs with exact match or a judge model.`};
function notebookFor(S,o){const d=CODE[S.dom]?S.dom:'vision';
  return nb([cell('markdown',`# ${S.name||o.title}\n\n${S.desc||''}\n\n**Plan:** ${o.title}  \n**Target:** ${S.goal||'—'}  \n**Estimated cost:** ${BT.money(o.cost.total)} for 3 runs, ${BT.hrs(o.cost.gpuH)} GPU per run.\n\nGenerated by Bullet-Train. In Colab: Runtime › Change runtime type › GPU.`),
   cell('markdown','## Recipe\n\n| Setting | Starting value | Why |\n|---|---|---|\n'+o.hp.map(([n,v])=>`| ${n} | ${v} | ${BT.whyFor(n,v).replace(/\|/g,'/')} |`).join('\n')),
   cell('markdown','## 1. Setup and data'),cell('code',CODE[d]),cell('markdown','## 2. Train'),cell('code',LOOP[d]),cell('markdown','## 3. Evaluate'),cell('code',EVAL[d]),
   cell('markdown','## Watch-outs\n\n'+o.risks.map(r=>'- '+r).join('\n')+'\n\n## Read\n\n'+o.papers.map(k=>{const p=BT.PAPERS[k];return p?`- ${p[0]} — https://arxiv.org/abs/${p[2]}`:''}).filter(Boolean).join('\n'))])}
BT.notebookFor=notebookFor;

// ---------- First projects (Beginner) ----------
const REPO='marimbel/bullet-train';
const FIRST=[
 {id:'mnist',file:'01_mnist_first_network.ipynb',t:'Read handwritten digits',d:'Train your first neural network on MNIST. About 10 minutes on a free Colab GPU, 98% accuracy.',learn:['Loss','Epoch','Learning rate','Validation set'],s:{dom:'vision',task:'cls',name:'Handwritten digits (MNIST)',desc:'My first network: recognize handwritten digits.',goal:'98% test accuracy',lab:'labeled',size:60000,len:28,bud:100,tier:'starter'}},
 {id:'photos',file:'02_transfer_learning_photos.ipynb',t:'Sort your own photos',d:'Fine-tune a pretrained ResNet on a folder of photos with only a few hundred images per class.',learn:['Fine-tuning','Backbone','Data augmentation','Overfitting'],s:{dom:'vision',task:'cls',name:'Sort my photos',desc:'Classify my own photos into a few categories using a pretrained model.',goal:'90% accuracy on held-out photos',lab:'labeled',size:1000,len:224,bud:100,tier:'starter'}},
 {id:'cartpole',file:'03_cartpole_ppo.ipynb',t:'Balance a pole with RL',d:'Train a PPO agent to balance CartPole in simulation in a few minutes on a CPU.',learn:['Reinforcement learning','Reward','Policy','PPO'],s:{dom:'robot',robot:'arm',task:'loco',name:'CartPole balance (PPO)',desc:'Learn reinforcement learning by balancing a pole in simulation.',goal:'Average reward 500',lab:'sim',size:0,len:500,bud:100,tier:'starter'}},
 {id:'lora',file:'04_tiny_lora_chat.ipynb',t:'Teach a small chat model a style',d:'LoRA fine-tune a 360M-parameter model on 1,000 examples on a free GPU.',learn:['LoRA','Token','Fine-tuning','Batch size'],s:{dom:'llm',task:'chat',name:'Tiny LoRA chat model',desc:'Fine-tune a small language model to answer in a set style.',goal:'Answers in the target style on held-out prompts',lab:'pairs',size:1000,len:512,bud:100,tier:'starter'}}];
BT.FIRST=FIRST;
BT.page('start',/^start$/,el=>{const done=st.get('bt-first-done',{});
  el.innerHTML=`<h1>First projects</h1><p class="lead">Four small projects that each finish in an afternoon. Each has a notebook you can run for free in Google Colab, and a build here that explains the plan in plain words.</p>
  <div class="grid2">${FIRST.map((p,i)=>`<section class="box${done[p.id]?'':' hl'}"><div class="toolbar" style="justify-content:space-between"><span class="tag">Project ${i+1}</span>${done[p.id]?'<span class="tag ok">Done</span>':''}</div><h2>${esc(p.t)}</h2><p>${esc(p.d)}</p>
    <p class="why">You will learn: ${p.learn.map(t=>`<a href="#glossary-${slug(t)}">${esc(t)}</a>`).join(', ')}</p>
    <div class="toolbar"><a class="btn fill sm" href="notebooks/${p.file}" download style="text-decoration:none;display:inline-flex;align-items:center">Download notebook</a><a class="btn sm" href="https://colab.research.google.com/github/${REPO}/blob/main/notebooks/${p.file}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Open in Colab</a><button class="btn sm" type="button" data-fp="${p.id}">See the plan</button></div>
    <label class="chk"><input type="checkbox" data-done="${p.id}"${done[p.id]?' checked':''}> I finished this one</label></section>`).join('')}</div>
  <p class="why">Open in Colab reads the notebook from GitHub; while the repository is private, Colab asks you to sign in to GitHub first. Downloading works without that: in Colab choose File › Upload notebook.</p>`;
  el.querySelectorAll('[data-fp]').forEach(b=>b.onclick=()=>{const p=FIRST.find(x=>x.id===b.dataset.fp);BT.S={...BT.BASE,...p.s};BT.curId=null;BT.psec=0;BT.fill();BT.update();BT.goStep(4);BT.go('#build')});
  el.querySelectorAll('[data-done]').forEach(c=>c.onchange=()=>{const d=st.get('bt-first-done',{});d[c.dataset.done]=c.checked;st.set('bt-first-done',d);if(c.checked)BT.journal('note','Finished first project: '+FIRST.find(x=>x.id===c.dataset.done).t,'#start');BT.route()})});

// ---------- Learning paths (Student) ----------
const P=(id,note)=>['paper',id,note],L=(h,t,note)=>['page',h,t,note];
const PATHS=[
 {id:'dl',t:'Deep learning foundations',d:'From a single network to the transformer.',steps:[L('#start','First projects: MNIST','Train one network end to end before reading.'),L('#training-optimizers','Optimizers','How weights move.'),P('1412.6980','Adam'),P('1502.03167','Batch normalization'),P('1512.03385','Residual connections make depth trainable'),P('1711.05101','Decoupled weight decay'),P('1706.03762','Attention and the transformer'),L('#lab-exp','Experiment lab','Compare two optimizers over 5 seeds.')]},
 {id:'cv',t:'Computer vision',d:'CNNs, vision transformers and self-supervised features.',steps:[P('1512.03385','ResNet'),L('#models-cnn','CNN family','Including squeeze-and-excitation.'),P('1506.02640','YOLO: detection in one pass'),P('2010.11929','ViT'),P('2005.12872','DETR'),P('2103.00020','CLIP'),P('2304.07193','DINOv2 features'),P('2304.02643','Segment Anything'),L('#compare','Compare tab','Measure params, FLOPs and latency side by side.')]},
 {id:'robot',t:'Robot learning and VLAs',d:'From imitation to vision-language-action models and human video.',steps:[P('1011.0686','DAgger: why plain cloning drifts'),P('2107.09645','DrQ-v2: RL from pixels'),P('2203.12601','R3M: visual features from human video'),P('2304.13705','ACT: action chunking'),P('2303.04137','Diffusion Policy'),P('2212.06817','RT-1'),P('2307.15818','RT-2'),P('2406.09246','OpenVLA'),P('2410.24164','π0'),P('2503.00779','Phantom: robots from human videos'),L('#lab-video','Video → Robot lab','Try the hand-to-robot pipeline on your own clips.'),L('#sim','Sim playground','Test a policy under randomization.')]},
 {id:'llm',t:'Fine-tuning language models',d:'Pretraining scale, instruction tuning and preference methods.',steps:[P('1706.03762','Transformer'),P('2005.14165','GPT-3: in-context learning at scale'),P('2203.15556','Chinchilla scaling'),P('2203.02155','Instruction tuning with human feedback'),P('2106.09685','LoRA'),P('2305.14314','QLoRA'),P('2305.18290','DPO'),P('2402.03300','GRPO'),L('#start','Tiny LoRA project','Fine-tune a 360M model for free.')]}];
BT.PATHS=PATHS;
BT.page('paths',/^paths(-[a-z]+)?$/,(el,h)=>{const prog=st.get('bt-paths',{}),id=h.slice(6),p=PATHS.find(x=>x.id===id);
  if(!p){el.innerHTML=`<h1>Learning paths</h1><p class="lead">Ordered reading and hands-on steps. Tick steps off as you go; progress stays on this device.</p><div class="grid2">${PATHS.map(p=>{const n=p.steps.filter((s,i)=>prog[p.id+':'+i]).length;return `<a class="tile" href="#paths-${p.id}"><b>${esc(p.t)}</b><span>${esc(p.d)}</span><div class="qbar" aria-hidden="true" style="margin-top:6px"><i style="width:${n/p.steps.length*100}%"></i></div><small>${n} of ${p.steps.length} steps</small></a>`}).join('')}</div>`;return}
  el.innerHTML=`<p style="margin:0"><a href="#paths">← All paths</a></p><h1>${esc(p.t)}</h1><p class="lead">${esc(p.d)}</p><ol class="list" style="list-style:none">${p.steps.map((s,i)=>{const k=p.id+':'+i,isP=s[0]==='paper',pp=isP&&BT.PIDX[s[1]];
    const title=isP?(pp?pp.t:s[2]):s[2],href=isP?BT.ax(s[1]):s[1],note=isP?(pp?s[2]:''):s[3];
    return `<li style="justify-content:flex-start;align-items:flex-start"><input type="checkbox" data-pk="${k}" aria-label="Done: ${esc(title)}"${prog[k]?' checked':''} style="width:20px;min-height:20px;height:20px;accent-color:var(--lime);margin-top:2px"><span style="display:grid;gap:2px"><a href="${href}"${isP?' target="_blank" rel="noopener"':''}>${i+1}. ${esc(title)}</a><small style="color:var(--mu);white-space:normal">${isP?`arXiv ${s[1]}${pp?' · '+pp.y:''}${note?' · '+esc(note):''}`:esc(note||'')}</small>${isP?`<a href="#try-${s[1].replace('.','_')}" style="font-size:13px">Try this paper</a>`:''}</span></li>`}).join('')}</ol>`;
  el.querySelectorAll('[data-pk]').forEach(c=>c.onchange=()=>{const g=st.get('bt-paths',{});g[c.dataset.pk]=c.checked;st.set('bt-paths',g)})});
BT.resume.push(()=>{const g=st.get('bt-paths',{}),k=Object.keys(g).filter(x=>g[x]);if(!k.length)return null;const id=k[k.length-1].split(':')[0],p=PATHS.find(x=>x.id===id);if(!p)return null;
  const n=p.steps.filter((s,i)=>g[p.id+':'+i]).length;return {t:st.get('bt-paths-t',0)||0,title:'Path: '+p.t,sub:`${n} of ${p.steps.length} steps done`,href:'#paths-'+p.id,kind:'Learning path'}});
document.addEventListener('change',e=>{if(e.target.matches('[data-pk]'))st.set('bt-paths-t',Date.now())});
})();
