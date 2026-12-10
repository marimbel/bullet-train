"""Bullet-Train controlled benchmark: train every model on the same random data,
batch, precision and number of steps, and record what each one costs.

  pip install torch timm psutil            # vision and pixel control
  pip install transformers peft            # language models
  python bench_compare.py --task vision --models resnet50 convmixer_768_32 deit_small --batch 64
  python bench_compare.py --task pix --models drqv2 convmixer_256_8 vit_tiny_p12 resnet18
  python bench_compare.py --task llm --models Qwen/Qwen2.5-0.5B --seq 1024 --batch 4 --method lora

Writes bench_results.json; import it in Bullet-Train's Compare tab (Measure on your GPU).
"""
import argparse, json, time, threading, gc
import torch, torch.nn as nn
from torch.utils.flop_counter import FlopCounterMode

TIMM = {'resnet50': 'resnet50', 'seresnet50': 'seresnet50', 'convmixer_768_32': 'convmixer_768_32', 'convmixer_1536_20': 'convmixer_1536_20',
        'convnext_tiny': 'convnext_tiny', 'swin_tiny': 'swin_tiny_patch4_window7_224', 'deit_small': 'deit_small_patch16_224',
        'deit_base': 'deit_base_patch16_224', 'efficientnet_b0': 'efficientnet_b0', 'mobilenetv2': 'mobilenetv2_100'}
PEAK_TFLOPS = None  # set with --peak-tflops to report MFU

class DrQv2Encoder(nn.Module):
    def __init__(s, c=9):
        super().__init__()
        s.net = nn.Sequential(nn.Conv2d(c, 32, 3, 2), nn.ReLU(), *[m for _ in range(3) for m in (nn.Conv2d(32, 32, 3, 1), nn.ReLU())], nn.Flatten())
    def forward(s, x): return s.net(x / 255.0 - 0.5)

class RamPeak:
    """Samples this process's resident memory in a thread."""
    def __enter__(s):
        import psutil
        s.p, s.peak, s.run = psutil.Process(), 0, True
        s.t = threading.Thread(target=s.loop, daemon=True); s.t.start(); return s
    def loop(s):
        while s.run: s.peak = max(s.peak, s.p.memory_info().rss); time.sleep(0.02)
    def __exit__(s, *a): s.run = False; s.t.join()

def vision_model(key, a):
    import timm
    name = TIMM.get(key, key)
    kw = {'img_size': a.res} if any(n in name for n in ('swin', 'deit', 'vit')) else {}
    return timm.create_model(name, pretrained=False, num_classes=1000, **kw)

def pix_model(key, a):
    import timm
    from timm.models.convmixer import ConvMixer
    enc = {'drqv2': lambda: DrQv2Encoder(),
           'resnet18': lambda: timm.create_model('resnet18', in_chans=9, num_classes=0),
           'vit_tiny_p12': lambda: timm.create_model('vit_tiny_patch16_224', patch_size=12, img_size=84, in_chans=9, num_classes=0),
           'convmixer_256_8': lambda: ConvMixer(dim=256, depth=8, kernel_size=7, patch_size=7, in_chans=9, num_classes=0)}[key]()
    fd = enc(torch.zeros(1, 9, 84, 84)).flatten(1).shape[1]
    return nn.Sequential(enc, nn.Flatten(), nn.Linear(fd, 50), nn.LayerNorm(50), nn.Tanh(), nn.Linear(50, 1024), nn.ReLU(), nn.Linear(1024, 1))

