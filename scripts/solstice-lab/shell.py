# Solstice RS, an original two-seat roadster: long crowned hood between
# rounded front fenders, round lamps in chrome bezels, a low oval grille
# with split chrome bumperettes, a side vent behind each front wheel, cream
# seats with fairings, a low chrome-framed screen and a rounded tail.
# Built on the Shoreline convertible (scripts/blender/shoreline.py), which
# keeps the donor's wheel layout: wheels at x = +-1.425, radius 0.35.
# Run from repository root with node scripts/solstice-lab/run.mjs
import math, os, sys, json
from pathlib import Path
sys.path.insert(0, os.path.abspath('scripts/car-lab'))
from geometry import check_skin, rotate_part
cfg = json.loads(Path(__file__).with_name('solstice.json').read_text())
style = cfg['shape']

sys.path.insert(0, os.path.abspath('scripts/blender'))
import bpy
import shoreline as sh
import kestrel as k
from kestrel import smooth as S

chassis = json.loads(sys.argv[sys.argv.index('--chassis')+1])
k.L2 = chassis['length']/2
k.AX, k.WR = chassis['ax'], chassis['wr']
k.AZ, k.TW = chassis['az'], chassis['tw']
k.DEC = 0.36
k.MATS['cream'] = ('CABIN', (0.62, 0.52, 0.37))
k.MATS['wood'] = ('TRIM', (0.22, 0.08, 0.025))


def bell(x, c, w):
    return math.exp(-((x - c) / w) ** 2)


def sill(x):
    return style["sill"] + 0.09 * S(1.9, k.L2, x) ** 1.5 + 0.08 * S(-1.9, -k.L2, x) ** 1.5


def shoulder(x):
    # rounded fender crowns over both axles, a dip at the doors, round ends
    y = .692 + style['frontCrown'] * bell(x,1.64,.88) + style['rearCrown'] * bell(x,-1.5,.74)
    return y - .176*S(2.108,k.L2,x) - .24*S(-1.85,-k.L2,x)**1.65


def deck(x):
    # Kestrel cuts a full-width arch. Keep the deck above the cutter.
    return .775 - .202*S(1.53,2.38,x)**1.65 - .194*S(-1.59,-2.37,x)**1.65


def width(x):
    w = .918 + .039*bell(x,k.AX,.55) + .051*bell(x,-k.AX,.62) - style['waist']*bell(x,-.08,.68)
    return w - style['noseTaper']*S(1.65,k.L2,x)**3 - .26*S(-1.83,-k.L2,x)**2


def ring(x):
    w, floor, crown, top = width(x), sill(x), shoulder(x), deck(x)
    hip = style['tuck']
    hood = style['hood']*bell(x,1.23,.72)
    return [(0,floor),(.44*w,floor),(w-hip,floor+.009),
            (w-.055,floor+.065),(w-.016,floor+.185),
            (w+.012,crown-.145),(w-.012,crown-.045),
            (w-.102,crown+.031),(.72*w,crown+.042),
            (.54*w,top+.003),(.30*w,top+hood*.54), (0,top+hood)]


def stations():
    return sorted(set(round(x*k.L2/2.475,4) for x in sh.stations() if abs(x)<2.31) |
                  {round(s*k.L2*t,4) for s in (-1,1) for t in (.945,.968,.979)})


