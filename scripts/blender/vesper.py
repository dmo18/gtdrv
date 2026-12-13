"""Blender 4.3: blender -b -P scripts/blender/vesper.py -- --fast --out build/models/vesper.json
Then node scripts/pack-model.mjs vesper. Dimensions in meters, X points forward.
"""
import math, os, sys
import bpy
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import kestrel as k
from kestrel import smooth, lerp, project_shape

k.L2, k.H = 2.365, 1.23
k.XW, k.XRF, k.XRR, k.XG = 1.29, 0.18, -0.24, -1.54
k.XA, k.XC = 1.03, -0.86
k.DEC = 0.425
k.MATS['disc'] = ('TRIM', (0.034,0.033,0.032))
k.MATS['rim'] = ('ALLOY', (0.28, 0.164, 0.086))
k.MATS['seat'] = ('CABIN', (0.017, 0.052, 0.054))
k.EXTRA_BODY_MATS = ['gloss_black']
k.XDF, k.XDR = 0.87, -0.21

def peak(x, c, r):
    return math.exp(-((x-c)/r)**2)

def width(x):
    return (0.875 + 0.094*peak(x, 1.36, 0.66) + 0.114*peak(x, -1.42, 0.74)
            - 0.123*smooth(1.78, 2.38, x) - 0.105*smooth(-1.94, -2.38, x))

def sill(x):
    return 0.108 + 0.052*smooth(-1.8, -2.34, x) + 0.02*smooth(1.85, 2.36, x)

def shoulder(x):
    return (0.738 + 0.151*peak(x, 1.36, 0.59) + 0.185*peak(x, -1.46, 0.71)
            + 0.09*smooth(-1.75, -2.34, x) - 0.151*smooth(1.64, 2.36, x))

def deck(x):
    return (0.746 + 0.087*smooth(-0.48, -1.45, x) - 0.038*smooth(-1.98, -2.36, x)
            - 0.113*smooth(0.76, 1.8, x) - 0.213*smooth(1.58, 2.37, x))

def stations():
    return [-2.315,-2.245,-2.1,-1.96,-1.75,-1.54,-1.36,-1.18,-1.02,-0.86,-0.69,-0.5,
            -0.36,-0.24,-0.02,0.18,0.34,0.56,0.8,1.03,1.16,1.29,1.4,1.58,1.76,1.91,2.08,2.23,2.315]

def ring(x):
    w, low, high, d = width(x), sill(x), shoulder(x), deck(x)
    c = k.cabin(x)
    waist = smooth(-1.02,-0.7,x)*smooth(0.92,-0.35,x)
    rail = lerp(w-0.36, 0.486, c)
    top = k.roof(x)
    belt = lerp(high, 0.755 + 0.103*peak(x,-1,0.52), c)
    return [(0,low), (w*0.68,low), (w-0.006,low), (w,low+0.048),
            (w-0.047*waist,low+0.087), (w-0.166*waist,lerp(low,high,0.43)),
            (w-0.078*waist,high-0.14), (w-0.013,high-0.06),
            (w-0.064,high+0.003), (w-0.155,high+0.021),
            (lerp(w-0.263,0.739,c),belt-0.016),
            (rail+0.036, lerp(d,top-0.061,c)), (rail-0.034,top-0.012*c),
            (rail*0.54, top+0.006*c), (0,top)]

def band_mat(i,x):
    if i <= 2:
        return 'trim'
    if i == 10 and k.XC < x < k.XA:
        return 'glass'
    if i >= 12 and (k.XRF < x < k.XW or k.XG < x < k.XRR):
        return 'glass'
    if i >= 11 and k.XG < x < k.XW:
        return 'gloss_black'
    return 'paint'

base_body = k.build_body
def build_body():
    body = base_body()
    # Sweep the corners rearward around the central prow before subdivision.
    for v in body.data.vertices:
        x,y,z = v.co
        v.co.x -= smooth(1.63,2.32,x)*(0.438*y*y + 0.045*peak(z,0.24,0.108) - 0.031*peak(y,0,0.115))
        v.co.x += smooth(-1.86,-2.32,x)*0.19*y*y
    for e in body.data.attributes['crease_edge'].data:
        e.value *= 0.24
    return body

def pair(s, pts):
    return [(s*u,v) for u,v in (pts if s>0 else pts[::-1])]

def rounded_loop(points):
    # Cut each corner twice, preserving the intake throat and upper lip.
    for _ in range(2):
        points = [(lerp(a[0],b[0],t),lerp(a[1],b[1],t))
                  for a,b in zip(points,points[1:]+points[:1]) for t in (0.22,0.78)]
    return points

