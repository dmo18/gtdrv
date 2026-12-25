"""Dev-time tool (docs/REAL_BUILDINGS.md "The laser scan"): fits every
house of the map to the laser scan (lidar_grid.py). A house's outline is
turned to its own axes and cut, one straight cut at a time, into wings; a
wing is a rectangle with an eave height and a flat, hipped or gabled roof,
whichever is nearest to the scanned one. No house is looked at by hand.
Never imported by src/, never run at runtime.

    python scripts/real-buildings/lidar_homes.py [--box x0 z0 x1 z1] [--out file]

Reads src/world/data/miami.json (outlines, records). Writes
build/real-buildings/homes.json: { fp: { a, x, z, parts: [[u0, v0, u1, v1,
eave, rise, roof], ...], fit } } in meters, a the angle of the u axis, roof
0 flat, 1 hip, 2 gable along u, 3 gable along v; fit the share of the
house's ground where the wings are within 1 m of the scan.
"""
import argparse, json, math
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from lidar_grid import CACHE, ROOT, Grid

C = 0.5           # m, cell of the turned raster
MAX_PARTS = 5
MIN_SIDE = 5      # cells: no wing under 2.5 m
OUTSIDE = 2.0     # m, cost of a cell drawn where the outline has none
MISSED = 3.0      # m, cost of a cell of the outline left out
CLIP = 3.0        # m, a scan error counts at most this (a tree over the roof)
PER_PART = 14.0   # cells x m a wing must save to be worth its triangles


def outline(p):
    x = z = 0
    o = []
    for k in range(0, len(p), 2):
        x += p[k]; z += p[k + 1]
        o.append((x / 10, z / 10))
    return np.array(o)


def main_angle(o):
    """The outline's own axis: the direction most of its edge length runs in (mod 90)."""
    d = np.roll(o, -1, 0) - o
    L, t = np.hypot(d[:, 0], d[:, 1]), np.arctan2(d[:, 1], d[:, 0])
    best, ang = -1, 0.0
    for a in np.radians(np.arange(0, 90, 1.0)):
        e = np.abs((t - a + math.pi / 4) % (math.pi / 2) - math.pi / 4)
        s = (L * np.exp(-(e / math.radians(4))**2)).sum()
        if s > best:
            best, ang = s, a
    e = (t - ang + math.pi / 4) % (math.pi / 2) - math.pi / 4
    w = L * np.exp(-(e / math.radians(4))**2)
    return (ang + (w * e).sum() / max(1e-9, w.sum())) % (math.pi / 2)


def inside(o, x, z):
    r = np.zeros(x.shape, bool)
    j = len(o) - 1
    for i in range(len(o)):
        (xi, zi), (xj, zj) = o[i], o[j]
        if zi != zj:
            r ^= ((zi > z) != (zj > z)) & (x < (xj - xi) * (z - zi) / (zj - zi) + xi)
        j = i
    return r


def fields(H, W):
    """Distance (m) to the nearest edge a roof falls to: hip, gable along u, gable along v."""
    v, u = np.mgrid[0:H, 0:W]
    du, dv = np.minimum(u + .5, W - u - .5) * C, np.minimum(v + .5, H - v - .5) * C
    return np.minimum(du, dv), dv, du


def leaf(z, m):
    """The best roof on one rectangle: (cost, eave, rise, roof) or left empty."""
    H, W = z.shape
    miss = MISSED * m.sum()
    if H < MIN_SIDE or W < MIN_SIDE:
        return miss, None
    k = m & ~np.isnan(z)
    n = int(k.sum())
    if n < 12 or n < 0.35 * m.size:
        return miss, None
    q = z[k]
    out = OUTSIDE * float((~m).sum()) + 0.6 * float((m & np.isnan(z)).sum())
    med = float(np.median(q))
    best = (float(np.minimum(np.abs(q - med), CLIP).sum()), med, 0.0, 0)
    if med < 1.8:  # nothing stands here
        return miss, None
    for t, d in enumerate(fields(H, W), 1):
        x = d[k]
        w = np.ones(n)
        e = s = 0.0
        for _ in range(4):  # least squares, far points (a tree, a chimney) losing weight
            sw = w.sum()
            mx, mq = (w * x).sum() / sw, (w * q).sum() / sw
            v = (w * (x - mx)**2).sum()
            if v < 1e-6:
                break
            s = (w * (x - mx) * (q - mq)).sum() / v
            e = mq - s * mx
            w = 1 / np.maximum(0.25, np.abs(q - e - s * x))
        if not 0.12 < s < 1.2:
            continue
        cost = float(np.minimum(np.abs(q - e - s * x), CLIP).sum())
        rise = s * float(d.max())
        if rise > 0.6 and cost < best[0] * 0.92:
            best = (cost, e, rise, t)
    return best[0] + out + PER_PART, best[1:]


