# Stockman, an original medium-duty box truck: a short conventional cab with
# an upright windshield, a tall square cargo box behind it with a roll-up rear
# door, a black chassis rail, a fuel tank and amber cab marker lamps.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/stockman.py --out build/models/stockman.json [--render /tmp/t/t.png]
# Sizes match the game's 'truck' spec: 7.6 x 2.4 x 3.3 m, wheels at
# x = +-2.25, radius 0.5, width 0.32, wheel centers +-1.01.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Stockman'
k.L2, k.H = 3.8, 3.3
k.AX, k.WR, k.AZ, k.TW = 2.25, 0.5, 1.01, 0.32
k.SPOKES = 8
k.MATS['rim'] = ('ALLOY', (0.6, 0.6, 0.62))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.MATS['amber'] = ('GLOW', (0.95, 0.45, 0.04))
k.XW, k.XRF, k.XRR, k.XG = 3.12, 2.78, -3.7, -3.78
k.XA, k.XC = 2.7, 1.62
k.DEC = 0.3
CAB = 2.62       # cab roof
XS = 1.4         # where the box starts
_ring = k.ring


def box(x):      # 0 on the cab, 1 on the box
    return smooth(XS + 0.04, XS - 0.04, x)


def sill(x):
    return lerp(0.55, 0.82, box(x)) + 0.08 * smooth(3.5, 3.8, x)


def shoulder(x):
    return lerp(1.62, 1.2, box(x)) - 0.05 * smooth(3.1, 3.8, x)


def deck(x):
    hood = lerp(1.5, 1.66, smooth(3.8, k.XW, x) ** 0.5)
    return lerp(hood, k.H - 0.02, box(x))


def width(x):
    w = lerp(1.12, 1.2, box(x))
    return w - 0.06 * smooth(3.45, 3.8, x) ** 2 - 0.01 * smooth(-3.72, -3.8, x)


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), CAB, math.sin(t * math.pi / 2) ** 0.7)
    return lerp(CAB, k.H, box(x))


def ring(x):
    # the cab's side glass leans in; the box is a flat-sided square
    w = width(x)
    k.GH_BASE, k.GH_ROOF = lerp(w - 0.1, w - 0.004, box(x)), lerp(w - 0.16, w - 0.03, box(x))
    return _ring(x)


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
    keys = [-k.L2 * 0.99, -3.72, -3.6, -3.3, -2.8, -2.25, -1.7, -1.0, -0.3, 0.4, 1.0, XS - 0.12, XS - 0.04,
            XS, XS + 0.04, XS + 0.12, k.XC, 2.0, 2.25, k.XA, k.XRF, 2.95, k.XW, 3.3, 3.5, 3.65, 3.74, k.L2 * 0.99]
    return sorted(keys)


