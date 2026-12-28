"""Dev-time tool (docs/REAL_BUILDINGS.md "The ground"): every tree of Miami
Beach from the public domain laser scan (USGS): where its crown peaks, how
high and how wide, and whether it is a palm. Needs lidar_grid.py's grids and
open-ground.mjs's raster. Never imported by src/, never run at runtime.

    python scripts/real-buildings/trees.py     src/world/realtrees.gen.js
"""
import numpy as np

import cover as C

GRID = C.A.CACHE / 'grid'
SPAN, CELL = 512, 0.5  # lidar_grid.py
NONE = -32000
OUT = C.A.ROOT / 'src' / 'world' / 'realtrees.gen.js'
LOW, HIGH = 2.5, 30  # m, a tree
APART = 5  # half meters: one crown peak in this reach


def smooth(a, r):
    return C.box_sum(a, r) / (2 * r + 1) ** 2


def window_max(a, r):
    """The largest value within r cells either way."""
    out = a.copy()
    for ax in (0, 1):
        src = out.copy()
        for s in range(1, r + 1):
            for d in (-s, s):
                b = np.roll(src, d, ax)
                np.maximum(out, b, out=out)
    return out


def canopy():
    """Height above the ground of what is leaves, on half meters over the map."""
    n = int(SPAN / CELL)
    w, h = int((C.X1 - C.X0) / CELL), int((C.Z1 - C.Z0) / CELL)
    top = np.zeros((h, w), np.float32)
    for f in GRID.glob('*.npz'):
        i, j = map(int, f.stem.split('_'))
        ox, oz = int((i * SPAN - C.X0) / CELL), int((j * SPAN - C.Z0) / CELL)
        a0, a1, b0, b1 = max(0, ox), min(w, ox + n), max(0, oz), min(h, oz + n)
        if a0 >= a1 or b0 >= b1:
            continue
        g = np.load(f)
        t, d, many, all_ = (g[k].reshape(n, n).astype(np.float32) for k in ('top', 'gnd', 'm', 'n'))
        base = np.where(d > NONE, d, np.nan)
        # The ground: the lowest over 16 m blocks, spread evenly.
        k = 32
        with np.errstate(all='ignore'):
            block = np.nanmedian(base.reshape(n // k, k, n // k, k).transpose(0, 2, 1, 3).reshape(n // k, n // k, -1), 2)
        block = np.nan_to_num(block, nan=float(np.nanmedian(base)) if np.isfinite(base).any() else 100)
        ground = np.repeat(np.repeat(block, k, 0), k, 1)
        leaves = C.box_sum(many, 1) > 0.3 * np.maximum(1, C.box_sum(all_, 1))
        t = np.where((t > NONE) & leaves, (t - ground) / 100, 0)
        top[b0:b1, a0:a1] = t[b0 - oz:b1 - oz, a0 - ox:a1 - ox]
    return top


def trees():
    c = canopy()
    s = smooth(c, 2)
    peak = (s == window_max(s, APART)) & (window_max(c, 2) >= LOW + 0.5) & (s > 1.2)
    tall = window_max(c, 2)
    jj, ii = np.nonzero(peak)
    h = np.minimum(HIGH, tall[jj, ii])
    # The crown's reach: the mean distance, in eight directions, to where it ends.
    r = np.zeros(len(jj))
    H, W = c.shape
    for a in range(8):
        dx, dz = np.cos(a * np.pi / 4), np.sin(a * np.pi / 4)
        on, d = np.ones(len(jj), bool), np.zeros(len(jj))
        for k in range(1, 17):
            y, x = np.clip((jj + dz * k).astype(int), 0, H - 1), np.clip((ii + dx * k).astype(int), 0, W - 1)
            on &= s[y, x] > np.maximum(1, h * 0.35)
            on &= s[y, x] <= s[jj, ii] * 1.02 + 0.2
            d += on * CELL
        r += d / 8
    x, z = C.X0 + (ii + 0.5) * CELL, C.Z0 + (jj + 0.5) * CELL
    r = np.maximum(r, 0.8)
    # One tree under one crown: the tallest first, none inside the crown of one kept.
    cells, keep = {}, []
    for k in np.argsort(-(h + r)):
        a, b = int(x[k] // 8), int(z[k] // 8)
        if any(np.hypot(x[k] - x[q], z[k] - z[q]) < max(2.5, 0.8 * r[q]) for i in (-1, 0, 1) for j in (-1, 0, 1) for q in cells.get((a + i, b + j), ())):
            continue
        cells.setdefault((a, b), []).append(k)
        keep.append(k)
    return x[keep], z[keep], h[keep], r[keep]


TILE = 64  # m
PALM = 2.4  # a crown this many times as high as it is wide (from the trunk out) is a palm's


def apply():
    x, z, h, r = trees()
    w, hh = (C.X1 - C.X0) // C.CELL, (C.Z1 - C.Z0) // C.CELL
    free = np.frombuffer((C.A.CACHE / 'ground' / 'open.bin').read_bytes(), np.uint8).reshape(hh, w) > 0
    # Wires, posts and shrubs are thinner than any crown.
    k = r >= 1.1
    x, z, h, r = x[k], z[k], h[k], r[k]
    # A trunk under a crown that leans over a street or a roof: on the nearest open ground within 3 m.
    room = C.box_sum(~free, 1) == 0
    steps = sorted((np.hypot(a, b), a, b) for a in np.arange(-3, 3.1, 0.5) for b in np.arange(-3, 3.1, 0.5) if np.hypot(a, b) <= 3)
    done = np.zeros(len(x), bool)
    nx, nz = x.copy(), z.copy()
    for _, a, b in steps:
        i, j = ((x + a - C.X0) // C.CELL).astype(int), ((z + b - C.Z0) // C.CELL).astype(int)
        on = ~done & (i >= 0) & (j >= 0) & (i < w) & (j < hh)
        on[on] = room[j[on], i[on]]
        nx[on], nz[on] = x[on] + a, z[on] + b
        done |= on
    x, z, h, r = nx[done], nz[done], h[done], r[done]
    # On bare sand it is a lifeguard tower or a sail, no tree.
    cover = np.load(C.COVER)
    green = C.box_sum((cover == C.LAWN) | (cover == C.PLANTING), 1)
    i, j = ((x - C.X0) // C.CELL).astype(int), ((z - C.Z0) // C.CELL).astype(int)
    k = (cover[j, i] != C.SAND) | (green[j, i] > 1)
    x, z, h, r = x[k], z[k], h[k], r[k]
    palm = (r <= 2.8) & (h >= 4.5) & (h / r >= PALM)
    tw, th = -(-(C.X1 - C.X0) // TILE), -(-(C.Z1 - C.Z0) // TILE)
    at = [[] for _ in range(tw * th)]
    n = len(C.DIGITS)
    for q in np.lexsort((x, z)):
        a, b = int((x[q] - C.X0) // TILE), int((z[q] - C.Z0) // TILE)
        u, v = int((x[q] - C.X0 - a * TILE) * n / TILE), int((z[q] - C.Z0 - b * TILE) * n / TILE)
        size = min(44, int((h[q] - 2) * 2))
        at[b * tw + a].append(C.DIGITS[u] + C.DIGITS[v] + C.DIGITS[size * 2 + int(palm[q])])
    s = ''.join(C.DIGITS[min(n - 1, len(t))] + ''.join(t[:n - 1]) for t in at)
    OUT.write_text(f"""// Generated by scripts/real-buildings/trees.py from the public domain laser
// scan (USGS). Do not edit by hand. Pure data: no three.js, no DOM.
// The {len(x)} trees of Miami Beach (world/realtrees.js reads them), by squares of
// {TILE} m: how many, then three characters each: place in the square, height and palm or not.
export const TREES_X0 = {C.X0}, TREES_Z0 = {C.Z0}, TREES_TILE = {TILE}, TREES_W = {tw};
export const TREES = '{s.replace(chr(39), chr(92) + chr(39))}';
""")
    print(f'{len(x)} trees, {palm.sum()} of them palms, {len(s)} characters')


if __name__ == '__main__':
    apply()
