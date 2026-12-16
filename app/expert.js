// Expert tools: Runs import + Doctor + run diff, sanity checks, sweep planner, deploy targets and model card.
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;
const COLORS=['#c6f36b','#b794ff','#ffb35c','#7be3a4','#ff7aa8','#6fc3ff'];
const fmt=v=>v==null||!isFinite(v)?'—':Math.abs(v)>=1000?v.toFixed(0):Math.abs(v)>=1?v.toFixed(3):v.toPrecision(3);

// ---------- Parsing ----------
function parseCSV(text){const rows=[];let row=[],f='',q=false;for(let i=0;i<text.length;i++){const c=text[i];
  if(q){if(c==='"'){if(text[i+1]==='"'){f+='"';i++}else q=false}else f+=c}
  else if(c==='"')q=true;else if(c===','){row.push(f);f=''}else if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;row.push(f);f='';if(row.some(x=>x!==''))rows.push(row);row=[]}else f+=c}
  if(f!==''||row.length){row.push(f);rows.push(row)}return rows}
const num=v=>{if(v===''||v==null)return null;if(/^nan$/i.test(v))return NaN;if(/^-?inf/i.test(v))return v[0]==='-'?-Infinity:Infinity;const n=+v;return isFinite(n)?n:(typeof v==='number'?v:null)};
function toRun(name,text){let cols={};text=text.trim();
  if(text[0]==='['||text[0]==='{'){const j=JSON.parse(text);
    if(Array.isArray(j)){for(const r of j.slice(0,50000))for(const [k,v] of Object.entries(r||{}))if(typeof v==='number'||v===null||typeof v==='string')(cols[k]||(cols[k]=[])).push(typeof v==='number'?v:num(v))}
    else for(const [k,v] of Object.entries(j))if(Array.isArray(v))cols[k]=v.map(x=>typeof x==='number'?x:num(x))}
  else{const r=parseCSV(text);if(r.length<3)throw new Error('need a header and at least two rows');const h=r[0].map(x=>x.trim());h.forEach((k,i)=>cols[k]=r.slice(1).map(x=>num((x[i]||'').trim())))}
  for(const k of Object.keys(cols))if(cols[k].every(v=>v===null))delete cols[k];
  const keys=Object.keys(cols);if(!keys.length)throw new Error('no numeric columns');
  const stepK=keys.find(k=>/^(_?step|global_step|step|iteration|iter|epoch|trainer\/global_step)$/i.test(k))||null;
  const n=cols[keys[0]].length,stride=Math.max(1,Math.ceil(n/1500));
  if(stride>1)for(const k of keys)cols[k]=cols[k].filter((_,i)=>i%stride===0);
  return {id:Date.now().toString(36)+Math.random().toString(36).slice(2,5),name:name.slice(0,80),t:Date.now(),stepK,cols,rows:n}}
const runs=()=>st.get('bt-runs',[]);
const saveRuns=a=>{st.set('bt-runs',a.slice(0,12));if(st.get('bt-runs',[]).length<Math.min(12,a.length))BT.say('Storage is full; older runs were not kept.')};

