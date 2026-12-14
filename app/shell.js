// Bullet-Train shell: grouped navigation, Home ("Continue where you left off"), modes, command palette, pins, projects.
(()=>{
const BT=window.BT;if(!BT)return;
const $=id=>document.getElementById(id),esc=BT.esc;
const st=BT.st={get(k,d){try{const v=localStorage.getItem(k);return v?JSON.parse(v):d}catch(e){return d}},set(k,v){try{localStorage.setItem(k,JSON.stringify(v))}catch(e){}}};
const ago=t=>{const s=(Date.now()-t)/1e3;return s<60?'just now':s<3600?Math.round(s/60)+' min ago':s<86400?Math.round(s/3600)+' h ago':Math.round(s/86400)+' d ago'};
BT.ago=ago;
BT.go=h=>{if(location.hash===h)BT.route();else location.hash=h};
BT.dl=(name,text,type)=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:type||'text/plain'}));a.download=name;document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove()},500)};
const live=document.createElement('div');live.className='vh';live.setAttribute('aria-live','polite');document.body.appendChild(live);
BT.say=m=>{live.textContent='';setTimeout(()=>live.textContent=m,30)};

// ---------- Pages registered by the modules ----------
let lastMain=[...document.querySelectorAll('main[data-view]')].pop();
BT.page=(name,match,render)=>{let el=document.querySelector(`main[data-view="${name}"]`);
  if(!el){el=document.createElement('main');el.className='pg';el.dataset.view=name;el.id='v-'+name;el.hidden=true;lastMain.after(el);lastMain=el}
  BT.registerView(name,{match,render:h=>render(el,h)});return el};

// ---------- Navigation model ----------
const NAV=[
 {id:'build',name:'Build',items:[['build','Build','#build'],['builds','My builds','#builds'],['projects','Projects','#projects'],['start','First projects','#start','beginner'],['datacheck','Dataset checker','#datacheck'],['diff','Diff builds','#diff'],['deploy','Deploy & model card','#deploy','expert']]},
 {id:'learn',name:'Learn',items:[['explore','Explore','#explore'],['models','Models','#models'],['training','Training','#training'],['finetuning','Fine-tuning','#finetuning'],['papers','Papers & authors','#papers'],['paths','Learning paths','#paths','student'],['glossary','Glossary','#glossary','beginner']]},
 {id:'labs',name:'Labs',items:[['lab-exp','Experiment lab','#lab-exp'],['lab-arch','Architecture composer','#lab-arch'],['lab-video','Video → Robot','#lab-video'],['sim','Sim playground','#sim'],['compare','Compare','#compare']]},
 {id:'train',name:'Train',items:[['live','Live training','#live'],['runs','Runs & Doctor','#runs','expert'],['sweeps','Sweep planner','#sweeps','expert']]},
 {id:'news',name:'News',items:[['map','Research map','#map'],['research','Research search','#research'],['rag','News digest','#rag']]}];
BT.NAV=NAV;
const ALIAS={try:'map',share:'build',open:'build',home:'home'};
const LEVEL={beginner:0,student:1,expert:2},ML={beginner:0,student:1,expert:2};
const visible=it=>!it[3]||ML[it[3]]<=LEVEL[mode()];
const findItem=v=>{v=ALIAS[v]||v;for(const g of NAV)for(const it of g.items)if(it[0]===v)return [g,it];return [null,null]};
BT.titleFor=(v,h)=>{if(v==='home')return 'Home';const [,it]=findItem(v);let t=it?it[1]:v;
  const rest=(h||'').replace(/^[a-z]+(-[a-z]+)?-?/,m=>m.startsWith(v)?'':m);
  if(h&&h!==v&&h.startsWith(v+'-')){const tail=h.slice(v.length+1).split('-').map(w=>w[0].toUpperCase()+w.slice(1)).join(' ');t+=' › '+tail}
  return t};

// ---------- Modes ----------
const MODES=[['beginner','Beginner','#e2d3f8','Plain words, a glossary on hover, and first projects that finish in an afternoon.'],
  ['student','Student','#7a3b8f','Notebooks to download or open in Colab, why each value is chosen, learning paths, reproducing papers.'],
  ['expert','Expert','#b794ff','Import runs and diagnose them, sanity checks, sweep planning, deploy targets and a model card.']];
