#!/usr/bin/env python3
"""Walls from NOAA's tilted coastal photos (docs/REAL_BUILDINGS.md "The walls").

NOAA NGS flies the coast with a camera tilted about 37 degrees and serves each
flight as map tiles (public domain, no key). The ground is in its true place
and everything tall leans away from the camera, so the walls facing it show.

  walls.py fetch [--box x0,z0,x1,z1]   tiles of every flight, cached
  walls.py lean                        how far each flight leans at each building
  walls.py read                        color, storeys and windows of each wall
  walls.py apply                       src/world/facades.gen.js, with the city's recorded styles
  walls.py sides                       the windows of each side, each at its own place
  walls.py join dir [dir ...]          the results of several machines (--box each) as one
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


BUILT = {}  # footprint -> whether the game draws it


def load_solids():
    out = defaultdict(list)
    for s in json.loads((CACHE / 'street' / 'solids.json').read_text()):
        p = np.array(s['p'], float).reshape(-1, 2)
        a = p[:, 0] @ np.roll(p[:, 1], -1) - p[:, 1] @ np.roll(p[:, 0], -1)
        BUILT[s['fp']] = s.get('b', BUILT.get(s['fp'], 1))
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


# The 2023 flight is the best exposed; the haze of 2025 and the teal shade of 2026 say little about a color.
TRUE = {f: {'ec2301a-ob-n': 3, 'ec2501a-ob-n': 0.6, 'ec2601a-ob-n': 0.4}.get(f, 1) for f in FLIGHTS}
STEP = 0.25  # meters a pixel of an unfolded wall


class Scan:
    """The laser scan's heights over the ground, trees and all (lidar_grid.py), 0.5 m a cell."""

    def __init__(self):
        self.g = {}

    def chunk(self, cx, cz):
        k = (cx, cz)
        if k not in self.g:
            f = CACHE / 'grid' / f'{cx}_{cz}.npz'
            if f.exists():
                d = np.load(f)
                t, g = d['top'].astype(np.float32), d['gnd'].astype(np.float32)
                g[g < -30000] = np.nan
                t[t < -30000] = np.nan
                self.g[k] = np.nan_to_num((t - np.nanmedian(g)) / 100, nan=0.0).reshape(1024, 1024)
            else:
                self.g[k] = None
        return self.g[k]

    def at(self, a):
        x, z = a[..., 0], a[..., 1]
        cx, cz = np.floor(x / 512).astype(int), np.floor(z / 512).astype(int)
        out = np.zeros(x.shape, np.float32)
        for k in {*zip(cx.ravel().tolist(), cz.ravel().tolist())}:
            c = self.chunk(*k)
            if c is not None:
                m = (cx == k[0]) & (cz == k[1])
                out[m] = c[((z[m] - k[1] * 512) * 2).astype(int).clip(0, 1023), ((x[m] - k[0] * 512) * 2).astype(int).clip(0, 1023)]
        return out


SCAN = Scan()


def ahead(p, v, y):
    """Whether a tree or a building stands between the wall point and the camera (which is the way the lean comes from)."""
    hid = np.zeros(p.shape[:-1], bool)
    s = math.hypot(*v)
    # The view line of the point rises 1 m while it moves -v.
    for d in np.arange(1.2, 40 * s, 1.0):
        a = p - np.asarray(v) / s * d
        hid |= SCAN.at(a) > y + d / s + 0.4
    return hid


def inside(a, q):
    x, z = a[..., 0], a[..., 1]
    c = np.zeros(x.shape, bool)
    b = np.roll(q, 1, 0)
    for (x0, z0), (x1, z1) in zip(q, b):
        if z0 != z1:
            c ^= ((z0 > z) != (z1 > z)) & (x < (x1 - x0) * (z - z0) / (z1 - z0) + x0)
    return c


def walls(photo, S, i, lean):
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
            hid = ahead(g + n * 0.3, (vx, vz), y)
            out.append({'part': part, 'edge': k, 'n': n, 'see': see, 'h': h, 'foot': foot, 'L': L, 'im': t, 'hid': hid, 'a': a, 'b': b})
    return out


def sheet(S, ids, L, out):
    from PIL import ImageDraw
    W, x, y, row = Image.new('RGB', (1900, 1500), (40, 40, 40)), 4, 4, 0
    d = ImageDraw.Draw(W)
    P = {f: Photo(f) for f in FLIGHTS}
    for i in ids:
        for f in FLIGHTS:
            if str(i) not in L[f]:
                continue
            for w in walls(P[f], S, i, L[f][str(i)]):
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


SIDE = lambda n: int(round(math.atan2(n[1], n[0]) / math.pi * 2)) % 4  # 0 east, 1 south, 2 west, 3 north