// ---------- Doctor ----------
const metricKeys=r=>Object.keys(r.cols).filter(k=>k!==r.stepK&&!/^(_runtime|_timestamp|timestamp|time|wall)$/i.test(k));
const clean=a=>a.filter(v=>v!=null&&isFinite(v));
const mean=a=>a.reduce((s,x)=>s+x,0)/(a.length||1);
const median=a=>{const b=[...a].sort((x,y)=>x-y);return b.length?b[b.length>>1]:NaN};
const isVal=k=>/(val|valid|eval|test|holdout)/i.test(k);
function doctor(r){const F=[],keys=metricKeys(r),steps=r.stepK?r.cols[r.stepK]:null,stepAt=i=>steps?steps[i]:i;
  const losses=keys.filter(k=>/loss/i.test(k)),tr=losses.find(k=>!isVal(k)),va=losses.find(isVal),rew=keys.find(k=>/reward|return/i.test(k)),gn=keys.find(k=>/grad.?norm/i.test(k)),lr=keys.find(k=>/(^|\/|_)(lr|learning.?rate)$/i.test(k));
  const add=(sev,title,ev,fix)=>F.push({sev,title,ev,fix});
  if(!tr&&!va&&!rew)add('info','No loss or reward column found',`Columns: ${keys.slice(0,8).join(', ')}`,['Name the training loss column with “loss” (for example train/loss) and validation with “val” or “eval”.']);
  for(const k of [tr,va,rew,gn].filter(Boolean)){const a=r.cols[k],bad=a.findIndex(v=>v!=null&&!isFinite(v));
    if(bad>=0)add('high',`${k} became NaN or infinite`,`First at step ${stepAt(bad)}.`,['Lower the learning rate 3–10×.','Clip gradients at 1.0.','Use bf16 instead of fp16, or enable loss scaling.','Check the data for empty or extreme examples near that step.'])}
  if(tr){const a=clean(r.cols[tr]);if(a.length>20){const n=a.length,head=mean(a.slice(0,Math.ceil(n*.1))),tail=mean(a.slice(-Math.ceil(n*.1))),mid=mean(a.slice(Math.floor(n*.6),Math.floor(n*.7)));
    let sp=0,first=-1;for(let i=20;i<a.length;i++){const m=median(a.slice(i-20,i));if(a[i]>m*3&&a[i]-m>.05*Math.abs(head)){sp++;if(first<0)first=i}}
    if(tail>head*1.05)add('high','Training loss went up overall',`First 10% average ${fmt(head)}, last 10% ${fmt(tail)}.`,['Lower the learning rate.','Add warmup and gradient clipping.','Check that the learning-rate schedule is not increasing.']);
    else{const rel=(mid-tail)/Math.abs(mid||1);
      if(rel<.01&&tail>Math.min(...a)*1.0&&n>50)add('mid','Training loss has plateaued',`Changed ${(rel*100).toFixed(1)}% over the last 40% of the run.`,['If validation is also flat: the model may be too small, or the learning rate too low; try 3× higher.','A cosine or step schedule often unlocks a late drop.','Check for label noise if loss sits well above zero.']);
      else if(rel>.08)add('info','Still improving at the end',`Training loss fell ${(rel*100).toFixed(0)}% over the last 40% of the run.`,['Train longer before changing anything else; the run had not converged.'])}
    if(sp>=2)add('mid',`${sp} loss spikes`,`First near step ${stepAt(first)}.`,['Clip gradients (max norm 1.0).','Lower the peak learning rate or lengthen warmup.','Lower Adam β2 to 0.95.','Look for bad batches at those steps.']);
    const d=a.slice(1).map((v,i)=>v-a[i]),noise=Math.sqrt(mean(d.map(x=>x*x)))/(Math.abs(mean(a.slice(-Math.ceil(n*.2))))||1);
    if(noise>.25)add('low','Loss is very noisy',`Step-to-step change is ${(noise*100).toFixed(0)}% of the loss level.`,['Use a larger batch or gradient accumulation.','Lower the learning rate.','Plot a smoothed curve (EMA 0.9) before judging trends.'])}}
  if(va){const a=r.cols[va].map(v=>v==null||!isFinite(v)?null:v),idx=a.map((v,i)=>v==null?-1:i).filter(i=>i>=0);
    if(idx.length>4){const vals=idx.map(i=>a[i]),mi=vals.indexOf(Math.min(...vals)),last=vals[vals.length-1],best=vals[mi];
      if(mi<vals.length*.75&&last>best*1.05){const trA=tr?clean(r.cols[tr]):[];const trFalling=trA.length>10&&mean(trA.slice(-Math.ceil(trA.length*.1)))<mean(trA.slice(Math.floor(trA.length*.6),Math.floor(trA.length*.7)));
        add('high','Overfitting: validation loss rose after its best point',`Best ${fmt(best)} at step ${stepAt(idx[mi])}; ends at ${fmt(last)} (+${((last/best-1)*100).toFixed(0)}%)${trFalling?' while training loss kept falling':''}.`,[`Keep the checkpoint from step ${stepAt(idx[mi])} (early stopping).`,'More augmentation or dropout, higher weight decay.','Fewer epochs, or more data.','For fine-tunes: lower the learning rate or use LoRA.'])}
      if(tr){const trA=clean(r.cols[tr]),ft=mean(trA.slice(-Math.ceil(trA.length*.05)));if(ft>0&&last/ft>1.6)add('mid','Large gap between training and validation loss',`Final validation ${fmt(last)} is ${(last/ft).toFixed(1)}× training ${fmt(ft)}.`,['Check that validation data comes from the same distribution.','Regularize more, or collect more varied training data.'])}}}
  if(gn){const a=clean(r.cols[gn]),m=median(a),mx=Math.max(...a);if(a.length>10&&mx>m*10)add('mid','Gradient-norm spikes',`Peak ${fmt(mx)} vs median ${fmt(m)}.`,['Clip at a value near the median (often 1.0).','Spikes right before loss spikes point to the learning rate.'])}
  if(lr){const a=clean(r.cols[lr]);if(a.length>10){const mx=Math.max(...a);if(a[0]>=mx*.9)add('low','No learning-rate warmup',`Starts at ${fmt(a[0])}, the peak value.`,['Warm up linearly over 1–5% of steps; it prevents early instability with Adam.'])}}
  if(rew){const a=clean(r.cols[rew]);if(a.length>20){const mx=Math.max(...a),im=a.indexOf(mx),tail=mean(a.slice(-Math.ceil(a.length*.1)));
    if(im<a.length*.8&&tail<mx-.3*(mx-Math.min(...a)))add('high','Policy collapse: reward fell from its peak',`Peak ${fmt(mx)} at step ${stepAt(im)}; recent average ${fmt(tail)}.`,['Keep the checkpoint at the peak.','Lower the learning rate or PPO clip range; check the entropy coefficient.','Normalize observations and rewards.']);
    else if(Math.abs(tail-mean(a.slice(0,Math.ceil(a.length*.1))))<.05*Math.abs(mx||1))add('mid','Reward is not improving','Average reward is flat from start to end.',['Check the reward signal with a scripted policy first.','Shape the reward or shorten the task; raise exploration.'])}}
  if(!F.length)add('ok','No problems found','Loss falls steadily, no NaNs, spikes or overfitting detected.',['Next: run 3 seeds to see the spread before comparing to another variant.']);
  const o={high:0,mid:1,low:2,info:3,ok:4};return F.sort((a,b)=>o[a.sev]-o[b.sev])}
BT.doctor=doctor;

