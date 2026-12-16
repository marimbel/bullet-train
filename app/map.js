// Research map: lineage of indexed papers, publication trend, new since last visit, and "Try this paper".
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st,PIDX=BT.PIDX;
const TRACKS=[['robot','Robot learning','#c6f36b'],['human','Learning from human video','#7be3a4'],['vision','Vision','#b794ff'],['llm','Language models','#6fc3ff'],['gen','Generative models and world models','#ffb35c']];
const E=[ // [from, to, track]
 ['1703.06907','1808.00177','robot'],['2108.10470','2109.11978','robot'],['2109.11978','2309.14341','robot'],['1707.06347','2109.11978','robot'],['2109.11978','2502.08844','robot'],
 ['2304.13705','2401.02117','robot'],['2006.11239','2303.04137','robot'],['2303.04137','2403.03954','robot'],['2303.04137','2310.07896','robot'],['2306.14846','2310.07896','robot'],
 ['2212.06817','2307.15818','robot'],['2303.03378','2307.15818','robot'],['2307.15818','2406.09246','robot'],['2310.08864','2406.09246','robot'],['2310.08864','2405.12213','robot'],
 ['2406.09246','2410.24164','robot'],['2210.02747','2410.24164','robot'],['2410.24164','2504.16054','robot'],['2410.24164','2503.14734','robot'],['2406.09246','2506.01844','robot'],['2410.24164','2601.18692','robot'],['2403.12945','2410.24164','robot'],
 ['2203.12601','2410.24221','human'],['2303.04137','2503.00779','human'],['2503.00779','2508.09976','human'],['2410.24221','2505.11709','human'],['2505.11709','2510.21571','human'],['2507.15597','2510.21571','human'],['2406.09246','2507.15597','human'],['2508.09976','2604.27621','human'],
 ['1512.03385','2201.03545','vision'],['1706.03762','2010.11929','vision'],['2010.11929','2103.14030','vision'],['2010.11929','2104.14294','vision'],['2104.14294','2304.07193','vision'],['2010.11929','2111.06377','vision'],
 ['2005.12872','2303.05499','vision'],['2005.12872','2304.08069','vision'],['1506.02640','2304.08069','vision'],['2103.00020','2303.15343','vision'],['2304.02643','2408.00714','vision'],['1703.06870','2304.02643','vision'],['2103.00020','2304.08485','vision'],
 ['1706.03762','2001.08361','llm'],['2001.08361','2203.15556','llm'],['2203.02155','2305.18290','llm'],['2106.09685','2305.14314','llm'],['2402.03300','2501.12948','llm'],['2101.03961','2401.04088','llm'],['2401.04088','2412.19437','llm'],['2210.17323','2306.00978','llm'],
 ['2006.11239','2112.10752','gen'],['2112.10752','2212.09748','gen'],['1803.10122','2301.04104','gen'],['2301.04104','2402.15391','gen'],['2003.08934','2308.04079','gen']];
const EDGES=E.filter(([a,b])=>PIDX[a]&&PIDX[b]);
const trackOf=id=>{const e=EDGES.find(x=>x[1]===id)||EDGES.find(x=>x[0]===id);return e&&e[2]};
const short=t=>{const m=t.match(/\(([^)]{2,16})\)\s*$/);if(m)return m[1].replace(/^introduces /,'');const c=t.split(':')[0];if(c.length<=22)return c;let o='';for(const w of t.split(' ')){if((o+' '+w).trim().length>20)break;o=(o+' '+w).trim()}return o+'…'};
const hid=id=>'#try-'+id.replace('.','_');

