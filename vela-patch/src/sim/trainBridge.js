// Live training bridge: connects VELA to a training run streamed through the TrainPath relay.
//  - "replay": plays the latest recorded rollout of the policy being trained (kinematic, exact).
//  - "policy": runs the latest policy weights in VELA's own physics, closed loop, at 50 Hz.
// Message format matches trainer/train_stream.py (hello, metrics, policy, rollout).

const CTRL_HZ = 50;

// Same formula as rot_inv in train_stream.py: world vector -> body frame of quaternion (w, x, y, z).
function rotInv(q, v) {
  const [w, x, y, z] = q;
  const r00 = 1 - 2 * (y * y + z * z), r01 = 2 * (x * y - w * z), r02 = 2 * (x * z + w * y);
  const r10 = 2 * (x * y + w * z), r11 = 1 - 2 * (x * x + z * z), r12 = 2 * (y * z - w * x);
  const r20 = 2 * (x * z - w * y), r21 = 2 * (y * z + w * x), r22 = 1 - 2 * (x * x + y * y);
  return [
    r00 * v[0] + r10 * v[1] + r20 * v[2],
    r01 * v[0] + r11 * v[1] + r21 * v[2],
    r02 * v[0] + r12 * v[1] + r22 * v[2],
  ];
}

// Plain MLP forward pass (tanh hidden layers, linear output), with the trainer's obs normalization.
function runPolicy(p, obs) {
  let x = obs.map((o, i) => Math.max(-p.clip_obs, Math.min(p.clip_obs, (o - p.obs_mean[i]) / p.obs_std[i])));
  p.layers.forEach((l, li) => {
    const y = new Array(l.b.length);
    for (let r = 0; r < l.b.length; r++) {
      let s = l.b[r];
      const row = l.W[r];
      for (let c = 0; c < x.length; c++) s += row[c] * x[c];
      y[r] = li < p.layers.length - 1 ? Math.tanh(s) : s;
    }
    x = y;
  });
  return x.map((a) => Math.max(-1, Math.min(1, a)));
}

export function createTrainBridge(sim, { onMessage = () => {}, onStatus = () => {} } = {}) {
  const { model, data, mj } = sim;
  let ws = null, mode = 'off', policy = null, rollout = null, map = null;
  let playT = 0, stepCount = 0, last = null, actionScale = 0.25;
  const base = sim.id('mjOBJ_JOINT', 'floating_base_joint');
  const bq = model.jnt_qposadr[base], bv = model.jnt_dofadr[base];

  // Map the trainer's joint names onto this model (VELA's world has extra props, so indices differ).
  function buildMap(joints) {
    const m = joints.map((n) => {
      const j = sim.id('mjOBJ_JOINT', n), a = sim.id('mjOBJ_ACTUATOR', n);
      if (j < 0 || a < 0) throw new Error(`Joint ${n} not in VELA model`);
      return { q: model.jnt_qposadr[j], v: model.jnt_dofadr[j], a };
    });
    sim.reset();
    m.forEach((j) => { j.q0 = data.qpos[j.q]; });
    return m;
  }

  function observe() {
    const q = data.qpos, v = data.qvel;
    const quat = [q[bq + 3], q[bq + 4], q[bq + 5], q[bq + 6]];
    return [
      ...rotInv(quat, [0, 0, -1]),
      ...rotInv(quat, [v[bv], v[bv + 1], v[bv + 2]]),
      v[bv + 3], v[bv + 4], v[bv + 5],
      q[bq + 2],
      ...map.map((j) => q[j.q] - j.q0),
      ...map.map((j) => v[j.v] * 0.05),
      ...last,
    ];
  }

  // Runs inside every physics step; acts every 1/50 s like the trainer's frame skip.
  const skip = Math.round(1 / (CTRL_HZ * model.opt.timestep));
  const prevHook = sim.beforeStep;
  sim.beforeStep = () => {
    prevHook?.();
    if (mode !== 'policy' || !policy || !map) return;
    if (stepCount++ % skip) return;
    const a = runPolicy(policy, observe());
    map.forEach((j, i) => { data.ctrl[j.a] = j.q0 + actionScale * a[i]; });
    last = a;
  };

  function handle(msg) {
    if (msg.type === 'hello') { map = buildMap(msg.joints); actionScale = msg.action_scale ?? 0.25; last = map.map(() => 0); }
    if (msg.type === 'policy') policy = msg;
    if (msg.type === 'rollout') { rollout = msg; playT = 0; if (!map) { map = buildMap(msg.joints); last = map.map(() => 0); } }
    onMessage(msg);
  }

  return {
    connect(url, run) {
      ws?.close();
      ws = new WebSocket(`${url}?run=${encodeURIComponent(run)}`);
      onStatus('connecting');
      ws.onopen = () => onStatus('live');
      ws.onclose = () => onStatus('disconnected');
      ws.onerror = () => onStatus('error');
      ws.onmessage = (e) => { try { handle(JSON.parse(e.data)); } catch (err) { console.warn(err); } };
    },
    disconnect() { ws?.close(); ws = null; },
    setMode(m) {
      mode = m;
      if (m === 'policy') { sim.reset(); stepCount = 0; if (map) last = map.map(() => 0); }
      if (m === 'off') sim.reset();
    },
    get mode() { return mode; },
    // Call once per animation frame, after sim.advance(dt).
    update(dt) {
      if (mode !== 'replay' || !rollout || !map || !rollout.frames.length) return;
      playT += dt;
      const f = rollout.frames[Math.floor(playT * rollout.fps) % rollout.frames.length];
      for (let i = 0; i < 7; i++) data.qpos[bq + i] = f[i];
      map.forEach((j, i) => { data.qpos[j.q] = f[7 + i]; });
      for (let i = 0; i < 6; i++) data.qvel[bv + i] = 0;
      map.forEach((j) => { data.qvel[j.v] = 0; });
      mj.mj_forward(model, data);
    },
  };
}