def run(key, a, dev):
    amp = a.precision == 'bf16'
    if a.task == 'llm':
        from transformers import AutoModelForCausalLM, AutoConfig
        cfg = AutoConfig.from_pretrained(key)
        model = AutoModelForCausalLM.from_config(cfg, torch_dtype=torch.bfloat16 if amp else torch.float32)
        if a.method in ('lora', 'oft'):
            import peft
            tgt = 'all-linear'
            pc = peft.LoraConfig(r=a.rank, target_modules=tgt) if a.method == 'lora' else peft.OFTConfig(oft_block_size=a.rank, r=0, target_modules=tgt)
            model = peft.get_peft_model(model, pc)
        if a.ckpt: model.gradient_checkpointing_enable()
        x = torch.randint(0, cfg.vocab_size, (a.batch, a.seq), device=dev)
        step_in, tokens = (lambda: model(input_ids=x, labels=x).loss), a.batch * a.seq
    else:
        model = (vision_model if a.task == 'vision' else pix_model)(key, a)
        shape = (a.batch, 3, a.res, a.res) if a.task == 'vision' else (a.batch, 9, 84, 84)
        x = torch.randn(shape, device=dev) if a.task == 'vision' else torch.randint(0, 255, shape, device=dev).float()
        y = torch.randint(0, 1000, (a.batch,), device=dev)
        lossf = nn.CrossEntropyLoss() if a.task == 'vision' else (lambda o, t: o.pow(2).mean())
        step_in, tokens = (lambda: lossf(model(x), y)), None
    model.to(dev).train()
    params = sum(p.numel() for p in model.parameters())
    trainable = sum(p.numel() for p in model.parameters() if p.requires_grad)
    opt = torch.optim.AdamW([p for p in model.parameters() if p.requires_grad], lr=1e-4)
    ctx = (lambda: torch.autocast(dev.type, dtype=torch.bfloat16)) if amp and a.task != 'llm' else (lambda: torch.autocast(dev.type, enabled=False))
    def step():
        with ctx(): loss = step_in()
        loss.backward(); opt.step(); opt.zero_grad(set_to_none=True)
    with FlopCounterMode(display=False) as fc: step()
    flops = fc.get_total_flops()
    sync = torch.cuda.synchronize if dev.type == 'cuda' else (lambda: None)
    for _ in range(a.warmup): step()
    sync()
    if dev.type == 'cuda': torch.cuda.reset_peak_memory_stats()
    with RamPeak() as ram:
        t = time.perf_counter()
        for _ in range(a.steps): step()
        sync(); dt = (time.perf_counter() - t) / a.steps
    r = dict(key=key, name=key, task=a.task, device=torch.cuda.get_device_name() if dev.type == 'cuda' else 'cpu', params=params, trainable=trainable,
             batch=a.batch, precision=a.precision, flops_per_step=flops, step_ms=dt * 1000, samples_per_s=a.batch / dt,
             tokens_per_s=(tokens / dt) if tokens else None, host_ram_gb=ram.peak / 2**30,
             peak_gpu_gb=torch.cuda.max_memory_allocated() / 2**30 if dev.type == 'cuda' else None,
             mfu=(flops / dt / (a.peak_tflops * 1e12)) if a.peak_tflops else None)
    if a.task == 'vision': r['res'] = a.res
    if a.task == 'llm': r.update(seq=a.seq, method=a.method)
    return r

if __name__ == '__main__':
    p = argparse.ArgumentParser()
    p.add_argument('--task', choices=['vision', 'pix', 'llm'], required=True)
    p.add_argument('--models', nargs='+', required=True)
    p.add_argument('--batch', type=int, default=32); p.add_argument('--res', type=int, default=224)
    p.add_argument('--seq', type=int, default=1024); p.add_argument('--method', choices=['full', 'lora', 'oft'], default='lora')
    p.add_argument('--rank', type=int, default=16, help='LoRA rank or OFT block size')
    p.add_argument('--precision', choices=['bf16', 'fp32'], default='bf16'); p.add_argument('--ckpt', action='store_true')
    p.add_argument('--steps', type=int, default=30); p.add_argument('--warmup', type=int, default=5)
    p.add_argument('--peak-tflops', type=float, help="your GPU's dense bf16 TFLOPS, to report MFU")
    p.add_argument('--device', default='cuda' if torch.cuda.is_available() else 'cpu')
    p.add_argument('--out', default='bench_results.json')
    a = p.parse_args(); dev = torch.device(a.device); torch.manual_seed(0)
    out = []
    for k in a.models:
        try:
            r = run(k, a, dev); out.append(r)
            print(f"{k:22s} {r['step_ms']:8.1f} ms/step  {r['samples_per_s']:8.1f} samples/s  GPU {r['peak_gpu_gb'] or 0:.2f} GB  RAM {r['host_ram_gb']:.2f} GB")
        except Exception as e:
            print(f'{k}: failed ({type(e).__name__}: {e})')
        gc.collect()
        if dev.type == 'cuda': torch.cuda.empty_cache()
    json.dump({'results': out, 'settings': vars(a)}, open(a.out, 'w'), indent=1)
    print('wrote', a.out)