function lineageSVG(filter,q){const ids=[...new Set(EDGES.filter(e=>filter==='all'||e[2]===filter).flatMap(e=>[e[0],e[1]]))];if(!ids.length)return '<p class="empty2">No lineage for this track yet.</p>';
  const ys=ids.map(i=>PIDX[i].y),y0=Math.min(...ys),y1=Math.max(...ys),CW=164,BW=150,BH=34,LH=44,X=y=>40+(y-y0)*CW,pos={};
  const tracks=TRACKS.filter(t=>filter==='all'||t[0]===filter);let top=34;const bands=[];
  for(const [tk,tn,col] of tracks){const mine=ids.filter(i=>trackOf(i)===tk).sort((a,b)=>PIDX[a].y-PIDX[b].y);if(!mine.length)continue;const slots={};let rows=1;
    for(const i of mine){const y=PIDX[i].y,r=slots[y]=(slots[y]??-1)+1;rows=Math.max(rows,r+1);pos[i]=[X(y),top+20+r*LH,col]}
    bands.push([tn,top,rows*LH+28,col]);top+=rows*LH+40}
  const W=X(y1)+BW+40,H=top,ql=(q||'').toLowerCase();
  return `<svg viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="Paper lineage by year">
   ${Array.from({length:y1-y0+1},(_,k)=>`<text x="${X(y0+k)+BW/2}" y="18" font-size="12" text-anchor="middle" fill="var(--dusk)">${y0+k}</text><line x1="${X(y0+k)-7}" x2="${X(y0+k)-7}" y1="24" y2="${H}" stroke="var(--ln)" stroke-dasharray="2 4"/>`).join('')}
   ${bands.map(([n,t,h,c])=>`<text x="${W-12}" y="${t+12}" font-size="12" text-anchor="end" fill="${c}">${esc(n)}</text>`).join('')}
   ${EDGES.filter(([a,b])=>pos[a]&&pos[b]).map(([a,b])=>{const [x1,y1_]=pos[a],[x2,y2]=pos[b];return `<path d="M${x1+BW} ${y1_+BH/2} C ${x1+BW+40} ${y1_+BH/2}, ${x2-40} ${y2+BH/2}, ${x2} ${y2+BH/2}" fill="none" stroke="${pos[b][2]}" stroke-opacity=".45" stroke-width="1.5"/>`}).join('')}
   ${Object.entries(pos).map(([i,[x,y,c]])=>{const p=PIDX[i],hit=ql&&(p.t.toLowerCase().includes(ql)||p.a.join(' ').toLowerCase().includes(ql));return `<a href="${hid(i)}"><title>${esc(p.t)} (${p.y})</title><rect x="${x}" y="${y}" width="${BW}" height="${BH}" rx="8" fill="var(--pan)" stroke="${hit?'var(--lime)':c}" stroke-width="${hit?3:1.2}"/><text x="${x+8}" y="${y+21}" font-size="12">${esc(short(p.t))}</text></a>`}).join('')}</svg>`}
function trendSVG(){const by={},doms=new Set();for(const p of Object.values(PIDX)){const d=(p.doms&&p.doms[0])||(p.fams&&p.fams.length?'architectures':'methods');doms.add(d);(by[p.y]||(by[p.y]={}))[d]=(by[p.y][d]||0)+1}
  const years=Object.keys(by).map(Number).sort(),D=[...doms],C=['#c6f36b','#b794ff','#6fc3ff','#ffb35c','#7be3a4','#ff7aa8','#d8c8e4','#8f7aa8'],mx=Math.max(...years.map(y=>Object.values(by[y]).reduce((a,b)=>a+b,0))),W=Math.max(420,years.length*44+60),H=220,bw=28;
  return `<svg viewBox="0 0 ${W} ${H+46}" width="100%" style="max-width:${W}px" role="img" aria-label="Indexed papers per year by area">${years.map((y,i)=>{let acc=0;const x=40+i*44;return D.map((d,k)=>{const v=by[y][d]||0;if(!v)return '';const h=v/mx*(H-20);acc+=h;return `<rect x="${x}" y="${H-acc}" width="${bw}" height="${h}" fill="${C[k%C.length]}"><title>${y} · ${esc(d)}: ${v}</title></rect>`}).join('')+`<text x="${x+bw/2}" y="${H+14}" font-size="11" text-anchor="middle" fill="var(--dusk)">${String(y).slice(2)}</text><text x="${x+bw/2}" y="${H-acc-4}" font-size="11" text-anchor="middle" fill="var(--mu)">${Object.values(by[y]).reduce((a,b)=>a+b,0)}</text>`}).join('')}
   ${D.map((d,k)=>`<g transform="translate(${40+(k%4)*150},${H+24+Math.floor(k/4)*16})"><rect width="10" height="10" fill="${C[k%C.length]}"/><text x="14" y="9" font-size="11" fill="var(--mu)">${esc(d)}</text></g>`).join('')}</svg>`}
