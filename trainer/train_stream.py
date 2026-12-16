"""Train the Unitree G1 in MuJoCo to stay standing under pushes, and stream training live.

Every rollout it sends reward metrics; every few rollouts it sends
  - a 10-second replay of the current policy (joint positions), and
  - the policy weights as JSON, so VELA can run the policy itself in the browser.

Usage
  pip install mujoco stable-baselines3 gymnasium websockets
  python train_stream.py --model ../../vela/public/models/unitree_g1/scene.xml \
      --relay ws://localhost:8080/ws/train --run g1-balance   # key from the RELAY_KEY env var
Domain randomization (set in Bullet-Train's Sim playground, which writes this command for you)
  --push-force 40,150    range of shove strength in newtons (0,0 turns pushes off)
  --friction 0.8,1.2     scale floor friction per episode
  --mass-scale 0.9,1.1   scale every body's mass per episode
  --obs-noise 0.01       Gaussian noise added to observations
  --action-delay 1       hold each action for this many extra control steps
  --eval-suite FILE      JSON list of scenarios; each is scored every few rollouts and streamed as "eval"
Only load the saved *_vecnorm.pkl files you made yourself: pickle files can run code when loaded.
"""
import argparse, asyncio, json, math, os, queue, threading, time

import gymnasium as gym
import mujoco
import numpy as np
import torch.nn as nn
import websockets
from stable_baselines3 import PPO
from stable_baselines3.common.callbacks import BaseCallback
from stable_baselines3.common.vec_env import SubprocVecEnv, VecNormalize

CTRL_HZ, ACTION_SCALE, FALL_Z, EP_SECONDS = 50, 0.25, 0.5, 10.0


def _rot_inv(q, v):
    """Rotate world vector v into the body frame of unit quaternion q = (w, x, y, z).
    VELA's bridge uses the same formula, so observations match exactly."""
    w, x, y, z = q
    # Rotation matrix R (body -> world); body vector = R^T v
    r00, r01, r02 = 1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)
    r10, r11, r12 = 2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)
    r20, r21, r22 = 2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)
    return np.array([r00 * v[0] + r10 * v[1] + r20 * v[2],
                     r01 * v[0] + r11 * v[1] + r21 * v[2],
                     r02 * v[0] + r12 * v[1] + r22 * v[2]])


