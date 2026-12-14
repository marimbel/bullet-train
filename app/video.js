// Video → Robot lab: track hands in your own videos (MediaPipe, in the browser), check quality,
// preview retargeting to a gripper, and export a dataset for LeRobot. Nothing is uploaded.
(()=>{
const BT=window.BT;if(!BT||!BT.page)return;
const $=id=>document.getElementById(id),esc=BT.esc,st=BT.st;
const MPV='0.10.14',CDN=`https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${MPV}`;
const MODEL='https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
const EDGES=[[0,1],[1,2],[2,3],[3,4],[0,5],[5,6],[6,7],[7,8],[5,9],[9,10],[10,11],[11,12],[9,13],[13,14],[14,15],[15,16],[13,17],[17,18],[18,19],[19,20],[0,17]];
const CLIPS=[];let sel=-1,lm=null,busy=false,SMOOTH=.5,HAND='Right',FPS=15,playRAF=0;
let tracker=null,TS=0;
async function getTracker(){if(tracker)return tracker;const v=await import(/* webpackIgnore: true */`${CDN}/vision_bundle.mjs`);
  const fs=await v.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
  const mk=d=>v.HandLandmarker.createFromOptions(fs,{baseOptions:{modelAssetPath:MODEL,delegate:d},runningMode:'VIDEO',numHands:2,minHandDetectionConfidence:.5,minTrackingConfidence:.5});
  try{tracker=await mk('GPU')}catch(e){tracker=await mk('CPU')}return tracker}
const seek=(v,t)=>new Promise(r=>{const on=()=>{v.removeEventListener('seeked',on);r()};v.addEventListener('seeked',on);v.currentTime=t});

// ---------- Processing ----------
async function processClip(c,onProg){const tr=await getTracker(),v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';v.src=c.url;
  await new Promise((res,rej)=>{v.onloadeddata=res;v.onerror=()=>rej(new Error('This browser cannot decode that video. Try MP4 (H.264) or WebM.'))});
  c.dur=v.duration;c.w=v.videoWidth;c.h=v.videoHeight;const n=Math.min(900,Math.floor(c.dur*FPS)),frames=[];
  for(let i=0;i<n;i++){const t=i/FPS;await seek(v,t);const r=tr.detectForVideo(v,TS+=Math.max(1,Math.round(1000/FPS)));
    frames.push({t,hands:(r.landmarks||[]).map((l,k)=>({side:r.handednesses?.[k]?.[0]?.categoryName||r.handedness?.[k]?.[0]?.categoryName||'?',score:r.handednesses?.[k]?.[0]?.score??r.handedness?.[k]?.[0]?.score??0,lm:l.map(p=>[+p.x.toFixed(4),+p.y.toFixed(4),+p.z.toFixed(4)])}))});
    if(i%5===0)onProg&&onProg(i/n)}
  c.frames=frames;c.qa=qa(c);c.traj=retarget(c);return c}
// MediaPipe labels handedness as seen in the image; for a selfie (mirrored) view the labels swap.
function pickHand(f){if(!f.hands.length)return null;return f.hands.find(h=>h.side===HAND)||(f.hands.length===1?f.hands[0]:f.hands.sort((a,b)=>b.score-a.score)[0])}
const d2=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
function qa(c){const F=c.frames,n=F.length,det=F.filter(f=>f.hands.length).length,R=[];let gap=0,g=0,edge=0,small=0,sc=[],jit=[];
  for(const f of F){if(!f.hands.length){g++;gap=Math.max(gap,g);continue}g=0;const h=pickHand(f);sc.push(h.score);
    if(h.lm.some(p=>p[0]<.02||p[0]>.98||p[1]<.02||p[1]>.98))edge++;if(d2(h.lm[0],h.lm[9])<.05)small++}
  for(let i=1;i<n-1;i++){const a=pickHand(F[i-1]),b=pickHand(F[i]),c2=pickHand(F[i+1]);if(a&&b&&c2){const w=b.lm[0],m=[(a.lm[0][0]+c2.lm[0][0])/2,(a.lm[0][1]+c2.lm[0][1])/2];jit.push(d2(w,m)/Math.max(.02,d2(b.lm[0],b.lm[9])))}}
  const rate=det/(n||1),conf=sc.length?sc.reduce((a,b)=>a+b)/sc.length:0,jitter=jit.length?jit.reduce((a,b)=>a+b)/jit.length:0,gapS=gap/FPS,edgeF=edge/(det||1),smallF=small/(det||1);
  if(rate<.8)R.push(`Hand found in only ${Math.round(rate*100)}% of frames`);if(gapS>.5)R.push(`Longest gap without a hand: ${gapS.toFixed(1)} s`);
  if(edgeF>.15)R.push(`Hand near the frame edge ${Math.round(edgeF*100)}% of the time`);if(smallF>.3)R.push('Hand is small in frame; move the camera closer');
  if(jitter>.12)R.push('Tracking is jittery (motion blur, occlusion or low light)');if(c.dur<2)R.push('Very short clip');
  const score=Math.max(0,Math.round(100*(rate*.45+Math.min(1,conf)*.15+(1-Math.min(1,jitter/.25))*.2+(1-edgeF)*.1+(1-Math.min(1,gapS/2))*.1)));
  return {rate,conf,jitter,gapS,edgeF,score,verdict:score>=75&&!R.some(r=>/only|gap/.test(r))?'Usable':score>=50?'Needs trimming':'Reject',reasons:R}}
// Wrist position → end effector; hand scale → depth proxy; thumb-index distance → gripper; wrist→middle knuckle → yaw.
function retarget(c){const out=[];let prev=null;const a=1-SMOOTH;
  for(const f of c.frames){const h=pickHand(f);if(!h){out.push(null);prev=null;continue}const L=h.lm,scale=d2(L[0],L[9])||.05;
    const ap=Math.max(0,Math.min(1,(d2(L[4],L[8])/scale-.25)/.9)),yaw=Math.atan2(L[9][1]-L[0][1],L[9][0]-L[0][0]);
    let p=[L[0][0],L[0][1],.1/scale,yaw,ap];if(prev)p=p.map((v,i)=>i===3?v:prev[i]+a*(v-prev[i]));prev=p;out.push(p.map(v=>+v.toFixed(4)))}
  return out}

// ---------- Drawing ----------
function drawOverlay(cv,c,t){const x=cv.getContext('2d');if(!x)return;const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;cv.width=r.width*d;cv.height=r.height*d;x.scale(d,d);x.clearRect(0,0,r.width,r.height);
  if(!c.frames||!c.w)return;const s=Math.min(r.width/c.w,r.height/c.h),W=c.w*s,H=c.h*s,ox=(r.width-W)/2,oy=(r.height-H)/2,f=c.frames[Math.min(c.frames.length-1,Math.round(t*FPS))];if(!f)return;
  for(const h of f.hands){const col=h.side===HAND?'#c6f36b':'#b794ff';x.strokeStyle=col;x.lineWidth=2.5;x.beginPath();for(const [i,j] of EDGES){x.moveTo(ox+h.lm[i][0]*W,oy+h.lm[i][1]*H);x.lineTo(ox+h.lm[j][0]*W,oy+h.lm[j][1]*H)}x.stroke();
    x.fillStyle=col;for(const p of h.lm){x.beginPath();x.arc(ox+p[0]*W,oy+p[1]*H,3,0,7);x.fill()}
    x.font='600 13px Inter,sans-serif';x.fillText(`${h.side} ${(h.score*100|0)}%`,ox+h.lm[0][0]*W+8,oy+h.lm[0][1]*H+16)}}
function drawArm(cv,p){const x=cv.getContext('2d');if(!x)return;const r=cv.getBoundingClientRect(),d=devicePixelRatio||1;cv.width=r.width*d;cv.height=r.height*d;x.scale(d,d);const W=r.width,H=r.height;x.clearRect(0,0,W,H);
  const base=[W/2,H-18],L1=H*.42,L2=H*.38;x.fillStyle='#3b2944';x.fillRect(base[0]-40,H-14,80,10);
  if(!p){x.fillStyle='#8f7aa8';x.font='13px Inter';x.fillText('No hand in this frame: robot holds',10,20);return}
  let tx=base[0]+(p[0]-.5)*W*.9,ty=base[1]-(1-p[1])*H*.85;const dx=tx-base[0],dy=ty-base[1];let D=Math.hypot(dx,dy);const mx=L1+L2-1;if(D>mx){tx=base[0]+dx/D*mx;ty=base[1]+dy/D*mx;D=mx}
  const a2=Math.acos(Math.max(-1,Math.min(1,(D*D-L1*L1-L2*L2)/(2*L1*L2)))),a1=Math.atan2(ty-base[1],tx-base[0])-Math.atan2(L2*Math.sin(a2),L1+L2*Math.cos(a2));
  const e=[base[0]+L1*Math.cos(a1),base[1]+L1*Math.sin(a1)];x.lineCap='round';x.strokeStyle='#b794ff';x.lineWidth=12;x.beginPath();x.moveTo(...base);x.lineTo(...e);x.lineTo(tx,ty);x.stroke();
  x.fillStyle='#22142a';x.strokeStyle='#c6f36b';x.lineWidth=2;for(const q of [base,e]){x.beginPath();x.arc(q[0],q[1],7,0,7);x.fill();x.stroke()}
  const ang=a1+a2,g=6+p[4]*16;x.strokeStyle='#c6f36b';x.lineWidth=5;x.beginPath();for(const sgn of [-1,1]){const ox2=tx+Math.cos(ang+sgn*Math.PI/2)*g,oy2=ty+Math.sin(ang+sgn*Math.PI/2)*g;x.moveTo(ox2,oy2);x.lineTo(ox2+Math.cos(ang)*18,oy2+Math.sin(ang)*18)}x.stroke();
  x.fillStyle=getComputedStyle(document.body).color;x.font='12px Inter';x.fillText(`gripper ${(p[4]*100|0)}% open · depth ${p[2].toFixed(2)}`,10,18)}
function pathSVG(c){const T=c.traj.filter(Boolean);if(T.length<2)return '<p class="empty2">No hand trajectory.</p>';
  const pts=T.map(p=>`${(p[0]*300).toFixed(1)},${(p[1]*200).toFixed(1)}`).join(' ');
  return `<svg viewBox="0 0 300 200" width="100%" style="max-width:420px;background:var(--pan2);border-radius:10px;border:1px solid var(--ln)" role="img" aria-label="Wrist path in the image"><polyline points="${pts}" fill="none" stroke="#c6f36b" stroke-width="2"/><circle cx="${T[0][0]*300}" cy="${T[0][1]*200}" r="5" fill="#b794ff"/><circle cx="${T[T.length-1][0]*300}" cy="${T[T.length-1][1]*200}" r="5" fill="#ffb35c"/></svg>`}

// ---------- Export ----------
function exportJSON(c){return JSON.stringify({format:'bullet-train/hand-video/1',source:c.name,fps:FPS,width:c.w,height:c.h,hand:HAND,smoothing:SMOOTH,
  state_names:['x','y','depth_proxy','yaw','gripper'],note:'x,y are normalized image coordinates of the wrist; depth_proxy grows as the hand nears the camera; gripper 0 closed, 1 open. Calibrate the camera to map to robot coordinates.',
  qa:c.qa,frames:c.frames.map((f,i)=>({t:+f.t.toFixed(3),state:c.traj[i],hands:f.hands}))})}
const PY=`"""Turn Bullet-Train hand-video JSON files into a LeRobot dataset.

Usage:
  pip install lerobot opencv-python
  python to_lerobot.py --json clips/*.json --videos clips/ --repo-id you/hand-demos --task "pick up the cup"

Each JSON becomes one episode. observation.state is the retargeted hand pose (x, y, depth proxy, yaw, gripper);
action is the next frame's state, a common choice for end-effector control. Frames come from the original video.
Written against LeRobotDataset.create; argument names have changed between LeRobot releases, so check your version.
"""
import argparse, glob, json, os
import cv2
import numpy as np
try:
    from lerobot.datasets.lerobot_dataset import LeRobotDataset
except ImportError:  # older releases
    from lerobot.common.datasets.lerobot_dataset import LeRobotDataset

p = argparse.ArgumentParser()
p.add_argument("--json", nargs="+", required=True)
p.add_argument("--videos", required=True, help="folder with the original video files")
p.add_argument("--repo-id", required=True)
p.add_argument("--task", required=True)
p.add_argument("--root", default=None)
p.add_argument("--size", type=int, default=224, help="resize frames to size x size")
a = p.parse_args()

files = sorted(f for g in a.json for f in glob.glob(g))
first = json.load(open(files[0]))
fps = int(first["fps"])
names = first["state_names"]
features = {
    "observation.state": {"dtype": "float32", "shape": (len(names),), "names": names},
    "action": {"dtype": "float32", "shape": (len(names),), "names": names},
    "observation.images.cam": {"dtype": "video", "shape": (a.size, a.size, 3), "names": ["height", "width", "channels"]},
}
ds = LeRobotDataset.create(repo_id=a.repo_id, fps=fps, features=features, root=a.root, use_videos=True)

for f in files:
    d = json.load(open(f))
    if d["qa"]["verdict"] == "Reject":
        print("skipping", f, d["qa"]["reasons"]); continue
    cap = cv2.VideoCapture(os.path.join(a.videos, d["source"]))
    frames = [fr for fr in d["frames"] if fr["state"] is not None]
    for i, fr in enumerate(frames[:-1]):
        cap.set(cv2.CAP_PROP_POS_MSEC, fr["t"] * 1000)
        ok, img = cap.read()
        if not ok:
            break
        img = cv2.resize(cv2.cvtColor(img, cv2.COLOR_BGR2RGB), (a.size, a.size))
        frame = {"observation.state": np.array(fr["state"], np.float32),
                 "action": np.array(frames[i + 1]["state"], np.float32),
                 "observation.images.cam": img, "task": a.task}
        try:
            ds.add_frame(frame)
        except TypeError:
            frame.pop("task"); ds.add_frame(frame, task=a.task)
    ds.save_episode()
    print("episode from", f)
print("done:", ds.root)
`;

// ---------- Page ----------
BT.page('lab-video',/^lab-video$/,el=>{const c=CLIPS[sel];
  el.innerHTML=`<h1>Video → Robot lab</h1><p class="lead">Collect videos of a person doing the task, track the hands, keep the clips that are good enough, and turn them into robot training data. Everything runs in your browser; videos are not uploaded.</p>
  <details class="box"><summary><b>How this relates to Phantom and other human-video methods</b></summary>
   <ol style="margin:10px 0 0;padding-inline-start:20px;display:grid;gap:6px"><li><b>Track the hand</b> in every frame. Here: MediaPipe hand landmarks in 2D. Research pipelines use 3D hand-mesh models (for example HaMeR) with a calibrated camera.</li>
   <li><b>Map hand to robot</b>: wrist pose becomes the end-effector pose, thumb–index distance becomes the gripper. Here: an image-space preview with a depth proxy.</li>
   <li><b>Close the visual gap</b>: Phantom removes the human arm with video inpainting and renders the robot in its place, so the policy trains on images that look like the robot's own camera. Masquerade applies the same editing to in-the-wild videos.</li>
   <li><b>Train</b> a policy on the edited videos (and, if you have them, some real robot demos), then evaluate in simulation and on the robot.</li></ol>
   <p class="why" style="margin-top:8px">Papers: <a href="#try-2503_00779">Phantom</a>, <a href="#try-2508_09976">Masquerade</a>, <a href="#try-2410_24221">EgoMimic</a>, <a href="#try-2505_11709">EgoDex</a>. Code: <a href="https://github.com/MarionLepert/phantom" target="_blank" rel="noopener">MarionLepert/phantom</a>. More in <a href="#training-humanvideo">Learning from human videos</a>.</p></details>
  <section class="box"><h2>1. Add clips</h2><p class="why">Tips: one task per clip, the whole hand in view, steady camera at the height your robot's camera will be, good light, 5–30 s.</p>
   <div class="toolbar"><label class="btn fill sm" for="vdF" style="display:inline-flex;align-items:center;cursor:pointer">Choose videos</label><input id="vdF" type="file" accept="video/*" multiple class="vh"><button class="btn sm" type="button" id="vdCam">Record 10 s from camera</button>
    <label for="vdHand">Track</label><select id="vdHand" style="max-width:150px"><option${HAND==='Right'?' selected':''}>Right</option><option${HAND==='Left'?' selected':''}>Left</option></select>
    <label for="vdFps">Sample</label><select id="vdFps" style="max-width:110px">${[10,15,30].map(f=>`<option value="${f}"${f===FPS?' selected':''}>${f} fps</option>`).join('')}</select>
    ${CLIPS.length>1?'<button class="btn sm" type="button" id="vdAll">Process all</button>':''}</div>
   <p class="why" id="vdSt" role="status" aria-live="polite"></p>
   ${CLIPS.length?`<div class="grid3" role="group" aria-label="Clips">${CLIPS.map((k,i)=>`<button type="button" class="clip" data-clip="${i}" aria-pressed="${i===sel}"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(k.name)}</b>${k.qa?`<span class="tag ${k.qa.verdict==='Usable'?'ok':k.qa.verdict==='Reject'?'warn':''}">${k.qa.verdict} · ${k.qa.score}</span>`:`<span class="tag">${k.busy?'Processing…':'Not processed'}</span>`}<span class="why" style="grid-column:1/-1">${k.dur?k.dur.toFixed(1)+' s':''}${k.qa?` · hand in ${Math.round(k.qa.rate*100)}% of frames`:''}</span></button>`).join('')}</div>`:'<p class="empty2">No clips yet.</p>'}</section>
  ${c?`<section class="box"><div class="toolbar" style="justify-content:space-between"><h2>2. ${esc(c.name)}</h2><div class="toolbar">${c.frames?'':`<button class="btn fill sm" type="button" id="vdRun"${busy?' disabled':''}>Track hands</button>`}<button class="btn sm" type="button" id="vdRm">Remove</button></div></div>
   <div class="grid2"><div class="vstage"><video id="vdV" src="${c.url}" playsinline muted controls></video><canvas id="vdO" style="pointer-events:none" aria-hidden="true"></canvas></div>
    <div style="display:grid;gap:8px;align-content:start">${c.qa?`<div class="verdict ${c.qa.verdict==='Usable'?'yes':c.qa.verdict==='Reject'?'no':'maybe'}"><b>${c.qa.verdict} · quality ${c.qa.score}/100</b>${c.qa.reasons.length?`<ul style="margin:0;padding-inline-start:18px">${c.qa.reasons.map(r=>`<li>${esc(r)}</li>`).join('')}</ul>`:'<span class="why">Hand tracked steadily throughout.</span>'}</div>
     <dl class="kv"><dt>Hand found</dt><dd>${Math.round(c.qa.rate*100)}% of ${c.frames.length} frames</dd><dt>Confidence</dt><dd>${Math.round(c.qa.conf*100)}%</dd><dt>Jitter</dt><dd>${c.qa.jitter.toFixed(3)} (lower is better)</dd><dt>Longest gap</dt><dd>${c.qa.gapS.toFixed(1)} s</dd><dt>Near frame edge</dt><dd>${Math.round(c.qa.edgeF*100)}%</dd></dl>`:'<p class="empty2">Press Track hands. The hand tracker (about 8 MB) loads once from the MediaPipe CDN, then runs on your device.</p>'}
     ${c.err?`<p class="warnline">Could not track this clip: ${esc(c.err)}</p>`:''}<div class="qbar" id="vdP" hidden><i style="width:0"></i></div></div></div></section>
  ${c.frames?`<section class="box"><h2>3. Retarget preview</h2><p class="why">The wrist drives a 2-link arm's gripper; thumb–index distance opens and closes it. Play the video to see both move together.</p>
   <div class="formg"><div class="sl"><label for="vdSm">Smoothing <span class="v" id="vdSmV">${SMOOTH.toFixed(2)}</span></label><input id="vdSm" type="range" min="0" max="0.9" step="0.05" value="${SMOOTH}"></div></div>
   <div class="grid2"><canvas id="vdArm" style="width:100%;height:240px;background:var(--pan2);border-radius:12px;border:1px solid var(--ln)" role="img" aria-label="Robot arm following the hand"></canvas><div>${pathSVG(c)}<p class="why">Wrist path in the image: <span style="color:#b794ff">start</span> → <span style="color:#ffb35c">end</span>.</p></div></div>
   <canvas id="vdG" style="width:100%;height:120px" role="img" aria-label="Gripper opening over time"></canvas><p class="why">Gripper opening over time (1 = open).</p></section>
  <section class="box"><h2>4. Export</h2><p class="why">The JSON has every frame's landmarks and the retargeted state. The script turns a folder of them, plus the original videos, into a LeRobot dataset (rejected clips are skipped).</p>
   <div class="toolbar"><button class="btn fill sm" type="button" id="vdJ">Download JSON</button>${CLIPS.filter(k=>k.frames).length>1?'<button class="btn sm" type="button" id="vdJA">Download all processed</button>':''}<button class="btn sm" type="button" id="vdPy">Download to_lerobot.py</button><button class="btn sm" type="button" id="vdExp">Plan an experiment with this data</button></div></section>`:''}`:''}
  ${CLIPS.some(k=>k.qa)?`<section class="box"><h2>Collection summary</h2>${(()=>{const P=CLIPS.filter(k=>k.qa),u=P.filter(k=>k.qa.verdict==='Usable');return `<dl class="kv"><dt>Processed</dt><dd>${P.length} of ${CLIPS.length} clips</dd><dt>Usable</dt><dd>${u.length} clips, ${u.reduce((s,k)=>s+k.dur,0).toFixed(0)} s</dd><dt>Needs trimming</dt><dd>${P.filter(k=>k.qa.verdict==='Needs trimming').length}</dd><dt>Reject</dt><dd>${P.filter(k=>k.qa.verdict==='Reject').length}</dd></dl><p class="why">Phantom-style methods used hundreds of short demonstrations per task; collect variety (objects, positions, lighting) rather than many copies of one setup.</p>`})()}</section>`:''}`;
  wire(el,c)});
function wire(el,c){
  $('vdF').onchange=()=>{for(const f of $('vdF').files){if(f.size>500e6){$('vdSt').textContent=f.name+' is over 500 MB; trim it first.';continue}CLIPS.push({name:f.name,url:URL.createObjectURL(f)})}if(sel<0)sel=0;save();BT.route()};
  $('vdHand').onchange=()=>{HAND=$('vdHand').value;for(const k of CLIPS)if(k.frames){k.qa=qa(k);k.traj=retarget(k)}BT.route()};
  $('vdFps').onchange=()=>{FPS=+$('vdFps').value};
  $('vdCam').onclick=record;
  el.querySelectorAll('[data-clip]').forEach(b=>b.onclick=()=>{sel=+b.dataset.clip;BT.route()});
  if($('vdAll'))$('vdAll').onclick=async()=>{for(const k of CLIPS)if(!k.frames){sel=CLIPS.indexOf(k);await run(k)}};
  if(!c)return;
  const v=$('vdV'),o=$('vdO');
  if($('vdRun'))$('vdRun').onclick=()=>run(c);
  $('vdRm').onclick=()=>{URL.revokeObjectURL(c.url);CLIPS.splice(sel,1);sel=Math.min(sel,CLIPS.length-1);save();BT.route()};
  const tick=()=>{drawOverlay(o,c,v.currentTime);if($('vdArm')&&c.traj)drawArm($('vdArm'),c.traj[Math.min(c.traj.length-1,Math.round(v.currentTime*FPS))]);if(!v.paused)playRAF=requestAnimationFrame(tick)};
  v.onplay=()=>{cancelAnimationFrame(playRAF);tick()};v.onseeked=tick;v.onloadeddata=tick;
  if(c.frames){requestAnimationFrame(()=>{tick();BT.chart($('vdG'),[{ys:c.traj.map(p=>p?p[4]:0),color:'#c6f36b'}])});
    $('vdSm').oninput=()=>{SMOOTH=+$('vdSm').value;$('vdSmV').textContent=SMOOTH.toFixed(2);c.traj=retarget(c);tick();BT.chart($('vdG'),[{ys:c.traj.map(p=>p?p[4]:0),color:'#c6f36b'}])};
    $('vdJ').onclick=()=>BT.dl(c.name.replace(/\.\w+$/,'')+'.json',exportJSON(c),'application/json');
    if($('vdJA'))$('vdJA').onclick=()=>CLIPS.filter(k=>k.frames).forEach((k,i)=>setTimeout(()=>BT.dl(k.name.replace(/\.\w+$/,'')+'.json',exportJSON(k),'application/json'),i*400));
    $('vdPy').onclick=()=>BT.dl('to_lerobot.py',PY,'text/x-python');
    $('vdExp').onclick=()=>{const u=CLIPS.filter(k=>k.qa&&k.qa.verdict==='Usable');BT.newExperiment({title:'Human-video co-training',hyp:`Adding ${u.length} usable human-video clips (${u.reduce((s,k)=>s+k.dur,0).toFixed(0)} s) to the robot demos improves success on held-out object positions.`,metric:'Success rate (%)',hb:true,cn:'Robot demos only',cc:'Same policy, same robot demos, same evaluation positions',vn:'Robot demos + human video',vc:`Plus retargeted hand trajectories from ${u.length} clips (exported with Video → Robot)`})}}}
async function run(c){if(busy)return;busy=true;c.busy=true;c.err='';BT.route();const pb=$('vdP'),stt=$('vdSt');if(pb)pb.hidden=false;if(stt)stt.textContent='Loading the hand tracker…';
  try{await processClip(c,p=>{const b=$('vdP');if(b){b.hidden=false;b.firstElementChild.style.width=(p*100).toFixed(0)+'%'}const s=$('vdSt');if(s)s.textContent=`Tracking ${c.name}: ${Math.round(p*100)}%`});
    BT.journal('video',`Tracked ${c.name}: ${c.qa.verdict} (${c.qa.score}/100)`,'#lab-video');if(stt)stt.textContent=''}
  catch(e){c.err=/import|fetch|Failed|module/i.test(e.message||'')?'the hand tracker did not load from the MediaPipe CDN. Check your connection or ad blocker, then try again.':(e.message||'unknown error');const s=$('vdSt');if(s)s.textContent='Could not track this clip: '+(e.message||'the hand tracker did not load (check your connection).')}
  busy=false;c.busy=false;save();BT.route()}
async function record(){const s=$('vdSt');let stream;try{stream=await navigator.mediaDevices.getUserMedia({video:{width:1280,height:720},audio:false})}catch(e){s.textContent='Camera not available or permission denied.';return}
  const mime=['video/webm;codecs=vp9','video/webm','video/mp4'].find(m=>window.MediaRecorder&&MediaRecorder.isTypeSupported(m));if(!mime){s.textContent='This browser cannot record video.';stream.getTracks().forEach(t=>t.stop());return}
  const rec=new MediaRecorder(stream,{mimeType:mime}),parts=[];rec.ondataavailable=e=>parts.push(e.data);
  rec.onstop=()=>{stream.getTracks().forEach(t=>t.stop());const b=new Blob(parts,{type:mime});CLIPS.push({name:`camera-${new Date().toISOString().slice(11,19).replace(/:/g,'')}.${mime.includes('mp4')?'mp4':'webm'}`,url:URL.createObjectURL(b)});sel=CLIPS.length-1;save();BT.route()};
  rec.start();let n=10;s.textContent=`Recording… ${n} s`;const iv=setInterval(()=>{n--;if(n>0)s.textContent=`Recording… ${n} s`;else{clearInterval(iv);rec.stop()}},1000)}
function save(){st.set('bt-video',{t:Date.now(),clips:CLIPS.map(k=>({name:k.name,dur:k.dur,verdict:k.qa?.verdict,score:k.qa?.score}))})}
BT.resume.push(()=>{const v=st.get('bt-video',null);if(!v||!v.clips.length)return null;const u=v.clips.filter(k=>k.verdict==='Usable').length;return {t:v.t,title:`Video → Robot: ${v.clips.length} clip${v.clips.length>1?'s':''}`,sub:`${u} usable. Video files stay in the browser tab; re-add them to keep working.`,href:'#lab-video',kind:'Video lab'}});
})();
