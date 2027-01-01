# Trimmed-surface car bodies (Kestrel, Redtail, Marlow; D 2026-12-22).
# The cage cars of 2026-12-21 were rejected because one SUV section template,
# scaled to each car's box, lost every category. This builder has no shared
# body shape at all. Each car is drawn in coupe_designs.py as its own set of
# design curves, and four smooth surfaces follow them:
#   W  the body wrap: a plan outline from the nose centre round the corner,
#      along the side and round to the tail centre, with its own side sections
#   H  the top skin (hood, shoulders, deck): a height field up to the wrap
#   G  the greenhouse: a base outline lofted to a roof outline
#   R  the roof
# Lamps, grilles, windows, wheel openings and shut lines are trim curves ON
# those surfaces (constrained Delaunay in surface coordinates), so there are
# no booleans, no slivers, and every opening edge is exact. Normals come from
# the surfaces themselves, not from the triangles.
#   CAR=kestrel python scripts/blender-kit/coupe.py --out build/blender-kit/kestrel.json [--studio /tmp/k.png]
# Blender frame: X forward, Y left, Z up. Only the left half is built, then mirrored.
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.interpolate import PchipInterpolator, CubicSpline
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from mathutils.geometry import delaunay_2d_cdt
import kit
from kit import block, cylinder, tube
from coupe_designs import DESIGNS

CAR = os.environ.get('CAR', 'kestrel')
D = DESIGNS[CAR]
kit.MATS['rim'] = D['wheel'].get('mat', ('TRIM', (0.36, 0.37, 0.39)))
kit.MATS['disc'] = ('RUBBER', (0.09, 0.092, 0.1))
kit.MATS['stripe'] = ('LIVERY', (0.03, 0.03, 0.034))
# openings and lower trim are matte: the game's TRIM class mirrors the sky, so
# black grilles and wheel wells read light grey in the street
kit.MATS['void'] = ('RUBBER', (0.008, 0.008, 0.009))
kit.MATS['satin'] = ('RUBBER', (0.018, 0.018, 0.02))
kit.MATS['arch'] = ('RUBBER', (0.008, 0.008, 0.009))
kit.MATS['seat'] = ('CABIN', D.get('seat', (0.09, 0.05, 0.035)))
kit.MATS.update(D.get('mats', {}))                       # a car's own materials: name -> (class, color)
R_W, AX = D['wheelRadius'], D['wheelbase'] / 2
# open car (convertible): 'open': {'pillar': greenhouse outline index where the A pillar ends,
# 'frame': windshield frame thickness, 'inner'/'wall': materials, 'floor': z}. gh_base is then the
# cabin opening; only the windshield band of the greenhouse is built and there is no roof.
OPEN = D.get('open')
WELL = D.get('well', 0.42)                               # wheel well depth into the body
SH = 0.6            # surface coordinate b = t * SH (about metres up the side)


def sm(a, b, t):
    t = np.clip((np.asarray(t, float) - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def curve(pts):
    p = np.array(sorted(pts), float)
    f = PchipInterpolator(p[:, 0], p[:, 1])
    lo, hi = p[0, 0], p[-1, 0]
    return lambda x: f(np.clip(x, lo, hi))


def outline(pts):
    """Smooth plan curve through control points from y=0 round to y=0, square
    to the centre line at both ends. Returns f(u), u = control point index."""
    p = np.array(pts, float)
    k = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T) ** 0.75)])
    m = np.concatenate([(p[1:3] * [1, -1])[::-1], p, (p[-3:-1] * [1, -1])[::-1]])
    km = np.concatenate([-k[1:3][::-1], k, 2 * k[-1] - k[-3:-1][::-1]])
    c = CubicSpline(km, m)
    par = lambda u: np.interp(u, np.arange(len(p)), k)
    return (lambda u: c(par(u))), (lambda u: c(par(u), 1))


# ---- the four surfaces -------------------------------------------------------
_c, _e, _ys = curve(D['hood_c']), curve(D['hood_e']), curve(D['hood_w'])
FA, FB = D.get('fender', (0.4, 0.95))


def Hz(x, y):
    """Top skin height: centre line, fender line, and the sculpted extras."""
    ay = np.sqrt(np.asarray(y, float) ** 2 + 1e-5)
    z = _c(x) + (_e(x) - _c(x)) * sm(FA, FB, ay / _ys(x))
    for (x0, x1, ex, y0, y1, dz) in D.get('domes', ()):
        z = z + dz * sm(x0, x0 + ex, x) * (1 - sm(x1 - ex, x1, x)) * (1 - sm(y0, y1, ay))
    for (xc, wx, yc, wy, dz) in D.get('dents', ()):
        z = z + dz * np.exp(-((x - xc) / wx) ** 4 - ((ay - yc) / wy) ** 4)
    return z


_P, _dP = outline(D['plan'])
NPL = len(D['plan']) - 1
_u = np.linspace(0, NPL, 4001)
_pp = _P(_u)
_s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(_pp, axis=0).T))])
SLEN = _s[-1]
_zb = PchipInterpolator(*np.array(D['bottom'], float).T)
_ku = np.array([k for k, _ in D['sections']], float)


def mirrored(vals):
    """Sections along the outline, symmetric about both ends (no crease on the centre line)."""
    v = np.array(vals, float)
    k = np.concatenate([[-_ku[1]], _ku, [2 * _ku[-1] - _ku[-2]]])
    return PchipInterpolator(k, np.concatenate([v[1:2], v, v[-2:-1]]))


_kt = mirrored([[a for a, _ in s] for _, s in D['sections']])
_kd = mirrored([[b for _, b in s] for _, s in D['sections']])
SOFT, FIL, TB = D.get('soft', 0.035), D.get('fillet', 0.05), 0.86
FL, FLW = D.get('flare', 0.04), D.get('flareW', 0.16)
ARCH = D['arch']


def plan(s):
    u = np.interp(s, _s, _u)
    p, d = _P(u), _dP(u)
    d = d / np.linalg.norm(d, axis=-1, keepdims=True)
    return u, p, np.stack([-d[..., 1], d[..., 0]], -1) * -1.0


def W(s, b):
    s, b = np.broadcast_arrays(np.asarray(s, float), np.asarray(b, float))
    t = b / SH
    u, p, n = plan(s)
    T, Dk = _kt(u), _kd(u)
    fil = FIL * np.ones_like(t)

    def off(tt):
        out = np.zeros_like(tt)
        for o in np.linspace(-SOFT, SOFT, 7):
            q = tt + o
            v = Dk[..., 0].copy()
            for k in range(T.shape[-1] - 1):
                w = np.maximum(T[..., k + 1] - T[..., k], 1e-6)
                c = np.clip(q - T[..., k], 0 if k else -1, w if k < T.shape[-1] - 2 else 9)
                v = v + (Dk[..., k + 1] - Dk[..., k]) / w * c
            out += v / 7
        return out
    d1 = off(np.ones_like(t))
    e = p - n * (d1 + fil)[..., None]                       # where the top skin starts
    zt = Hz(e[..., 0], e[..., 1])
    zb = _zb(u)
    zs = zt - fil * D.get('filletDrop', 0.8)
    tt = np.minimum(t / TB, 1.0)
    z = zb + (zs - zb) * tt
    d = off(tt)
    side = p - n * d[..., None]
    x = side[..., 0]
    for xw, k in ((AX, D.get('flareF', 1.0)), (-AX, D.get('flareR', 1.0))):
        rr = np.hypot(x - xw, (z - R_W) * D.get('flareSquash', 1.0))
        f = FL * k * np.exp(-(np.maximum(rr - ARCH, 0) / FLW) ** 2) * sm(0.35, 0.8, np.abs(n[..., 1]))
        side = side + n * (f * (1 - sm(0.86, 1.0, tt)))[..., None]
    for g in D.get('carve', ()):                            # sculpted side scallops
        side = side - n * (g(x, z) * (np.abs(n[..., 1]) > 0.5) * (1 - sm(0.9, 1.0, tt)))[..., None]
    q = np.clip((t - TB) / (1 - TB), 0, 1)
    edge = p - n * d1[..., None]
    zc = Hz(edge[..., 0], edge[..., 1]) * 0.0 + zt
    lo = np.concatenate([side, z[..., None]], -1)
    mid = np.concatenate([edge, zc[..., None]], -1)
    hi = np.concatenate([e, zt[..., None]], -1)
    q = q[..., None]
    bz = (1 - q) ** 2 * lo + 2 * q * (1 - q) * mid + q * q * hi
    return np.where(q > 0, bz, lo)


