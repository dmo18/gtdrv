# The hero's head, modeled in headless Blender: an original adult face for
# the player character (never a likeness of anyone). A sphere cage shaped
# into a skull, subdivided, the face sculpted into it (brow ridge, wide sockets,
# round cheeks, a small nose, full closed lips, chin), relaxed, then reduced
# with the face keeping its triangles. The lips are painted on the skin. Ears,
# eyes (white, iris, pupil, glint, an upper lid with a lash edge) and brows are
# their own pieces (the brows shrinkwrapped onto the skin). Ambient occlusion is baked into the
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
TARGET = int(args[args.index('--tris') + 1]) if '--tris' in args else 1560

RX, RY, RZ = 0.098, 0.08, 0.118  # Blender axes: X front, Y side, Z up
SKIN = (0.565, 0.278, 0.123)      # linear 0xc68e62
LIP = (0.36, 0.12, 0.085)         # a muted lip tone, close to the skin
BROW = (0.018, 0.010, 0.006)
EYE_W = (0.69, 0.62, 0.55)
IRIS = (0.068, 0.027, 0.010)
PUPIL = (0.004, 0.003, 0.002)
LASH = (0.006, 0.004, 0.003)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def g2(u, w, cu, cw, su, sw):
    a, b = (u - cu) / su, (w - cw) / sw
    return math.exp(-(a * a + b * b))


def relief(z, y):
    """Face relief toward +X (m) at height z and side y (mirrored). Soft,
    full forms: wide eye sockets under a low brow, round cheeks, a small
    nose, full lips closed on a mouth line, a clear chin."""
    ay = abs(y)
    d = 0.0
    d += 0.0035 * g2(z, ay, 0.031, 0.03, 0.009, 0.024)       # brow ridge
    d -= 0.0075 * g2(z, ay, 0.011, 0.032, 0.012, 0.019)      # eye sockets
    d += 0.0045 * g2(z, ay, -0.014, 0.046, 0.017, 0.017)     # cheekbones
    d += 0.003 * g2(z, ay, -0.036, 0.036, 0.018, 0.018)      # the cheek's fullness beside the mouth
    along = max(0.0, min(1.0, (0.02 - z) / 0.042))
    d += (0.003 + 0.011 * along * along) * g2(z, ay, -0.002, 0, 0.022, 0.006 + 0.003 * along)  # bridge
    d += 0.0065 * g2(z, ay, -0.021, 0, 0.007, 0.0085)        # tip
    d += 0.003 * g2(z, ay, -0.025, 0.011, 0.0055, 0.0055)    # wings
    d -= 0.0015 * g2(z, ay, -0.033, 0.012, 0.004, 0.005)     # nostril crease
    d += 0.0018 * g2(z, ay, -0.044, 0, 0.008, 0.028)         # the muzzle
    d += 0.0016 * g2(z - ay * ay * 6.0, ay, -0.0488, 0, 0.0034, 0.024)       # upper lip
    d -= 0.0014 * g2(z - ay * ay * 6.0, ay, -0.0535, 0, 0.0013, 0.027)        # the mouth line
    d += 0.0022 * g2(z - ay * ay * 6.0, ay, -0.0585, 0, 0.0042, 0.019)       # lower lip
    d -= 0.0028 * g2(z, ay, -0.068, 0, 0.005, 0.02)          # under the lip
    d += 0.0045 * g2(z, ay, -0.081, 0, 0.012, 0.017)         # chin
    d += 0.002 * g2(z, ay, -0.066, 0.04, 0.014, 0.014)       # jaw corners
    return d


def lip_of(z, y):
    """0..1: how much of the skin at (z, y) is lip (upper and lower, corners turned up a little)."""
    ay = abs(y)
    zz = z - ay * ay * 6.0  # the corners turn up: an easy half smile
    w = max(0.0, 1 - (ay / 0.027) ** 2.2)
    up = max(0.0, 1 - abs(zz + 0.0495) / (0.0046 * (0.35 + 0.65 * w))) if w > 0 else 0.0
    lo = max(0.0, 1 - abs(zz + 0.0582) / (0.0056 * (0.3 + 0.7 * w))) if w > 0 else 0.0
    return min(1.0, 2.2 * max(up, lo * (ay < 0.023))) * (w > 0)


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
    sm.iterations = 2
    sm.factor = 0.2
    sm.use_only_smooth = True
    bpy.ops.object.modifier_apply(modifier='relax')
    # The face keeps its triangles when the head is reduced (the back of the skull gives them up).
    vg = ob.vertex_groups.new(name='face')
    for v in ob.data.vertices:
        n = v.co.normalized()
        front = max(0.0, min(1.0, (n.x - 0.1) / 0.5))
        mid = g2(v.co.z, abs(v.co.y), -0.02, 0, 0.06, 0.05)
        vg.add([v.index], min(1.0, 0.15 + 0.85 * front * (0.45 + 0.55 * mid)), 'REPLACE')
    return ob


def build_ear(side):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=10, ring_count=6, radius=1)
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


EYE_Y, EYE_Z = 0.0325, 0.0105


