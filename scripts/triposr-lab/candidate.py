# Phase 2: turn a raw TripoSR mesh into a Kestrel body candidate in Blender.
# TripoSR gives a starting surface only; this script repairs it with the
# construction kit's own tools and the game's real Kestrel dimensions:
#  1. align: principal axes (length, width, height), up from the wider base,
#     front from the input camera (TripoSR's input camera sits on its +x axis);
#  2. fit the sports spec box exactly (4.55 x 1.93 x 1.23 m, ground at z = 0);
#  3. symmetry: keep the side the camera saw, mirror it (the hidden side is a guess);
#  4. watertight voxel remesh, volume-preserving smoothing (no marching-cube
#     steps), decimation to the body budget, sharp edges by angle;
#  5. materials from TripoSR's vertex colours: dark above the belt = glass,
#     dark below = trim, the rest paint (no texture: every defect stays visible);
#  6. baked wheels removed: arches cut at the real axles (x = +-1.36, r 0.34),
#     dark liners; the production wheel and lamp parts are reused unchanged so
#     the game's animated wheels, lamp housings and glow stay the same;
#  7. dark cabin block behind the glass, ambient occlusion as the cage generator.
# Writes the kit export format (build/blender-kit/<id>.json, then
# scripts/blender-kit/pack.mjs) and <id>.measure.json, plus the lamp fit
# (how far the reused production lamps sit from the new surface).
#   python scripts/triposr-lab/candidate.py mesh.ply prod.json --out build/blender-kit/kestrel.json
#     [--azim -38] [--voxel 0.012] [--body 22000] [--check dir]
import math, os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, '..', 'blender-kit'))
import bpy, bmesh
from mathutils import Vector, Matrix, kdtree
from mathutils.bvhtree import BVHTree
import kit

src, prod = sys.argv[1], sys.argv[2]
arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
DST = arg('out', 'build/blender-kit/kestrel.json')
AZIM = float(arg('azim', -38))
VOXEL = float(arg('voxel', 0.012))
BODY = int(arg('body', 22000))
CHECK = arg('check', None)
L, W, H = 4.55, 1.93, 1.23               # VEHICLE_SPECS sports, cage_designs.json kestrel final
AX, WR, ARCH, AZ = 1.36, 0.34, 0.40, 0.82
BELT = 0.66                              # below: dark is trim; above: dark is glass
rep = {'source': os.path.basename(src)}

bpy.ops.wm.read_factory_settings(use_empty=True)
kit.K._mats.clear()
bpy.ops.wm.ply_import(filepath=src)
raw = bpy.context.selected_objects[0]
me = raw.data
n = len(me.vertices)
V = [Vector(v.co) for v in me.vertices]
ca = me.color_attributes[0] if me.color_attributes else None
# sRGB values as TripoSR wrote them (a byte colour's .color is linear and reads far too dark)
get = (lambda d: d.color_srgb[:3]) if ca and hasattr(ca.data[0], 'color_srgb') else (lambda d: d.color[:3])
cols = [tuple(get(ca.data[i])) for i in range(n)] if ca and ca.domain == 'POINT' else [(0.5, 0.5, 0.5)] * n

# 1. principal axes (3x3 covariance, power iteration on a symmetric matrix)
c = sum(V, Vector()) / n
C = Matrix(((0, 0, 0), (0, 0, 0), (0, 0, 0)))
for v in V:
    d = v - c
    for i in range(3):
        for j in range(3):
            C[i][j] += d[i] * d[j] / n


def eig(M):
    vecs = []
    A = M.copy()
    for _ in range(3):
        x = Vector((0.6, 0.5, 0.4))
        for _ in range(200):
            x = A @ x
            for u in vecs:
                x -= u * x.dot(u)
            x.normalize()
        lam = x.dot(M @ x)
        vecs.append(x.copy())
    return vecs