BT.MODES=MODES;
function mode(){return document.documentElement.dataset.mode||'expert'}
BT.mode=mode;
function setMode(m,quiet){if(!LEVEL.hasOwnProperty(m))return;document.documentElement.dataset.mode=m;st.set('bt-mode',m);
  modeBtnUI();BT.stepsUI();try{BT.render()}catch(e){}
  for(const f of BT._modeHooks)try{f(m)}catch(e){console.error(e)}
  if(!quiet){BT.say(MODES.find(x=>x[0]===m)[1]+' mode');BT.route()}}
BT._modeHooks=[];BT.onMode=f=>BT._modeHooks.push(f);BT.setMode=setMode;
document.documentElement.dataset.mode=st.get('bt-mode','expert');

// ---------- Header ----------
const top=document.querySelector('header.top'),tabs=top.querySelector('.tabs');
const logo=top.querySelector('.logo');
if(logo&&!logo.closest('a')){const a=document.createElement('a');a.href='#home';a.className='logo';a.setAttribute('aria-label','Bullet-Train home');a.style.cssText='text-decoration:none;color:inherit';a.innerHTML=logo.innerHTML;logo.replaceWith(a)}
tabs.classList.add('groups');tabs.setAttribute('aria-label','Sections');
tabs.innerHTML=`<a href="#home" data-g="home">Home</a>`+NAV.map(g=>`<a href="${g.items[0][2]}" data-g="${g.id}">${g.name}</a>`).join('');
const hx=document.createElement('div');hx.className='hx';
hx.innerHTML=`<button type="button" class="kbtn" id="palB" aria-label="Search everything (Ctrl K)"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><span>Search</span><kbd>${/Mac|iP/.test(navigator.platform)?'⌘':'Ctrl'} K</kbd></button>
 <button type="button" class="mbtn" id="modeB" aria-haspopup="true" aria-expanded="false" aria-controls="modeM"></button>
 <div class="mmenu" id="modeM" role="menu" hidden>${MODES.map(([k,n,c,d])=>`<button type="button" role="menuitemradio" data-mode="${k}"><i class="mdot" style="background:${c}"></i><b>${n}</b><span>${d}</span></button>`).join('')}</div>`;