function sample(kind){const n=300,c={step:[],'train/loss':[],'val/loss':[],lr:[],grad_norm:[]};
  for(let i=0;i<n;i++){const s=i*100,t=i/n,lrv=i<10?3e-4*i/10:3e-4*.5*(1+Math.cos(Math.PI*t));c.step.push(s);c.lr.push(+lrv.toExponential(3));
    const base=2.3*Math.exp(-4*t)+.15+(kind==='overfit'?0:.1*(1-t)),noise=(Math.sin(i*12.9898)*43758.5453%1)*.04;
    c['train/loss'].push(+(base*(kind==='overfit'?1-.3*t:1)+noise).toFixed(4));
    if(i%10===0)c['val/loss'].push(+(kind==='overfit'?2.3*Math.exp(-5*t)+.3+Math.max(0,t-.35)*1.2:base+.08).toFixed(4));else c['val/loss'].push(null);
    c.grad_norm.push(+(1+.3*Math.abs(Math.sin(i))+(kind==='overfit'&&i===140?14:0)).toFixed(3))}
  return {id:'s'+Date.now().toString(36),name:kind==='overfit'?'Sample: ViT fine-tune (overfits)':'Sample: healthy run',t:Date.now(),stepK:'step',cols:c,rows:n}}

// ---------- Sanity checks ----------
const SANITY=[['init','Loss at step 0 is about right','For C classes, cross-entropy at init should be near ln(C) (2.30 for 10). Far off means a bug in labels or the head.','import math; print(loss.item(), math.log(num_classes))'],
 ['overfit','Overfit one batch','Train on a single batch for 200 steps; loss should go near zero. If not, the model or loss is broken.','b = next(iter(dl))\nfor i in range(200):\n    loss = loss_fn(model(b[0]), b[1]); opt.zero_grad(); loss.backward(); opt.step()\nprint(loss.item())'],
 ['look','Look at a batch after augmentation','Save a grid of inputs exactly as the model sees them, with labels.','torchvision.utils.save_image(x[:32]*std+mean, "batch.png")'],
 ['baseline','Beat a trivial baseline','Majority class, a linear probe, or a scripted/random policy. Report it next to every result.',''],
 ['grads','Every parameter gets a gradient','After one backward pass, list parameters whose grad is None or zero.','print([n for n,p in model.named_parameters() if p.requires_grad and (p.grad is None or p.grad.abs().sum()==0)])'],
 ['leak','No leakage between splits','No identical images, prompts, or recording sessions in both train and test.',''],
 ['seed','Same seed, same result','Run twice with the same seed; metrics should match closely before you trust differences between variants.','torch.manual_seed(0); random.seed(0); np.random.seed(0)'],
 ['lrfind','Learning-rate range test','Raise the learning rate exponentially over ~200 steps and pick about 1/10 of where loss starts to rise.',''],
 ['evalmode','Eval mode and no-grad at test time','model.eval() changes dropout and batch norm; forgetting it gives noisy, lower scores.','model.eval()\nwith torch.no_grad(): ...']];
const sanKey=()=>'san:'+(BT.curId||'draft');
function sanityHTML(){const done=st.get(sanKey(),{}),n=SANITY.filter(s=>done[s[0]]).length;
  return `<section class="box" id="sanBox"><div class="toolbar" style="justify-content:space-between"><h2>Sanity checks for “${esc(BT.S.name||'this build')}”</h2><span class="tag${n===SANITY.length?' ok':''}">${n} of ${SANITY.length}</span></div><p class="why">Five minutes each; they catch most silent bugs before you spend GPU hours.</p>
   <div style="display:grid;gap:10px">${SANITY.map(([k,t,d,c])=>`<div class="chk"><input type="checkbox" id="sc-${k}" data-san="${k}"${done[k]?' checked':''}><label for="sc-${k}" style="display:grid;gap:2px;color:var(--ink);font-size:15px"><b style="font-weight:600">${esc(t)}</b><span class="why">${esc(d)}</span>${c?`<code class="code" style="font-size:12px;color:var(--mu)">${esc(c)}</code>`:''}</label></div>`).join('')}</div></section>`}
document.addEventListener('change',e=>{if(e.target.matches('[data-san]')){const d=st.get(sanKey(),{});d[e.target.dataset.san]=e.target.checked;st.set(sanKey(),d);const t=document.querySelector('#sanBox .tag');if(t){const n=SANITY.filter(s=>d[s[0]]).length;t.textContent=`${n} of ${SANITY.length}`}}});

