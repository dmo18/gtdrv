# Crosstown, an original low-floor city bus: a flat front with a big one-piece
# windshield under a glowing route sign, a long dark window band, two curbside
# glass doors, an air conditioning pod on the roof and rows of seats inside.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/crosstown.py --out build/models/crosstown.json [--render /tmp/b/b.png]
# Sizes match the game's 'citybus' spec: 12.2 x 2.59 x 3.2 m (the roof pod is
# the top), wheels at x = +-3.6, radius 0.5, width 0.32, wheel centers +-1.105.
# The curb side is the bus's right, which is -y here (the game's z is -y).
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth

TITLE = 'Crosstown'
k.L2, k.H = 6.1, 3.0
TOP = 3.2
k.AX, k.WR, k.AZ, k.TW = 3.6, 0.5, 1.105, 0.32
k.SPOKES = 10
k.MATS['rim'] = ('ALLOY', (0.62, 0.62, 0.64))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.MATS['amber'] = ('GLOW', (0.95, 0.55, 0.05))
k.XW, k.XRF, k.XRR, k.XG = 6.5, 6.4, -6.4, -6.5
k.XA, k.XC = 6.4, 6.3
k.DEC = 0.24
k.SIDE_Y = 1.8
_ring = k.ring
DOORS = ((4.4, 5.6), (-0.8, 0.5))    # curbside door spans in x


def sill(x):
    return 0.36 + 0.08 * smooth(5.7, 6.1, x) + 0.1 * smooth(-5.6, -6.1, x)


def shoulder(x):
    return 1.22


def deck(x):
    return roof(x)


def width(x):
    return 1.29 - 0.05 * smooth(5.75, 6.1, x) ** 2 - 0.04 * smooth(-5.8, -6.1, x) ** 2


def roof(x):
    return k.H - 0.1 * smooth(5.6, 6.1, x) ** 2 - 0.06 * smooth(-5.7, -6.1, x) ** 2


def ring(x):
    w = width(x)
    k.GH_BASE, k.GH_ROOF = w - 0.004, w - 0.06
    return _ring(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    return 'trim' if kk <= 1 else 'paint'


def stations():
    return [-k.L2 * 0.99, -6.0, -5.9, -5.75, -5.5, -5.0, -4.4, -3.6, -2.8, -2.0, -1.0, 0.0, 1.0, 2.0, 2.8,
            3.6, 4.4, 5.0, 5.5, 5.75, 5.9, 6.0, k.L2 * 0.99]


def gaps():
    return []


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # front: one big windshield, a route sign over it, low lamps, a black bumper
    parts.append(ps('windshield', 'glass', R(0.0, 1.9, 2.34, 1.6, 0.14), body, 'x+', 0.006, 4))
    parts.append(ps('sign_box', 'gloss_black', R(0.0, 2.84, 2.1, 0.22, 0.04), body, 'x+', 0.006, 2))
    parts.append(ps('sign', 'amber', R(0.0, 2.84, 1.5, 0.11, 0.02), body, 'x+', 0.012, 2))
    for out in both(R(0.92, 0.74, 0.34, 0.14, 0.05)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.92, 0.9, 0.34, 0.06, 0.02)):
        parts.append(ps('turn', 'amber', out, body, 'x+', 0.008))
    parts.append(ps('grille', 'grille', R(0.0, 0.62, 1.1, 0.12, 0.04), body, 'x+', 0.006, 2))
    parts.append(bp('bumper', 'trim', (k.L2 - 0.02, 0, 0.5), (0.16, 2.44, 0.24), 0.05, 1))
    # rear: a back window, an engine grille, tall lamps, a black bumper
    parts.append(ps('backlite', 'glass', R(0.0, 2.4, 1.9, 0.62, 0.1), body, 'x-', 0.006, 2))
    parts.append(ps('engine', 'grille', R(0.0, 1.25, 1.6, 0.5, 0.04), body, 'x-', 0.006, 3))
    parts.append(ps('sign_r', 'amber', R(0.0, 2.84, 0.6, 0.1, 0.02), body, 'x-', 0.008))
    for out in both(R(1.04, 1.25, 0.16, 0.55, 0.04)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(bp('rear_bumper', 'trim', (-k.L2 + 0.03, 0, 0.55), (0.16, 2.44, 0.26), 0.05, 1))
    # sides: the dark window band, broken on the curb side by two glass doors
    parts.append(ps('band_l', 'glass', R(-0.3, 2.08, 10.8, 1.4, 0.1), body, 'y+', 0.006, 8))
    for (x0, x1) in ((0.65, 4.25), (-5.7, -0.95)):
        parts.append(ps('band_r', 'glass', R((x0 + x1) / 2, 2.08, x1 - x0, 1.4, 0.1), body, 'y-', 0.006, 6))
    parts.append(ps('band_r', 'glass', R(5.85, 2.08, 0.2, 1.4, 0.06), body, 'y-', 0.006, 2))
    for (x0, x1) in DOORS:
        cx, w = (x0 + x1) / 2, x1 - x0
        parts.append(ps('door_frame', 'gloss_black', R(cx, 1.62, w, 2.4, 0.06), body, 'y-', 0.004, 4))
        for h in (-1, 1):
            parts.append(ps('door_glass', 'glass', R(cx + h * w / 4, 1.68, w / 2 - 0.1, 2.15, 0.05), body, 'y-', 0.008, 3))
    for s in (1, -1):
        ax = 'y-' if s < 0 else 'y+'
        for x in (-4.6, -1.8, 1.6, 4.9):
            parts.append(ps('marker', 'amber', R(x, 0.62, 0.1, 0.05, 0.015), body, ax, 0.006))
        # mirrors on arms out front
        parts.append(bp('mirror', 'gloss_black', (5.95, s * 1.31, 2.25), (0.1, 0.06, 0.34), 0.02, 0))
        parts.append(bp('arm', 'gloss_black', (5.98, s * 1.2, 2.5), (0.03, 0.2, 0.03), 0.005, 0))
    # roof: an air conditioning pod
    parts.append(bp('ac', 'paint', (-1.2, 0, (k.H + TOP) / 2 - 0.02), (2.8, 1.7, TOP - k.H + 0.04), 0.07, 2))
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('floor', 'cabin', (0.0, 0, 0.7), (11.4, 2.3, 0.08), 0.02, 0),
             bp('dash', 'cabin', (5.7, 0.4, 1.2), (0.4, 1.0, 0.3), 0.05, 1),
             bp('seat_d', 'seat', (5.1, 0.6, 1.15), (0.5, 0.5, 0.14), 0.04, 1),
             bp('back_d', 'seat', (4.82, 0.6, 1.5), (0.12, 0.48, 0.6), 0.04, 1)]
    for x in (3.4, 2.6, 1.8, 1.0, -1.6, -2.4, -3.2, -4.0, -4.8):
        for s in (1, -1):
            if s < 0 and x > 0.4 and x < 1.2:
                continue
            parts.append(bp('seat', 'seat', (x, s * 0.75, 1.15), (0.44, 0.9, 0.12), 0.02, 0))
            parts.append(bp('back', 'seat', (x - 0.22, s * 0.75, 1.48), (0.08, 0.9, 0.56), 0.02, 0))
    return parts


def pockets():
    return []


for f in (sill, shoulder, deck, width, roof, ring, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
