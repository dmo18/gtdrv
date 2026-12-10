# Ghostwake, the secret car: an original 1980s wedge. A knife-edge nose with
# closed pop-up lamp lids and a slim lamp slit, a raked screen, a flat louvered
# engine deck, a full-width tail lamp grille and a wing on struts; the game adds
# its teal underglow. Built on the Kestrel's kit (scripts/blender/kestrel.py).
# Run: python scripts/blender/ghostwake.py --out build/models/ghostwake.json [--render /tmp/g/g.png]
# Sizes match the game's 'ghostwake' spec: 4.4 x 1.95 x 1.2 m, wheels at
# x = +-1.3, radius 0.34, width 0.27, wheel centers +-0.83.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Ghostwake'
k.L2, k.H = 2.2, 1.2
k.AX, k.WR, k.AZ, k.TW = 1.3, 0.34, 0.83, 0.27
k.SPOKES = 10
k.MATS['rim'] = ('ALLOY', (0.62, 0.63, 0.64))
k.XW, k.XRF, k.XRR, k.XG = 0.62, -0.32, -0.72, -1.25
k.XA, k.XC = 0.5, -1.05
k.GH_BASE, k.GH_ROOF = 0.74, 0.56
k.DEC = 0.4


def sill(x):
    return 0.18 + 0.05 * smooth(-1.8, -2.2, x) + 0.06 * smooth(1.7, 2.2, x)


def shoulder(x):
    # the wedge: one straight line rising from the nose to the tail
    return lerp(0.66, 0.82, (2.2 - x) / 4.4) + 0.1 * math.exp(-((x - k.AX) / 0.42) ** 2) + 0.012 * math.exp(-((x + k.AX) / 0.5) ** 2)


def deck(x):
    # a flat knife-edge nose rising straight to the screen; a flat engine deck behind
    y = lerp(0.62, 0.84, smooth(2.2, k.XW, x) ** 0.55)
    return lerp(y, 0.9, smooth(k.XG + 0.05, -1.4, x)) - 0.01 * smooth(-2.0, -2.2, x)