// ---------- Runs page ----------
let selRun=null,cmpRun='';
BT.page('runs',/^runs$/,el=>{const a=runs();if(!a.find(r=>r.id===selRun))selRun=a[0]?.id||null;const r=a.find(x=>x.id===selRun);
  el.innerHTML=`<h1>Runs &amp; Doctor</h1><p class="lead">Import a training log and get a diagnosis: divergence, spikes, plateaus, overfitting, missing warmup, policy collapse. Compare two runs on the same metric.</p>
  <section class="box"><h2>Import a run</h2><p class="why">CSV or JSON. From Weights &amp; Biases: open a run's chart menu › Download CSV, or export with <code>run.history().to_csv()</code>. From TensorBoard: download the scalars CSV. Runs stay on this device.</p>
   <div class="formg"><div><label for="rnFile">File</label><input id="rnFile" type="file" accept=".csv,.json,text/csv,application/json"></div><div><label for="rnName">Run name</label><input id="rnName" placeholder="vit-b16 lr3e-4 seed0"></div></div>
   <details><summary>Or paste the CSV or JSON</summary><textarea id="rnPaste" rows="5" placeholder="step,train/loss,val/loss&#10;0,2.31,2.30&#10;100,1.92,1.95"></textarea></details>
   <div class="toolbar"><button class="btn fill sm" id="rnAdd" type="button">Import and diagnose</button><button class="btn sm" id="rnS1" type="button">Load a sample that overfits</button><button class="btn sm" id="rnS2" type="button">Load a healthy sample</button><span class="why" id="rnSt" role="status"></span></div></section>
  ${a.length?`<div class="toolbar" role="group" aria-label="Runs">${a.map(x=>`<button type="button" class="pin-t" data-run="${x.id}" aria-pressed="${x.id===selRun}">${esc(x.name)}</button>`).join('')}</div>`:''}
  ${r?runHTML(r,a):'<p class="empty2">No runs yet. Import a log or load a sample.</p>'}
  ${sanityHTML()}`;
  const imp=(name,text)=>{try{const run=toRun(name,text);const all=[run,...runs()];saveRuns(all);selRun=run.id;BT.journal('run',`Imported run “${run.name}” (${run.rows} rows)`,'#runs');BT.route()}catch(e){$('rnSt').textContent='Could not read that: '+e.message}};
  $('rnAdd').onclick=()=>{const f=$('rnFile').files[0],nm=$('rnName').value.trim();if(f){if(f.size>25e6){$('rnSt').textContent='That file is over 25 MB; export fewer columns or rows.';return}f.text().then(t=>imp(nm||f.name.replace(/\.\w+$/,''),t))}else if($('rnPaste').value.trim())imp(nm||'Pasted run',$('rnPaste').value);else $('rnSt').textContent='Choose a file or paste a log first.'};
  $('rnS1').onclick=()=>{const s=sample('overfit');saveRuns([s,...runs()]);selRun=s.id;BT.route()};
  $('rnS2').onclick=()=>{const s=sample('ok');saveRuns([s,...runs()]);selRun=s.id;BT.route()};
  el.querySelectorAll('[data-run]').forEach(b=>b.onclick=()=>{selRun=b.dataset.run;BT.route()});
  if(r)wireRun(el,r,a)});
function runHTML(r,a){const keys=metricKeys(r),F=doctor(r),sev={high:'warn',mid:'warn',low:'',info:'',ok:'ok'},lab={high:'Fix first',mid:'Worth fixing',low:'Minor',info:'Note',ok:'Healthy'};
  const def=keys.filter(k=>/loss|reward|return/i.test(k)).slice(0,3);
  return `<section class="box"><div class="toolbar" style="justify-content:space-between"><h2>${esc(r.name)}</h2><div class="toolbar"><button class="btn sm" type="button" id="rnDel">Delete run</button></div></div>
   <p class="why">${r.rows} rows · ${keys.length} metrics · imported ${BT.ago(r.t)}</p>
   <fieldset style="border:0;padding:0;margin:0"><legend class="why">Plot</legend><div class="toolbar">${keys.slice(0,16).map((k,i)=>`<label class="chk" style="font-size:14px"><input type="checkbox" data-mk="${esc(k)}"${def.includes(k)?' checked':''}>${esc(k)}</label>`).join('')}</div></fieldset>
   <canvas id="rnCv" style="width:100%;height:240px" role="img" aria-label="Selected metrics over steps"></canvas><div class="toolbar" id="rnLeg"></div></section>
  <section class="box"><h2>Diagnosis</h2><div style="display:grid;gap:10px">${F.map(f=>`<div class="verdict ${f.sev==='ok'?'yes':f.sev==='high'?'no':'maybe'}"><span><span class="tag ${sev[f.sev]}">${lab[f.sev]}</span></span><b>${esc(f.title)}</b><span class="why">${esc(f.ev)}</span><ul style="margin:4px 0 0;padding-inline-start:20px">${f.fix.map(x=>`<li>${esc(x)}</li>`).join('')}</ul></div>`).join('')}</div></section>
  ${a.length>1?`<section class="box"><h2>Diff against another run</h2><div class="formg"><div><label for="rnCmp">Other run</label><select id="rnCmp"><option value="">Choose…</option>${a.filter(x=>x.id!==r.id).map(x=>`<option value="${x.id}"${x.id===cmpRun?' selected':''}>${esc(x.name)}</option>`).join('')}</select></div></div><div id="rnDiff"></div></section>`:''}`}