GB, _ = outline(D['gh_base'])
GR, _ = outline(D['gh_roof'])
NGH = len(D['gh_base']) - 1
_rc = curve(D['roof_c'])
VA, RIN = 0.88, D.get('roofInset', 0.07)
BOW = D.get('bow', 0.03)


def Rz(x, y):
    return _rc(x) - D.get('crown', 0.05) * (np.asarray(y, float) / 0.6) ** 2


def Gf(u, v):
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    bp, rp = GB(u), GR(u)
    cen = np.stack([np.clip(rp[..., 0], D['roof_mid'][1], D['roof_mid'][0]), np.zeros_like(u)], -1)
    n = rp - cen
    n = n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-6)
    lo = np.concatenate([bp, (Hz(bp[..., 0], bp[..., 1]) - 0.012)[..., None]], -1)
    ri = rp - n * RIN
    zi = Rz(ri[..., 0], ri[..., 1])
    # the edge corner lies on the roof's own tangent plane, so the roof rolls in smoothly
    g = 0.01
    dz = (Rz(ri[..., 0], ri[..., 1]) - Rz(ri[..., 0] - n[..., 0] * g, ri[..., 1] - n[..., 1] * g)) / g
    hi = np.concatenate([rp, (zi + dz * RIN)[..., None]], -1)
    n3 = np.concatenate([n, np.full(u.shape + (1,), 0.35)], -1)
    L = lambda w: lo + (hi - lo) * w[..., None] + n3 * (4 * BOW * w * (1 - w))[..., None]
    q = np.clip((v - VA) / (1 - VA), 0, 1)[..., None]
    a, r3 = L(np.full_like(v, VA)), np.concatenate([ri, zi[..., None]], -1)
    return np.where(q > 0, (1 - q) ** 2 * a + 2 * q * (1 - q) * hi + q * q * r3, L(np.minimum(v, VA)))


GSU, GSV = 0.42, 0.55                                       # greenhouse coordinates, roughly metres
G = lambda a, b: Gf(np.asarray(a) / GSU, np.asarray(b) / GSV)
H = lambda a, b: np.stack([*np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float)), Hz(a, b)], -1)
Ro = lambda a, b: np.stack([*np.broadcast_arrays(np.asarray(a, float), np.asarray(b, float)), Rz(a, b)], -1)


def normals(f, a, b, lims):
    h = 2e-3
    (a0, a1), (b0, b1) = lims
    da = f(np.minimum(a + h, a1), b) - f(np.maximum(a - h, a0), b)
    db = f(a, np.minimum(b + h, b1)) - f(a, np.maximum(b - h, b0))
    n = np.cross(da, db)
    return n / np.maximum(np.linalg.norm(n, axis=-1, keepdims=True), 1e-12)


LIM = {'W': ((0, SLEN), (0, SH)), 'G': ((0, NGH * GSU), (0, GSV)), 'H': ((-9, 9), (0, 9)), 'R': ((-9, 9), (0, 9))}
SURF = {'W': W, 'G': G, 'H': H, 'R': Ro}