def period(prof, ok, lo, hi):
    """Autocorrelation of a profile at every lag lo..hi (meters), or None: storeys down a wall, windows along it."""
    n = len(prof)
    lags = np.arange(int(lo / STEP), int(hi / STEP) + 1)
    if ok.sum() < 1.6 * lo / STEP or n < lags[0] * 1.6:
        return None
    k = int(2.4 / STEP) | 1
    q = np.where(ok, prof, prof[ok].mean())
    e = np.pad(q, k, mode='edge')
    q = q - np.convolve(e, np.hanning(2 * k + 1) / np.hanning(2 * k + 1).sum(), 'same')[k:-k]
    q = np.where(ok, q, 0)
    out = np.full(len(lags), np.nan)
    for i, l in enumerate(lags):
        m = ok[:-l] & ok[l:] if l < n else np.zeros(0, bool)
        if m.sum() < 0.5 * l or m.sum() < 5:
            continue
        a, b = q[:-l][m], q[l:][m]
        d = math.sqrt((a * a).sum() * (b * b).sum())
        out[i] = (a * b).sum() / d if d > 0 else 0
    return out


def measure(w):
    """The numbers of one unfolded wall: its paint in this light, how much of it is window, its row and column rhythm."""
    im, ok = w['im'], ~w['hid']
    H = im.shape[0]
    # (The parapet row and the ground floor are something else than the wall.)
    up = np.zeros(ok.shape, bool)
    up[2:max(6, H - int((3.6 if w['foot'] == 0 and w['h'] > 5.5 else 0.5) / STEP))] = True
    m = ok & up
    r, g, b = im[..., 0], im[..., 1], im[..., 2]
    leaf = (g > r * 1.06) & (g > b * 1.06) & (g < 120)
    m &= ~leaf
    if m.sum() < 60 or m.sum() < 0.35 * up.sum():
        return None
    lum = im.mean(2)
    q = np.quantile(lum[m], [0.68, 0.95])
    core = m & (lum >= q[0]) & (lum <= q[1])
    paint = np.median(im[core], 0)
    dark = m & (lum < 0.72 * paint.mean())
    row = np.where(m.any(1), (lum * m).sum(1) / np.maximum(m.sum(1), 1), 0)
    rok = m.sum(1) > 0.4 * m.shape[1]
    col = np.where(m.any(0), (lum * m).sum(0) / np.maximum(m.sum(0), 1), 0)
    cok = m.sum(0) > 0.4 * up.sum(0).max()
    # Where the dark (glass, shade under a slab) sits down the wall and along it, for the shape of one window.
    dr = np.where(rok, (dark.sum(1) / np.maximum(m.sum(1), 1)), np.nan)
    dc = np.where(cok, (dark.sum(0) / np.maximum(m.sum(0), 1)), np.nan)
    sm = lambda v, k: v[k].std() / (paint.mean() + 1) if k.sum() > 4 else 0
    return {'paint': paint, 'dark': dark.sum() / m.sum(), 'area': m.sum() * STEP * STEP, 'see': w['see'], 'side': SIDE(w['n']),
            'rows': period(row, rok, 2.5, 5), 'cols': period(col, cok, 1.5, 8), 'rv': sm(row, rok), 'cv': sm(col, cok), 'dr': dr, 'dc': dc, 'L': w['L'], 'h': w['h'], 'part': w['part']}


def read_flight(job):
    flight, ids, L = job
    S, photo = load_solids(), Photo(flight)
    out = {}
    for i in ids:
        if str(i) not in L or L[str(i)][2] < 1.2:
            continue
        ms = [m for m in map(measure, walls(photo, S, i, L[str(i)])) if m]
        if ms:
            out[i] = ms
    # The light: what a white wall looks like on this side of a street in this flight. Most walls here are white or near it,
    # so the bright ones around tell the color of the sun or the shade.
    ks = [(i, k) for i in out for k in range(len(out[i]))]
    C = np.array([S[i][0][1].mean(0) for i, _ in ks]).reshape(-1, 2)
    P = np.array([out[i][k]['paint'] for i, k in ks]).reshape(-1, 3)
    s = np.array([out[i][k]['side'] for i, k in ks])
    for n, (i, k) in enumerate(ks):
        d = np.hypot(*(C - C[n]).T)
        j = np.flatnonzero((s == s[n]) & (d < max(150, np.sort(d[s == s[n]])[min(40, (s == s[n]).sum() - 1)])))
        q = P[j]
        l = q.mean(1)
        b = q[l >= np.quantile(l, 0.7)]
        w = np.median(b, 0)
        out[i][k]['f'] = flight
        out[i][k]['lit'] = float(w.mean())
        out[i][k]['rel'] = P[n] / np.maximum(w, 1)
    return flight, out