def pockets():
    out = []
    for s in [-1,1]:
        for shape, depth in [
            ([(0.346,0.365),(0.54,0.491),(0.785,0.618),(0.762,0.485),(0.697,0.381),(0.431,0.351)],0.021),
            ([(0.042,0.155),(0.101,0.289),(0.228,0.315),(0.53,0.339),(0.658,0.158)],0.085),
            ([(0.585,0.33),(0.753,0.362),(0.8,0.192),(0.706,0.158)],0.059)]:
            out.append((pair(s,shape),'x+',depth,'grille'))
    throat = rounded_loop([(-0.948,0.774),(-0.721,0.706),(-0.093,0.554),
                           (-0.18,0.278),(-0.368,0.235),(-0.674,0.26),(-0.787,0.419)])
    for ax in ('y+','y-'):
        out.append((throat,ax,0.099,'grille'))
    out.append((k.rounded(0,0.655,1.62,0.136,0.051,4),'x-',0.036,'gloss_black'))
    out.append(([(-0.72,0.265),(-0.54,0.465),(0.54,0.465),(0.72,0.265)],'x-',0.055,'grille'))
    return out

# The pointed nose has overlapping surfaces at the first light cut.
apply_modifiers = k.apply_all
def apply_all(ob):
    for mod in ob.modifiers:
        if mod.type == 'BOOLEAN' and mod.name.startswith('arch'):
            # Leave the low hood intact between two independent wheel wells.
            import bmesh
            cutter = mod.object.data
            bm = bmesh.new()
            bm.from_mesh(cutter)
            for v in bm.verts:
                v.co.z = 0.93 + v.co.z*0.30
            other = bmesh.ops.duplicate(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:])['geom']
            for v in other:
                if isinstance(v,bmesh.types.BMVert):
                    v.co.z -= 1.86
            bm.to_mesh(cutter)
            bm.free()
        if mod.type == 'BOOLEAN' and mod.name.startswith('pocket'):
            mod.use_self = True
    apply_modifiers(ob)

def box_part(name, mat, center, size, bevel, sub):
    return k.box_part(name, mat, center, size, bevel, 0)

def splitter():
    mesh = bpy.data.meshes.new('splitter')
    pts, faces = [], []
    for i in range(33):
        y = (i-16)*0.05
        x = 2.356-0.405*y*y
        z = 0.115+0.032*(y/0.8)**6
        for dx,dz in [(0,0),(0,0.022),(-0.21,0.022),(-0.21,0)]:
            pts.append((x+dx,y,z+dz))
        if i:
            for j in range(4):
                a, b = (i-1)*4+j, (i-1)*4+(j+1)%4
                faces.append((a,a+4,b+4,b))
    faces.extend([(0,1,2,3),(131,130,129,128)])
    mesh.from_pydata(pts,[],faces)
    k.mat_slots(mesh,['trim'])
    return k.new_obj('splitter',mesh)

base_cabin = k.build_cabin
def build_cabin():
    parts = base_cabin()
    for ob in parts:
        if ob.name.startswith('dash'):
            ob.location.x -= 0.21
            ob.location.z -= 0.105
        if ob.name.startswith('wall'):
            ob.location.z -= 0.09
    return parts

def build_wheel():
    # The outer side is -Y. Build the tire from inside out for backface culling.
    import bmesh
    bm = bmesh.new()
    me = bpy.data.meshes.new('Vesper split six')
    k.mat_slots(me,['tire','rim','disc','gloss_black','caliper'])
    def spin(profile, mat, n=48):
        k.lathe(bm, profile, n, mat)
    spin([(0.263,0.12),(0.31,0.146),(0.331,0.134),(0.34,0.107),
          (0.34,-0.105),(0.333,-0.131),(0.315,-0.147),(0.285,-0.15),(0.265,-0.139)],0)
    spin([(0.25,-0.13),(0.254,-0.146),(0.261,-0.149),(0.269,-0.146),(0.274,-0.125)],1)
    spin([(0.248,-0.135),(0.248,0.121)],3)
    spin([(0.032,-0.058),(0.21,-0.058),(0.216,-0.05),(0.216,-0.035)],2,36)
    spin([(0.001,-0.117),(0.039,-0.117),(0.051,-0.111),(0.059,-0.062)],3,24)
    spin([(0.035,-0.119),(0.04,-0.119),(0.043,-0.116)],1,24)
    spin([(0.29,-0.15),(0.294,-0.151),(0.298,-0.149)],0)
    for i in range(6):
        a = i*math.pi/3
        for sign in (-1,1):
            rows = []
            for r,y,offset,w in [(0.043,-0.102,0.012,0.016),(0.124,-0.11,0.048,0.011),
                                  (0.173,-0.127,0.235,0.009),(0.26,-0.14,0.283,0.012)]:
                row=[]
                for u,v in [(-1,0.008),(-0.64,0),(0.64,0),(1,0.008),(0.86,0.034),(-0.86,0.034)]:
                    angle = a+offset*sign+w*u/r
                    row.append(bm.verts.new((r*math.cos(angle),y+v,r*math.sin(angle))))
                rows.append(row)
            for left,right in zip(rows,rows[1:]):
                for j in range(6):
                    q=(j+1)%6
                    f=bm.faces.new([left[j],right[j],right[q],left[q]])
                    f.material_index=1
                    f.smooth=True
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    return k.new_obj('wheel',me)

