# Sunchaser, an original front-engine grand tourer for the reward car of the
# same name: a long low hood, the cabin set far back, a fastback over wide
# hips, slim swept lamp blades, a big mouth, vents behind the front wheels and
# twin-blade tail lamps. Built on the Kestrel's kit (scripts/blender/kestrel.py).
# Run: python scripts/blender/sunchaser.py --out build/models/sunchaser.json [--render /tmp/s/s.png]
# Sizes match the game's 'sunchaser' spec: 4.8 x 1.95 x 1.35 m, wheels at
# x = +-1.425, radius 0.36, width 0.26, wheel centers +-0.82.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Sunchaser'
k.L2, k.H = 2.4, 1.33
k.AX, k.WR, k.AZ, k.TW = 1.425, 0.36, 0.82, 0.26
k.SPOKES = 5
k.MATS['rim'] = ('ALLOY', (0.12, 0.12, 0.13))
k.XW, k.XRF, k.XRR, k.XG = 0.45, -0.4, -0.8, -1.75
k.XA, k.XC = 0.32, -1.3
k.GH_BASE, k.GH_ROOF = 0.72, 0.54
k.DEC = 0.33


def sill(x):
    return 0.18 + 0.06 * smooth(-1.95, -2.4, x) + 0.06 * smooth(1.95, 2.4, x)


def shoulder(x):
    # a low front fender line, a strong hip over the rear wheel
    y = lerp(0.7, 0.76, smooth(2.4, -0.4, x))
    return y + 0.07 * math.exp(-((x + k.AX) / 0.5) ** 2) + 0.06 * math.exp(-((x - k.AX) / 0.45) ** 2)


def deck(x):
    # a long low hood, a short tail with a lip
    y = lerp(0.66, 0.86, smooth(2.4, k.XW, x) ** 0.6)
    y = lerp(y, 0.88, smooth(k.XG + 0.1, -1.9, x))
    return y + 0.02 * smooth(-2.1, -2.34, x) - 0.03 * smooth(-2.34, -2.4, x)


def width(x):
    w = 0.88 + 0.06 * math.exp(-((x - k.AX) / 0.55) ** 2) + 0.085 * math.exp(-((x + k.AX) / 0.6) ** 2)
    return w - 0.1 * smooth(1.85, 2.4, x) ** 2 - 0.06 * smooth(-2.0, -2.4, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 1.1)
    if x >= k.XRR:
        return k.H - 0.01 * ((x - 0.5 * (k.XRF + k.XRR)) / (k.XRF - k.XRR)) ** 2 * 4
    if x >= k.XG:
        # long fastback slope
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.01, deck(k.XG), t ** 1.25)
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk == 7 and k.XC < x < k.XA:
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    if kk >= 9 and k.XG + 0.04 < x < k.XRR:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.3, -2.2, -2.05, -1.9, k.XG, -1.6, -1.45, k.XC, -1.1, k.XRR, -0.6, k.XRF,
            -0.15, 0.1, k.XA, k.XW, 0.65, 0.85, 1.05, 1.25, 1.45, 1.65, 1.85, 2.05, 2.2, k.L2 * 0.99]
    return sorted(keys)


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # slim swept lamp blades in black pods, a big mouth with a bar, a lip
    for out in both(R(0.6, 0.6, 0.3, 0.03, 0.012, skew=0.35)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.62, 0.555, 0.2, 0.035, 0.015, skew=0.35)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    parts.append(ps('mouth', 'grille', R(0.0, 0.36, 0.8, 0.12, 0.05), body, 'x+', 0.004, 3))
    parts.append(ps('bar', 'chrome', R(0.0, 0.37, 0.76, 0.02, 0.008), body, 'x+', 0.012))
    parts.append(bp('lip', 'trim', (k.L2 - 0.08, 0, 0.17), (0.14, 1.45, 0.02), 0.006, 0))
    # tail: twin slim blades each side, plate, diffuser and quad tips
    for v in (0.64, 0.585):
        for out in both(R(0.54, v, 0.28, 0.03, 0.012)):
            parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.43, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('diffuser', 'trim', R(0.0, 0.27, 1.2, 0.1, 0.03), body, 'x-', 0.004))
    for s in (1, -1):
        for u in (0.42, 0.56):
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.04, depth=0.1,
                                                location=(-k.L2 + 0.05, s * u, 0.25), rotation=(0, math.pi / 2, 0))
            m = bpy.context.active_object
            m.data.materials.append(k.get_mat('chrome'))
            parts.append(m)
    # flush handles, body-color mirrors
    for ax in ('y-', 'y+'):
        parts.append(ps('handle', 'gloss_black', R(-0.6, shoulder(-0.6) - 0.06, 0.13, 0.02, 0.008), body, ax, 0.004))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.085, location=(k.XA - 0.1, s * 0.86, shoulder(k.XA) + 0.1))
        m = bpy.context.active_object
        m.scale = (0.9, 0.8, 0.5)
        m.data.materials.append(k.get_mat('paint'))
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.55, 0, 0.32), (2.0, 1.5, 0.14), 0.04, 0),
             bp('shelf', 'cabin', (-1.35, 0, 0.78), (0.4, 1.3, 0.05), 0.02, 0),
             bp('dash', 'cabin', (0.2, 0, 0.74), (0.4, 1.45, 0.14), 0.05, 1)]
    for s in (1, -1):
        y = s * 0.37
        parts.append(bp('seat', 'seat', (-0.4, y, 0.44), (0.5, 0.48, 0.12), 0.05, 1))
        sb = bp('back', 'seat', (-0.7, y, 0.74), (0.13, 0.46, 0.58), 0.05, 1)
        sb.rotation_euler = (0, -0.35, 0)
        parts.append(sb)
        parts.append(bp('door_in', 'cabin', (-0.45, s * 0.72, 0.6), (1.3, 0.05, 0.28), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.08, 0.37, 0.86), rotation=(0, math.pi / 2 - 0.55, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    """Shut lines: one long door a side, a long hood and the boot lid."""
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.48), side(-0.9),
            ('Z', zb(0.0), (-0.9, 0.48), (0.55, 2), (0, 2)),
            ('Y', 0.64, (k.XW + 0.06, 2.2), (0, 2), (0.5, 2)),
            ('X', -1.85, (-1.95, -1.75), (0, 0.66), (0.75, 2)),
            ('Y', 0.66, (-2.3, -1.85), (0, 2), (0.75, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.36, 0.86, 0.16, 0.06), 'x+', 0.06, 'grille')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.61, 0.58, 0.36, 0.1, 0.035, skew=0.35)), 'x+', 0.04, 'gloss_black'))
        out.append((side(R(0.54, 0.61, 0.34, 0.12, 0.03)), 'x-', 0.03, 'gloss_black'))
    for ax in ('y-', 'y+'):
        out.append((R(0.85, 0.55, 0.26, 0.09, 0.035, skew=-0.3), ax, 0.04, 'grille'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
