// Labs: Experiment lab (hypothesis → control vs variant over seeds → statistics → verdict → next experiment)
// and Architecture composer (encoder / backbone / head / learning, compatibility, cost, send to Experiment lab).
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;

// ---------- Statistics ----------
function lgamma(x){const c=[76.18009172947146,-86.50532032941677,24.01409824083091,-1.231739572450155,.1208650973866179e-2,-.5395239384953e-5];let y=x,t=x+5.5;t-=(x+.5)*Math.log(t);let s=1.000000000190015;for(const k of c)s+=k/++y;return -t+Math.log(2.5066282746310005*s/x)}
function betacf(a,b,x){let qab=a+b,qap=a+1,qam=a-1,c=1,d=1-qab*x/qap;if(Math.abs(d)<1e-30)d=1e-30;d=1/d;let h=d;
  for(let m=1;m<=200;m++){const m2=2*m;let aa=m*(b-m)*x/((qam+m2)*(a+m2));d=1+aa*d;if(Math.abs(d)<1e-30)d=1e-30;c=1+aa/c;if(Math.abs(c)<1e-30)c=1e-30;d=1/d;h*=d*c;
    aa=-(a+m)*(qab+m)*x/((a+m2)*(qap+m2));d=1+aa*d;if(Math.abs(d)<1e-30)d=1e-30;c=1+aa/c;if(Math.abs(c)<1e-30)c=1e-30;d=1/d;const del=d*c;h*=del;if(Math.abs(del-1)<3e-12)break}return h}
function ibeta(a,b,x){if(x<=0)return 0;if(x>=1)return 1;const bt=Math.exp(lgamma(a+b)-lgamma(a)-lgamma(b)+a*Math.log(x)+b*Math.log(1-x));return x<(a+1)/(a+b+2)?bt*betacf(a,b,x)/a:1-bt*betacf(b,a,1-x)/b}
const tcdf=(t,df)=>{const x=df/(df+t*t),p=.5*ibeta(df/2,.5,x);return t>0?1-p:p};
const tq=(p,df)=>{let lo=0,hi=1000;for(let i=0;i<100;i++){const m=(lo+hi)/2;if(tcdf(m,df)<p)lo=m;else hi=m}return (lo+hi)/2};
const mean=a=>a.reduce((s,x)=>s+x,0)/a.length,vari=a=>{const m=mean(a);return a.reduce((s,x)=>s+(x-m)**2,0)/(a.length-1)};
function welch(a,b){const na=a.length,nb=b.length,ma=mean(a),mb=mean(b),va=vari(a),vb=vari(b),se=Math.sqrt(va/na+vb/nb);
  const df=se===0?na+nb-2:(va/na+vb/nb)**2/((va/na)**2/(na-1)+(vb/nb)**2/(nb-1)),diff=mb-ma;
  const t=se===0?(diff===0?0:Infinity*Math.sign(diff)):diff/se,p=isFinite(t)?2*(1-tcdf(Math.abs(t),df)):0,q=tq(.975,df);
  const sp=Math.sqrt(((na-1)*va+(nb-1)*vb)/(na+nb-2));return {ma,mb,sa:Math.sqrt(va),sb:Math.sqrt(vb),diff,se,df,t,p,lo:diff-q*se,hi:diff+q*se,d:sp?diff/sp:0,sp}}
BT.welch=welch;
const parse=s=>String(s||'').split(/[\s,;]+/).map(Number).filter(x=>isFinite(x)&&String(x)!=='');
const f3=v=>!isFinite(v)?'—':Math.abs(v)>=100?v.toFixed(1):Math.abs(v)>=1?v.toFixed(2):v.toPrecision(3);

// ---------- Experiment lab ----------
const TEMPL=[
 {t:'Random shifts for pixel RL',h:'Random-shift augmentation (±4 px, as in DrQ-v2) raises success of the pixel-based policy.',m:'Success rate (%)',hb:true,c:'DrQ-v2 encoder, no augmentation',v:'DrQ-v2 encoder, random shift pad=4'},
 {t:'Squeeze-and-excitation in ResNet-18',h:'Adding SE blocks to ResNet-18 improves top-1 accuracy at the same epochs and learning rate.',m:'Top-1 accuracy (%)',hb:true,c:'ResNet-18',v:'SE-ResNet-18 (r=16)'},
 {t:'Action chunk length',h:'Predicting chunks of 50 actions (ACT) gives smoother, more successful insertion than single-step actions.',m:'Success rate (%)',hb:true,c:'ACT, chunk 1',v:'ACT, chunk 50, temporal ensembling'},
 {t:'Friction randomization',h:'Training with friction scaled 0.5–1.5× improves balance time on unseen floor friction.',m:'Seconds upright (of 10)',hb:true,c:'--friction 1,1',v:'--friction 0.5,1.5'},
 {t:'Co-training on human video',h:'Adding Phantom-style edited human videos to 50 robot demos improves success on unseen objects.',m:'Success on held-out objects (%)',hb:true,c:'50 robot demos',v:'50 robot demos + 300 edited human videos'},
 {t:'LoRA rank',h:'LoRA rank 64 lowers validation loss compared with rank 8 on the same data.',m:'Validation loss',hb:false,c:'r=8, α=16',v:'r=64, α=128'}];
