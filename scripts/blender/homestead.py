# Homestead, an original minivan: a short sloped nose, a long glasshouse,
# a sliding rear door with its rail, a near-upright tailgate. Built on the
# Kestrel's kit (scripts/blender/kestrel.py), Sandpiper's lines stretched.
# Run: python scripts/blender/homestead.py --out build/models/homestead.json [--render /tmp/h/h.png]
# Sizes match the game's 'minivan' spec: 5.18 x 1.99 x 1.78 m, wheels at
# x = +-1.515, radius 0.36.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp, bump

TITLE = 'Homestead'
k.L2, k.H = 2.59, 1.78
k.AX, k.WR, k.AZ, k.TW = 1.515, 0.36, 0.86, 0.23
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.3, 0.31, 0.33))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.XW, k.XRF, k.XRR, k.XG = 1.45, 0.6, -2.2, -2.5
k.XA, k.XC = 1.3, -2.25
k.GH_BASE, k.GH_ROOF = 0.86, 0.76
k.DEC = 0.35
XB, XC2 = 0.1, -1.2     # B pillar, C pillar


def sill(x):
    return 0.3 + 0.06 * smooth(-2.2, -2.59, x) + 0.08 * smooth(2.15, 2.59, x)


def shoulder(x):
    # a beltline that rises toward the back
    y = lerp(0.98, 1.04, smooth(2.0, -2.0, x))
    return y + 0.025 * bump(x, k.AX, 0.45) + 0.03 * bump(x, -k.AX, 0.45)


def deck(x):
    y = lerp(0.92, 1.1, smooth(2.59, k.XW, x) ** 0.5)
    return lerp(y, 1.06, smooth(k.XG + 0.05, -2.56, x))


def width(x):
    w = 0.955 + 0.03 * bump(x, k.AX, 0.5) + 0.03 * bump(x, -k.AX, 0.5)
    return w - 0.08 * smooth(2.1, 2.59, x) ** 2 - 0.04 * smooth(-2.3, -2.59, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 1.0)
    if x >= k.XRR:
        return k.H - 0.03 * smooth(-0.5, k.XRR, x)
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.03, deck(k.XG), t ** 1.2)
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    pill = abs(x - XB) < 0.07 or abs(x - XC2) < 0.06
    if kk == 7 and k.XC < x < k.XA and not pill:
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    if kk >= 9 and k.XG + 0.02 < x < k.XRR:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.55, k.XG, -2.35, k.XC, k.XRR, -1.9, -1.6, XC2 - 0.06, XC2 + 0.06, -0.8, -0.4,
            XB - 0.07, XB + 0.07, 0.35, k.XRF, 0.9, k.XA, k.XW, 1.65, 1.85, 2.05, 2.25, 2.45, k.L2 * 0.99]
    return sorted(keys)


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(1.33), side(XB), side(-1.1),
            ('Z', zb(0.0), (-1.1, 1.33), (0.6, 2), (0, 2)),
            ('Y', 0.7, (k.XW + 0.08, 2.4), (0, 2), (0.85, 2))]


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # a slim upper grille between sharp lamp blades, a big lower grille, skid plate
    parts.append(ps('grille', 'grille', R(0.0, 0.84, 0.66, 0.08, 0.03), body, 'x+', 0.004, 3))
    for out in both(R(0.62, 0.86, 0.36, 0.035, 0.015, skew=0.25)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    parts.append(ps('lower', 'grille', R(0.0, 0.56, 0.9, 0.18, 0.05), body, 'x+', 0.004, 3))
    parts.append(ps('skid', 'chrome', R(0.0, 0.4, 0.7, 0.05, 0.02), body, 'x+', 0.006))
    # tail: thin lamps that run into the tailgate, plate, a black lower bumper
    for out in both(R(0.72, 0.92, 0.16, 0.26, 0.03)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.76, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.5, 1.3, 0.14, 0.04), body, 'x-', 0.004))
    # side: black arch cladding strips, roof rails, handles, mirrors
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        parts.append(ps('clad', 'trim', [(1.1, 0.42), (-1.1, 0.42), (-1.1, 0.5), (1.1, 0.5)], body, ax, 0.004, 8))
        parts.append(ps('rail', 'gloss_black', [(-1.15, 1.02), (-2.3, 1.02), (-2.3, 1.0), (-1.15, 1.0)], body, ax, 0.004, 6))
        parts.append(bp('roofrail', 'gloss_black', (-0.7, s * 0.66, k.H - 0.02), (2.4, 0.04, 0.04), 0.012, 0))
        for x in (0.75, -0.95):
            parts.append(ps('handle', 'chrome', R(x, shoulder(x) - 0.08, 0.16, 0.025, 0.01), body, ax, 0.006))
        m = bp('mirror', 'gloss_black', (k.XA - 0.05, s * 0.93, shoulder(k.XA) + 0.12), (0.12, 0.12, 0.14), 0.03, 1)
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.5, 0, 0.5), (3.4, 1.65, 0.16), 0.04, 0),
             bp('dash', 'cabin', (1.1, 0, 1.0), (0.4, 1.65, 0.18), 0.06, 1)]
    for x in (0.5, -0.5, -1.5):
        for s in (1, -1):
            parts.append(bp('seat', 'seat', (x, s * 0.38, 0.7), (0.48, 0.48, 0.13), 0.05, 1))
            parts.append(bp('back', 'seat', (x - 0.28, s * 0.38, 1.02), (0.12, 0.46, 0.56), 0.05, 1))
    for s in (1, -1):
        parts.append(bp('door_in', 'cabin', (-0.4, s * 0.82, 0.85), (2.8, 0.05, 0.28), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.97, 0.38, 1.16), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.56, 0.96, 0.22, 0.05), 'x+', 0.05, 'gloss_black')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.62, 0.86, 0.4, 0.07, 0.025, skew=0.25)), 'x+', 0.035, 'gloss_black'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
