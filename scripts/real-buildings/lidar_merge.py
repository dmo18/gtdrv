"""Dev-time tool (docs/REAL_BUILDINGS.md "The laser scan"): joins the grids
that several machines made of different tiles (lidar_fetch.py --part) into
build/real-buildings/grid. A square on the edge of two tiles is in more than
one of them, each with its own tile's points: the same rule as within one
machine (highest top, lowest ground, counts added). Never imported by src/.

    python scripts/real-buildings/lidar_merge.py dir1 dir2 [...]
"""
import shutil, sys
from pathlib import Path
import numpy as np
from lidar_grid import GRID

if __name__ == '__main__':
    GRID.mkdir(parents=True, exist_ok=True)
    if any(GRID.iterdir()):
        raise SystemExit(f'lidar: {GRID} is not empty')
    files, joined = {}, 0
    for d in map(Path, sys.argv[1:]):
        for f in d.iterdir():
            files.setdefault(f.name, []).append(f)
    for name, fs in files.items():
        if len(fs) == 1 or not name.endswith('.npz'):
            shutil.copyfile(fs[0], GRID / name)
            continue
        g = dict(np.load(fs[0]))
        for f in fs[1:]:
            o = np.load(f)
            g['top'] = np.maximum(g['top'], o['top'])
            for k in ('low', 'gnd'):
                g[k] = np.minimum(g[k], o[k])
            for k in ('n', 'm'):
                g[k] = np.minimum(65535, g[k].astype(int) + o[k]).astype(np.uint16)
        np.savez_compressed(GRID / name, **g)
        joined += 1
    print(f'{len(list(GRID.glob("*.done")))} tiles, {len(files)} files, {joined} squares on a tile edge joined')
