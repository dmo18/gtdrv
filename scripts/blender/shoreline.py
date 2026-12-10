# Shoreline, an original open-top beach cruiser: a long low body with chrome
# bumpers, round lamps in chrome bezels, a wraparound windshield, an open
# cockpit with a tan interior and tail fins over round lamps. Built on the
# Kestrel's kit (scripts/blender/kestrel.py) with its own design lines.
# Run: python scripts/blender/shoreline.py --out build/models/shoreline.json [--render /tmp/c/c.png]
# Sizes match the game's 'convertible' spec: 4.95 x 1.88 x 1.4 m, wheels at
# x = +-1.425, radius 0.35, width 0.24, wheel centers +-0.82.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Shoreline'
k.L2, k.H = 2.475, 1.0
k.AX, k.WR, k.AZ, k.TW = 1.425, 0.35, 0.82, 0.24
k.SPOKES = 5
k.MATS['rim'] = ('ALLOY', (0.55, 0.56, 0.58))
k.XW, k.XRF, k.XRR, k.XG = 0.6, 0.55, -1.2, -1.25
k.XA, k.XC = 0.5, -1.2
k.GH_BASE, k.GH_ROOF = 0.72, 0.54
k.DEC = 0.33


def sill(x):
    return 0.2 + 0.07 * smooth(-2.0, -2.475, x) + 0.07 * smooth(2.0, 2.475, x)


def shoulder(x):
    # a straight belt that sweeps up into tail fins at the back
    return lerp(0.74, 0.78, smooth(2.4, -1.0, x)) + 0.16 * smooth(-1.3, -2.4, x) ** 1.6


def deck(x):
    # a long flat hood and a long flat deck, the fins stand above it
    y = lerp(0.74, 0.8, smooth(2.475, 0.6, x) ** 0.6)
    return y + 0.01 * smooth(-1.4, -2.3, x)


def width(x):
    w = 0.91 + 0.02 * math.exp(-((x - k.AX) / 0.55) ** 2) + 0.02 * math.exp(-((x + k.AX) / 0.6) ** 2)
    return w - 0.06 * smooth(1.95, 2.475, x) ** 2 - 0.03 * smooth(-2.2, -2.475, x) ** 2


def roof(x):
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.4, -2.3, -2.15, -2.0, -1.8, -1.6, -1.4, -1.2, -1.0, -0.7, -0.4, -0.1,
            0.2, 0.45, 0.6, 0.8, 1.05, 1.25, 1.45, 1.65, 1.85, 2.05, 2.2, 2.35, k.L2 * 0.99]
    return sorted(keys)


def cut_cockpit(body):
    """The open cockpit: a box cut down from the belt, with a floor at seat height."""
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.3, 0, 1.2))
    c = bpy.context.active_object
    c.scale = (1.7, 1.5, 0.8)
    bpy.ops.object.transform_apply(scale=True)
    for v in c.data.vertices:
        if v.co.z < 1.0:
            v.co.z = 0.4
    mod = body.modifiers.new('cockpit', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = c
    mod.solver = 'EXACT'
    mod.material_mode = 'TRANSFER'
    c.data.materials.append(k.get_mat('seat'))
    k.apply_all(body)
    bpy.data.objects.remove(c)


def build_details(body):
    cut_cockpit(body)
    from mathutils import Matrix, Vector
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]

    def tilt(ob, c, a):
        ob.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Translation(-Vector(c)))
    # the windshield: raked glass in a chrome frame
    c = Vector((0.5, 0, 1.12))
    g = bp('screen', 'glass', c, (0.01, 1.42, 0.56), 0.02, 0)
    tilt(g, c, -0.55)
    parts.append(g)
    for (cc, size) in (((0.5, 0, 1.12 + 0.28), (0.03, 1.46, 0.03)),):
        f = bp('frame', 'chrome', Vector(cc), size, 0.01, 0)
        tilt(f, c, -0.55)
        parts.append(f)
    for s in (1, -1):
        f = bp('post', 'chrome', Vector((0.5, s * 0.72, 1.12)), (0.03, 0.03, 0.58), 0.01, 0)
        tilt(f, c, -0.55)
        parts.append(f)
    # the cockpit: tan seats, a dash, a wheel
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (-0.2, s * 0.36, 0.5), (0.5, 0.5, 0.14), 0.05, 1))
        parts.append(bp('back', 'seat', (-0.5, s * 0.36, 0.8), (0.14, 0.5, 0.56), 0.05, 1))
    parts.append(bp('rear_seat', 'seat', (-0.95, 0, 0.55), (0.3, 1.2, 0.5), 0.05, 1))
    parts.append(bp('dash', 'trim', (0.45, 0, 0.82), (0.2, 1.44, 0.14), 0.04, 1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.28, 0.36, 0.95), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('chrome'))
    parts.append(sw)
    # front: round lamps, a wide chrome grille, a chrome bumper
    for out in both(R(0.66, 0.6, 0.15, 0.15, 0.07, n=8)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.009, 2))
    parts.append(ps('grille', 'grille', R(0.0, 0.48, 0.9, 0.14, 0.04), body, 'x+', 0.004, 3))
    for v in (0.45, 0.51):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.86, 0.015, 0.006), body, 'x+', 0.01))
    parts.append(bp('bumper', 'chrome', (k.L2 - 0.07, 0, 0.4), (0.12, 1.8, 0.12), 0.04, 1))
    # tail: round lamps under the fins, a plate, a chrome bumper
    for out in both(R(0.74, 0.72, 0.14, 0.14, 0.065, n=8)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.009, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.52, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(bp('rear_bumper', 'chrome', (-k.L2 + 0.07, 0, 0.42), (0.12, 1.8, 0.12), 0.04, 1))
    # side: a chrome spear along the flank
    for ax in ('y-', 'y+'):
        parts.append(ps('spear', 'chrome', [(2.1, 0.6), (-2.3, 0.62), (-2.3, 0.64), (2.1, 0.62)], body, ax, 0.004, 8))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=0.06, location=(0.5, s * 0.86, 0.9))
        m = bpy.context.active_object
        m.scale = (1.0, 0.8, 0.6)
        m.data.materials.append(k.get_mat('chrome'))
        parts.append(m)
    return parts


def build_cabin():
    return []


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.5), side(-0.95),
            ('Z', zb(0.0), (-0.95, 0.5), (0.55, 2), (0, 2)),
            ('Y', 0.64, (0.75, 2.3), (0, 2), (0.5, 2)),
            ('Y', 0.64, (-2.3, -1.3), (0, 2), (0.5, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.48, 0.96, 0.18, 0.04), 'x+', 0.04, 'chrome')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.66, 0.6, 0.2, 0.2, 0.095, n=8)), 'x+', 0.03, 'head_house'))
        out.append((side(R(0.74, 0.72, 0.18, 0.18, 0.085, n=8)), 'x-', 0.025, 'head_house'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