function wireRun(el,r,a){const draw=()=>{const ks=[...el.querySelectorAll('[data-mk]:checked')].map(c=>c.dataset.mk);
    BT.chart($('rnCv'),ks.map((k,i)=>({ys:fill(r.cols[k]),color:COLORS[i%COLORS.length]})));$('rnLeg').innerHTML=ks.map((k,i)=>`<span class="why"><i class="mdot" style="background:${COLORS[i%COLORS.length]}"></i> ${esc(k)}</span>`).join('')};
  el.querySelectorAll('[data-mk]').forEach(c=>c.onchange=draw);requestAnimationFrame(draw);
  $('rnDel').onclick=()=>{saveRuns(runs().filter(x=>x.id!==r.id));selRun=null;BT.route()};
  if($('rnCmp')){const diff=()=>{cmpRun=$('rnCmp').value;const o=a.find(x=>x.id===cmpRun);if(!o){$('rnDiff').innerHTML='';return}
    const ks=[...new Set([...metricKeys(r),...metricKeys(o)])].filter(k=>r.cols[k]&&o.cols[k]);
    const sm=(run,k)=>{const v=clean(run.cols[k]);const lower=!/acc|reward|return|auc|map|f1|success/i.test(k);return {last:v[v.length-1],best:lower?Math.min(...v):Math.max(...v),lower}};
    $('rnDiff').innerHTML=ks.length?`<div class="tw"><table class="tbl"><thead><tr><th>Metric</th><th class="n">${esc(r.name)} final</th><th class="n">${esc(o.name)} final</th><th class="n">Δ final</th><th class="n">Best: this / other</th></tr></thead><tbody>${ks.map(k=>{const A=sm(r,k),B=sm(o,k),d=A.last-B.last,better=A.lower?d<0:d>0;
      return `<tr><td>${esc(k)}</td><td class="n">${fmt(A.last)}</td><td class="n">${fmt(B.last)}</td><td class="n" style="color:${d===0?'inherit':better?'#7be3a4':'var(--warn)'}">${d>0?'+':''}${fmt(d)}</td><td class="n">${fmt(A.best)} / ${fmt(B.best)}</td></tr>`}).join('')}</tbody></table></div>
      <canvas id="rnDcv" style="width:100%;height:200px;margin-top:10px" role="img" aria-label="First shared metric for both runs"></canvas><p class="why">${esc(ks[0])}: <span style="color:#c6f36b">${esc(r.name)}</span> vs <span style="color:#b794ff">${esc(o.name)}</span>. One run is one seed; confirm a difference in the <a href="#lab-exp">Experiment lab</a> with 3+ seeds each.</p>`:'<p class="empty2">These runs share no metric names.</p>';
    if(ks.length)requestAnimationFrame(()=>BT.chart($('rnDcv'),[{ys:fill(r.cols[ks[0]]),color:'#c6f36b'},{ys:fill(o.cols[ks[0]]),color:'#b794ff'}]))};
    $('rnCmp').onchange=diff;if(cmpRun)diff()}}
function fill(a){let last=null;const o=[];for(const v of a){if(v!=null&&isFinite(v))last=v;if(last!=null)o.push(last)}return o}
BT.resume.push(()=>{const r=runs()[0];if(!r)return null;const f=doctor(r)[0];return {t:r.t,title:'Run: '+r.name,sub:'Doctor: '+f.title,href:'#runs',kind:'Run'}});
BT.onRender(()=>{if(BT.mode()!=='expert')return;const p=document.querySelector('[data-step="5"]');if(!p||p.querySelector('.xtrain'))return;const d=document.createElement('section');d.className='box xtrain';d.style.marginTop='16px';
  d.innerHTML=`<h3 style="font-size:18px;margin:0">Expert tools for this build</h3><div class="grid3"><a class="tile" href="#runs"><b>Sanity checks &amp; Doctor</b><span>Nine pre-flight checks, then import the log and diagnose it.</span></a><a class="tile" href="#sweeps"><b>Plan a sweep</b><span>Trials, cost against your budget, W&amp;B or Optuna config.</span></a><a class="tile" href="#deploy"><b>Deploy &amp; model card</b><span>Latency per target, quantization, and a card to publish.</span></a></div>`;p.appendChild(d)});
BT.onMode(()=>document.querySelectorAll('.xtrain').forEach(x=>x.remove()));

// ---------- Sweep planner ----------
const DIST=[['log','Log-uniform'],['uni','Uniform'],['int','Integer'],['choice','Choice']];
function defaultParams(){const o=BT.plan(BT.S),lrRow=o.hp.find(h=>/learning rate/i.test(h[0])),m=lrRow&&String(lrRow[1]).match(/(\d(?:\.\d+)?e-?\d+)/i),lr=m?+m[1]:3e-4;
  return [{n:'learning_rate',d:'log',lo:+(lr/10).toPrecision(2),hi:+(lr*10).toPrecision(2),c:''},{n:'weight_decay',d:'log',lo:1e-4,hi:.1,c:''},{n:'warmup_ratio',d:'uni',lo:0,hi:.1,c:''},{n:'batch_size',d:'choice',lo:'',hi:'',c:'16,32,64'}]}