$('newB').before(hx);
function modeBtnUI(){const m=MODES.find(x=>x[0]===mode());$('modeB').innerHTML=`<i class="mdot" style="background:${m[2]}"></i>${m[1]}<span class="vh"> mode, change</span>`;
  document.querySelectorAll('#modeM [data-mode]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.mode===m[0])))}
modeBtnUI();
const closeModeM=()=>{$('modeM').hidden=true;$('modeB').setAttribute('aria-expanded','false')};
$('modeB').addEventListener('click',()=>{const o=$('modeM').hidden;$('modeM').hidden=!o;$('modeB').setAttribute('aria-expanded',String(o));if(o)$('modeM').querySelector('[aria-checked=true]').focus()});
$('modeM').addEventListener('click',e=>{const b=e.target.closest('[data-mode]');if(b){st.set('bt-mode-picked',1);setMode(b.dataset.mode);closeModeM();$('modeB').focus()}});
$('modeM').addEventListener('keydown',e=>{const it=[...$('modeM').querySelectorAll('button')],i=it.indexOf(document.activeElement);
  if(e.key==='ArrowDown'){e.preventDefault();it[(i+1)%3].focus()}else if(e.key==='ArrowUp'){e.preventDefault();it[(i+2)%3].focus()}else if(e.key==='Escape'){closeModeM();$('modeB').focus()}});
document.addEventListener('click',e=>{if(!e.target.closest('#modeM,#modeB'))closeModeM()});

const row=document.createElement('nav');row.className='secrow';row.id='secRow';row.setAttribute('aria-label','Pages in this section');top.after(row);
function rowUI(v){const [g]=findItem(v);if(!g||v==='home'){row.hidden=true;return}row.hidden=false;
  const cur=ALIAS[v]||v,pinned=isPinned(location.hash||'#'+v);
  row.innerHTML=`<span class="gname">${g.name}</span>`+g.items.filter(visible).map(it=>`<a href="${it[2]}"${it[0]===cur?' aria-current="page"':''}>${esc(it[1])}</a>`).join('')+
   `<span style="flex:1"></span><button type="button" class="pin-t" id="pinPage" aria-pressed="${pinned}">${pinned?'Pinned':'Pin this page'}</button>`;
  $('pinPage').onclick=()=>{const h=location.hash||'#'+v;if(isPinned(h))unpin(h);else pin({title:BT.titleFor(BT.view,location.hash.slice(1)),href:h,kind:'page'});rowUI(v)}}
function tabsUI(v){const [g]=findItem(v),gid=v==='home'?'home':g&&g.id;tabs.querySelectorAll('a').forEach(a=>a.setAttribute('aria-current',a.dataset.g===gid?'page':'false'))}

// ---------- History ("Continue where you left off") ----------
BT.resume=[];
function track(v,h){if(v==='home'||/^share=/.test(h))return;const key=h||v,hist=st.get('bt-history',[]).filter(x=>x.h!==key);
  hist.unshift({h:key,v,title:BT.titleFor(v,h),t:Date.now()});st.set('bt-history',hist.slice(0,30))}

// ---------- Pins ----------
const pins=()=>st.get('bt-pins',[]);
function isPinned(h){return pins().some(p=>p.href===h)}
function pin(p){const a=pins().filter(x=>x.href!==p.href);a.unshift({...p,t:Date.now()});st.set('bt-pins',a.slice(0,40));pinsUI();BT.say('Pinned '+p.title)}
function unpin(h){st.set('bt-pins',pins().filter(x=>x.href!==h));pinsUI()}
BT.pin=pin;BT.unpin=unpin;BT.isPinned=isPinned;
const pinB=document.createElement('button');pinB.type='button';pinB.className='pinbtn';pinB.id='pinB';pinB.setAttribute('aria-expanded','false');pinB.setAttribute('aria-controls','pinP');
const pinP=document.createElement('div');pinP.className='pinpanel';pinP.id='pinP';pinP.hidden=true;pinP.setAttribute('role','dialog');pinP.setAttribute('aria-label','Pinned items');
document.body.append(pinB,pinP);
const pinRow=p=>`<li><a href="${esc(p.href)}"${/^https:/.test(p.href)?' target="_blank" rel="noopener"':''}>${esc(p.title)}</a><span style="display:flex;gap:4px;align-items:center"><small>${esc(p.kind||'')}</small><button type="button" class="pinx" data-unpin="${esc(p.href)}" aria-label="Unpin ${esc(p.title)}">✕</button></span></li>`;
function pinsUI(){const a=pins();pinB.hidden=!a.length;pinB.textContent=`Pins · ${a.length}`;
  pinP.innerHTML=`<div style="display:flex;justify-content:space-between;align-items:center"><b>Pinned</b><button type="button" class="pinx" id="pinClose" aria-label="Close pins">✕</button></div><ul class="list">${a.map(pinRow).join('')}</ul><p class="why" style="margin:0">Pin pages, papers and experiments from any section row or the search (Shift+Enter).</p>`;
  if(!a.length)setPins(false)}
function setPins(o){pinP.hidden=!o;pinB.setAttribute('aria-expanded',String(o))}
pinB.onclick=()=>setPins(pinP.hidden);
document.addEventListener('click',e=>{const u=e.target.closest('[data-unpin]');if(u){unpin(u.dataset.unpin);const v=BT.view;rowUI(v);if(v==='home')BT.route();return}
  if(e.target.id==='pinClose'){setPins(false);pinB.focus();return}
  if(!pinP.hidden&&!e.target.closest('#pinP,#pinB'))setPins(false);
  if(e.target.closest('#pinP a'))setPins(false)});
pinsUI();

// ---------- Projects and the journal ----------
const projs=()=>st.get('bt-projects',[]);
const active=()=>projs().find(p=>p.id===st.get('bt-proj',''));
BT.project=active;
BT.journal=(kind,text,href)=>{const e={t:Date.now(),kind,text:String(text).slice(0,400),href:href||''};const a=projs(),p=a.find(x=>x.id===st.get('bt-proj',''));
  if(p){p.log=[e,...(p.log||[])].slice(0,300);st.set('bt-projects',a)}else st.set('bt-log',[e,...st.get('bt-log',[])].slice(0,200))};
document.addEventListener('click',e=>{if(e.target.closest('#saveB')||(e.target.closest('#nextS')&&BT.step===6))setTimeout(()=>{const b=BT.BUILDS.find(x=>x.id===BT.curId);if(b)BT.journal('build',`Saved build “${b.s.name}”`,'#open-'+b.id)},0)});

BT.page('projects',/^projects(-[a-z0-9]+)?$/,(el,h)=>{
  const a=projs(),sel=h.startsWith('projects-')?a.find(p=>p.id===h.slice(9)):null;
  if(sel){const act=st.get('bt-proj','')===sel.id;
    el.innerHTML=`<p style="margin:0"><a href="#projects">← All projects</a></p><div class="toolbar" style="justify-content:space-between"><h1>${esc(sel.name)}</h1><div class="toolbar">${act?'<span class="tag ok">Active: new work is logged here</span>':'<button class="btn fill sm" id="pjAct" type="button">Make active</button>'}<button class="btn sm" id="pjExport" type="button">Export journal</button></div></div>
     ${sel.goal?`<p class="lead">${esc(sel.goal)}</p>`:''}
     <div class="grid2"><section class="box"><h2>Add to the journal</h2><label for="pjNote">Note, result or idea</label><textarea id="pjNote" rows="3" placeholder="Tried DrQ-v2 with random shifts of 4 px; success 62% → 71% over 5 seeds."></textarea><div class="toolbar"><button class="btn fill sm" id="pjAdd" type="button">Add note</button><button class="btn sm" id="pjBuild" type="button">Attach current build</button></div></section>
     <section class="box"><h2>In this project</h2><dl class="kv"><dt>Started</dt><dd>${new Date(sel.created).toLocaleDateString()}</dd><dt>Entries</dt><dd>${(sel.log||[]).length}</dd><dt>Builds</dt><dd>${(sel.log||[]).filter(x=>x.kind==='build').length}</dd><dt>Experiments</dt><dd>${(sel.log||[]).filter(x=>x.kind==='experiment').length}</dd></dl></section></div>
     <section class="box"><h2>Timeline</h2>${(sel.log||[]).length?`<ol class="journal">${sel.log.map(x=>`<li><small>${new Date(x.t).toLocaleString()} · ${esc(x.kind)}</small>${x.href?`<a href="${esc(x.href)}">${esc(x.text)}</a>`:esc(x.text)}</li>`).join('')}</ol>`:'<p class="empty2">Nothing yet. While this project is active, saved builds, experiments, compositions, video sessions and sim suites are logged here on their own.</p>'}</section>`;
    const upd=f=>{const all=projs(),p=all.find(x=>x.id===sel.id);f(p);st.set('bt-projects',all);BT.route()};
    if($('pjAct'))$('pjAct').onclick=()=>{st.set('bt-proj',sel.id);BT.route()};
    $('pjAdd').onclick=()=>{const t=$('pjNote').value.trim();if(t)upd(p=>p.log=[{t:Date.now(),kind:'note',text:t.slice(0,2000)},...(p.log||[])])};
    $('pjBuild').onclick=()=>{const S=BT.S;upd(p=>p.log=[{t:Date.now(),kind:'build',text:`Build “${S.name||'Untitled'}”: ${BT.plan(S).title}`,href:BT.curId?'#open-'+BT.curId:'#build'},...(p.log||[])])};
    $('pjExport').onclick=()=>BT.dl(sel.name.replace(/[^\w -]/g,'')+' journal.md',`# ${sel.name}\n\n${sel.goal||''}\n\n`+(sel.log||[]).map(x=>`- ${new Date(x.t).toISOString().slice(0,16).replace('T',' ')} · ${x.kind}: ${x.text}`).join('\n'),'text/markdown');
    return}
  const loose=st.get('bt-log',[]),act=st.get('bt-proj','');
  el.innerHTML=`<h1>Projects</h1><p class="lead">A project collects the builds, experiments and notes for one question, with a dated journal, so you can pick up a line of work weeks later.</p>
   <section class="box"><h2>New project</h2><div class="formg"><div><label for="pjName">Name</label><input id="pjName" placeholder="Pixel RL for the G1 balance task"></div><div class="wide"><label for="pjGoal">What are you trying to find out?</label><input id="pjGoal" placeholder="Does random-shift augmentation close the gap between sim and real?"></div></div><div><button class="btn fill sm" id="pjNew" type="button">Create and make active</button></div></section>
   ${a.length?`<div class="grid3">${a.map(p=>`<a class="tile" href="#projects-${p.id}"><b>${esc(p.name)}</b><span>${esc(p.goal||'')}</span><small>${(p.log||[]).length} entries · ${p.log&&p.log[0]?'last '+ago(p.log[0].t):'started '+ago(p.created)}${p.id===act?' · active':''}</small></a>`).join('')}</div>`:''}
   ${act?`<p class="why">New work is being logged to the active project. <button class="btn sm" id="pjNone" type="button">Stop logging to a project</button></p>`:''}
   ${loose.length?`<section class="box"><h2>Not in a project</h2><ol class="journal">${loose.slice(0,20).map(x=>`<li><small>${ago(x.t)} · ${esc(x.kind)}</small>${x.href?`<a href="${esc(x.href)}">${esc(x.text)}</a>`:esc(x.text)}</li>`).join('')}</ol></section>`:''}`;
  $('pjNew').onclick=()=>{const n=$('pjName').value.trim();if(!n){$('pjName').focus();return}const p={id:Date.now().toString(36),name:n.slice(0,120),goal:$('pjGoal').value.trim().slice(0,400),created:Date.now(),log:[]};
    st.set('bt-projects',[p,...a]);st.set('bt-proj',p.id);BT.go('#projects-'+p.id)};
  if($('pjNone'))$('pjNone').onclick=()=>{st.set('bt-proj','');BT.route()};
});

// ---------- Open a saved build by link ----------
BT.openBuild=id=>{const b=BT.BUILDS.find(x=>x.id===id);if(!b)return false;BT.S={...BT.BASE,...b.s};BT.curId=b.id;BT.psec=0;BT.fill();BT.update();BT.goStep(4);return true};
BT.page('open',/^open-[a-z0-9]+$/,(el,h)=>{if(BT.openBuild(h.slice(5)))location.replace('#build');else{el.innerHTML='<h1>Build not found</h1><p class="lead">It may have been deleted on this device. <a href="#builds">See your builds</a>.</p>'}});

// ---------- Home ----------
const MODE_TILES={beginner:[['#start','First projects','Four small projects with notebooks, each about an afternoon.'],['#build','Plan in plain words','The build shows five short sections with no jargon.'],['#glossary','Glossary','Every term, one sentence each. Dotted words show it on hover.']],
  student:[['#paths','Learning paths','Ordered papers and pages from basics to the current state of the art.'],['#map','Reproduce a paper','Pick a paper on the map and turn it into a build and an experiment.'],['#build','Notebook for any build','Step 4 has a notebook to download or open in Colab.']],
  expert:[['#runs','Runs & Doctor','Import a W&B or CSV log and get a diagnosis.'],['#sweeps','Sweep planner','Pick parameters and a budget; get trials, cost and a sweep config.'],['#deploy','Deploy & model card','Quantization, latency by target, and a model card to publish.']]};
BT.page('home',/^home$/,el=>{
  const S=BT.S,o=BT.plan(S),m=mode(),hist=st.get('bt-history',[]).filter(x=>x.v!=='build'),cards=[];
  cards.push({t:+(st.get('bt-draft-t',0))||Date.now(),title:`Build: ${S.name||o.title}`,sub:`Step ${BT.step} of 6${BT.step===4?' · Plan':''} · ${o.title}`,href:'#build',kind:'Build'});
  for(const f of BT.resume)try{const c=f();if(c)cards.push(c)}catch(e){}
  cards.sort((a,b)=>b.t-a.t);
  const proj=active(),p=pins(),first=!st.get('bt-mode-picked',0);
  el.innerHTML=`${first?`<section class="box hl"><h2>How do you want Bullet-Train to talk to you?</h2><p class="why">You can change this any time from the mode button at the top. Nothing is hidden for good: every tool is in search.</p><div class="modecards" role="radiogroup" aria-label="Mode">${MODES.map(([k,n,,d])=>`<button type="button" role="radio" class="modecard mc-${k.slice(0,3)}" data-pick="${k}" aria-checked="${k===m}"><b>${n}</b><span>${d}</span></button>`).join('')}</div></section>`:''}
   <div><h1>Continue where you left off</h1><p class="lead">Your latest work on this device, newest first.</p></div>
   <div class="grid3">${cards.slice(0,6).map(c=>`<a class="tile" href="${esc(c.href)}"><small>${esc(c.kind)} · ${ago(c.t)}</small><b>${esc(c.title)}</b><span>${esc(c.sub||'')}</span></a>`).join('')}</div>
   ${hist.length?`<section class="box"><h2>Recently viewed</h2><ul class="list">${hist.slice(0,6).map(x=>`<li><a href="#${esc(x.h)}">${esc(x.title)}</a><small>${ago(x.t)}</small></li>`).join('')}</ul></section>`:''}
   <div class="grid2">
    <section class="box"><h2>${proj?'Project: '+esc(proj.name):'Projects'}</h2>${proj?`${(proj.log||[]).length?`<ol class="journal">${proj.log.slice(0,4).map(x=>`<li><small>${ago(x.t)} · ${esc(x.kind)}</small>${x.href?`<a href="${esc(x.href)}">${esc(x.text)}</a>`:esc(x.text)}</li>`).join('')}</ol>`:'<p class="empty2">No entries yet.</p>'}<a href="#projects-${proj.id}">Open the journal</a>`:'<p>Group builds, experiments and notes for one question, with a dated journal.</p><a href="#projects">Start a project</a>'}</section>
    <section class="box"><h2>Pinned</h2>${p.length?`<ul class="list">${p.slice(0,6).map(pinRow).join('')}</ul>`:'<p class="empty2">Pin pages, papers and experiments with “Pin this page” or Shift+Enter in search.</p>'}</section>
   </div>
   <div><h2 style="font-size:22px">For ${MODES.find(x=>x[0]===m)[1].toLowerCase()} mode</h2></div>
   <div class="grid3">${MODE_TILES[m].map(([h,t,d])=>`<a class="tile" href="${h}"><b>${t}</b><span>${d}</span></a>`).join('')}</div>
   <div><h2 style="font-size:22px">Labs</h2></div>
   <div class="grid3"><a class="tile" href="#lab-exp"><b>Experiment lab</b><span>State a hypothesis, run control and variant over seeds, and get a verdict with a confidence interval.</span></a><a class="tile" href="#lab-arch"><b>Architecture composer</b><span>Snap an encoder, backbone, policy head and learning method together; see cost and compatibility.</span></a><a class="tile" href="#lab-video"><b>Video → Robot</b><span>Track hands in your own videos, check quality, preview retargeting, export a dataset.</span></a><a class="tile" href="#sim"><b>Sim playground</b><span>Randomize the world, run policies side by side, keep the failures, save eval suites.</span></a></div>`;
  el.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>{st.set('bt-mode-picked',1);setMode(b.dataset.pick)});
});
// remember when the build last changed so Home can sort it
BT.onRender(()=>st.set('bt-draft-t',Date.now()));

// ---------- Command palette ----------
const pal=document.createElement('div');pal.className='pal';pal.id='pal';pal.hidden=true;
pal.innerHTML=`<div class="palbox" role="dialog" aria-modal="true" aria-label="Search everything"><input id="palIn" type="text" role="combobox" aria-expanded="true" aria-controls="palRes" aria-autocomplete="list" placeholder="Search pages, papers, models, builds, actions…" autocomplete="off"><div class="palres" id="palRes" role="listbox"></div><div class="palhint">↑↓ to move · Enter to open · Shift+Enter to pin · Esc to close</div></div>`;
document.body.appendChild(pal);
let IDX=null,res=[],sel=0,palFrom=null;
function buildIdx(){const a=[];
  for(const g of NAV)for(const it of g.items)a.push({k:'Page',t:it[1],s:g.name,h:it[2]});
  a.push({k:'Page',t:'Home',s:'Continue where you left off',h:'#home'});
  a.push({k:'Action',t:'New build',run:()=>$('newB').click()});
  for(const [k,n] of MODES)a.push({k:'Action',t:`Switch to ${n} mode`,run:()=>{st.set('bt-mode-picked',1);setMode(k)}});
  a.push({k:'Action',t:'New project',h:'#projects'},{k:'Action',t:'New experiment',h:'#lab-exp'},{k:'Action',t:'Share this build as a link',h:'#build',run:()=>BT.share&&BT.share()});
  for(const b of BT.BUILDS)a.push({k:'Build',t:b.s.name||'Untitled build',s:'Saved '+ago(b.savedAt),h:'#open-'+b.id});
  for(const p of projs())a.push({k:'Project',t:p.name,s:p.goal,h:'#projects-'+p.id});
  for(const d of BT.TAXO)for(const s of d.subs){a.push({k:'Topic',t:s.name,s:d.name,h:`#explore-${d.id}-${s.id}`});for(const m of s.models)a.push({k:'Model',t:m.name,s:d.name+' › '+s.name,h:`#explore-${d.id}-${s.id}`})}
  for(const f of BT.FAMILIES)for(const g of f.groups){a.push({k:'Topic',t:g.name,s:f.name,h:`#models-${f.id}-${g.id}`});for(const m of g.models)a.push({k:'Model',t:m.name,s:f.name,h:`#models-${f.id}-${g.id}`})}
  for(const c of BT.CATS)for(const g of c.groups){a.push({k:c.label,t:g.name,s:c.title,h:`#${c.key}-${g.id}`});for(const m of g.models)a.push({k:'Method',t:m.name,s:g.name,h:`#${c.key}-${g.id}`})}
  for(const p of Object.values(BT.PIDX))a.push({k:'Paper',t:p.t,s:`${p.y} · ${p.a.slice(0,3).join(', ')}${p.a.length>3?' et al.':''}`,h:'#try-'+p.id.replace('.','_')});
  for(const g of (BT.GLOSSARY||[]))a.push({k:'Term',t:g[0],s:g[1],h:'#glossary-'+g[0].toLowerCase().replace(/[^a-z0-9]+/g,'-')});
  for(const x of a)x.l=(x.t+' '+(x.s||'')).toLowerCase();return a}
const KORD={Action:0,Page:1,Build:2,Project:2,Topic:3,Model:4,Training:5,'Fine-tuning':5,Method:5,Term:6,Paper:7};
function search(q){q=q.trim().toLowerCase();const ws=q.split(/\s+/).filter(Boolean);
  if(!ws.length){const hist=st.get('bt-history',[]).slice(0,6).map(x=>({k:'Recent',t:x.title,h:'#'+x.h}));return [...hist,...IDX.filter(x=>x.k==='Action'||x.k==='Page').slice(0,14)]}
  return IDX.filter(x=>ws.every(w=>x.l.includes(w))).map(x=>({x,r:(x.t.toLowerCase().startsWith(q)?0:x.t.toLowerCase().includes(q)?1:2)*10+(KORD[x.k]??5)})).sort((a,b)=>a.r-b.r).slice(0,40).map(y=>y.x)}
function palUI(){$('palRes').innerHTML=res.length?res.map((x,i)=>`<button type="button" role="option" id="po${i}" data-i="${i}" aria-selected="${i===sel}"><span class="k">${esc(x.k)}</span><span class="t">${esc(x.t)}${x.s?` <span style="color:var(--dusk)">· ${esc(x.s)}</span>`:''}</span></button>`).join(''):'<p class="why" style="padding:12px">Nothing matches. Try fewer words.</p>';
  $('palIn').setAttribute('aria-activedescendant',res.length?'po'+sel:'');const c=$('po'+sel);if(c)c.scrollIntoView({block:'nearest'})}
function openPal(){IDX=buildIdx();palFrom=document.activeElement;pal.hidden=false;$('palIn').value='';res=search('');sel=0;palUI();$('palIn').focus()}
function closePal(){pal.hidden=true;if(palFrom&&palFrom.focus)palFrom.focus()}
function act(i,pinIt){const x=res[i];if(!x)return;
  if(pinIt&&x.h){pin({title:x.t,href:x.h,kind:x.k});return}
  closePal();if(x.run)x.run();if(x.h&&!(x.run&&x.h==='#build'&&location.hash==='#build'))BT.go(x.h)}
BT.palette=openPal;
$('palB').onclick=openPal;
$('palIn').addEventListener('input',()=>{res=search($('palIn').value);sel=0;palUI()});
$('palIn').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();sel=Math.min(res.length-1,sel+1);palUI()}else if(e.key==='ArrowUp'){e.preventDefault();sel=Math.max(0,sel-1);palUI()}
  else if(e.key==='Enter'){e.preventDefault();act(sel,e.shiftKey)}else if(e.key==='Escape'){e.preventDefault();closePal()}});
$('palRes').addEventListener('click',e=>{const b=e.target.closest('[data-i]');if(b)act(+b.dataset.i,e.shiftKey)});
pal.addEventListener('click',e=>{if(e.target===pal)closePal()});
document.addEventListener('keydown',e=>{const typing=/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)||document.activeElement.isContentEditable;
  if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();pal.hidden?openPal():closePal()}
  else if(e.key==='/'&&!typing&&pal.hidden){e.preventDefault();openPal()}});

// ---------- Route hook ----------
BT.onRoute((v,h)=>{tabsUI(v);rowUI(v);track(v,h);document.title=(v==='home'?'':BT.titleFor(v,h)+' · ')+'Bullet-Train'});
})();
