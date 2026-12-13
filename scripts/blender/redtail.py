# Redtail, an original two-door muscle coupe: a long hood with a power bulge,
# a split grille with twin square lamps each side, a fastback roof, coke-bottle
# hips over the rear wheels and a ducktail. Built on the Kestrel's kit
# (scripts/blender/kestrel.py) with its own design lines.
# Run: python scripts/blender/redtail.py --out build/models/redtail.json [--render /tmp/r/r.png]
# Sizes match the game's 'muscle' spec: 4.8 x 1.92 x 1.38 m, wheels at
# x = +-1.36, radius 0.36, width 0.27, wheel centers +-0.81.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Redtail'
k.L2, k.H = 2.4, 1.36
k.AX, k.WR, k.AZ, k.TW = 1.36, 0.36, 0.81, 0.27
k.SPOKES = 5
k.RR = 0.29                                        # big wheels, low-profile tires (owner 2026-12-11)
k.END_CREASE = 0.6                                 # a chiseled nose and tail
k.MATS['rim'] = ('ALLOY', (0.36, 0.37, 0.39))
k.XW, k.XRF, k.XRR, k.XG = 0.78, -0.12, -0.62, -1.72
k.XA, k.XC = 0.64, -1.18
k.GH_BASE, k.GH_ROOF = 0.76, 0.58
k.DEC = 0.33


def sill(x):
    return 0.21 + 0.06 * smooth(-1.95, -2.4, x) + 0.05 * smooth(2.0, 2.4, x)


def shoulder(x):
    # a straight beltline that kicks up over the rear wheel (the hip)
    y = lerp(0.76, 0.8, smooth(2.4, 0.4, x))
    return y + 0.045 * math.exp(-((x + k.AX + 0.1) / 0.55) ** 2) + 0.015 * math.exp(-((x - k.AX) / 0.4) ** 2)


def deck(x):
    # hood rises gently to the screen; the tail ends in a ducktail lip
    y = lerp(0.8, 0.9, smooth(2.4, k.XW, x) ** 0.9)
    y = lerp(y, 0.9, smooth(k.XG + 0.1, -1.9, x))
    return y + 0.025 * smooth(-2.05, -2.32, x) - 0.03 * smooth(-2.32, -2.4, x)


