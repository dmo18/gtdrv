# Sandpiper, an original compact crossover: a raised hatchback with a
# rising beltline, a sloped tailgate, a slim grille between sharp lamps and
# black cladding over the wheel arches. Built on the Kestrel's kit.
# Run: python scripts/blender/sandpiper.py --out build/models/sandpiper.json [--render /tmp/x/x.png]
# Sizes match the game's 'crossover' spec: 4.75 x 1.88 x 1.7 m, wheels at
# x = +-1.375, radius 0.37.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp, bump

TITLE = 'Sandpiper'
k.L2, k.H = 2.375, 1.7
k.AX, k.WR, k.AZ, k.TW = 1.375, 0.37, 0.81, 0.24
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.3, 0.31, 0.33))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.XW, k.XRF, k.XRR, k.XG = 1.1, 0.35, -1.45, -2.2
k.XA, k.XC = 0.95, -1.95
k.GH_BASE, k.GH_ROOF = 0.78, 0.66
k.DEC = 0.35
XB, XC2 = -0.25, -1.3     # B pillar, C pillar


def sill(x):
    return 0.36 + 0.06 * smooth(-1.95, -2.375, x) + 0.08 * smooth(1.95, 2.375, x)


def shoulder(x):
    # a beltline that rises toward the back
    y = lerp(0.96, 1.08, smooth(2.0, -2.0, x))
    return y + 0.025 * bump(x, k.AX, 0.45) + 0.03 * bump(x, -k.AX, 0.45)


def deck(x):
    y = lerp(0.92, 1.06, smooth(2.375, k.XW, x) ** 0.5)
    return lerp(y, 1.1, smooth(k.XG + 0.1, -2.3, x))


def width(x):
    w = 0.9 + 0.035 * bump(x, k.AX, 0.5) + 0.04 * bump(x, -k.AX, 0.5)
    return w - 0.07 * smooth(1.95, 2.375, x) ** 2 - 0.05 * smooth(-2.0, -2.375, x) ** 2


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
        return lerp(k.H - 0.03, deck(k.XG), t ** 1.6)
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
    keys = [-k.L2 * 0.99, -2.3, -2.25, k.XG, -2.05, k.XC, -1.75, XC2 - 0.06, XC2 + 0.06, k.XRR, -0.8, -0.5,
            XB - 0.07, XB + 0.07, 0.05, k.XRF, 0.6, k.XA, k.XW, 1.3, 1.5, 1.7, 1.9, 2.1, 2.25, k.L2 * 0.99]
    return sorted(keys)


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.98), side(XB), side(-1.25),
            ('Z', zb(0.0), (-1.25, 0.98), (0.6, 2), (0, 2)),
            ('Y', 0.7, (k.XW + 0.08, 2.2), (0, 2), (0.85, 2))]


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
    for out in both(R(0.6, 1.02, 0.42, 0.05, 0.02)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.76, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.5, 1.3, 0.14, 0.04), body, 'x-', 0.004))
    # side: black arch cladding strips, roof rails, handles, mirrors
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        parts.append(ps('clad', 'trim', [(1.0, 0.5), (-1.0, 0.5), (-1.0, 0.58), (1.0, 0.58)], body, ax, 0.004, 8))
        parts.append(bp('rail', 'gloss_black', (-0.55, s * 0.6, k.H - 0.02), (1.8, 0.04, 0.04), 0.012, 0))
        for x in (0.45, -0.75):
            parts.append(ps('handle', 'chrome', R(x, shoulder(x) - 0.08, 0.16, 0.025, 0.01), body, ax, 0.006))
        m = bp('mirror', 'gloss_black', (k.XA - 0.05, s * 0.9, shoulder(k.XA) + 0.12), (0.12, 0.12, 0.14), 0.03, 1)
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.4, 0, 0.55), (2.6, 1.55, 0.16), 0.04, 0),
             bp('dash', 'cabin', (0.75, 0, 1.0), (0.4, 1.55, 0.18), 0.06, 1)]
    for x in (0.15, -0.8):
        for s in (1, -1):
            parts.append(bp('seat', 'seat', (x, s * 0.38, 0.7), (0.48, 0.48, 0.13), 0.05, 1))
            parts.append(bp('back', 'seat', (x - 0.28, s * 0.38, 1.02), (0.12, 0.46, 0.56), 0.05, 1))
    for s in (1, -1):
        parts.append(bp('door_in', 'cabin', (-0.2, s * 0.76, 0.85), (2.0, 0.05, 0.28), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.62, 0.38, 1.16), rotation=(0, math.pi / 2 - 0.5, 0))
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