# ---- mesh collection ---------------------------------------------------------
class Skin:
    def __init__(self):
        self.p, self.n, self.t, self.m, self.k = [], [], [], [], 0
        self.s, self.door = [], None        # per triangle: the surface it came from (TAG), and after cut_door: is it door

    def add(self, P, N, T, mat, orient=True, tags=None):
        P, N, T = np.asarray(P, float), np.asarray(N, float), np.asarray(T, int)
        if not len(T):
            return
        if orient:
            fn = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
            flip = (fn * N[T].mean(1)).sum(1) < 0
            T = np.where(flip[:, None], T[:, ::-1], T)
        self.p.append(P); self.n.append(N); self.t.append(T + self.k)
        self.m += [mat] * len(T)
        self.s += list(tags) if tags is not None else [TAG[0]] * len(T)
        self.k += len(P)

    def flip(self, k):
        """Turn every patch added since there were k inside out: its winding and its normals."""
        for i in range(k, len(self.t)):
            self.t[i] = self.t[i][:, ::-1].copy()
            self.n[i] = -self.n[i]

    def cut_door(self, dr, xf, xr, yp, zf, x0):
        """A real door (design key 'door'), for a closed car: mark the triangles of the left
        half that are the door, cutting those that cross its edges, and add what a shut door
        hides. The mesh is not re-triangulated: a cut triangle is replaced by pieces in its
        own plane with interpolated normals, so the shut car is the same surface as without
        a door. `xf(z)`, `xr(z)`: the front and rear shut lines on the body side (the
        design's seams), held at their end values above and below.
          the door   the body side between the shut lines above z0; between the planes where
                     the seams end at the top: the shoulder, the strip under the side window,
                     the pane (frameless) and its reveal; a rim from the skin's edge in to the
                     trim plane y = yp all round; the inner trim panel on that plane.
          the body   the same rim facing the other way (the jamb and the sill), a riser from
                     the sill up to the floor zf, and the fixed trim behind the door (from
                     x0 to the rear shut line) in place of the cabin's side card."""
        P, N, T = [*np.concatenate(self.p)], [*np.concatenate(self.n)], np.concatenate(self.t).tolist()
        m, sf = list(self.m), list(self.s)
        z0, yin, hard = dr['z0'], dr.get('yin', 0.55), set(dr.get('keep', ('gap',)))
        xF, xR = float(xf(9.0)), float(xr(9.0))                 # the planes above the seams' top ends

        def split(tri, axis, val):
            """The triangle cut by the plane co[axis] = val: (pieces below, pieces at or above), winding kept."""
            d = [P[i][axis] - val for i in tri]
            if min(d) >= -1e-7:
                return [], [tri]
            if max(d) <= 1e-7:
                return [tri], []
            lo, hi = [], []
            for a in range(3):
                i, j, di, dj = tri[a], tri[(a + 1) % 3], d[a], d[(a + 1) % 3]
                if di >= 0:
                    hi.append(i)
                if di <= 0:
                    lo.append(i)
                if (di > 0 and dj < 0) or (di < 0 and dj > 0):
                    if i > j:                                   # the same point from either side of a shared edge
                        i, j, di, dj = j, i, dj, di
                    t = di / (di - dj)
                    P.append(P[i] + (P[j] - P[i]) * t)
                    n = N[i] + (N[j] - N[i]) * t
                    N.append(n / max(np.linalg.norm(n), 1e-9))
                    lo.append(len(P) - 1); hi.append(len(P) - 1)
            fan = lambda q: [(q[0], q[k], q[k + 1]) for k in range(1, len(q) - 1)]
            return fan(lo), fan(hi)

        SKIN = ('W', 'H', 'Gb')                                 # the painted outside of the door
        outT, outM, outS, outD = [], [], [], []
        for tri, mat, tag in zip(T, m, sf):
            c = (P[tri[0]] + P[tri[1]] + P[tri[2]]) / 3
            near = xR - 0.25 < c[0] < xF + 0.25 and c[1] > yin - 0.2
            if mat in hard or tag not in ('W', 'H', 'Gb', 'Go', 'Gw') or not near:
                outT.append(tri); outM.append(mat); outS.append(tag); outD.append(False)
                continue
            pieces = [tuple(tri)]
            cuts = [(2, z0)] if tag == 'W' else []
            if tag != 'W' or max(P[i][2] for i in tri) > dr['top']:    # where no groove bounds the door: the planes
                cuts += [(0, xF), (0, xR)]
            for axis, val in cuts:
                nxt = []
                for q in pieces:
                    a, b = split(q, axis, val)
                    nxt += a + b
                pieces = nxt
            for q in pieces:
                c = (P[q[0]] + P[q[1]] + P[q[2]]) / 3
                if tag == 'W':
                    isd = c[2] > z0 and float(xr(c[2])) < c[0] < float(xf(c[2]))
                else:
                    isd = xR < c[0] < xF and c[1] > yin
                outT.append(q); outM.append(mat); outS.append(tag); outD.append(bool(isd))

        # the door's outline: the edges of its painted skin that no second door triangle shares
        key = lambda i: tuple(np.round(P[i], 4))
        seen = {}
        for q, mat, tag, isd in zip(outT, outM, outS, outD):
            if not isd or tag not in SKIN or mat == 'glass':
                continue
            cz = (P[q[0]][2] + P[q[1]][2] + P[q[2]][2]) / 3
            for a in range(3):
                i, j = q[a], q[(a + 1) % 3]
                k = tuple(sorted((key(i), key(j))))
                seen.setdefault(k, []).append((i, j, tag, cz))
        rim = []                                                # (a, b, side): 'f' front, 'r' rear, 'b' bottom, 't' top
        for k, use in seen.items():
            if len(use) != 1 or k[0] == k[1]:
                continue
            i, j, tag, cz = use[0]
            a, b = P[i], P[j]
            mid, d = (a + b) / 2, np.abs(b - a)
            if tag == 'Gb' and d[0] > max(d[1], d[2]) and cz < mid[2]:
                rim.append((a, b, 't'))                         # under the pane
            elif d[0] <= max(d[1], d[2]) and abs(mid[0] - float(xf(mid[2]))) < 0.035:
                rim.append((a, b, 'f'))
            elif d[0] <= max(d[1], d[2]) and abs(mid[0] - float(xr(mid[2]))) < 0.035:
                rim.append((a, b, 'r'))
            elif tag == 'W' and mid[2] < z0 + 0.01:
                rim.append((a, b, 'b'))
            # anything else is a seam between two patches of the skin, not an edge of the door
        if len(rim) < 12:
            raise RuntimeError('door: no outline found')
        self.p, self.n, self.t = [np.array(P)], [np.array(N)], [np.array(outT, int)]
        self.m, self.s, self.k = outM, outS, len(P)
        door = list(outD)

        def faces(Q, n, mat, isdoor):
            """Triangles Q (k, 3, 3) with one normal each (k, 3)."""
            Q, n = np.asarray(Q, float), np.asarray(n, float)
            k0 = len(self.m)
            self.add(Q.reshape(-1, 3), np.repeat(n, 3, 0), np.arange(len(Q) * 3).reshape(-1, 3), mat)
            door.extend([isdoor] * (len(self.m) - k0))

        cen = np.mean([(a + b) / 2 for a, b, _ in rim], 0)
        RIM = dr.get('rim', 0.012)
        qd, nd, qt, nt, qb, nb, fan, ris = [], [], [], [], [], [], [], []
        for a, b, side in rim:
            a2, b2 = np.array([a[0], yp, a[2]]), np.array([b[0], yp, b[2]])
            # start under the skin, below the shut line's groove: flush with it, the hidden faces
            # drew a line along the shut door and fought the groove's wall
            a, b = a + (a2 - a) * (RIM / max(np.linalg.norm(a2 - a), RIM)), b + (b2 - b) * (RIM / max(np.linalg.norm(b2 - b), RIM))
            n = np.cross(b - a, a2 - a)
            L = np.linalg.norm(n)
            if L < 1e-10:
                continue
            n /= L
            out = ((a + b) / 2 - cen) * [1, 0, 1]
            if n @ out < 0:
                n = -n
            (qt if side == 't' else qd).extend([(a, b, b2), (a, b2, a2)])   # the door's edge, facing out of the door
            (nt if side == 't' else nd).extend([n, n])
            if side != 't':
                qb += [(a, b, b2), (a, b2, a2)]; nb += [-n, -n]  # the jamb, facing into the opening
            fan.append((np.array([cen[0], yp, cen[2]]), a2, b2))
            if side == 'b':
                a3, b3 = np.array([a[0], yp, zf]), np.array([b[0], yp, zf])
                ris += [(a2, b2, b3), (a2, b3, a3)]
        faces(qd, nd, dr.get('edge', 'paint'), True)
        faces(qt, nt, dr.get('trim', 'cabin'), True)             # the top of the trim, seen through the pane
        faces(qb, nb, dr.get('edge', 'paint'), False)
        faces(fan, [(0, -1, 0)] * len(fan), dr.get('trim', 'cabin'), True)
        faces(ris, [(0, 1, 0)] * len(ris), dr.get('trim', 'cabin'), False)
        # the fixed trim behind the door, on the same plane: from x0 to the rear shut line
        zs = np.linspace(zf, max(b[2] for a, b, side in rim if side == 'r'), 9)
        pts = [np.array([float(xr(z)) if z > z0 else float(xr(z0)), yp, z]) for z in zs]
        hub = np.array([x0, yp, (zs[0] + zs[-1]) / 2])
        card = [(hub, pts[i], pts[i + 1]) for i in range(len(pts) - 1)]
        card += [(hub, np.array([x0, yp, zs[0]]), pts[0]), (hub, pts[-1], np.array([x0, yp, zs[-1]]))]
        faces(card, [(0, -1, 0)] * len(card), dr.get('trim', 'cabin'), False)
        self.door = np.array(door)

    def object(self, name, only=None, drop=None, door=None, side=0):
        """`door` None: every triangle; True or False: only the door's, or only the rest (after
        cut_door). `side` 0: both halves; 1: the built left half only; -1: its mirror only."""
        P, N, T = np.concatenate(self.p), np.concatenate(self.n), np.concatenate(self.t)
        m = np.array(self.m)
        keep = np.isin(m, only) if only else ~np.isin(m, drop or [])
        if door is not None:
            keep &= (self.door == door)
        T, m = T[keep], m[keep]
        # smooth across welded borders of two surfaces that meet tangentially
        key = np.round(P * 5000).astype(np.int64)
        _, inv = np.unique(key, axis=0, return_inverse=True)
        inv = inv.ravel()
        # Each corner blends only with the corners at its spot that face nearly its own way
        # (D 2027-01-01: "look at the wheel wells"). Blending with every corner there let an
        # edge turn a surface: where the paint meets the rolled lip of a wheel arch its last
        # row of corners leaned 27 degrees into the arch, and the paint's triangles along the
        # arch shaded as a stair of dark blocks under a low or grazing sun.
        order = np.argsort(inv, kind='stable')
        cuts = np.flatnonzero(np.diff(inv[order])) + 1
        N0 = N.copy()
        for grp in np.split(order, cuts):
            if len(grp) < 2:
                continue
            g = N0[grp]
            near = (g @ g.T) > 0.86
            a = near.astype(float) @ g
            N[grp] = a / np.maximum(np.linalg.norm(a, axis=1, keepdims=True), 1e-9)
        P2, T2 = P * [1, -1, 1], T[:, ::-1] + len(P)
        if side == 0:
            P, N, T = np.concatenate([P, P2]), np.concatenate([N, N * [1, -1, 1]]), np.concatenate([T, T2])
            m = np.concatenate([m, m])
        elif side < 0:
            P, N, T = P2, N * [1, -1, 1], T[:, ::-1]
        used = np.unique(T)
        re = np.zeros(len(P), int); re[used] = np.arange(len(used))
        P, N, T = P[used], N[used], re[T]
        me = bpy.data.meshes.new(name)
        me.from_pydata(P.tolist(), [], T.tolist())
        names = list(dict.fromkeys(m.tolist()))
        for x in names:
            me.materials.append(kit.get_mat(x))
        ix = {x: i for i, x in enumerate(names)}
        me.polygons.foreach_set('material_index', [ix[x] for x in m])
        me.polygons.foreach_set('use_smooth', [True] * len(T))
        me.normals_split_custom_set_from_vertices(N.tolist())
        me.update()
        return kit.new_obj(name, me)


TAG = ['']          # the surface the triangles being added belong to (put, tub); '' for anything else
DOOR = D.get('door')  # a real door: {'front': seam index, 'rear': seam index, 'z0': bottom, 'top': the seams' top, 'yin': ...}
SK = Skin()


def inside(poly, q):
    x, y = q[:, 0][:, None], q[:, 1][:, None]
    a, b = poly, np.roll(poly, -1, 0)
    c = (a[:, 1] > y) != (b[:, 1] > y)
    with np.errstate(divide='ignore', invalid='ignore'):
        xi = (b[:, 0] - a[:, 0]) * (y - a[:, 1]) / (b[:, 1] - a[:, 1]) + a[:, 0]
    return ((c & (x < xi)).sum(1) % 2) == 1


def segdist(q, polys):
    best = np.full(len(q), 9.0)
    for p in polys:
        a, b = p, np.roll(p, -1, 0)
        d = b - a
        L = np.maximum((d * d).sum(1), 1e-12)
        for i in range(len(a)):
            t = np.clip(((q - a[i]) @ d[i]) / L[i], 0, 1)
            best = np.minimum(best, np.hypot(*(q - a[i] - t[:, None] * d[i]).T))
    return best


