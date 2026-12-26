#!/usr/bin/env python3
"""Dev-time tool (docs/REAL_BUILDINGS.md): reads Miami-Dade County's 3D
building model (a file geodatabase of roof and wall triangles from the 2015
lidar) and works out, for every building of the map file on the South Beach
launch map, its real roof form (flat, hipped, gabled) and its real height
steps (podium, wings, tower). Never imported by the game, never run at
runtime. Run by the `Real buildings` workflow, or by hand:

    pip install pyogrio==0.13.0
    python3 scripts/real-buildings/model3d.py BuildingModel.gdb

Output (git ignored): build/real-buildings/shapes.ndjson, one building a
line: { i: index in miami.json, cover: share of it under the model,
roof: 1 flat | 2 hipped | 3 gabled, top: m,
steps: [{ h: m, rects: [[x0, z0, x1, z1], ...] }, ...] tallest first }.
apply-shapes.mjs writes them into the map file.

How: the model's roof triangles go on a grid in map meters; each building
outline is sampled at 2 m (the game's own box raster, world/miami.js BC)
and every sample takes the height of the roof over it, above the model's
own ground. Sloped samples over half the roof make it pitched; else the
sample heights are grouped into at most three steps, as the game groups
building parts (a height within 15 % of a step's top joins it), and each
step is covered by its largest rectangles.
"""
import json
import math
import os
import struct
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT_DIR = os.path.join(ROOT, 'build', 'real-buildings')
MAP = os.path.join(ROOT, 'src', 'world', 'data', 'miami.json')
BOX = {'s': 25.744, 'n': 25.827, 'w': -80.168, 'e': -80.115}  # fetch-records.mjs BOX
WEST_LIMIT = 1400  # lib.mjs JOIN_WEST: Miami Beach as the map holds it
FT = 0.3048
BC = 2.0  # the game's box raster, m
JOIN = 0.85  # world/miami.js PART_JOIN
LEVELS = 3  # world/miami.js PART_LEVELS
MIN_COVER = 0.7
MIN_STEP = 4.0  # m between the lowest and the tallest step, at least
MIN_SHARE = 0.1  # of the outline's samples, for a step to count
MIN_CELLS = 12

LAT0, LON0, R = 25.78, -80.18, 6371008.8
KX = math.pi / 180 * R * math.cos(LAT0 * math.pi / 180)
KZ = math.pi / 180 * R
RM = 6378137.0
COS0 = math.cos(LAT0 * math.pi / 180)


def merc(lon, lat):
    return lon * math.pi / 180 * RM, math.log(math.tan(math.pi / 4 + lat * math.pi / 360)) * RM


def to_map(x, y):
    lon = x / RM * 180 / math.pi
    lat = (2 * math.atan(math.exp(y / RM)) - math.pi / 2) * 180 / math.pi
    return (lon - LON0) * KX, -(lat - LAT0) * KZ


def first_xy(buf):
    o = 0
    while True:
        bo = '<' if buf[o] == 1 else '>'
        t, = struct.unpack_from(bo + 'I', buf, o + 1)
        o += 5
        if (t & 0xffff) % 1000 in (3, 17):
            return struct.unpack_from(bo + 'dd', buf, o + 8)
        o += 4