let F='all',Q='';
BT.page('map',/^map$/,el=>{const ids=Object.keys(PIDX),seen=st.get('bt-map-seen',null),fresh=seen?ids.filter(i=>!seen.includes(i)).sort((a,b)=>PIDX[b].y-PIDX[a].y):[];
  if(!seen)st.set('bt-map-seen',ids);
  el.innerHTML=`<h1>Research map</h1><p class="lead">How the ideas connect: who built on whom, where the field is moving, and what has been added since you last looked. Click any paper to try it.</p>
  ${fresh.length?`<section class="box hl"><div class="toolbar" style="justify-content:space-between"><h2>New since your last visit <span class="tag new">${fresh.length}</span></h2><button class="btn sm" type="button" id="mpSeen">Mark all as seen</button></div><ul class="list">${fresh.slice(0,12).map(i=>`<li><a href="${hid(i)}">${esc(PIDX[i].t)}</a><small>${PIDX[i].y}</small></li>`).join('')}</ul></section>`:seen?'':`<p class="why">From your next visit, papers added to the index show up here.</p>`}
  <section class="box"><div class="toolbar" style="justify-content:space-between"><h2>Lineage</h2><div class="toolbar"><label for="mpF" class="vh">Track</label><select id="mpF" style="max-width:260px"><option value="all">All tracks</option>${TRACKS.map(t=>`<option value="${t[0]}"${F===t[0]?' selected':''}>${t[1]}</option>`).join('')}</select><label for="mpQ" class="vh">Highlight</label><input id="mpQ" type="search" placeholder="Highlight a title or author" value="${esc(Q)}" style="max-width:240px"></div></div>
   <div class="lineage">${lineageSVG(F,Q)}</div><p class="why">Arrows run from a paper to work that builds on it. ${EDGES.length} curated links across ${ids.length} indexed papers.</p></section>
  <section class="box"><h2>Where the index is growing</h2>${trendSVG()}<p class="why">Papers in the Bullet-Train index per year. For the latest preprints, see <a href="#research">Research search</a> and the <a href="#rag">News digest</a>.</p></section>`;
  const ln=el.querySelector('.lineage');requestAnimationFrame(()=>{ln.scrollLeft=ln.scrollWidth});
  if($('mpSeen'))$('mpSeen').onclick=()=>{st.set('bt-map-seen',ids);BT.route()};
  $('mpF').onchange=()=>{F=$('mpF').value;BT.route()};$('mpQ').onchange=()=>{Q=$('mpQ').value.trim();BT.route()}});

// ---------- Try this paper ----------
function where(id){const out=[];for(const d of BT.TAXO)for(const s of d.subs)for(const m of s.models)if(m.papers.includes(id))out.push({kind:'topic',name:d.name+' › '+s.name,href:`#explore-${d.id}-${s.id}`,m,build:s.build,dom:d.id});
  for(const f of BT.FAMILIES)for(const g of f.groups)for(const m of g.models)if(m.papers.includes(id))out.push({kind:'family',name:f.name+' › '+g.name,href:`#models-${f.id}-${g.id}`,m});
  for(const c of BT.CATS)for(const g of c.groups)for(const m of g.models)if(m.papers.includes(id))out.push({kind:c.key,name:c.label+' › '+g.name,href:`#${c.key}-${g.id}`,m,cat:c.key});return out}
