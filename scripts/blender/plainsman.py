# Plainsman, an original long-nose semi tractor: a tall chrome grille, a long
# hood, a cab with a sun visor and amber roof markers, a sleeper under a roof
# fairing, twin chrome stacks, chrome fuel tanks and a fifth wheel on the frame.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/plainsman.py --out build/models/plainsman.json [--render /tmp/p/p.png]
# Sizes match the game's 'semi' spec: 6.8 x 2.5 x 3.25 m, wheels at
# x = +-1.95, radius 0.52, width 0.32, wheel centers +-1.06.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Plainsman'
k.L2, k.H = 3.4, 3.25
k.AX, k.WR, k.AZ, k.TW = 1.95, 0.52, 1.06, 0.32
k.SPOKES = 10
k.MATS['rim'] = ('ALLOY', (0.68, 0.68, 0.7))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.MATS['amber'] = ('GLOW', (0.95, 0.5, 0.04))
k.XW, k.XRF, k.XRR, k.XG = 1.62, 1.28, -1.18, -1.26
k.XA, k.XC = 1.5, 0.72
k.DEC = 0.3
k.SIDE_Y = 1.6
CAB, XF0, XF1 = 2.78, 0.75, 0.1     # cab roof, the fairing's rise
XE = -1.3                           # end of the sleeper, start of the bare frame
_ring = k.ring


def frame(x):    # 0 on the cab, 1 on the bare frame behind it
    return smooth(XE + 0.03, XE - 0.03, x)


def sill(x):
    return lerp(0.72, 0.78, frame(x)) + 0.06 * smooth(3.1, 3.4, x)


def shoulder(x):
    return lerp(lerp(1.5, 1.66, smooth(3.4, k.XW, x)), 0.98, frame(x))


def deck(x):
    hood = lerp(1.62, 1.86, smooth(3.4, k.XW, x) ** 0.6)
    return lerp(hood, 1.14, frame(x))


def width(x):
    nose = lerp(0.86, 1.04, smooth(3.4, 2.9, x))            # the hood flares out over the front fenders
    cab = lerp(nose, 1.2, smooth(k.XW + 0.1, k.XW - 0.1, x))
    return lerp(cab, 0.5, frame(x))


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), CAB, math.sin(t * math.pi / 2) ** 0.7)
    if x >= XF1:
        return lerp(CAB, k.H, smooth(XF0, XF1, x))
    return lerp(k.H, deck(x), frame(x))


def ring(x):
    w = width(x)
    k.GH_BASE, k.GH_ROOF = w - 0.06 - 0.06 * smooth(1.6, 1.2, x), w - 0.2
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
    return sorted([-k.L2 * 0.99, -3.2, -2.6, -1.95, -1.6, XE - 0.06, XE - 0.03, XE, XE + 0.03, XE + 0.08, -1.0, -0.6,
                   -0.2, XF1, 0.4, XF0, k.XC, 1.0, k.XRF, 1.4, k.XA, k.XW, 1.8, 2.0, 2.3, 2.6, 2.9, 3.1, 3.3, k.L2 * 0.99])


def gaps():
    zb = lambda x: sill(x) + 0.1
    return [('X', k.XC - 0.04, (k.XC - 0.12, k.XC + 0.06), (0.6, 2), (zb(1.0), CAB - 0.1)),
            ('X', k.XW + 0.03, (k.XW - 0.05, k.XW + 0.12), (0.6, 2), (zb(1.6), shoulder(1.7)))]


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # nose: a tall chrome grille with black slats, lamps on the fender corners
    parts.append(ps('grille_frame', 'chrome', R(0.0, 1.2, 1.12, 0.86, 0.06), body, 'x+', 0.006, 3))
    parts.append(ps('grille', 'grille', R(0.0, 1.2, 0.98, 0.74, 0.04), body, 'x+', 0.01, 3))
    for s in (1, -1):
        parts.append(bp('head', 'head', (2.95, s * 0.98, 1.36), (0.3, 0.16, 0.14), 0.04, 1))
        parts.append(bp('turn', 'amber', (2.95, s * 1.0, 1.2), (0.26, 0.12, 0.06), 0.02, 0))
    parts.append(bp('bumper', 'chrome', (k.L2 - 0.08, 0, 0.66), (0.16, 2.4, 0.3), 0.05, 1))
    # cab: a sun visor, five amber markers, mirrors on arms, chrome stacks
    parts.append(bp('visor', 'gloss_black', (k.XRF + 0.06, 0, CAB + 0.02), (0.22, 2.0, 0.05), 0.015, 0))
    for y in (-0.5, -0.25, 0.0, 0.25, 0.5):
        parts.append(bp('marker', 'amber', (k.XRF - 0.08, y, CAB + 0.06), (0.06, 0.1, 0.04), 0.012, 0))
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        parts.append(bp('mirror', 'chrome', (k.XA + 0.1, s * 1.26, 2.1), (0.08, 0.04, 0.42), 0.015, 0))
        parts.append(bp('stack', 'chrome', (XE - 0.08, s * 0.98, 2.15), (0.12, 0.12, 2.0), 0.05, 2))
        parts.append(bp('tank', 'chrome', (0.15, s * 1.0, 0.76), (1.2, 0.42, 0.5), 0.2, 2))
        parts.append(bp('step', 'gloss_black', (1.05, s * 1.12, 0.46), (0.4, 0.16, 0.05), 0.01, 0))
        parts.append(ps('handle', 'chrome', R(1.35, 1.7, 0.2, 0.04, 0.015), body, ax, 0.006))
        parts.append(ps('side_marker', 'amber', R(2.9, 1.55, 0.1, 0.05, 0.015), body, ax, 0.006))
        # rear: quarter fenders over the drive wheels, mud flaps, lamps on a crossbar
        parts.append(bp('fender', 'gloss_black', (-k.AX, s * 1.04, 1.12), (1.15, 0.38, 0.05), 0.01, 0))
        parts.append(bp('flap', 'tire', (-k.AX - 0.66, s * 1.04, 0.5), (0.03, 0.4, 0.5), 0.01, 0))
        parts.append(bp('tail', 'tail', (-k.L2 - 0.0, s * 0.8, 0.86), (0.04, 0.2, 0.12), 0.02, 0))
    parts.append(bp('crossbar', 'gloss_black', (-k.L2 + 0.06, 0, 0.86), (0.1, 1.9, 0.1), 0.01, 0))
    parts.append(bp('fifth_wheel', 'gloss_black', (-2.1, 0, 1.2), (1.0, 0.9, 0.08), 0.02, 0))
    parts.append(bp('deck_plate', 'chrome', (-1.55, 0, 1.17), (0.4, 1.4, 0.03), 0.005, 0))
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (0.6, 0, 1.1), (2.0, 2.1, 0.1), 0.03, 0),
             bp('dash', 'cabin', (1.5, 0, 1.85), (0.3, 2.1, 0.22), 0.05, 1),
             bp('wall', 'cabin', (XF1 + 0.1, 0, 1.95), (0.06, 2.1, 1.6), 0.02, 0)]
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (0.95, s * 0.5, 1.4), (0.5, 0.54, 0.14), 0.05, 1))
        parts.append(bp('back', 'seat', (0.66, s * 0.5, 1.8), (0.13, 0.52, 0.7), 0.05, 1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.022, major_segments=24, minor_segments=6,
                                     location=(1.3, 0.5, 1.95), rotation=(0, math.pi / 2 - 0.9, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    return [(k.rounded(0.0, 1.2, 1.18, 0.92, 0.07), 'x+', 0.03, 'gloss_black')]


for f in (sill, shoulder, deck, width, roof, ring, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
