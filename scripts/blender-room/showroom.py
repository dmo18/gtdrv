# The Coral Motors showroom, modeled and lit in headless Blender (GitHub
# Actions only, .github/workflows/blender-room.yml). Real furniture shapes and
# real bounced light: Cycles bakes the light of the room into vertex colors,
# once by day and once by night, so the phone draws it as one plain mesh with
# no texture, no extra light and no new shader program.
#   python scripts/blender-room/showroom.py <out.json> [--samples 384] [--preview dir]
# Room coordinates are those of src/world/interiors.js: x = u (right, seen from
# the street), y = v (into the building), z = up, meters. The black glass stage,
# the turntable, the spots, the sign letters and the floor marks stay with the
# game (src/render/interiormesh.js); this file makes the rest.
import json, math, os, random, sys
import bpy, bmesh
from mathutils import Vector

out = sys.argv[1]
arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
SAMPLES = int(arg('samples', 384))
PREVIEW = arg('preview', '')
rnd = random.Random(18)

W, D, H = 12.0, 10.5, 3.6          # ROOMS.showroom
HW, V0 = W / 2, 0.3                # half width, inside of the door wall
WELL = (-4.8, 1.8, 2.4, 8.9)       # u0 u1 v0 v1 of the glass stage (layout.well)
CAR = (-1.5, 5.6)

srgb = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
def lin(h): return tuple(srgb(((h >> s) & 255) / 255) for s in (16, 8, 0))

# name: (albedo, emission by day, emission by night), emission as (hex, strength)
MATS = {
    'slab': (0xcfc4b6, None, None), 'slab2': (0xc4b8a9, None, None), 'slab3': (0xd6ccc0, None, None),
    'plaster': (0xe9dccb, None, None), 'taupe': (0xc9b3a0, None, None), 'plum': (0x4a2a6e, None, None), 'plumdk': (0x2b1550, None, None),
    'ceil': (0xe6dcd2, None, None), 'soffit': (0xf0e8de, None, None), 'bronze': (0x4d3a2e, None, None), 'brass': (0xc2a06a, None, None),
    'walnut': (0x7d5a42, None, None), 'walnut2': (0x6c4c38, None, None), 'back': (0x2a1c18, None, None), 'stone': (0xf1ebe3, None, None),
    'velvet': (0x2b8482, None, None), 'velvet2': (0x257472, None, None), 'boucle': (0xefe3d3, None, None), 'coral': (0xff6f62, None, None),
    'mustard': (0xf0b53c, None, None), 'rug': (0xe3d3bf, None, None), 'rug2': (0x2f9b95, None, None), 'rug3': (0xf08a6c, None, None),
    'pot': (0xf3ece2, None, None), 'pot2': (0x3a2b45, None, None), 'soil': (0x2d2018, None, None), 'stem': (0x6f8a4a, None, None), 'bark': (0x7c6247, None, None),
    'leaf': (0x2f7d43, None, None), 'leaf2': (0x4a9a52, None, None), 'graphite': (0x26242c, None, None), 'fin': (0xf3e6d6, None, None),
    'cove': (0xffffff, (0xffb58a, 3.0), (0xffa070, 4.2)), 'covew': (0xffffff, (0xffe2bd, 4.0), (0xffd2a0, 5.0)), 'ring': (0xffffff, (0xfff0da, 5.0), (0xffe6c4, 6.5)),
    'lamp': (0xffffff, (0xffd9a0, 4.0), (0xffcf8c, 7.0)), 'can': (0xffffff, (0xfff0d8, 4.0), (0xffe8c8, 5.0)), 'screen': (0x101418, (0x35d0c0, 1.0), (0x35d0c0, 1.3)),
    'teal': (0xffffff, (0x19c3c0, 1.6), (0x19c3c0, 2.4)),
}
# the striped sun, top to bottom, and the view behind the blinds, bottom to top
SUN = [0xffd23f, 0xffc23c, 0xffab3a, 0xff923a, 0xff7a40, 0xff6550, 0xff4f62, 0xe94178, 0xc63a8e]
for i, h in enumerate(SUN): MATS['sun%d' % i] = (0x000000, (h, 1.15), (h, 1.6))
DUSK = [(0x2aa6a6, 0x0c2a44), (0x7fd0c4, 0x14305a), (0xffe2b0, 0x3a2a6a), (0xffd0a0, 0x2a2560), (0xf7c0ae, 0x1c1c4c), (0xa9d3e8, 0x12143a)]
for i, (a, b) in enumerate(DUSK): MATS['sky%d' % i] = (0x000000, (a, 1.5), (b, 0.8))
PAINTS = [0xc21f1f, 0xe2622a, 0xe8b820, 0x7fc41f, 0x1f7a44, 0x16877f, 0x3f9be0, 0x1f3fa8, 0x6a3fc0, 0xe0408c, 0xf0f0ee, 0xa9aeb4]  # core/custom.js, first twelve
for i, h in enumerate(PAINTS): MATS['chip%d' % i] = (h, None, None)
NAMES = list(MATS)

# ---- the soup: vertices, faces, a material and a both-sides flag a face --------------
VERTS, FACES, FMAT, BOTH = [], [], [], []
REF = Vector((0.0, 5.0, 1.7))  # the middle of the room: open sheets face it (the game draws front faces only)
def add(vs, fs, mat, both=False, to=None, out=False):
    # out: a closed shape, its faces turned away from its own middle; else a sheet turned toward `to`
    vs = [Vector(v) for v in vs]
    mid = sum(vs, Vector()) / len(vs)
    side = 0.0
    for f in fs:
        c = sum((vs[i] for i in f), Vector()) / len(f)
        n = Vector()
        for k in range(len(f)): n += (vs[f[k]] - c).cross(vs[f[(k + 1) % len(f)]] - c)
        side += n.dot(c - mid if out else (Vector(to) if to else REF) - c)
    flip = side < 0
    o = len(VERTS)
    VERTS.extend([tuple(v) for v in vs])
    for f in fs:
        FACES.append([o + i for i in (reversed(f) if flip else f)])
        FMAT.append(mat)
        BOTH.append(both)

