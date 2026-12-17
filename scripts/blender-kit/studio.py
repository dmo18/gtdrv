# Studio comparison: every column's packed model (decoded by studio-dump.mjs)
# under the same neutral lights and cameras, so modeling quality is judged
# apart from the street, the sky and the game's shaders.
#   python scripts/blender-kit/studio.py <model> <columns,comma> --axle 2.25 --track 1.01 --wr 0.5 --len 7.6 --height 3.3 --paint 0.86,0.86,0.85
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import json
import bpy
import kit

model, cols = sys.argv[1], sys.argv[2].split(',')
arg = lambda k, d: sys.argv[sys.argv.index('--' + k) + 1] if '--' + k in sys.argv else d
AX, AZ, WR = float(arg('axle', 2.25)), float(arg('track', 1.01)), float(arg('wr', 0.5))
L, H = float(arg('len', 7.6)), float(arg('height', 3.3))
PAINT = tuple(float(c) for c in arg('paint', '0.86,0.86,0.85').split(','))
D = 'build/kit-trial/studio'
# class -> (roughness, metallic, coat, emission)
LOOK = {0: (0.35, 0.0, 1.0, 0), 1: (0.35, 0.0, 1.0, 0), 2: (0.55, 0.0, 0.1, 0), 3: (0.12, 1.0, 0, 0), 4: (0.05, 0.0, 1.0, 0),
        5: (0.88, 0.0, 0, 0), 6: (0.3, 0.85, 0, 0), 7: (0.5, 0.0, 0, 0), 8: (0.4, 0.0, 0, 3.0), 9: (0.9, 0, 0, 0), 10: (0.85, 0.0, 0, 0)}


def material(cls):
    m = bpy.data.materials.new('c%d' % cls)
    nt = m.node_tree
    b = nt.nodes.get('Principled BSDF')
    at = nt.nodes.new('ShaderNodeAttribute')
    at.attribute_name = 'col'
    r, me, coat, em = LOOK.get(cls, (0.5, 0, 0, 0))
    src = at.outputs['Color']
    if cls == 0:
        mix = nt.nodes.new('ShaderNodeMixRGB')
        mix.blend_type = 'MULTIPLY'
        mix.inputs[0].default_value = 1.0
        nt.links.new(src, mix.inputs[1])
        mix.inputs[2].default_value = (*PAINT, 1)
        src = mix.outputs[0]
    nt.links.new(src, b.inputs['Base Color'])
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


k = max(1.0, L / 4.8)
VIEWS = [('f3q', (5.6 * k, -4.2 * k, 1.5 + 0.25 * H)), ('r3q', (-5.6 * k, -4.2 * k, 1.6 + 0.25 * H)), ('side', (0, -8.6 * k, 1.1 + 0.15 * H)),
         ('front', (8.6 * k, 0, 1.2 + 0.2 * H)), ('rear', (-8.6 * k, 0, 1.3 + 0.2 * H))]
for col in cols:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    data = json.load(open(os.path.join(D, f'{model}-{col}.json')))
    obs = {name: soup(name, p) for name, p in data.items()}
    if 'glass' in obs:
        for m in obs['glass'].data.materials:
            b = m.node_tree.nodes.get('Principled BSDF')
            b.inputs['Alpha'].default_value = 0.8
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
    kit.studio_render(os.path.join(D, f'{model}-{col}.png'), VIEWS, target=(0, 0, H * 0.45), res=(960, 540), samples=int(os.environ.get('STUDIO_SAMPLES', '24')))
print('studio ->', D)