let SW=null;
BT.page('sweeps',/^sweeps$/,el=>{const S=BT.S,o=BT.plan(S);SW=SW||st.get('bt-sweep',null)||{method:'bayes',trials:24,hb:true,metric:'val/loss',goal:'minimize',params:defaultParams()};
  const grid=SW.params.reduce((p,x)=>p*(x.d==='choice'?Math.max(1,x.c.split(',').filter(s=>s.trim()).length):x.d==='int'?Math.max(1,(+x.hi)-(+x.lo)+1):5),1);
  const trials=SW.method==='grid'?grid:Math.max(1,+SW.trials||1),cut=SW.hb&&SW.method!=='grid'?.45:1,cost=trials*o.cost.run*cut,hours=trials*o.cost.wall*cut,pct=cost/S.bud;
  const need=SW.method==='random'?Math.ceil(10*SW.params.length):SW.method==='bayes'?Math.ceil(6*SW.params.length+8):grid;
  el.innerHTML=`<h1>Sweep planner</h1><p class="lead">Choose what to search and how. The planner prices it with this build's per-run cost (${BT.money(o.cost.run)}, ${BT.hrs(o.cost.wall)} each) and writes the config.</p>
  <section class="box"><div class="formg"><div><label for="swM">Method</label><select id="swM">${[['bayes','Bayesian (W&B bayes / Optuna TPE)'],['random','Random'],['grid','Grid']].map(([k,l])=>`<option value="${k}"${SW.method===k?' selected':''}>${l}</option>`).join('')}</select></div>
   <div><label for="swT">Trials</label><input id="swT" type="number" min="1" max="500" value="${SW.method==='grid'?grid:SW.trials}"${SW.method==='grid'?' disabled':''}></div>
   <div><label for="swMet">Metric</label><input id="swMet" value="${esc(SW.metric)}"></div><div><label for="swG">Goal</label><select id="swG"><option value="minimize"${SW.goal==='minimize'?' selected':''}>Minimize</option><option value="maximize"${SW.goal==='maximize'?' selected':''}>Maximize</option></select></div>
   <label class="chk wide"><input type="checkbox" id="swHB"${SW.hb?' checked':''}${SW.method==='grid'?' disabled':''}> Stop weak trials early (Hyperband); usually saves 40–60% of compute</label></div></section>
  <section class="box"><h2>Parameters</h2><div class="tw"><table class="tbl"><thead><tr><th>Name</th><th>Distribution</th><th>Min</th><th>Max</th><th>Choices</th><th></th></tr></thead><tbody>${SW.params.map((p,i)=>`<tr><td><input data-sp="${i}:n" value="${esc(p.n)}" aria-label="Parameter name"></td><td><select data-sp="${i}:d" aria-label="Distribution">${DIST.map(([k,l])=>`<option value="${k}"${p.d===k?' selected':''}>${l}</option>`).join('')}</select></td>
   <td><input data-sp="${i}:lo" value="${esc(String(p.lo))}" aria-label="Min"${p.d==='choice'?' disabled':''}></td><td><input data-sp="${i}:hi" value="${esc(String(p.hi))}" aria-label="Max"${p.d==='choice'?' disabled':''}></td><td><input data-sp="${i}:c" value="${esc(p.c)}" aria-label="Choices, comma separated"${p.d!=='choice'?' disabled':''}></td><td><button class="pinx" type="button" data-spdel="${i}" aria-label="Remove ${esc(p.n)}">✕</button></td></tr>`).join('')}</tbody></table></div>
   <div class="toolbar"><button class="btn sm" type="button" id="swAdd">Add parameter</button><button class="btn sm" type="button" id="swReset">Reset from this build</button></div></section>
  <div class="grid2"><section class="box ${pct>1?'':'hl'}"><h2>Cost</h2><div class="kpis"><div class="kpi"><b>${trials}</b><span>trials</span></div><div class="kpi"><b>${BT.money(cost)}</b><span>${Math.round(pct*100)}% of the ${BT.money(S.bud)} budget</span></div><div class="kpi"><b>${BT.hrs(hours)}</b><span>serial wall-clock</span></div></div>
   <p class="${pct>1?'warnline':'why'}">${pct>1?`Over budget. Try ${Math.max(1,Math.floor(S.bud/(o.cost.run*cut)))} trials, Hyperband, or a shorter run per trial (for example 20% of the data).`:SW.method!=='grid'&&trials<need?`For ${SW.params.length} parameters, ${SW.method==='bayes'?'Bayesian search':'random search'} usually needs about ${need} trials to beat hand tuning.`:'Within budget.'}</p>
   <p class="why">Tip: sweep on a short proxy run (fewer steps or a data subset), then rerun only the top 3 at full length with 3 seeds each in the Experiment lab.</p></section>
   <section class="box"><div class="toolbar" style="justify-content:space-between"><h2>Config</h2><div class="toolbar"><button class="btn sm" type="button" data-swf="wb" aria-pressed="true" id="swWb">W&amp;B YAML</button><button class="btn sm" type="button" id="swOp">Optuna</button><button class="btn sm" type="button" id="swCp">Copy</button></div></div><pre class="code" id="swOut" style="max-height:340px;overflow:auto"></pre></section></div>`;
  const yaml=()=>`program: train.py\nmethod: ${SW.method}\nmetric:\n  name: ${SW.metric}\n  goal: ${SW.goal}\n${SW.method!=='grid'?`run_cap: ${trials}\n`:''}${SW.hb&&SW.method!=='grid'?'early_terminate:\n  type: hyperband\n  min_iter: 3\n':''}parameters:\n`+SW.params.map(p=>`  ${p.n}:\n`+(p.d==='choice'?`    values: [${p.c.split(',').map(s=>s.trim()).filter(Boolean).join(', ')}]\n`:p.d==='log'?`    distribution: log_uniform_values\n    min: ${p.lo}\n    max: ${p.hi}\n`:p.d==='int'?`    distribution: int_uniform\n    min: ${p.lo}\n    max: ${p.hi}\n`:`    distribution: uniform\n    min: ${p.lo}\n    max: ${p.hi}\n`)).join('');
  const optuna=()=>`import optuna\n\ndef objective(trial):\n`+SW.params.map(p=>`    ${p.n.replace(/\W/g,'_')} = `+(p.d==='choice'?`trial.suggest_categorical("${p.n}", [${p.c.split(',').map(s=>s.trim()).filter(Boolean).join(', ')}])`:p.d==='int'?`trial.suggest_int("${p.n}", ${p.lo}, ${p.hi})`:`trial.suggest_float("${p.n}", ${p.lo}, ${p.hi}${p.d==='log'?', log=True':''})`)).join('\n')+`\n    # train(...) and report trial.report(score, step) each epoch; raise optuna.TrialPruned() if trial.should_prune()\n    return score\n\nstudy = optuna.create_study(direction="${SW.goal}", sampler=optuna.samplers.${SW.method==='random'?'RandomSampler':SW.method==='grid'?'GridSampler(search_space)':'TPESampler'}(${SW.method==='grid'?'':'seed=0'})${SW.hb&&SW.method!=='grid'?', pruner=optuna.pruners.HyperbandPruner()':''})\nstudy.optimize(objective, n_trials=${trials})\nprint(study.best_params)`;
  let fmtK='wb';const out=()=>{$('swOut').textContent=fmtK==='wb'?yaml():optuna();$('swWb').setAttribute('aria-pressed',fmtK==='wb');$('swOp').setAttribute('aria-pressed',fmtK!=='wb')};out();
  const save=()=>{st.set('bt-sweep',SW);BT.route()};
  $('swM').onchange=()=>{SW.method=$('swM').value;save()};$('swT').onchange=()=>{SW.trials=Math.max(1,Math.min(500,+$('swT').value||1));save()};$('swMet').onchange=()=>{SW.metric=$('swMet').value.trim()||'val/loss';save()};$('swG').onchange=()=>{SW.goal=$('swG').value;save()};$('swHB').onchange=()=>{SW.hb=$('swHB').checked;save()};
  el.querySelectorAll('[data-sp]').forEach(i=>i.onchange=()=>{const [k,f]=i.dataset.sp.split(':');SW.params[k][f]=f==='lo'||f==='hi'?(i.value.trim()===''?'':+i.value):i.value;save()});
  el.querySelectorAll('[data-spdel]').forEach(b=>b.onclick=()=>{SW.params.splice(+b.dataset.spdel,1);save()});
  $('swAdd').onclick=()=>{SW.params.push({n:'dropout',d:'uni',lo:0,hi:.3,c:''});save()};$('swReset').onclick=()=>{SW.params=defaultParams();save()};
  $('swWb').onclick=()=>{fmtK='wb';out()};$('swOp').onclick=()=>{fmtK='op';out()};
  $('swCp').onclick=async()=>{try{await navigator.clipboard.writeText($('swOut').textContent);BT.say('Copied')}catch(e){}}});

