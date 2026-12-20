# Blender Lab, Blender step (headless, pip bpy): prepares one fleet car for
# the game's own level reduction (src/render/lablod.js reduceFleet), so every
# level keeps its exact triangle budget and the reducer that already protects
# seams, lamps and silhouettes:
#   - hidden geometry removed: faces no outside camera can see (the cabin and
#     seats behind the glass, which the lighter levels draw opaque, the
#     underside, the inner wheel faces), so the whole budget goes to the
#     surface players actually see;
#   - ambient occlusion baked into the vertex colors with the wheels and a
#     ground plane in place (wheel wells, sills, seams, under the bumpers).
# Tried first and dropped: Blender's own Decimate at these targets (1,000
# and 500 triangles) tore the bodies and spiked the wheels; the game's
# edge collapse does far better on these meshes.
# Input and output are reduceFleet input JSON (scripts/blender-lab/dump.mjs).
#   python scripts/blender-lab/prepare.py <in.json> <out.json> [--gain 0.45]
import json, math, os, sys, time
import bpy, bmesh
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

T0 = time.time()
log = lambda *a: print(f'[{time.time() - T0:6.1f}s]', *a, flush=True)
src, dst = sys.argv[1], sys.argv[2]
arg = lambda k, d: float(sys.argv[sys.argv.index('--' + k) + 1]) if '--' + k in sys.argv else d
GAIN = arg('gain', 0.45)         # full occlusion darkens to 1 - GAIN
SAMPLES = int(os.environ.get('AO_SAMPLES', '64'))

bpy.ops.wm.read_factory_settings(use_empty=True)
data = json.load(open(src))


def mesh(name, parts):
    """One object from game parts, welded, with corner colors and face classes."""
    P, C, N, K, I = [], [], [], [], []
    for p in parts:
        n0 = len(P) // 3
        P += p['position']
        n = len(p['position']) // 3
        for i in range(n):
            C += p['color'][i * 3:i * 3 + 3]
            N += p['normal'][i * 3:i * 3 + 3]
            K.append(int(p['cls'][i]))
        I += [v + n0 for v in p['index']]
    # Weld by position here (bmesh remove_doubles stalls for minutes on some
    # of these meshes): one vertex per 0.1 mm cell; corner colors and face
    # classes keep the seams.
    ids, V, F, FK, FC, FN = {}, [], [], [], [], []
    for t in range(0, len(I), 3):
        tri = []
        for v in I[t:t + 3]:
            key = (round(P[v * 3] * 1e4), round(P[v * 3 + 1] * 1e4), round(P[v * 3 + 2] * 1e4))
            w = ids.get(key)
            if w is None:
                w = ids[key] = len(V)
                V.append((P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))
            tri.append(w)
        if len(set(tri)) < 3:
            continue
        F.append(tri)
        FK.append(K[I[t]])
        FC.append([C[v * 3:v * 3 + 3] for v in I[t:t + 3]])
        FN.append([N[v * 3:v * 3 + 3] for v in I[t:t + 3]])
    me = bpy.data.meshes.new(name)
    me.from_pydata(V, [], F)
    col = me.color_attributes.new('col', 'FLOAT_COLOR', 'CORNER')
    cls = me.attributes.new('cls', 'INT', 'FACE')
    nrm = me.attributes.new('nrm', 'FLOAT_VECTOR', 'CORNER')
    for poly in me.polygons:
        cls.data[poly.index].value = FK[poly.index]
        for j, li in enumerate(poly.loop_indices):
            c = FC[poly.index][j]
            col.data[li].color = (c[0], c[1], c[2], 1)
            nrm.data[li].vector = FN[poly.index][j]
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def directions(n):
    """n directions spread evenly over the sphere (Fibonacci)."""
    g = math.pi * (3 - math.sqrt(5))
    out = []
    for i in range(n):
        y = 1 - 2 * (i + 0.5) / n
        r = math.sqrt(1 - y * y)
        out.append(Vector((math.cos(g * i) * r, y, math.sin(g * i) * r)))
    return out


DIRS = directions(int(os.environ.get('CULL_RAYS', '96')))


