# Vehicle construction kit (prototype, alternative to the V5/V6 lofted skin).
#
# A vehicle is assembled from separate, physically plausible components, the
# way a real one is built and the way hard-surface artists model them:
#   - blocks: a side profile extruded across the width (cab, hood, box),
#     tapered (tumblehome) and given real bevels whose normals are hardened, so
#     flat panels stay flat and every edge catches a soft highlight;
#   - cuts: boolean grooves for shut lines and recesses for glass and grilles,
#     so doors and windows are part of the surface instead of stickers;
#   - parts: a component library (commercial and passenger wheels, mirrors on
#     arms, hinges, latches, lock rods, lamps, rails, tanks, axles) shared by
#     every family;
#   - bake: ambient occlusion baked into the vertex colors (Cycles, CPU);
#   - export: the game's packed parts (body, glass, lamps, wheel) through the
#     existing exporter in scripts/blender/kestrel.py.
# Families (box truck, sedan, ...) are short scripts that place components on
# a category template (scripts/blender-kit/<family>.py).
#
# Blender frame: X forward (game +x), Y left (game -z), Z up (game y).
import math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender'))
import bpy, bmesh
from mathutils import Vector, Matrix
import kestrel as K

MATS = K.MATS
MATS.update({
    'alu': ('ALLOY', (0.52, 0.53, 0.55)),          # extrusions, rails, posts
    'alu_dark': ('ALLOY', (0.25, 0.255, 0.26)),
    'steel_wheel': ('ALLOY', (0.62, 0.62, 0.6)),   # painted steel disc wheel
    'hub': ('TRIM', (0.05, 0.05, 0.055)),
    'chassis': ('TRIM', (0.012, 0.012, 0.013)),
    'black': ('TRIM', (0.02, 0.02, 0.022)),
    'seal': ('TRIM', (0.006, 0.006, 0.007)),
    'amber': ('GLOW', (0.95, 0.45, 0.04)),
    'reflector': ('TRIM', (0.4, 0.01, 0.01)),
    'tape_red': ('TRIM', (0.55, 0.02, 0.02)),
    'tape_white': ('TRIM', (0.8, 0.8, 0.78)),
    'box_skin': ('PAINT', (1.0, 1.0, 1.0)),        # the cargo box takes the truck's paint, as production does (TRIM read dark navy in shade; LIVERY's clear coat mirrored the sky)
    'reverse': ('TRIM', (0.55, 0.56, 0.58)),       # unlit clear reverse lens
    'mirror_glass': ('CHROME', (0.6, 0.62, 0.65)),
    'dash': ('CABIN', (0.035, 0.034, 0.036)),
})
get_mat, new_obj, apply_all, export, bake_ao = K.get_mat, K.new_obj, K.apply_all, K.export, K.bake_ao


def _select_only(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)


def _finish(ob, mat, smooth=True):
    if mat and not ob.data.materials:
        ob.data.materials.append(get_mat(mat))
    for p in ob.data.polygons:
        p.use_smooth = smooth
    return ob


def bevel(ob, width, segments=3, angle=None, harden=True, profile=0.5):
    """Real rounded edges: the flats stay flat (hardened normals), the edges catch light."""
    b = ob.modifiers.new('bev', 'BEVEL')
    b.width = width
    b.segments = segments
    b.profile = profile
    b.harden_normals = harden
    if angle is not None:
        b.limit_method = 'ANGLE'
        b.angle_limit = math.radians(angle)
    else:
        b.limit_method = 'NONE'
    b.miter_outer = 'MITER_ARC'
    apply_all(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def dice(bm, step):
    """Slice a convex solid on a grid of planes (step m) so baked occlusion stays local:
    a big flat face with only corner vertices would shade the whole panel from its corners."""
    for axis in range(3):
        lo = min(v.co[axis] for v in bm.verts)
        hi = max(v.co[axis] for v in bm.verts)
        n = int((hi - lo) / step)
        for i in range(1, n + 1):
            co = [0, 0, 0]
            co[axis] = lo + (hi - lo) * i / (n + 1)
            no = [0, 0, 0]
            no[axis] = 1
            geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
            bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)


