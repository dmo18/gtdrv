# The hero's head, modeled in headless Blender: an original adult face for
# the player character (never a likeness of anyone). A sphere cage shaped
# into a skull, subdivided, the face sculpted into it (brow ridge, sockets,
# cheekbones, nose, lips, chin), relaxed, then decimated so the triangles
# gather where the shape is. Ears, eyes and brows are their own pieces (the
# brows shrinkwrapped onto the skin). Ambient occlusion is baked into the
# vertex colors with Cycles.
# Run: python scripts/blender/hero_head.py --out build/models/hero-head.json
# Coordinates are the game's, relative to the head center: x forward,
# y up, z to the side (Blender: X forward, Y side, Z up). Sizes match
# src/render/personbody.js HEAD (rx 0.098, ry 0.118, rz 0.08).
import json, math, os, sys
import bpy, bmesh
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
OUT = args[args.index('--out') + 1] if '--out' in args else 'build/models/hero-head.json'
TARGET = int(args[args.index('--tris') + 1]) if '--tris' in args else 1250

RX, RY, RZ = 0.098, 0.08, 0.118  # Blender axes: X front, Y side, Z up
SKIN = (0.565, 0.278, 0.123)      # linear 0xc68e62
LIP = (0.36, 0.12, 0.085)         # a muted lip tone, close to the skin
BROW = (0.018, 0.010, 0.006)
EYE_W = (0.69, 0.62, 0.55)
IRIS = (0.068, 0.027, 0.010)
PUPIL = (0.004, 0.003, 0.002)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def g2(u, w, cu, cw, su, sw):
    a, b = (u - cu) / su, (w - cw) / sw
    return math.exp(-(a * a + b * b))


def relief(z, y):
    """Face relief toward +X (m) at height z and side y (mirrored)."""
    ay = abs(y)
    d = 0.0
    d += 0.0045 * g2(z, ay, 0.03, 0.03, 0.009, 0.02)        # brow ridge
    d -= 0.0065 * g2(z, ay, 0.012, 0.031, 0.011, 0.015)     # eye sockets
    d += 0.004 * g2(z, ay, -0.012, 0.047, 0.014, 0.014)     # cheekbones
    along = max(0.0, min(1.0, (0.02 - z) / 0.042))
    d += (0.004 + 0.015 * along * along) * g2(z, ay, -0.002, 0, 0.022, 0.0055 + 0.003 * along)  # bridge
    d += 0.008 * g2(z, ay, -0.021, 0, 0.0065, 0.0075)       # tip
    d += 0.0035 * g2(z, ay, -0.026, 0.011, 0.005, 0.005)    # wings
    d -= 0.002 * g2(z, ay, -0.033, 0.011, 0.004, 0.005)     # nostril crease
    d += 0.003 * g2(z, ay, -0.043, 0, 0.007, 0.02)          # philtrum
    d += 0.0025 * g2(z, ay, -0.053, 0, 0.011, 0.02)         # the muzzle under the lips
    d -= 0.003 * g2(z, ay, -0.068, 0, 0.005, 0.02)          # under the lip
    d += 0.0035 * g2(z, ay, -0.08, 0, 0.012, 0.018)         # chin
    return d


def skull(v):
    """The game's headDeform on a unit-sphere direction, scaled to the radii."""
    nx, ny, nz = v.x, v.y, v.z  # Blender: nz is up
    x, y, z = nx * RX, ny * RY, nz * RZ
    if nz < 0:
        t = -nz
        y *= 1 - 0.3 * t ** 1.4
        z *= 1 - 0.12 * t
        x *= (1 - 0.45 * t) if nx < 0 else (1 - 0.08 * t)
    elif nx < 0:
        x *= 1 + 0.08 * nz
    if nx > 0.55:
        x *= 0.97
    return Vector((x, y, z))