def dens(poly, step, closed=True, skip=()):
    """Points every step along a line; edges lying on x in skip stay whole."""
    poly = np.asarray(poly, float)
    out = []
    n = len(poly)
    for i in range(n if closed else n - 1):
        a, b = poly[i], poly[(i + 1) % n]
        k = max(1, int(math.ceil(np.hypot(*(b - a)) / step - 1e-6)))
        if any(abs(a[0] - q) < 1e-6 and abs(b[0] - q) < 1e-6 for q in skip):
            k = 2
        out += [a + (b - a) * j / k for j in range(k)]
    if not closed:
        out.append(poly[-1])
    return np.array(out)


def rounded(pts, r, seg=4):
    """Polygon with rounded corners; r a number or one per corner."""
    p = np.array(pts, float)
    n = len(p)
    r = [r] * n if np.isscalar(r) else r
    out = []
    for i in range(n):
        a, b, c = p[i - 1], p[i], p[(i + 1) % n]
        la, lc = np.hypot(*(a - b)), np.hypot(*(c - b))
        k = min(r[i], la * 0.45, lc * 0.45)
        if k < 1e-4:
            out.append(b)
            continue
        A, C = b + (a - b) / la * k, b + (c - b) / lc * k
        for t in np.linspace(0, 1, seg + 1):
            out.append((1 - t) ** 2 * A + 2 * t * (1 - t) * b + t * t * C)
    return np.array(out)


def cdt(outer, holes, pts, gap, lines=()):
    """Triangles of the area inside outer and outside holes, using interior pts."""
    polys = [outer] + holes
    if len(pts):
        ok = inside(outer, pts)
        for h in holes:
            ok &= ~inside(h, pts)
        pts = pts[ok]
        pts = pts[segdist(pts, polys + [np.concatenate([q, q[-2:0:-1]]) for q in lines]) > gap] if len(pts) else pts
    V, E = [], []
    for q in lines:                                          # color breaks: mesh edges along a line
        k = len(V)
        V += [Vector(a) for a in q]
        E += [(k + i, k + i + 1) for i in range(len(q) - 1)]
    for p in polys:
        k = len(V)
        V += [Vector(q) for q in p]
        E += [(k + i, k + (i + 1) % len(p)) for i in range(len(p))]
    V += [Vector(q) for q in pts]
    v, _, f, *_ = delaunay_2d_cdt(V, E, [], 0, 1e-5)
    v = np.array([tuple(q) for q in v])
    f = np.array([t for t in f if len(t) == 3], int)
    c = v[f].mean(1)
    ok = inside(outer, c)
    for h in holes:
        ok &= ~inside(h, c)
    a = v[f]
    area = np.abs(np.cross(np.c_[a[:, 1] - a[:, 0], np.zeros(len(a))], np.c_[a[:, 2] - a[:, 0], np.zeros(len(a))])[:, 2])
    return v, f[ok & (area > 1e-9)]


def put(sf, v, f, mat, off=0.0, mats=None):
    P = SURF[sf](v[:, 0], v[:, 1])
    N = normals(SURF[sf], v[:, 0], v[:, 1], LIM[sf])
    mid = P[:, 1] < 1e-6
    N[mid, 1] = 0
    N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
    if sf in 'HR':
        N *= np.sign(N[:, 2:3])
    else:                                                    # outward: away from the car's spine
        c = np.stack([np.clip(P[:, 0], -1.2, 0.8), 0 * P[:, 1], np.full(len(P), 0.35)], -1)
        N *= np.where(((P - c) * N).sum(1) < 0, -1, 1)[:, None]
    P = P + N * off
    P[mid, 1] = 0
    # which surface each triangle is on (for a real door): the surface itself, an 'o' for a layer
    # set into it (the glass); on the greenhouse 'Gb' for the strip under the side windows
    tg = np.full(len(f), sf if off == 0 else sf + 'o', dtype=object)
    if sf == 'G' and off == 0 and DOOR:
        tg[v[f][:, :, 1].mean(1) < DOOR.get('sill', 0.10) * GSV] = 'Gb'
    if TAG[0]:
        tg[:] = TAG[0]
    if mats is None:
        SK.add(P, N, f, mat, tags=tg)
    else:
        for m in dict.fromkeys(mats):
            k = np.array([x == m for x in mats])
            SK.add(P, N, f[k], m, tags=tg[k])
    return P, N


def grid(poly, step):
    lo, hi = poly.min(0), poly.max(0)
    a = np.arange(lo[0] + step * 0.5, hi[0], step)
    b = np.arange(lo[1] + step * 0.5, hi[1], step)
    return np.array([(x, y) for x in a for y in b]) if len(a) and len(b) else np.zeros((0, 2))


def patch(sf, poly, mat, off=0.0, step=0.08):
    v, f = cdt(poly, [], grid(poly, step), step * 0.35)
    return put(sf, v, f, mat, off)


def walls(sf, poly, d0, d1, mat):
    P = SURF[sf](poly[:, 0], poly[:, 1])
    N = normals(SURF[sf], poly[:, 0], poly[:, 1], LIM[sf])
    c = np.stack([np.clip(P[:, 0], -1.2, 0.8), 0 * P[:, 1], np.full(len(P), 0.35)], -1)
    N *= np.where(((P - c) * N).sum(1) < 0, -1, 1)[:, None]
    A, B = P + N * d0, P + N * d1
    cen = P.mean(0)
    for i in range(len(P)):
        j = (i + 1) % len(P)
        if P[i, 1] < 2e-4 and P[j, 1] < 2e-4:
            continue
        q = np.array([A[i], A[j], B[j], B[i]])
        n = np.cross(q[1] - q[0], q[3] - q[0])
        L = np.linalg.norm(n)
        if L < 1e-10:
            continue
        # into the opening: toward the local inside of the polygon
        m2 = (poly[i] + poly[j]) / 2
        e = poly[j] - poly[i]
        nn = np.array([-e[1], e[0]]) / max(np.hypot(*e), 1e-9) * 1e-3
        ins = m2 + nn if inside(poly, (m2 + nn)[None])[0] else m2 - nn
        dirn = SURF[sf](ins[0], ins[1]) - SURF[sf](m2[0], m2[1])
        n = n / L * (1 if n @ dirn > 0 else -1)
        SK.add(q, np.repeat(n[None], 4, 0), [(0, 1, 2), (0, 2, 3)], mat)


# ---- trim curve coordinates --------------------------------------------------
_zz = np.linspace(0, SH, 121)


def at_s(s, z):
    """Wrap coordinate for a height z at the distance s along the outline."""
    zs = W(np.full(121, s), _zz)[:, 2]
    return np.interp(z, zs, _zz)


def side_xz(pts):
    """Wrap coordinates of points given as (x, z) on the body side."""
    out = []
    for x, z in pts:
        s = np.interp(-x, -_pp[:, 0], _s)
        b = at_s(s, z)
        for _ in range(6):
            s += float(W(s, b)[0] - x)
            b = at_s(s, z)
        out.append((s, b))
    return np.array(out)


def front(pts):      # (distance from the nose centre round the corner, z)
    return np.array([(max(s, 0), at_s(max(s, 0), z)) for s, z in pts])


def rear(pts):       # (distance from the tail centre round the corner, z)
    return np.array([(SLEN - max(s, 0), at_s(SLEN - max(s, 0), z)) for s, z in pts])


def flow(pts, step):
    """A smooth line through the points, sampled every step."""
    p = np.array(pts, float)
    k = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(p, axis=0).T))])
    n = max(2, int(math.ceil(k[-1] / step)) + 1)
    return PchipInterpolator(k, p)(np.linspace(0, k[-1], n))


COORD = {'f': front, 'r': rear, 's': side_xz}


def groove_poly(line, w):
    p = np.asarray(line, float)
    d = np.gradient(p, axis=0)
    d /= np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-9)
    n = np.stack([-d[:, 1], d[:, 0]], -1) * w / 2
    return np.concatenate([p + n, (p - n)[::-1]])