def width(x):
    # narrow waist at the doors, wide haunches over the rear wheels
    w = 0.9 + 0.035 * math.exp(-((x - k.AX) / 0.55) ** 2) + 0.06 * math.exp(-((x + k.AX + 0.05) / 0.6) ** 2)
    return w - 0.05 * smooth(2.0, 2.4, x) ** 2 - 0.05 * smooth(-2.05, -2.4, x) ** 2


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
    keys = [-k.L2 * 0.99, -2.34, -2.25, -2.12, -1.95, -1.8, k.XG, -1.5, k.XC, -0.95, -0.8, k.XRR, -0.4,
            k.XRF, 0.1, 0.35, k.XA, k.XW, 0.95, 1.15, 1.35, 1.55, 1.75, 1.95, 2.1, 2.25, k.L2 * 0.99]
    return sorted(keys)


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # split grille: two black mouths either side of a body-color beak, twin square lamps in each
    for out in both(R(0.4, 0.58, 0.6, 0.2, 0.03)):
        parts.append(ps('grille', 'grille', out, body, 'x+', 0.003, 4))
    for u in (0.24, 0.42):
        for out in both(R(u, 0.585, 0.11, 0.07, 0.012)):
            parts.append(ps('bar', 'chrome', out, body, 'x+', 0.008, 2))
    for u in (0.52, 0.64):
        for out in both(R(u, 0.585, 0.1, 0.1, 0.03)):
            parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    # chin spoiler and a lower intake
    parts.append(ps('lower', 'grille', R(0.0, 0.34, 0.9, 0.07, 0.03), body, 'x+', 0.004))
    parts.append(bp('chin', 'trim', (k.L2 - 0.1, 0, 0.2), (0.16, 1.5, 0.025), 0.008, 0))
    # hood: a raised power bulge with a black scoop mouth
    from mathutils import Vector, Matrix

    def tilt(ob, c, a):
        # box_part bakes its location into the mesh: pitch it about its own center
        ob.data.transform(Matrix.Translation(c) @ Matrix.Rotation(a, 4, 'Y') @ Matrix.Translation(-Vector(c)))

    def hood(x):
        hit, loc, _n, _i = body.ray_cast(Vector((x, 0.0, 3.0)), Vector((0, 0, -1)))
        return loc.z if hit else deck(x)
    z0, z1 = hood(0.95), hood(1.95)
    slope = z1 - z0
    c = Vector((1.4, 0, hood(1.4) + 0.012))
    hb = bp('bulge', 'paint', c, (1.3, 0.62, 0.07), 0.034, 2)
    tilt(hb, c, -math.atan(slope))
    parts.append(hb)
    c = Vector((2.04, 0, hood(2.04) + 0.03))
    sc = bp('scoop', 'grille', c, (0.02, 0.44, 0.026), 0.006, 0)
    tilt(sc, c, -math.atan(slope))
    parts.append(sc)
    # tail: wide corner lamps in pockets, two segments each, a black panel between them
    for out in both(R(0.6, 0.67, 0.4, 0.07, 0.02)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.007, 2))
    for out in both(R(0.6, 0.57, 0.4, 0.05, 0.02)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.007, 2))
    parts.append(ps('panel', 'gloss_black', R(0.0, 0.62, 0.5, 0.16, 0.03), body, 'x-', 0.004))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.38, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.27, 1.2, 0.08, 0.03), body, 'x-', 0.004))
    # twin chrome tips either side
    for s in (1, -1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.045, depth=0.1,
                                            location=(-k.L2 + 0.05, s * 0.55, 0.25), rotation=(0, math.pi / 2, 0))
        m = bpy.context.active_object
        m.data.materials.append(k.get_mat('chrome'))
        parts.append(m)
    # side: a hip vent ahead of the rear wheel, door handle
    for ax in ('y-', 'y+'):
        parts.append(ps('handle', 'chrome', R(-0.5, shoulder(-0.5) - 0.08, 0.14, 0.025, 0.01), body, ax, 0.006))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.09, location=(k.XA - 0.1, s * 0.86, shoulder(k.XA) + 0.09))
        m = bpy.context.active_object
        m.scale = (0.85, 0.8, 0.55)
        m.data.materials.append(k.get_mat('paint'))
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.4, 0, 0.36), (2.6, 1.5, 0.16), 0.04, 0),
             bp('shelf', 'cabin', (-1.25, 0, 0.82), (0.4, 1.3, 0.05), 0.02, 0),
             bp('dash', 'cabin', (0.5, 0, 0.76), (0.4, 1.45, 0.16), 0.06, 1)]
    for s in (1, -1):
        y = s * 0.37
        parts.append(bp('seat', 'seat', (-0.05, y, 0.48), (0.5, 0.48, 0.13), 0.05, 1))
        sb = bp('back', 'seat', (-0.35, y, 0.8), (0.13, 0.46, 0.62), 0.05, 1)
        sb.rotation_euler = (0, -0.3, 0)
        parts.append(sb)
        parts.append(bp('door_in', 'cabin', (-0.1, s * 0.74, 0.64), (1.3, 0.05, 0.3), 0.02, 0))
    rb = bp('rear_seat', 'seat', (-0.95, 0, 0.5), (0.4, 1.2, 0.14), 0.05, 1)
    parts.append(rb)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.38, 0.37, 0.9), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    """Shut lines: one long door a side, the hood and the trunk lid (planes, see kestrel.gaps)."""
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.78), side(-0.82),
            ('Z', zb(0.0), (-0.82, 0.78), (0.55, 2), (0, 2)),
            ('X', 2.26, (2.15, 2.36), (0, 0.66), (0.55, 2)),
            ('Y', 0.66, (k.XW + 0.06, 2.26), (0, 2), (0.55, 2)),
            ('X', -1.78, (-1.88, -1.7), (0, 0.66), (0.8, 2)),
            ('Y', 0.66, (-2.3, -1.78), (0, 2), (0.8, 2)),
            ('X', -2.3, (-2.4, -2.2), (0, 0.66), (0.6, 2))]


def pockets():
    R = k.rounded
    out = []
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.4, 0.58, 0.64, 0.23, 0.04)), 'x+', 0.05, 'gloss_black'))
        out.append((side(R(0.6, 0.62, 0.46, 0.22, 0.04)), 'x-', 0.03, 'tail_lens'))
    for ax in ('y-', 'y+'):
        out.append((R(-0.72, 0.56, 0.26, 0.08, 0.035, skew=0.3), ax, 0.04, 'gloss_black'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