class G1Balance(gym.Env):
    """Stand still and recover from random shoves. Action = joint-target offsets from the stand pose."""

    def __init__(self, model_path, push=True, dr=None):
        self.dr = dict(DR_DEFAULT, **(dr or {}))
        self.m = mujoco.MjModel.from_xml_path(model_path)
        self.d = mujoco.MjData(self.m)
        self.skip = round(1 / (CTRL_HZ * self.m.opt.timestep))
        self.nu = self.m.nu
        # Joint order = actuator order, read by name so VELA can map it into its own model.
        self.joints = [self.m.joint(self.m.actuator_trnid[i, 0]).name for i in range(self.nu)]
        self.qadr = np.array([self.m.jnt_qposadr[self.m.actuator_trnid[i, 0]] for i in range(self.nu)])
        self.vadr = np.array([self.m.jnt_dofadr[self.m.actuator_trnid[i, 0]] for i in range(self.nu)])
        self.pelvis = self.m.body("pelvis").id
        mujoco.mj_resetDataKeyframe(self.m, self.d, 0)
        self.q0 = self.d.qpos[self.qadr].copy()
        self.push = push
        n_obs = 10 + 3 * self.nu
        self.observation_space = gym.spaces.Box(-np.inf, np.inf, (n_obs,), np.float32)
        self.action_space = gym.spaces.Box(-1, 1, (self.nu,), np.float32)
        self.rng = np.random.default_rng()
        self.fric0, self.mass0 = self.m.geom_friction.copy(), self.m.body_mass.copy()
        self.queue = []

    def obs(self):
        q, v = self.d.qpos, self.d.qvel
        quat = q[3:7]
        return np.concatenate([
            _rot_inv(quat, [0, 0, -1]),          # projected gravity (3)
            _rot_inv(quat, v[0:3]),               # base linear velocity, body frame (3)
            v[3:6],                               # base angular velocity, already body frame (3)
            [q[2]],                               # pelvis height (1)
            q[self.qadr] - self.q0,               # joint positions vs stand pose
            v[self.vadr] * 0.05,                  # joint velocities, scaled
            self.last,                            # previous action
        ]).astype(np.float32) + (self.rng.normal(0, self.dr["obs_noise"], 10 + 3 * self.nu).astype(np.float32)
                                 if self.dr["obs_noise"] > 0 else 0)

    def reset(self, seed=None, options=None):
        super().reset(seed=seed)
        if seed is not None:
            self.rng = np.random.default_rng(seed)
        dr = self.dr
        self.m.geom_friction[:] = self.fric0 * np.array([self.rng.uniform(*dr["friction"]), 1, 1])
        self.m.body_mass[:] = self.mass0 * self.rng.uniform(*dr["mass_scale"])
        mujoco.mj_resetDataKeyframe(self.m, self.d, 0)
        self.d.qpos[self.qadr] += self.rng.uniform(-0.05, 0.05, self.nu)
        mujoco.mj_forward(self.m, self.d)
        self.last = np.zeros(self.nu)
        self.queue = [np.zeros(self.nu)] * int(dr["action_delay"])
        self.t, self.next_push, self.push_left = 0.0, self.rng.uniform(1, 3), 0.0
        return self.obs(), {}

    def step(self, action):
        a = np.clip(action, -1, 1)
        self.queue.append(a)
        self.d.ctrl[:] = self.q0 + ACTION_SCALE * self.queue.pop(0)
        for _ in range(self.skip):
            if self.push and self.dr["push_force"][1] > 0:
                self._push()
            mujoco.mj_step(self.m, self.d)
        self.t += self.skip * self.m.opt.timestep
        z = self.d.qpos[2]
        up = -_rot_inv(self.d.qpos[3:7], [0, 0, -1])[2]  # 1 when upright
        reward = (1.0                                     # alive bonus
                  + 1.0 * up
                  - 2.0 * abs(z - 0.79)
                  - 0.1 * float(np.sum((self.d.qpos[self.qadr] - self.q0) ** 2))
                  - 0.01 * float(np.sum((a - self.last) ** 2))
                  - 0.02 * float(np.sum(self.d.qvel[0:2] ** 2)))
        self.last = a
        fell = z < FALL_Z
        return self.obs(), float(reward - (10 if fell else 0)), fell, self.t >= EP_SECONDS, {}

    def _push(self):
        h, f = self.m.opt.timestep, self.d.xfrc_applied
        if self.push_left > 0:
            self.push_left -= h
            if self.push_left <= 0:
                f[self.pelvis, :3] = 0
        elif self.t >= self.next_push:
            ang = self.rng.uniform(0, 2 * math.pi)
            mag = self.rng.uniform(*self.dr["push_force"])
            f[self.pelvis, :3] = [mag * math.cos(ang), mag * math.sin(ang), 0]
            self.push_left, self.next_push = 0.15, self.t + self.rng.uniform(2, 4)


DR_DEFAULT = {"push_force": (40.0, 150.0), "friction": (1.0, 1.0), "mass_scale": (1.0, 1.0),
              "obs_noise": 0.0, "action_delay": 0}


def _pair(text):
    lo, _, hi = str(text).partition(",")
    return (float(lo), float(hi or lo))