// ---------- Deploy & model card ----------
const TARGETS=[['h100','Cloud GPU: H100 (TensorRT / vLLM)',3350,990,80],['l4','Cloud GPU: L4',300,121,24],['rtx4090','Desktop GPU: RTX 4090',1008,165,24],['orin','Jetson AGX Orin 64GB (TensorRT)',205,85,64],['orinnano','Jetson Orin Nano Super 8GB',102,17,8],['cpu','Laptop CPU (ONNX Runtime)',60,1,16],['phone','Phone NPU (Core ML / LiteRT)',60,17,8],['web','Browser, WebGPU (ONNX Runtime Web)',100,5,4]];
const PREC=[['fp16','FP16 / BF16',2,1],['int8','INT8 (post-training quantization)',1,1.8],['int4','INT4 weights (AWQ / GPTQ / GGUF Q4)',.5,1]];
const DEF_P={robot:80,vision:25,llm:1000,mm:2000};
let DP=null;
BT.page('deploy',/^deploy$/,el=>{const S=BT.S,o=BT.plan(S);DP=DP&&DP.forId===(BT.curId||'d')?DP:{forId:BT.curId||'d',params:DEF_P[S.dom]||50,prec:'fp16',batch:1,hz:S.dom==='robot'?30:10,card:{use:S.desc||'',limits:'',eval:S.goal||'',license:'apache-2.0',base:(o.models[0]||[''])[0]}};
  const P=DP.params*1e6,pr=PREC.find(p=>p[0]===DP.prec),isLLM=S.dom==='llm'||S.dom==='mm';
  const gf=isLLM?2*P/1e9:S.dom==='vision'?.33*DP.params:.6*DP.params;
  const rows=TARGETS.map(([k,n,bw,tf,ram])=>{const bytes=P*pr[2],mem=bytes/1e9*(isLLM?1.25:1.15);
    const tCompute=gf*DP.batch/(tf*1e3*.3*pr[3])*1e3,tMem=bytes/(bw*1e9*.7)*1e3,ms=Math.max(tCompute,tMem);
    return {k,n,ms,mem,fits:mem<ram*.8,rate:1000/ms}});
  const cardMd=()=>`---\nlicense: ${DP.card.license}\n${DP.card.base?`base_model: ${DP.card.base}\n`:''}tags:\n- ${S.dom==='robot'?'robotics':S.dom==='vision'?'computer-vision':S.dom==='llm'?'text-generation':'image-text-to-text'}\n- bullet-train\n---\n\n# ${S.name||o.title}\n\n${S.desc||''}\n\n## Intended use\n${DP.card.use||'—'}\n\n## Training\n- Method: ${o.title}\n- Data: ${S.size} ${BT.UNIT[S.dom][0].toLowerCase()}, ${S.len} ${BT.UNIT[S.dom][1].toLowerCase()}\n- Compute: ${o.cost.gpus}× GPU, about ${BT.hrs(o.cost.gpuH)} GPU per run\n- Hyperparameters:\n${o.hp.map(([a,b])=>`  - ${a}: ${b}`).join('\n')}\n\n## Evaluation\n${DP.card.eval||'—'}\n\n## Limitations and risks\n${DP.card.limits||o.risks.map(r=>'- '+r).join('\n')}\n\n## Deployment\n- Parameters: ${DP.params}M, ${pr[1]}\n- Rough latency: ${rows.filter(r=>r.fits).slice(0,3).map(r=>`${r.n} ${r.ms<1?r.ms.toFixed(2):r.ms.toFixed(1)} ms`).join('; ')}\n`;
  el.innerHTML=`<h1>Deploy &amp; model card</h1><p class="lead">Rough latency and memory for “${esc(S.name||o.title)}” on common targets, then a model card you can publish with the weights.</p>
  <section class="box"><div class="formg"><div><label for="dpP">Parameters (millions)</label><input id="dpP" type="number" min="0.1" step="0.1" value="${DP.params}"></div><div><label for="dpQ">Precision</label><select id="dpQ">${PREC.map(p=>`<option value="${p[0]}"${p[0]===DP.prec?' selected':''}>${p[1]}</option>`).join('')}</select></div>
   <div><label for="dpB">Batch</label><input id="dpB" type="number" min="1" max="256" value="${DP.batch}"></div><div><label for="dpHz">Needed rate (per second)</label><input id="dpHz" type="number" min="1" value="${DP.hz}"></div></div>
   <p class="why">${isLLM?'Language models: latency is per generated token and usually limited by memory bandwidth.':`Estimated ${gf.toFixed(1)} GFLOPs per inference from the parameter count; measure your model with tools/measure_arch.py for real numbers.`} Estimates assume 30% of peak compute and 70% of peak bandwidth.</p></section>
  <section class="box"><h2>Targets</h2><div class="tw"><table class="tbl"><thead><tr><th>Target</th><th class="n">Memory</th><th class="n">${isLLM?'ms per token':'ms per inference'}</th><th class="n">${isLLM?'tokens/s':'per second'}</th><th>Verdict</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.n)}</td><td class="n">${r.mem.toFixed(r.mem<1?2:1)} GB</td><td class="n">${r.ms<1?r.ms.toFixed(2):r.ms.toFixed(1)}</td><td class="n">${r.rate>=100?Math.round(r.rate):r.rate.toFixed(1)}</td><td>${!r.fits?'<span class="tag warn">Does not fit</span>':r.rate>=DP.hz?'<span class="tag ok">Meets '+DP.hz+'/s</span>':'<span class="tag">Too slow</span>'}</td></tr>`).join('')}</tbody></table></div>
   <p class="why">${S.dom==='robot'?'Robots: keep inference under about a third of the control period so there is room for sensing and the low-level loop. Action chunking (ACT, π0) lets a slower policy drive a 50 Hz controller.':isLLM?'For serving, vLLM or TensorRT-LLM add batching and paged KV cache; llama.cpp (GGUF) runs on CPUs and laptops.':'Export with torch.onnx.export, then build a TensorRT engine (trtexec --fp16 or --int8 with calibration data).'}</p></section>
  <section class="box"><div class="toolbar" style="justify-content:space-between"><h2>Model card</h2><div class="toolbar"><button class="btn sm" type="button" id="dpCopy">Copy</button><button class="btn fill sm" type="button" id="dpDl">Download README.md</button></div></div>
   <div class="formg"><div class="wide"><label for="dcU">Intended use</label><input id="dcU" value="${esc(DP.card.use)}"></div><div class="wide"><label for="dcE">Evaluation results</label><input id="dcE" value="${esc(DP.card.eval)}" placeholder="Success 78% ± 4 over 50 episodes, 3 seeds"></div><div class="wide"><label for="dcL">Limitations (leave empty to use the plan's watch-outs)</label><input id="dcL" value="${esc(DP.card.limits)}"></div><div><label for="dcLi">License</label><input id="dcLi" value="${esc(DP.card.license)}"></div><div><label for="dcB">Base model</label><input id="dcB" value="${esc(DP.card.base)}"></div></div>
   <pre class="code" id="dpCard" style="max-height:320px;overflow:auto">${esc(cardMd())}</pre></section>`;
  const upd=()=>{DP.params=Math.max(.1,+$('dpP').value||1);DP.prec=$('dpQ').value;DP.batch=Math.max(1,+$('dpB').value||1);DP.hz=Math.max(1,+$('dpHz').value||1);BT.route()};
  ['dpP','dpQ','dpB','dpHz'].forEach(i=>$(i).onchange=upd);
  const cu=()=>{DP.card={use:$('dcU').value,eval:$('dcE').value,limits:$('dcL').value,license:$('dcLi').value||'apache-2.0',base:$('dcB').value};$('dpCard').textContent=cardMd()};
  ['dcU','dcE','dcL','dcLi','dcB'].forEach(i=>$(i).oninput=cu);
  $('dpDl').onclick=()=>{BT.dl('README.md',cardMd(),'text/markdown');BT.journal('build',`Wrote a model card for “${S.name||o.title}”`,'#deploy')};
  $('dpCopy').onclick=async()=>{try{await navigator.clipboard.writeText(cardMd());BT.say('Copied')}catch(e){}}});
})();