def fit(z, m):
    """Cuts the raster into at most MAX_PARTS wings, best saving first."""
    leaves = [((0, 0, m.shape[1], m.shape[0]), *leaf(z, m))]
    cuts = {}

    def best_cut(r):
        if r in cuts:
            return cuts[r]
        u0, v0, u1, v1 = r
        b = None
        for ax, lo, hi in ((0, u0, u1), (1, v0, v1)):
            for c in range(lo + 2, hi - 1, 2 if hi - lo > 24 else 1):
                p, q = ((u0, v0, c, v1), (c, v0, u1, v1)) if ax == 0 else ((u0, v0, u1, c), (u0, c, u1, v1))
                P, Q = (leaf(z[s[1]:s[3], s[0]:s[2]], m[s[1]:s[3], s[0]:s[2]]) for s in (p, q))
                if b is None or P[0] + Q[0] < b[0]:
                    b = (P[0] + Q[0], (p, *P), (q, *Q))
        cuts[r] = b
        return b
    for _ in range(12):
        if sum(l[2] is not None for l in leaves) >= MAX_PARTS:
            break
        pick = None
        for i, l in enumerate(leaves):
            if l[1] < 10:
                continue
            b = best_cut(l[0])
            if b and l[1] - b[0] > 4 and (pick is None or l[1] - b[0] > pick[0]):
                pick = (l[1] - b[0], i, b)
        if not pick:
            break
        leaves[pick[1]:pick[1] + 1] = [pick[2][1], pick[2][2]]
    return [(r, *p) for r, _, p in leaves if p]


G = None


def surface(parts, shape):
    s = np.zeros(shape)
    for (u0, v0, u1, v1), e, rise, t in parts:
        y = np.full((v1 - v0, u1 - u0), e)
        if t:
            d = fields(v1 - v0, u1 - u0)[t - 1]
            y = e + rise * d / d.max()
        s[v0:v1, u0:u1] = np.maximum(s[v0:v1, u0:u1], y)
    return s


def clean(parts, z, m):
    """A flat 'wing' whose scan is no one height is a tree over a roof: it takes the lowest real eave."""
    ok, bad = [], []
    for r, e, rise, t in parts:
        q, k = z[r[1]:r[3], r[0]:r[2]], m[r[1]:r[3], r[0]:r[2]]
        q = q[k & ~np.isnan(q)]
        rough = t == 0 and float((np.abs(q - e) < 1).mean()) < 0.55
        (bad if rough or e > 13 else ok).append((r, e, rise, t))
    low = min([p[1] for p in ok], default=3.2)
    return ok + [(r, min(max(low, 2.6), 6.5), 0.0, 0) for r, *_ in bad]


def scan(o, pad=0):
    """The outline's turned raster: (angle, origin, heights over the ground, mask, soft)."""
    global G
    G = G or Grid()
    a = main_angle(o)
    ca, sa = math.cos(a), math.sin(a)
    u, v = o[:, 0] * ca + o[:, 1] * sa, -o[:, 0] * sa + o[:, 1] * ca
    u0, v0 = u.min() - pad, v.min() - pad
    W, H = math.ceil((u.max() + pad - u0) / C), math.ceil((v.max() + pad - v0) / C)
    vv, uu = np.mgrid[0:H, 0:W]
    U, V = u0 + (uu + .5) * C, v0 + (vv + .5) * C
    x, z = U * ca - V * sa, U * sa + V * ca
    ox, oz, g = G.window(x.min() - 8, z.min() - 8, x.max() + 8, z.max() + 8)
    if not (~np.isnan(g['gnd'])).any() or (g['n'] > 0).mean() < 0.3:
        return None
    ground = float(np.nanpercentile(g['gnd'], 30))
    i, j = ((x - ox) / 0.5).astype(int), ((z - oz) / 0.5).astype(int)
    h = g['top'][j, i] - ground
    return a, u0, v0, h, inside(o, x, z), g['soft'][j, i], ground


def house(job):
    fp, p = job
    o = outline(p)
    s = scan(o)
    if s is None:
        return fp, None
    a, u0, v0, h, m, soft, _ = s
    if m.size > 40000 or m.sum() < 60:
        return fp, None
    z = np.where(soft > 0.45, np.nan, h)  # leaves over the roof say nothing about it
    parts = fit(z, m)
    if not parts:
        return fp, {'gone': round(float(np.nanmedian(h[m])), 1)}
    parts = clean(parts, z, m)
    y = surface(parts, m.shape)
    k = (m | (y > 0)) & ~np.isnan(z)
    ref = np.where(m, z, 0)
    good = float((np.abs(y - ref)[k] < 1).mean())
    return fp, {'a': round(a, 4), 'x': round(u0 * math.cos(a) - v0 * math.sin(a), 2), 'z': round(u0 * math.sin(a) + v0 * math.cos(a), 2),
                'parts': [[r[0] * C, r[1] * C, r[2] * C, r[3] * C, round(e, 1), round(rise, 1), t] for r, e, rise, t in parts], 'fit': round(good, 2)}


