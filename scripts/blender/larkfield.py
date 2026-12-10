# Larkfield, an original conventional school bus: a short hood with a black
# grille, an upright windshield under a cap with red and amber flashers, a row
# of separate side windows, black rub rails, a curbside door, a stop arm on the
# driver's side and a rear emergency door. Painted yellow by the game.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/larkfield.py --out build/models/larkfield.json [--render /tmp/s/s.png]
# Sizes match the game's 'schoolbus' spec: 11.6 x 2.44 x 3.05 m, wheels at
# x = +-3.2, radius 0.5, width 0.32, wheel centers +-1.03.
# The curb side is the bus's right, which is -y here (the game's z is -y).
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Larkfield'
k.L2, k.H = 5.8, 3.04
k.AX, k.WR, k.AZ, k.TW = 3.2, 0.5, 1.03, 0.32
k.SPOKES = 10
k.MATS['rim'] = ('ALLOY', (0.55, 0.55, 0.57))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.MATS['amber'] = ('GLOW', (0.95, 0.5, 0.04))
k.MATS['stop'] = ('TRIM', (0.45, 0.015, 0.015))
k.XW, k.XRF, k.XRR, k.XG = 4.6, 4.32, -6.4, -6.5
k.XA, k.XC = 4.3, 4.2
k.DEC = 0.17
k.SIDE_Y = 1.7
CAP = 4.15       # the roof is full height behind here
_ring = k.ring


def sill(x):
    return 0.5 + 0.05 * smooth(5.4, 5.8, x) + 0.12 * smooth(-5.3, -5.8, x)


def shoulder(x):
    return lerp(1.28, 1.36, smooth(k.XW + 0.1, k.XW - 0.1, x))


def deck(x):
    return lerp(1.4, 1.56, smooth(5.8, k.XW, x) ** 0.5)


def width(x):
    w = lerp(0.96, 1.22, smooth(k.XW + 0.12, k.XW - 0.08, x))
    return w - 0.05 * smooth(5.45, 5.8, x) ** 2 - 0.02 * smooth(-5.72, -5.8, x)


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        return lerp(deck(k.XW), 2.72, (k.XW - x) / (k.XW - k.XRF))
    if x >= CAP:
        return lerp(2.72, k.H, math.sin((k.XRF - x) / (k.XRF - CAP) * math.pi / 2) ** 0.8)
    return k.H


