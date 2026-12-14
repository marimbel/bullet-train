// Sim playground: domain-randomization scenarios, side-by-side policies, failure gallery, saved eval suites.
// The in-browser world is a cart-pole under shoves (the same "stay up under pushes" task as the VELA G1 trainer);
// suites export to trainer/train_stream.py --eval-suite, and live "eval" results from the trainer show up here.
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;
const DT=.02,STEPS=500;
const POL=[{id:'robust',n:'Trained with randomization',c:'#c6f36b',K:[.5,2,30,6]},{id:'nominal',n:'Tuned for the nominal world',c:'#b794ff',K:[.5,4,30,6]},{id:'scripted',n:'Scripted baseline',c:'#ffb35c',K:[4,1,30,6]}];
const DEF_SUITE={name:'Balance robustness',scenarios:[
 {name:'Nominal',dr:{push_force:[0,0],friction:[1,1],mass_scale:[1,1],obs_noise:0,action_delay:0}},
 {name:'Strong shoves',dr:{push_force:[100,250],friction:[1,1],mass_scale:[1,1],obs_noise:0,action_delay:0}},
 {name:'Slippery and heavy',dr:{push_force:[40,150],friction:[.3,.6],mass_scale:[1.2,1.4],obs_noise:0,action_delay:0}},
 {name:'Noisy sensors, late actions',dr:{push_force:[40,150],friction:[1,1],mass_scale:[1,1],obs_noise:.05,action_delay:3}},
 {name:'Everything at once',dr:{push_force:[150,300],friction:[.4,1.6],mass_scale:[.8,1.3],obs_noise:.06,action_delay:3}}]};
const suites=()=>{const s=st.get('bt-suites',null);return s&&s.length?s:[JSON.parse(JSON.stringify(DEF_SUITE))]};
let S={suite:0,scen:0,eps:20,pols:['robust','nominal','scripted'],res:null,fails:[],view:null,live:{}},raf=0;

// ---------- World ----------
function rng(seed){let s=(seed*16807+13)%2147483647||7;return ()=>{s=(s*16807)%2147483647;return s/2147483647}}
function episode(K,dr,seed,trace){const r=rng(seed*7919+1),gn=()=>Math.sqrt(-2*Math.log(r()+1e-12))*Math.cos(2*Math.PI*r()),u=(a)=>a[0]+r()*(a[1]-a[0]);
  const ms=u(dr.mass_scale),P={mc:ms,mp:.1*ms,b:.1*u(dr.friction),ext:0};let s=[0,0,(r()-.5)*.1,0],q=Array(Math.round(dr.action_delay)).fill(0),next=1+r()*2,left=0,pushes=0,lastPush=null;const T=trace?[]:null;
  for(let i=0;i<STEPS;i++){const t=i*DT;if(left>0){left-=DT;if(left<=0)P.ext=0}else if(t>=next&&dr.push_force[1]>0){const m=u(dr.push_force),sg=r()<.5?-1:1;P.ext=m*sg/10;left=.1;next=t+2+r()*2;pushes++;lastPush={t,m:Math.round(m),dir:sg>0?'right':'left'}}
    const o=s.map(v=>v+dr.obs_noise*gn());let a=K[0]*o[0]+K[1]*o[1]+K[2]*o[2]+K[3]*o[3];a=Math.max(-30,Math.min(30,a));q.push(a);a=q.shift();
    const [x,v,th,w]=s,tm=P.mc+P.mp,pm=P.mp*.5,F=a+P.ext-P.b*v,ct=Math.cos(th),sn=Math.sin(th),tt=(F+pm*w*w*sn)/tm,aa=(9.8*sn-ct*tt)/(.5*(4/3-P.mp*ct*ct/tm)),xa=tt-pm*aa*ct/tm;
    s=[x+DT*v,v+DT*xa,th+DT*w,w+DT*aa];if(T)T.push([s[0],s[2],P.ext]);
    if(Math.abs(s[2])>.6||Math.abs(s[0])>2.4){const reason=Math.abs(s[0])>2.4?`ran off the track to the ${s[0]>0?'right':'left'}`:`fell to the ${s[2]>0?'right':'left'}`;
      return {ok:false,t:t+DT,reason:reason+(lastPush&&t-lastPush.t<1.2?` ${(t-lastPush.t).toFixed(1)} s after a ${lastPush.m} N shove`:''),s,trace:T,ms,pushes}}}
  return {ok:true,t:10,s,trace:T,ms,pushes}}