def grid(p, du, dv, nu, nv, mat, skip=None, to=None):
    """A flat sheet from corner p along du and dv, turned toward `to`. mat: a name or fn(i, j)."""
    p, du, dv = Vector(p), Vector(du), Vector(dv)
    vs = [p + du * (i / nu) + dv * (j / nv) for j in range(nv + 1) for i in range(nu + 1)]
    for j in range(nv):
        for i in range(nu):
            if skip and skip(p + du * ((i + 0.5) / nu) + dv * ((j + 0.5) / nv)): continue
            a = j * (nu + 1) + i
            add([vs[a], vs[a + 1], vs[a + nu + 2], vs[a + nu + 1]], [(0, 1, 2, 3)], mat(i, j) if callable(mat) else mat, to=to)

def surf(rows, mat, close=False, both=False, out=False, to=None):
    """Skin a list of rings (equal length); close joins each ring's ends."""
    n = len(rows[0])
    vs = [v for r in rows for v in r]
    fs = []
    for j in range(len(rows) - 1):
        for i in range(n if close else n - 1):
            k = (i + 1) % n
            fs.append((j * n + i, j * n + k, (j + 1) * n + k, (j + 1) * n + i))
    add(vs, fs, mat, both, to, out)

def lathe(u, v, prof, n, mat, a0=0.0, span=math.tau, su=1.0, sv=1.0, to=None):
    """prof: [(r, z)] from the bottom outside up to the top middle."""
    full = abs(span - math.tau) < 1e-6
    m = n if full else n + 1
    rows = [[(u + math.cos(a0 + span * i / n) * r * su, v + math.sin(a0 + span * i / n) * r * sv, z) for i in range(m)] for r, z in prof]
    surf(rows, mat, close=full, out=len(prof) > 2, to=to)

def tube(path, r, n, mat, close=False):
    P = [Vector(p) for p in path]
    rows, up = [], None
    for i, p in enumerate(P):
        t = ((P[(i + 1) % len(P)] - P[i - 1]) if close else (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)])).normalized()
        ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        if up is not None: ref = up
        s = t.cross(ref).normalized(); up = s.cross(t).normalized()
        rr = r[i] if isinstance(r, (list, tuple)) else r
        rows.append([p + (s * math.cos(math.tau * k / n) + up * math.sin(math.tau * k / n)) * rr for k in range(n)])
    if close: rows.append(rows[0])
    surf(rows, mat, close=True, out=True)