# ---- the skin ----------------------------------------------------------------
def build_skin():
    holes = {'W': [], 'H': [], 'G': []}
    # 1. shut lines: narrow open grooves with a dark floor
    for sf, sp, pts in D.get('seams', ()):
        line = flow(pts, 0.09)
        line = COORD[sp](line) if sf == 'W' else line
        poly = groove_poly(line, D.get('gap', 0.009))
        holes[sf].append(poly)
        walls(sf, poly, 0, -0.012, 'gap')
        v, f = cdt(poly, [], np.zeros((0, 2)), 0)
        put(sf, v, f, 'gap', -0.012)
    split = {'W': [], 'H': [], 'G': []}
    for sf, sp, pts in D.get('splits', ()):
        line = np.array(pts, float) * ([GSU, GSV] if sf == 'G' else [1, 1])
        line = dens(line, 0.07, False)
        split[sf].append(COORD[sp](line) if sf == 'W' else line)
    # 2. pockets: lamps, grilles, intakes
    for pk in D.get('pockets', ()):
        poly2 = dens(rounded(pk['poly'], pk.get('r', 0.02)), pk.get('step', 0.05))
        sf = pk.get('sf', 'W')
        poly = COORD[pk['at']](poly2) if sf == 'W' else poly2
        holes[sf].append(poly)
        walls(sf, poly, 0, -pk['depth'], pk.get('wall', 'void'))
        patch(sf, poly, pk.get('mat', 'void'), -pk['depth'], pk.get('grid', 0.08))
    for dc in D.get('decals', ()):
        sf = dc.get('sf', 'W')
        poly2 = dens(rounded(dc['poly'], dc.get('r', 0.006), 2), dc.get('step', 0.05))
        poly = COORD[dc['at']](poly2) if sf == 'W' else poly2 * ([GSU, GSV] if sf == 'G' else [1, 1])
        if dc.get('rim'):
            walls(sf, poly, dc['off'], dc['off'] - dc['rim'], dc['mat'])
        patch(sf, poly, dc['mat'], dc['off'], 0.1)

    # 3. the wrap, with the wheel openings as part of its outline
    cols = [0.0]
    while cols[-1] < SLEN:                                   # closer columns where the plan turns
        s = cols[-1]
        a, b = plan(np.array([s, min(s + 0.05, SLEN)]))[2]
        turn = math.acos(np.clip(a @ b, -1, 1)) / 0.05
        cols.append(s + float(np.clip(0.11 / max(turn, 1e-6), 0.028, D.get('col', 0.055))))
    cols = np.array(cols) * SLEN / cols[-1]
    arcs = []
    for xw in (AX, -AX):
        z0 = lambda x: float(W(np.interp(-x, -_pp[:, 0], _s), 0.0)[2])
        a = np.linspace(0, math.pi, 33)
        pts = [(xw + ARCH * math.cos(t), R_W + D.get('archLift', 0.0) + ARCH * math.sin(t)) for t in a]
        pts = [(xw + ARCH, z0(xw + ARCH))] + [p for p in pts if p[1] > z0(p[0]) + 0.015] + [(xw - ARCH, z0(xw - ARCH))]
        q = side_xz(pts)
        q[0, 1] = q[-1, 1] = 0.0
        arcs.append(q)
    bot = [(s, 0.0) for s in cols if not any(q[0, 0] - 0.012 < s < q[-1, 0] + 0.012 for q in arcs)]
    chain = []
    for i, p in enumerate(bot):
        for q in arcs:
            if (i and bot[i - 1][0] < q[0, 0] <= p[0]):
                chain += [tuple(r) for r in q]
        chain.append(p)
    lines = _kt(np.interp(cols, _s, _u))                      # section knots become mesh rows
    pts = []
    for i, s in enumerate(cols):
        ts = set()
        kn = lines[i]
        for t in kn[1:-1]:
            ts |= {t - SOFT, t, t + SOFT}
        ts = sorted(x * TB for x in ts if 0.02 < x < 0.985)
        ts = [0.0] + ts + [TB]
        full = []
        for a, b in zip(ts, ts[1:]):
            n = max(1, int(round((b - a) / D.get('row', 0.10))))
            full += [a + (b - a) * k / n for k in range(n)]
        full += [TB, TB + (1 - TB) * 0.28, TB + (1 - TB) * 0.55, TB + (1 - TB) * 0.8]
        pts += [(s, t * SH) for t in full[1:]]
    pts = np.array(pts)
    end = lambda s: sorted(pts[np.abs(pts[:, 0] - s) < 1e-9][:-1].tolist(), key=lambda q: q[1])
    end0, end1 = [q for q in end(cols[0]) if q[1] < SH - 0.002], [q for q in end(cols[-1]) if q[1] < SH - 0.002]
    outer = np.array(chain + end1 + [(s, SH) for s in cols[::-1]] + end0[::-1])
    # the centre column and any pocket that crosses it share the border s = 0
    v, f = cdt(outer, holes['W'], pts, 0.009, split['W'])
    put('W', v, f, 'paint', mats=wrap_mats(v, f))
    for q in arcs:                                            # rolled fender edge and the dark well
        P = W(q[:, 0], q[:, 1])
        c = np.array([(P[:, 0].max() + P[:, 0].min()) / 2, 0, R_W])
        for (d0, d1, m) in ((0.0, 0.03, D.get('lip', 'paint')), (0.03, WELL, 'arch')):
            A, B = P - [0, d0, 0], P - [0, d1, 0]
            N = (c - P) * [1, 0, 1]
            N /= np.linalg.norm(N, axis=1, keepdims=True)
            k = len(P)
            T = [(i, i + 1, k + i) for i in range(k - 1)] + [(i + 1, k + i + 1, k + i) for i in range(k - 1)]
            SK.add(np.concatenate([A, B]), np.concatenate([N, N]), T, m)
        # inner wall of the well
        B = P - [0, WELL, 0]
        SK.add(np.concatenate([B, [c + [0, B[:, 1].mean(), 0]]]), np.tile([0, 1.0, 0], (len(B) + 1, 1)),
               [(i, i + 1, len(B)) for i in range(len(B) - 1)], 'arch')

    # 4. the top skin around the greenhouse
    rim = W(cols, np.full(len(cols), SH))[:, :2]
    rim[0, 1] = rim[-1, 1] = 0
    gu = np.unique(np.concatenate([np.linspace(0, NGH, NGH * 6 + 1)]))
    base = GB(gu)
    base[0, 1] = base[-1, 1] = 0
    cl = lambda a, b: dens([(a, 0), (b, 0)], 0.08, False)[1:-1]
    poly = np.concatenate([rim, cl(rim[-1, 0], base[-1, 0]), base[::-1], cl(base[0, 0], rim[0, 0])])
    hx = np.arange(-2.6, 2.6, D.get('hoodStep', 0.075))
    hp = np.array([(x, y) for x in hx for y in np.concatenate([np.arange(0.035, 1.0, 0.065)])])
    hs = [h for h in holes['H']]
    v, f = cdt(poly, hs, hp, 0.018, split['H'])
    mats = None
    if D.get('stripe'):
        c = v[f].mean(1)
        mats = ['stripe' if D['stripe'](x, y) else 'paint' for x, y in c]
    # weld: the border vertices are the wrap's own
    put('H', v, f, 'paint', mats=mats)
    if OPEN:
        tub(base)

    # 5. greenhouse: painted pillars and rails around real window openings
    # (an open car keeps the band up to its A pillar, as a frame with thickness)
    ue, th = (OPEN['pillar'], OPEN.get('frame', 0.03)) if OPEN else (NGH, 0.008)
    gg = np.append(gu[gu < ue - 0.05], ue) if OPEN else gu
    win = []
    for w in D['windows']:
        p = np.array(w['poly'], float) * [GSU, GSV]
        poly = dens(rounded(p, w.get('r', 0.03)), 0.06, skip=(0, NGH * GSU))   # centre line: long glass triangles, see glass_patch
        win.append(poly)
        fr = w.get('frame', 0.016)
        TAG[0] = 'Gw'
        walls('G', poly, 0, -th, 'gloss_black')
        TAG[0] = ''
        glass_patch(poly, w)
    rail = [(v * GSV) for v in (0.03, 0.89, 0.93, 0.97)]      # mesh rows on the centre line above and below the glass
    outer = np.concatenate([np.stack([gg * GSU, 0 * gg], -1), [(ue * GSU, v) for v in rail],
                            np.stack([gg * GSU, 0 * gg + GSV], -1)[::-1], [(0, v) for v in rail[::-1]]])
    gp = np.array([(u * GSU, v * GSV) for u in gg for v in (0.1, 0.25, 0.42, 0.6, 0.76, 0.88, 0.93, 0.97)])
    v, f = cdt(outer, win, gp, 0.014, split['G'])
    c = v[f].mean(1) / [GSU, GSV]
    put('G', v, f, 'paint', mats=[D['gh_mat'](a, b) for a, b in c])
    if DOOR and not OPEN:                                    # an open door shows the cabin: line the pillars
        lining('G', v, f)
    if OPEN:                                                 # the frame's inner face and its free edges; no roof
        k = len(SK.t)
        put('G', v, f, OPEN.get('inner', 'gloss_black'), -th)
        walls('G', dens(outer, 0.08), 0, -th, OPEN.get('inner', 'gloss_black'))
        SK.flip(k)
        return

    # 6. roof (not reached by an open car)
    r = G(gu * GSU, np.full(len(gu), GSV))[:, :2]
    r[0, 1] = r[-1, 1] = 0
    poly = np.concatenate([r, cl(r[-1, 0], r[0, 0])])
    v, f = cdt(poly, [], grid(poly, 0.12), 0.04)
    put('R', v, f, D.get('roofMat', 'paint'))
    if DOOR:                                                 # and the roof: a headliner
        lining('R', v, f)