e_len, e_mid, e_small = eig(C)
ext = lambda e: max(v.dot(e) for v in V) - min(v.dot(e) for v in V)
# height is the smaller of the two cross axes for a low sports car (1.23 vs 1.93)
e_up, e_w = (e_small, e_mid) if ext(e_small) < ext(e_mid) else (e_mid, e_small)
# up: the base (wheels, sills) is wider than the roof
hs = sorted(v.dot(e_up) for v in V)
lo_h, hi_h = hs[int(0.12 * n)], hs[int(0.88 * n)]
spread = lambda sel: (max(sel) - min(sel)) if sel else 0
wb = spread([v.dot(e_w) for v in V if v.dot(e_up) <= lo_h])
wt = spread([v.dot(e_w) for v in V if v.dot(e_up) >= hi_h])
if wt > wb:
    e_up = -e_up
if os.environ.get('FLIPZ') == '1':
    e_up = -e_up
# front: the input camera (TripoSR's +x) saw the front three-quarter
if e_len.dot(Vector((1, 0, 0))) < 0:
    e_len = -e_len
if os.environ.get('FLIPX') == '1':
    e_len = -e_len
e_up = (e_up - e_len * e_up.dot(e_len)).normalized()
e_w = e_up.cross(e_len)                  # Blender frame: x forward, y left, z up
R = Matrix((e_len, e_w, e_up))
cam = R @ Vector((1, 0, 0))
side = -1 if cam.y < 0 else 1            # the side the camera saw
rep['align'] = {'camera_in_car_frame': [round(x, 3) for x in cam], 'seen_side': 'right' if side < 0 else 'left',
                'camera_azimuth_deg': round(math.degrees(math.atan2(cam.y, cam.x)), 1), 'expected_azimuth_deg': AZIM,
                'camera_elevation_deg': round(math.degrees(math.asin(max(-1, min(1, cam.z)))), 1), 'base_vs_roof_spread': [round(wb, 3), round(wt, 3)]}
P = [R @ (v - c) for v in V]
lo = Vector([min(p[i] for p in P) for i in range(3)])
hi = Vector([max(p[i] for p in P) for i in range(3)])
S = Vector((L / (hi.x - lo.x), W / (hi.y - lo.y), H / (hi.z - lo.z)))
rep['align']['raw_proportions_LWH'] = [round(hi[i] - lo[i], 4) for i in range(3)]
rep['align']['scale_xyz'] = [round(s, 3) for s in S]
mid = (lo + hi) / 2
P = [Vector(((p.x - mid.x) * S.x, (p.y - mid.y) * S.y, (p.z - lo.z) * S.z)) for p in P]
for v, p in zip(me.vertices, P):
    v.co = p
me.update()

# colour lookup in the fitted frame, both sides (the mirror reuses the seen side)
kd = kdtree.KDTree(2 * n)
CL = []
k = 0
for p, col in zip(P, cols):
    if p.y * side >= -0.02:
        kd.insert(p, k); CL.append(col); k += 1
        kd.insert(Vector((p.x, -p.y, p.z)), k); CL.append(col); k += 1
kd.balance()

# 3. symmetry: cut at y = 0, keep the seen side, mirror
bm = bmesh.new()
bm.from_mesh(me)
geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0), plane_no=(0, 1, 0), clear_outer=side < 0, clear_inner=side > 0)
bm.to_mesh(me)
bm.free()
mm = raw.modifiers.new('mirror', 'MIRROR')
mm.use_axis = (False, True, False)
mm.use_clip = True
mm.use_mirror_merge = True
mm.merge_threshold = 0.004
kit.apply_all(raw)