def cull_hidden(ob, tree, xf=Matrix.Identity(4)):
    """Delete faces no outside camera can see: from the face's center and
    three inner points, every ray (DIRS) hits the car or the ground. The
    lighter levels draw the glass opaque, so the cabin, the seats, the
    underside and the inner wheel faces only cost triangles there."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    gone = []
    for f in bm.faces:
        c = f.calc_center_median()
        pts = [c] + [c.lerp(v.co, 0.7) for v in f.verts]
        seen = False
        for p in pts:
            q = xf @ p
            for d in DIRS:
                if tree.ray_cast(q + d * 0.003, d, 30.0)[0] is None:
                    seen = True
                    break
            if seen:
                break
        if not seen:
            gone.append(f)
    for f in gone:  # bmesh.ops.delete crashes headless on some of these meshes
        bm.faces.remove(f)
    bm.to_mesh(ob.data)
    bm.free()
    return len(gone)


def scene_tree(objs):
    V, F = [], []
    for o in objs:
        mw = o.matrix_world
        n0 = len(V)
        V += [mw @ v.co for v in o.data.vertices]
        F += [[n0 + i for i in p.vertices] for p in o.data.polygons]
    return BVHTree.FromPolygons(V, F, epsilon=0.0)


def tris(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def export(ob, gain):
    """reduceFleet part arrays: one vertex per corner (the reducer welds)."""
    me = ob.data
    me.calc_loop_triangles()
    col = me.attributes['col'].data
    cls = me.attributes['cls'].data
    nrm = me.attributes['nrm'].data
    ao = me.attributes.get('ao')
    P, N, C, K, I = [], [], [], [], []
    for t in me.loop_triangles:
        k = cls[t.polygon_index].value
        for li, vi in zip(t.loops, t.vertices):
            a = 1 - gain + gain * ao.data[vi].color[0] if ao is not None and gain > 0 else 1.0
            co, n, c = me.vertices[vi].co, nrm[li].vector, col[li].color
            I.append(len(K))
            P += [round(co.x, 5), round(co.y, 5), round(co.z, 5)]
            N += [round(n.x, 4), round(n.y, 4), round(n.z, 4)]
            C += [round(c[0] * a, 4), round(c[1] * a, 4), round(c[2] * a, 4)]
            K.append(k)
    return {'position': P, 'normal': N, 'color': C, 'cls': K, 'index': I}


body = mesh('body', [data['body'], data['glass']])
wheel = mesh('wheel', [data['wheel']])
wheels = []
for a in data['at']:
    w = wheel.copy()
    bpy.context.scene.collection.objects.link(w)
    w.location = (a['x'], a['y'], a['z'])
    if a.get('flip'):
        w.rotation_euler = (0, math.pi, 0)
    wheels.append(w)
gme = bpy.data.meshes.new('ground')
gme.from_pydata([(-8, 0, -8), (8, 0, -8), (8, 0, 8), (-8, 0, 8)], [], [(0, 1, 2, 3)])
ground = bpy.data.objects.new('ground', gme)
bpy.context.scene.collection.objects.link(ground)
bpy.context.view_layer.update()
full = {'body': tris(body), 'wheel': tris(wheel)}
cut = {'body': 0, 'wheel': 0}
if os.environ.get('CULL', '1') != '0':
    tree = scene_tree([body] + wheels + [ground])
    cut = {'body': cull_hidden(body, tree), 'wheel': cull_hidden(wheel, tree, wheels[0].matrix_world)}
log('hidden faces removed', cut, 'of', full)
if GAIN > 0:
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.world = bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 0.4
    for ob in (body, wheel):
        me = ob.data
        me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes['ao']
        bpy.context.view_layer.objects.active = ob
        for o in sc.objects:
            o.select_set(o == ob)
        sc.render.bake.target = 'VERTEX_COLORS'
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')
    log('occlusion baked')
empty = {'position': [], 'normal': [], 'color': [], 'cls': [], 'index': []}
out = {'key': data['key'], 'body': export(body, GAIN), 'glass': empty, 'lamps': data['lamps'],
       'wheel': export(wheel, GAIN * 0.6), 'at': data['at'],
       'stats': {'full': full, 'hidden': cut}}
os.makedirs(os.path.dirname(dst) or '.', exist_ok=True)
json.dump(out, open(dst, 'w'))
print(data['key'], 'visible triangles', {k: full[k] - cut[k] for k in full})
