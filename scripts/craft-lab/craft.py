"""Procedural boats, aircraft and bikes for the Asset Lab (craft.mjs runs it).

  python3 craft.py OUT_DIR PRESET_JSON

X forward, Y up, Z to the side (starboard +), metres, symmetric about z = 0.
The preset names a category template and its proportions (dims: length,
beam/span, height). Writes OUT_DIR/candidate.json (parts body, glass, lamps
with position, normal, color, cls like the car generator) and qa.json.
Material classes (src/render/vehiclemats.js CLS): 0 paint, 2 trim, 3 chrome,
4 glass, 5 rubber, 6 alloy, 8 lamp.
"""
import sys, math, json
from pathlib import Path
import numpy as np

out = Path(sys.argv[1]); cfg = json.loads(Path(sys.argv[2]).read_text())
cat = cfg['category']; L, B, H = cfg['dims']; P = cfg.get('shape', {})
paint, trim, chrome, glass, rubber, alloy = (0, [1, 1, 1]), (2, cfg.get('trim', [.03, .035, .045])), (3, [.75, .76, .8]), (4, [.04, .07, .09]), (5, [.02, .02, .025]), (6, [.6, .62, .66])
white, accent, wood = (2, [.85, .86, .88]), (2, cfg.get('accent', [.1, .55, .6])), (2, [.42, .26, .14])
light, tail = (8, [1, .97, .9]), (8, [.8, .05, .03])
model = {k: {a: [] for a in ('position', 'normal', 'color', 'cls')} for k in ('body', 'glass', 'lamps')}

def unit(a):
    return a / np.maximum(np.linalg.norm(a, axis=-1, keepdims=True), 1e-10)

def grid(rows, mat, flip=False, dst='body'):
    """A quad grid (rows x cols of points) with smooth normals, as triangles."""
    a = np.asarray(rows, float)
    if a.shape[0] < 2 or a.shape[1] < 2: return
    nrm = unit(np.cross(np.gradient(a, axis=1), np.gradient(a, axis=0)))
    # Orientation without bookkeeping: a closed or curved surface faces away
    # from its own centre; a flat or open panel (deck, glass, wing skin, plate)
    # is written with both windings, so no face is ever culled from outside.
    ctr = a.reshape(-1, 3).mean(0); rel = a - ctr
    spread = float(np.linalg.norm(rel, axis=-1).mean()) or 1.
    out = float((nrm * rel).sum(-1).mean())
    if out < -.15 * spread: nrm = -nrm; flip = True
    elif out > .15 * spread: flip = False
    sides = [False, True] if abs(out) <= .15 * spread else [flip]
    part = model[dst]
    for back in sides:
        nn = -nrm if back and len(sides) == 2 else nrm
        f = back if len(sides) == 2 else flip
        for i in range(a.shape[0] - 1):
            for j in range(a.shape[1] - 1):
                q = [(i, j), (i + 1, j), (i + 1, j + 1), (i, j + 1)]
                for t in ((0, 1, 2), (0, 2, 3)):
                    ids = [q[k] for k in (t[::-1] if not f else t)]
                    for (r, c) in ids:
                        part['position'] += a[r, c].tolist(); part['normal'] += nn[r, c].tolist()
                        part['color'] += list(mat[1]); part['cls'].append(mat[0])

def mirror(fn, mat, dst='body'):
    """Build the starboard half with fn(side) and its mirror."""
    for s in (1, -1): grid(fn(s), mat, s < 0, dst)

def loft(xs, sec, mat, dst='body', n=16, flip=False):
    """Closed loft along x: sec(x, a) gives the (y, z) of the section at angle a."""
    ang = np.linspace(0, math.tau, n + 1)
    grid([[[x, *sec(x, a)] for a in ang] for x in xs], mat, flip, dst)