def evaluate_suite(model, vn, model_path, suite, episodes=5):
    """Score the policy on each saved scenario: share of episodes it stays up for the full 10 s."""
    out = []
    for sc in suite:
        env = G1Balance(model_path, dr={k: (tuple(v) if isinstance(v, list) else v) for k, v in sc.get("dr", {}).items()})
        ok, secs = 0, []
        for ep in range(episodes):
            o, _ = env.reset(seed=1000 + ep)
            for _ in range(int(EP_SECONDS * CTRL_HZ)):
                a, _ = model.predict(vn.normalize_obs(o), deterministic=True)
                o, _, fell, trunc, _ = env.step(a)
                if fell or trunc:
                    break
            ok += int(not fell)
            secs.append(env.t)
        out.append({"name": sc.get("name", "scenario"), "success": ok / episodes, "mean_seconds": round(float(np.mean(secs)), 2)})
    return out


class Streamer:
    """Sends JSON messages to the relay from a background thread; never blocks training."""

    def __init__(self, url, run, key):
        # The key goes in a header, not the URL, so it stays out of server request logs. Use wss:// for remote relays.
        self.q, self.url, self.key = queue.Queue(maxsize=200), f"{url}?role=pub&run={run}", key
        threading.Thread(target=lambda: asyncio.run(self._loop()), daemon=True).start()

    def send(self, msg):
        try:
            self.q.put_nowait(json.dumps(msg))
        except queue.Full:
            pass

    async def _loop(self):
        while True:
            try:
                hdr = "additional_headers" if int(websockets.__version__.split(".")[0]) >= 14 else "extra_headers"
                async with websockets.connect(self.url, max_size=None, **{hdr: {"x-relay-key": self.key}}) as ws:
                    print("streaming to", self.url.split("?")[0])
                    while True:
                        try:
                            await ws.send(self.q.get_nowait())
                        except queue.Empty:
                            await asyncio.sleep(0.05)
            except websockets.ConnectionClosed as e:
                if e.rcvd and e.rcvd.code == 4001:
                    print("relay rejected the key; set --key to the relay's RELAY_KEY. Training continues without streaming.")
                    return
                print("relay connection closed, retrying:", e)
            except OSError as e:  # relay down: retry, keep training
                print("relay unavailable, retrying:", e)
            await asyncio.sleep(3)


def export_policy(model, vecnorm):
    """Policy MLP weights + observation normalization, as plain lists for the browser."""
    layers = [m for m in model.policy.mlp_extractor.policy_net if isinstance(m, nn.Linear)]
    layers.append(model.policy.action_net)
    rms = vecnorm.obs_rms
    return {
        "activation": "tanh",
        "layers": [{"W": l.weight.detach().cpu().numpy().round(5).tolist(),
                    "b": l.bias.detach().cpu().numpy().round(5).tolist()} for l in layers],
        "obs_mean": rms.mean.astype(float).tolist(),
        "obs_std": np.sqrt(rms.var + vecnorm.epsilon).astype(float).tolist(),
        "clip_obs": vecnorm.clip_obs,
    }


class LiveCallback(BaseCallback):
    def __init__(self, streamer, eval_env, every, suite=None, model_path=None):
        super().__init__()
        self.s, self.env, self.every, self.n, self.t0 = streamer, eval_env, every, 0, time.time()
        self.suite, self.model_path = suite or [], model_path

    def _on_step(self):
        return True

    def _on_rollout_end(self):
        self.n += 1
        buf = self.model.ep_info_buffer
        rew = float(np.mean([e["r"] for e in buf])) if buf else 0.0
        length = float(np.mean([e["l"] for e in buf])) / CTRL_HZ if buf else 0.0
        self.s.send({"type": "metrics", "step": int(self.num_timesteps), "reward": round(rew, 2),
                     "ep_seconds": round(length, 2), "wall": round(time.time() - self.t0, 1)})
        if self.n % self.every == 0:
            vn = self.model.get_env()
            self.s.send({"type": "policy", "step": int(self.num_timesteps), **export_policy(self.model, vn)})
            self.s.send(self._replay(vn))
            if self.suite:
                self.s.send({"type": "eval", "step": int(self.num_timesteps),
                             "results": evaluate_suite(self.model, vn, self.model_path, self.suite)})

    def _replay(self, vn):
        """Run the current policy for one episode and record joint positions at 25 fps."""
        env, frames = self.env, []
        o, _ = env.reset(seed=self.n)
        for k in range(int(EP_SECONDS * CTRL_HZ)):
            a, _ = self.model.predict(vn.normalize_obs(o), deterministic=True)
            o, _, fell, trunc, _ = env.step(a)
            if k % 2 == 0:
                frames.append(np.round(env.d.qpos[:7].tolist() + env.d.qpos[env.qadr].tolist(), 4).tolist())
            if fell or trunc:
                break
        return {"type": "rollout", "step": int(self.num_timesteps), "fps": CTRL_HZ / 2,
                "joints": env.joints, "base": "floating_base_joint", "frames": frames}