def ring(x):
    # a crowned roof: the rails sit well in from the sides
    w = width(x)
    k.GH_BASE, k.GH_ROOF = w - 0.004, w - 0.2
    return _ring(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    return 'paint'


def stations():
    return sorted([-k.L2 * 0.99, -5.7, -5.6, -5.4, -5.0, -4.4, -3.7, -3.2, -2.7, -2.0, -1.0, 0.0, 1.0, 2.0, 2.7,
                   3.2, 3.7, 4.0, CAP, 4.24, k.XRF, 4.46, k.XW - 0.04, k.XW, 4.72, 4.9, 5.2, 5.45, 5.65, k.L2 * 0.99])


def gaps():
    return []


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # hood front: a black grille, round lamps, a deep black bumper
    parts.append(ps('grille', 'grille', R(0.0, 1.0, 0.86, 0.5, 0.06), body, 'x+', 0.004, 3))
    for v in (0.86, 1.0, 1.14):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.8, 0.03, 0.01), body, 'x+', 0.01))
    for out in both(R(0.66, 1.06, 0.2, 0.2, 0.09)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.66, 0.84, 0.16, 0.08, 0.03)):
        parts.append(ps('turn', 'amber', out, body, 'x+', 0.008))
    parts.append(bp('bumper', 'gloss_black', (k.L2 - 0.06, 0, 0.62), (0.18, 2.3, 0.3), 0.04, 1))
    # the cap over the windshield: red outside, amber inside
    for s in (1, -1):
        for (y, m) in ((0.82, 'tail'), (0.5, 'amber')):
            parts.append(bp('flash', m, (4.27, s * y, 2.86), (0.08, 0.17, 0.17), 0.05, 1))
        # mirrors: big ones by the windshield, crossview mirrors on the hood
        parts.append(bp('mirror', 'gloss_black', (4.42, s * 1.24, 2.0), (0.1, 0.04, 0.4), 0.015, 0))
    # sides: black rub rails, a row of separate windows, the door and stop arm
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        for v in (0.95, 1.22, 1.5):
            parts.append(ps('rail', 'gloss_black', R(-0.6, v, 10.2, 0.04, 0.015), body, ax, 0.006, 4))
        x = 3.55 if s > 0 else 3.15
        while x > -5.3:
            parts.append(ps('pane', 'glass', R(x, 2.12, 0.74, 0.74, 0.06), body, ax, 0.006, 1))
            x -= 0.86
        if s > 0:
            parts.append(ps('pane', 'glass', R(4.02, 2.12, 0.3, 0.74, 0.05), body, ax, 0.006, 1))
            parts.append(bp('stop', 'stop', (3.7, 1.225, 1.9), (0.42, 0.02, 0.42), 0.12, 1))
        else:
            parts.append(ps('door', 'gloss_black', R(3.98, 1.6, 0.66, 2.1, 0.04), body, ax, 0.004, 3))
            for h in (-1, 1):
                parts.append(ps('door_glass', 'glass', R(3.98 + h * 0.16, 1.74, 0.26, 1.7, 0.03), body, ax, 0.008, 2))
        for x in (-5.4, -1.0, 2.2):
            parts.append(ps('marker', 'amber', R(x, 2.62, 0.1, 0.05, 0.015), body, ax, 0.006))
    # rear: emergency door with its window, two more windows, lamps, flashers
    parts.append(ps('emergency', 'gloss_black', R(0.0, 1.62, 0.92, 1.96, 0.04), body, 'x-', 0.004, 3))
    parts.append(ps('em_glass', 'glass', R(0.0, 2.1, 0.74, 0.74, 0.05), body, 'x-', 0.008, 1))
    for out in both(R(0.84, 2.1, 0.5, 0.74, 0.05)):
        parts.append(ps('rear_pane', 'glass', out, body, 'x-', 0.006, 1))
    for s in (1, -1):
        for (y, m) in ((0.84, 'tail'), (0.52, 'amber')):
            parts.append(bp('flash_r', m, (-k.L2 - 0.01, s * y, 2.86), (0.04, 0.17, 0.17), 0.05, 1))
        parts.append(bp('tail', 'tail', (-k.L2 - 0.01, s * 0.95, 0.98), (0.04, 0.18, 0.18), 0.06, 1))
        parts.append(bp('tail_a', 'amber', (-k.L2 - 0.01, s * 0.95, 1.24), (0.04, 0.16, 0.16), 0.06, 1))
    parts.append(bp('rear_bumper', 'gloss_black', (-k.L2 + 0.07, 0, 0.68), (0.18, 2.3, 0.3), 0.04, 1))
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('floor', 'cabin', (-0.6, 0, 0.9), (9.6, 2.2, 0.08), 0.02, 0),
             bp('dash', 'cabin', (4.45, 0.3, 1.55), (0.3, 1.4, 0.22), 0.05, 1),
             bp('seat_d', 'seat', (3.75, 0.62, 1.32), (0.48, 0.48, 0.14), 0.04, 1),
             bp('back_d', 'seat', (3.48, 0.62, 1.68), (0.12, 0.46, 0.6), 0.04, 1)]
    x = 2.8
    while x > -5.2:
        for s in (1, -1):
            parts.append(bp('seat', 'seat', (x, s * 0.66, 1.3), (0.42, 0.92, 0.12), 0.0, 0))
            parts.append(bp('back', 'seat', (x - 0.24, s * 0.66, 1.62), (0.08, 0.92, 0.6), 0.0, 0))
        x -= 0.86
    bpy.ops.mesh.primitive_torus_add(major_radius=0.24, minor_radius=0.022, major_segments=24, minor_segments=6,
                                     location=(4.15, 0.62, 1.78), rotation=(0, math.pi / 2 - 1.0, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    return [(k.rounded(0.0, 1.0, 0.92, 0.56, 0.07), 'x+', 0.04, 'gloss_black')]


for f in (sill, shoulder, deck, width, roof, ring, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