def box(c, size, mat, dst='body'):
    x, y, z = c; dx, dy, dz = [v / 2 for v in size]
    for ax in range(3):
        for s in (-1, 1):
            u, v = [k for k in range(3) if k != ax]
            rows = []
            for a in (-1, 1):
                row = []
                for b in (-1, 1):
                    p = [0, 0, 0]; p[ax] = s * [dx, dy, dz][ax]; p[u] = a * [dx, dy, dz][u]; p[v] = b * [dx, dy, dz][v]
                    row.append([x + p[0], y + p[1], z + p[2]])
                rows.append(row)
            flip = (s < 0) != (ax == 1)
            grid(rows, mat, flip, dst)

def tube(a, b, r, mat, n=8, dst='body'):
    a, b = np.array(a, float), np.array(b, float); d = unit(b - a)
    u = unit(np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0])); v = np.cross(d, u)
    ring = lambda c: [(c + r * (math.cos(t) * u + math.sin(t) * v)).tolist() for t in np.linspace(0, math.tau, n + 1)]
    grid([ring(a), ring(b)], mat, True, dst)

def sweep(path, radius, mat, n=12, dst='body', squash=1.):
    """Tube along a polyline with smooth joints: radius(t) for t in [0, 1]; squash < 1 flattens it vertically."""
    path = np.array(path, float); rings = []
    for i, c in enumerate(path):
        d = unit(path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        u = unit(np.cross(d, [0, 1, 0] if abs(d[1]) < .9 else [1, 0, 0])); v = np.cross(d, u)
        r = radius(i / (len(path) - 1)) if callable(radius) else radius
        ring = [c + r * (math.cos(t) * u + math.sin(t) * v) for t in np.linspace(0, math.tau, n + 1)]
        rings.append([[q[0], c[1] + (q[1] - c[1]) * squash, q[2]] for q in ring])
    grid(rings, mat, True, dst)

def lathe(x0, x1, prof, mat, axis_y=0, n=14, dst='body', z=0):
    """Round body along x (engine nacelle, funnel lying down, wheel hub): prof(t) -> radius."""
    loft(np.linspace(x0, x1, 9), lambda x, a, t0=x0, t1=x1: (axis_y + prof((x - t0) / (t1 - t0)) * math.sin(a), z + prof((x - t0) / (t1 - t0)) * math.cos(a)), mat, dst, n)

def ramp(t): return max(0., min(1., t))

# ---------------------------------------------------------------- watercraft
def hull(len_, beam, depth, dead=.18, bow=.32, sheer=.0, freeboard=None, transom=.82, mat=paint, boot=None, stern=0.):
    """Planing / displacement hull: V bottom with deadrise, flared sides, a fine bow and a flat transom."""
    xs = np.linspace(-len_ / 2, len_ / 2, 25)
    def half(x):
        t = (x + len_ / 2) / len_
        w = beam / 2 * (transom + (1 - transom) * math.sin(min(1, t / .55) * math.pi / 2))
        if t > 1 - bow: w *= math.cos((t - 1 + bow) / bow * math.pi / 2) ** .8
        if stern and t < .18: w *= 1 - stern * (1 - t / .18) ** 2  # rounded, tapered stern
        return max(w, .01)
    def deckY(x): return depth + sheer * ((x / (len_ / 2)) ** 2)
    def keel(x):
        t = (x + len_ / 2) / len_
        return .0 + depth * .55 * ramp((t - (1 - bow)) / bow) ** 2
    def side(s):
        rows = []
        for x in xs:
            w, k, d = half(x), keel(x), deckY(x)
            chine = k + (d - k) * .28
            rows.append([[x, k, 0], [x, k + w * dead, s * w * .82], [x, chine, s * w], [x, d, s * w * 1.02]])
        return np.transpose(np.array(rows), (1, 0, 2))
    mirror(side, mat)
    if boot:  # boot stripe at the chine
        mirror(lambda s: [[[x, keel(x) + (deckY(x) - keel(x)) * .3, s * half(x) * 1.005] for x in xs], [[x, keel(x) + (deckY(x) - keel(x)) * .38, s * half(x) * 1.008] for x in xs]], boot)
    # Transom and deck.
    x0 = xs[0]
    grid([[[x0, keel(x0), 0], [x0, keel(x0), 0]], [[x0, deckY(x0), -half(x0)], [x0, deckY(x0), half(x0)]]], mat, True)
    return half, deckY

def rails(half, deckY, x0, x1, h, mat=chrome, inset=.06):
    for s in (1, -1):
        pts = [[x, deckY(x) + h, s * (half(x) - inset)] for x in np.linspace(x0, x1, 9)]
        for a, b in zip(pts, pts[1:]): tube(a, b, .018, mat, 6)
        for p in pts[::2]: tube([p[0], deckY(p[0]), p[2]], p, .012, mat, 5)

def deck(half, deckY, x0, x1, mat, lift=.0):
    xs = np.linspace(x0, x1, 17)
    grid([[[x, deckY(x) + lift, -half(x) * .99] for x in xs], [[x, deckY(x) + lift, half(x) * .99] for x in xs]], mat, True)

def cabin(x0, x1, y0, h, w0, w1, rake=.4, mat=white, win=True):
    """A superstructure block with a raked front, glazed band around it."""
    def sec(x, a):
        t = (x - x0) / (x1 - x0); w = w0 + (w1 - w0) * t
        top = y0 + h * (1 - ramp((t - (1 - rake * .4)) / (rake * .4)) * .55)
        c, s = math.cos(a), math.sin(a)
        e = .25
        return (y0 + (top - y0) * (.5 + .5 * math.copysign(abs(s) ** e, s)), w * math.copysign(abs(c) ** e, c))
    loft(np.linspace(x0, x1, 9), sec, mat, n=20)
    if win:
        for s in (1, -1):
            yb, yt = y0 + h * .48, y0 + h * .78
            xs = np.linspace(x0 + .1 * (x1 - x0), x1 - .12 * (x1 - x0), 7)
            grid([[[x, yb, s * ((w0 + (w1 - w0) * (x - x0) / (x1 - x0)) + .012)] for x in xs], [[x, yt, s * ((w0 + (w1 - w0) * (x - x0) / (x1 - x0)) + .012)] for x in xs]], glass, s < 0, 'glass')

def watercraft():
    k = cfg['template']
    if k == 'jetski':
        # Rounded, tapered stern with a dark boarding step (not a flat square transom).
        half, dY = hull(L, B, H * .45, dead=.3, bow=.4, transom=.62, mat=(2, [.16, .17, .19]), stern=.5)
        deck(half, dY, -L * .32, L / 2 * .7, paint)
        deck(half, lambda x: dY(x) - .07, -L / 2, -L * .32, (2, [.06, .06, .07]))
        mirror(lambda s: [[[x, dY(x) - .07, s * half(x) * .99] for x in np.linspace(-L / 2, -L * .32, 7)], [[x, dY(x), s * half(x) * .99] for x in np.linspace(-L / 2, -L * .32, 7)]], paint)
        grid([[[-L * .32, dY(0) - .07, -half(-L * .32) * .99], [-L * .32, dY(0) - .07, half(-L * .32) * .99]], [[-L * .32, dY(0), -half(-L * .32) * .99], [-L * .32, dY(0), half(-L * .32) * .99]]], paint, True)
        loft(np.linspace(-L * .35, L * .1, 9), lambda x, a: (H * .45 + .16 + .1 * math.sin(a), .17 * math.cos(a)), (2, [.05, .05, .06]), n=12)  # seat
        loft(np.linspace(L * .05, L * .38, 9), lambda x, a: (H * .45 + .1 + (.25 - (x - L * .05) * .3) * max(0, math.sin(a)), B * .32 * math.cos(a)), paint, n=14)  # cowl
        tube([L * .22, H * .45 + .38, -.32], [L * .22, H * .45 + .38, .32], .022, trim)
        box([L * .4, H * .45 + .1, 0], [.06, .05, .3], light, 'lamps')
        return
    if k in ('cruise', 'cargo'):
        half, dY = hull(L, B, H * (.32 if k == 'cruise' else .3), dead=.05, bow=.18, transom=.9, mat=white if k == 'cruise' else paint, boot=(2, [.55, .08, .06]))
        deck(half, dY, -L / 2, L / 2, (2, [.5, .48, .45]))
        d0 = H * (.32 if k == 'cruise' else .3)
        if k == 'cruise':
            levels = int(P.get('decks', 6))
            for i in range(levels):
                f = 1 - i * .07
                cabin(-L * .42 * f, L * .3 * f, d0 + i * H * .07, H * .07, B * .47 * f, B * .4 * f, rake=.25, mat=white)
                for s in (1, -1):  # balcony rail bands
                    tube([-L * .4 * f, d0 + i * H * .07 + H * .02, s * B * .475 * f], [L * .28 * f, d0 + i * H * .07 + H * .02, s * B * .405 * f], .03, chrome, 5)
            for s in (1, -1):  # lifeboats on davits along the promenade
                for x in np.linspace(-L * .25, L * .15, int(P.get('lifeboats', 6))):
                    loft(np.linspace(x - L * .025, x + L * .025, 5), lambda xx, a, x=x, s=s: (d0 + H * .09 + .5 * math.sin(a), s * B * .52 + .6 * math.cos(a)), (2, [1, .55, .1]), n=10)
            for fx in P.get('funnels', [-.22]):
                loft(np.linspace(L * fx - L * .04, L * fx + L * .04, 7), lambda x, a: (d0 + levels * H * .07 + H * .1 * (.5 + .5 * math.sin(a)), B * .12 * math.cos(a)), (2, cfg.get('accent', [.1, .55, .6])), n=14)
        else:
            cabin(-L * .46, -L * .36, d0, H * .45, B * .45, B * .42, rake=.1, mat=white)
            rows, cols = int(P.get('rows', 10)), int(P.get('stacks', 3))
            for i in range(rows):
                for j in range(cols):
                    for kz in range(4):
                        col = [[.7, .2, .15], [.15, .35, .6], [.85, .6, .15], [.2, .5, .3]][(i * 7 + j * 3 + kz) % 4]
                        box([-L * .3 + i * L * .07, d0 + .5 + j * 2.6, (kz - 1.5) * B * .21], [L * .065, 2.5, B * .2], (2, col))
            box([L * .4, d0 + 2, 0], [L * .02, 4, B * .7], paint)
        box([L * .5, d0 + 1, 0], [.4, .4, .6], light, 'lamps')
        return
    # Runabout, fisher, yacht, dinghy: hull, deck, cockpit or cabin, glass, rails.
    dead = {'runabout': .28, 'fisher': .2, 'yacht': .16, 'dinghy': .08}[k]
    d = H * {'runabout': .42, 'fisher': .45, 'yacht': .38, 'dinghy': .36}[k]
    half, dY = hull(L, B, d, dead=dead, bow={'dinghy': .25}.get(k, .32), transom={'dinghy': .95}.get(k, .82), sheer=P.get('sheer', .08), boot=accent if k != 'dinghy' else None,
                    mat=paint if k != 'dinghy' else (2, [.18, .19, .2]))
    if k == 'dinghy':  # a grey floor sunk between the tubes
        deck(half, lambda x: dY(x) * .7, -L / 2, L / 2, (2, [.32, .33, .35]), .002)
    else:
        deck(half, dY, -L / 2, L / 2, wood if k in ('runabout', 'yacht') else white, .002)
    if k == 'runabout':
        x0 = L * .05
        loft(np.linspace(x0 - .05, x0 + .06, 3), lambda x, a: (d + .28 + .26 * math.sin(a) * 0, B * .4 * math.cos(a)), glass, 'glass', 16)
        grid([[[x0, d, -B * .4], [x0, d, B * .4]], [[x0 - .28, d + .42, -B * .36], [x0 - .28, d + .42, B * .36]]], glass, False, 'glass')
        for x in (-L * .1, -L * .25): box([x, d + .25, 0], [.5, .45, B * .7], (2, cfg.get('seat', [.92, .9, .84])))
        rails(half, dY, L * .15, L * .45, .25)
    elif k == 'fisher':
        cabin(-L * .05, L * .2, d, H * .5, B * .4, B * .36, rake=.5, mat=white)
        box([L * .07, d + H * .5 + .05, 0], [L * .28, .06, B * .7], white)  # hardtop
        tube([L * .0, d + H * .55, 0], [L * .0, d + H * .95, 0], .03, chrome)  # radar mast
        for s in (1, -1): tube([-L * .35, d + .3, s * B * .3], [-L * .2, d + 2.4, s * B * .05], .025, chrome)  # outriggers
        rails(half, dY, L * .22, L * .47, .3)
    elif k == 'yacht':
        cabin(-L * .3, L * .25, d, H * .32, B * .45, B * .38, rake=.6, mat=white)
        cabin(-L * .2, L * .1, d + H * .32, H * .22, B * .36, B * .3, rake=.7, mat=white)
        box([-L * .05, d + H * .56, 0], [L * .2, .08, B * .55], white)
        rails(half, dY, -L * .45, L * .45, .55)
    else:  # dinghy: one inflatable tube runs down each side and wraps round the bow
        tr = min(.26, B * .16)
        xs = np.linspace(-L / 2 + tr * .4, L / 2 - tr * 1.6, 12)
        side = lambda s: [[x, d + tr * .3, s * (half(x) - tr * .2)] for x in xs]
        xb, wb = xs[-1], half(xs[-1]) - tr * .2
        # Port stern to bow, round the bow, starboard bow to stern.
        pts = side(-1) + [[xb + wb * .9 * math.sin(a), d + tr * .3, -wb * math.cos(a)] for a in np.linspace(.3, math.pi - .3, 9)] + side(1)[::-1]
        sweep(pts, lambda t: tr * (1 - .25 * (abs(t - .5) * 2) ** 6), paint, n=14)
        box([-L * .02, d + .02, 0], [.28, .05, B * .62], white)  # thwart seat
        box([-L * .4, d + .1, 0], [.3, .5, .3], (2, [.1, .1, .12]))
    box([L * .48, d + .05, 0], [.04, .06, .12], light, 'lamps')
    for s in (1, -1): box([-L * .48, d + .06, s * B * .35], [.03, .05, .08], tail, 'lamps')

# ------------------------------------------------------------------ aircraft
def fuselage(len_, r, nose=.18, tail=.3, up=.0, mat=paint, n=20):
    def sec(x, a):
        t = (x + len_ / 2) / len_
        k = math.sin(min(1, t / tail) * math.pi / 2) ** .7 if t < tail else 1
        if t > 1 - nose: k *= math.cos((t - 1 + nose) / nose * math.pi / 2) ** .55
        rr = max(r * k, .02)
        yc = up * (1 - min(1, t / tail)) ** 2
        return (r + yc + rr * math.sin(a) * 1.05, rr * math.cos(a))
    loft(np.linspace(-len_ / 2, len_ / 2, 27), sec, mat, n=n)

def wing(x, y, span, root, tip, sweep, dihedral=.03, thick=.12, mat=paint, z0=0, vertical=False):
    """One airfoil panel each side (or one fin when vertical)."""
    def section(t, side):
        c = root + (tip - root) * t; xl = x - sweep * t
        zz = z0 + side * span * t
        yy = y + dihedral * span * t
        pts = []
        for u in np.linspace(0, 1, 9):
            xx = xl - c * u; th = thick * c * 4 * u * (1 - u) * .6
            pts.append((xx, th))
        top = [[px, yy + th, zz] if not vertical else [px, y + span * t, z0 + th] for px, th in pts]
        bot = [[px, yy - th * .5, zz] if not vertical else [px, y + span * t, z0 - th] for px, th in pts]
        return top, bot
    for side in ((1,) if vertical else (1, -1)):
        ts = np.linspace(0, 1, 7)
        tops = [section(t, side)[0] for t in ts]; bots = [section(t, side)[1] for t in ts]
        grid(tops, mat, side < 0 if not vertical else False)
        grid(bots, mat, side > 0 if not vertical else True)

def aircraft():
    k = cfg['template']
    if k == 'heli':
        r = H * .3
        loft(np.linspace(-L * .05, L * .3, 15), lambda x, a: (r * 1.2 + r * (1.1 - ((x - L * .12) / (L * .2)) ** 2 * .5) * math.sin(a), B * .32 * (1 - ((x - L * .12) / (L * .22)) ** 4 * .3) * math.cos(a)), paint, n=20)
        loft(np.linspace(L * .12, L * .32, 9), lambda x, a: (r * 1.35 + r * .9 * max(-.2, math.sin(a)), B * .31 * math.cos(a) * 1.02), glass, 'glass', 18)
        # Tail boom: rooted in the cabin's back and tapering to the fin.
        def boom(x, a):
            t = (x + L * .5) / (L * .42)  # 0 at the tail, 1 at the root
            ry = .11 + r * .42 * t ** 1.6; rz = .1 + B * .13 * t ** 1.6
            return (r * (1.65 - .25 * t) + ry * math.sin(a), rz * math.cos(a))
        loft(np.linspace(-L * .5, -L * .08, 11), boom, paint, n=12)
        wing(-L * .44, r * 1.6, H * .3, .5, .35, .2, mat=paint, vertical=True)
        wing(-L * .38, r * 1.5, B * .25, .35, .25, .05, mat=paint)
        for s in (1, -1):  # skids
            tube([-L * .05, .05, s * B * .4], [L * .28, .05, s * B * .4], .035, trim)
            for x in (0, L * .2): tube([x, .05, s * B * .4], [x, r * .9, s * B * .2], .03, trim)
        box([0, r * 2.35, 0], [.5, .2, .4], trim)  # mast fairing (the rotor comes from the game rig)
        box([L * .3, r * .9, 0], [.06, .06, .14], light, 'lamps')
        return
    # A light plane's fuselage is slim (about 1.2 m across on a 10 m span).
    r = B * {'prop': .056, 'jet': .07, 'airliner': .06}[k] if 'r' not in P else P['r']
    r = min(r, H * .32)
    fuselage(L, r, nose={'prop': .16, 'jet': .22, 'airliner': .14}[k], tail=.3, up=r * .3)
    # Canopy or cockpit glazing near the nose.
    cx = L * (.28 if k == 'prop' else .38)
    loft(np.linspace(cx - L * .1, cx + L * .03, 7), lambda x, a: (r * 1.75 + r * .5 * max(0, math.sin(a)) * (1 - abs((x - cx + L * .035) / (L * .07)) ** 2), r * .62 * math.cos(a)), glass, 'glass', 14)
    if k != 'prop':  # cabin windows
        for s in (1, -1):
            xs = np.linspace(-L * .25, L * .25, 9)
            grid([[[x, r * 1.25, s * r * 1.01] for x in xs], [[x, r * 1.45, s * r * 1.01] for x in xs]], glass, s < 0, 'glass')
    low = k != 'prop'
    wy = r * (.55 if low else 1.85)
    span = B / 2
    # A light plane's wing is broad and thick (about 15% of chord), not a blade.
    wing(L * (.08 if k == 'prop' else .02), wy, span, L * (.16 if k == 'prop' else .2), L * (.12 if k == 'prop' else .07), L * (.02 if k == 'prop' else .12), dihedral=.04 if low else .01, thick=.32 if k == 'prop' else .12, mat=paint)
    wing(-L * .38, r * 1.5, span * .38, L * .1, L * .05, L * .05, mat=paint)
    wing(-L * .36, r * 1.8, H - r * 1.8, L * .16, L * .08, L * .1, mat=paint, vertical=True)
    if k == 'prop':
        lathe(L * .47, L * .5, lambda t: r * .35 * (1 - t * .8), chrome, axis_y=r * 1.05)  # spinner (the painted nose is the cowling)
        for s in (1, -1): tube([L * .1, wy, s * span * .3], [L * .05, .1, s * span * .3], .02, trim)
    elif k == 'jet':
        for s in (1, -1): lathe(-L * .3, -L * .12, lambda t: r * .45 * (1 - .25 * t), white, axis_y=r * 1.5, z=s * r * 1.35)
    else:
        for s in (1, -1):
            lathe(-L * .02, L * .14, lambda t: r * .42 * (1 - .2 * t), white, axis_y=wy - r * .45, z=s * span * .35)
    for s in (1, -1): box([L * .02 - L * .12, wy, s * span * .98], [.06, .05, .06], (8, [1, .08, .05] if s < 0 else [.1, 1, .2]), 'lamps')
    box([L * .5 - .1, r * 1.1, 0], [.05, .05, .1], light, 'lamps')

# -------------------------------------------------------------------- bikes
def bike():
    k = cfg['template']; wr = cfg.get('wheel', .32 if k == 'motorcycle' else .22); wb = L - 2 * wr
    # (The wheels stay the game's own spinning ones: the body is frame, tank, seat and lamps.)
    ty = wr
    if k == 'motorcycle':
        tube([wb / 2, ty, 0], [wb * .22, ty + .55, 0], .035, chrome)  # forks
        tube([wb * .22, ty + .55, 0], [-wb * .2, ty + .35, 0], .04, (2, [.08, .08, .09]))  # frame spine
        tube([-wb * .2, ty + .35, 0], [-wb / 2, ty, 0], .035, (2, [.08, .08, .09]))  # swingarm
        loft(np.linspace(-.02, wb * .25, 9), lambda x, a: (ty + .52 + .11 * math.sin(a) * (1 - (x / (wb * .3)) ** 2 * .3), .16 * math.cos(a)), paint, n=14)  # tank
        loft(np.linspace(-wb * .38, -.02, 7), lambda x, a: (ty + .5 + .05 * math.sin(a), .13 * math.cos(a)), (2, [.04, .035, .03]), n=10)  # seat
        loft(np.linspace(-wb * .1, wb * .12, 7), lambda x, a: (ty + .12 + .14 * math.sin(a), .12 * math.cos(a)), chrome, n=12)  # engine
        tube([-wb * .05, ty - .05, .12], [-wb * .55, ty + .05, .14], .04, chrome)  # exhaust
        tube([wb * .22, ty + .72, -.36], [wb * .22, ty + .72, .36], .018, trim)  # bars
        # Body panels: side covers under the seat, a tail cowl, both fenders and a headlamp nacelle.
        for sd in (1, -1): box([-wb * .2, ty + .33, sd * .12], [wb * .22, .2, .03], paint)
        loft(np.linspace(-wb * .58, -wb * .34, 7), lambda x, a: (ty + .5 + .02 * (x + wb * .34) / wb + .07 * math.sin(a) * (1 - ((x + wb * .34) / (wb * .26)) ** 2 * .5), .11 * (1 - ((x + wb * .34) / (wb * .3)) ** 2 * .6) * math.cos(a)), paint, n=12)
        for cx, arc, rw in ((wb / 2, (.35, 2.4), .07), (-wb / 2, (.9, 2.2), .09)):
            pts = [[cx + (wr + .06) * math.cos(a), ty + (wr + .06) * math.sin(a), 0] for a in np.linspace(*arc, 9)]
            sweep(pts, rw, paint, n=10, squash=.35)
        loft(np.linspace(wb * .26, wb * .36, 6), lambda x, a: (ty + .62 + .09 * math.sin(a), .1 * math.cos(a)), paint, n=12)
        box([wb * .3, ty + .62, 0], [.08, .1, .14], light, 'lamps')
        box([-wb * .52, ty + .45, 0], [.04, .05, .1], tail, 'lamps')
    else:  # scooter: step-through body, apron, floor board, seat over the engine
        loft(np.linspace(-wb * .5, -wb * .05, 9), lambda x, a: (ty + .25 + .2 * math.sin(a), .19 * math.cos(a)), paint, n=14)
        grid([[[-wb * .05, ty - .05, -.15], [-wb * .05, ty - .05, .15]], [[wb * .25, ty - .05, -.15], [wb * .25, ty - .05, .15]]], (2, [.1, .1, .11]), True)
        loft(np.linspace(wb * .25, wb * .34, 5), lambda x, a: (ty + .45 + .45 * math.sin(a), .2 * math.cos(a)), paint, n=14)
        loft(np.linspace(-wb * .42, -wb * .02, 7), lambda x, a: (ty + .5 + .05 * math.sin(a), .14 * math.cos(a)), (2, [.45, .25, .12]), n=10)
        tube([wb * .32, ty + .9, -.3], [wb * .32, ty + .9, .3], .018, chrome)
        tube([wb / 2, ty, 0], [wb * .3, ty + .9, 0], .03, chrome)
        box([wb * .36, ty + .8, 0], [.06, .08, .12], light, 'lamps')
        box([-wb * .52, ty + .42, 0], [.04, .05, .1], tail, 'lamps')

{'watercraft': watercraft, 'aircraft': aircraft, 'bike': bike}[cfg['family']]()

# ------------------------------------------------------------------------ QA
P_all = np.array(model['body']['position'] + model['glass']['position'] + model['lamps']['position'], float).reshape(-1, 3)
tri = P_all.reshape(-1, 3, 3)
area = np.linalg.norm(np.cross(tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]), axis=1) / 2
lo, hi = P_all.min(0), P_all.max(0); size = hi - lo
fails = []
if not np.isfinite(P_all).all(): fails.append('non-finite vertex')
deg = float((area < 1e-9).mean())
# Mirror symmetry: every vertex has a partner at -z (bounded nearest-neighbour check on a sample).
rng = np.random.default_rng(1); sample = P_all[rng.choice(len(P_all), min(600, len(P_all)), replace=False)]
mir = sample * [1, 1, -1]
d = np.array([np.min(np.linalg.norm(P_all[::3] - m, axis=1)) for m in mir])
sym = float((d < max(L, B) * .01).mean())
fit = [float(size[0] / L), float(size[2] / B), float(size[1] / H)]
tris = len(tri)
if deg > .2: fails.append(f'degenerate triangles {deg:.2f}')
if sym < .9: fails.append(f'asymmetric {sym:.2f}')
for name, f in zip(('length', 'beam', 'height'), fit):
    if not .6 < f < 1.6: fails.append(f'{name} fit {f:.2f}')
if tris > cfg['budget']: fails.append(f'triangles {tris} > {cfg["budget"]}')
if not model['lamps']['position']: fails.append('no lamps')
# Automatic correction: fit the template to the exact target box (the game
# keeps its collision size and camera); normals follow the inverse scale.
k = np.array([L, H, B]) / np.where(size[[0, 1, 2]] > 0, size[[0, 1, 2]], 1)
c = (lo + hi) / 2 * [1, 0, 0] + [0, lo[1], 0]
for part in model.values():
    if not part['position']: continue
    p = (np.array(part['position']).reshape(-1, 3) - c) * k
    n = unit(np.array(part['normal']).reshape(-1, 3) / k)
    part['position'] = p.ravel().round(5).tolist(); part['normal'] = n.ravel().round(4).tolist()
score = round(.4 * sym + .4 * (1 - sum(abs(1 - f) for f in fit) / 3) + .2 * (1 - tris / cfg['budget']), 3)
(out / 'qa.json').write_text(json.dumps({'fail': fails, 'score': score, 'triangles': tris, 'size': size.tolist(), 'fit': fit, 'symmetry': sym, 'degenerate': deg}))
(out / 'candidate.json').write_text(json.dumps(model))
assert not fails, 'QA: ' + '; '.join(fails)