# ---- the game's copy: src/world/homes.gen.js -------------------------------------
# 90 printable characters a digit. A house: footprint id (3), angle in 1/8100 of
# a right angle (2), origin x and z in 0.1 m from -9000 (3 each), wings (1); a
# wing: u0 v0 u1 v1 in 0.5 m (1 each), eave in 0.15 m, rise in 0.1 m, roof (1 each).
HOME_WEST = 1400  # world/homes.js: Miami Beach from here east, the mainland apart (loaded with its own maps)
DIGITS = ''.join(chr(c) for c in range(35, 127) if chr(c) not in '\\`')  # all safe between double quotes
assert len(DIGITS) == 90


def digits(v, n):
    v = max(0, min(90**n - 1, int(round(v))))
    return ''.join(DIGITS[v // 90**(n - 1 - k) % 90] for k in range(n))


def write(res):
    B = json.loads((ROOT / 'src/world/data/miami.json').read_text())['buildings']
    for name, east in (('homes.gen.js', True), ('homes-main.gen.js', False)):
        write_part({i: r for i, r in res.items() if (B[int(i)]['p'][0] / 10 >= HOME_WEST - 60) == east}, name)


def write_part(res, name):
    out = []
    for fp in sorted(map(int, res)):
        r = res[str(fp)]
        if r.get('gone', 9) < 0.6:  # bare ground in the scan: torn down, a house of no wings
            out.append(digits(fp, 3) + digits(0, 9))
            continue
        if 'parts' not in r or r['fit'] < 0.45 or not 0 < len(r['parts']) < 90 or max(max(p[:4]) for p in r['parts']) > 44.5 or fp >= 8100 * 90:
            continue
        a = min(r['a'], math.pi / 2 - 1e-4)
        s = digits(fp, 3) + digits(a / (math.pi / 2) * 8100, 2) + digits((r['x'] + 9000) * 10, 3) + digits((r['z'] + 9000) * 10, 3) + digits(len(r['parts']), 1)
        for u0, v0, u1, v1, e, rise, t in r['parts']:
            if e < 2.25:  # a wall nobody could stand behind: the same ridge over a 2.25 m wall
                e, rise = 2.25, max(0, rise - (2.25 - e))
            s += ''.join(digits(q * 2, 1) for q in (u0, v0, u1, v1)) + digits(e / 0.15, 1) + digits(rise * 10, 1) + digits(t, 1)
        out.append(s)
    (ROOT / 'src/world' / name).write_text(
        '// Generated by scripts/real-buildings/lidar_homes.py from the public domain\n// USGS lidar survey FL_MiamiDade_D23 (docs/REAL_BUILDINGS.md "The laser scan").\n'
        '// Do not edit by hand. Pure data: no three.js, no DOM.\n// The real wings and roofs of %d houses (no wings: torn down); world/homes.js reads it.\n' % len(out)
        + 'export const HOME_CODES = "' + ''.join(out) + '";\n')
    print(f'{name}: {len(out)} houses, {sum(map(len, out)) / 1000:.0f} kB')


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--box', nargs=4, type=float, default=[-1e9, -1e9, 1e9, 1e9])
    ap.add_argument('--out', default=str(CACHE / 'homes.json'))
    ap.add_argument('--apply', action='store_true', help='write src/world/homes.gen.js')
    ap.add_argument('--ids', help='a JSON list of footprint ids (scripts/real-buildings/home-ids.mjs); without it the last fit is written again')
    a = ap.parse_args()
    if not a.ids:  # the last fit again
        return write(json.loads(Path(a.out).read_text()))
    B = json.loads((ROOT / 'src/world/data/miami.json').read_text())['buildings']
    ids = json.loads(Path(a.ids).read_text())
    x0, z0, x1, z1 = a.box
    jobs = [(i, B[i]['p']) for i in ids if x0 <= B[i]['p'][0] / 10 <= x1 and z0 <= B[i]['p'][1] / 10 <= z1]
    jobs.sort(key=lambda q: (q[1][1] // 5120, q[1][0] // 5120))
    with ProcessPoolExecutor() as ex:
        res = {str(i): r for i, r in ex.map(house, jobs, chunksize=16) if r}
    Path(a.out).write_text(json.dumps(res, separators=(',', ':')))
    ok = [r for r in res.values() if 'parts' in r]
    f = np.array([r['fit'] for r in ok] or [0])
    print(f'{len(jobs)} houses, {len(ok)} fitted, {sum("gone" in r for r in res.values())} with nothing standing in the scan, '
          f'{sum(len(r["parts"]) for r in ok) / max(1, len(ok)):.2f} wings a house, median fit {np.median(f):.2f}, under 0.6: {(f < .6).sum()}')
    if a.apply:
        # A bad run (a missing tile, a changed survey) never replaces good data.
        if len(ok) < 0.8 * len(jobs) or np.median(f) < 0.8:
            raise SystemExit('lidar: too few houses fitted or a poor fit: homes.gen.js left as it was')
        write(res)


if __name__ == '__main__':
    main()