def rings(buf):
    """The outer rings of a WKB Z surface (TIN, polyhedral surface, multipolygon)."""
    out = []

    def geom(o):
        bo = '<' if buf[o] == 1 else '>'
        t, = struct.unpack_from(bo + 'I', buf, o + 1)
        o += 5
        dim = 3 if (t // 1000) % 2 == 1 or t & 0x80000000 else 2
        base = (t & 0xffff) % 1000
        if base in (3, 17):
            nr, = struct.unpack_from(bo + 'I', buf, o)
            o += 4
            for r in range(nr):
                n, = struct.unpack_from(bo + 'I', buf, o)
                o += 4
                if r == 0 and dim == 3:
                    v = struct.unpack_from(bo + 'd' * (n * 3), buf, o)
                    out.append(v)
                o += 8 * n * dim
            return o
        if base in (6, 7, 15, 16):
            n, = struct.unpack_from(bo + 'I', buf, o)
            o += 4
            for _ in range(n):
                o = geom(o)
            return o
        raise ValueError('WKB type %d' % t)

    geom(0)
    return out


def read_model(gdb):
    """Roof triangles of the box on a grid: cell -> [(ax, az, ah, bx, bz, bh, cx, cz, ch, flat, azimuth)]."""
    import pyogrio
    x0, y0 = merc(BOX['w'], BOX['s'])
    x1, y1 = merc(BOX['e'], BOX['n'])
    n = pyogrio.read_info(gdb)['features']
    grid = {}
    cell = 8.0
    kept = 0
    for start in range(0, n, 40000):
        _, _, geoms, _ = pyogrio.raw.read(gdb, skip_features=start, max_features=40000, columns=[])
        for g in geoms:
            if g is None:
                continue
            fx, fy = first_xy(g)
            if not (x0 <= fx <= x1 and y0 <= fy <= y1):
                continue
            kept += 1
            tris = rings(g)
            zmin = min(min(v[2::3]) for v in tris)
            for v in tris:
                if len(v) < 12:
                    continue
                # A fan over the ring (the model's faces are triangles; a polygon face is flat).
                nx = ny = nz = 0.0
                m = len(v) // 3 - 1
                for i in range(m):
                    a0, a1, a2 = v[3 * i], v[3 * i + 1], v[3 * i + 2]
                    b0, b1, b2 = v[3 * i + 3], v[3 * i + 4], v[3 * i + 5]
                    nx += (a1 - b1) * (a2 + b2)
                    ny += (a2 - b2) * (a0 + b0)
                    nz += (a0 - b0) * (a1 + b1)
                # (Mercator stretches x and y by 1 / cos(lat), and z is in feet: the normal in true meters.)
                nx *= COS0 * FT
                ny *= COS0 * FT
                nz *= COS0 * COS0
                ln = math.sqrt(nx * nx + ny * ny + nz * nz)
                if ln < 1e-9:
                    continue
                k = abs(nz) / ln
                if k < 0.25:
                    continue  # a wall
                zm = sum(v[2:3 * m:3]) / m
                if zm - zmin < 1.5:
                    continue  # the floor
                flat = k > 0.975
                az = math.atan2(ny, nx) if not flat else 0.0
                pts = [to_map(v[3 * i], v[3 * i + 1]) + ((v[3 * i + 2] - zmin) * FT,) for i in range(m)]
                for i in range(1, m - 1):
                    a, b, c = pts[0], pts[i], pts[i + 1]
                    t = (a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2], flat, az)
                    cx0 = int(math.floor(min(a[0], b[0], c[0]) / cell))
                    cx1 = int(math.floor(max(a[0], b[0], c[0]) / cell))
                    cz0 = int(math.floor(min(a[1], b[1], c[1]) / cell))
                    cz1 = int(math.floor(max(a[1], b[1], c[1]) / cell))
                    for ci in range(cx0, cx1 + 1):
                        for cj in range(cz0, cz1 + 1):
                            grid.setdefault((ci, cj), []).append(t)
    return grid, cell, kept


def roof_at(grid, cell, x, z):
    """(height m, flat, azimuth) of the highest roof triangle over a point, or None."""
    best = None
    for t in grid.get((int(math.floor(x / cell)), int(math.floor(z / cell))), ()):
        ax, az, ah, bx, bz, bh, cx, cz, ch = t[:9]
        d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if abs(d) < 1e-9:
            continue
        u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d
        v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d
        w = 1 - u - v
        if u < -1e-6 or v < -1e-6 or w < -1e-6:
            continue
        h = u * ah + v * bh + w * ch
        if best is None or h > best[0]:
            best = (h, t[9], t[10])
    return best


def decode(p):
    out = []
    x = z = 0
    for i in range(0, len(p), 2):
        x += p[i]
        z += p[i + 1]
        out.append((x / 10, z / 10))
    return out


def inside(pts, x, z):
    c = False
    j = len(pts) - 1
    for i in range(len(pts)):
        xi, zi = pts[i]
        xj, zj = pts[j]
        if (zi > z) != (zj > z) and x < (xj - xi) * (z - zi) / (zj - zi) + xi:
            c = not c
        j = i
    return c


def largest_rect(mask, w, h):
    """The largest all-true rectangle of a row-major mask: (cells, i0, j0, i1, j1)."""
    best = (0, 0, 0, 0, 0)
    heights = [0] * w
    for j in range(h):
        for i in range(w):
            heights[i] = heights[i] + 1 if mask[j * w + i] else 0
        stack = []
        for i in range(w + 1):
            cur = heights[i] if i < w else 0
            start = i
            while stack and stack[-1][1] >= cur:
                s, hh = stack.pop()
                a = hh * (i - s)
                if a > best[0]:
                    best = (a, s, j - hh + 1, i - 1, j)
                start = s
            stack.append((start, cur))
    return best