# 4. watertight surface, smoothing, budget
rm = raw.modifiers.new('remesh', 'REMESH')
rm.mode = 'VOXEL'
rm.voxel_size = VOXEL
rm.adaptivity = 0.0
kit.apply_all(raw)
def arch_cut(ob):
    """Baked TripoSR wheels out: arch cylinders at the real axles, on the clean
    voxel surface (before smoothing, which can self-intersect). Checked: the
    body must keep its width and lose what sat inside the arches; otherwise
    the next solver is tried. Returns the solver that worked."""
    def inside(o):
        return sum(1 for v in o.data.vertices if any((v.co.x - x) ** 2 + (v.co.z - WR) ** 2 < (ARCH - 0.03) ** 2 for x in (AX, -AX)))
    before = ob.data.copy()
    for solver, tol in (('EXACT', False), ('EXACT', True), ('FLOAT', False)):
        for x in (AX, -AX):
            cyl = kit.cylinder('archcut', 'arch', (x, 0, WR), ARCH, 3.0, 'Y', 48)
            if cyl.data.materials and cyl.data.materials[0].name not in [m.name for m in ob.data.materials]:
                ob.data.materials.append(cyl.data.materials[0])
            b = ob.modifiers.new('cut', 'BOOLEAN')
            b.operation, b.object, b.solver = 'DIFFERENCE', cyl, solver
            if solver == 'EXACT':
                b.use_hole_tolerant = tol
            kit.apply_all(ob)
            bpy.data.objects.remove(cyl, do_unlink=True)
        ys = [v.co.y for v in ob.data.vertices]
        if ys and max(ys) - min(ys) > 0.9 * W and inside(ob) < 0.002 * len(ob.data.vertices):
            return solver + (' hole-tolerant' if tol else '')
        ob.data = before.copy()
    return 'failed'


rep['arch_cut'] = arch_cut(raw)
sm = raw.modifiers.new('smooth', 'LAPLACIANSMOOTH')
sm.iterations = int(arg('smooth', 6))
sm.lambda_factor = 0.6
sm.use_volume_preserve = True
sm.use_normalized = True
kit.apply_all(raw)
rep['remeshed_triangles'] = sum(len(p.vertices) - 2 for p in raw.data.polygons)
dec = raw.modifiers.new('dec', 'DECIMATE')
dec.ratio = min(1.0, BODY / max(1, rep['remeshed_triangles']))
dec.use_symmetry = True
dec.symmetry_axis = 'Y'
kit.apply_all(raw)
body = raw
body.name = 'body'

# 5. materials from the vertex colours (majority of the face's neighbours)
me = body.data
me.materials.clear()
for m in ('paint', 'glass', 'gloss_black', 'arch'):
    me.materials.append(kit.get_mat(m))
cls = []
for poly in me.polygons:
    col = [0, 0, 0]
    for _, i, _ in kd.find_n(poly.center, 4):
        for j in range(3):
            col[j] += CL[i][j] / 4
    lum = 0.3 * col[0] + 0.59 * col[1] + 0.11 * col[2]
    sat = max(col) - min(col)
    dark = lum < 0.16 and sat < 0.12
    q = poly.center
    if any((q.x - x) ** 2 + (q.z - WR) ** 2 < (ARCH + 0.02) ** 2 for x in (AX, -AX)):
        cls.append(3)                    # arch tunnel walls: dark liner, as the cage generator
        continue
    cls.append(1 if dark and q.z > BELT and poly.normal.z > -0.3 else 2 if dark else 0)
bm = bmesh.new()
bm.from_mesh(me)
bm.faces.ensure_lookup_table()
out = []
for f in bm.faces:
    votes = [cls[f.index]] * 2 + [cls[g.index] for e in f.edges for g in e.link_faces if g is not f]
    out.append(max(set(votes), key=votes.count))
for f, k in zip(bm.faces, out):
    f.material_index = k
bm.to_mesh(me)
bm.free()
rep['faces_by_class'] = {'paint': out.count(0), 'glass': out.count(1), 'trim': out.count(2), 'arch': out.count(3)}

# 6. arches at the real axles, liners; the production wheel is reused
parts = [body]
for x in (AX, -AX):
    for s in (1, -1):
        parts.append(kit.cylinder('liner', 'arch', (x, s * (W / 2 - 0.12), WR), ARCH - 0.005, 0.2, 'Y', 28))