def build_details(body):
    parts = []
    for s in (-1,1):
        parts.append(box_part('caliper','caliper',(1.24,s*0.906,0.409),(0.082,0.026,0.145),0.011,0))
        parts.append(box_part('caliper','caliper',(-1.48,s*0.906,0.409),(0.082,0.026,0.145),0.011,0))
        def strip(mat, pts, axis):
            parts.append(project_shape(mat, mat, pair(s,pts),body,axis,0.009,n=2))
        strip('head',[(0.431,0.394),(0.693,0.523),(0.748,0.571),(0.692,0.493)],'x+')
        strip('head',[(0.458,0.378),(0.682,0.443),(0.716,0.467),(0.686,0.416)],'x+')
        strip('tail',[(0.064,0.662),(0.765,0.697),(0.744,0.661),(0.616,0.607),
                      (0.568,0.609),(0.697,0.657),(0.072,0.637)],'x-')
        parts.append(box_part('stalk','trim',(0.818,s*0.796,0.868),(0.048,0.192,0.036),0.014,1))
        bpy.ops.mesh.primitive_uv_sphere_add(segments=16,ring_count=8,location=(0.787,s*0.926,0.902))
        m = bpy.context.object
        m.scale = (0.123,0.104,0.048)
        m.data.materials.append(k.get_mat('paint'))
        for p in m.data.polygons:
            p.use_smooth=True
        parts.append(m)
        parts.append(box_part('mirror','chrome',(0.702,s*0.93,0.901),(0.014,0.134,0.055),0.006,1))
        for i in range(4):
            y = s*(0.099+0.153*i)
            parts.append(box_part('diffuser','trim',(-2.21+0.15*y*y,y,0.212),(0.27,0.019,0.13),0.008,1))
    parts.append(splitter())
    for side in [-1,1]:
        parts.append(box_part('sill','gloss_black',(0,side*0.875,0.125),(1.91,0.084,0.042),0.015,0))
    for i in range(5):
        x = -1.59-0.082*i
        parts.append(box_part('vent','trim',(x,0,deck(x)+0.004),(0.054,0.87-0.052*i,0.019),0.007,1))
    return parts

base_export = k.export
def export(parts, path):
    # Store the shadow under the shoulder and along the sill in the vertex
    # colors so the car needs no new material or per-frame lighting pass.
    # The center of this hood sits below the full wheel radius. Tuck
    # the inside edge of each arch liner into the fender above the tire.
    for v in parts['body'][1].data.vertices:
        if v.co.x > 0 and abs(v.co.y) < 0.46:
            v.co.y = math.copysign(0.666,v.co.y)
    skin = parts['body'][0].data
    ao = skin.color_attributes.new('ao','FLOAT_COLOR','POINT')
    for vertex in skin.vertices:
        x,y,z = vertex.co
        flank = smooth(0.48,0.82,abs(y))*smooth(1.04,0.68,abs(x))
        occlusion = 0.82*flank*peak(z,0.47+0.13*x,0.13) + 0.65*smooth(0.38,0.14,z)
        value = 1-min(0.97,occlusion)
        ao.data[vertex.index].color = (value,value,value,1)
    base_export(parts,path)

for fn in (export, build_cabin, build_wheel, apply_all, width, sill, shoulder, deck, stations, ring, band_mat, build_body, pockets, build_details):
    setattr(k,fn.__name__,fn)
if __name__ == '__main__':
    k.main()