def lining(sf, v, f):
    """The inside of a skin patch: the same triangles a little under the surface, facing into
    the cabin (D 2027-01-01, on the open door: "the car is missing pieces": the shell has one
    side, so from the doorway the roof and the far pillars were not there). It stays with
    the body when a door is cut (tag 'L')."""
    k = len(SK.t)
    TAG[0] = 'L'
    put(sf, v, f, DOOR.get('lining', 'cabin'), -DOOR.get('liningIn', 0.012))
    TAG[0] = ''
    SK.flip(k)


def tub(base):
    """Open car: the top skin rolls over the edge of the cabin opening, a wall
    drops from there to the floor, so nothing under the skin shows from above."""
    d = np.gradient(base, axis=0)
    d[0], d[-1] = (0, 1), (0, -1)
    d /= np.linalg.norm(d, axis=1, keepdims=True)
    n = np.stack([-d[:, 1], d[:, 0]], -1)                    # into the opening
    z, zf, k = Hz(base[:, 0], base[:, 1]), OPEN.get('floor', 0.3), len(base)
    T = [(i, i + 1, k + i) for i in range(k - 1)] + [(i + 1, k + i + 1, k + i) for i in range(k - 1)]
    lip = [(0, 0), (0.011, -0.003), (0.020, -0.012), (0.024, -0.026), (0.024, -0.05)]   # (inward, down)
    ring = lambda a, b: np.concatenate([base + n * a, (z + b)[:, None]], -1)
    for j in range(len(lip) - 1):
        (a0, b0), (a1, b1) = lip[j], lip[j + 1]
        (ta, tb), (tc, td) = np.subtract(lip[j + 1], lip[max(j - 1, 0)]), np.subtract(lip[min(j + 2, len(lip) - 1)], lip[j])
        N = [np.concatenate([n * -q, np.full((k, 1), p)], -1) / math.hypot(p, q) for p, q in ((ta, tb), (tc, td))]
        SK.add(np.concatenate([ring(a0, b0), ring(a1, b1)]), np.concatenate(N), T, OPEN.get('lip', 'paint'))
    a, b = lip[-1]
    top, low = ring(a, b), ring(a, 0)
    low[:, 2] = zf
    N = np.concatenate([n, np.zeros((k, 1))], -1)
    SK.add(np.concatenate([top, low]), np.concatenate([N, N]), T, OPEN.get('wall', 'cabin'))
    v, f = cdt(low[:, :2], [], grid(low[:, :2], 0.3), 0.08)
    SK.add(np.c_[v, np.full(len(v), zf)], np.tile([0, 0, 1.0], (len(v), 1)), f, OPEN.get('carpet', 'cabin'))


def glass_patch(poly, w):
    """Window glass 8 mm inside the skin. Near the roof the rows stay far
    apart: the game turns small up-facing glass triangles by the roof into
    paint (opaqueRoof in src/render/authored.js)."""
    lo, hi = poly.min(0), poly.max(0)
    cols = np.arange(lo[0] + 0.06, hi[0], 0.12)
    rows = [lo[1] + (hi[1] - lo[1]) * t for t in w.get('rows', (0.2, 0.42))]
    pts = np.array([(a, b) for a in cols for b in rows])
    v, f = cdt(poly, [], pts, 0.03)
    put('G', v, f, 'glass', -0.008)
    # dark surround behind the glass edge
    if w.get('band', 0.0):
        s = poly.mean(0) + (poly - poly.mean(0)) * (1 - w['band'])
        v, f = cdt(poly, [s], np.zeros((0, 2)), 0)
        put('G', v, f, 'gloss_black', -0.0095)


def wrap_mats(v, f):
    c = v[f].mean(1)
    P = W(c[:, 0], c[:, 1])
    fn = D.get('wrap_mat')
    return [fn(x, y, z, s, SLEN - s) if fn else 'paint' for (x, y, z), s in zip(P, c[:, 0])]


# ---- wheels, cabin, small parts ---------------------------------------------
def wheel():
    w = D['wheel']
    R, Wd, rr, h = R_W, w['width'], w['rim'], w['width'] / 2
    seg = 30
    prof = [(rr + 0.004, -h + 0.02, 0), (rr + 0.02, -h + 0.006, 0), (rr + (R - rr) * 0.6, -h, 0), (R - 0.012, -h + 0.012, 0),
            (R, -h + 0.035, 0), (R, h - 0.035, 0), (R - 0.02, h - 0.005, 0), (rr, h - 0.01, 0)]
    parts = [kit.lathe_obj('tire', ['tire', 'tire_hi'], prof, seg)]
    parts.append(kit.lathe_obj('rim', [w.get('lip', 'rim'), 'disc', 'rim'], [
        (rr + 0.006, -h + 0.02, 0), (rr + 0.002, -h + 0.008, 0), (rr - 0.014, -h + 0.012, 0), (rr - 0.02, -h + 0.04, 1), (rr - 0.03, h - 0.05, 1), (0.05, h - 0.05, 1), (0, h - 0.05, 1)], seg))
    face = -h + w.get('dish', 0.03)
    n = w['spokes']
    for i in range(n):
        a0 = 2 * math.pi * i / n
        for (rot, r0, w0, w1) in w['arms']:
            # a tapered blade from the hub to the lip: flat face, chamfered sides
            ca, sa = math.cos(a0 + math.radians(rot[1])), math.sin(a0 + math.radians(rot[1]))
            cb, sb = math.cos(a0 + math.radians(rot[0])), math.sin(a0 + math.radians(rot[0]))
            p0, p1 = np.array([r0 * cb, r0 * sb]), np.array([(rr - 0.008) * ca, (rr - 0.008) * sa])
            d = (p1 - p0) / np.linalg.norm(p1 - p0)
            q = np.array([-d[1], d[0]])
            y0, y1 = face - 0.004, -h + 0.014
            V, F = [], []
            for (p, wd, y) in ((p0, w0, y0), ((p0 + p1) / 2, (w0 + w1) / 2, (y0 + y1) / 2 + 0.006), (p1, w1, y1)):
                for (k, dy) in ((-1.25, 0.034), (-1, 0.0), (1, 0.0), (1.25, 0.034)):
                    e = p + q * wd * k
                    V.append((e[0], y + dy, e[1]))
            for j in (0, 4):
                for k in range(3):
                    F.append((j + k, j + k + 1, j + k + 5, j + k + 4))
            me = bpy.data.meshes.new('arm')
            me.from_pydata(V, [], F)
            me.update()
            ob = kit._finish(kit.new_obj('arm', me), 'rim', False)
            if ob.data.polygons[1].normal.y > 0:
                me.flip_normals()
            parts.append(ob)
    parts.append(kit.lathe_obj('hub', ['rim', 'gloss_black'], [(0.085, face + 0.03, 0), (0.075, face - 0.004, 0), (0.04, face - 0.01, 1), (0, face - 0.01, 1)], 15))
    parts.append(cylinder('rotor', 'disc', (0, face + 0.075, 0), rr - 0.05, 0.02, 'Y', 24))
    parts.append(block('caliper', 'caliper', (-0.075, face + 0.045, rr - 0.12), (0.075, face + 0.09, rr - 0.035), 0.015, 1))
    ob = kit.join(parts, 'wheel')
    return ob


