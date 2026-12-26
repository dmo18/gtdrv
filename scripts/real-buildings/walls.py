#!/usr/bin/env python3
"""Walls from NOAA's tilted coastal photos (docs/REAL_BUILDINGS.md "The walls").

NOAA NGS flies the coast with a camera tilted about 37 degrees and serves each
flight as map tiles (public domain, no key). The ground is in its true place
and everything tall leans away from the camera, so the walls facing it show.

  walls.py fetch [--box x0,z0,x1,z1]   tiles of every flight, cached
  walls.py lean                        how far each flight leans at each building
  walls.py read                        color, storeys and windows of each wall
  walls.py sheet --fp a,b,c --out f    the walls of some buildings, to look at

Reads build/real-buildings/street/solids.json (street-solids.mjs). The
pictures are never committed or shipped: only the numbers read from them.
"""
import argparse, io, json, math, sys, urllib.request
import concurrent.futures as cf
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'build' / 'real-buildings'
TILES = CACHE / 'oblique'
URL = 'https://stormscdn.ngs.noaa.gov/{}/{}/{}/{}'
FLIGHTS = ['ec1901b-ob-n', 'ec2201a-ob-n', 'ec2301a-ob-n', 'ec2401a-ob-n', 'ec2501a-ob-n', 'ec2601a-ob-n']
Z = 19
LAT0, LON0, R = 25.78, -80.18, 6371008.8  # the projection of scripts/fetch-map.mjs
KX = math.pi / 180 * R * math.cos(math.radians(LAT0))
KZ = math.pi / 180 * R
N = 256 * 2 ** Z