def eye_parts():
    """[(object, color)] for both eyes: a large white, iris, pupil, a glint,
    and an upper lid in the skin's tone with a dark lash edge (a relaxed
    look, not a stare)."""
    out = []
    for side in (-1, 1):
        ey, ez = side * EYE_Y, EYE_Z
        fx = surface_x(ez, ey)
        for name, r, dx, dz, col, seg in (
            ('white', (0.0095, 0.0148, 0.0102), -0.0062, 0, EYE_W, 12),
            ('iris', (0.0016, 0.0074, 0.0074), 0.0034, -0.0006, IRIS, 10),
            ('pupil', (0.0008, 0.0032, 0.0032), 0.0047, -0.0006, PUPIL, 8),
            ('glint', (0.0005, 0.0012, 0.0012), 0.0052, 0.0022, (1.0, 1.0, 1.0), 4),
        ):
            bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=max(3, seg // 2), radius=1)
            ob = bpy.context.active_object
            ob.scale = r
            ob.location = (fx + dx, ey + (0.0022 if name == 'glint' else 0), ez + dz)
            bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
            if name == 'white':
                # Only the front of the ball is ever seen.
                bm = bmesh.new()
                bm.from_mesh(ob.data)
                bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x < fx - 0.0075], context='VERTS')
                bm.to_mesh(ob.data)
                bm.free()
            out.append((ob, col))
        # The upper lid: the top of a slightly larger ball, down over the white's upper third.
        bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, radius=1)
        lid = bpy.context.active_object
        lid.scale = (0.0106, 0.0162, 0.0114)
        lid.location = (fx - 0.0062, ey, ez)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        bm = bmesh.new()
        bm.from_mesh(lid.data)
        cut = ez + 0.0036
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < cut - 0.0005 or v.co.x < fx - 0.006], context='VERTS')
        bm.to_mesh(lid.data)
        bm.free()
        attr = lid.data.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
        for v in lid.data.vertices:
            edge = v.co.z < cut + 0.0022
            attr.data[v.index].color = (*(LASH if edge else tuple(c * 0.86 for c in SKIN)), 1)
        out.append((lid, None))
    return out


def surface_x(z, y):
    """Front surface x of the sculpted skull at height z, side y."""
    dz, dy = z / RZ, y / RY
    base = RX * 0.97 * math.sqrt(max(0.0, 1 - dz * dz - dy * dy))
    return base + relief(z, y)


def build_brows(head):
    obs = []
    for side in (-1, 1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=8, ring_count=4, radius=1)
        ob = bpy.context.active_object
        for v in ob.data.vertices:
            c = v.co
            y = c.y * 0.021
            u = y / 0.021
            # Thicker toward the nose, tapering and falling toward the temple.
            z = c.z * 0.0036 * (1 - 0.35 * side * u) - u * u * 0.0032 + side * y * 0.025
            v.co = Vector((c.x * 0.003, y, z))
        ob.location = (surface_x(0.0335, side * 0.033), side * 0.033, 0.0335)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        sw = ob.modifiers.new('wrap', 'SHRINKWRAP')
        sw.target = head
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.wrap_mode = 'OUTSIDE_SURFACE'
        sw.offset = 0.0012
        bpy.ops.object.modifier_apply(modifier='wrap')
        obs.append(ob)
    return obs


def paint(head):
    """Base colors on the skin: the lips and the mouth line, a lid shadow, cheek warmth."""
    me = head.data
    attr = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    cheek = tuple(s + (t - s) * 0.1 for s, t in zip(SKIN, (0.578, 0.145, 0.102)))
    for v in me.vertices:
        z, y = v.co.z, v.co.y
        ay = abs(y)
        front = max(0.0, min(1.0, (v.co.normalized().x - 0.25) / 0.35))
        ck = g2(z, ay, -0.025, 0.045, 0.016, 0.016) * front
        c = [s + (k - s) * ck for s, k in zip(SKIN, cheek)]
        dim = 1 - 0.1 * g2(z, ay, 0.016, 0.031, 0.008, 0.016) * front
        lk = lip_of(z, y) * front
        line = 1 - 0.35 * g2(z - ay * ay * 6.0, ay, -0.0535, 0, 0.0011, 0.027) * front
        c = [(a + (b - a) * lk) * dim * line for a, b in zip(c, LIP)]
        attr.data[v.index].color = (c[0], c[1], c[2], 1)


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
    d.vertex_group = 'face'
    d.invert_vertex_group = True
    d.vertex_group_factor = 6.0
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
    ears = [build_ear(-1), build_ear(1)]
    eyes = eye_parts()
    paint(head)  # before the reduction: the lips' edge is painted on the dense skin and kept by it
    decimate(head, TARGET)
    for ob in [head] + ears + brows + [e for e, _ in eyes]:
        for p in ob.data.polygons:
            p.use_smooth = True
    for e in ears:
        solid_color(e, tuple(s * 0.95 for s in SKIN))
    for b in brows:
        solid_color(b, BROW)
    for e, c in eyes:
        if c:
            solid_color(e, c)
    bake_ao([head] + ears)
    export([(head, 'skin')] + [(e, 'skin') for e in ears] + [(b, 'brow') for b in brows] + [(e, 'eye') for e, _ in eyes])


main()