def merge(S, i, reads):
    """One building from every wall of every flight."""
    ws = [(f, m) for f, o in reads.items() for m in o.get(i, [])]
    if not ws:
        return None
    wt = lambda m: min(m['area'], 200) * m['see'] * (m['lit'] / 255) ** 2 * TRUE[m['f']]
    # Paint: a wall as bright as a sunlit wall can be. A wall in shade or behind leaves reads dark and blue: no color from it.
    lit = [(m, wt(m) * float(m['rel'].mean())) for _, m in ws if m['rel'].mean() >= 0.62 and m['lit'] >= 100]
    med, err, sun = None, 1.0, 0.0
    if lit:
        r, w = np.array([m['rel'] for m, _ in lit]), np.array([v for _, v in lit])
        med = np.array([weighted_median(r[:, c], w) for c in range(3)])
        # How far the readings disagree on the hue.
        hue = r / r.mean(1, keepdims=True)
        err, sun = float(np.average(np.abs(hue - med / med.mean()).max(1), weights=w)), float(w.sum())
    def lag(key, lo, need):
        c = [(m[key], wt(m)) for _, m in ws if m[key] is not None]
        if not c:
            return None
        A, W = np.array([a for a, _ in c]), np.array([b for _, b in c])[:, None]
        k = ~np.isnan(A)
        t = np.where(k, A, 0) * W
        a = t.sum(0) / np.maximum((W * k).sum(0), 1e-6)
        a[(W * k).sum(0) < 0.4 * W.sum()] = -1
        n = int(a.argmax())
        return (lo / STEP // 1 + n) * STEP, float(a[n]) if a[n] > need else 0.0
    big = [m for _, m in ws]
    raw = ws
    W = np.array([wt(m) for m in big])
    res = {'n': len(ws), 'paint': None if med is None else [round(float(v), 3) for v in med], 'err': err, 'sun': sun, 'floor': lag('rows', 2.5, 0.2), 'bay': lag('cols', 1.5, 0.2),
            'dark': float(np.average([m['dark'] for m in big], weights=W)), 'rv': float(np.average([m['rv'] for m in big], weights=W)),
            'cv': float(np.average([m['cv'] for m in big], weights=W)), 'area': float(sum(m['area'] for m in big))}
    res['h'] = max(s[0] for s in S[i])
    n = S[i][0][2] // 1000 % 100
    res['win'] = windows(raw, storey(res, n), res['bay'][0] if res['bay'] and res['bay'][1] > 0.2 else 0, res)
    return res


def fold(prof, per):
    """The share of a period that is dark: the profile laid over itself every `per` meters, its width at half height, and how clear it is."""
    k = max(4, int(round(per / STEP)))
    ph = (np.arange(len(prof)) * STEP / per * k).astype(int) % k
    ok = ~np.isnan(prof)
    c = np.bincount(ph[ok], minlength=k)
    if (c == 0).any():
        return None
    v = np.bincount(ph[ok], prof[ok], minlength=k) / c
    lo, hi = v.min(), v.max()
    if hi - lo < 0.08:
        return None
    # (A straight cut between two values: finer than a cell.)
    w = np.clip((v - (lo + hi) / 2) / (hi - lo) * 3 + 0.5, 0, 1).mean()
    return float(w), float(hi - lo)


SMALL, TALL, WIDE, RIBBON, BANDS, GLASS, BARE = 1, 2, 3, 4, 5, 6, 7  # world/facades.js WIN_*; 0 the game's own window


def windows(ws, floor, bay, m):
    """The kind of window a building has, from the shape of one storey by one bay."""
    if m['h'] < 6 or m['area'] < 60:
        return 0
    if m['dark'] > 0.45 and m['h'] >= 15:
        return GLASS
    if m['dark'] < 0.055:
        return BARE
    def avg(key, per):
        c = [(fold(w[key], per), w['area'] * w['see']) for _, w in ws if w['see'] > 0.4]
        c = [(a[0], a[1] * b) for a, b in c if a]
        return (sum(a * b for a, b in c) / sum(b for _, b in c)) if c else None
    f = floor or 3.2
    hh = avg('dr', f)
    ww = avg('dc', bay) if bay else None
    if hh is None:
        return 0
    if ww is None:
        # No rhythm along the wall but a strong one down it: bands from end to end.
        if m['rv'] > 0.1 and m['rv'] > 1.5 * m['cv']:
            return RIBBON if hh < 0.45 else BANDS
        return 0
    if ww > 0.68:
        return BANDS if hh > 0.5 and m['rv'] > m['cv'] else WIDE
    if ww < 0.46:
        return SMALL if hh < 0.5 else TALL
    return WIDE if hh < 0.36 else 0


def weighted_median(v, w):
    o = np.argsort(v)
    c = np.cumsum(w[o])
    return v[o][np.searchsorted(c, c[-1] / 2)]


def read(ids, jobs):
    L = json.loads((CACHE / 'street' / 'lean.json').read_text())
    S = load_solids()
    with cf.ProcessPoolExecutor(jobs) as ex:
        R = dict(ex.map(read_flight, [(f, ids, L[f]) for f in FLIGHTS]))
    out = {}
    for i in ids:
        m = merge(S, i, R)
        if m:
            out[i] = {k: (round(v, 3) if isinstance(v, float) else v) for k, v in m.items()}
            out[i]['h'], out[i]['r'] = max(s[0] for s in S[i]), S[i][0][2]
    (CACHE / 'street' / 'walls.json').write_text(json.dumps(out))
    print(f'{len(out)} of {len(ids)} buildings read')


# The City of Miami Beach's own survey of its buildings (public record): the style and storeys it recorded. No owner,
# folio, address or name is asked for.
SURVEY = 'https://services3.arcgis.com/5KQFejGl1FEovEL6/arcgis/rest/services/Historic_Properties_Database/FeatureServer/0/query'
DECO, MIMO, MED, MODERN = 1, 2, 3, 4  # world/buildlook.js ARCH_*
STYLES = {'Art Deco': DECO, 'Streamline Moderne': DECO, 'Mediterranean Revival/Art Deco Transitional': DECO, 'Post War Modern': MIMO,
          'Mediterranean Revival': MED, 'Mission Revival': MED, 'Moorish/Gothic Revival': MED, 'Contemporary': MODERN}


def survey():
    import urllib.parse
    f = CACHE / 'street' / 'survey.json'
    if not f.exists():
        rows = []
        while True:
            q = urllib.parse.urlencode({'where': '1=1', 'outFields': 'Style,Stories', 'outSR': 4326, 'f': 'geojson', 'orderByFields': 'FID',
                                        'resultOffset': len(rows), 'resultRecordCount': 500})
            r = urllib.request.Request(SURVEY + '?' + q, headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'})
            d = json.load(urllib.request.urlopen(r, timeout=60))['features']
            rows += d
            if len(d) < 500:
                break
        f.write_text(json.dumps(rows))
    out = []
    for r in json.loads(f.read_text()):
        g, a = r['geometry'], r['properties']
        if not g:
            continue
        c = np.array(g['coordinates'][0] if g['type'] == 'Polygon' else g['coordinates'][0][0])
        n = a['Stories'] or 0
        out.append((np.stack([(c[:, 0] - LON0) * KX, -(c[:, 1] - LAT0) * KZ], 1), STYLES.get((a['Style'] or '').strip(), 0), n if 0 < n < 60 else 0))
    return out


def paint(m):
    """The wall's own color as 5 bits a channel, or 0: not seen in the sun, or the photos disagree."""
    if not m['paint'] or m['sun'] < 8 or m['err'] > 0.055:
        return 0
    c = np.clip(np.array(m['paint']), 0.3, 1.0)
    r, g, b = c
    # (Shade is blue, and most walls that look faintly blue are white ones in shade: only a clear blue or green is paint.)
    if b >= r and max(c) / min(c) < 1.2:
        c = np.full(3, float(c.mean()))
    c = np.round(c * 0.95 * 31).astype(int).clip(1, 31)
    return int(c[0]) << 10 | int(c[1]) << 5 | int(c[2])


def storey(m, n):
    """Storey height in meters from the photo's rhythm and the recorded floor count n, or 0."""
    f, k = m['floor'] if m and m['floor'] else (0, 0)
    rec = m['h'] / n if m and n >= 2 else 0
    rec = rec if 2.6 <= rec <= 4.8 else 0
    if k > 0.35 and 2.6 <= f <= 4.8 and m['h'] > 8 and not (rec and abs(rec - f) < 0.35):
        return f
    return rec or (f if k and 2.6 <= f <= 4.8 and m['h'] > 8 else 0)


CODE = [chr(c) for c in range(35, 127) if chr(c) not in '\\"']  # 90 characters


def digits(v, n):
    assert 0 <= v < 90 ** n, (v, n)
    o = ''
    for _ in range(n):
        o = CODE[v % 90] + o
        v //= 90
    return o


def apply():
    W = {int(k): v for k, v in json.loads((CACHE / 'street' / 'walls.json').read_text()).items()}
    S, city = load_solids(), survey()
    C = np.array([c[0].mean(0) for c in city])
    base = min(S)
    out, last, n = '', base, defaultdict(int)
    for i in sorted(S):
        if not BUILT[i]:
            continue
        q = S[i][0][1]
        m = q.mean(0)
        st = fl = 0
        for j in np.argsort(np.hypot(*(C - m).T))[:8]:
            if inside(m[None], city[j][0])[0]:
                st, fl = city[j][1:]
                break
        w = W.get(i)
        col = paint(w) if w else 0
        rec = S[i][0][2] // 1000 % 100 or fl
        sh = storey(w, rec) if w else 0
        bay = w['bay'][0] if w and w['bay'] and w['bay'][1] > 0.25 and w['h'] > 6 else 0
        while bay > 5.2:
            bay /= 2
        bay = bay if 2.2 <= bay else 0
        # Rows far stronger than columns on a tall wall: a balcony or a ledge on every floor. Mostly dark: glass.
        bal = 0
        if w and w['h'] >= 12 and w['area'] > 80:
            bal = 2 if w['rv'] > 0.13 and w['rv'] > 1.25 * w['cv'] else 1
        win = w['win'] if w else 0
        if not (col or st or sh or bay or bal or win):
            continue
        v = col | (round((sh - 2.4) / 0.1) if sh else 0) << 15 | (round((bay - 1.8) / 0.4) if bay else 0) << 20 | st << 24 | bal << 27 | win << 29
        out += digits(i - last, 2) + digits(v, 5)
        last = i
        for k, x in (('color', col), ('style', st), ('storey', sh), ('windows', bay), ('balcony read', bal), ('window shape', win)):
            n[k] += bool(x)
    # The sides two flights agree on: which side, its ground span, storey, offset from the roof, window height, columns.
    D = {int(k): v for k, v in json.loads((CACHE / 'street' / 'sides.json').read_text()).items()}
    lay_first = last = min(D)
    lay_out, k = '', 0
    for i in sorted(D):
        if not BUILT[i]:
            continue
        p = S[i][0][1]
        lo, hi = p.min(0), p.max(0)
        w = W.get(i)
        for sd, l in sorted(D[i].items()):
            # (Where nothing shows, the flights have little to agree on: a blank wall passes on its own.)
            if S[i][0][0] < 6.5 or not w or not w['paint'] or (l['rows'] and (l['agree'] < 0.5 or l['fit'] < 0.55)):
                continue
            ax = 1 if sd in '02' else 0
            many = sum(len(r[2]) for r in l['rows']) >= 12  # trees do not make a dozen marks in rows and columns
            # (One flight in the shade and one in the sun agree on trees as well as on windows: more has to speak for those.)
            if not l['order'] or (l['rows'] and (l['cover'] < 0.6 or l['agree'] < (0.6 if l['n'] > 2 else 0.7) - 0.15 * many or l['fit'] < 0.65 - 0.1 * many or l['rest'] > 0.15)):
                continue
            wide = hi[ax] - lo[ax]
            lay_out += digits(i - last, 2) + digits(int(sd), 1) + digits(int((lo[ax] + 9000) * 10), 3) + digits(int(wide * 10), 2) + digits(int(S[i][0][0] * 10), 2)
            lay_out += digits(int(89 * l['seen'][0] / wide), 1) + digits(min(89, round(89 * l['seen'][1] / wide)), 1) + digits(len(l['rows']), 1)
            y, was = 0, None
            for t, h, ws in l['rows']:
                # (Longer than 8.9 m: in two pieces.)
                ws = [[x + 8.8 * q, min(8.9, z - 8.8 * q)] for x, z in ws for q in range(max(1, math.ceil((z - 0.1) / 8.8)))]
                ws = [(round(max(0, x) * 10), max(1, round(z * 10))) for x, z in ws]
                step = max(0, min(89, round((t - y) * 5)))
                y += step / 5
                lay_out += digits(step, 1) + digits(min(89, round(h * 10)), 1) + digits(0 if ws == was else len(ws), 1)
                if ws != was:
                    lay_out += ''.join(digits(x, 2) + digits(z, 1) for x, z in ws)
                was = ws
            last = i
            k += 1
    (ROOT / 'src' / 'world' / 'facades.gen.js').write_text(
        '// Generated by scripts/real-buildings/walls.py from NOAA\'s public domain coastal photos and the\n'
        '// City of Miami Beach\'s public building survey (docs/REAL_BUILDINGS.md "The walls"). Do not edit by\n'
        '// hand. Pure data: no three.js, no DOM. world/facades.js reads it.\n'
        f'export const FIRST_FP = {base};\n'
        f'export const FACADE_CODES = "{out}";\n'
        '// Sides whose real window layout two flights agree on.\n'
        f'export const FIRST_SIDE_FP = {lay_first};\n'
        f'export const SIDE_CODES = "{lay_out}";\n')
    print(len(S), 'buildings:', dict(n), k, 'window layouts', len(out) + len(lay_out), 'bytes')


COLS = 96  # columns a side is told in


def side_reads(job):
    """Every side of every building in one flight: how dark each column is above the ground floor, and each row, measured
    against the wall round it. Columns run along the side over the footprint's box, rows down from the roof."""
    flight, ids, L = job
    S, photo = load_solids(), Photo(flight)
    out = {}
    for i in ids:
        if str(i) not in L or L[str(i)][2] < 1.2 or S[i][0][0] < 5.5:
            continue
        p0 = S[i][0][1]
        lo, hi = p0.min(0), p0.max(0)
        acc = {}
        for w in walls(photo, S, i, L[str(i)]):
            if w['see'] < 0.33 or w['part'] or w['L'] < 5:
                continue
            sd = SIDE(w['n'])
            ax = 1 if sd in (0, 2) else 0
            if abs(w['n'][1 - ax]) < 0.8:
                continue
            H, n = w['im'].shape[:2]
            lum = w['im'].mean(2)
            ok = ~w['hid']
            y = w['h'] - (np.arange(H) + 0.5) * STEP
            up = (y > (3.8 if w['h'] > 6.5 else 0.8)) & (y < w['h'] - 0.7)
            m = ok & up[:, None]
            if m.sum() < 80 or m.sum() < 0.5 * up.sum() * n:
                continue
            # The wall round a pixel: the bright part of its own neighborhood (a shadow across the wall is not a window).
            k = int(3.2 / STEP)
            v = np.where(m, lum, np.nan)
            base = np.empty_like(lum)
            for c in range(0, n, 4):
                q = v[:, max(0, c - k):c + k + 4]
                for r in range(0, H, 4):
                    z = q[max(0, r - k):r + k + 4]
                    z = z[~np.isnan(z)]
                    base[r:r + 4, c:c + 4] = np.quantile(z, 0.75) if len(z) > 20 else np.nan
            d = np.clip(1 - lum / np.maximum(base, 8), 0, 0.6)
            d[~m] = np.nan
            pa, pb = w['a'], w['b']
            t = pa[ax] + (np.arange(n) + 0.5) * STEP / w['L'] * (pb[ax] - pa[ax])
            x = ((t - lo[ax]) / max(hi[ax] - lo[ax], 1) * COLS)
            acc.setdefault(sd, []).append((d, x, w['see'], w['h']))
        res = {}
        for sd, ws in acc.items():
            R = int(math.ceil(max(w[3] for w in ws) / STEP))
            num, den = np.zeros((R, COLS)), np.zeros((R, COLS))
            for d, x, see, h in ws:
                g = ~np.isnan(d)
                # (Spread each picture column over the columns it covers.)
                for c in range(COLS):
                    j = int(np.clip(np.interp(c + 0.5, x if x[0] < x[-1] else x[::-1], np.arange(len(x)) if x[0] < x[-1] else np.arange(len(x))[::-1]), 0, len(x) - 1))
                    if min(x[0], x[-1]) - 1 <= c + 0.5 <= max(x[0], x[-1]) + 1:
                        num[:len(d), c] += np.where(g[:, j], np.nan_to_num(d[:, j]), 0)
                        den[:len(d), c] += g[:, j]
            with np.errstate(invalid='ignore'):
                res[sd] = np.where(den > 0, num / np.maximum(den, 1), np.nan).astype(np.float32)
        if res:
            out[i] = res
    return flight, out


def corr(a, b):
    k = ~np.isnan(a) & ~np.isnan(b)
    if k.sum() < 40:
        return -1
    a, b = a[k] - a[k].mean(), b[k] - b[k].mean()
    d = math.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / d) if d > 0 else 0


def shift(m, dr, dc):
    o = np.full_like(m, np.nan)
    H, W = m.shape
    r0, r1, c0, c1 = max(0, dr), min(H, H + dr), max(0, dc), min(W, W + dc)
    o[r0:r1, c0:c1] = m[r0 - dr:r1 - dr, c0 - dc:c1 - dc]
    return o


def agree(maps):
    """The flights' pictures of one side laid on each other (each may sit a little off), and how well two of them agree."""
    if len(maps) < 2:
        return None, 0
    best = (0, None)
    for a in range(len(maps)):
        all_, n = [maps[a]], 1
        got = []
        for b in range(len(maps)):
            if a == b or maps[b].shape != maps[a].shape:
                continue
            c = max(((corr(maps[a], shift(maps[b], dr, dc)), dr, dc) for dr in range(-3, 4) for dc in range(-5, 6)), key=lambda t: t[0])
            if c[0] > 0.3:
                all_.append(shift(maps[b], c[1], c[2]))
                n += 1
                got.append(c[0])
        if got and max(got) + 0.05 * n > best[0]:
            best = (max(got) + 0.05 * n, np.nanmedian(np.array(all_), 0), max(got))
    return (best[1], best[2]) if best[1] is not None else (None, 0)


def blobs(g):
    """The joined patches of a mask: a list of (rows, columns)."""
    g, out = g.copy(), []
    for r, c in zip(*np.nonzero(g)):
        if not g[r, c]:
            continue
        g[r, c] = False
        todo, got = [(r, c)], []
        while todo:
            y, x = todo.pop()
            got.append((y, x))
            for v, u in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                if 0 <= v < g.shape[0] and 0 <= u < g.shape[1] and g[v, u]:
                    g[v, u] = False
                    todo.append((v, u))
        q = np.array(got)
        out.append((q[:, 0], q[:, 1]))
    return out


def lay(m, width):
    """The windows of an agreed side, each at its own place: {seen: [from, to] (m along the side), rows: [[top, height,
    [[from, wide], ...]], ...] (m, top measured down from the roof), fit, deep}, or None when it cannot be told."""
    cell, ok = width / COLS, ~np.isnan(m)
    cols = np.nonzero(ok.mean(0) > 0.5 * max(ok.mean(0).max(), 0.01))[0]
    if len(cols) < 12 or ok.sum() * cell * STEP < 12:
        return None
    seen = [float(cols[0] * cell), float((cols[-1] + 1) * cell)]
    rows = np.nonzero(ok[:, cols].mean(1) > 0.5)[0]
    if len(rows) * STEP < 2:
        return None
    v = np.where(ok, m, 0)
    deep = float(np.quantile(m[ok], 0.97))
    out = {'seen': seen, 'rows': [], 'fit': 1, 'deep': round(deep, 2)}
    if deep < 0.13:
        return out  # a blank wall
    R, aside = [], np.zeros_like(ok)
    H0, last_ = np.nonzero(ok.any(1))[0][0], np.nonzero(ok.any(1))[0][-1]
    for r, c in blobs(v > max(0.06, 0.4 * deep)):
        # Each patch again at half its own depth: two windows that a shade joined come apart.
        top = np.quantile(v[r, c], 0.9)
        g = np.zeros_like(ok)
        g[r, c] = v[r, c] > 0.55 * top
        for y, x in blobs(g):
            y0, y1, x0, x1 = y.min(), y.max() + 1, x.min(), x.max() + 1
            h, w = (y1 - y0) * STEP, (x1 - x0) * cell
            if h < 0.45 or w < 0.45 or len(y) * STEP * cell < 0.35:
                continue
            # (A thin line at the end of the seen part is the building's own edge.)
            # So is one along the roof line, or a lawn or a lower roof along the bottom:
            # none of them counts against the rest (what else is no window does, in `fit`).
            edge = x0 <= cols[0] + 1 or x1 >= cols[-1]
            rim = edge or y0 <= H0 + 1 or y1 >= last_
            if len(y) < 0.5 * (y1 - y0) * (x1 - x0) or (h > 3 and w > 2.6) or h > 9 or (edge and h > 2.2) or (edge and w < 0.7) or (w > 8 and h < 0.6) or (y0 <= H0 + 1 and w > 0.4 * width):
                if rim:
                    aside[max(0, y0 - 1):y1 + 1, max(0, x0 - 1):x1 + 1] = True
                continue
            if top < 0.15:
                continue
            R.append([y0 * STEP, y1 * STEP, x0 * cell, x1 * cell])
    if not R:
        return None
    # Windows of one storey share a row, and rows share their columns: small reading errors even out.
    R.sort()
    groups = []
    for q in R:
        for g in groups:
            t, e = np.median([w[0] for w in g]), np.median([w[1] for w in g])
            if min(q[1], e) - max(q[0], t) > 0.6 * max(q[1] - q[0], e - t):
                g.append(q)
                break
        else:
            groups.append([q])
    for k in (2, 3):
        vals = sorted((q[k], n) for n, q in enumerate(R))
        n = 0
        while n < len(vals):
            e = n
            while e < len(vals) and vals[e][0] - vals[n][0] < 0.45:
                e += 1
            mid = float(np.median([t[0] for t in vals[n:e]]))
            for t in vals[n:e]:
                R[t[1]][k] = mid
            n = e
    for g in groups:
        t, e = float(np.median([w[0] for w in g])), float(np.median([w[1] for w in g]))
        out['rows'].append([round(t, 2), round(e - t, 2), [[round(q[2], 2), round(q[3] - q[2], 2)] for q in sorted(g, key=lambda q: q[2]) if q[3] > q[2]]])
    out['rows'].sort()
    q = np.zeros_like(v)
    for t, h, ws in out['rows']:
        for x, w in ws:
            q[int(t / STEP):int(math.ceil((t + h) / STEP)), int(x / cell):int(math.ceil((x + w) / cell))] = 1
    out['rest'] = round(float(((v > max(0.12, 0.5 * deep)) & (q == 0) & ok).sum() / ok.sum()), 2)  # dark that no window explains: trees, mostly
    out['fit'] = round(corr(np.where(ok & ~aside, q, np.nan), m), 2)
    # Storeys behind trees or a lower roof go on as the ones above them.
    low, H = (rows[-1] + 1) * STEP, len(m) * STEP
    glass = [sum(w for _, w in r[2]) for r in out['rows']]
    main = [r for r, g in zip(out['rows'], glass) if g >= 0.5 * max(glass)]
    d = [b[0] - a[0] for a, b in zip(main, main[1:]) if 2.4 < b[0] - a[0] < 4.8]
    pitch, last = (float(np.median(d)) if d else 3.2), main[-1]
    while last[0] + pitch + last[1] < H - 3.6 and len(out['rows']) < 60:
        last = [round(last[0] + pitch, 2), last[1], last[2]]
        if last[0] + last[1] > low:
            out['rows'].append(last)
    out['rows'].sort()
    return out


def lay_down(m, width):
    """`lay`, and for a tall wall that is a muddle at its foot (a lower front, trees) the part above that: its storeys go on down."""
    best = lay(m, width)
    for cut in (0.8, 0.65, 0.5):
        if best and best['fit'] >= 0.6 or len(m) * STEP * cut < 9:
            break
        q = m.copy()
        q[int(len(m) * cut):] = np.nan
        l = lay(q, width)
        if l and l['rows'] and l['fit'] >= 0.6:
            best = l
    return best


def tidy(l, high):
    """Drops the marks of a layout that do not stand like windows (each has others like it in its row or column, none
    lies across another). True when what is left is most of what was read, and as much as such a wall has."""
    W = [(x, t, w, h) for t, h, ws in l['rows'] for x, w in ws if h >= 0.6]
    if not l['rows']:
        return True
    def cross(a, b):
        return min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]), min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1])
    def mates(a, W):
        n = 0
        for b in W:
            ox, oy = cross(a, b)
            if a is not b and max(a[3], b[3]) < 1.7 * min(a[3], b[3]) and max(a[2], b[2]) < 2.4 * min(a[2], b[2]):
                n += (oy > 0.7 * min(a[3], b[3])) + (ox > 0.7 * min(a[2], b[2]))
        return n
    keep = sorted(W, key=lambda a: -mates(a, W))
    out = []
    for a in keep:
        if all(min(cross(a, b)) < 0.15 for b in out):
            out.append(a)
    # (A tall stair window stands alone; nothing else does.)
    out = [a for a in out if mates(a, out) > 0 or (a[3] > 3.5 and a[2] < 4)]
    if len(out) < 3:
        return False
    was, now = (sum(q[2] * q[3] for q in Q) for Q in (W, out))
    ok = set(out)
    l['rows'] = [[t, h, q] for t, h, ws in l['rows'] for q in [[[x, w] for x, w in ws if (x, t, w, h) in ok]] if q]
    area = (l['seen'][1] - l['seen'][0]) * max(high - 4, 3)
    if out and high > 9 and high - max(q[1] + q[3] for q in out) > 8.5:
        return False  # read only half way down
    return now >= 0.7 * was and len(out) >= area / 60 and now > (0.1 if high > 20 else 0.04) * area