def px(x, z):
    """Game meters to pixels of the whole world at zoom Z."""
    lon, lat = LON0 + np.asarray(x) / KX, LAT0 - np.asarray(z) / KZ
    return (lon + 180) / 360 * N, (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * N


PPM = float(px(1, 0)[0] - px(0, 0)[0])  # pixels a meter (about 3.7)


def load_solids():
    out = defaultdict(list)
    for s in json.loads((CACHE / 'street' / 'solids.json').read_text()):
        p = np.array(s['p'], float).reshape(-1, 2)
        a = p[:, 0] @ np.roll(p[:, 1], -1) - p[:, 1] @ np.roll(p[:, 0], -1)
        out[s['fp']].append((s['h'], p if a > 0 else p[::-1], s['r']))  # x east, z south: this turn puts outward at (dz, -dx)
    return out


def get(job):
    flight, x, y = job
    f = TILES / flight / f'{x}-{y}.jpg'
    if f.exists():
        return 1
    for k in range(4):
        try:
            q = urllib.request.Request(URL.format(flight, Z, x, y), headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'})
            d = urllib.request.urlopen(q, timeout=40).read()
            im = Image.open(io.BytesIO(d))
            f.parent.mkdir(parents=True, exist_ok=True)
            if im.size != (256, 256):
                f.write_bytes(b'')  # nothing flown here
            else:
                im.convert('RGB').save(f, quality=95)
            return 1
        except Exception:
            if k == 3:
                return 0


class Photo:
    """A flight's tiles as one picture, read where asked."""

    def __init__(self, flight):
        self.flight, self.tiles = flight, {}

    def tile(self, x, y):
        k = (x, y)
        if k not in self.tiles:
            f = TILES / self.flight / f'{x}-{y}.jpg'
            ok = f.exists() and f.stat().st_size > 0
            self.tiles[k] = np.asarray(Image.open(f)) if ok else None
            if len(self.tiles) > 400:
                self.tiles.pop(next(iter(self.tiles)))
        return self.tiles[k]

    def crop(self, x0, y0, x1, y1):
        """Pixels [y0:y1, x0:x1] of the world, or None where not all flown."""
        out = np.zeros((y1 - y0, x1 - x0, 3), np.uint8)
        for ty in range(y0 // 256, (y1 - 1) // 256 + 1):
            for tx in range(x0 // 256, (x1 - 1) // 256 + 1):
                t = self.tile(tx, ty)
                if t is None:
                    return None
                a, b = max(x0, tx * 256), max(y0, ty * 256)
                c, d = min(x1, tx * 256 + 256), min(y1, ty * 256 + 256)
                out[b - y0:d - y0, a - x0:c - x0] = t[b - ty * 256:d - ty * 256, a - tx * 256:c - tx * 256]
        # (Black is the edge of a flight.)
        return None if (out.max(2) < 4).mean() > 0.02 else out


def bilinear(a, x, y):
    h, w = a.shape[:2]
    x, y = np.clip(x, 0, w - 1.001), np.clip(y, 0, h - 1.001)
    i, j = x.astype(int), y.astype(int)
    u, v = (x - i), (y - j)
    if a.ndim == 3:
        u, v = u[..., None], v[..., None]
    return (a[j, i] * (1 - u) + a[j, i + 1] * u) * (1 - v) + (a[j + 1, i] * (1 - u) + a[j + 1, i + 1] * u) * v


def edges(p, step=0.5):
    """Points along an outline and the outward normal at each."""
    q = np.roll(p, -1, 0)
    pts, nor = [], []
    for a, b in zip(p, q):
        d = b - a
        L = np.hypot(*d)
        if L < 1.5:
            continue
        t = (np.arange(int(L / step)) + 0.5) * step / L
        pts.append(a + t[:, None] * d)
        nor.append(np.repeat([[d[1] / L, -d[0] / L]], len(t), 0))
    return (np.concatenate(pts), np.concatenate(nor)) if pts else (None, None)


V = np.round(np.arange(-0.96, 0.961, 0.04), 2)  # meters a roof leans a meter of height, east and south
VX, VZ = np.meshgrid(V, V)


def response(photo, h, p):
    """How well the roof outline, moved by each lean, sits on edges in the picture: a map over (VZ, VX)."""
    pts, nor = edges(p, 0.8)
    if pts is None:
        return None
    m = 0.96 * h + 3
    x0, y0 = px(p[:, 0].min() - m, p[:, 1].min() - m)
    x1, y1 = px(p[:, 0].max() + m, p[:, 1].max() + m)
    x0, y0, x1, y1 = int(x0), int(y0), int(x1) + 2, int(y1) + 2
    im = photo.crop(x0, y0, x1, y1)
    if im is None:
        return None
    g = im.astype(np.float32).mean(2)
    g = (g[:-1, :-1] + g[1:, :-1] + g[:-1, 1:] + g[1:, 1:]) / 4
    gy, gx = np.gradient(g)
    n = np.hypot(gx, gy) + 6
    gx, gy = gx / n, gy / n
    if len(pts) > 160:
        k = np.linspace(0, len(pts) - 1, 160).astype(int)
        pts, nor = pts[k], nor[k]
    X, Y = px(pts[:, 0], pts[:, 1])
    s = PPM * h
    xs = (X[None] - x0 - 0.5 + (VX.ravel() * s)[:, None]).round().astype(int).clip(0, gx.shape[1] - 1)
    ys = (Y[None] - y0 - 0.5 + (VZ.ravel() * s)[:, None]).round().astype(int).clip(0, gx.shape[0] - 1)
    e = np.abs(gx[ys, xs] * nor[None, :, 0] + gy[ys, xs] * nor[None, :, 1]).mean(1).reshape(VX.shape)
    return (e - e.mean()) / (e.std() + 1e-6)


def spread(e):
    """The best of each lean's neighbors: a lean drifts across a street."""
    q = np.pad(e, 1, mode='edge')
    return np.max([q[i:i + e.shape[0], j:j + e.shape[1]] for i in range(3) for j in range(3)], 0)


def top(parts):
    """The prism whose roof is looked for: the outline, or a tall step on it."""
    a = lambda p: abs(p[:, 0] @ np.roll(p[:, 1], -1) - p[:, 1] @ np.roll(p[:, 0], -1)) / 2
    return max(parts, key=lambda s: a(s[1]) * min(s[0], 30))


def lean_flight(job):
    flight, ids = job
    S, photo = load_solids(), Photo(flight)
    c = {i: S[i][0][1].mean(0) for i in ids}
    ids = sorted(ids, key=lambda i: (c[i][1] // 60, c[i][0]))
    E = {}
    for i in ids:
        h, p, _ = top(S[i])
        if h < 3:
            continue
        e = response(photo, h, p)
        if e is not None:
            E[i] = (e, min(h, 25) ** 0.5)
    ks = list(E)
    if not ks:
        return flight, {}
    C = np.array([c[i] for i in ks])
    F = {i: spread(E[i][0]) for i in ks}
    out = {}
    for n, i in enumerate(ks):
        d = np.hypot(*(C - C[n]).T)
        near = [j for j in np.argsort(d)[:13] if d[j] < 110]
        t = E[i][0] * E[i][1] * 1.5
        for j in near:
            if ks[j] != i:
                t = t + F[ks[j]] * E[ks[j]][1] * math.exp(-d[j] / 60)
        a, b = np.unravel_index(t.argmax(), t.shape)
        # Settle on this building's own best spot beside the shared one.
        e = E[i][0][max(0, a - 1):a + 2, max(0, b - 1):b + 2]
        u, w = np.unravel_index(e.argmax(), e.shape)
        a, b = max(0, a - 1) + u, max(0, b - 1) + w
        out[i] = [float(V[b]), float(V[a]), round(float(E[i][0][a, b]), 2), round(float((t.max() - t.mean()) / t.std()), 2)]
    return flight, out


STEP = 0.25  # meters a pixel of an unfolded wall


def ahead(p, S, ids, v, y, own):
    """Whether something taller stands between the wall point and the camera (which is the way the lean comes from)."""
    hid = np.zeros(p.shape[:-1], bool)
    for j in ids:
        for k, (h, q, _) in enumerate(S[j]):
            if j == own:
                continue
            # The view line of the point rises 1 m while it moves -v: find it inside the outline below its roof.
            for t in np.linspace(0.5, max(h, 1), max(3, min(24, int(h * math.hypot(*v) / 1.5)))):
                a = p - np.asarray(v) * t
                hid |= inside(a, q) & (y + t < h - 0.3)
    return hid


def inside(a, q):
    x, z = a[..., 0], a[..., 1]
    c = np.zeros(x.shape, bool)
    b = np.roll(q, 1, 0)
    for (x0, z0), (x1, z1) in zip(q, b):
        if z0 != z1:
            c ^= ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / (z1 - z0) + x0)
    return c


def walls(photo, S, i, lean, near):
    """The walls of a building this flight sees, each unfolded: rows from the roof down, columns left to right from the street."""
    vx, vz = lean[:2]
    out = []
    for part, (h, p, _) in enumerate(S[i]):
        # (A step stands on what is under it.)
        foot = 0 if part == 0 else S[i][0][0]
        if h - foot < 2.5:
            continue
        for k in range(len(p)):
            a, b = p[k], p[(k + 1) % len(p)]
            L = float(np.hypot(*(b - a)))
            if L < 4:
                continue
            n = np.array([(b - a)[1], -(b - a)[0]]) / L
            see = -(n[0] * vx + n[1] * vz)
            if see < 0.22:
                continue
            u, y = np.meshgrid((np.arange(int(L / STEP)) + 0.5) * STEP, h - (np.arange(int((h - foot) / STEP)) + 0.5) * STEP)
            g = a + (u / L)[..., None] * (b - a)
            q = g + y[..., None] * np.array([vx, vz])
            X, Y = px(q[..., 0], q[..., 1])
            x0, y0, x1, y1 = int(X.min()) - 2, int(Y.min()) - 2, int(X.max()) + 3, int(Y.max()) + 3
            im = photo.crop(x0, y0, x1, y1)
            if im is None:
                continue
            t = bilinear(im.astype(np.float32), X - x0 - 0.5, Y - y0 - 0.5)
            hid = ahead(g + n * 0.3, S, near, (vx, vz), y, i)
            out.append({'part': part, 'edge': k, 'n': n, 'see': see, 'h': h, 'foot': foot, 'L': L, 'im': t, 'hid': hid})
    return out


def neighbors(S, ids):
    c = np.array([S[i][0][1].mean(0) for i in ids])
    r = np.array([np.hypot(*(S[i][0][1] - S[i][0][1].mean(0)).T).max() for i in ids])
    top_h = np.array([max(s[0] for s in S[i]) for i in ids])
    at = {i: n for n, i in enumerate(ids)}
    return lambda i: [ids[j] for j in np.flatnonzero(np.hypot(*(c - c[at[i]]).T) < r + r[at[i]] + top_h * 0.9) if ids[j] != i]


def sheet(S, ids, L, out):
    from PIL import ImageDraw
    near = neighbors(S, list(S))
    W, x, y, row = Image.new('RGB', (1900, 1500), (40, 40, 40)), 4, 4, 0
    d = ImageDraw.Draw(W)
    P = {f: Photo(f) for f in FLIGHTS}
    for i in ids:
        for f in FLIGHTS:
            if str(i) not in L[f]:
                continue
            for w in walls(P[f], S, i, L[f][str(i)], near(i)):
                if w['L'] < 8:
                    continue
                t = w['im'].copy()
                t[w['hid']] = t[w['hid']] * 0.35 + np.array([90, 0, 90])
                m = Image.fromarray(t.clip(0, 255).astype(np.uint8)).resize((t.shape[1] * 2, t.shape[0] * 2))
                if x + m.width > 1896:
                    x, y, row = 4, y + row + 16, 0
                W.paste(m, (x, y + 11))
                d.text((x, y), f"{i} {f[2:4]} {'ESWN'[int(round(math.atan2(w['n'][1], w['n'][0]) / math.pi * 2)) % 4]} {w['see']:.1f}", fill='yellow')
                x, row = x + max(m.width, 70) + 6, max(row, m.height)
    W.save(out, quality=90)


def pick(S, box):
    x0, z0, x1, z1 = box
    return [i for i, s in S.items() if x0 <= s[0][1][:, 0].mean() <= x1 and z0 <= s[0][1][:, 1].mean() <= z1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['fetch', 'lean', 'read', 'sheet'])
    ap.add_argument('--box', default='1300,-6000,9000,6000')
    ap.add_argument('--fp', default='')
    ap.add_argument('--out', default=str(CACHE / 'street' / 'walls.jpg'))
    ap.add_argument('--jobs', type=int, default=4)
    o = ap.parse_args()
    S = load_solids()
    ids = pick(S, [float(v) for v in o.box.split(',')])
    if o.cmd == 'fetch':
        want = set()
        for i in ids:
            for h, p, _ in S[i]:
                m = 0.96 * h + 4
                a, b = px(p[:, 0].min() - m, p[:, 1].min() - m), px(p[:, 0].max() + m, p[:, 1].max() + m)
                want |= {(x, y) for x in range(int(a[0]) // 256, int(b[0]) // 256 + 1) for y in range(int(a[1]) // 256, int(b[1]) // 256 + 1)}
        J = [(f, x, y) for f in FLIGHTS for x, y in sorted(want)]
        with cf.ThreadPoolExecutor(12) as ex:
            ok = sum(ex.map(get, J))
        print(f'{len(ids)} buildings, {ok} of {len(J)} tiles')
        sys.exit(ok < 0.99 * len(J))
    if o.cmd == 'lean':
        with cf.ProcessPoolExecutor(o.jobs) as ex:
            L = dict(ex.map(lean_flight, [(f, ids) for f in FLIGHTS]))
        (CACHE / 'street' / 'lean.json').write_text(json.dumps(L))
        for f, l in L.items():
            v = np.array(list(l.values()))
            print(f, len(l), 'median lean', np.round(np.median(v[:, :2], 0), 2) if len(v) else '', 'peak', round(float(np.median(v[:, 2])), 2) if len(v) else '')
    if o.cmd == 'sheet':
        L = json.loads((CACHE / 'street' / 'lean.json').read_text())
        sheet(S, [int(v) for v in o.fp.split(',')] if o.fp else ids[:12], L, o.out)


if __name__ == '__main__':
    main()