def gaps():
    zb = lambda x: sill(x) + 0.08
    return [('X', XS + 0.07, (XS, XS + 0.15), (0.6, 2), (zb(2.0) - 0.02, CAB - 0.04)),
            ('X', k.XC - 0.04, (k.XC - 0.12, k.XC + 0.06), (0.6, 2), (zb(2.0) - 0.02, CAB - 0.08)),
            ('X', 3.12, (3.0, 3.2), (0.6, 2), (zb(3.1) - 0.02, shoulder(3.1) + 0.02))]


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # front: a tall black grille with chrome bars, square lamps, a steel bumper
    parts.append(ps('grille', 'grille', R(0.0, 1.08, 1.1, 0.62, 0.04), body, 'x+', 0.004, 4))
    for v in (0.86, 1.02, 1.18, 1.34):
        parts.append(ps('bar', 'chrome', R(0.0, v, 1.04, 0.035, 0.01), body, 'x+', 0.01))
    for out in both(R(0.86, 1.12, 0.24, 0.24, 0.03)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.86, 0.94, 0.24, 0.07, 0.02)):
        parts.append(ps('turn', 'amber', out, body, 'x+', 0.008))
    parts.append(bp('bumper', 'chrome', (k.L2 - 0.02, 0, 0.6), (0.18, 2.18, 0.26), 0.04, 1))
    # five amber marker lamps over the windshield
    for y in (-0.5, -0.25, 0.0, 0.25, 0.5):
        parts.append(bp('marker', 'amber', (k.XRF - 0.02, y, CAB + 0.01), (0.06, 0.1, 0.04), 0.012, 0))
    # rear: a roll-up door with ribs, lamps low on the corners, an under-ride bar
    for i in range(9):
        v = 1.02 + i * 0.25
        parts.append(bp('rib', 'gap', (-k.L2 - 0.004, 0, v), (0.012, 2.12, 0.018), 0.004, 0))
    for s in (1, -1):
        parts.append(bp('post', 'chrome', (-k.L2 - 0.005, s * 1.15, 2.05), (0.05, 0.08, 2.4), 0.01, 0))
    parts.append(bp('sill_r', 'chrome', (-k.L2 - 0.005, 0, 0.88), (0.05, 2.38, 0.08), 0.01, 0))
    for s in (1, -1):
        parts.append(bp('tail', 'tail', (-k.L2 - 0.02, s * 0.95, 0.66), (0.05, 0.16, 0.16), 0.02, 0))
        parts.append(bp('tail_a', 'amber', (-k.L2 - 0.02, s * 0.75, 0.66), (0.05, 0.16, 0.16), 0.02, 0))
    for y in (-0.6, -0.3, 0.0, 0.3, 0.6):
        parts.append(bp('marker_r', 'tail', (-k.L2 - 0.02, y, k.H - 0.08), (0.03, 0.08, 0.04), 0.01, 0))
    parts.append(bp('underride', 'gloss_black', (-k.L2 + 0.12, 0, 0.5), (0.1, 2.0, 0.12), 0.02, 0))
    for s in (1, -1):
        parts.append(bp('ur_leg', 'gloss_black', (-k.L2 + 0.18, s * 0.7, 0.66), (0.08, 0.08, 0.3), 0.01, 0))
    # under the box: chassis rails, a fuel tank, mud flaps, a cab step
    for s in (1, -1):
        parts.append(bp('rail', 'gloss_black', (-0.4, s * 0.45, 0.68), (6.4, 0.12, 0.22), 0.01, 0))
        parts.append(bp('flap', 'tire', (-k.AX - 0.62, s * 1.0, 0.45), (0.03, 0.4, 0.5), 0.01, 0))
        parts.append(bp('step', 'gloss_black', (2.0, s * 1.06, 0.42), (0.4, 0.18, 0.05), 0.01, 0))
        ax = 'y-' if s < 0 else 'y+'
        parts.append(ps('handle', 'chrome', R(2.55, 1.5, 0.2, 0.04, 0.015), body, ax, 0.006))
        parts.append(ps('cab_marker', 'amber', R(3.4, 1.42, 0.08, 0.05, 0.015), body, ax, 0.006))
        parts.append(ps('box_marker', 'tail', R(-3.6, 1.0, 0.08, 0.05, 0.015), body, ax, 0.006))
        # mirrors on arms, standing off the doors
        parts.append(bp('mirror', 'gloss_black', (k.XA + 0.08, s * 1.16, 2.05), (0.08, 0.1, 0.36), 0.02, 0))
        parts.append(bp('arm', 'chrome', (k.XA + 0.12, s * 1.13, 1.82), (0.03, 0.1, 0.03), 0.005, 0))
    parts.append(bp('tank', 'chrome', (0.6, 0.95, 0.66), (1.0, 0.3, 0.36), 0.12, 2))
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (2.2, 0, 1.02), (1.4, 2.0, 0.12), 0.04, 0),
             bp('dash', 'cabin', (2.95, 0, 1.75), (0.36, 2.0, 0.2), 0.06, 1),
             bp('wall', 'cabin', (XS + 0.16, 0, 1.8), (0.06, 2.0, 1.6), 0.02, 0)]
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (2.2, s * 0.5, 1.3), (0.5, 0.56, 0.14), 0.05, 1))
        parts.append(bp('back', 'seat', (1.9, s * 0.5, 1.7), (0.13, 0.54, 0.7), 0.05, 1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.022, major_segments=24, minor_segments=6,
                                     location=(2.75, 0.5, 1.85), rotation=(0, math.pi / 2 - 0.9, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    R = k.rounded
    out = [(R(0.0, 1.08, 1.16, 0.68, 0.05), 'x+', 0.05, 'gloss_black')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.86, 1.06, 0.28, 0.4, 0.03)), 'x+', 0.04, 'head_house'))
    return out


for f in (sill, shoulder, deck, width, roof, ring, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