def sides(ids, jobs):
    L = json.loads((CACHE / 'street' / 'lean.json').read_text())
    S = load_solids()
    parts = [ids[k::4] for k in range(4)]
    R = defaultdict(lambda: defaultdict(list))
    with cf.ProcessPoolExecutor(jobs) as ex:
        for f, o in ex.map(side_reads, [(f, q, L[f]) for f in FLIGHTS for q in parts]):
            for i, r in o.items():
                for sd, m in r.items():
                    R[i][sd].append(m)
    out, seen = {}, 0
    for i in R:
        p = S[i][0][1]
        ext = p.max(0) - p.min(0)
        for sd, maps in R[i].items():
            seen += 1
            m, c = agree(maps)
            if m is None or c < 0.42:
                # (Two flights that both see an even wall have no pattern to agree on.)
                flat = [q for q in maps if (~np.isnan(q)).sum() > 300 and np.nanquantile(q, 0.97) < 0.12]
                if len(flat) < 2 or len(flat) < 0.6 * len(maps):
                    continue
                m, c = flat[0], 0
            if m is None:
                continue
            l = lay_down(m, float(ext[1 if sd in (0, 2) else 0]))
            if l:
                l['agree'], l['n'] = round(c, 2), len(maps)
                up = maps[0][3:max(8, len(maps[0]) - int(3.8 / STEP))]
                l['cover'] = round(float(np.mean([(~np.isnan(q[3:3 + len(up)])).mean() for q in maps])), 2)
                l['order'] = int(tidy(l, S[i][0][0]))
                out.setdefault(i, {})[sd] = l
    (CACHE / 'street' / 'sides.json').write_text(json.dumps(out))
    print(f'{seen} sides of {len(R)} buildings seen, {sum(map(len, out.values()))} agreed on {len(out)} buildings')


