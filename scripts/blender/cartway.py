# Cartway, an original full-size cargo van: a short sloping nose, a tall
# slab-sided box, a sliding side door, twin rear doors and a black lower band.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/cartway.py --out build/models/cartway.json [--render /tmp/v/v.png]
# Sizes match the game's 'van' spec: 5.95 x 2.03 x 2.1 m, wheels at
# x = +-1.65, radius 0.38, width 0.25, wheel centers +-0.875.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp, bump

TITLE = 'Cartway'
k.L2, k.H = 2.975, 2.1
k.AX, k.WR, k.AZ, k.TW = 1.65, 0.38, 0.875, 0.25
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.42, 0.43, 0.45))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.XW, k.XRF, k.XRR, k.XG = 1.95, 1.2, -2.88, -2.95
k.XA, k.XC = 1.75, 0.95
k.GH_BASE, k.GH_ROOF = 0.94, 0.88
k.DEC = 0.28
XB, XC2 = 0.9, -0.4     # cab door end, sliding door end


def sill(x):
    return 0.36 + 0.05 * smooth(-2.6, -2.975, x) + 0.08 * smooth(2.55, 2.975, x)


def shoulder(x):
    return lerp(1.12, 1.22, smooth(2.9, 1.6, x)) + 0.02 * bump(x, k.AX, 0.45)


def deck(x):
    y = lerp(1.08, 1.3, smooth(2.975, k.XW, x) ** 0.5)
    return lerp(y, k.H - 0.02, smooth(k.XW, k.XRF, x))


def width(x):
    w = 0.985 + 0.02 * bump(x, k.AX, 0.5) + 0.02 * bump(x, -k.AX, 0.5)
    return w - 0.06 * smooth(2.5, 2.975, x) ** 2 - 0.02 * smooth(-2.85, -2.975, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 0.8)
    if x >= k.XRR:
        return k.H
    return lerp(k.H, k.H - 0.04, (k.XRR - x) / (k.XRR - k.XG + 1e-6)) if x >= k.XG else k.H - 0.04


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk == 7 and k.XC < x < k.XA:
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.9, -2.8, -2.6, -2.3, -2.0, -1.65, -1.3, -0.9, XC2, 0.0, 0.5, XB, k.XC,
            k.XRF, 1.4, k.XA, k.XW, 2.1, 2.3, 2.5, 2.7, 2.85, k.L2 * 0.99]
    return sorted(keys)


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    side_hi = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, k.H - 0.12))
    return [side(1.98), side_hi(XB), side_hi(XC2),
            ('Z', zb(0.0), (XC2, 1.98), (0.6, 2), (0, 2)),
            ('Y', 0.0, (-3.1, -2.85), (0, 2), (0.5, k.H - 0.1))]


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # a slim black grille between tall lamps, a black lower bumper
    parts.append(ps('grille', 'grille', R(0.0, 0.92, 0.9, 0.16, 0.03), body, 'x+', 0.004, 3))
    for v in (0.89, 0.95):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.86, 0.02, 0.008), body, 'x+', 0.01))
    for out in both(R(0.7, 0.95, 0.34, 0.14, 0.03)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    parts.append(bp('bumper', 'trim', (k.L2 - 0.02, 0, 0.55), (0.14, 1.96, 0.26), 0.03, 1))
    # rear: tall lamps by the doors, handles, a step bumper
    for out in both(R(0.82, 1.0, 0.1, 0.4, 0.03)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.007, 2))
    parts.append(ps('handle', 'gloss_black', R(0.12, 1.2, 0.05, 0.16, 0.02), body, 'x-', 0.004))
    parts.append(bp('rear_bumper', 'trim', (-k.L2 + 0.03, 0, 0.5), (0.14, 1.96, 0.2), 0.03, 1))
    # side: a black lower band, sliding door rail and handles
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        parts.append(ps('rail', 'gloss_black', [(-0.4, 1.62), (-2.6, 1.62), (-2.6, 1.6), (-0.4, 1.6)], body, ax, 0.004, 6))
        for x in (1.6, 0.6):
            parts.append(ps('handle', 'gloss_black', R(x, shoulder(x) - 0.12, 0.18, 0.03, 0.012), body, ax, 0.006))
        m = bp('mirror', 'gloss_black', (k.XA + 0.05, s * 0.97, shoulder(k.XA) + 0.16), (0.12, 0.12, 0.24), 0.03, 1)
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (0.95, 0, 0.6), (1.6, 1.8, 0.16), 0.04, 0),
             bp('dash', 'cabin', (1.75, 0, 1.15), (0.4, 1.8, 0.2), 0.06, 1),
             bp('wall', 'cabin', (0.15, 0, 1.3), (0.06, 1.8, 1.4), 0.02, 0)]
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (1.0, s * 0.45, 0.8), (0.5, 0.52, 0.14), 0.05, 1))
        parts.append(bp('back', 'seat', (0.72, s * 0.45, 1.15), (0.13, 0.5, 0.62), 0.05, 1))
        parts.append(bp('door_in', 'cabin', (1.3, s * 0.88, 0.95), (1.0, 0.05, 0.3), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.02, major_segments=24, minor_segments=6,
                                     location=(1.6, 0.45, 1.3), rotation=(0, math.pi / 2 - 0.6, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.92, 0.96, 0.2, 0.03), 'x+', 0.04, 'gloss_black')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.7, 0.95, 0.38, 0.18, 0.03)), 'x+', 0.04, 'head_house'))
        out.append((side(R(0.82, 1.0, 0.12, 0.44, 0.03)), 'x-', 0.03, 'tail_lens'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
