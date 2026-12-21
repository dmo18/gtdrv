# TripoSR on a CPU runner (lab only, zero cost). Runs the pinned upstream
# source with two local substitutions, both recorded in the report:
#  - rembg is stubbed: the input already has its own alpha (no background
#    model download), so the upstream background remover is never used;
#  - torchmcubes (a C++/CUDA build from git) is replaced by scikit-image's CPU
#    marching cubes with the same vertex order the upstream code expects.
# The DINO image-encoder config is read from a file fetched at a pinned
# revision instead of an unpinned hub download.
#   python -I tsr_run.py --src <TripoSR checkout> --weights <dir with config.yaml, model.ckpt>
#     --dino-config <config.json> --image concept.png --out <dir> --res 128,256
import argparse, json, os, resource, sys, time, types

ap = argparse.ArgumentParser()
ap.add_argument('--src', required=True)
ap.add_argument('--weights', required=True)
ap.add_argument('--dino-config', required=True)
ap.add_argument('--image', required=True)
ap.add_argument('--out', required=True)
ap.add_argument('--res', default='128,256')
ap.add_argument('--threshold', type=float, default=25.0)
ap.add_argument('--foreground', type=float, default=0.85)
ap.add_argument('--chunk', type=int, default=8192)
a = ap.parse_args()
os.makedirs(a.out, exist_ok=True)
rep = {'stages': {}, 'substitutions': ['rembg stubbed (input has alpha)', 'torchmcubes -> skimage.measure.marching_cubes (CPU)'],
       'threshold': a.threshold, 'foreground_ratio': a.foreground}
t0 = time.time()


def mark(name, t):
    rep['stages'][name] = round(time.time() - t, 2)
    rep['peak_rss_mb_after_' + name] = round(resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024, 1)
    print(name, rep['stages'][name], 's, peak RSS', rep['peak_rss_mb_after_' + name], 'MB', flush=True)


sys.modules['rembg'] = types.ModuleType('rembg')
import numpy as np
import torch
from skimage.measure import marching_cubes as _skmc


def _mc(vol, thr):
    v, f, _, _ = _skmc(vol.detach().cpu().numpy(), level=thr)
    # torchmcubes returns (x, y, z) with x the last array axis; upstream flips back
    return torch.from_numpy(np.ascontiguousarray(v[:, ::-1])).float(), torch.from_numpy(f.astype(np.int64))


tm = types.ModuleType('torchmcubes')
tm.marching_cubes = _mc
sys.modules['torchmcubes'] = tm
sys.path.insert(0, a.src)
torch.set_num_threads(os.cpu_count() or 4)
rep['torch'] = torch.__version__
rep['threads'] = torch.get_num_threads()

t = time.time()
import tsr.models.tokenizers.image as tok
tok.hf_hub_download = lambda repo_id, filename, **kw: a.dino_config
from tsr.system import TSR
from tsr.utils import resize_foreground
from PIL import Image
mark('import', t)

t = time.time()
model = TSR.from_pretrained(a.weights, config_name='config.yaml', weight_name='model.ckpt')
model.renderer.set_chunk_size(a.chunk)
model.to('cpu')
model.eval()
mark('load_model', t)

t = time.time()
img = Image.open(a.image)
assert img.mode == 'RGBA', 'input must carry its own alpha (no background removal here)'
img = resize_foreground(img, a.foreground)
x = np.array(img).astype(np.float32) / 255.0
x = x[:, :, :3] * x[:, :, 3:4] + (1 - x[:, :, 3:4]) * 0.5
img = Image.fromarray((x * 255.0).astype(np.uint8))
img.save(os.path.join(a.out, 'input-prepared.png'))
mark('preprocess', t)

t = time.time()
with torch.no_grad():
    codes = model([img], device='cpu')
mark('inference', t)

rep['meshes'] = {}
for r in [int(s) for s in a.res.split(',') if s]:
    t = time.time()
    mesh = model.extract_mesh(codes, True, resolution=r, threshold=a.threshold)[0]
    p = os.path.join(a.out, f'mesh-{r}.ply')
    mesh.export(p)
    mark(f'extract_{r}', t)
    rep['meshes'][r] = {'file': os.path.basename(p), 'vertices': int(len(mesh.vertices)), 'faces': int(len(mesh.faces)),
                        'bytes': os.path.getsize(p), 'watertight': bool(mesh.is_watertight),
                        'extents': [round(float(e), 4) for e in mesh.extents], 'bounds': np.round(mesh.bounds, 4).tolist()}
rep['total_s'] = round(time.time() - t0, 2)
with open(os.path.join(a.out, 'tsr-report.json'), 'w') as fh:
    json.dump(rep, fh, indent=1)
print(json.dumps(rep, indent=1))