function runSuite(su){const out={},fails=[];for(const p of POL.filter(p=>S.pols.includes(p.id))){out[p.id]=su.scenarios.map((sc,si)=>{let ok=0,tt=0;for(let e=0;e<S.eps;e++){const r=episode(p.K,sc.dr,e);ok+=r.ok;tt+=r.t;if(!r.ok&&fails.length<60)fails.push({p:p.id,si,e,reason:r.reason,t:r.t,s:r.s})}return {sr:ok/S.eps,mt:tt/S.eps}})}return {out,fails}}
function drawLanes(cv,traces,k){const x=cv.getContext('2d');if(!x)return;const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;cv.width=r.width*d;cv.height=r.height*d;x.scale(d,d);const W=r.width,H=r.height,n=traces.length,lh=H/n;x.clearRect(0,0,W,H);
  traces.forEach((tr,i)=>{const p=POL.find(q=>q.id===tr.p),y0=i*lh,gy=y0+lh-22,f=tr.trace[Math.min(k,tr.trace.length-1)],done=k>=tr.trace.length-1&&!tr.ok;
    x.fillStyle=getComputedStyle(document.body).color;x.font='600 13px Inter,sans-serif';x.fillText(p.n+(done?' · failed':k>=STEPS-1?' · stayed up':''),10,y0+18);
    x.strokeStyle='#3b2944';x.lineWidth=2;x.beginPath();x.moveTo(10,gy+8);x.lineTo(W-10,gy+8);x.stroke();
    const cx=W/2+f[0]/2.4*(W/2-40),L=Math.min(lh-46,90);x.fillStyle=done?'#ffb35c':p.c;x.fillRect(cx-22,gy-6,44,14);
    x.strokeStyle=done?'#ffb35c':p.c;x.lineWidth=5;x.lineCap='round';x.beginPath();x.moveTo(cx,gy);x.lineTo(cx+Math.sin(f[1])*L,gy-Math.cos(f[1])*L);x.stroke();
    if(f[2]){x.strokeStyle='#ff7aa8';x.lineWidth=3;const dir=Math.sign(f[2]);x.beginPath();x.moveTo(cx-dir*60,gy);x.lineTo(cx-dir*28,gy);x.stroke();x.beginPath();x.moveTo(cx-dir*28,gy);x.lineTo(cx-dir*36,gy-6);x.moveTo(cx-dir*28,gy);x.lineTo(cx-dir*36,gy+6);x.stroke()}});
  x.fillStyle='#8f7aa8';x.font='12px Inter';x.fillText(`t = ${(k*DT).toFixed(1)} s`,W-70,16)}