const exps=()=>st.get('bt-exps',[]);const saveExps=a=>st.set('bt-exps',a.slice(0,100));
const blank=()=>({id:Date.now().toString(36),t:Date.now(),title:'',hyp:'',metric:'Success rate (%)',hb:true,cn:'Control',cc:'',vn:'Variant',vc:'',ctl:'',var:'',notes:''});
let cur=null;
function verdict(e,r,na,nb){if(na<2||nb<2)return {cls:'maybe',head:'Add results',body:`Enter at least 2 seeds for each arm (3–5 is better). You have ${na} and ${nb}.`,next:[]};
  const good=e.hb?r.diff>0:r.diff<0,sig=r.p<.05,big=Math.abs(r.d)>=.8,rel=r.ma?r.diff/Math.abs(r.ma):0;
  const need=r.diff?Math.ceil(2*(1.96+.84)**2*r.sp**2/r.diff**2):Infinity;
  if(sig&&good)return {cls:'yes',head:'Supported',body:`${esc(e.vn)} ${e.hb?'beats':'lowers'} ${esc(e.cn)} by ${f3(Math.abs(r.diff))} (${(Math.abs(rel)*100).toFixed(1)}%), p = ${r.p<.001?'< 0.001':r.p.toFixed(3)}. The 95% interval for the difference is ${f3(r.lo)} to ${f3(r.hi)}.`,
    next:['Ablate: change one part of the variant at a time to find which part matters.','Check it holds on a second task or a harder setting before adopting it everywhere.','Re-run the winner with new seeds you did not look at while tuning.']};
  if(sig&&!good)return {cls:'no',head:'Contradicted',body:`The variant is worse: difference ${f3(r.diff)}, p = ${r.p.toFixed(3)}.`,next:['Check the implementation (augmentation on at eval time? wrong normalization?).','Re-tune the variant\'s learning rate: new parts often need a different one.','Write down why you expected it to help; that reasoning is the next hypothesis to test.']};
  return {cls:'maybe',head:'Inconclusive',body:`Difference ${f3(r.diff)} with p = ${r.p.toFixed(3)}; the 95% interval (${f3(r.lo)} to ${f3(r.hi)}) includes zero.${isFinite(need)&&need>Math.max(na,nb)?` To detect a difference this size reliably (80% power) you need about ${Math.min(need,999)} seeds per arm.`:''}`,
    next:[isFinite(need)&&need<=20?`Run ${need-Math.min(na,nb)} more seeds per arm.`:'The effect is small next to the noise: lower the noise (longer eval, more episodes per seed) or try a bigger change.','Use the same seeds and evaluation episodes for both arms (paired runs).',big?'The effect size is large but noisy; more seeds should settle it.':'If a tiny gain would not change your decision, stop here and move on.']}}
function dotplot(a,b,e){const all=[...a,...b];if(!all.length)return '';let lo=Math.min(...all),hi=Math.max(...all);if(lo===hi){lo-=1;hi+=1}const pad=(hi-lo)*.15;lo-=pad;hi+=pad;
  const W=560,H=150,x=v=>40+(v-lo)/(hi-lo)*(W-60),row=(arr,y,c,n)=>{if(!arr.length)return '';const m=mean(arr),s=arr.length>1?Math.sqrt(vari(arr)/arr.length)*tq(.975,arr.length-1):0;
    return `<text x="4" y="${y+4}" font-size="12" fill="currentColor">${esc(n.slice(0,6))}</text><line x1="${x(m-s)}" x2="${x(m+s)}" y1="${y}" y2="${y}" stroke="${c}" stroke-width="3"/><line x1="${x(m)}" x2="${x(m)}" y1="${y-12}" y2="${y+12}" stroke="${c}" stroke-width="3"/>${arr.map((v,i)=>`<circle cx="${x(v)}" cy="${y+((i%3)-1)*6}" r="5" fill="${c}" fill-opacity=".55"/>`).join('')}`};
  const ticks=[0,.25,.5,.75,1].map(f=>lo+f*(hi-lo));
  return `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Seeds per arm with mean and 95% interval" style="color:var(--mu);max-width:720px">${ticks.map(v=>`<line x1="${x(v)}" x2="${x(v)}" y1="20" y2="${H-24}" stroke="var(--ln)"/><text x="${x(v)}" y="${H-6}" font-size="11" text-anchor="middle" fill="currentColor">${f3(v)}</text>`).join('')}${row(a,50,'#b794ff',e.cn||'Control')}${row(b,100,'#c6f36b',e.vn||'Variant')}</svg>`}
