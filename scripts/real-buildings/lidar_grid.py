"""Dev-time tool (docs/REAL_BUILDINGS.md "The laser scan"): turns the lidar
tiles of lidar_fetch.py into 0.5 m grids in the game's own coordinates, in
512 m chunks under build/real-buildings/grid (cached; safe to run again).
Never imported by src/, never run at runtime.

    python scripts/real-buildings/lidar_grid.py [tile ...]

A chunk holds, in centimeters above sea level (int16, NONE where no point):
  top  the highest first return (a roof, a crown), low  the lowest point,
  gnd  the lowest ground point (class 2), soft  the share (0 to 255) of
  points that are one of several returns: leaves, not roofs.
Needs numpy, laspy, lazrs.
"""
import math, sys, time
from pathlib import Path

import laspy
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'build' / 'real-buildings'
GRID = CACHE / 'grid'
CELL, SPAN = 0.5, 512  # m a cell, m a chunk
N = int(SPAN / CELL)
NONE = -32000
FT = 0.3048006096012192
# The projection of scripts/fetch-map.mjs.
LAT0, LON0, R = 25.78, -80.18, 6371008.8
KX, KZ = math.pi / 180 * R * math.cos(math.radians(LAT0)), math.pi / 180 * R


def florida_east(lat, lon):
    """NAD83(2011) / Florida East (US survey feet), the tiles' own system."""
    a, f = 6378137.0, 1 / 298.257222101
    k0, l0, p0 = 0.999941177, math.radians(-81), math.radians(24 + 1 / 3)
    e2 = f * (2 - f)
    ep = e2 / (1 - e2)

    def arc(p):
        return a * ((1 - e2 / 4 - 3 * e2**2 / 64 - 5 * e2**3 / 256) * p - (3 * e2 / 8 + 3 * e2**2 / 32 + 45 * e2**3 / 1024) * np.sin(2 * p)
                    + (15 * e2**2 / 256 + 45 * e2**3 / 1024) * np.sin(4 * p) - (35 * e2**3 / 3072) * np.sin(6 * p))
    p, l = np.radians(lat), np.radians(lon)
    n = a / np.sqrt(1 - e2 * np.sin(p)**2)
    t, c, A = np.tan(p)**2, ep * np.cos(p)**2, (l - l0) * np.cos(p)
    x = k0 * n * (A + (1 - t + c) * A**3 / 6 + (5 - 18 * t + t**2 + 72 * c - 58 * ep) * A**5 / 120)
    y = k0 * (arc(p) - arc(p0) + n * np.tan(p) * (A**2 / 2 + (5 - t + 9 * c + 4 * c**2) * A**4 / 24 + (61 - 58 * t + t**2 + 600 * c - 330 * ep) * A**6 / 720))
    return (x + 200000.0) / FT, y / FT


def to_game(X, Y):
    """Feet to game meters: a quadratic fitted over the tile (under 1 cm off)."""
    x0, x1, y0, y1 = X.min(), X.max(), Y.min(), Y.max()
    la, lo = np.meshgrid(np.linspace(25.70, 25.86, 60), np.linspace(-80.26, -80.09, 60))
    E, F = florida_east(la, lo)
    m = (E > x0 - 4000) & (E < x1 + 4000) & (F > y0 - 4000) & (F < y1 + 4000)
    cx, cy = (x0 + x1) / 2, (y0 + y1) / 2

    def terms(u, v):
        u, v = (u - cx) / 5000, (v - cy) / 5000
        return np.stack([np.ones_like(u), u, v, u * v, u * u, v * v], -1)
    T = terms(E[m], F[m])
    gx, gz = (lo[m] - LON0) * KX, -(la[m] - LAT0) * KZ
    ax, az = np.linalg.lstsq(T, gx, rcond=None)[0], np.linalg.lstsq(T, gz, rcond=None)[0]
    assert np.abs(T @ ax - gx).max() < 0.02 and np.abs(T @ az - gz).max() < 0.02
    G = terms(X, Y)
    return G @ ax, G @ az


def empty():
    return {'top': np.full(N * N, NONE, np.int16), 'low': np.full(N * N, 32000, np.int16), 'gnd': np.full(N * N, 32000, np.int16),
            'n': np.zeros(N * N, np.uint16), 'm': np.zeros(N * N, np.uint16)}