# 7. dark cabin volume behind the glass (no see-through to the far side)
gl = [p.center for p in me.polygons if p.material_index == 1]
if gl:
    gx0, gx1 = min(p.x for p in gl), max(p.x for p in gl)
    gz0 = min(p.z for p in gl)
    parts.append(kit.block('cabin_box', 'cabin', (gx0 + 0.25, -W / 2 + 0.3, max(0.3, gz0 - 0.3)), (gx1 - 0.25, W / 2 - 0.3, gz0 + 0.18), 0.05, 2))
for poly in me.polygons:
    poly.use_smooth = True
bm = bmesh.new()
bm.from_mesh(me)
for e in bm.edges:
    if len(e.link_faces) == 2 and (e.calc_face_angle(0) > math.radians(48) or e.link_faces[0].material_index != e.link_faces[1].material_index):
        e.smooth = False
bm.to_mesh(me)
bm.free()


def split_glass(ob):
    g = ob.copy()
    g.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(g)
    for o, keep in ((ob, False), (g, True)):
        b = bmesh.new()
        b.from_mesh(o.data)
        bmesh.ops.delete(b, geom=[f for f in b.faces if (f.material_index == 1) != keep], context='FACES')
        b.to_mesh(o.data)
        b.free()
    g.name = 'glass'
    return g


glass = split_glass(body)
if '--fast' not in sys.argv:
    kit.bake_ao(parts, samples=int(os.environ.get('AO_SAMPLES', '32')))
kit.export({'body': parts, 'glass': [glass]}, DST)

# production lamps and wheel, unchanged (same frame: the kit export is the game frame)
pj = json.load(open(prod))
model = json.load(open(DST))
for k in ('lamps', 'wheel'):
    if k in pj:
        model[k] = pj[k]
with open(DST, 'w') as fh:
    json.dump(model, fh)

# lamp fit: distance from each production lamp vertex to the new body surface
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
lp = pj.get('lamps', {}).get('position', [])
gaps = []
for i in range(0, len(lp), 3):
    q = Vector((lp[i], -lp[i + 2], lp[i + 1]))
    hit = bvh.find_nearest(q)
    if hit[0] is not None:
        gaps.append(hit[3])
gaps.sort()
rep['lamp_fit_m'] = {'median': round(gaps[len(gaps) // 2], 4), 'p90': round(gaps[int(len(gaps) * 0.9)], 4), 'max': round(gaps[-1], 4)} if gaps else None
tri = lambda p: len(p['cls']) // 3
tris = {k: tri(v) for k, v in model.items()}
bp = [body.matrix_world @ v.co for v in body.data.vertices]
rep.update({'length': round(max(p.x for p in bp) - min(p.x for p in bp), 3), 'width': round(max(p.y for p in bp) - min(p.y for p in bp), 3),
            'height': round(max(p.z for p in bp), 3), 'wheelbase': 2 * AX, 'wheelRadius': WR, 'triangles': tris,
            'trianglesNearAssembled': tris.get('body', 0) + tris.get('glass', 0) + tris.get('lamps', 0) + 4 * tris.get('wheel', 0),
            'materials': sorted({m.name.split('.')[0] for o in parts + [glass] for m in o.data.materials})})
with open(os.path.splitext(DST)[0] + '.measure.json', 'w') as fh:
    json.dump(rep, fh, indent=1)
print(json.dumps(rep))
if CHECK:
    os.makedirs(CHECK, exist_ok=True)
    kit.studio_render(os.path.join(CHECK, 'aligned.png'), [('f3q', (7.5, -5.6, 2.0)), ('side', (0, -10, 1.3)), ('r3q', (-7.5, -5.6, 2.1)), ('top', (0.01, 0, 11))],
                      target=(0, 0, 0.6), samples=8, res=(640, 360))