function expPage(el,h){const a=exps(),id=h.slice(8);
  if(h==='lab-exp-new'||(!cur&&!a.length)){cur=Object.assign(blank(),st.get('bt-exp-prefill',{}));st.set('bt-exp-prefill',null);if(h==='lab-exp-new'){history.replaceState(null,'','#lab-exp');}}
  else if(id&&a.find(x=>x.id===id))cur=a.find(x=>x.id===id);
  else if(!cur)cur=a[0];
  const pf=st.get('bt-exp-prefill',null);if(pf){cur=Object.assign(blank(),pf);st.set('bt-exp-prefill',null)}
  const e=cur,A=parse(e.ctl),B=parse(e.var),r=A.length>1&&B.length>1?welch(A,B):null,v=verdict(e,r||{},A.length,B.length),saved=a.some(x=>x.id===e.id);
  el.innerHTML=`<div class="toolbar" style="justify-content:space-between"><h1>Experiment lab</h1><div class="toolbar"><button class="btn sm" id="xNew" type="button">New experiment</button>${a.length?`<label for="xPick" class="vh">Open experiment</label><select id="xPick" style="max-width:280px"><option value="">Open a saved experiment…</option>${a.map(x=>`<option value="${x.id}"${x.id===e.id?' selected':''}>${esc(x.title||'Untitled')} · ${BT.ago(x.t)}</option>`).join('')}</select>`:''}</div></div>
  <p class="lead">Test one idea at a time: a control, one change, several seeds each, and a verdict that accounts for noise.</p>
  ${!e.hyp?`<section class="box"><h2>Start from a template</h2><div class="grid3">${TEMPL.map((t,i)=>`<button type="button" class="tile" data-tp="${i}" style="text-align:left;cursor:pointer;font:inherit"><b>${esc(t.t)}</b><span>${esc(t.h)}</span></button>`).join('')}</div></section>`:''}
  <section class="box"><h2>1. Hypothesis</h2><div class="formg"><div class="wide"><label for="xT">Title</label><input id="xT" value="${esc(e.title)}" placeholder="Random shifts for pixel RL"></div>
   <div class="wide"><label for="xH">If I change… then… because…</label><textarea id="xH" rows="2" placeholder="Random-shift augmentation raises success because the encoder stops overfitting to exact pixel positions.">${esc(e.hyp)}</textarea></div>
   <div><label for="xM">Metric</label><input id="xM" value="${esc(e.metric)}"></div><div><label for="xD">Better is</label><select id="xD"><option value="1"${e.hb?' selected':''}>Higher</option><option value="0"${!e.hb?' selected':''}>Lower</option></select></div></div></section>
  <div class="grid2"><section class="box"><h2>2. Control</h2><label for="xCN">Name</label><input id="xCN" value="${esc(e.cn)}"><label for="xCC">Configuration</label><textarea id="xCC" rows="3" placeholder="Everything that stays fixed">${esc(e.cc)}</textarea><label for="xCR">Results, one per seed</label><input id="xCR" value="${esc(e.ctl)}" placeholder="62, 58, 65, 60, 61" inputmode="decimal"></section>
   <section class="box"><h2>3. Variant</h2><label for="xVN">Name</label><input id="xVN" value="${esc(e.vn)}"><label for="xVC">Configuration: change one thing</label><textarea id="xVC" rows="3" placeholder="Same as control, except…">${esc(e.vc)}</textarea><label for="xVR">Results, one per seed</label><input id="xVR" value="${esc(e.var)}" placeholder="71, 69, 74, 66, 70" inputmode="decimal"></section></div>
  <section class="box"><h2>4. Run it</h2><p class="why">Use the same seeds and the same evaluation episodes for both arms. Paste each seed's final ${esc(e.metric.toLowerCase())} above.</p><pre class="code">for seed in 0 1 2 3 4; do\n  python train.py --config control.yaml --seed $seed   # ${esc(e.cn)}\n  python train.py --config variant.yaml --seed $seed   # ${esc(e.vn)}\ndone</pre></section>
  <section class="box"><h2>5. Verdict</h2>${dotplot(A,B,e)}
   ${r?`<div class="tw"><table class="tbl"><thead><tr><th></th><th class="n">Seeds</th><th class="n">Mean</th><th class="n">Std</th></tr></thead><tbody><tr><td>${esc(e.cn)}</td><td class="n">${A.length}</td><td class="n">${f3(r.ma)}</td><td class="n">${f3(r.sa)}</td></tr><tr><td>${esc(e.vn)}</td><td class="n">${B.length}</td><td class="n">${f3(r.mb)}</td><td class="n">${f3(r.sb)}</td></tr></tbody></table></div>
   <dl class="kv"><dt>Difference</dt><dd>${f3(r.diff)} (95% CI ${f3(r.lo)} to ${f3(r.hi)})</dd><dt>Welch t-test</dt><dd>t = ${f3(r.t)}, df = ${f3(r.df)}, p = ${r.p<.001?'< 0.001':r.p.toFixed(3)}</dd><dt>Effect size</dt><dd>Cohen's d = ${f3(r.d)} (${Math.abs(r.d)<.2?'negligible':Math.abs(r.d)<.5?'small':Math.abs(r.d)<.8?'medium':'large'})</dd></dl>`:''}
   <div class="verdict ${v.cls}"><b>${v.head}</b><span>${v.body}</span></div>
   ${v.next.length?`<h3 style="font-size:17px;margin:6px 0 0">Next experiment</h3><ul style="margin:0;padding-inline-start:20px">${v.next.map(x=>`<li>${esc(x)}</li>`).join('')}</ul>`:''}
   <label for="xN">Notes</label><textarea id="xN" rows="2" placeholder="What surprised you?">${esc(e.notes)}</textarea>
   <div class="toolbar"><button class="btn fill sm" id="xSave" type="button">${saved?'Save changes':'Save experiment'}</button>${saved?'<button class="btn sm" id="xDel" type="button">Delete</button>':''}<button class="btn sm" id="xPin" type="button">Pin</button><button class="btn sm" id="xMd" type="button">Download report</button><span class="why" id="xSt" role="status"></span></div></section>`;
  const read=()=>{Object.assign(e,{title:$('xT').value.trim(),hyp:$('xH').value.trim(),metric:$('xM').value.trim()||'Metric',hb:$('xD').value==='1',cn:$('xCN').value.trim()||'Control',cc:$('xCC').value,vn:$('xVN').value.trim()||'Variant',vc:$('xVC').value,ctl:$('xCR').value,var:$('xVR').value,notes:$('xN').value})};
  ['xT','xH','xM','xD','xCN','xCC','xVN','xVC','xN'].forEach(i=>$(i).onchange=read);
  ['xCR','xVR'].forEach(i=>$(i).onchange=()=>{read();BT.route()});
  $('xD').onchange=()=>{read();BT.route()};
  el.querySelectorAll('[data-tp]').forEach(b=>b.onclick=()=>{const t=TEMPL[+b.dataset.tp];Object.assign(e,{title:t.t,hyp:t.h,metric:t.m,hb:t.hb,cn:'Control',cc:t.c,vn:'Variant',vc:t.v});BT.route()});
  $('xNew').onclick=()=>{cur=blank();BT.route()};
  if($('xPick'))$('xPick').onchange=()=>{const x=exps().find(y=>y.id===$('xPick').value);if(x){cur=x;BT.route()}};
  $('xSave').onclick=()=>{read();e.t=Date.now();if(!e.title)e.title=e.hyp.slice(0,60)||'Untitled experiment';const all=exps().filter(x=>x.id!==e.id);saveExps([e,...all]);
    BT.journal('experiment',`${e.title}: ${r?v.head.toLowerCase()+` (Δ ${f3(r.diff)}, p ${r.p<.001?'<0.001':r.p.toFixed(3)})`:'planned'}`,'#lab-exp-'+e.id);BT.route()};
  if($('xDel'))$('xDel').onclick=()=>{saveExps(exps().filter(x=>x.id!==e.id));cur=null;BT.route()};
  $('xPin').onclick=()=>{read();BT.pin({title:'Experiment: '+(e.title||'Untitled'),href:'#lab-exp-'+e.id,kind:'Experiment'});if(!saved)$('xSave').click()};
  $('xMd').onclick=()=>{read();BT.dl((e.title||'experiment').replace(/[^\w -]/g,'')+'.md',`# ${e.title}\n\n**Hypothesis:** ${e.hyp}\n\n**Metric:** ${e.metric} (${e.hb?'higher':'lower'} is better)\n\n| Arm | Configuration | Seeds | Results |\n|---|---|---|---|\n| ${e.cn} | ${e.cc.replace(/\n/g,' ')} | ${A.length} | ${A.join(', ')} |\n| ${e.vn} | ${e.vc.replace(/\n/g,' ')} | ${B.length} | ${B.join(', ')} |\n\n${r?`Difference ${f3(r.diff)} (95% CI ${f3(r.lo)} to ${f3(r.hi)}), Welch t = ${f3(r.t)}, df = ${f3(r.df)}, p = ${r.p.toFixed(4)}, Cohen's d = ${f3(r.d)}.\n\n`:''}**Verdict:** ${v.head}. ${v.body.replace(/<[^>]+>/g,'')}\n\n${v.next.map(x=>'- '+x).join('\n')}\n\n${e.notes?'## Notes\n\n'+e.notes:''}`,'text/markdown')}}
BT.page('lab-exp',/^lab-exp(-[a-z0-9]+)?$/,expPage);
BT.newExperiment=pf=>{st.set('bt-exp-prefill',pf);cur=null;BT.go('#lab-exp')};
BT.resume.push(()=>{const x=exps()[0];if(!x)return null;const A=parse(x.ctl),B=parse(x.var);return {t:x.t,title:'Experiment: '+x.title,sub:A.length>1&&B.length>1?verdict(x,welch(A,B),A.length,B.length).head:'Planned, no results yet',href:'#lab-exp-'+x.id,kind:'Experiment'}});

// ---------- Architecture composer ----------
const MP=BT.MP;
const M=(n,p,gf,ms,extra)=>({n,p,gf,ms,...extra});
const OBS=[['rgb','Third-person camera'],['wrist','Wrist camera'],['state','Joint state (proprio)'],['lang','Language instruction'],['pc','Depth / point cloud']];
const BLK={
 enc:{t:'Vision encoder',o:{
  none:M('None (state only)',0,0,0,{note:'For sim RL from joint state; fastest to train.'}),
  drq:M('DrQ-v2 conv encoder',MP.drqv2[0]/1e6,MP.drqv2[1],MP.drqv2[2],{meas:1,res:84,note:'4 conv layers on 84×84 frames; built for RL from pixels with random shifts.'}),
  convmixer:M('ConvMixer-256/8',MP.convmixer_256_8[0]/1e6,MP.convmixer_256_8[1],MP.convmixer_256_8[2],{meas:1,res:84,note:'Patch embedding plus depthwise mixing; tiny but strong.'}),
  r18:M('ResNet-18 (ImageNet)',MP.resnet18[0]/1e6,MP.resnet18[1],MP.resnet18[2],{meas:1,res:84,note:'ACT and Diffusion Policy default; pretrained features help with few demos.'}),
  vitt:M('ViT-Tiny/12',MP.vit_tiny_p12[0]/1e6,MP.vit_tiny_p12[1],MP.vit_tiny_p12[2],{meas:1,res:84,note:'Patch tokens; pairs well with transformer policies.'}),
  dino:M('DINOv2 ViT-S/14 (frozen)',21,6.1,null,{frozen:1,res:224,note:'Strong general features without fine-tuning; good for small datasets.'}),
  siglip:M('SigLIP ViT-B/16 (frozen)',86,17.6,null,{frozen:1,res:224,note:'Language-aligned image features.'}),
  pointnet:M('PointNet',3.5,.9,null,{needs:'pc',note:'Reads point clouds directly; robust to color and lighting changes.'}),
  vlmown:M('Built into the VLM',0,0,0,{note:'Use with a VLM backbone: it brings its own vision encoder.'})}},
 bb:{t:'Backbone / fusion',o:{
  mlp:M('Concatenate + MLP',.5,.001,null,{note:'Simplest fusion of image features and joint state.'}),
  film:M('FiLM + frozen text encoder (T5-small)',62,.5,null,{lang:1,frozenPart:60,note:'Instruction modulates vision features (RT-1 style).'}),
  act:M('Transformer encoder-decoder (ACT)',55,6,null,{tf:1,note:'d=512, 4 encoder and 7 decoder layers, feedforward 3200; trains with a CVAE.'}),
  smolvlm:M('SmolVLM backbone (SmolVLA)',450,90,null,{vlm:1,lang:1,note:'Small VLM; trainable on one consumer GPU.'}),
  pali:M('PaliGemma 3B (π0)',3000,1200,null,{vlm:1,lang:1,note:'Vision-language backbone of π0 / π0.5.'}),
  llama7:M('7B VLM (OpenVLA)',7500,3000,null,{vlm:1,lang:1,note:'Prismatic (SigLIP + DINOv2) with Llama 2 7B.'})}},
 head:{t:'Action head',o:{
  mlp:M('MLP, one action per step',.3,.001,null,{note:'L2 or Gaussian; can average between modes in multimodal demos.'}),
  chunk:M('Action chunking (k = 50, L1)',1,.01,null,{chunk:50,note:'Predicts the next 50 actions; smoother, fewer compounding errors.'}),
  diff:M('Diffusion head (DDIM, 10 steps)',65,.6,null,{steps:10,chunk:16,note:'Denoises an action chunk; handles several valid ways to do a task.'}),
  flow:M('Flow-matching action expert (π0, 10 steps)',300,4,null,{steps:10,chunk:50,note:'Separate small transformer; continuous 50-step chunks.'}),
  tokens:M('Discrete action tokens (256 bins)',0,0,null,{tok:1,note:'The language model outputs one token per action dimension (RT-2, OpenVLA).'})}},
 learn:{t:'Learning method',o:{
  bc:M('Behavior cloning',0,0,null,{note:'Supervised on demos. 50–200 demos per task variation.'}),
  bcaug:M('Behavior cloning + random shifts',0,0,null,{aug:1,note:'Cheap regularizer; usually helps with few demos.'}),
  ppo:M('PPO in simulation',0,0,null,{rl:1,online:1,note:'Massively parallel sim; best from state, slow from pixels.'}),
  drqrl:M('Off-policy RL from pixels (DrQ-v2)',0,0,null,{rl:1,online:1,aug:1,note:'Replay buffer + augmentation; sample-efficient pixel RL.'}),
  iql:M('Offline RL (IQL)',0,0,null,{rl:1,note:'Learns from fixed logs including failures; no new interaction.'}),
  human:M('Co-train with human video (Phantom-style)',0,0,null,{hv:1,note:'Hand poses → robot actions, humans edited out and a robot rendered in.'}),
  lora:M('Fine-tune a pretrained VLA with LoRA',0,0,null,{lora:1,note:'Adapts OpenVLA / π0 / SmolVLA to your robot with a few hundred demos.'})}}};
const defA={obs:['rgb','state'],enc:'r18',bb:'act',head:'chunk',learn:'bc',cams:2},defB={obs:['rgb','state'],enc:'r18',bb:'act',head:'diff',learn:'bc',cams:2};
let AR=st.get('bt-arch',null)||{A:{...defA},B:{...defB},cur:'A',gpu:'rtx4090',hz:50,t:Date.now()};
const sv=()=>{AR.t=Date.now();st.set('bt-arch',AR)};
function analyze(c){const g=k=>BLK[k].o[c[k]],E=g('enc'),B=g('bb'),H=g('head'),L=g('learn'),cams=c.obs.filter(o=>o==='rgb'||o==='wrist').length||(c.obs.includes('pc')?1:0),errs=[],warns=[],tips=[];
  const pix=c.obs.includes('rgb')||c.obs.includes('wrist');
  if(c.obs.includes('lang')&&!B.lang)errs.push('Nothing reads the language instruction. Pick FiLM or a VLM backbone, or drop language input.');
  if(H.tok&&!B.vlm)errs.push('Discrete action tokens need a language-model backbone (a VLM).');
  if(B.vlm&&c.enc!=='vlmown')warns.push('VLM backbones bring their own vision encoder; set the encoder to “Built into the VLM” unless you are deliberately adding a second one.');
  if(!B.vlm&&c.enc==='vlmown')errs.push('“Built into the VLM” only works with a VLM backbone.');
  if(pix&&c.enc==='none')errs.push('Camera input is selected but there is no vision encoder.');
  if(!pix&&!c.obs.includes('pc')&&c.enc!=='none'&&c.enc!=='vlmown')warns.push('A vision encoder is selected but no camera input.');
  if(E.needs==='pc'&&!c.obs.includes('pc'))errs.push('PointNet needs depth / point-cloud input.');
  if(c.obs.includes('pc')&&c.enc!=='pointnet')warns.push('Point-cloud input usually needs a point encoder such as PointNet.');
  if(L.online&&B.vlm)warns.push('Online RL on a multi-billion-parameter VLA is slow and unstable. Fine-tune with LoRA on demos, or run RL on a small head over frozen features.');
  if(L.rl&&pix&&!L.aug&&!E.frozen)warns.push('Pixel RL without augmentation tends to overfit the encoder. DrQ-v2 random shifts fix most of it.');
  if(c.learn==='ppo'&&pix&&!E.frozen)warns.push('PPO from pixels needs millions of rendered frames; train from state first, then distill to pixels.');
  if(L.lora&&!B.vlm)warns.push('LoRA fine-tuning is meant for a large pretrained backbone; with this small model, train it fully.');
  if(L.hv&&!pix)errs.push('Human-video co-training needs camera input.');
  if(L.hv&&!(H.chunk))tips.push('Phantom and similar work train chunked or diffusion policies; single-step heads copy hand jitter.');
  if(B.tf&&c.head==='mlp')tips.push('ACT is designed to output action chunks; pair it with the chunking head.');
  if(H.steps&&L.rl&&L.online)warns.push('Diffusion and flow heads are hard to train with standard RL losses; use BC, or DPPO-style methods.');
  if(E.frozen&&c.learn==='lora')tips.push('Frozen encoder + LoRA backbone keeps memory low.');
  // Costs
  const encP=(E.p||0)*(c.enc==='vlmown'?0:1),bbP=B.p,headP=H.p,total=encP+bbP+headP;
  const frozenP=(E.frozen?encP:0)+(B.frozenPart||0)+(L.lora&&B.vlm?bbP*.99:0);
  const trainP=Math.max(0,total-frozenP);
  const ntok=B.vlm?256*Math.max(1,cams)+20:B.tf?100:1;
  const gfInfer=(E.gf||0)*Math.max(cams,c.enc==='none'?0:1)+(B.vlm?2*bbP*1e6*ntok/1e9:B.gf)+(H.steps?H.gf*H.steps:H.tok?2*bbP*1e6*7/1e9:H.gf);
  const gpu=BT.GPUS[AR.gpu]||BT.GPUS.rtx4090,bytes=(total*1e6)*2;
  const ms=Math.max(gfInfer/(gpu.tf*1e3*.3)*1e3,bytes/(600e9)*1e3*(H.tok?7:1));
  const chunk=H.chunk||1,period=1000/AR.hz,budget=period*chunk;
  if(ms>budget)warns.push(`About ${ms.toFixed(0)} ms per inference on ${gpu.n}; at ${AR.hz} Hz${chunk>1?` with ${chunk}-step chunks`:''} you have ${budget.toFixed(0)} ms. Use chunking, fewer denoising steps, a smaller backbone, or run asynchronously.`);
  const memGB=(trainP*1e6*16+frozenP*1e6*2)/1e9+(B.vlm?6:1.5);
  if(memGB>gpu.mem)warns.push(`Training needs roughly ${memGB.toFixed(0)} GB, more than the ${gpu.mem} GB on ${gpu.n}. Use LoRA, gradient checkpointing, or a bigger GPU.`);
  const data=L.rl&&L.online?(c.learn==='ppo'?'Tens of millions of sim steps':'About 1–3 million environment frames'):L.lora?'100–500 demos of your robot':L.hv?'50 robot demos + hundreds of human videos':B.vlm?'Thousands of demos across tasks':'50–200 demos per task variation';
  return {errs,warns,tips,total,trainP,frozenP,gfInfer,ms,memGB,data,cams,chunk,meas:!!E.meas}}
const fmtP=m=>m>=1000?(m/1000).toFixed(1)+'B':m>=1?m.toFixed(1)+'M':(m*1000).toFixed(0)+'K';
const describe=c=>`Obs: ${c.obs.map(o=>OBS.find(x=>x[0]===o)[1]).join(', ')}; encoder: ${BLK.enc.o[c.enc].n}; backbone: ${BLK.bb.o[c.bb].n}; head: ${BLK.head.o[c.head].n}; learning: ${BLK.learn.o[c.learn].n}`;
BT.page('lab-arch',/^lab-arch$/,el=>{const c=AR[AR.cur],a=analyze(c),other=AR[AR.cur==='A'?'B':'A'],b=analyze(other);
  const blockHTML=k=>`<div class="blk"><h3>${BLK[k].t}</h3>${Object.entries(BLK[k].o).map(([id,o])=>`<button type="button" class="opt" data-b="${k}" data-v="${id}" aria-pressed="${c[k]===id}"><b>${esc(o.n)}${o.meas?' <span class="tag">measured</span>':''}</b><span>${o.p?fmtP(o.p)+' params · ':''}${esc(o.note)}</span></button>`).join('')}</div>`;
  const sn=k=>x=>BLK[k].o[x].n.split(' (')[0],diffs=['enc','bb','head','learn'].filter(k=>AR.A[k]!==AR.B[k]).map(k=>`${BLK[k].t.toLowerCase()}: ${sn(k)(AR.A[k])} → ${sn(k)(AR.B[k])}`);if(AR.A.obs.join()!==AR.B.obs.join())diffs.push('inputs');
  el.innerHTML=`<h1>Architecture composer</h1><p class="lead">Snap a policy together from parts. The composer checks that the parts fit, estimates size, speed and memory, and sends two variants to the Experiment lab as a controlled comparison.</p>
  <div class="toolbar"><div class="seg" role="group" aria-label="Variant">${['A','B'].map(k=>`<button type="button" data-ab="${k}" aria-pressed="${AR.cur===k}">Variant ${k}</button>`).join('')}</div><button class="btn sm" type="button" id="arCopy">Copy ${AR.cur} to ${AR.cur==='A'?'B':'A'}</button>
   <label for="arGpu" class="vh">GPU</label><select id="arGpu" style="max-width:220px">${Object.entries(BT.GPUS).map(([k,g])=>`<option value="${k}"${k===AR.gpu?' selected':''}>${esc(g.n)}</option>`).join('')}</select>
   <label for="arHz">Control rate</label><select id="arHz" style="max-width:110px">${[10,15,30,50,100].map(h=>`<option${h===AR.hz?' selected':''}>${h}</option>`).join('')}</select><span class="why">Hz</span></div>
  <section class="box"><h2>Inputs</h2><div class="toolbar">${OBS.map(([k,n])=>`<label class="chk"><input type="checkbox" data-obs="${k}"${c.obs.includes(k)?' checked':''}> ${n}</label>`).join('')}</div></section>
  <div class="flow" aria-label="Pipeline"><span class="node">${esc(c.obs.map(o=>OBS.find(x=>x[0]===o)[1]).join(' + ')||'No input')}</span><span class="arr">→</span><span class="node">${esc(BLK.enc.o[c.enc].n)}</span><span class="arr">→</span><span class="node">${esc(BLK.bb.o[c.bb].n)}</span><span class="arr">→</span><span class="node">${esc(BLK.head.o[c.head].n)}</span><span class="arr">⟲</span><span class="node">${esc(BLK.learn.o[c.learn].n)}</span></div>
  <section class="box ${a.errs.length?'':'hl'}"><h2>Variant ${AR.cur}: fit and cost</h2>
   <div class="kpis"><div class="kpi"><b>${fmtP(a.total)}</b><span>parameters (${fmtP(a.trainP)} trained)</span></div><div class="kpi"><b>${a.ms<1?a.ms.toFixed(2):a.ms.toFixed(0)} ms</b><span>per inference, ${esc((BT.GPUS[AR.gpu]||{}).n||'')}</span></div><div class="kpi"><b>~${a.memGB.toFixed(a.memGB<10?1:0)} GB</b><span>to train (batch-dependent)</span></div><div class="kpi"><b>${a.gfInfer.toFixed(a.gfInfer<10?2:0)}</b><span>GFLOPs per inference</span></div></div>
   <p class="why">Data: ${esc(a.data)}.${a.meas?' Encoder numbers were measured with tools/measure_arch.py (84×84 input, CPU latency); the rest are estimates.':' Estimates; measure your real model before deciding.'}</p>
   ${a.errs.map(x=>`<p class="warnline">✕ ${esc(x)}</p>`).join('')}${a.warns.map(x=>`<p class="warnline" style="color:var(--pur)">! ${esc(x)}</p>`).join('')}${a.tips.map(x=>`<p class="why">Tip: ${esc(x)}</p>`).join('')}${!a.errs.length&&!a.warns.length?'<p class="why">All parts fit.</p>':''}</section>
  <div class="blocks">${['enc','bb','head','learn'].map(blockHTML).join('')}</div>
  <section class="box"><h2>A vs B</h2><div class="tw"><table class="tbl"><thead><tr><th></th><th>Variant A</th><th>Variant B</th></tr></thead><tbody>${['enc','bb','head','learn'].map(k=>`<tr${AR.A[k]!==AR.B[k]?' style="background:var(--sel)"':''}><td>${BLK[k].t}</td><td>${esc(BLK[k].o[AR.A[k]].n)}</td><td>${esc(BLK[k].o[AR.B[k]].n)}</td></tr>`).join('')}
   ${(()=>{const x=AR.cur==='A'?a:b,y=AR.cur==='A'?b:a;return `<tr><td>Parameters</td><td class="n" style="text-align:left">${fmtP(x.total)}</td><td>${fmtP(y.total)}</td></tr><tr><td>Inference</td><td>${x.ms.toFixed(1)} ms</td><td>${y.ms.toFixed(1)} ms</td></tr><tr><td>Training memory</td><td>~${x.memGB.toFixed(1)} GB</td><td>~${y.memGB.toFixed(1)} GB</td></tr><tr><td>Problems</td><td>${x.errs.length+x.warns.length}</td><td>${y.errs.length+y.warns.length}</td></tr>`})()}</tbody></table></div>
   <p class="why">${diffs.length===1?'A and B differ in one thing, which makes a clean experiment.':diffs.length?`A and B differ in ${diffs.length} things; a clean experiment changes one.`:'A and B are identical; change something in B.'}</p>
   <div class="toolbar"><button class="btn fill sm" type="button" id="arExp"${diffs.length?'':' disabled'}>Send A vs B to the Experiment lab</button><button class="btn sm" type="button" id="arSave">Log this composition</button><button class="btn sm" type="button" id="arReset">Reset</button></div></section>`;
  el.querySelectorAll('[data-b]').forEach(b=>b.onclick=()=>{c[b.dataset.b]=b.dataset.v;if(b.dataset.b==='bb'&&BLK.bb.o[b.dataset.v].vlm&&c.enc!=='vlmown')c.enc='vlmown';if(b.dataset.b==='bb'&&!BLK.bb.o[b.dataset.v].vlm&&c.enc==='vlmown')c.enc='r18';sv();BT.route()});
  el.querySelectorAll('[data-obs]').forEach(i=>i.onchange=()=>{c.obs=OBS.map(o=>o[0]).filter(k=>el.querySelector(`[data-obs="${k}"]`).checked);sv();BT.route()});
  el.querySelectorAll('[data-ab]').forEach(b=>b.onclick=()=>{AR.cur=b.dataset.ab;sv();BT.route()});
  $('arCopy').onclick=()=>{AR[AR.cur==='A'?'B':'A']=JSON.parse(JSON.stringify(c));sv();BT.route()};
  $('arGpu').onchange=()=>{AR.gpu=$('arGpu').value;sv();BT.route()};$('arHz').onchange=()=>{AR.hz=+$('arHz').value;sv();BT.route()};
  $('arReset').onclick=()=>{AR={A:{...defA},B:{...defB},cur:'A',gpu:AR.gpu,hz:AR.hz,t:Date.now()};sv();BT.route()};
  $('arSave').onclick=()=>{BT.journal('composition',`Composed: ${describe(c)}`,'#lab-arch');$('arSave').textContent='Logged'};
  $('arExp').onclick=()=>{BT.journal('composition',`A vs B: ${diffs.join(', ')}`,'#lab-arch');
    BT.newExperiment({title:('A vs B: '+diffs.map(d=>d.split(': ')[1]).join('; ')).slice(0,90),hyp:`Changing the ${diffs.join(' and the ')} improves success over variant A, at ${analyze(AR.B).ms.toFixed(0)} vs ${analyze(AR.A).ms.toFixed(0)} ms per inference.`,metric:'Success rate (%)',hb:true,cn:'Variant A',cc:describe(AR.A),vn:'Variant B',vc:describe(AR.B)})}});
BT.resume.push(()=>!st.get('bt-arch',null)?null:({t:AR.t,title:'Composition: '+BLK.bb.o[AR[AR.cur].bb].n.split(' (')[0]+' + '+BLK.head.o[AR[AR.cur].head].n.split(' (')[0],sub:`Variant ${AR.cur} · ${BLK.learn.o[AR[AR.cur].learn].n}`,href:'#lab-arch',kind:'Composer'}));
})();
