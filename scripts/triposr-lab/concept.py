# TripoSR input image: the project's own Kestrel (production model, built by
# scripts/blender/kestrel.py) rendered in headless Blender as a clean front
# three-quarter view with a transparent background, warm orange paint (so the
# dark glass separates from the body by colour), no branding. This tests
# geometry feasibility, not new styling: the only original Kestrel design the
# repository holds is the production model itself.
#   node scripts/blender-kit/studio-dump.mjs kestrel production=src/render/models/kestrel.gen.js
#   python scripts/triposr-lab/concept.py build/kit-trial/studio/kestrel-production.json out.png [--elev 18] [--azim -38]
import math, os, sys, json
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'blender-kit'))
import bpy
from mathutils import Vector
import kit

src, dst = sys.argv[1], sys.argv[2]
arg = lambda k, d: float(sys.argv[sys.argv.index('--' + k) + 1]) if '--' + k in sys.argv else d
ELEV, AZIM = arg('elev', 18.0), arg('azim', -38.0)
AX, AZ, WR = 1.36, 0.82, 0.34          # cage_designs.json kestrel final: axle, track, wheel radius
PAINT = (0.85, 0.36, 0.1)
# class -> (roughness, metallic, coat, emission), as scripts/blender-kit/studio.py
LOOK = {0: (0.35, 0.0, 1.0, 0), 1: (0.35, 0.0, 1.0, 0), 2: (0.55, 0.0, 0.1, 0), 3: (0.12, 1.0, 0, 0), 4: (0.05, 0.0, 1.0, 0),
        5: (0.88, 0.0, 0, 0), 6: (0.3, 0.85, 0, 0), 7: (0.5, 0.0, 0, 0), 8: (0.4, 0.0, 0, 3.0), 9: (0.9, 0, 0, 0), 10: (0.85, 0.0, 0, 0)}


def material(cls):
    m = bpy.data.materials.new('c%d' % cls)
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'col'
    r, me, coat, em = LOOK.get(cls, (0.5, 0, 0, 0))
    out = at.outputs['Color']
    if cls == 0:
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(out, mix.inputs[1])
        mix.inputs[2].default_value = (*PAINT, 1)
        out = mix.outputs[0]
    nt.links.new(out, b.inputs['Base Color'])
    b.inputs['Roughness'].default_value = r
    b.inputs['Metallic'].default_value = me
    b.inputs['Coat Weight'].default_value = coat
    if em:
        nt.links.new(at.outputs['Color'], b.inputs['Emission Color'])
        b.inputs['Emission Strength'].default_value = em
    return m


def soup(name, p):
    P, N, C, K = p['position'], p['normal'], p['color'], p['cls']
    n = len(P) // 3
    me = bpy.data.meshes.new(name)
    me.from_pydata([(P[i * 3], -P[i * 3 + 2], P[i * 3 + 1]) for i in range(n)], [], [(i, i + 1, i + 2) for i in range(0, n, 3)])
    me.update()
    me.normals_split_custom_set_from_vertices([(N[i * 3], -N[i * 3 + 2], N[i * 3 + 1]) for i in range(n)])
    ca = me.color_attributes.new('col', 'FLOAT_COLOR', 'POINT')
    for i in range(n):
        ca.data[i].color = (C[i * 3], C[i * 3 + 1], C[i * 3 + 2], 1)
    classes = sorted(set(K))
    for c in classes:
        me.materials.append(material(c))
    for t, poly in enumerate(me.polygons):
        poly.material_index = classes.index(K[t * 3])
        poly.use_smooth = True
    return kit.new_obj(name, me)


bpy.ops.wm.read_factory_settings(use_empty=True)
obs = {k: soup(k, p) for k, p in json.load(open(src)).items()}
if 'glass' in obs:
    for m in obs['glass'].data.materials:
        m.node_tree.nodes.get('Principled BSDF').inputs['Alpha'].default_value = 0.85
w = obs.get('wheel')
if w:
    for x in (AX, -AX):
        for s in (1, -1):
            c = w.copy()
            c.data = w.data
            c.location = (x, s * AZ, WR)
            if s > 0:
                c.rotation_euler = (0, 0, math.pi)
            bpy.context.scene.collection.objects.link(c)
    w.hide_render = True
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
sc.cycles.device = 'CPU'
sc.cycles.samples = 48
sc.cycles.use_denoising = True
sc.render.film_transparent = True
sc.render.resolution_x = sc.render.resolution_y = 768
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.7, 0.72, 0.75, 1)
wd.node_tree.nodes['Background'].inputs[1].default_value = 0.6
for name, rot, e in (('key', (0.75, 0.15, 2.3), 3.0), ('fill', (1.0, -0.2, -0.9), 1.0), ('rim', (1.2, 0.0, 4.2), 1.5)):
    L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    L.data.energy = e
    L.data.angle = 0.2
    L.rotation_euler = rot
    sc.collection.objects.link(L)
cam = kit.new_obj('cam', bpy.data.cameras.new('cam'))
sc.camera = cam
cam.data.lens = 18 / math.tan(math.radians(20))   # 40 degree field of view, as TripoSR's own renders
d = 7.2
e, az = math.radians(ELEV), math.radians(AZIM)
target = Vector((0, 0, 0.55))
cam.location = target + Vector((math.cos(e) * math.cos(az), math.cos(e) * math.sin(az), math.sin(e))) * d
cam.rotation_euler = (target - cam.location).to_track_quat('-Z', 'Y').to_euler()
sc.render.filepath = dst
bpy.ops.render.render(write_still=True)
print(json.dumps({'concept': dst, 'elevation': ELEV, 'azimuth': AZIM, 'distance': d, 'fov': 40, 'paint': PAINT}))
