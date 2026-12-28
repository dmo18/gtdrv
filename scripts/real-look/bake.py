"""Bakes the ground detail picture of the real-look test (src/render/reallook.js).

usage: python3 -I scripts/real-look/bake.py [assets/cc0] [public/real/ground.jpg]

One 512 px JPG from the CC0 asphalt (ambientCG Asphalt031, docs/CC0_ASSETS.md):
  R  brightness detail, 0.5 = the surface's own mean (the game multiplies by 2 R)
  G  normal x, B  normal y (OpenGL convention, 0.5 = flat)
No chroma subsampling, so the normal channels stay sharp. Deterministic.
"""
import sys
from PIL import Image
import numpy as np

src = sys.argv[1] if len(sys.argv) > 1 else 'assets/cc0'
out = sys.argv[2] if len(sys.argv) > 2 else 'public/real/ground.jpg'
col = np.asarray(Image.open(f'{src}/Asphalt031/color.jpg').convert('RGB'), dtype=np.float32) / 255
nrm = np.asarray(Image.open(f'{src}/Asphalt031/normal.jpg').convert('RGB'), dtype=np.uint8)
lum = col @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
det = np.clip(0.5 * lum / lum.mean(), 0, 1)
img = np.dstack([(det * 255 + 0.5).astype(np.uint8), nrm[..., 0], nrm[..., 1]])
Image.fromarray(img, 'RGB').save(out, quality=82, subsampling=0)
print(out, img.shape, 'mean detail', float(det.mean()))

# The walls' picture: the same layout from the painted plaster.
wall_out = out.replace('ground', 'wall')
col = np.asarray(Image.open(f'{src}/PaintedPlaster017/color.jpg').convert('RGB'), dtype=np.float32) / 255
nrm = np.asarray(Image.open(f'{src}/PaintedPlaster017/normal.jpg').convert('RGB'), dtype=np.uint8)
lum = col @ np.array([0.2126, 0.7152, 0.0722], dtype=np.float32)
det = np.clip(0.5 * lum / lum.mean(), 0, 1)
img = np.dstack([(det * 255 + 0.5).astype(np.uint8), nrm[..., 0], nrm[..., 1]])
Image.fromarray(img, 'RGB').save(wall_out, quality=82, subsampling=0)
print(wall_out, img.shape)
