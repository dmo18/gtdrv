# Solstice RS, an original two-seat roadster: long crowned hood between
# rounded front fenders, round lamps in chrome bezels, a low oval grille
# with split chrome bumperettes, a side vent behind each front wheel, cream
# seats with fairings, a low chrome-framed screen and a rounded tail.
# Built on the Shoreline convertible (scripts/blender/shoreline.py), which
# keeps the donor's wheel layout: wheels at x = +-1.425, radius 0.35.
# Run: blender -b --python-exit-code 1 -P scripts/solstice-lab/shell.py -- --fast --out build/solstice-lab/shell.json
import math, os, sys
sys.path.insert(0, os.path.abspath('scripts/blender'))
import bpy
import shoreline as sh
import kestrel as k
from kestrel import smooth as S

k.L2 = 2.39
k.AZ, k.TW = 0.825, 0.25
k.DEC = 0.36
k.MATS['cream'] = ('CABIN', (0.62, 0.52, 0.37))
k.MATS['wood'] = ('TRIM', (0.22, 0.08, 0.025))


def bell(x, c, w):
    return math.exp(-((x - c) / w) ** 2)


def sill(x):
    return 0.22 + 0.09 * S(1.9, k.L2, x) ** 1.5 + 0.08 * S(-1.9, -k.L2, x) ** 1.5


def shoulder(x):
    # rounded fender crowns over both axles, a dip at the doors, round ends
    y = 0.69 + 0.12 * bell(x, 1.6, 0.85) + 0.1 * bell(x, -1.45, 0.7) - 0.02 * bell(x, -0.2, 0.5)
    return y - 0.13 * S(2.05, k.L2, x) ** 1.5 - 0.2 * S(-1.85, -k.L2, x) ** 1.6


def deck(x):
    # the hood sits below the fender crowns and falls to a low nose
    y = 0.76 - 0.15 * S(0.7, k.L2, x) ** 1.8 + 0.012 * bell(x, 1.2, 0.6)
    return y - 0.17 * S(-1.1, -k.L2, x) ** 1.6


def width(x):
    w = 0.9 + 0.035 * bell(x, 1.425, 0.6) + 0.04 * bell(x, -1.425, 0.6) - 0.02 * bell(x, -0.1, 0.5)
    return w - 0.3 * S(1.6, k.L2, x) ** 2 - 0.16 * S(-1.95, -k.L2, x) ** 2


def ring(x):
    # a rounder section than the kit's: the flank tucks in under the belt
    w, yb, ys, yd = width(x), sill(x), shoulder(x), deck(x)
    c = k.cabin(x)
    belt = ys + 0.025
    wb = k.lerp(w - 0.13, k.GH_BASE, c)
    wr = k.lerp(w - 0.22, k.GH_ROOF, c)
    top = k.lerp(yd, yd, c)
    return [
        (0.0, yb - 0.02), (w * 0.55, yb - 0.02), (w - 0.13, yb - 0.005),
        (w - 0.05, yb + 0.07), (w + 0.012, k.lerp(yb, ys, 0.62)), (w - 0.012, ys - 0.06),
        (w - 0.05, ys), (wb, k.lerp(belt, belt + 0.03, c)),
        (wr + 0.03, k.lerp(top - 0.02, top - 0.06, c)), (wr - 0.04, k.lerp(top - 0.005, top - 0.025, c)),
        (wr * 0.5, top + 0.018 * (1 - c) * S(2.2, 1.6, x)), (0.0, top + 0.005 * c),
    ]


def stations():
    f = k.L2 / 2.475
    return sorted(set(round(x * f, 4) for x in sh.stations()))