def build_skull():
    bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=20, radius=1)
    ob = bpy.context.active_object
    ob.name = 'head'
    for v in ob.data.vertices:
        v.co = skull(v.co.normalized())
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = 2
    bpy.ops.object.modifier_apply(modifier='sub')
    # Sculpt the face along +X; fade out round the sides.
    for v in ob.data.vertices:
        n = v.co.normalized()
        front = max(0.0, min(1.0, (n.x - 0.25) / 0.35))
        if front > 0:
            v.co.x += relief(v.co.z, v.co.y) * front
    sm = ob.modifiers.new('relax', 'CORRECTIVE_SMOOTH')
    sm.iterations = 3
    sm.factor = 0.25
    sm.use_only_smooth = True
    bpy.ops.object.modifier_apply(modifier='relax')
    return ob


def build_ear(side):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1)
    ob = bpy.context.active_object
    ob.name = f'ear{side}'
    for v in ob.data.vertices:
        c = v.co
        # A flat shell, wider at the top, the bowl pressed in on the outer face.
        x, y, z = c.x * 0.016, c.y * 0.006, c.z * 0.028
        x *= 1 + 0.25 * max(0.0, c.z)
        if c.y * side > 0.3:
            y -= side * 0.004 * max(0.0, 1 - (c.x * c.x + (c.z + 0.1) ** 2) * 1.6)
        v.co = Vector((x, y, z))
    ob.rotation_euler = (0, math.radians(-12), math.radians(-side * 14))
    ob.location = (-0.012, side * 0.079, -0.002)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def eye_parts():
    """[(object, color)] for both eyes: white ball, iris, pupil."""
    out = []
    for side in (-1, 1):
        ey, ez = side * 0.031, 0.011
        fx = surface_x(ez, ey)
        for name, r, dx, col, seg in (
            ('white', (0.0095, 0.0135, 0.0085), -0.0075, EYE_W, 10),
            ('iris', (0.0016, 0.006, 0.006), 0.0032, IRIS, 8),
            ('pupil', (0.0008, 0.0024, 0.0024), 0.0045, PUPIL, 6),
        ):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(4, seg // 2), radius=1)
            ob = bpy.context.active_object
            ob.scale = r
            ob.location = (fx + dx, ey, ez - 0.0005 * (name != 'white'))
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            out.append((ob, col))
    return out


def surface_x(z, y):
    """Front surface x of the sculpted skull at height z, side y."""
    dz, dy = z / RZ, y / RY
    base = RX * 0.97 * math.sqrt(max(0.0, 1 - dz * dz - dy * dy))
    return base + relief(z, y)


def build_brows(head):
    obs = []
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=5, radius=1)
        ob = bpy.context.active_object
        for v in ob.data.vertices:
            c = v.co
            y = c.y * 0.022
            u = y / 0.022
            z = c.z * 0.0042 - u * u * 0.004 + side * y * 0.05
            v.co = Vector((c.x * 0.003, y, z))
        ob.location = (surface_x(0.034, side * 0.031), side * 0.031, 0.034)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        sw = ob.modifiers.new('wrap', 'SHRINKWRAP')
        sw.target = head
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.wrap_mode = 'OUTSIDE_SURFACE'
        sw.offset = 0.0012
        bpy.ops.object.modifier_apply(modifier='wrap')
        obs.append(ob)
    return obs


def build_lips(head):
    """Upper and lower lip: one-sided patches shrinkwrapped onto the muzzle
    (a closed shell there z-fights with the skin behind it)."""
    obs = []
    for zc, h, w, col in ((-0.0497, 0.0036, 0.019, LIP), (-0.0577, 0.0045, 0.016, tuple(c * 1.08 for c in LIP))):
        bpy.ops.mesh.primitive_grid_add(x_subdivisions=10, y_subdivisions=4, size=2)
        ob = bpy.context.active_object
        for v in ob.data.vertices:
            gx, gy = v.co.x, v.co.y
            y = gx * w
            z = zc + gy * h * (1 - 0.45 * gx * gx) + gx * gx * 0.0025  # corners narrow and turn up
            v.co = Vector((surface_x(z, y) + 0.01, y, z))
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bm.normal_update()
        if sum(f.normal.x for f in bm.faces) < 0:
            bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
        bm.to_mesh(ob.data)
        bm.free()
        sw = ob.modifiers.new('wrap', 'SHRINKWRAP')
        sw.target = head
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.wrap_mode = 'OUTSIDE_SURFACE'
        sw.offset = 0.0009
        bpy.ops.object.modifier_apply(modifier='wrap')
        obs.append((ob, col))
    return obs