function thumb(f){const p=POL.find(q=>q.id===f.p),W=120,H=70,cx=W/2+f.s[0]/2.4*(W/2-12),L=40;
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" aria-hidden="true"><line x1="4" y1="${H-8}" x2="${W-4}" y2="${H-8}" stroke="var(--ln)" stroke-width="2"/><rect x="${cx-10}" y="${H-14}" width="20" height="7" fill="#ffb35c"/><line x1="${cx}" y1="${H-14}" x2="${cx+Math.sin(f.s[2])*L}" y2="${H-14-Math.cos(f.s[2])*L}" stroke="${p.c}" stroke-width="4" stroke-linecap="round"/></svg>`}
function play(si,seed){cancelAnimationFrame(raf);const su=suites()[S.suite],sc=su.scenarios[si];if(!sc)return;
  const traces=POL.filter(p=>S.pols.includes(p.id)).map(p=>{const r=episode(p.K,sc.dr,seed,true);return {p:p.id,trace:r.trace,ok:r.ok}});S.view={si,seed};
  const cv=$('smCv');if(!cv)return;cv.style.height=Math.max(160,traces.length*120)+'px';$('smVT').textContent=`${sc.name} · episode ${seed+1}`;let k=0,t0=performance.now();
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches;if(reduce){drawLanes(cv,traces,STEPS-1);return}
  const fr=()=>{k=Math.floor((performance.now()-t0)/1000/DT);drawLanes(cv,traces,k);if(k<STEPS-1&&document.body.contains(cv))raf=requestAnimationFrame(fr)};fr()}

// ---------- Page ----------
const rangeCtl=(id,label,v,min,max,step,unit)=>`<div class="sl"><label for="${id}">${label} <span class="v" id="${id}V">${Array.isArray(v)?v.join(' – '):v}${unit||''}</span></label>${Array.isArray(v)?`<div style="display:flex;gap:6px"><input id="${id}0" type="range" min="${min}" max="${max}" step="${step}" value="${v[0]}" aria-label="${label} minimum"><input id="${id}1" type="range" min="${min}" max="${max}" step="${step}" value="${v[1]}" aria-label="${label} maximum"></div>`:`<input id="${id}" type="range" min="${min}" max="${max}" step="${step}" value="${v}">`}</div>`;
BT.page('sim',/^sim$/,el=>{const all=suites();S.suite=Math.min(S.suite,all.length-1);const su=all[S.suite];S.scen=Math.min(S.scen,su.scenarios.length-1);const sc=su.scenarios[S.scen],dr=sc.dr;
  const live=S.live[su.name];
  el.innerHTML=`<h1>Sim playground</h1><p class="lead">Test a theory about robustness before you spend training time: randomize the world, run policies side by side, keep the failures, and save the scenarios as an eval suite your VELA trainer reports on.</p>
  <p class="why">The in-browser world is a cart-pole that must stay up under shoves, the same task as the G1 balance trainer in miniature. Its three policies are hand-written controllers that stand in for policies trained with and without randomization, so the patterns are real but the numbers are not the G1's.</p>
  <div class="toolbar"><label for="smSu">Suite</label><select id="smSu" style="max-width:260px">${all.map((s,i)=>`<option value="${i}"${i===S.suite?' selected':''}>${esc(s.name)}</option>`).join('')}</select><button class="btn sm" type="button" id="smNewSu">New suite</button><button class="btn sm" type="button" id="smRenSu">Rename</button>${all.length>1?'<button class="btn sm" type="button" id="smDelSu">Delete suite</button>':''}</div>
  <div class="grid2"><section class="box"><h2>Scenario</h2><div class="toolbar" role="group" aria-label="Scenarios">${su.scenarios.map((s,i)=>`<button type="button" class="pin-t" data-sc="${i}" aria-pressed="${i===S.scen}">${esc(s.name)}</button>`).join('')}<button type="button" class="pin-t" id="smAddSc">+ Add</button></div>
   <label for="smName">Name</label><input id="smName" value="${esc(sc.name)}">
   ${rangeCtl('smP','Shove force',dr.push_force,0,300,10,' N')}${rangeCtl('smF','Floor friction scale',dr.friction,.2,2,.1,'×')}${rangeCtl('smM','Mass scale',dr.mass_scale,.5,1.5,.05,'×')}${rangeCtl('smN','Observation noise (std)',dr.obs_noise,0,.1,.005,'')}${rangeCtl('smD','Action delay',dr.action_delay,0,4,1,' steps')}
   <div class="toolbar">${su.scenarios.length>1?'<button class="btn sm" type="button" id="smDelSc">Remove scenario</button>':''}</div></section>
   <section class="box"><h2>Policies</h2>${POL.map(p=>`<label class="chk"><input type="checkbox" data-pol="${p.id}"${S.pols.includes(p.id)?' checked':''}><span><i class="mdot" style="background:${p.c}"></i> ${esc(p.n)}</span></label>`).join('')}
   <div class="formg"><div><label for="smE">Episodes per scenario</label><select id="smE">${[10,20,50,100].map(n=>`<option${n===S.eps?' selected':''}>${n}</option>`).join('')}</select></div></div>
   <div class="toolbar"><button class="btn fill sm" type="button" id="smRun">Run the suite</button><button class="btn sm" type="button" id="smWatch">Watch this scenario</button></div></section></div>
  <section class="box"><h2 id="smVT">Side by side</h2><canvas id="smCv" style="width:100%;height:360px;background:var(--pan2);border-radius:12px;border:1px solid var(--ln)" role="img" aria-label="Policies balancing side by side under the same disturbances"></canvas></section>
  ${S.res?`<section class="box"><h2>Results: ${esc(su.name)}</h2><div class="tw"><table class="tbl"><thead><tr><th>Scenario</th>${POL.filter(p=>S.res.out[p.id]).map(p=>`<th class="n"><i class="mdot" style="background:${p.c}"></i> ${esc(p.n)}</th>`).join('')}</tr></thead><tbody>${su.scenarios.map((s,i)=>`<tr><td><button class="pin-t" type="button" data-play="${i}">${esc(s.name)}</button></td>${POL.filter(p=>S.res.out[p.id]).map(p=>{const v=S.res.out[p.id][i];if(!v)return '<td class="n">—</td>';return `<td class="n" style="background:color-mix(in srgb, ${v.sr>=.9?'#7be3a4':v.sr>=.5?'#b794ff':'#ffb35c'} ${Math.round(15+25*(v.sr>=.9?v.sr:1-v.sr))}%, transparent)">${Math.round(v.sr*100)}% <span class="why">· ${v.mt.toFixed(1)} s</span></td>`}).join('')}</tr>`).join('')}</tbody></table></div>
   <p class="why">Success = upright for the full 10 s, over ${S.eps} episodes with the same seeds for every policy. Click a scenario to watch it.</p>
   <div class="toolbar"><button class="btn sm" type="button" id="smExp">Test a theory about this in the Experiment lab</button></div></section>
  <section class="box"><h2>Failure gallery <span class="tag">${S.res.fails.length}</span></h2>${S.res.fails.length?`<div class="grid3">${S.res.fails.slice(0,24).map((f,i)=>`<button type="button" class="clip" data-fail="${i}" style="grid-template-columns:auto 1fr;align-items:center">${thumb(f)}<span style="display:grid;gap:2px"><b style="font-size:13px">${esc(POL.find(p=>p.id===f.p).n)}</b><span class="why">${esc(su.scenarios[f.si].name)} · ep ${f.e+1}: ${esc(f.reason)} at ${f.t.toFixed(1)} s</span></span></button>`).join('')}</div>`:'<p class="empty2">No failures. Make the scenarios harder.</p>'}</section>`:''}
  ${live?`<section class="box"><h2>From your VELA trainer</h2><p class="why">Latest eval at step ${Number(live.step).toLocaleString()}.</p><div class="tw"><table class="tbl"><thead><tr><th>Scenario</th><th class="n">Success</th><th class="n">Mean seconds up</th></tr></thead><tbody>${live.results.map(r=>`<tr><td>${esc(r.name)}</td><td class="n">${Math.round(r.success*100)}%</td><td class="n">${r.mean_seconds}</td></tr>`).join('')}</tbody></table></div></section>`:''}
  <section class="box"><h2>Train and evaluate the G1 with this suite</h2><p class="why">Save the suite as <code>suite.json</code> next to the trainer. Every few rollouts the trainer scores the policy on each scenario and streams the results to <a href="#live">Live training</a> and to this page.</p>
   <div class="toolbar"><button class="btn fill sm" type="button" id="smDl">Download suite.json</button><button class="btn sm" type="button" id="smCp">Copy command</button></div>
   <pre class="code" id="smCmd">python trainer/train_stream.py --model ../vela/public/models/unitree_g1/scene.xml \\\n  --relay ${esc((BT.API||'ws://localhost:8080').replace(/^http/,'ws'))}/ws/train --run g1-${esc(sc.name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''))} \\\n  --push-force ${dr.push_force.join(',')} --friction ${dr.friction.join(',')} --mass-scale ${dr.mass_scale.join(',')} \\\n  --obs-noise ${dr.obs_noise} --action-delay ${dr.action_delay} --eval-suite suite.json</pre>
   <p class="why">The command trains with the selected scenario's randomization; the suite is what it is scored on. Set RELAY_KEY in your shell first.</p></section>`;
  wire(el,su,sc);requestAnimationFrame(()=>play(S.view&&S.view.si===S.scen?S.view.si:S.scen,S.view?S.view.seed:0))});
function wire(el,su,sc){const all=suites(),save=()=>{st.set('bt-suites',all);st.set('bt-sim-t',Date.now())},dr=sc.dr;
  $('smSu').onchange=()=>{S.suite=+$('smSu').value;S.scen=0;S.res=null;S.view=null;BT.route()};
  $('smNewSu').onclick=()=>{const n=prompt('Name the new suite','My suite');if(!n)return;all.push({name:n.slice(0,60),scenarios:[JSON.parse(JSON.stringify(DEF_SUITE.scenarios[0]))]});save();S.suite=all.length-1;S.scen=0;S.res=null;BT.route()};
  $('smRenSu').onclick=()=>{const n=prompt('Rename suite',su.name);if(!n)return;all[S.suite].name=n.slice(0,60);save();BT.route()};
  if($('smDelSu'))$('smDelSu').onclick=()=>{all.splice(S.suite,1);save();S.suite=0;S.res=null;BT.route()};
  el.querySelectorAll('[data-sc]').forEach(b=>b.onclick=()=>{S.scen=+b.dataset.sc;S.view=null;BT.route()});
  $('smAddSc').onclick=()=>{all[S.suite].scenarios.push({name:'Scenario '+(su.scenarios.length+1),dr:JSON.parse(JSON.stringify(dr))});save();S.scen=su.scenarios.length;S.res=null;BT.route()};
  if($('smDelSc'))$('smDelSc').onclick=()=>{all[S.suite].scenarios.splice(S.scen,1);save();S.scen=0;S.res=null;BT.route()};
  const T=all[S.suite].scenarios[S.scen];
  $('smName').onchange=()=>{T.name=$('smName').value.trim().slice(0,60)||'Scenario';save();BT.route()};
  const pair=(id,key,unit)=>{const a=$(id+'0'),b=$(id+'1'),f=()=>{let lo=+a.value,hi=+b.value;if(lo>hi)[lo,hi]=[hi,lo];T.dr[key]=[lo,hi];$(id+'V').textContent=`${lo} – ${hi}${unit}`};a.oninput=b.oninput=f;a.onchange=b.onchange=()=>{f();save();S.res=null;BT.route()}};
  const one=(id,key,unit)=>{const a=$(id),f=()=>{T.dr[key]=+a.value;$(id+'V').textContent=a.value+unit};a.oninput=f;a.onchange=()=>{f();save();S.res=null;BT.route()}};
  pair('smP','push_force',' N');pair('smF','friction','×');pair('smM','mass_scale','×');one('smN','obs_noise','');one('smD','action_delay',' steps');
  el.querySelectorAll('[data-pol]').forEach(c=>c.onchange=()=>{S.pols=POL.map(p=>p.id).filter(id=>el.querySelector(`[data-pol="${id}"]`).checked);S.res=null;BT.route()});
  $('smE').onchange=()=>{S.eps=+$('smE').value};
  $('smRun').onclick=()=>{if(!S.pols.length)return;const r=runSuite(all[S.suite]);S.res=r;st.set('bt-sim-t',Date.now());
    const best=POL.filter(p=>r.out[p.id]).map(p=>[p.n,r.out[p.id].reduce((s,x)=>s+x.sr,0)/su.scenarios.length]).sort((a,b)=>b[1]-a[1])[0];
    BT.journal('sim',`Ran suite “${su.name}”: best ${best[0]} at ${Math.round(best[1]*100)}% average success`,'#sim');BT.route()};
  $('smWatch').onclick=()=>{S.view={si:S.scen,seed:((S.view&&S.view.seed)||0)+1};play(S.scen,S.view.seed)};
  el.querySelectorAll('[data-play]').forEach(b=>b.onclick=()=>{S.scen=+b.dataset.play;S.view={si:S.scen,seed:0};BT.route()});
  el.querySelectorAll('[data-fail]').forEach(b=>b.onclick=()=>{const f=S.res.fails[+b.dataset.fail];S.scen=f.si;S.view={si:f.si,seed:f.e};BT.route();setTimeout(()=>$('smCv').scrollIntoView({block:'center'}),50)});
  if($('smExp'))$('smExp').onclick=()=>{const sc2=su.scenarios[S.scen];BT.newExperiment({title:`Randomization for “${sc2.name}”`,hyp:`Training the G1 with ${sc2.name.toLowerCase()} randomization (${sc2.dr.push_force.join('–')} N shoves, friction ${sc2.dr.friction.join('–')}×, delay ${sc2.dr.action_delay}) raises success on the “${su.name}” suite.`,metric:'Suite success rate (%)',hb:true,cn:'No randomization',cc:'--push-force 40,150 --friction 1,1 --mass-scale 1,1 --obs-noise 0 --action-delay 0',vn:'With randomization',vc:`--push-force ${sc2.dr.push_force.join(',')} --friction ${sc2.dr.friction.join(',')} --mass-scale ${sc2.dr.mass_scale.join(',')} --obs-noise ${sc2.dr.obs_noise} --action-delay ${sc2.dr.action_delay}`})};
  $('smDl').onclick=()=>BT.dl('suite.json',JSON.stringify(su.scenarios,null,1),'application/json');
  $('smCp').onclick=async()=>{try{await navigator.clipboard.writeText($('smCmd').textContent.replace(/\\\n\s*/g,''));BT.say('Copied')}catch(e){}}}
window.addEventListener('bt-eval',e=>{const su=suites()[S.suite];S.live[su.name]={step:e.detail.step,results:(e.detail.results||[]).slice(0,20)};if(BT.view==='sim')BT.route()});
BT.resume.push(()=>{const t=st.get('bt-sim-t',0);if(!t)return null;const su=suites()[S.suite]||suites()[0];return {t,title:'Sim: '+su.name,sub:`${su.scenarios.length} scenarios`,href:'#sim',kind:'Sim playground'}});
})();