def shape_of(b, roof, boxes=2, small=100, share=0.6):
    """roof(x, z): (height m, flat, azimuth) over a point, or None (this model, or lidar_shapes.py).
    A step takes up to `boxes` boxes of `small` m2 or more, and at least `share` of its ground."""
    pts = decode(b['p'])
    x0 = min(p[0] for p in pts)
    x1 = max(p[0] for p in pts)
    z0 = min(p[1] for p in pts)
    z1 = max(p[1] for p in pts)
    w = int(math.ceil((x1 - x0) / BC))
    h = int(math.ceil((z1 - z0) / BC))
    if w < 2 or h < 2 or w > 200 or h > 200:
        return None
    cells = {}
    n_in = 0
    sloped = 0
    axis = [0.0, 0.0]
    for j in range(h):
        for i in range(w):
            x = x0 + (i + 0.5) * BC
            z = z0 + (j + 0.5) * BC
            if not inside(pts, x, z):
                continue
            n_in += 1
            r = roof(x, z)
            if r is None:
                continue
            cells[(i, j)] = r[0]
            if not r[1]:
                sloped += 1
                # The fall line's axis, folded to a half turn and doubled, so opposite slopes add up.
                axis[0] += math.cos(2 * r[2])
                axis[1] += math.sin(2 * r[2])
    if n_in < 4 or len(cells) < n_in * MIN_COVER:
        return None
    out = {'cover': round(len(cells) / n_in, 2), 'top': round(max(cells.values()) * 2) / 2}
    if sloped > len(cells) * 0.5:
        # One axis of fall (the two sides of a ridge) is a gable; falls every way a hip.
        one = math.hypot(axis[0], axis[1]) / sloped
        out['roof'] = 3 if one > 0.8 else 2
        return out
    out['roof'] = 1
    # The roof deck: the median height over the outline (a sign pylon, a
    # stair head or a tank raises the top, not the deck).
    mids = sorted(cells.values())
    out['mid'] = round(mids[len(mids) // 2] * 2) / 2
    # Steps, tallest first: a height within 15 % of a step's top joins it.
    hs = sorted(cells.values(), reverse=True)
    tops = []
    for v in hs:
        if not tops or v < tops[-1][0] * JOIN:
            tops.append([v, 0])
        tops[-1][1] += 1
    # A step under a tenth of the outline (a stair head, a tank, a parapet
    # corner) is its neighbor's: the one below when there is one.
    floor = max(MIN_CELLS, n_in * MIN_SHARE)
    k = 0
    while k < len(tops) and len(tops) > 1:
        if tops[k][1] < floor:
            if k + 1 < len(tops):
                tops[k + 1][1] += tops[k][1]
            else:
                tops[k - 1][1] += tops[k][1]
            tops.pop(k)
            k = 0
        else:
            k += 1
    while len(tops) > LEVELS:
        bi = min(range(len(tops) - 1), key=lambda q: tops[q][0] / max(0.1, tops[q + 1][0]))
        tops[bi][1] += tops[bi + 1][1]
        tops.pop(bi + 1)
    if len(tops) < 2 or tops[0][0] - tops[-1][0] < MIN_STEP:
        return out
    # A step's height: the median of its samples (a parapet or a tank on it does not raise it).
    levels = []
    for q, (top, _) in enumerate(tops):
        lo = tops[q + 1][0] if q + 1 < len(tops) else -1
        mine = sorted(v for v in cells.values() if lo < v <= top)
        if not mine:
            continue
        levels.append((top, mine[len(mine) // 2]))
    steps = []
    for q, (top, med) in enumerate(levels):
        if q == len(levels) - 1:
            steps.append({'h': round(med * 2) / 2, 'rects': None})  # the lowest: the whole outline
            break
        # This step's cells and those of every taller one.
        floor_h = levels[q + 1][0]
        mask = [False] * (w * h)
        on = 0
        for (i, j), v in cells.items():
            if v > floor_h:
                mask[j * w + i] = True
                on += 1
        rects = []
        got = 0
        for _ in range(boxes):
            a, i0, j0, i1, j1 = largest_rect(mask, w, h)
            if a < 6 or (rects and a * BC * BC < small):
                break
            rects.append([round(x0 + i0 * BC, 1), round(z0 + j0 * BC, 1), round(x0 + (i1 + 1) * BC, 1), round(z0 + (j1 + 1) * BC, 1)])
            got += a
            for j in range(j0, j1 + 1):
                for i in range(i0, i1 + 1):
                    mask[j * w + i] = False
        if not rects or got < on * share:
            return out  # a curved or diagonal step: the outline's own box stays
        steps.append({'h': round(med * 2) / 2, 'rects': rects})
    if len(steps) >= 2 and steps[0]['h'] - steps[-1]['h'] >= MIN_STEP:
        out['steps'] = steps
    return out


def main():
    if len(sys.argv) < 2:
        sys.exit('usage: model3d.py BuildingModel.gdb')
    grid, cell, kept = read_model(sys.argv[1])
    data = json.load(open(MAP))
    has_parts = set(q['b'] for q in data.get('parts', []) if not (q.get('t') or {}).get('ms'))
    os.makedirs(OUT_DIR, exist_ok=True)
    stat = {'modelBuildings': kept, 'looked': 0, 'covered': 0, 'flat': 0, 'hipped': 0, 'gabled': 0, 'stepped': 0}
    with open(os.path.join(OUT_DIR, 'shapes.ndjson'), 'w') as f:
        for i, b in enumerate(data['buildings']):
            if b['p'][0] / 10 < WEST_LIMIT:
                continue
            stat['looked'] += 1
            s = shape_of(b, lambda x, z: roof_at(grid, cell, x, z))
            if not s:
                continue
            stat['covered'] += 1
            stat[('', 'flat', 'hipped', 'gabled')[s['roof']]] += 1
            if i in has_parts:
                s.pop('steps', None)  # the map's own building parts stay
            if 'steps' in s:
                stat['stepped'] += 1
            s['i'] = i
            f.write(json.dumps(s, separators=(',', ':')) + '\n')
    json.dump(stat, open(os.path.join(OUT_DIR, 'shapes-report.json'), 'w'), indent=2)
    print(json.dumps(stat))


if __name__ == '__main__':
    main()