def paint(head):
    """Base colors on the skin: lips, a lid shadow, cheek warmth."""
    me = head.data
    attr = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    cheek = tuple(s + (t - s) * 0.1 for s, t in zip(SKIN, (0.578, 0.145, 0.102)))
    for v in me.vertices:
        z, y = v.co.z, v.co.y
        ay = abs(y)
        front = max(0.0, min(1.0, (v.co.normalized().x - 0.25) / 0.35))
        ck = g2(z, ay, -0.025, 0.045, 0.016, 0.016) * front
        c = [s + (k - s) * ck for s, k in zip(SKIN, cheek)]
        dim = 1 - 0.14 * g2(z, ay, 0.016, 0.031, 0.008, 0.016) * front
        attr.data[v.index].color = (c[0] * dim, c[1] * dim, c[2] * dim, 1)


def solid_color(ob, col):
    attr = ob.data.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for i in range(len(ob.data.vertices)):
        attr.data[i].color = (*col, 1)


def bake_ao(objs):
    """Ambient occlusion from the whole head (eyes, ears, brows included)
    into a second color attribute on each object."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = 64
    sc.render.bake.use_selected_to_active = False
    for ob in objs:
        a = ob.data.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        ob.data.color_attributes.active_color = a
        mat = bpy.data.materials.new('m')
        ob.data.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in objs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 0.05
    bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')


def decimate(ob, tris):
    have = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if have <= tris:
        return
    d = ob.modifiers.new('dec', 'DECIMATE')
    d.ratio = tris / have
    d.use_symmetry = True
    d.symmetry_axis = 'Y'
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.modifier_apply(modifier='dec')


def export(parts):
    """parts: [(object, kind)]. Game axes: (x, y, z) = (X, Z, Y); the swap
    mirrors, so triangle winding is reversed."""
    out = {'parts': []}
    for ob, kind in parts:
        me = ob.data
        me.calc_loop_triangles()
        col = me.color_attributes['col']
        ao = me.color_attributes.get('ao')
        pos, nor, rgb = [], [], []
        for v in me.vertices:
            pos += [round(v.co.x, 5), round(v.co.z, 5), round(v.co.y, 5)]
            n = v.normal
            nor += [round(n.x, 4), round(n.z, 4), round(n.y, 4)]
            c = col.data[v.index].color
            k = ao.data[v.index].color[0] if ao else 1.0
            k = 0.7 + 0.3 * k  # keep the occlusion soft
            rgb += [round(c[0] * k, 4), round(c[1] * k, 4), round(c[2] * k, 4)]
        idx = []
        for t in me.loop_triangles:
            a, b, c = t.vertices
            idx += [a, c, b]
        out['parts'].append({'kind': kind, 'position': pos, 'normal': nor, 'color': rgb, 'index': idx})
    out['triangles'] = sum(len(p['index']) // 3 for p in out['parts'])
    os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
    with open(OUT, 'w') as f:
        json.dump(out, f, separators=(',', ':'))
    print('hero head:', out['triangles'], 'triangles ->', OUT)


def main():
    reset()
    head = build_skull()
    brows = build_brows(head)
    lips = build_lips(head)
    ears = [build_ear(-1), build_ear(1)]
    eyes = eye_parts()
    decimate(head, TARGET)
    for ob in [head] + ears + brows + [e for e, _ in eyes + lips]:
        for p in ob.data.polygons:
            p.use_smooth = True
    paint(head)
    for e in ears:
        solid_color(e, tuple(s * 0.95 for s in SKIN))
    for b in brows:
        solid_color(b, BROW)
    for e, c in eyes + lips:
        solid_color(e, c)
    bake_ao([head] + ears)
    export([(head, 'skin')] + [(e, 'skin') for e in ears] + [(b, 'brow') for b in brows] + [(e, 'eye') for e, _ in eyes] + [(e, 'lip') for e, _ in lips])


main()