const DOMOF={robotics:'robot',vision:'vision',language:'llm',llm:'llm',multimodal:'mm',driving:'vision'};
const CHECK=[['code','Find the official code and the exact config used for the main table'],['data','Get the same dataset, split and preprocessing'],['budget','Scale the compute: same recipe, fewer steps or a smaller model first'],['eval','Copy the evaluation protocol exactly (episodes, metric, seeds)'],['base','Reproduce the paper\'s baseline before its method'],['seeds','Run 3+ seeds and report mean ± std'],['ablate','Ablate the one component the paper claims matters'],['write','Write down every difference from the paper']];
BT.page('try',/^try-\d{4}_\d{4,5}$/,(el,h)=>{const id=h.slice(4).replace('_','.'),p=PIDX[id];
  if(!p){el.innerHTML=`<h1>Paper not in the index</h1><p class="lead"><a href="${BT.ax(id)}" target="_blank" rel="noopener">Open arXiv ${esc(id)}</a> or search it in <a href="#research">Research</a>.</p>`;return}
  const W=where(id),repo=(W.find(w=>w.m.repo)||{}).m?.repo,from=EDGES.filter(e=>e[1]===id).map(e=>e[0]),to=EDGES.filter(e=>e[0]===id).map(e=>e[1]),ck=st.get('bt-repro-'+id,{}),pinned=BT.isPinned(hid(id));
  const sub=W.find(w=>w.build),dom=sub?sub.build.dom:DOMOF[(W.find(w=>w.dom)||{}).dom]||(W.some(w=>w.cat==='finetuning')?'llm':BT.S.dom),nm=short(p.t);
  el.innerHTML=`<p style="margin:0"><a href="#map">← Research map</a></p><div class="toolbar" style="justify-content:space-between;align-items:flex-start"><h1 style="max-width:30ch">${esc(p.t)}</h1><button class="pin-t" type="button" id="tyPin" aria-pressed="${pinned}">${pinned?'Pinned':'Pin'}</button></div>
   <p class="lead">${p.y} · ${p.a.map(esc).join(', ')}</p>
   <div class="toolbar"><a class="btn sm" href="${BT.ax(id)}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">arXiv</a><a class="btn sm" href="https://arxiv.org/pdf/${id}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">PDF</a><a class="btn sm" href="https://huggingface.co/papers/${id}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Hugging Face page</a>${repo?`<a class="btn sm" href="${BT.gh(repo)}" target="_blank" rel="noopener" style="text-decoration:none;display:inline-flex;align-items:center">Code: ${esc(repo)}</a>`:''}</div>
   ${W.length?`<p class="why">In Bullet-Train: ${W.map(w=>`<a href="${w.href}">${esc(w.name)}</a>`).join(' · ')}</p>`:''}
   <section class="box hl"><h2>Try it</h2><div class="grid3">
    <button type="button" class="tile" id="tyBuild" style="text-align:left;cursor:pointer;font:inherit"><b>Start a reproduction build</b><span>A ${esc(BT.DOMS.find(d=>d[0]===dom)?.[1]||dom)} build named after the paper, with cost, hardware and a plan.</span></button>
    <button type="button" class="tile" id="tyExp" style="text-align:left;cursor:pointer;font:inherit"><b>Test its claim in the Experiment lab</b><span>Baseline vs the paper's method on your setup, over seeds.</span></button>
    ${dom==='robot'?`<a class="tile" href="#lab-arch"><b>Compose it</b><span>Rebuild the policy from parts in the Architecture composer and compare it with your current one.</span></a>`:`<a class="tile" href="#compare"><b>Measure it</b><span>Compare size, compute and latency against alternatives.</span></a>`}</div></section>
   ${from.length||to.length?`<div class="grid2">${from.length?`<section class="box"><h2>Builds on</h2><ul class="list">${from.map(i=>`<li><a href="${hid(i)}">${esc(PIDX[i].t)}</a><small>${PIDX[i].y}</small></li>`).join('')}</ul></section>`:''}${to.length?`<section class="box"><h2>Led to</h2><ul class="list">${to.map(i=>`<li><a href="${hid(i)}">${esc(PIDX[i].t)}</a><small>${PIDX[i].y}</small></li>`).join('')}</ul></section>`:''}</div>`:''}
   <section class="box"><div class="toolbar" style="justify-content:space-between"><h2>Reproduction checklist</h2><span class="tag">${CHECK.filter(c=>ck[c[0]]).length} of ${CHECK.length}</span></div>${CHECK.map(([k,t])=>`<label class="chk"><input type="checkbox" data-rk="${k}"${ck[k]?' checked':''}> ${esc(t)}</label>`).join('')}</section>`;
  $('tyPin').onclick=()=>{if(BT.isPinned(hid(id)))BT.unpin(hid(id));else BT.pin({title:p.t,href:hid(id),kind:'Paper'});BT.route()};
  $('tyBuild').onclick=()=>{BT.S={...BT.BASE,...(sub?sub.build:{dom}),dom,name:('Reproduce '+nm).slice(0,60),desc:`Reproduce “${p.t}” (${p.y}, arXiv ${id}) at a budget I can afford.`,goal:'Match the paper\'s main result within seed noise'};
    if(!BT.TASKS[dom].some(t=>t[0]===BT.S.task))BT.S.task=BT.TASKS[dom][0][0];BT.curId=null;BT.psec=0;BT.fill();BT.update();BT.goStep(1);BT.journal('paper',`Started reproducing ${nm}`,hid(id));BT.go('#build')};
  $('tyExp').onclick=()=>BT.newExperiment({title:'Reproduce: '+nm,hyp:`${nm} improves on its baseline in my setting, as “${p.t}” reports.`,metric:'Main metric from the paper',hb:true,cn:'Paper\'s baseline',cc:'Baseline from the paper\'s main table, same data, budget and evaluation',vn:nm,vc:`Method from arXiv ${id}${repo?', using '+repo:''}`});
  el.querySelectorAll('[data-rk]').forEach(c=>c.onchange=()=>{const d=st.get('bt-repro-'+id,{});d[c.dataset.rk]=c.checked;st.set('bt-repro-'+id,d);el.querySelector('.box:last-child .tag').textContent=`${CHECK.filter(x=>d[x[0]]).length} of ${CHECK.length}`})});
})();