def width(x):
    w = 0.92 + 0.04 * math.exp(-((x - k.AX) / 0.55) ** 2) + 0.045 * math.exp(-((x + k.AX) / 0.6) ** 2)
    return w + 0.02 * smooth(0.6, 1.4, x) - 0.035 * smooth(1.85, 2.2, x) ** 2 - 0.035 * smooth(-1.95, -2.2, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 1.3)
    if x >= k.XRR:
        return k.H - 0.008 * ((x - 0.5 * (k.XRF + k.XRR)) / (k.XRF - k.XRR)) ** 2 * 4
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.008, deck(k.XG), t ** 1.1)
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
    if kk >= 9 and k.XG + 0.03 < x < k.XRR:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.12, -2.0, -1.85, -1.68, -1.5, k.XG, k.XC, -0.9, k.XRR, -0.52, k.XRF,
            -0.1, 0.15, 0.35, k.XA, k.XW, 0.8, 1.0, 1.2, 1.4, 1.6, 1.8, 1.95, 2.08, k.L2 * 0.99]
    return sorted(keys)


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part
    from mathutils import Vector

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]

    def top(x, y=0.0):
        hit, loc, _n, _i = body.ray_cast(Vector((x, y, 3.0)), Vector((0, 0, -1)))
        return loc.z if hit else deck(x)
    # nose: a slim lamp slit across the front, a low black intake, a thin lip
    for out in both(R(0.5, 0.5, 0.5, 0.035, 0.012)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.007, 2))
    parts.append(ps('intake', 'grille', R(0.0, 0.33, 1.0, 0.08, 0.03), body, 'x+', 0.004))
    parts.append(bp('lip', 'trim', (k.L2 - 0.06, 0, 0.19), (0.12, 1.5, 0.02), 0.006, 0))
    # pop-up lamps, raised: two wedge pods on the hood, each with a pair of lamps in its face
    from mathutils import Matrix
    slope = math.atan((top(1.25) - top(1.85)) / 0.6)
    for s in (1, -1):
        y0 = s * 0.5
        c = Vector((1.62, y0, top(1.62, y0) + 0.055))
        pod = bp('pod', 'paint', c, (0.3, 0.36, 0.11), 0.02, 1)
        pod.data.transform(Matrix.Translation(c) @ Matrix.Rotation(slope, 4, 'Y') @ Matrix.Translation(-c))
        parts.append(pod)
        f = Vector((c.x + 0.152, y0, c.z + 0.004))
        parts.append(bp('pod_face', 'gloss_black', f, (0.012, 0.32, 0.085), 0.006, 0))
        for dy in (-0.08, 0.08):
            parts.append(bp('head', 'head', (f.x + 0.007, y0 + dy, f.z), (0.006, 0.12, 0.06), 0.004, 0))
    # engine deck louvers
    for i in range(7):
        x0 = -1.4 - i * 0.085
        parts.append(bp('louver', 'gloss_black', (x0, 0, top(x0) + 0.004), (0.035, 1.0, 0.012), 0.004, 0))
    # tail: a full-width lamp grille, a plate, a black lower valance
    for i in range(-6, 7):
        if i == 0:
            continue
        u = i * 0.125
        parts.append(ps('tail', 'tail', R(u, 0.7, 0.1, 0.07, 0.015), body, 'x-', 0.007, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.45, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.28, 1.3, 0.1, 0.03), body, 'x-', 0.004))
    # a wing on two struts
    zt = top(-2.0)
    parts.append(bp('wing', 'paint', (-2.02, 0, zt + 0.17), (0.26, 1.6, 0.03), 0.012, 1))
    for s in (1, -1):
        parts.append(bp('strut', 'gloss_black', (-2.0, s * 0.55, zt + 0.08), (0.12, 0.025, 0.17), 0.006, 0))
        parts.append(bp('endplate', 'gloss_black', (-2.02, s * 0.8, zt + 0.17), (0.28, 0.012, 0.09), 0.004, 0))
    # twin center exhausts
    for s in (1, -1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.04, depth=0.1,
                                            location=(-k.L2 + 0.04, s * 0.12, 0.24), rotation=(0, math.pi / 2, 0))
        m = bpy.context.active_object
        m.data.materials.append(k.get_mat('chrome'))
        parts.append(m)
    # side: a long intake ahead of the rear wheel, a flush handle
    for ax in ('y-', 'y+'):
        parts.append(ps('handle', 'trim', R(-0.75, shoulder(-0.75) - 0.05, 0.12, 0.02, 0.008), body, ax, 0.006))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.08, location=(k.XA - 0.08, s * 0.86, shoulder(k.XA) + 0.08))
        m = bpy.context.active_object
        m.scale = (0.9, 0.8, 0.5)
        m.data.materials.append(k.get_mat('gloss_black'))
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.35, 0, 0.32), (1.9, 1.5, 0.14), 0.04, 0),
             bp('bulkhead', 'cabin', (-1.05, 0, 0.6), (0.08, 1.4, 0.5), 0.02, 0),
             bp('dash', 'cabin', (0.35, 0, 0.7), (0.4, 1.45, 0.14), 0.05, 1)]
    for s in (1, -1):
        y = s * 0.37
        parts.append(bp('seat', 'seat', (-0.3, y, 0.42), (0.5, 0.48, 0.12), 0.05, 1))
        sb = bp('back', 'seat', (-0.62, y, 0.72), (0.13, 0.46, 0.58), 0.05, 1)
        sb.rotation_euler = (0, -0.4, 0)
        parts.append(sb)
        parts.append(bp('door_in', 'cabin', (-0.25, s * 0.74, 0.58), (1.2, 0.05, 0.26), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.2, 0.37, 0.82), rotation=(0, math.pi / 2 - 0.6, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    """Shut lines: one door a side and the engine deck (the nose stays clean)."""
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.62), side(-0.95),
            ('Z', zb(0.0), (-0.95, 0.62), (0.55, 2), (0, 2)),
            ('X', -2.05, (-2.15, -1.95), (0, 0.7), (0.7, 2)),
            ('Y', 0.7, (-2.05, k.XG - 0.05), (0, 2), (0.8, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.7, 1.72, 0.12, 0.03), 'x-', 0.03, 'tail_lens')]
    for ax in ('y-', 'y+'):
        out.append((R(-0.62, 0.5, 0.36, 0.1, 0.04, skew=0.25), ax, 0.05, 'grille'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
