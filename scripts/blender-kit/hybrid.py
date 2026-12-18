# Hybrid finishing pass: a V6 surface (scripts/blender-kit/v6-dump.mjs) goes
# through Blender for what the runtime generator cannot do cheaply: ambient
# occlusion baked into the vertex colors with the wheels, glass and cabin in
# place (wheel wells, sills, shut lines, under the bumpers and mirrors), the
# shape and normals left exactly as V6 built them.
#   python scripts/blender-kit/hybrid.py build/blender-kit/baywood-grand.v6.json build/blender-kit/brigham.json --axle 1.475 --track 0.8 --wr 0.35
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit

src, dst = sys.argv[1], sys.argv[2]
arg = lambda k, d: float(sys.argv[sys.argv.index('--' + k) + 1]) if '--' + k in sys.argv else d
AXLE, TRACK, WR = arg('axle', 1.475), arg('track', 0.8), arg('wr', 0.35)
GAIN = arg('gain', 0.6)        # how dark full occlusion gets (0.6: to 40 percent)

bpy.ops.wm.read_factory_settings(use_empty=True)
data = json.load(open(src))


def soup(name, p):
    P, N = p['position'], p['normal']
    n = len(P) // 3
    verts = [(P[i * 3], -P[i * 3 + 2], P[i * 3 + 1]) for i in range(n)]
    faces = [(i, i + 1, i + 2) for i in range(0, n, 3)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    me.normals_split_custom_set_from_vertices([(N[i * 3], -N[i * 3 + 2], N[i * 3 + 1]) for i in range(n)])
    return kit.new_obj(name, me)


obs = {k: soup(k, v) for k, v in data.items()}
wheels = []
for x in (AXLE, -AXLE):
    for s in (1, -1):
        c = obs['wheel'].copy()
        c.data = obs['wheel'].data
        c.location = (x, s * TRACK, WR)
        if s > 0:
            c.rotation_euler = (0, 0, math.pi)
        bpy.context.scene.collection.objects.link(c)
        wheels.append(c)
obs['wheel'].hide_render = True
samples = int(os.environ.get('AO_SAMPLES', '96'))
kit.bake_ao([obs['body']], samples=samples)
out = {}
for k, p in data.items():
    if k != 'body':
        out[k] = p
        continue
    ao = obs['body'].data.color_attributes['ao'].data
    C = list(p['color'])
    for i in range(len(C) // 3):
        a = 1 - GAIN + GAIN * ao[i].color[0]
        C[i * 3] *= a
        C[i * 3 + 1] *= a
        C[i * 3 + 2] *= a
    out[k] = {**p, 'color': [round(c, 4) for c in C]}
os.makedirs(os.path.dirname(dst) or '.', exist_ok=True)
json.dump(out, open(dst, 'w'))
print('hybrid ->', dst)