def cut_cockpit(body):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(-0.2, 0, 1.2))
    c = bpy.context.active_object
    c.scale = (1.5, 1.42, 0.8)
    bpy.ops.object.transform_apply(scale=True)
    for v in c.data.vertices:
        if v.co.z < 1.0:
            v.co.z = 0.4
    mod = body.modifiers.new('cockpit', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = c
    mod.solver = 'EXACT'
    mod.material_mode = 'TRANSFER'
    c.data.materials.append(k.get_mat('cream'))
    k.apply_all(body)
    bpy.data.objects.remove(c)


def build_details(body):
    check_skin(body,chassis['length'],2*k.AZ)
    cut_cockpit(body)
    check_skin(body,chassis['length'],2*k.AZ)
    # Pull the continuous fender skin up behind each lens and round the hood tip.
    for vertex in body.data.vertices:
        x,lateral,h=vertex.co
        if x<1.81: continue
        side=abs(lateral)
        wing=S(1.82,2.16,x)*S(.42,.68,side)*S(.37,.67,h)
        vertex.co.x+=.067*wing
        vertex.co.z+=.033*wing
        blend=S(2.03,2.33,x)*S(.52,.30,side)*S(.43,.60,h)
        vertex.co.z+=blend*(.588+.10*side*side-h)*.86
        # Keep painted vertices behind the reflector plane, even at the upper edge.
        lens=cfg['lights']
        cx,cy,cz=lens['center']
        dy,dz=vertex.co.z-cy,side-cz
        radius=lens['radius']
        limit=cx+.52*radius-dy*lens['tilt']-dz*lens['yaw']
        weight=S(1.64,1.06,math.hypot(dy,dz)/radius)
        vertex.co.x-=max(0,vertex.co.x-limit)*weight
    body.data.update()
    from mathutils import Vector
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]

    def blob(name, mat, loc, scale, seg=16, rot=(0, 0, 0)):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=seg, ring_count=8, radius=1.0, location=loc)
        m = bpy.context.active_object
        m.scale = scale
        m.rotation_euler = rot
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
        m.data.materials.append(k.get_mat(mat))
        return m
    # a low screen in a chrome frame
    c = Vector((0.38, 0, 0.968))
    g = bp('screen', 'glass', c, (0.01, 1.36, 0.45), 0.02, 0)
    rotate_part(g,-.78,'Y',c)
    parts.append(g)
    f = bp('frame', 'chrome', Vector((0.38, 0, 0.968 + 0.232)), (0.03, 1.4, 0.025), 0.01, 0)
    rotate_part(f,-.78,'Y',c)
    parts.append(f)
    for s in (1, -1):
        f = bp('post', 'chrome', Vector((0.38, s * 0.69, 0.968)), (0.03, 0.03, 0.47), 0.01, 0)
        rotate_part(f,-.78,'Y',c)
        parts.append(f)
    # two cream seats and a wood-rimmed wheel
    for s in (1, -1):
        parts.append(bp('seat', 'cream', (-0.25, s * 0.34, 0.5), (0.5, 0.48, 0.14), 0.05, 1))
        parts.append(rotate_part(bp('back','cream',(-.56,s*.34,.797),(.127,.50,.524),.062,1),-.18,'Y'))
        for j in range(-2,3):
            parts.append(rotate_part(bp('pleat','cream',(-.49,s*.34+.074*j,.851),(.046,.07,.39),.021,0),-.18,'Y'))
    parts.append(bp('dash', 'paint', (0.36, 0, 0.72), (0.2, 1.36, 0.1), 0.04, 1))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.016, major_segments=24, minor_segments=6,
                                     location=(0.12, 0.34, 0.86), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('wood'))
    parts.append(sw)
    for angle in (0,2.1,4.2):
        center=Vector((.12,.34,.86))
        spoke=bp('spoke','chrome',center+Vector((0,.089,0)),(.018,.178,.014),.005,0)
        rotate_part(spoke,angle,'X',center)
        rotate_part(spoke,-.5,'Y',center)
        parts.append(spoke)
    # Lens assemblies and swept bumpers are added after tessellation.
    for side in (-1,1):
        x,y,z=cfg['lights']['center']
        parts.append(blob('head','head',(x+.099,side*(z+.042),y+.059),(.014,.014,.014),10))
        parts.append(rotate_part(bp('rear_bumper','chrome',(-k.L2+.152,side*.61,.367),(.1,.45,.05),.022,1),side*.53))
    # tail: small round lamps and a plate
    for out in both(R(0.62, 0.62, 0.12, 0.12, 0.06, n=8)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.5, 0.48, 0.12, 0.02), body, 'x-', 0.003))
    # side: a dark vent with chrome slats behind each front wheel
    for ax in ('y-', 'y+'):
        parts.append(ps('vent', 'gloss_black', R(0.88, 0.56, 0.16, 0.2, 0.04), body, ax, 0.003, 3))
        for x in (0.83, 0.88, 0.93):
            parts.append(ps('slat', 'chrome', R(x, 0.56, 0.014, 0.18, 0.006), body, ax, 0.007))
    for s in (1, -1):
        parts.append(rotate_part(bp('stem','chrome',(.30,s*.807,.785),(.018,.02,.135),.006,0),-s*.51,'X'))
        parts.append(blob('mirror', 'chrome', (0.3, s * 0.84, 0.84), (0.05, 0.04, 0.035), 12))
    return parts


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.45), side(-0.75),
            ('Z', zb(0.0), (-0.75, 0.45), (0.55, 2), (0, 2)),
            ('Y', 0.62, (-2.2, -1.45), (0, 2), (0.5, 2))]


def pockets():
    R = k.rounded
    out = []
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.62, 0.62, 0.15, 0.15, 0.075, n=8)), 'x-', 0.02, 'head_house'))
    return out


def build_wheel():
    return k.box_part('placeholder', 'trim', (0, 0, 0), (0.1, 0.1, 0.1), 0, 0)


for fn in (sill, shoulder, deck, width, ring, stations, build_details, gaps, pockets, build_wheel):
    setattr(k, fn.__name__, fn)
# Soften the donor coupe's hard shoulder creases.
base_body = k.build_body
def roadster_body():
    body = base_body()
    for edge in body.data.attributes['crease_edge'].data:
        edge.value *= .32
    return body
k.build_body = roadster_body
k.roof = deck
k.main()