def prism(name, mat, profile, y0, y1, taper=None, bev=0.0, seg=3, angle=None, step=0.0):
    """A side profile [(x, z), ...] (counter-clockwise seen from +Y) extruded from y0 to y1.
    taper(x, z) -> inward offset of that point's sides (tumblehome)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x, y0 + (taper(x, z) if taper else 0), z)) for x, z in profile]
    b = [bm.verts.new((x, y1 - (taper(x, z) if taper else 0), z)) for x, z in profile]
    n = len(profile)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if step:
        dice(bm, step)
        angle = angle or 25
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me)
    _finish(ob, mat, False)
    if bev:
        bevel(ob, bev, seg, angle)
    return ob


def block(name, mat, lo, hi, bev=0.0, seg=2, angle=None, step=0.0):
    """Axis-aligned box from corner lo to corner hi, optionally beveled."""
    c = [(lo[i] + hi[i]) / 2 for i in range(3)]
    s = [abs(hi[i] - lo[i]) for i in range(3)]
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation(c) @ Matrix.Diagonal((*s, 1)))
    if step:
        dice(bm, step)
        angle = angle or 25
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me)
    _finish(ob, mat, False)
    if bev:
        bevel(ob, min(bev, min(s) * 0.45), seg, angle)
    return ob


def cylinder(name, mat, center, radius, length, axis='Y', seg=16, bev=0.0, r2=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rot = {'X': Matrix.Rotation(math.pi / 2, 4, 'Y'), 'Y': Matrix.Rotation(math.pi / 2, 4, 'X'), 'Z': Matrix.Identity(4)}[axis]
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=radius, radius2=r2 if r2 is not None else radius,
                          depth=length, matrix=Matrix.Translation(center) @ rot)
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me)
    _finish(ob, mat, True)
    if bev:
        bevel(ob, bev, 2, 40)
    return ob


def lathe_obj(name, mats, prof, seg, center=(0, 0, 0), axis='Y'):
    """Revolve [(r, y, mat_index), ...] around the Y axis (wheels, hubs, lamps)."""
    me = bpy.data.meshes.new(name)
    for m in mats:
        me.materials.append(get_mat(m))
    bm = bmesh.new()
    rings = []
    for r, y, _ in prof:
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            ring.append(bm.verts.new((r * math.cos(a), y, r * math.sin(a))))
        rings.append(ring)
    for j in range(len(prof) - 1):
        for i in range(seg):
            k = (i + 1) % seg
            f = bm.faces.new((rings[j][i], rings[j][k], rings[j + 1][k], rings[j + 1][i]))
            f.material_index = prof[j][2]
            f.smooth = True
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if axis == 'X':
        bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=Matrix.Rotation(-math.pi / 2, 3, 'Z'))
    bmesh.ops.translate(bm, verts=bm.verts, vec=center)
    bm.to_mesh(me)
    bm.free()
    return new_obj(name, me)


def cut(target, cutter, keep_cutter=False):
    """Boolean difference (exact). The cut faces take the cutter's first material."""
    if cutter.data.materials:
        m = cutter.data.materials[0]
        if m.name not in [x.name for x in target.data.materials]:
            target.data.materials.append(m)
    b = target.modifiers.new('cut', 'BOOLEAN')
    b.operation = 'DIFFERENCE'
    b.object = cutter
    b.solver = 'EXACT'
    b.use_hole_tolerant = False
    apply_all(target)
    if not keep_cutter:
        bpy.data.objects.remove(cutter, do_unlink=True)
    return target


def groove(target, mat, lo, hi):
    """A shut line or recess: cut the box lo..hi out of target, lining it with mat."""
    c = block('cutter', mat, lo, hi)
    return cut(target, c)


def mirror_y(objs):
    """Copies mirrored to the other side (Y -> -Y), normals kept outward."""
    out = []
    for ob in objs:
        me = ob.data.copy()
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.scale(bm, vec=(1, -1, 1), verts=bm.verts)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(me)
        bm.free()
        c = new_obj(ob.name + '_m', me)
        c.matrix_world = ob.matrix_world.copy()
        out.append(c)
    return out


def join(objs, name):
    objs = [o for o in objs if o]
    _select_only(objs[0])
    for o in objs:
        o.select_set(True)
    bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = name
    return ob


# ---- component library -------------------------------------------------------