def pick(S, box):
    x0, z0, x1, z1 = box
    return [i for i, s in S.items() if x0 <= s[0][1][:, 0].mean() <= x1 and z0 <= s[0][1][:, 1].mean() <= z1]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('cmd', choices=['fetch', 'lean', 'read', 'sides', 'apply', 'sheet', 'join'])
    ap.add_argument('dirs', nargs='*')
    ap.add_argument('--box', default='1300,-6000,9000,6000')
    ap.add_argument('--fp', default='')
    ap.add_argument('--out', default=str(CACHE / 'street' / 'walls.jpg'))
    ap.add_argument('--jobs', type=int, default=4)
    o = ap.parse_args()
    if o.cmd == 'join':
        for n in ('lean', 'walls', 'sides'):
            out = {}
            for d in o.dirs:
                for k, v in json.loads((Path(d) / f'{n}.json').read_text()).items():
                    if n == 'lean':
                        out.setdefault(k, {}).update(v)
                    else:
                        out[k] = v
            (CACHE / 'street' / f'{n}.json').write_text(json.dumps(out))
        return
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
    if o.cmd == 'read':
        read(ids, o.jobs)
    if o.cmd == 'sides':
        sides(ids, o.jobs)
    if o.cmd == 'apply':
        apply()
    if o.cmd == 'sheet':
        L = json.loads((CACHE / 'street' / 'lean.json').read_text())
        sheet(S, [int(v) for v in o.fp.split(',')] if o.fp else ids[:12], L, o.out)


if __name__ == '__main__':
    main()