def cut_cockpit(body):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.2, 0, 1.2))
    c = bpy.context.active_object
    c.scale = (1.5, 1.42, 0.8)
    bpy.ops.object.transform_apply(scale=True)
    for v in c.data.vertices:
        if v.co.z < 1.0:
            v.co.z = 0.4
    mod = body.modifiers.new('cockpit', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = c
    mod.solver = 'EXACT'
    mod.material_mode = 'TRANSFER'
    c.data.materials.append(k.get_mat('cream'))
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

    def spin(ob, c, a, axis='Z'):
        ob.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, axis) @ Matrix.Translation(-Vector(c)))

    def blob(name, mat, loc, scale, seg=16, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=8, radius=1.0, location=loc)
        m = bpy.context.active_object
        m.scale = scale
        m.rotation_euler = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        m.data.materials.append(k.get_mat(mat))
        return m
    # a low screen in a chrome frame
    c = Vector((0.4, 0, 0.98))
    g = bp('screen', 'glass', c, (0.01, 1.36, 0.36), 0.02, 0)
    tilt(g, c, -0.85)
    parts.append(g)
    f = bp('frame', 'chrome', Vector((0.4, 0, 0.98 + 0.19)), (0.03, 1.4, 0.025), 0.01, 0)
    tilt(f, c, -0.85)
    parts.append(f)
    for s in (1, -1):
        f = bp('post', 'chrome', Vector((0.4, s * 0.69, 0.98)), (0.03, 0.03, 0.4), 0.01, 0)
        tilt(f, c, -0.85)
        parts.append(f)
    # two cream seats and a wood-rimmed wheel
    for s in (1, -1):
        parts.append(bp('seat', 'cream', (-0.25, s * 0.34, 0.5), (0.5, 0.48, 0.14), 0.05, 1))
        parts.append(bp('back', 'cream', (-0.55, s * 0.34, 0.78), (0.14, 0.48, 0.52), 0.06, 1))
    parts.append(bp('dash', 'paint', (0.36, 0, 0.72), (0.2, 1.36, 0.1), 0.04, 1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.016, major_segments=24, minor_segments=6,
                                     location=(0.12, 0.34, 0.86), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('wood'))
    parts.append(sw)
    # front: big round lamps, an oval grille with chrome bars, split bumperettes
    for s in (1, -1):
        parts.append(blob('head', 'head', (2.19, s * 0.6, 0.67), (0.07, 0.118, 0.118), 20, (0, -0.2, s * 0.3)))
        bpy.ops.mesh.primitive_torus_add(major_radius=0.122, minor_radius=0.018, major_segments=24, minor_segments=6,
                                         location=(2.21, s * 0.6, 0.67), rotation=(0, math.pi / 2 - 0.2, s * 0.3))
        rim = bpy.context.active_object
        rim.data.materials.append(k.get_mat('chrome'))
        parts.append(rim)
    parts.append(ps('grille', 'grille', R(0.0, 0.4, 0.9, 0.2, 0.1, n=8), body, 'x+', 0.004, 3))
    for v in (0.33, 0.36, 0.39, 0.42, 0.45, 0.48):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.84 - 0.3 * abs(v - 0.405) / 0.075, 0.008, 0.004), body, 'x+', 0.008))
    for s in (1, -1):
        b = bp('bumper', 'chrome', (k.L2 - 0.22, s * 0.62, 0.34), (0.06, 0.56, 0.04), 0.018, 1)
        spin(b, (k.L2 - 0.22, s * 0.62, 0.34), -s * 0.5)
        parts.append(b)
        rb = bp('rear_bumper', 'chrome', (-k.L2 + 0.14, s * 0.6, 0.38), (0.1, 0.42, 0.05), 0.024, 1)
        spin(rb, (-k.L2 + 0.14, s * 0.6, 0.38), s * 0.4)
        parts.append(rb)
    # tail: small round lamps and a plate
    for out in both(R(0.62, 0.62, 0.12, 0.12, 0.06, n=8)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.5, 0.48, 0.12, 0.02), body, 'x-', 0.003))
    # side: a dark vent with chrome slats behind each front wheel
    for ax in ('y-', 'y+'):
        parts.append(ps('vent', 'gloss_black', R(0.88, 0.56, 0.16, 0.2, 0.04), body, ax, 0.003, 3))
        for x in (0.83, 0.88, 0.93):
            parts.append(ps('slat', 'chrome', R(x, 0.56, 0.014, 0.18, 0.006), body, ax, 0.007))
    for s in (1, -1):
        parts.append(blob('mirror', 'chrome', (0.3, s * 0.84, 0.84), (0.05, 0.04, 0.035), 12))
    return parts


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.45), side(-0.75),
            ('Z', zb(0.0), (-0.75, 0.45), (0.55, 2), (0, 2)),
            ('Y', 0.62, (-2.2, -1.45), (0, 2), (0.5, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.4, 0.96, 0.25, 0.125, n=8), 'x+', 0.04, 'chrome')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.62, 0.62, 0.15, 0.15, 0.075, n=8)), 'x-', 0.02, 'head_house'))
    return out


def build_wheel():
    return k.box_part('placeholder', 'trim', (0, 0, 0), (0.1, 0.1, 0.1), 0, 0)


for fn in (sill, shoulder, deck, width, stations, build_details, gaps, pockets, build_wheel):
    setattr(k, fn.__name__, fn)
k.roof = deck
k.main()
