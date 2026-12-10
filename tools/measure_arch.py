"""Measure parameters, forward FLOPs and saved-activation memory for the
architectures in Bullet-Train's Compare tab. Runs on CPU with batch 1 and
reports per-sample numbers, so results do not depend on the GPU.

  python tools/measure_arch.py > compare_measured.json
"""
import json, sys, torch, torch.nn as nn, timm
from timm.models.convmixer import ConvMixer
from torch.utils.flop_counter import FlopCounterMode

class DrQv2Encoder(nn.Module):
    """DrQ-v2 encoder: 4 conv layers, 32 filters, 3x3, first stride 2."""
    def __init__(s, c=9):
        super().__init__()
        s.net = nn.Sequential(nn.Conv2d(c, 32, 3, 2), nn.ReLU(), nn.Conv2d(32, 32, 3, 1), nn.ReLU(),
                              nn.Conv2d(32, 32, 3, 1), nn.ReLU(), nn.Conv2d(32, 32, 3, 1), nn.ReLU(), nn.Flatten())
    def forward(s, x): return s.net(x / 255.0 - 0.5)

def measure(model, x):
    model.train()
    params = sum(p.numel() for p in model.parameters())
    pstore = {p.untyped_storage().data_ptr() for p in model.parameters()}
    seen, saved = set(), [0]
    def pack(t):
        try:
            k = t.untyped_storage().data_ptr()
            if k not in pstore and k not in seen:
                seen.add(k); saved[0] += t.untyped_storage().nbytes()
        except Exception: pass
        return t
    with torch.autograd.graph.saved_tensors_hooks(pack, lambda t: t):
        with FlopCounterMode(display=False) as fc:
            y = model(x)
    out = y.numel() * 4
    b = x.shape[0]
    return dict(params=params, gflops=fc.get_total_flops() / b / 1e9, act_mb_fp32=(saved[0] + out) / b / 2**20)

VISION = {  # key: (timm name, tokens function or None)
 'resnet50': ('resnet50', None), 'seresnet50': ('seresnet50', None),
 'convmixer_768_32': ('convmixer_768_32', lambda r: (r // 7) ** 2), 'convmixer_1536_20': ('convmixer_1536_20', lambda r: (r // 7) ** 2),
 'convnext_tiny': ('convnext_tiny', None), 'swin_tiny': ('swin_tiny_patch4_window7_224', lambda r: (r // 4) ** 2),
 'deit_small': ('deit_small_patch16_224', lambda r: (r // 16) ** 2 + 1), 'deit_base': ('deit_base_patch16_224', lambda r: (r // 16) ** 2 + 1),
 'efficientnet_b0': ('efficientnet_b0', None), 'mobilenetv2': ('mobilenetv2_100', None)}
NEEDS_SIZE = ('swin', 'deit')

def vision_job(args):
    key, r = args
    name, tok = VISION[key]
    kw = {'img_size': r} if any(n in name for n in NEEDS_SIZE) else {}
    torch.manual_seed(0)
    d = measure(timm.create_model(name, pretrained=False, num_classes=1000, **kw), torch.randn(1, 3, r, r))
    d['tokens'] = tok(r) if tok else None
    return key, r, d

PIX = {
 'drqv2': (lambda: DrQv2Encoder(), None),
 'resnet18': (lambda: timm.create_model('resnet18', in_chans=9, num_classes=0), None),
 'vit_tiny_p12': (lambda: timm.create_model('vit_tiny_patch16_224', patch_size=12, img_size=84, in_chans=9, num_classes=0), 50),
 'convmixer_256_8': (lambda: ConvMixer(dim=256, depth=8, kernel_size=7, patch_size=7, in_chans=9, num_classes=0), 144)}

def pix_job(key):
    fn, tok = PIX[key]
    enc = fn(); fd = int(enc(torch.randn(1, 9, 84, 84)).flatten(1).shape[1])
    # DrQ-v2 puts a trunk (Linear to 50, LayerNorm, tanh) after the encoder; add the same to every encoder
    m = nn.Sequential(enc, nn.Flatten(), nn.Linear(fd, 50), nn.LayerNorm(50), nn.Tanh())
    d = measure(m, torch.randn(1, 9, 84, 84)); d['tokens'] = tok; d['feat_dim'] = fd
    d['encoder_params'] = sum(p.numel() for p in enc.parameters())
    return key, d

if __name__ == '__main__':
    import multiprocessing as mp
    res = {'vision': {}, 'pixel_rl': {}}
    jobs = [(k, r) for k in VISION for r in (128, 224, 384) if not (k == 'convmixer_1536_20' and r == 384)]  # needs >8 GB RAM on CPU
    with mp.get_context('spawn').Pool(1, maxtasksperchild=1) as pool:
        for key, r, d in pool.imap(vision_job, jobs):
            res['vision'].setdefault(key, {})[r] = d; print(key, r, d, file=sys.stderr)
        for key, d in pool.imap(pix_job, list(PIX)):
            res['pixel_rl'][key] = d; print(key, d, file=sys.stderr)
    res['meta'] = {'torch': torch.__version__, 'timm': timm.__version__, 'method': 'CPU, batch 1, per-sample; FLOPs from torch FlopCounterMode (2 per multiply-add); activations = unique non-parameter tensors saved for backward, fp32'}
    print(json.dumps(res, indent=1))
