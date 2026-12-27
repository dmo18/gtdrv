"""Dev-time tool (docs/REAL_BUILDINGS.md "The ground"): random open spots of
the map, the aerial photo round each with the kind of ground the game draws
there, to score by eye. Never imported by src/, never run at runtime.

    python scripts/real-buildings/ground-spots.py out.png [count] [seed]
"""
import sys

import numpy as np
from PIL import Image, ImageDraw

import cover as C

NAMES = 'concrete asphalt lawn planting sand pavers court clay'.split()


def main(out, count=48, seed=7):
    c = np.load(C.COVER)
    free = np.frombuffer((C.A.CACHE / 'ground' / 'open.bin').read_bytes(), np.uint8).reshape(c.shape) > 0
    j, i = np.nonzero(C.box_sum(free, 1) == 9)
    pick = np.random.default_rng(seed).choice(len(i), count, replace=False)
    S, cols = 200, 8
    im = Image.new('RGB', (cols * S, -(-count // cols) * (S + 14)))
    d = ImageDraw.Draw(im)
    for n, k in enumerate(pick):
        x, z = C.X0 + (i[k] + 0.5) * C.CELL, C.Z0 + (j[k] + 0.5) * C.CELL
        a, _, _ = C.A.crop(int(x) - 20, int(z) - 20, int(x) + 20, int(z) + 20)
        X, Y = n % cols * S, n // cols * (S + 14)
        im.paste(Image.fromarray(a).resize((S - 2, S - 2)), (X, Y))
        d.ellipse((X + S / 2 - 7, Y + S / 2 - 7, X + S / 2 + 7, Y + S / 2 + 7), outline=(255, 0, 0), width=2)
        d.text((X + 3, Y + S), f'{n + 1} {NAMES[c[j[k], i[k]]]}', fill=(255, 255, 255))
    im.save(out)


if __name__ == '__main__':
    main(sys.argv[1], *map(int, sys.argv[2:]))