def chunk_file(i, j):
    return GRID / f'{i}_{j}.npz'


def grid(tile):
    done = GRID / f'{tile}.done'
    if done.exists():
        return None
    f = laspy.read(CACHE / 'lidar' / f'{tile}.laz')
    c = np.asarray(f.classification)
    ok = ~np.isin(c, (7, 9, 18)) & (np.asarray(f.withheld) == 0)  # noise and water out
    c = c[ok]
    x, z = to_game(np.asarray(f.x)[ok], np.asarray(f.y)[ok])
    y = np.clip(np.asarray(f.z)[ok] * FT * 100, -3000, 31000).astype(np.int16)
    first, many = np.asarray(f.return_number)[ok] == 1, np.asarray(f.number_of_returns)[ok] > 1
    ci, cj = np.floor(x / SPAN).astype(int), np.floor(z / SPAN).astype(int)
    key = ci * 10000 + cj
    order = np.argsort(key, kind='stable')
    keys, start = np.unique(key[order], return_index=True)
    for k, a, b in zip(keys, start, [*start[1:], len(order)]):
        s = order[a:b]
        i, j = ci[s[0]], cj[s[0]]
        cell = (np.floor((z[s] - j * SPAN) / CELL).astype(int).clip(0, N - 1) * N + np.floor((x[s] - i * SPAN) / CELL).astype(int).clip(0, N - 1))
        file = chunk_file(i, j)
        g = dict(np.load(file)) if file.exists() else empty()
        fs, gs = first[s], c[s] == 2
        np.maximum.at(g['top'], cell[fs], y[s][fs])
        np.minimum.at(g['low'], cell, y[s])
        np.minimum.at(g['gnd'], cell[gs], y[s][gs])
        g['n'] = np.minimum(65535, g['n'].astype(int) + np.bincount(cell, minlength=N * N)).astype(np.uint16)
        g['m'] = np.minimum(65535, g['m'].astype(int) + np.bincount(cell[many[s]], minlength=N * N)).astype(np.uint16)
        np.savez_compressed(file, **g)
    done.write_text('')
    return len(c)


class Grid:
    """Windows of the grids: top, low, gnd (m, nan where none), soft (0..1)."""
    def __init__(self):
        self.cache = {}

    def chunk(self, i, j):
        if (i, j) not in self.cache:
            f = chunk_file(i, j)
            g = dict(np.load(f)) if f.exists() else empty()
            self.cache[i, j] = {k: v.reshape(N, N) for k, v in g.items()}
            if len(self.cache) > 24:
                self.cache.pop(next(iter(self.cache)))
        return self.cache[i, j]

    def window(self, x0, z0, x1, z1):
        a0, a1, b0, b1 = (math.floor(v / CELL) for v in (x0, x1, z0, z1))
        W, H = a1 - a0 + 1, b1 - b0 + 1
        out = {k: np.zeros((H, W), np.float32) for k in ('top', 'low', 'gnd', 'n', 'm')}
        for i in range(a0 // N, a1 // N + 1):
            for j in range(b0 // N, b1 // N + 1):
                g = self.chunk(i, j)
                u0, u1, v0, v1 = max(a0, i * N), min(a1 + 1, (i + 1) * N), max(b0, j * N), min(b1 + 1, (j + 1) * N)
                for k in out:
                    out[k][v0 - b0:v1 - b0, u0 - a0:u1 - a0] = g[k][v0 - j * N:v1 - j * N, u0 - i * N:u1 - i * N]
        for k in ('top', 'low', 'gnd'):
            v = out[k]
            v[np.abs(v) >= 31999] = np.nan
            v /= 100
        out['soft'] = out.pop('m') / np.maximum(1, out['n'])
        return a0 * CELL, b0 * CELL, out


if __name__ == '__main__':
    GRID.mkdir(parents=True, exist_ok=True)
    tiles = sys.argv[1:] or sorted(f.stem for f in (CACHE / 'lidar').glob('*.laz'))
    for t in tiles:
        t0 = time.time()
        n = grid(t)
        print(f'{t}: ' + (f'{n / 1e6:.1f} M points in {time.time() - t0:.0f} s' if n else 'cached'), flush=True)
