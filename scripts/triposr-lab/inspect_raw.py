# Phase 1 evidence: the raw TripoSR mesh as it comes out (no repair), four
# views around its own bounding box, once with its vertex colours and once as
# neutral clay, so its surface quality is judged without any game shading.
#   python scripts/triposr-lab/inspect_raw.py mesh.ply outdir
import math, os, sys, json
import bpy
from mathutils import Vector

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.wm.ply_import(filepath=src)
ob = bpy.context.selected_objects[0]
me = ob.data
for p in me.polygons:
    p.use_smooth = False
pts = [ob.matrix_world @ v.co for v in me.vertices]
lo = Vector([min(p[i] for p in pts) for i in range(3)])
hi = Vector([max(p[i] for p in pts) for i in range(3)])
c, size = (lo + hi) / 2, (hi - lo).length
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE'
sc.render.resolution_x, sc.render.resolution_y = 640, 480
wd = bpy.data.worlds.new('w')
sc.world = wd
wd.use_nodes = True
wd.node_tree.nodes['Background'].inputs[0].default_value = (0.32, 0.33, 0.35, 1)
for name, rot, e in (('key', (0.7, 0.2, 2.2), 3.0), ('fill', (1.1, -0.3, -1.0), 1.0)):
    L = bpy.data.objects.new(name, bpy.data.lights.new(name, 'SUN'))
    L.data.energy = e
    L.rotation_euler = rot
    sc.collection.objects.link(L)
mats = {}
for kind in ('color', 'clay'):
    m = bpy.data.materials.new(kind)
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Roughness'].default_value = 0.45
    if kind == 'color':
        at = m.node_tree.nodes.new('ShaderNodeVertexColor')
        at.layer_name = me.color_attributes[0].name if me.color_attributes else ''
        m.node_tree.links.new(at.outputs['Color'], b.inputs['Base Color'])
    else:
        b.inputs['Base Color'].default_value = (0.7, 0.7, 0.68, 1)
    mats[kind] = m
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
sc.collection.objects.link(cam)
sc.camera = cam
cam.data.lens = 50
shots = []
for kind, m in mats.items():
    me.materials.clear()
    me.materials.append(m)
    for i, az in enumerate((0, 90, 180, 270)):
        a = math.radians(az + 30)
        cam.location = c + Vector((math.cos(a), math.sin(a), 0.45)).normalized() * size * 1.5
        cam.rotation_euler = (c - cam.location).to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = os.path.join(out, f'raw-{kind}-{i}.png')
        bpy.ops.render.render(write_still=True)
        shots.append(sc.render.filepath)
print(json.dumps({'raw': src, 'extent': [round(v, 3) for v in (hi - lo)], 'vertices': len(me.vertices), 'faces': len(me.polygons), 'shots': shots}))