def main():
    p = argparse.ArgumentParser()
    p.add_argument("--model", required=True, help="path to VELA's unitree_g1/scene.xml")
    p.add_argument("--relay", default="ws://localhost:8080/ws/train")
    p.add_argument("--run", default="g1-balance")
    p.add_argument("--key", default=os.environ.get("RELAY_KEY", ""), help="relay key (or set RELAY_KEY)")
    p.add_argument("--envs", type=int, default=8)
    p.add_argument("--steps", type=int, default=20_000_000)
    p.add_argument("--every", type=int, default=5, help="send replay + weights every N rollouts")
    p.add_argument("--push-force", default="40,150", help="min,max shove in newtons; 0,0 turns pushes off")
    p.add_argument("--friction", default="1,1", help="min,max floor-friction scale per episode")
    p.add_argument("--mass-scale", default="1,1", help="min,max body-mass scale per episode")
    p.add_argument("--obs-noise", type=float, default=0.0, help="std of Gaussian observation noise")
    p.add_argument("--action-delay", type=int, default=0, help="extra control steps before an action applies")
    p.add_argument("--eval-suite", default="", help="JSON file of scenarios exported from the Sim playground")
    a = p.parse_args()
    dr = {"push_force": _pair(a.push_force), "friction": _pair(a.friction), "mass_scale": _pair(a.mass_scale),
          "obs_noise": a.obs_noise, "action_delay": max(0, a.action_delay)}
    suite = []
    if a.eval_suite:
        with open(a.eval_suite) as f:
            suite = json.load(f)[:12]

    venv = VecNormalize(SubprocVecEnv([lambda: G1Balance(a.model, dr=dr) for _ in range(a.envs)]),
                        norm_reward=True, clip_obs=10.0)
    streamer = Streamer(a.relay, a.run, a.key)
    probe = G1Balance(a.model)
    streamer.send({"type": "hello", "run": a.run, "task": "G1 balance under pushes",
                   "algo": "PPO", "envs": a.envs, "joints": probe.joints, "ctrl_hz": CTRL_HZ,
                   "action_scale": ACTION_SCALE, "dr": dr, "eval_suite": [s.get("name") for s in suite], "obs": "gravity3,linvel3,angvel3,height1,qpos29,qvel*0.05 29,last_action29"})
    model = PPO("MlpPolicy", venv, n_steps=1024, batch_size=4096, n_epochs=5, learning_rate=3e-4,
                gamma=0.99, gae_lambda=0.95, clip_range=0.2, ent_coef=0.0,
                policy_kwargs=dict(net_arch=dict(pi=[256, 256], vf=[256, 256]), activation_fn=nn.Tanh),
                verbose=1)
    model.learn(a.steps, callback=LiveCallback(streamer, G1Balance(a.model, dr=dr), a.every, suite, a.model))
    model.save(f"{a.run}.zip"); venv.save(f"{a.run}_vecnorm.pkl")


if __name__ == "__main__":
    main()