def cabin():
    c = D['cabin']
    x0, x1, yw, zf, zb = c['x0'], c['x1'], c['w'], 0.3, c['belt']
    out = [] if OPEN else [                                   # an open car has the tub instead
           block('floor', 'cabin', (x0, -yw, zf - 0.02), (x1, yw, zf)),
           block('bulk', 'cabin', (x0 - 0.03, -yw, zf), (x0, yw, zb - 0.02)),
           block('fire', 'cabin', (x1, -yw, zf), (x1 + 0.03, yw, zb - 0.06))]
    for s in () if OPEN or DOOR else (1, -1):                # a real door brings its own trim (Skin.cut_door)
        out.append(block('card', 'cabin', (x0, s * yw - 0.01, zf), (x1, s * yw + 0.01, zb - 0.03)))
    xd = c['dash']
    out.append(block('dash', 'dash', (xd - 0.22, -yw, zb - 0.2), (x1, yw, zb - 0.035), 0.05, 2))
    out.append(block('tunnel', 'dash', (x0 + 0.1, -0.1, zf), (xd, 0.1, zf + 0.22), 0.03, 1))
    for xs in c['seats']:
        for s in (1, -1):
            y = s * c.get('seatY', 0.36)
            out.append(block('cushion', 'seat', (xs - 0.1, y - 0.23, zf + 0.02), (xs + 0.42, y + 0.23, zf + 0.2), 0.05, 2))
            b = block('back', 'seat', (-0.06, y - 0.22, 0), (0.06, y + 0.22, c['back']), 0.05, 2)
            hd = block('headr', 'seat', (-0.045, y - 0.12, c['back'] - 0.02), (0.04, y + 0.12, c['back'] + 0.13), 0.035, 2)
            for o in (b, hd):
                o.rotation_euler = (0, -0.3, 0)
                o.location = (xs - 0.08, 0, zf + 0.12)
                kit.apply_xform(o)
                out.append(o)
    y = c.get('seatY', 0.36)
    ring = [(xd - 0.3 + 0.05 * math.sin(a), y + 0.17 * math.cos(a), zb - 0.08 + 0.16 * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 17)]
    out.append(tube('swheel', 'dash', ring, 0.014, 5))
    return out


def small_parts(bvh):
    out = []
    zlow = min(z for _, z in D['bottom'])
    fx = D['length'] / 2
    # flat floor between and beyond the wheels
    zf = zlow + 0.03
    for (a, b, w) in ((AX - ARCH, -AX + ARCH, 0.8), (fx - 0.2, AX + ARCH, 0.62), (-AX - ARCH, -fx + 0.2, 0.62), (AX + ARCH, AX - ARCH, 0.5), (-AX + ARCH, -AX - ARCH, 0.5)):
        out.append(block('under', 'chassis', (min(a, b), -w, zf), (max(a, b), w, zf + 0.03)))
    m = D['mirror']
    for s in (1, -1):
        hit = bvh.ray_cast((m['x'], s * 3, m['z'] - 0.05), (0, -s, 0))[0]
        if hit is None:
            raise RuntimeError('mirror: no body at its root')
        y = abs(hit.y)
        k = block('mirror', m.get('mat', 'paint'), (-0.055, 0.075, -0.055), (0.075, 0.265, 0.06), 0.045, 3)
        for v in k.data.vertices:                            # tapered, swept shell
            t = (v.co.y - 0.075) / 0.19
            v.co.x = v.co.x * (1 - 0.25 * t) - 0.05 * t
            v.co.z = v.co.z * (1 - 0.22 * t) + 0.012 * t
        gl = block('mglass', 'mirror_glass', (-0.115, 0.1, -0.035), (-0.075, 0.24, 0.045), 0.012, 1)
        st = block('mstalk', 'gloss_black', (-0.03, -0.05, -0.05), (0.035, 0.12, -0.028), 0.008, 1)
        reach = min(1.0, (m['tip'] - y) / 0.265)             # the mirrors stay inside the width the game allows
        for o in (k, gl, st):
            for v in o.data.vertices:
                v.co.y *= reach
            if s < 0:
                for v in o.data.vertices:
                    v.co.y *= -1
                o.data.flip_normals()
            for v in o.data.vertices:
                v.co.x += m['x']; v.co.y += s * y; v.co.z += m['z']
            out.append(o)
    for (x, z) in D.get('handles', ()):
        for s in (1, -1):
            hit = bvh.ray_cast((x, s * 3, z), (0, -s, 0))[0]
            out.append(block('handle', D.get('handleMat', 'paint'), (x - 0.085, hit.y - 0.014, z - 0.012), (x + 0.085, hit.y + 0.014, z + 0.012), 0.009, 1))
    for (y, z, r) in D.get('tips', ()):
        for s in (1, -1):
            hit = bvh.ray_cast((-6, s * y, z), (1, 0, 0))[0]
            x = max(hit.x if hit else -fx, -fx + 0.0)
            o = kit.lathe_obj('tip', ['alu', 'black'], [(r, 0.1, 0), (r, -0.0, 0), (r - 0.009, -0.004, 0), (r - 0.012, 0.05, 1), (0, 0.05, 1)], 16)
            for v in o.data.vertices:
                X, Y, Z = v.co
                v.co = (x + D.get('tipIn', 0.01) + Y, s * y + X, z + Z)
            o.data.flip_normals()
            out.append(o)
    for b in D.get('blocks', ()):
        mir = (1, -1) if b.get('mirror') else (1,)
        for s in mir:
            lo, hi = list(b['lo']), list(b['hi'])
            if s < 0:
                lo[1], hi[1] = -b['hi'][1], -b['lo'][1]
            out.append(block(b['name'], b['mat'], lo, hi, b.get('bev', 0.01), 2))
    for w in D.get('wings', ()):                              # ribbons with thickness across the car
        out.append(ribbon(**w))
    return out


def ribbon(name, mat, line, chord, th, rise=0.0, sit=None):
    """An aero blade: line [(x, y, z)] from the centre outward, chord along x."""
    L = CubicSpline(np.arange(len(line)), np.array(line, float))
    P = L(np.linspace(0, len(line) - 1, 13))
    if sit is not None:                                      # seated on the deck, blended down at its ends
        P[:, 2] = Hz(P[:, 0], P[:, 1]) + sit * (1 - sm(0.8, 1.0, np.linspace(0, 1, 13)) * 0.8)
    P = np.concatenate([(P * [1, -1, 1])[:0:-1], P])
    sec = [(0.5, 0.0), (0.2, 0.5), (-0.5, 0.2), (-0.5, -0.2), (0.2, -0.45)]
    V = [(p[0] + a * chord, p[1], p[2] + b * th - a * rise) for p in P for a, b in sec]
    k, n = len(sec), len(P)
    F = [(i * k + j, i * k + (j + 1) % k, (i + 1) * k + (j + 1) % k, (i + 1) * k + j) for i in range(n - 1) for j in range(k)]
    F += [tuple(range(k)), tuple(range((n - 1) * k, n * k))[::-1]]
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    ob = kit.new_obj(name, me)
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return kit._finish(ob, mat, False)