def rbox(c, s, r, mat, seg=2, rot=0.0, cuts=(1, 1, 1), nobottom=True, tilt=0.0):
    """A box with rounded edges, turned rot about z and tilted about its own x."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(s), verts=bm.verts)
    if r > 0: bmesh.ops.bevel(bm, geom=list(bm.edges), offset=r, segments=seg, profile=0.5, affect='EDGES', clamp_overlap=True)
    for ax in range(3):
        for k in range(1, cuts[ax]):
            co = Vector((0, 0, 0)); co[ax] = s[ax] * (k / cuts[ax] - 0.5)
            no = Vector((0, 0, 0)); no[ax] = 1
            bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces), plane_co=co, plane_no=no)
    bm.normal_update(); bm.verts.index_update()
    cs, sn, ct, st = math.cos(rot), math.sin(rot), math.cos(tilt), math.sin(tilt)
    vs = []
    for q in bm.verts:
        x, y, z = q.co
        y, z = y * ct - z * st, y * st + z * ct
        vs.append((c[0] + x * cs - y * sn, c[1] + x * sn + y * cs, c[2] + z))
    fs = [tuple(q.index for q in f.verts) for f in bm.faces if not (nobottom and f.normal.z < -0.9)]
    bm.free()
    add(vs, fs, mat, out=True)

def section(w, h, r, n=2):
    """A rounded rectangle, counter clockwise, centered on 0."""
    pts = []
    for cx, cy, a in ((w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180), (w / 2 - r, -h / 2 + r, 270)):
        for k in range(n + 1):
            t = math.radians(a + 90 * k / n)
            pts.append((cx + math.cos(t) * r, cy + math.sin(t) * r))
    return pts

def cushion(cu, cv, R, a0, a1, z, w, h, r, mat, n=6):
    """An upholstered bar bent round (cu, cv) at radius R, its ends rounded like the edges."""
    sec, rows = section(w, h, r), []
    e = r / R
    stops = [(a0, 0.0), (a0 + e * 0.3, 0.72), (a0 + e, 1.0)]
    stops += [(a0 + e + (a1 - a0 - 2 * e) * k / n, 1.0) for k in range(1, n)]
    stops += [(a1 - e, 1.0), (a1 - e * 0.3, 0.72), (a1, 0.0)]
    for a, k in stops:
        # the ends shrink by the corner radius, not to a point: a flat, soft end
        fx, fy = (w - 2 * r * (1 - k)) / w, (h - 2 * r * (1 - k)) / h
        rows.append([(cu + math.cos(a) * (R + x * fx), cv + math.sin(a) * (R + x * fx), z + y * fy) for x, y in sec])
    surf(rows, mat, close=True, out=True)
    m, inner = len(sec), (cu + math.cos((a0 + a1) / 2) * R, cv + math.sin((a0 + a1) / 2) * R, z)
    for r0 in (rows[0], rows[-1]):
        c = sum((Vector(p) for p in r0), Vector()) / m
        add(r0, [tuple(range(m))], mat, to=c + (c - Vector(inner)))

def pillow(c, s, mat, yaw=0.0, lean=0.0, nu=8, nv=5):
    rows = []
    sp = lambda x, p: math.copysign(abs(x) ** p, x)
    for j in range(nv + 1):
        b = 0.86 * (-math.pi / 2 + math.pi * j / nv)  # a small flat face at each end, not a point (a point bakes black)
        row = []
        for i in range(nu):
            a = math.tau * i / nu
            x, z = sp(math.cos(a), 0.55) * sp(math.cos(b), 0.55) * s[0] / 2, sp(math.sin(a), 0.55) * sp(math.cos(b), 0.55) * s[1] / 2
            y = math.sin(b) * s[2] / 2
            y, z = y * math.cos(lean) - z * math.sin(lean), y * math.sin(lean) + z * math.cos(lean)
            row.append((c[0] + x * math.cos(yaw) - y * math.sin(yaw), c[1] + x * math.sin(yaw) + y * math.cos(yaw), c[2] + z))
        rows.append(row)
    surf(rows, mat, close=True, out=True)
    for r0, r1 in ((rows[0], rows[1]), (rows[-1], rows[-2])):
        a, b = sum((Vector(q) for q in r0), Vector()) / nu, sum((Vector(q) for q in r1), Vector()) / nu
        add(r0, [tuple(range(nu))], mat, to=a + (a - b))

# ---- the shell -----------------------------------------------------------------------------
def floor():
    cell = 0.45
    nu, nv = round(W / cell), round((D - V0) / cell)
    def mat(i, j):
        k = (i // 4) * 7 + (j // 4) * 3
        return ('slab', 'slab2', 'slab3')[k % 3]
    # the well is cut on its own lines, so the stage's brass edge meets the slabs exactly
    u0, u1, v0, v1 = WELL
    for a0, a1, b0, b1 in ((-HW, HW, V0, v0), (-HW, HW, v1, D), (-HW, u0, v0, v1), (u1, HW, v0, v1)):
        n, m = max(1, round((a1 - a0) / cell)), max(1, round((b1 - b0) / cell))
        oi, oj = round((a0 + HW) / cell), round((b0 - V0) / cell)
        grid((a0, b0, 0.002), (a1 - a0, 0, 0), (0, b1 - b0, 0), n, m, lambda i, j, oi=oi, oj=oj: mat(i + oi, j + oj))

WINS = ((1.3, 3.5), (4.1, 6.3))
WY = (0.85, 3.0)
def shell():
    # left wall: warm plaster; right wall: taupe with two deep windows; ceiling and a lowered soffit with a light cove
    grid((-HW, D, 0), (0, V0 - D, 0), (0, 0, H - 0.2), 17, 6, 'plaster')
    stops = [V0, WINS[0][0], WINS[0][1], WINS[1][0], WINS[1][1], D]
    for k in range(5):
        a, b = stops[k], stops[k + 1]
        n = max(1, round((b - a) / 0.44))
        for z0, z1, m in (((0, WY[0], 3), (WY[1], H - 0.2, 1)) if k in (1, 3) else ((0, H - 0.2, 5),)):
            grid((HW, a, z0), (0, b - a, 0), (0, 0, z1 - z0), n, m, 'taupe')
    grid((-HW, V0 + 0.02, H), (0, D - V0 - 0.02, 0), (W, 0, 0), 8, 9, 'ceil')
    s, z = 0.62, H - 0.24
    for a0, a1, b0, b1 in ((-HW, HW, D - s, D), (-HW, HW, V0, V0 + s), (-HW, -HW + s, V0 + s, D - s), (HW - s, HW, V0 + s, D - s)):
        grid((a0, b0, z), (0, b1 - b0, 0), (a1 - a0, 0, 0), max(1, round((b1 - b0) / 0.75)), 1 if a1 - a0 < 1 else 14, 'soffit')
    # the lip of the soffit and the strip hidden behind it
    i0, i1, j0, j1 = -HW + s, HW - s, V0 + s, D - s
    for p, d in (((i0, j1), (i1 - i0, 0)), ((i1, j0), (i0 - i1, 0)), ((i0, j0), (0, j1 - j0)), ((i1, j1), (0, j0 - j1))):
        L = math.hypot(*d); n = round(L / 0.9)
        q = (d[1] / L, -d[0] / L)
        # facing into the room
        grid((p[0], p[1], z), (d[0], d[1], 0), (0, 0, 0.1), n, 1, 'soffit')
        grid((p[0] - q[0] * 0.03, p[1] - q[1] * 0.03, z + 0.115), (d[0], d[1], 0), (0, 0, 0.05), n, 1, 'cove')
    # a bronze foot along the three walls
    for p, d, n in (((-HW + 0.015, D), (0, V0 - D), 12), ((HW - 0.015, V0), (0, D - V0), 12)):
        grid((p[0], p[1], 0), (d[0], d[1], 0), (0, 0, 0.1), n, 1, 'bronze')

def windows():
    for a, b in WINS:
        z0, z1, o = WY[0], WY[1], HW + 0.2
        mid = (HW, (a + b) / 2, (z0 + z1) / 2)
        # the reveal: sill, head and two jambs
        grid((HW, a, z0), (0.2, 0, 0), (0, b - a, 0), 1, 4, 'stone', to=mid)
        grid((HW, a, z1), (0, b - a, 0), (0.2, 0, 0), 4, 1, 'soffit', to=mid)
        grid((HW, a, z0), (0, 0, z1 - z0), (0.2, 0, 0), 4, 1, 'soffit', to=mid)
        grid((HW, b, z0), (0.2, 0, 0), (0, 0, z1 - z0), 1, 4, 'soffit', to=mid)
        # the light outside: sea, haze, sky
        n = len(DUSK)
        for k in range(n):
            grid((o, a, z0 + (z1 - z0) * k / n), (0, b - a, 0), (0, 0, (z1 - z0) / n), 2, 1, 'sky%d' % k)
        # slatted blinds, tilted, and a brass frame
        m = 13
        for k in range(m):
            z = z0 + 0.08 + (z1 - z0 - 0.14) * k / (m - 1)
            add([(HW + 0.05, a + 0.04, z), (HW + 0.05, b - 0.04, z), (HW + 0.13, b - 0.04, z + 0.045), (HW + 0.13, a + 0.04, z + 0.045)], [(0, 1, 2, 3)], 'fin', both=True)
        for y in (a, (a + b) / 2, b):
            rbox((HW + 0.02, y, (z0 + z1) / 2), (0.05, 0.05, z1 - z0), 0, 'brass')
        rbox((HW - 0.05, (a + b) / 2, z0 - 0.02), (0.2, b - a + 0.16, 0.05), 0.015, 'stone', seg=1, cuts=(1, 4, 1), nobottom=False)

def backwall():
    z1, split = H - 0.24, 2.05
    # the plum side: fluted plaster, floor to soffit
    n = 34
    p = (split + HW) / n
    pts = []
    for i in range(n):
        for k in range(3):
            t = math.pi * k / 3
            pts.append((-HW + p * (i + 0.5 - 0.5 * math.cos(t)), D - 0.085 * math.sin(t)))
    pts.append((split, D))
    surf([[(x, y, z1 * k / 3) for x, y in pts] for k in range(4)], 'plum')
    # the striped sun behind the car
    cu, cz, r, m = CAR[0], 1.78, 1.42, len(SUN)
    top, h = cz + r, 2 * r / m
    for k in range(m):
        gap = 0.012 + 0.011 * k
        a, b = top - h * (k + 1) + gap, top - h * k
        x = lambda z: math.sqrt(max(0, r * r - (z - cz) ** 2))
        zs = [a + (b - a) * j / 2 for j in range(3)]
        surf([[(cu - x(z) + 2 * x(z) * i / 8, D - 0.17, z) for i in range(9)] for z in zs], 'sun%d' % k)
    ring = [(cu + math.cos(math.tau * i / 40) * (r + 0.09), D - 0.15, cz + math.sin(math.tau * i / 40) * (r + 0.09)) for i in range(40)]
    tube(ring, 0.024, 3, 'brass', close=True)
    # the counter side: walnut slats on a dark board, a brass post between the two
    grid((split, D - 0.01, 0), (HW - split, 0, 0), (0, 0, z1), 10, 6, 'back')
    k, step = 0, 0.15
    x = split + 0.12
    while x < HW - 0.03:
        w, d = 0.088, 0.07
        mat = 'walnut' if k % 3 else 'walnut2'
        for q in range(2):
            a, b = z1 * q / 2, z1 * (q + 1) / 2
            add([(x - w / 2, D - 0.01, a), (x - w / 2, D - d, a), (x + w / 2, D - d, a), (x + w / 2, D - 0.01, a),
                 (x - w / 2, D - 0.01, b), (x - w / 2, D - d, b), (x + w / 2, D - d, b), (x + w / 2, D - 0.01, b)],
                [(0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6)], mat)
        x += step; k += 1
    rbox((split + 0.02, D - 0.06, z1 / 2), (0.05, 0.12, z1), 0.008, 'brass', seg=1, cuts=(1, 1, 5))
    # a lit rail under the soffit washes both sides
    grid((-HW + 0.1, D - 0.3, z1 - 0.004), (0, 0.06, 0), (W - 0.2, 0, 0), 1, 16, 'covew')

def paintwall():
    # twelve domed paint samples in the layout's own places (props 'chips'), a floating shelf, a strip above
    a0, step, size = 2.1, 0.98, 0.62
    for i in range(12):
        c, r = i % 6, i // 6
        y, z = a0 + c * step, 1.05 + 0.33 + (1 - r) * 0.86
        n, rows = 16, []
        for f, o in ((1.0, 0.045), (0.95, 0.075), (0.62, 0.1)):
            row = []
            for k in range(n):
                t = math.tau * k / n
                sq = lambda q: math.copysign(abs(q) ** 0.5, q)
                row.append((-HW + o, y + sq(math.cos(t)) * size / 2 * f, z + sq(math.sin(t)) * size / 2 * f))
            rows.append(row)
        surf(rows, 'chip%d' % i, close=True, to=(0, y, z))
        o = len(rows[-1])
        add(rows[-1], [tuple(range(o))], 'chip%d' % i)
    mid, ln = a0 + 2.5 * step, 6 * step + 0.1
    rbox((-HW + 0.13, mid, 0.86), (0.26, ln, 0.06), 0.015, 'walnut', seg=1, cuts=(1, 10, 1), nobottom=False)
    rbox((-HW + 0.08, mid, 2.78), (0.16, ln, 0.05), 0.01, 'walnut', seg=1, cuts=(1, 10, 1), nobottom=False)
    grid((-HW + 0.05, mid - ln / 2 + 0.05, 2.75), (0, ln - 0.1, 0), (0.05, 0, 0), 12, 1, 'covew')
    grid((-HW + 0.05, mid - ln / 2 + 0.05, 0.826), (0, ln - 0.1, 0), (0.05, 0, 0), 12, 1, 'teal', to=(-HW, mid, 0))

def ceilinglights():
    ring = [(CAR[0] + math.cos(math.tau * i / 40) * 2.05, CAR[1] + math.sin(math.tau * i / 40) * 2.05, 3.22) for i in range(40)]
    tube(ring, 0.05, 3, 'ring', close=True)
    for k in range(4):
        t = math.tau * (k + 0.5) / 4
        x, y = CAR[0] + math.cos(t) * 2.05, CAR[1] + math.sin(t) * 2.05
        tube([(x, y, 3.25), (x, y, H)], 0.006, 3, 'graphite')
    for x, y in ((2.7, 1.6), (4.4, 1.6), (3.2, 4.6), (4.9, 5.2), (3.1, 6.6), (4.7, 6.6), (-3.6, 1.5), (-1.5, 1.5), (0.6, 1.5)):
        lathe(x, y, [(0.0, H - 0.012), (0.085, H - 0.012)], 12, 'can')

# ---- the counter -----------------------------------------------------------------------------
def counter():
    u0, u1, v, dep = 2.6, 5.2, 7.6, 0.7
    r = dep / 2
    def stadium(off, n=10, straight=1):
        pts, a, b = [], u0 + r, u1 - r
        for k in range(straight): pts.append((a + (b - a) * k / straight, v - r - off))
        for k in range(n): t = -math.pi / 2 + math.pi * k / n; pts.append((b + math.cos(t) * (r + off), v + math.sin(t) * (r + off)))
        for k in range(straight): pts.append((b - (b - a) * k / straight, v + r + off))
        for k in range(n): t = math.pi / 2 + math.pi * k / n; pts.append((a + math.cos(t) * (r + off), v + math.sin(t) * (r + off)))
        return pts
    # the fluted body: points every 25 mm of the outline, pressed in between the flutes
    base = stadium(0, 24, 40)
    P, S = [Vector(p) for p in base], [0.0]
    for i in range(len(P)): S.append(S[-1] + (P[(i + 1) % len(P)] - P[i]).length)
    flutes = round(S[-1] / 0.13)
    m, line = flutes * 3, []
    j = 0
    for i in range(m):
        s = S[-1] * i / m
        while S[j + 1] < s: j += 1
        a, b = P[j], P[(j + 1) % len(P)]
        q = a.lerp(b, (s - S[j]) / max(1e-9, S[j + 1] - S[j]))
        t = (b - a).normalized(); nrm = Vector((t.y, -t.x))
        q = q - nrm * (0.03 * (1 - (0.0 if i % 3 == 0 else 1.0)) + 0.02)
        line.append(q)
    front = [q for q in line]
    surf([[(q.x, q.y, z) for q in front] for z in (0.09, 0.5, 0.92)], 'walnut', close=True, out=True)
    foot = stadium(-0.06, 6, 3)
    surf([[(x, y, z) for x, y in foot] for z in (0.0, 0.09)], 'brass', close=True, out=True)
    # a light line under the top, then a thick stone top with a soft edge
    st = [stadium(o, 8, 5) for o in (-0.05, 0.05, 0.065, 0.05, -0.12)]
    z = (0.95, 0.95, 0.985, 1.02, 1.025)
    surf([[(x, y, 0.92) for x, y in st[0]], [(x, y, 0.95) for x, y in st[0]]], 'covew', close=True, out=True)
    surf([[(x, y, z[k]) for x, y in st[k]] for k in range(5)], 'stone', close=True, out=True)
    n = len(st[4]); add([(x, y, 1.025) for x, y in st[4]], [tuple(range(n))], 'stone')
    # a slim screen facing the clerk's side a little, a card tray, a brochure stack
    rbox((4.72, 7.66, 1.035), (0.2, 0.16, 0.016), 0.006, 'brass', seg=1)
    tube([(4.72, 7.68, 1.04), (4.72, 7.68, 1.2)], 0.014, 6, 'brass')
    rbox((4.72, 7.66, 1.27), (0.36, 0.022, 0.24), 0.008, 'graphite', seg=1, nobottom=False, tilt=-0.2)
    rbox((3.42, 7.5, 1.045), (0.24, 0.32, 0.04), 0.004, 'coral', seg=1, rot=0.15)
    rbox((3.43, 7.5, 1.075), (0.24, 0.32, 0.02), 0.004, 'stone', seg=1, rot=0.32)

# ---- the lounge -------------------------------------------------------------------------------
def lounge():
    # a curved velvet sofa round the coffee table: a plinth, two seat cushions, a back in three soft channels
    cu, cv, R = 3.05, 2.4, 2.32
    a = 0.41
    cushion(cu, cv, R, -a + 0.02, a - 0.02, 0.09, 0.62, 0.1, 0.02, 'bronze', n=3)
    cushion(cu, cv, R - 0.03, -a, -0.004, 0.31, 0.78, 0.3, 0.09, 'velvet', n=4)
    cushion(cu, cv, R - 0.03, 0.004, a, 0.31, 0.78, 0.3, 0.09, 'velvet', n=4)
    for k in range(3):
        b0, b1 = -a - 0.02 + (2 * a + 0.04) * k / 3, -a - 0.02 + (2 * a + 0.04) * (k + 1) / 3
        cushion(cu, cv, R + 0.36, b0 + 0.002, b1 - 0.002, 0.52, 0.24, 0.68, 0.1, 'velvet2' if k == 1 else 'velvet', n=3)
    pillow((cu + (R + 0.12) * math.cos(-0.29), cv + (R + 0.12) * math.sin(-0.29), 0.64), (0.46, 0.4, 0.18), 'coral', yaw=math.pi / 2 - 0.29, lean=-0.3)
    pillow((cu + (R + 0.12) * math.cos(0.3), cv + (R + 0.12) * math.sin(0.3), 0.62), (0.42, 0.36, 0.17), 'mustard', yaw=math.pi / 2 + 0.3, lean=-0.3)
    # a round rug: sand with a turquoise and a coral ring
    for mat, r0, r1, n in (('rug', 0.0, 0.95, 3), ('rug2', 0.95, 1.08, 1), ('rug', 1.08, 1.3, 1), ('rug3', 1.3, 1.36, 1), ('rug', 1.36, 1.5, 1)):
        for k in range(n):
            q0, q1 = r0 + (r1 - r0) * k / n, r0 + (r1 - r0) * (k + 1) / n
            lathe(4.2, 2.85, [(q1, 0.014), (q0, 0.014)], 30, mat)
    lathe(4.2, 2.85, [(1.515, 0.002), (1.5, 0.014)], 30, 'rug')
    # the coffee table: a fluted drum, a thick round top, two books and a bowl
    n, rows = 36, []
    for z in (0.02, 0.32):
        rows.append([(4.4 + math.cos(math.tau * i / n) * (0.2 + 0.014 * (i % 2)), 2.4 + math.sin(math.tau * i / n) * (0.2 + 0.014 * (i % 2)), z) for i in range(n)])
    surf(rows, 'walnut', close=True, out=True)
    lathe(4.4, 2.4, [(0.33, 0.32), (0.365, 0.33), (0.375, 0.35), (0.365, 0.372), (0.33, 0.38), (0.0, 0.381)], 28, 'stone')
    rbox((4.33, 2.31, 0.4), (0.24, 0.17, 0.035), 0.004, 'rug2', seg=1, rot=0.5)
    rbox((4.33, 2.31, 0.432), (0.21, 0.15, 0.028), 0.004, 'coral', seg=1, rot=0.7)
    lathe(4.5, 2.54, [(0.04, 0.382), (0.075, 0.41), (0.1, 0.45), (0.09, 0.45), (0.06, 0.41), (0.0, 0.4)], 14, 'brass')
    # a barrel chair turned to the table
    c = (4.4, 4.05)
    a0 = math.radians(270)
    cushion(c[0], c[1], 0.3, a0 + 0.98, a0 + math.tau - 0.98, 0.42, 0.13, 0.58, 0.055, 'boucle', n=9)
    lathe(c[0], c[1] - 0.02, [(0.25, 0.14), (0.285, 0.18), (0.3, 0.27), (0.295, 0.38), (0.24, 0.43), (0.0, 0.443)], 16, 'boucle')
    lathe(c[0], c[1], [(0.24, 0.0), (0.24, 0.05), (0.2, 0.14)], 20, 'brass')
    pillow((c[0], c[1] + 0.13, 0.6), (0.36, 0.3, 0.13), 'coral', yaw=0, lean=-0.25)
    # an arc lamp: a stone foot behind the sofa's end, a brass arc, a dome over the table
    base = (5.68, 3.72)
    lathe(base[0], base[1], [(0.17, 0.0), (0.17, 0.06), (0.15, 0.075), (0.0, 0.076)], 20, 'stone')
    path = [(base[0], base[1], 0.07), (base[0], base[1], 0.9), (base[0], base[1], 1.5)]
    tip = (4.45, 2.5)
    for k in range(1, 10):
        t = math.pi * 0.96 * k / 10
        f = (1 - math.cos(t)) / 2
        path.append((base[0] + (tip[0] - base[0]) * f, base[1] + (tip[1] - base[1]) * f, 1.5 + math.sin(t) * 0.62 + 0.18 * f))
    tube(path, 0.016, 4, 'brass')
    q = path[-1]
    lathe(q[0], q[1], [(0.2, q[2] - 0.17), (0.19, q[2] - 0.1), (0.14, q[2] - 0.03), (0.05, q[2] + 0.01), (0.0, q[2] + 0.012)], 20, 'brass')
    lathe(q[0], q[1], [(0.0, q[2] - 0.15), (0.19, q[2] - 0.165)], 16, 'lamp', to=(q[0], q[1], 0))

def art():
    # one framed picture on the right wall past the windows: a sun over two waves in the brand's colors
    v, z, w, h, x = 8.35, 1.85, 1.7, 1.25, HW - 0.05
    rbox((HW - 0.03, v, z), (0.06, w + 0.1, h + 0.1), 0.01, 'brass', seg=1, nobottom=False)
    grid((x - 0.015, v - w / 2, z - h / 2), (0, w, 0), (0, 0, h), 4, 3, 'stone')
    def flat(pts, o, mat): add([(x - 0.015 - o, v + a, z + b) for a, b in pts], [tuple(range(len(pts)))], mat)
    flat([(0.3 + math.cos(math.tau * k / 28) * 0.33, 0.16 + math.sin(math.tau * k / 28) * 0.33) for k in range(28)], 0.002, 'coral')
    for y, amp, ph, o, mat in ((-0.1, 0.1, 0.4, 0.004, 'mustard'), (-0.27, 0.09, 2.2, 0.006, 'velvet'), (-0.44, 0.06, 4.0, 0.008, 'plum')):
        n = 18
        top = [(-w / 2 + w * k / n, y + math.sin(ph + 5.2 * k / n) * amp) for k in range(n + 1)]
        for k in range(n):
            p, q = top[k], top[k + 1]
            flat([(p[0], -h / 2), (q[0], -h / 2), q, p], o, mat)

def palm(u, v, s, pot, seed, trunks=3):
    r = random.Random(seed)
    lathe(u, v, [(0.2 * s, 0.0), (0.24 * s, 0.03 * s), (0.31 * s, 0.5 * s), (0.315 * s, 0.56 * s), (0.275 * s, 0.56 * s)], 18, pot)
    lathe(u, v, [(0.275 * s, 0.55 * s), (0.0, 0.56 * s)], 12, 'soil', to=(u, v, 9))
    lim = lambda p: (min(HW - 0.05, max(-HW + 0.06, p[0])), min(D - 0.22, max(V0 + 0.06, p[1])), min(H - 0.32, p[2]))
    for t in range(trunks):
        a = math.tau * t / trunks + r.uniform(-0.4, 0.4)
        bx, by = u + math.cos(a) * 0.07 * s, v + math.sin(a) * 0.07 * s
        hgt = r.uniform(0.35, 0.75) * s
        tube([(bx, by, 0.5 * s), (bx + math.cos(a) * 0.03, by + math.sin(a) * 0.03, 0.5 * s + hgt)], [0.028 * s, 0.018 * s], 6, 'bark')
        for f in range(4):
            az = a + math.tau * f / 4 + r.uniform(-0.35, 0.35)
            ln, rise = r.uniform(0.95, 1.25) * s, r.uniform(0.75, 1.15)
            ca, sa = math.cos(az), math.sin(az)
            P = []
            for k in range(9):
                q = k / 8
                P.append(Vector((bx + ca * (0.03 + ln * 0.78 * q ** 1.25), by + sa * (0.03 + ln * 0.78 * q ** 1.25), 0.5 * s + hgt + ln * rise * (q - 0.62 * q * q * q))))
            tube([lim(p) for p in P[::4]], [0.009 * s, 0.006 * s, 0.002 * s], 3, 'stem')
            for k in range(3, 9):
                p, t2 = P[k], (P[k] - P[k - 1]).normalized()
                q = k / 8
                L = ln * 0.44 * (math.sin(math.pi * (0.18 + 0.78 * q)) * 0.85 + 0.15)
                for e in (-1, 1):
                    side = Vector((-sa * e, ca * e, 0))
                    d = (side * 0.8 + t2 * 0.62 + Vector((0, 0, -0.12))).normalized()
                    w = t2 * (0.032 * s)
                    m1 = p + d * L * 0.45 + Vector((0, 0, 0.02 * s))
                    tip = p + d * L + Vector((0, 0, -0.17 * L))
                    add([lim(p), lim(m1 - w), lim(tip), lim(m1 + w)], [(0, 1, 2, 3)], 'leaf2' if (k + f) % 3 == 0 else 'leaf', both=True)

floor(); shell(); windows(); backwall(); paintwall(); ceilinglights(); counter(); lounge(); art()
palm(-5.35, 1.15, 1.1, 'pot', 3); palm(-5.35, 9.75, 1.12, 'pot2', 7); palm(5.4, 9.8, 1.0, 'pot', 11, trunks=2)
print('faces', len(FACES), 'verts', len(VERTS))

# ---- Blender ---------------------------------------------------------------------------------------
bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = SAMPLES
sc.cycles.use_denoising = False
sc.cycles.diffuse_bounces = 6
sc.cycles.max_bounces = 6
sc.cycles.sample_clamp_indirect = 6
sc.world = bpy.data.worlds.new('w')
sc.world.use_nodes = True
sc.world.node_tree.nodes['Background'].inputs[1].default_value = 0.0
mats = {}
for name in NAMES:
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial')
    d = nt.nodes.new('ShaderNodeBsdfDiffuse')
    d.inputs['Color'].default_value = (*lin(MATS[name][0]), 1)
    if MATS[name][1]:
        e = nt.nodes.new('ShaderNodeEmission'); e.name = 'em'
        s = nt.nodes.new('ShaderNodeAddShader')
        nt.links.new(d.outputs[0], s.inputs[0]); nt.links.new(e.outputs[0], s.inputs[1]); nt.links.new(s.outputs[0], o.inputs[0])
    else: nt.links.new(d.outputs[0], o.inputs[0])
    mats[name] = m

def mesh(name, vs, fs, ms):
    me = bpy.data.meshes.new(name)
    me.from_pydata(vs, [], fs)
    for n in NAMES: me.materials.append(mats[n])
    for p, k in zip(me.polygons, ms): p.material_index = NAMES.index(k)
    ob = bpy.data.objects.new(name, me)
    sc.collection.objects.link(ob)
    return ob

room = mesh('room', VERTS, FACES, FMAT)
# What the game draws itself, as plain stand-ins so its shade and its bounce are in the bake.
blk = [(WELL[0], WELL[2], 0.0), (WELL[1], WELL[2], 0.0), (WELL[1], WELL[3], 0.0), (WELL[0], WELL[3], 0.0)]
mesh('stage', blk, [(0, 1, 2, 3)], ['plumdk'])
cx, cy = CAR
b = [(cx + a * math.cos(0.35) * 2.2 - c * math.sin(0.35) * 0.9, cy + a * math.sin(0.35) * 2.2 + c * math.cos(0.35) * 0.9, z) for z in (0.3, 1.2) for a, c in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
mesh('car', b, [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)], ['graphite'] * 6)

def area(name, loc, look, size, hexc, day, night):
    l = bpy.data.lights.new(name, 'AREA')
    l.shape = 'RECTANGLE'; l.size, l.size_y = size
    l.color = lin(hexc)
    ob = bpy.data.objects.new(name, l)
    ob.location = loc
    ob.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(ob)
    return l, day, night
LIGHTS = [
    area('front', (0, V0 + 0.05, 1.7), (0, 9, 1.0), (11, 2.8), 0xfff7ee, 150, 12),
    area('win1', (HW - 0.02, 2.4, 1.95), (0, 2.6, 0.2), (2.1, 2.0), 0xffecd2, 85, 5),
    area('win2', (HW - 0.02, 5.2, 1.95), (0, 5.2, 0.2), (2.1, 2.0), 0xffecd2, 85, 5),
    area('ringdown', (CAR[0], CAR[1], 3.15), (CAR[0], CAR[1], 0), (3.4, 3.4), 0xfff8f0, 60, 95),
    area('desk', (3.9, 7.1, 3.5), (3.9, 7.6, 0), (2.4, 0.6), 0xfff0dc, 26, 44),
    area('loungelt', (4.45, 2.6, 3.5), (4.45, 2.6, 0), (1.8, 1.8), 0xfff0dc, 20, 40),
    area('walllt', (4.9, 5.0, 3.45), (6, 5.0, 1.3), (0.5, 7.5), 0xfff7ee, 22, 34),
    area('paintlt', (-4.9, 4.55, 3.45), (-6, 4.55, 1.5), (0.5, 5.5), 0xfff7ee, 30, 46),
]
def light(k):
    for l, day, night in LIGHTS: l.energy = (day, night)[k]
    for n in NAMES:
        em = MATS[n][1 + k]
        if em:
            e = mats[n].node_tree.nodes['em']
            e.inputs['Color'].default_value = (*lin(em[0]), 1); e.inputs['Strength'].default_value = em[1]

# The bake reads the light at points pulled a little inside each face and a hair above it, so a corner on
# a wall line or under a cushion never samples the inside of its neighbor.
room.data.update()
pv, pf, pm, nrm = [], [], [], []
for poly in room.data.polygons:
    n = poly.normal.copy(); c = poly.center.copy(); nrm.append(tuple(n))
    base = len(pv)
    for i in poly.vertices:
        q = room.data.vertices[i].co
        pv.append(tuple(q.lerp(c, 0.12) + n * 0.004))
    pf.append(tuple(range(base, len(pv)))); pm.append(NAMES[poly.material_index])
probe = mesh('probe', pv, pf, pm)
for a in ('visible_camera', 'visible_diffuse', 'visible_glossy', 'visible_transmission', 'visible_volume_scatter', 'visible_shadow'): setattr(probe, a, False)
probe.data.color_attributes.new('bake', 'FLOAT_COLOR', 'CORNER')
probe.data.color_attributes.active_color_index = 0
sc.render.bake.use_pass_direct = sc.render.bake.use_pass_indirect = True
sc.render.bake.use_pass_diffuse = sc.render.bake.use_pass_emit = True
sc.render.bake.use_pass_glossy = sc.render.bake.use_pass_transmission = False
sc.render.bake.target = 'VERTEX_COLORS'
baked = []
for k in range(2):
    light(k)
    for o in sc.objects: o.select_set(o == probe)
    bpy.context.view_layer.objects.active = probe
    bpy.ops.object.bake(type='COMBINED', target='VERTEX_COLORS')
    cd = probe.data.color_attributes['bake'].data
    baked.append([tuple(cd[i].color[:3]) for i in range(len(cd))])
    print('baked', ('day', 'night')[k], flush=True)

# ---- weld: one vertex where the corners share a place, a material and a soft edge ------------------------
key = lambda p: tuple(round(c * 2000) for c in p)
groups = {}
corners = []
for f, poly in enumerate(room.data.polygons):
    for j, li in enumerate(poly.loop_indices):
        p = tuple(room.data.vertices[poly.vertices[j]].co)
        k = (key(p), FMAT[f])
        n = Vector(nrm[f])
        for g in groups.setdefault(k, []):
            if g['n'].dot(n) > 0.55: break
        else:
            g = {'n': n, 'p': p, 'c': [[0, 0, 0], [0, 0, 0]], 'w': 0, 'id': -1}
            groups[k].append(g)
        for t in range(2):
            for q in range(3): g['c'][t][q] += baked[t][li][q]
        g['w'] += 1
        corners.append(g)
pos, day, night, idx = [], [], [], []
def vid(g):
    if g['id'] < 0:
        g['id'] = len(pos) // 3
        x, y, z = g['p']
        pos.extend((x, z, -y))  # the game's axes: x right, y up, z out of the building
        for t, arr in ((0, day), (1, night)): arr.extend(c / g['w'] for c in g['c'][t])
    return g['id']
room.data.calc_loop_triangles()
for t in room.data.loop_triangles:
    q = room.data.polygons[t.polygon_index]
    ids = [vid(corners[l]) for l in t.loops]
    if len(set(ids)) < 3: continue
    idx.extend(ids)
    if BOTH[t.polygon_index]: idx.extend(reversed(ids))
os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
json.dump({'position': [round(c, 5) for c in pos], 'day': [round(c, 4) for c in day], 'night': [round(c, 4) for c in night], 'index': idx}, open(out, 'w'))
use = {}
for t in room.data.loop_triangles: use[FMAT[t.polygon_index]] = use.get(FMAT[t.polygon_index], 0) + 1
print('triangles', len(idx) // 3, 'vertices', len(pos) // 3, sorted(use.items(), key=lambda e: -e[1])[:14])
s = sorted(day); print('day median', s[len(s) // 2], 'p95', s[int(len(s) * 0.95)]); s = sorted(night); print('night median', s[len(s) // 2], 'p95', s[int(len(s) * 0.95)])

if PREVIEW:
    os.makedirs(PREVIEW, exist_ok=True)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
    cam.data.angle = math.radians(80); cam.data.clip_start = 0.05
    sc.render.resolution_x, sc.render.resolution_y = 960, 444
    sc.cycles.samples = 48; sc.cycles.use_denoising = True
    sc.view_settings.view_transform = 'AgX'
    for name, k, loc, look in (('day-door', 0, (0, 0.7, 2.4), (0.3, 6, 1.0)), ('day-lounge', 0, (1.6, 5.2, 1.7), (5.2, 2.4, 0.6)), ('night-door', 1, (0, 0.7, 2.4), (0.3, 6, 1.0))):
        light(k); cam.location = loc
        cam.rotation_euler = (Vector(look) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(PREVIEW, name + '.png')
        bpy.ops.render.render(write_still=True)
