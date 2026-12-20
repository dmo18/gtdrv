"""Blender helpers for the CC0 library in assets/cc0 (see docs/CC0_ASSETS.md).

    import sys; sys.path.insert(0, 'scripts/cc0')
    import blender_materials as cc0
    mat = cc0.pbr_material('PaintedPlaster017', scale=4.0)
    cc0.set_world_sky('DaySkyHDRI069A', strength=1.0)
"""
import os
import bpy

ROOT = os.path.join(os.path.dirname(__file__), '..', '..', 'assets', 'cc0')

def _img(path, non_color=False):
    im = bpy.data.images.load(os.path.abspath(path), check_existing=True)
    if non_color:
        im.colorspace_settings.name = 'Non-Color'
    return im

def pbr_material(asset_id, scale=1.0, tint=None):
    d = os.path.join(ROOT, asset_id)
    mat = bpy.data.materials.new(f'cc0_{asset_id}')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes['Principled BSDF']
    uv = nt.nodes.new('ShaderNodeTexCoord')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Scale'].default_value = (scale, scale, scale)
    nt.links.new(uv.outputs['UV'], mp.inputs['Vector'])

    def tex(name, non_color):
        t = nt.nodes.new('ShaderNodeTexImage')
        t.image = _img(os.path.join(d, name), non_color)
        nt.links.new(mp.outputs['Vector'], t.inputs['Vector'])
        return t

    col = tex('color.jpg', False)
    if tint:
        mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'
        mix.inputs['Fac'].default_value = 1.0
        mix.inputs['Color2'].default_value = (*tint, 1.0)
        nt.links.new(col.outputs['Color'], mix.inputs['Color1'])
        nt.links.new(mix.outputs['Color'], bsdf.inputs['Base Color'])
    else:
        nt.links.new(col.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex('roughness.jpg', True).outputs['Color'], bsdf.inputs['Roughness'])
    nm = nt.nodes.new('ShaderNodeNormalMap')
    nt.links.new(tex('normal.jpg', True).outputs['Color'], nm.inputs['Color'])
    nt.links.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    return mat

def set_world_sky(asset_id, strength=1.0):
    world = bpy.context.scene.world or bpy.data.worlds.new('World')
    bpy.context.scene.world = world
    world.use_nodes = True
    nt = world.node_tree
    env = nt.nodes.new('ShaderNodeTexEnvironment')
    env.image = _img(os.path.join(ROOT, asset_id, 'sky.exr'))
    bg = nt.nodes['Background']
    bg.inputs['Strength'].default_value = strength
    nt.links.new(env.outputs['Color'], bg.inputs['Color'])
    return world
