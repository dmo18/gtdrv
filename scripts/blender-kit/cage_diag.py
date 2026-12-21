# Stage-by-stage surface diagnostics for the cage body (Codex review of the
# Tallgrass super-SUV, 2026-12-20, section 2): the same cameras, a glossy
# neutral paint and overhead light stripes whose reflections show every
# curvature break, rendered after each build stage so the first stage where
# a shading defect appears is visible.
#   python scripts/blender-kit/cage_diag.py <out_dir> [--stages A,B,C,D,E,H] [--paint black|silver|clay|orange]
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import cage

PAINTS = {'black': ((0.01, 0.01, 0.012), 0.0, 0.06), 'silver': ((0.6, 0.61, 0.63), 0.9, 0.18),
          'clay': ((0.55, 0.53, 0.5), 0.0, 0.55), 'orange': ((0.85, 0.3, 0.05), 0.0, 0.12)}
VIEWS = {'f3q': (7.0, -5.2, 1.9), 'side': (0, -9.5, 1.2), 'r3q': (-7.0, -5.2, 2.0), 'front': (9.0, 0.0, 1.3)}
# close-up of the front fender, hood and A-pillar junction (looks at JUNCTION)
CLOSE = {'junction': (4.2, -3.6, 2.3), 'fclose': (5.2, -1.9, 1.15), 'rclose': (-5.2, -1.9, 1.2)}
AIM = {'junction': (1.4, -0.7, 1.05), 'fclose': (2.6, -0.45, 0.78), 'rclose': (-2.6, -0.45, 0.8)}
if os.environ.get('DIAG_VIEWS'):
    VIEWS = {k: v for k, v in {**VIEWS, **CLOSE}.items() if k in os.environ['DIAG_VIEWS'].split(',')}


def diag_material(paint):
    col, metal, rough = PAINTS[paint]
    m = bpy.data.materials.new('diag_' + paint)
    m.use_nodes = True
    b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*col, 1)
    b.inputs['Metallic'].default_value = metal
    b.inputs['Roughness'].default_value = rough
    return m


def stage_scene(body, paint):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = int(os.environ.get('DIAG_SAMPLES', '24'))
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 800, 450
    w = bpy.data.worlds.new('w')
    w.use_nodes = True
    w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.02, 0.02, 0.025, 1)
    sc.world = w
    # light stripes: long emissive bars across the car, overhead and to the side
    em = bpy.data.materials.new('stripe')
    em.use_nodes = True
    nt = em.node_tree
    nt.nodes.remove(nt.nodes['Principled BSDF'])
    e = nt.nodes.new('ShaderNodeEmission')
    e.inputs['Strength'].default_value = 6.0
    nt.links.new(e.outputs[0], nt.nodes['Material Output'].inputs[0])
    for k in range(-4, 5):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(k * 1.1, 0, 5.0))
        p = bpy.context.object
        p.scale = (0.12, 14, 1)
        p.data.materials.append(em)
    for k in range(5):
        bpy.ops.mesh.primitive_plane_add(size=1, location=(0, -14.0, 0.4 + k * 0.6), rotation=(math.pi / 2, 0, 0))
        p = bpy.context.object
        p.scale = (16, 0.08, 1)
        p.data.materials.append(em)
    bpy.ops.mesh.primitive_plane_add(size=40, location=(0, 0, 0))
    floor = bpy.context.object
    fm = bpy.data.materials.new('floor')
    fm.use_nodes = True
    fm.node_tree.nodes['Principled BSDF'].inputs['Base Color'].default_value = (0.05, 0.05, 0.055, 1)
    floor.data.materials.append(fm)
    dm = diag_material(paint)
    for ob in (body if isinstance(body, list) else [body]):
        for i, slot in enumerate(ob.material_slots):
            if slot.material and slot.material.name.split('.')[0] in ('paint',):
                ob.material_slots[i].material = dm


def render(path, target=(0, 0, 0.9)):
    sc = bpy.context.scene
    cam = bpy.data.objects.get('diagcam')
    if cam is None:
        cam = bpy.data.objects.new('diagcam', bpy.data.cameras.new('diagcam'))
        sc.collection.objects.link(cam)
        sc.camera = cam
    cam.data.lens = 50
    for name, loc in VIEWS.items():
        cam.location = loc
        tg = AIM.get(name, target)
        d = [tg[i] - loc[i] for i in range(3)]
        cam.rotation_euler = (math.atan2(math.hypot(d[0], d[1]), -d[2]), 0, math.atan2(d[1], d[0]) - math.pi / 2)
        sc.render.filepath = f'{path}-{name}.png'
        bpy.ops.render.render(write_still=True)


def main():
    out = sys.argv[1]
    os.makedirs(out, exist_ok=True)
    stages = sys.argv[sys.argv.index('--stages') + 1].split(',') if '--stages' in sys.argv else ['A', 'B', 'C', 'D']
    paint = sys.argv[sys.argv.index('--paint') + 1] if '--paint' in sys.argv else 'black'
    for st in stages:
        if st == 'H':           # the level-4 twin of the raw cage (near the limit surface)
            bpy.ops.wm.read_factory_settings(use_empty=True)
            cage.kit.K._mats.clear()
            bpy.data.objects.remove(cage.build_cage(), do_unlink=True)
            body = cage.HI
        elif st == 'E':      # full assembly: pockets, lenses, trim, lips, wheels
            parts, wheel, corners = cage.main()
            wheel.hide_render = True
            cage.split_glass(parts[0])
            body = parts
        else:
            body = cage.build_body('C' if st == 'D' else st)
            if st == 'D':
                cage.split_glass(body)
        stage_scene(body, paint)
        render(os.path.join(out, f'{st}-{paint}'))


main()