def commercial_wheel(R, W, rim_r, holes=8, studs=8, dish=0.05, color='steel_wheel', seg=40):
    """A steel disc wheel on a tall commercial tire: square-shouldered tread with
    grooves, a deep dish, a ring of hand holes, a hub dome and lug nuts.
    At the origin, axle along Y, outer face toward -Y (the game mirrors it)."""
    h = W / 2
    tire = [(rim_r + 0.01, -h + 0.03, 0)]
    # sidewall up to a square shoulder, then the tread with circumferential grooves
    for t in (0.15, 0.4, 0.7, 0.88, 0.97, 1.0):
        tire.append((rim_r + (R - rim_r) * t, -h + 0.015 + 0.02 * math.sin(t * math.pi) - 0.012 * t * t, 0))
    tread = [(R, -h + 0.02, 0), (R, -h * 0.4, 0), (R - 0.014, -h * 0.36, 0), (R - 0.014, -h * 0.28, 0), (R, -h * 0.24, 0),
             (R, h * 0.24, 0), (R - 0.014, h * 0.28, 0), (R - 0.014, h * 0.36, 0), (R, h * 0.4, 0), (R, h - 0.02, 0)]
    back = [(rim_r + (R - rim_r) * t, h - 0.015, 0) for t in (0.97, 0.6, 0.2)] + [(rim_r + 0.01, h - 0.03, 0)]
    prof = tire + tread + back
    t = lathe_obj('tire', ['tire', 'tire_hi'], prof, seg)
    # raised sidewall band, slightly lighter (sidewall lettering zone)
    for p in t.data.polygons:
        c = p.center
        r = math.hypot(c.x, c.z)
        if c.y < -h + 0.05 and rim_r + 0.06 < r < R - 0.06:
            p.material_index = 1
    # steel disc: rim flange, dished face, hand-hole ring, hub
    d = -h + dish
    rim = lathe_obj('rim', ['steel_wheel', 'hub', 'chrome'], [
        (rim_r + 0.012, -h + 0.03, 0), (rim_r, -h + 0.045, 0), (rim_r - 0.015, -h + 0.06, 0),
        (rim_r - 0.03, d + 0.01, 0), (rim_r * 0.78, d + 0.02, 0), (rim_r * 0.55, d - 0.005, 0),
        (rim_r * 0.42, d - 0.015, 1), (0.13, d - 0.02, 1), (0.11, d - 0.045, 2), (0.07, d - 0.075, 2), (0.0, d - 0.085, 2)], max(16, seg * 4 // 5))
    parts = [t, rim]
    # hand holes: dark slots in the dish
    for i in range(holes):
        a = 2 * math.pi * (i + 0.5) / holes
        r = rim_r * 0.66
        hb = block('hole', 'hub', (-0.035, d + 0.005, -0.05), (0.035, d + 0.03, 0.05), 0.02, 1)
        hb.rotation_euler = (0, -a, 0)
        hb.location = (r * math.cos(a), -0.012, r * math.sin(a))
        apply_xform(hb)
        parts.append(hb)
    for i in range(studs):
        a = 2 * math.pi * i / studs
        parts.append(cylinder('nut', 'chrome', (0.1 * math.cos(a), d - 0.035, 0.1 * math.sin(a)), 0.014, 0.03, 'Y', 6))
    w = join(parts, 'wheel')
    return w


def passenger_wheel(R, W, rim_r, spokes=5, color='rim', split=True, spoke_w=0.02, seg=40):
    """Multi-spoke alloy on a lower tire (passenger families). split: twin
    spokes (the original look); split=False: one broad spoke per position,
    spoke_w half-width at the rim (reads as a solid alloy at traffic range)."""
    h = W / 2
    prof = [(rim_r + 0.008, -h + 0.025, 0)]
    for t in (0.2, 0.5, 0.8, 0.95, 1.0):
        prof.append((rim_r + (R - rim_r) * t, -h + 0.012 + 0.015 * math.sin(t * math.pi), 0))
    prof += [(R, -h * 0.5, 0), (R - 0.008, -h * 0.42, 0), (R - 0.008, -h * 0.34, 0), (R, -h * 0.26, 0), (R, h * 0.26, 0),
             (R - 0.008, h * 0.34, 0), (R, h * 0.42, 0), (R, h - 0.02, 0)]
    prof += [(rim_r + (R - rim_r) * t, h - 0.012, 0) for t in (0.95, 0.5)] + [(rim_r + 0.008, h - 0.025, 0)]
    t = lathe_obj('tire', ['tire', 'tire_hi'], prof, seg)
    rim = lathe_obj('rim', [color, 'disc', 'chrome'], [
        (rim_r + 0.012, -h + 0.025, 0), (rim_r, -h + 0.038, 0), (rim_r - 0.01, -h + 0.05, 0), (rim_r - 0.012, h - 0.04, 0),
        (rim_r - 0.04, h - 0.04, 1), (0.06, h - 0.06, 1), (0.0, h - 0.06, 1)], seg * 9 // 10)
    hub = lathe_obj('hub', [color, 'chrome'], [(0.075, -h + 0.07, 0), (0.06, -h + 0.06, 0), (0.035, -h + 0.055, 1), (0.0, -h + 0.055, 1)], 20)
    parts = [t, rim, hub]
    for i in range(spokes):
        a = 2 * math.pi * i / spokes
        for side in ((-1, 1) if split else (0,)):
            w0, w1 = (0.014, spoke_w) if split else (spoke_w * 0.7, spoke_w)
            sp = prism('spoke', color, [(0.07, -w0), (rim_r - 0.01, -w1), (rim_r - 0.01, w1), (0.07, w0)], -0.016 if not split else -0.012, 0.012, bev=0.006, seg=2)
            sp.rotation_euler = (0, -(a + side * 0.13), 0)
            sp.location = (0, -h + 0.07, 0)
            apply_xform(sp)
            # dish the spoke: outer end toward the lip
            for v in sp.data.vertices:
                r = math.hypot(v.co.x, v.co.z)
                v.co.y = -h + 0.065 - 0.03 * (r - 0.07) / (rim_r - 0.08) + (v.co.y + h - 0.07)
            parts.append(sp)
    for i in range(5):
        a = 2 * math.pi * (i + 0.5) / 5
        parts.append(cylinder('nut', 'chrome', (0.05 * math.cos(a), -h + 0.052, 0.05 * math.sin(a)), 0.009, 0.014, 'Y', 6))
    parts.append(cylinder('disc', 'disc', (0, -h + 0.13, 0), rim_r - 0.05, 0.02, 'Y', 28))
    cal = block('caliper', 'caliper', (-0.06, -h + 0.1, rim_r - 0.13), (0.06, -h + 0.15, rim_r - 0.04), 0.02, 2)
    parts.append(cal)
    return join(parts, 'wheel')


def apply_xform(ob):
    _select_only(ob)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    return ob


def west_coast_mirror(x, y, z, side):
    """Tall commercial mirror on a tubular frame standing off the door."""
    s = 1 if side > 0 else -1
    head = block('mhead', 'black', (x - 0.05, s * (y + 0.12) - 0.06, z - 0.22), (x + 0.03, s * (y + 0.12) + 0.06, z + 0.22), 0.025, 3)
    glass = block('mglass', 'mirror_glass', (x - 0.058, s * (y + 0.12) - 0.05, z - 0.2), (x - 0.05, s * (y + 0.12) + 0.05, z + 0.2))
    convex = cylinder('mconvex', 'black', (x - 0.01, s * (y + 0.12), z - 0.36), 0.075, 0.06, 'X', 16, r2=0.065)
    arms = []
    for dz in (0.24, -0.24):
        arms.append(tube('marm', 'chrome', [(x + 0.06, s * (y - 0.02), z + dz * 0.8 - 0.05), (x + 0.0, s * (y + 0.12), z + dz)], 0.012, 6))
    return [head, glass, convex] + arms


def tube(name, mat, pts, r, seg=8):
    """A round tube along a polyline (rails, lock rods, grab handles)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    rings = []
    P = [Vector(p) for p in pts]
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        u = d.orthogonal().normalized()
        v = d.cross(u)
        rings.append([bm.verts.new(p + r * (math.cos(2 * math.pi * k / seg) * u + math.sin(2 * math.pi * k / seg) * v)) for k in range(seg)])
    for j in range(len(rings) - 1):
        for k in range(seg):
            bm.faces.new((rings[j][k], rings[j][(k + 1) % seg], rings[j + 1][(k + 1) % seg], rings[j + 1][k]))
    bm.faces.new(rings[0][::-1])
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return _finish(new_obj(name, me), mat, True)


def lamp(name, mat, center, size, axis, house='black', depth=0.03, bev=0.012):
    """A lens in its housing, facing along axis ('x+', 'x-', 'y+', 'y-')."""
    x, y, z = center
    a, s = axis[0], 1 if axis[1] == '+' else -1
    w, hgt = size
    if a == 'x':
        hb = block(name + '_h', house, (x - s * depth - 0.01, y - w / 2 - 0.012, z - hgt / 2 - 0.012), (x, y + w / 2 + 0.012, z + hgt / 2 + 0.012), bev, 2)
        ln = block(name, mat, (x - 0.004, y - w / 2, z - hgt / 2), (x + s * 0.006, y + w / 2, z + hgt / 2), bev * 0.6, 2)
    else:
        hb = block(name + '_h', house, (x - w / 2 - 0.012, y - s * depth - 0.01, z - hgt / 2 - 0.012), (x + w / 2 + 0.012, y, z + hgt / 2 + 0.012), bev, 2)
        ln = block(name, mat, (x - w / 2, y - 0.004, z - hgt / 2), (x + w / 2, y + s * 0.006, z + hgt / 2), bev * 0.6, 2)
    return hb, ln


def lod_report(objs, ratios=(0.5, 0.25)):
    """Triangle counts of automatic LOD levels (Decimate collapse), measured only."""
    dg = bpy.context.evaluated_depsgraph_get()
    base = 0
    for ob in objs:
        me = ob.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        base += len(me.loop_triangles)
        ob.evaluated_get(dg).to_mesh_clear()
    out = {'lod0': base}
    for r in ratios:
        tot = 0
        for ob in objs:
            c = ob.copy()
            c.data = ob.data.copy()
            bpy.context.scene.collection.objects.link(c)
            d = c.modifiers.new('dec', 'DECIMATE')
            d.ratio = r
            dg = bpy.context.evaluated_depsgraph_get()
            me = c.evaluated_get(dg).to_mesh()
            me.calc_loop_triangles()
            tot += len(me.loop_triangles)
            c.evaluated_get(dg).to_mesh_clear()
            bpy.data.objects.remove(c, do_unlink=True)
        out['lod_%g' % r] = tot
    return out


def tri_count(objs):
    dg = bpy.context.evaluated_depsgraph_get()
    n = 0
    for ob in objs:
        me = ob.evaluated_get(dg).to_mesh()
        me.calc_loop_triangles()
        n += len(me.loop_triangles)
        ob.evaluated_get(dg).to_mesh_clear()
    return n


def studio_render(path, views, target=(0, 0, 1.0), dist_scale=1.0, res=(960, 540), samples=32):
    """Neutral studio: grey sweep, key + fill + rim lights, same cameras for every model."""
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    w = sc.world or bpy.data.worlds.new('w')
    sc.world = w
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.6, 0.62, 0.66, 1)
    w.node_tree.nodes['Background'].inputs[1].default_value = 0.5
    for name, rot, e in (('key', (0.75, 0.15, 2.3), 3.2), ('fill', (1.0, -0.2, -0.9), 0.9), ('rim', (1.2, 0.0, 4.2), 1.6)):
        L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
        L.data.energy = e
        L.data.angle = 0.2
        L.rotation_euler = rot
        sc.collection.objects.link(L)
    me = bpy.data.meshes.new('floor')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=40)
    bm.to_mesh(me)
    bm.free()
    fl = new_obj('floor', me)
    fm = bpy.data.materials.new('floor_m')
    fb = fm.node_tree.nodes.get('Principled BSDF')
    fb.inputs['Base Color'].default_value = (0.35, 0.36, 0.38, 1)
    fb.inputs['Roughness'].default_value = 0.5
    me.materials.append(fm)
    sc.render.resolution_x, sc.render.resolution_y = res
    cam = new_obj('cam', bpy.data.cameras.new('cam'))
    sc.camera = cam
    cam.data.lens = 40
    base, ext = os.path.splitext(path)
    outs = []
    for name, pos in views:
        cam.location = Vector(pos) * dist_scale
        d = Vector(target) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = base + '-' + name + ext
        bpy.ops.render.render(write_still=True)
        outs.append(sc.render.filepath)
    return outs
