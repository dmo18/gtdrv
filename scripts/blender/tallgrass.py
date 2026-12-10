# Tallgrass, a full-size SUV: tall square shoulders, an upright grille, a
# near-vertical tailgate. The game's SWAT unit drives it in black with the
# police kit (systems/police.js SWAT_SPEC). Built on the Kestrel's kit
# (scripts/blender/kestrel.py) with its own design lines. Original design:
# no real make, badge or silhouette.
# Run: python scripts/blender/tallgrass.py --out build/models/tallgrass.json [--render /tmp/t/t.png]
# Sizes match the game's 'suv' spec: 5.35 x 2.06 x 1.92 m, wheels at
# x = +-1.535, radius 0.41, width 0.29, wheel centers +-0.895.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp, bump

TITLE = 'Tallgrass'
k.L2, k.H = 2.675, 1.92
k.AX, k.WR, k.AZ, k.TW = 1.535, 0.41, 0.895, 0.29
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.09, 0.09, 0.1))     # black steel-look wheels
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.XW, k.XRF, k.XRR, k.XG = 1.3, 0.62, -2.22, -2.5
k.XA, k.XC = 1.1, -2.28
k.GH_BASE, k.GH_ROOF = 0.9, 0.8
k.DEC = 0.28
XB, XC2 = -0.3, -1.42     # B pillar, C pillar (rear door end)


def sill(x):
    return 0.44 + 0.07 * smooth(-2.2, -2.675, x) + 0.08 * smooth(2.25, 2.675, x)


def shoulder(x):
    y = lerp(1.06, 1.14, smooth(2.6, 1.2, x)) + 0.02 * smooth(-1.0, -2.5, x)
    return y + 0.03 * bump(x, k.AX, 0.45) + 0.03 * bump(x, -k.AX, 0.45) - 0.03 * smooth(-2.45, -2.675, x)


def deck(x):
    y = lerp(1.14, 1.21, smooth(2.675, k.XW, x) ** 0.3)
    return lerp(y, 1.24, smooth(k.XG + 0.1, -2.55, x))


def width(x):
    w = 0.975 + 0.05 * bump(x, k.AX, 0.5) + 0.05 * bump(x, -k.AX, 0.5)
    return w - 0.045 * smooth(2.35, 2.675, x) ** 2 - 0.04 * smooth(-2.4, -2.675, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 0.9)
    if x >= k.XRR:
        return k.H - 0.02 * smooth(-1.4, k.XRR, x)
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.02, deck(k.XG), t ** 1.4)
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
    keys = [-k.L2 * 0.99, -2.6, -2.56, k.XG, -2.4, k.XC, k.XRR, -2.0, -1.8, XC2 - 0.06, XC2 + 0.06, -1.0, -0.6,
            XB - 0.07, XB + 0.07, 0.0, k.XRF, 0.5, k.XA, k.XW, 1.1, 1.3, 1.55, 1.8, 2.05, 2.3, 2.45, 2.58, k.L2 * 0.99]
    return sorted(keys)


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.88), side(XB), side(XC2),
            ('Z', zb(0.0), (XC2, 0.88), (0.6, 2), (0, 2)),
            ('X', 2.5, (2.4, 2.62), (0, 0.8), (1.0, 2)),            # hood front
            ('Y', 0.8, (k.XW + 0.08, 2.5), (0, 2), (1.0, 2)),        # hood sides
            ('Y', 0.86, (-2.7, -2.55), (0, 2), (0.62, 1.3)),         # tailgate sides
            ('Z', 0.62, (-2.7, -2.56), (0, 0.86), (0, 2))]           # tailgate bottom


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # an upright grille: a black frame, three heavy bars, slim lamps at its top corners
    parts.append(ps('grille', 'grille', R(0.0, 0.88, 0.88, 0.28, 0.03), body, 'x+', 0.004, 4))
    for v in (0.8, 0.88, 0.96):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.86, 0.03, 0.012), body, 'x+', 0.012))
    for out in both(R(0.73, 1.0, 0.42, 0.028, 0.012)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.63, 0.92, 0.09, 0.07, 0.03)) + both(R(0.8, 0.92, 0.09, 0.07, 0.03)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.007, 2))
    # bumper: a dark lower face, fog lamps, a skid plate
    for out in both(R(0.7, 0.6, 0.12, 0.05, 0.024)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.007, 2))
    parts.append(bp('skid', 'chrome', (k.L2 - 0.15, 0, 0.47), (0.25, 0.9, 0.03), 0.01, 0))
    # tail: tall corner lamps, a tailgate garnish, plate, a black bumper with a step
    for out in both(R(0.88, 1.08, 0.08, 0.12, 0.03)) + both(R(0.88, 0.9, 0.08, 0.1, 0.03)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.007, 2))
    parts.append(ps('garnish', 'gloss_black', R(0.0, 1.1, 1.3, 0.09, 0.03), body, 'x-', 0.004))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.8, 0.56, 0.15, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.55, 1.8, 0.2, 0.05), body, 'x-', 0.004))
    parts.append(bp('step', 'trim', (-k.L2 + 0.03, 0, 0.5), (0.18, 1.1, 0.05), 0.01, 0))
    # side: running boards, roof rails, door handles, black wheel-arch flares
    for s in (1, -1):
        parts.append(bp('board', 'trim', (-0.3, s * 1.0, 0.4), (2.0, 0.16, 0.05), 0.012, 0))
        parts.append(bp('rail', 'gloss_black', (-0.95, s * 0.7, k.H - 0.035), (2.3, 0.05, 0.05), 0.012, 0))
        for x in (0.5, -0.9):
            parts.append(ps('handle', 'chrome', R(x, shoulder(x) - 0.1, 0.18, 0.03, 0.012), body, 'y-' if s < 0 else 'y+', 0.007))
    # mirrors: big boxy housings on stalks
    for s in (1, -1):
        m = bp('mirror', 'gloss_black', (k.XA - 0.08, s * 1.0, shoulder(k.XA) + 0.14), (0.12, 0.14, 0.17), 0.03, 1)
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.6, 0, 0.62), (3.5, 1.7, 0.16), 0.04, 0),
             bp('dash', 'cabin', (0.62, 0, 1.12), (0.4, 1.7, 0.2), 0.06, 1)]
    for row, x in enumerate((0.0, -1.0)):
        for s in (1, -1):
            y = s * 0.42
            parts.append(bp('seat', 'seat', (x, y, 0.78), (0.5, 0.52, 0.14), 0.05, 1))
            sb = bp('back', 'seat', (x - 0.3, y, 1.12), (0.13, 0.5, 0.62), 0.05, 1)
            sb.rotation_euler = (0, -0.2, 0)
            parts.append(sb)
    for s in (1, -1):
        parts.append(bp('door_in', 'cabin', (-0.5, s * 0.86, 0.92), (2.6, 0.05, 0.3), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.02, major_segments=24, minor_segments=6,
                                     location=(0.5, 0.42, 1.28), rotation=(0, math.pi / 2 - 0.45, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.88, 0.96, 0.34, 0.04), 'x+', 0.06, 'gloss_black')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.73, 0.94, 0.44, 0.16, 0.03)), 'x+', 0.05, 'head_house'))
        out.append((side(R(0.7, 0.6, 0.14, 0.07, 0.03)), 'x+', 0.04, 'gloss_black'))
        out.append((side(R(0.88, 1.0, 0.12, 0.36, 0.04)), 'x-', 0.035, 'tail_lens'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