def bake(objs, rays=40, reach=0.35):
    """Contact shading from ray casts per vertex (deterministic, no render)."""
    P, T, k = [], [], 0
    for o in objs:
        mw = o.matrix_world
        P += [mw @ v.co for v in o.data.vertices]
        T += [tuple(i + k for i in p.vertices) for p in o.data.polygons]
        k += len(o.data.vertices)
    bvh = BVHTree.FromPolygons(P, T)
    g = (1 + 5 ** 0.5) / 2
    dirs = []
    for i in range(rays):                                    # cosine-weighted hemisphere
        r, a = math.sqrt((i + 0.5) / rays), 2 * math.pi * i / g
        dirs.append((r * math.cos(a), r * math.sin(a), math.sqrt(1 - r * r)))
    for o in objs:
        me = o.data
        ao = me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT') if 'ao' not in me.color_attributes else me.color_attributes['ao']
        acc = [Vector() for _ in me.vertices]
        cn = me.corner_normals
        for l in me.loops:
            acc[l.vertex_index] += cn[l.index].vector
        mats = [m.name.split('.')[0] for m in me.materials]
        paint = {v for p in me.polygons if mats[p.material_index] in ('paint', 'stripe') for v in p.vertices}
        for i, v in enumerate(me.vertices):
            n = acc[i].normalized() if acc[i].length > 1e-6 else Vector((0, 0, 1))
            t = n.orthogonal().normalized(); b = n.cross(t)
            org = o.matrix_world @ v.co + n * 0.006
            h = 0.0
            for d in dirs:
                hit = bvh.ray_cast(org, t * d[0] + b * d[1] + n * d[2], reach)
                if hit[0] is not None:
                    h += 1 - hit[3] / reach
            a = 1 - h / rays
            if i in paint:
                a = (0.7 + 0.3 * a - 0.4) / 0.6              # paint stays clean: a hint of contact only
            ao.data[i].color = (a, a, a, 1)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.K._mats.clear()
    build_skin()
    lamp_m = ['head', 'tail', 'amber']
    doors = {}
    if DOOR:
        seam = lambda i: flow(D['seams'][i][2], 0.02)        # (x, z) along the shut line
        line = lambda q: (lambda z, f=PchipInterpolator(q[np.argsort(q[:, 1]), 1], q[np.argsort(q[:, 1]), 0]), lo=q[:, 1].min(), hi=q[:, 1].max(): f(np.clip(z, lo, hi)))
        xf, xr = line(seam(DOOR['front'])), line(seam(DOOR['rear']))
        cb = D['cabin']
        SK.cut_door(DOOR, xf, xr, cb['w'] - 0.01, 0.3, cb['x0'])
        body = SK.object('body', drop=['glass'] + lamp_m, door=False)
        doors = {'L': [SK.object('doorL', drop=['glass'] + lamp_m, door=True, side=1)],
                 'R': [SK.object('doorR', drop=['glass'] + lamp_m, door=True, side=-1)]}
        dglass = {'L': SK.object('doorGlassL', only=['glass'], door=True, side=1),
                  'R': SK.object('doorGlassR', only=['glass'], door=True, side=-1)}
        glass = SK.object('glass', only=['glass'], door=False)
    else:
        body = SK.object('body', drop=['glass'] + lamp_m)
        dglass = {}
        glass = SK.object('glass', only=['glass'])
    lamps = SK.object('lamps', only=lamp_m)
    # body and glass together: a mirror root may sit on the side window
    P, F = [], []
    for o in [body, glass] + [o for k in doors for o in doors[k]] + list(dglass.values()):
        F += [tuple(i + len(P) for i in q.vertices) for q in o.data.polygons]
        P += [v.co.copy() for v in o.data.vertices]
    bvh = BVHTree.FromPolygons(P, F)
    small = small_parts(bvh)
    if DOOR:                                                  # what stands on the door goes with it (the mirror)
        xa, xb = float(xr(9.0)), float(xf(9.0))
        for o in list(small):
            c = sum((o.matrix_world @ Vector(b) for b in o.bound_box), Vector()) / 8
            if o.name.split('.')[0] in DOOR.get('carry', ('mirror',)) and xa < c.x < xb:
                small.remove(o)
                doors['L' if c.y > 0 else 'R'].append(o)
    if DOOR:                                                  # the inside of each door: what a hand finds there
        yp, xa, xb = D['cabin']['w'] - 0.01, float(xr(9.0)), D['cabin']['dash'] - 0.22
        for side, sgn in (('L', 1), ('R', -1)):
            dz = DOOR.get('trimUp', 0.0)                      # a taller belt line carries the trim higher
            def trim(name, mat, x0, x1, depth, z0, z1, bev, up=dz):
                ya, yb = sorted((sgn * (yp - depth), sgn * yp))
                doors[side].append(block(name, mat, (x0, ya, z0 + up), (x1, yb, z1 + up), bev, 2))
            trim('dpad', 'seat', xa + 0.04, xb - 0.02, 0.028, 0.63, 0.765, 0.02)       # the padded top roll
            trim('darm', 'seat', xa + 0.06, xb - 0.10, 0.075, 0.50, 0.56, 0.022)       # the armrest
            trim('dpull', 'chrome', xb - 0.30, xb - 0.14, 0.085, 0.562, 0.578, 0.006)  # the pull, on the armrest
            trim('dlever', 'chrome', xb - 0.09, xb - 0.03, 0.04, 0.655, 0.685, 0.008)  # the release lever
            trim('dbin', 'dash', xa + 0.08, xb + 0.30, 0.035, 0.33, 0.43, 0.015, 0.0)   # the map pocket
    rest = [body] + cabin() + small
    main.doors, main.dglass = doors, dglass
    w = wheel()
    corners = []
    for x in (AX, -AX):
        for s in (1, -1):
            c = w.copy()
            c.location = (x, s * D['wheel']['track'], R_W)
            c.rotation_euler = (0, 0, math.pi) if s > 0 else (0, 0, 0)
            bpy.context.scene.collection.objects.link(c)
            corners.append(c)
    bpy.context.view_layer.update()
    return body, glass, lamps, rest, w, corners


if __name__ == '__main__':
    body, glass, lamps, rest, whl, corners = main()
    ext = lambda obs: np.array([tuple(o.matrix_world @ v.co) for o in obs for v in o.data.vertices])
    allp, bp = ext(rest + [glass, lamps] + corners), ext([body])
    tri = lambda obs: sum(len(p.vertices) - 2 for o in obs for p in o.data.polygons)
    T = {'body': tri(rest), 'glass': tri([glass]), 'lamps': tri([lamps]), 'wheel': tri([whl])}
    rep = {'length': np.ptp(allp[:, 0]), 'width': np.ptp(allp[:, 1]), 'height': allp[:, 2].max(), 'wheelbase': 2 * AX, 'wheelRadius': R_W,
           'bodyLength': np.ptp(bp[:, 0]), 'bodyWidth': np.ptp(bp[:, 1]), 'ground': allp[:, 2].min(), 'xmin': bp[:, 0].min(), 'xmax': bp[:, 0].max()}
    rep = {k: round(float(v), 3) for k, v in rep.items()}
    rep.update(triangles=T, trianglesNearAssembled=T['body'] + T['glass'] + T['lamps'] + 4 * T['wheel'], skin=tri([body]))
    print(json.dumps(rep))
    if '--out' in sys.argv:
        dst = sys.argv[sys.argv.index('--out') + 1]
        dl = getattr(main, 'doors', {})
        dg = getattr(main, 'dglass', {})
        bake(rest + [glass, lamps] + [o for k in dl for o in dl[k]] + list(dg.values()))   # with the doors shut, as the car stands
        bake([whl])
        for o in corners:
            o.hide_set(True)
        parts = {'body': rest, 'glass': [glass], 'lamps': [lamps], 'wheel': [whl]}
        if dl:
            parts.update(doorL=dl['L'], doorR=dl['R'], doorGlassL=[dg['L']], doorGlassR=[dg['R']])
        kit.export(parts, dst)
        model = json.load(open(dst))
        if dl:
            # the hinge line of each door, game frame (x forward, z to the right; the built left half is z < 0):
            # at its front edge, on the skin
            pl = np.array(model['doorL']['position']).reshape(-1, 3)
            hx = float(pl[:, 0].max())
            hz = float(np.abs(pl[pl[:, 0] > hx - 0.08][:, 2]).max())
            model['doors'] = {'L': [round(hx, 4), round(-hz, 4)], 'R': [round(hx, 4), round(hz, 4)]}
            rep['triangles'].update(doorL=tri(dl['L']), doorR=tri(dl['R']))
        model['glassOpacity'] = D.get('glassOpacity', 0.78)
        json.dump(model, open(dst, 'w'))
        json.dump(rep, open(os.path.splitext(dst)[0] + '.measure.json', 'w'), indent=1)
    if '--studio' in sys.argv:
        whl.hide_render = True
        for m in bpy.data.materials:
            if m.name.split('.')[0] == 'paint':
                b = m.node_tree.nodes['Principled BSDF']
                b.inputs['Base Color'].default_value = tuple(json.loads(os.environ.get('PAINT', '[0.62,0.05,0.03]'))) + (1,)
                b.inputs['Roughness'].default_value, b.inputs['Coat Weight'].default_value = 0.35, 1.0
        views = {'nose': (3.6, -1.6, 1.3), 'hip': (-3.4, -2.6, 1.3), 'f3q': (5.4, -4.4, 1.7), 'r3q': (-5.4, -4.4, 1.8), 'side': (0, -8.4, 1.0), 'front': (7.5, 0, 1.2), 'rear': (-7.5, 0, 1.3), 'top': (0.3, -4.5, 7)}
        want = os.environ.get('VIEWS', 'f3q,r3q,side,front').split(',')
        kit.studio_render(sys.argv[sys.argv.index('--studio') + 1], [(k, views[k]) for k in want], target=(0, 0, 0.55), samples=int(os.environ.get('SAMPLES', '10')))
