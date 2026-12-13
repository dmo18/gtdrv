# Kestrel, an original low sports coupe, built in Blender by script
# (owner 2026-12-10: build our own car models in Blender). Its own design:
# no real make, badge or silhouette.
#
# Run (Blender as a Python module, `pip install bpy`):
#   python scripts/blender/kestrel.py --out build/models/kestrel.json [--render /tmp/k/k.png]
# Writes the parts (body, glass, lamps, wheel) as plain arrays in the
# game's frame with ambient occlusion baked into the vertex colors;
# scripts/pack-model.mjs turns that into src/render/models/*.gen.js.
#
# Blender frame here: X forward (game +x), Y left (game -z), Z up (game y).
# Sizes match the game's 'sports' spec: 4.55 x 1.93 x 1.23 m, wheels at
# x = +-1.36, radius 0.34, wheel centers +-0.825 from the middle.
import math, sys, os, json
import bpy, bmesh
from mathutils import Vector, Matrix

L2, H = 2.275, 1.23
AX, WR, AZ, TW = 1.36, 0.34, 0.825, 0.30
SPOKES = 5

# Game material classes (src/render/vehiclemats.js CLS).
CLS = {'PAINT': 0, 'LIVERY': 1, 'TRIM': 2, 'CHROME': 3, 'GLASS': 4, 'RUBBER': 5, 'ALLOY': 6, 'GLOW': 8, 'CABIN': 10}
# name: (class, base color linear rgb)
MATS = {
    'paint': ('PAINT', (1.0, 1.0, 1.0)),
    'trim': ('TRIM', (0.018, 0.018, 0.02)),
    'gloss_black': ('TRIM', (0.008, 0.008, 0.009)),
    'grille': ('TRIM', (0.006, 0.006, 0.007)),
    'chrome': ('CHROME', (0.55, 0.56, 0.58)),
    'glass': ('GLASS', (0.007, 0.007, 0.008)),
    'cabin': ('CABIN', (0.03, 0.028, 0.03)),
    'head': ('GLOW', (0.9, 0.92, 0.95)),
    'head_house': ('CHROME', (0.3, 0.31, 0.33)),
    'tail': ('GLOW', (0.75, 0.02, 0.02)),
    'tail_lens': ('TRIM', (0.32, 0.008, 0.01)),
    'tire': ('RUBBER', (0.022, 0.022, 0.024)),
    'tire_hi': ('RUBBER', (0.045, 0.045, 0.048)),
    'rim': ('ALLOY', (0.3, 0.305, 0.315)),
    'disc': ('CHROME', (0.22, 0.22, 0.23)),
    'caliper': ('TRIM', (0.6, 0.06, 0.03)),
    'arch': ('TRIM', (0.01, 0.01, 0.011)),
    'gap': ('TRIM', (0.004, 0.004, 0.005)),
    'seat': ('CABIN', (0.06, 0.035, 0.03)),
    'livery': ('LIVERY', (0.86, 0.86, 0.85)),   # fixed-color body panels (a patrol car's white doors)
}


def smooth(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def lerp(a, b, t):
    return a + (b - a) * t


# ---- design lines along x (m, front +) -------------------------------------
XW, XRF, XRR, XG = 1.15, 0.22, -0.38, -1.62   # screen base, roof front, roof rear, rear glass base
XA, XC = 0.98, -1.08                          # side window front and rear
GH_BASE, GH_ROOF = 0.72, 0.52                 # greenhouse half widths at the belt and the roof rail
EXTRA_BODY_MATS = []                           # more skin materials band_mat may return (e.g. 'livery')
SIDE_Y = 1.4                                   # side panels start this far out (a miss stays past SIDE_Y - 0.2)
DEC = 0.48                                     # body decimation ratio (triangle budget)
RR = 0.262                                     # wheel rim radius (bigger: a lower-profile tire, a bigger wheel)
END_CREASE = 0.0                               # crease where the sides turn into the nose and the tail (a squarer face)
RING_CREASE = {}                               # more creased ring lines: ring point index -> crease weight


def bump(x, c, w):
    return math.exp(-((x - c) / w) ** 2)


def sill(x):        # underside edge height
    return 0.15 + 0.08 * smooth(-1.75, -2.275, x) + 0.05 * smooth(1.8, 2.275, x)


def shoulder(x):    # the crease along the body side: fender peaks, a waist, the rear haunch
    y = lerp(0.5, 0.7, smooth(2.27, 1.5, x) ** 0.7)
    y = lerp(y, 0.8, smooth(-0.3, -1.6, x))
    y += 0.045 * bump(x, AX, 0.33) + 0.06 * bump(x, -AX, 0.42) - 0.035 * bump(x, 0.2, 0.6)
    return y - 0.06 * smooth(-1.9, -2.275, x)


def deck(x):        # hood / deck height at the middle
    y = lerp(0.47, 0.76, smooth(2.275, XW, x) ** 0.6)
    y = lerp(y, 0.93, smooth(XG + 0.25, -1.95, x))
    return y + 0.02 * smooth(-2.0, -2.2, x)


def width(x):       # body half width at its widest: front fenders, a waist, wider rear haunches
    w = 0.838 + 0.11 * bump(x, AX, 0.5) + 0.115 * bump(x, -AX, 0.55) - 0.03 * bump(x, 0.1, 0.6)
    w -= 0.13 * smooth(1.8, 2.275, x) ** 2 + 0.11 * smooth(-1.85, -2.275, x) ** 2
    return w


def roof(x):        # height of the greenhouse center
    if x >= XW:
        return deck(x)
    if x >= XRF:
        t = (XW - x) / (XW - XRF)
        return lerp(deck(XW), H, math.sin(t * math.pi / 2) ** 1.1)
    if x >= XRR:
        return H
    if x >= XG:
        t = (XRR - x) / (XRR - XG)
        return lerp(H, deck(XG), t ** 1.25)
    return deck(x)


def cabin(x):       # 0 outside the greenhouse, 1 inside
    return smooth(XW + 0.05, XW - 0.25, x) * smooth(XG - 0.05, XG + 0.35, x)


def door(x):        # the scoop along the doors, between the wheels
    return smooth(AX - 0.45, AX - 0.75, x) * smooth(-AX + 0.5, -AX + 0.85, x)


def ring(x):
    w, yb, ys, yd = width(x), sill(x), shoulder(x), deck(x)
    yr = roof(x)
    c = cabin(x)
    belt = ys + 0.025
    wb = lerp(w - 0.13, GH_BASE, c)         # greenhouse base half width
    wr = lerp(w - 0.22, GH_ROOF, c)         # roof rail (the side glass leans in)
    top = lerp(yd, yr, c) if c > 0 else yd
    return [
        (0.0, yb - 0.02),                   # 0 bottom middle
        (w * 0.6, yb - 0.02),               # 1
        (w - 0.07, yb - 0.005),             # 2 bottom edge
        (w - 0.005, yb + 0.1),              # 3 rocker
        (w + 0.012 - 0.04 * door(x), lerp(yb, ys, 0.45)),     # 4 widest (scooped along the doors)
        (w - 0.004 - 0.01 * door(x), ys - 0.07),             # 5
        (w - 0.03, ys),                     # 6 shoulder crease
        (wb, lerp(belt, belt + 0.03, c)),   # 7 greenhouse base / deck edge
        (wr + 0.03, lerp(top - 0.02, yr - 0.06, c)),  # 8 roof rail outer (window top)
        (wr - 0.04, lerp(top - 0.005, yr - 0.025, c)),  # 9 roof rail inner
        (wr * 0.5, top + 0.018 * (1 - c) * smooth(2.2, 1.6, x)),   # 10 hood ridge (front lid only)
        (0.0, top + 0.005 * c),             # 11 middle
    ]


def stations():
    keys = [-L2 * 0.99, -2.18, -2.05, -1.9, -1.75, XG, -1.4, -1.25, XC, -0.85, -0.6, XRR, -0.1, 0.1, XRF, 0.5, 0.75,
            XA, 1.12, XW, 1.36, 1.55, 1.72, 1.88, 2.02, 2.14, L2 * 0.99]
    return sorted(keys)


def band_mat(k, x):
    """Material of the cage band between ring points k and k + 1 at station x."""
    if k <= 1:
        return 'trim'
    if k == 7 and XC < x < XA:
        return 'glass'
    if k >= 9 and XRF < x < XW - 0.02:
        return 'glass'
    if k >= 9 and XG + 0.02 < x < XRR:
        return 'glass'
    return 'paint'


def new_obj(name, me):
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def mat_slots(me, names):
    for n in names:
        me.materials.append(get_mat(n))


_mats = {}


def get_mat(name):
    if name in _mats:
        return _mats[name]
    m = bpy.data.materials.new(name)
    cls, col = MATS[name]
    bsdf = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*col, 1) if name != 'paint' else (0.55, 0.05, 0.03, 1)
        bsdf.inputs['Roughness'].default_value = 0.3 if cls in ('PAINT', 'LIVERY', 'CHROME', 'GLASS') else 0.6
        if cls in ('CHROME', 'ALLOY'):
            bsdf.inputs['Metallic'].default_value = 1.0
        if cls == 'GLOW':
            bsdf.inputs['Emission Color'].default_value = (*col, 1)
            bsdf.inputs['Emission Strength'].default_value = 2.0
    _mats[name] = m
    return m


def build_body():
    me = bpy.data.meshes.new('body')
    names = ['paint', 'trim', 'glass'] + EXTRA_BODY_MATS
    mat_slots(me, names)
    bm = bmesh.new()
    crease = bm.edges.layers.float.new('crease_edge')
    xs = stations()
    rows = [[bm.verts.new((x, z, y)) for (z, y) in ring(x)] for x in xs]
    K = len(rows[0])
    for i in range(len(rows) - 1):
        xm = 0.5 * (xs[i] + xs[i + 1])
        for k in range(K - 1):
            f = bm.faces.new((rows[i][k], rows[i][k + 1], rows[i + 1][k + 1], rows[i + 1][k]))
            f.material_index = names.index(band_mat(k, xm))
            f.smooth = True
    # end caps: two rings stepping in to the mirror plane, all quads (an n-gon cap pinched the
    # subdivided surface into wrinkles)
    for end, sgn in ((0, -1), (len(rows) - 1, 1)):
        x0 = xs[end]
        mid = 0.5 * (sill(x0) + deck(x0))
        cap1 = [bm.verts.new((x0 + sgn * 0.035, v.co.y * 0.88, lerp(v.co.z, mid, 0.1))) for v in rows[end]]
        cap2 = [bm.verts.new((x0 + sgn * 0.05, 0.0, lerp(v.co.z, mid, 0.2))) for v in rows[end]]
        for (ra, rb) in ((rows[end], cap1), (cap1, cap2)):
            for k in range(K - 1):
                q = (ra[k], rb[k], rb[k + 1], ra[k + 1])
                f = bm.faces.new(q if sgn < 0 else q[::-1])
                f.material_index = 0 if k > 1 else 1
                f.smooth = True
    bm.normal_update()
    # creases: the shoulder line, the greenhouse base, the bottom edge
    for e in bm.edges:
        a, b = e.verts
        if abs(a.co.x - b.co.x) < 1e-6:
            continue
        ka = kb = None
        for row in rows:
            if a in row:
                ka = row.index(a)
            if b in row:
                kb = row.index(b)
        if ka is None or ka != kb:
            continue
        if ka == 6:
            e[crease] = 0.95
        elif ka == 4 and door(0.5 * (a.co.x + b.co.x)) > 0.3:
            e[crease] = 0.55
        elif ka == 7:
            e[crease] = 0.9
        elif ka == 2:
            e[crease] = 0.6
        elif ka == 8 and cabin(0.5 * (a.co.x + b.co.x)) > 0.5:
            e[crease] = 0.5
        if ka in RING_CREASE:
            e[crease] = max(e[crease], RING_CREASE[ka])
    if END_CREASE:
        for row in (rows[0], rows[-1]):
            for i in range(len(row) - 1):
                e = bm.edges.get((row[i], row[i + 1]))
                if e is not None and i >= 2:
                    e[crease] = END_CREASE
    bm.to_mesh(me)
    bm.free()
    ob = new_obj('body', me)
    mir = ob.modifiers.new('mirror', 'MIRROR')
    mir.use_axis = (False, True, False)
    mir.use_clip = True
    mir.merge_threshold = 0.001
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    return ob


def apply_all(ob):
    bpy.context.view_layer.objects.active = ob
    for o in bpy.context.scene.objects:
        o.select_set(o == ob)
    for m in list(ob.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)


def cut_arches(body):
    """Wheel arches: a cylinder cut through the body at each axle, and a black liner."""
    bm = bmesh.new()
    bm.from_mesh(body.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=0.0008)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(body.data)
    bm.free()
    cutters = []
    for x in (AX, -AX):
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=WR + 0.045, depth=3.0, location=(x, 0, WR + 0.005),
                                            rotation=(math.pi / 2, 0, 0))
        cutters.append(bpy.context.active_object)
    for c in cutters:
        mod = body.modifiers.new('arch', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = c
        mod.solver = 'EXACT'
        apply_all(body)
        bpy.data.objects.remove(c)
    # where the exact solver met a non-manifold patch it can keep the cutter's end caps (at y = +-1.5):
    # nothing of the body lives out there, so drop them
    bm = bmesh.new()
    bm.from_mesh(body.data)
    out = [v for v in bm.verts if abs(v.co.y) > 1.3]
    if out:
        print('arch caps dropped:', len(out))
        bmesh.ops.delete(bm, geom=out, context='VERTS')
    bm.to_mesh(body.data)
    bm.free()
    # liners: the inside of each arch, an open half tube
    me = bpy.data.meshes.new('liners')
    mat_slots(me, ['arch'])
    bm = bmesh.new()
    for x in (AX, -AX):
        for side in (1, -1):
            r = WR + 0.04
            y0, y1 = side * 0.45, side * (width(x) - 0.04)
            seg = 28
            prev = None
            for i in range(seg + 1):
                a = math.pi * (-0.12 + 1.24 * i / seg)
                cx, cz = x + r * math.cos(a), WR + 0.005 + r * math.sin(a)
                cur = (bm.verts.new((cx, y0, cz)), bm.verts.new((cx, y1, cz)))
                if prev:
                    f = bm.faces.new((prev[0], prev[1], cur[1], cur[0]) if side > 0 else (prev[1], prev[0], cur[0], cur[1]))
                    f.smooth = True
                prev = cur
            # inner wall
            wall = []
            for i in range(seg + 1):
                a = math.pi * (-0.12 + 1.24 * i / seg)
                wall.append(bm.verts.new((x + r * math.cos(a), y0, WR + 0.005 + r * math.sin(a))))
            bm.faces.new(wall if side < 0 else wall[::-1])
    bm.to_mesh(me)
    bm.free()
    return new_obj('liners', me)


# ---- panel gaps --------------------------------------------------------------
# Each shut line is a plane (axis, value) cut into the finished body inside a
# box: (axis 'X', 'Y' or 'Z', value; X range, |Y| range, Z range). Blender
# frame: X forward, Y across (both sides cut), Z up.
XDF, XDR = 0.88, -0.42      # door front and rear shut lines


def gaps():
    zb = lambda x: sill(x) + 0.12
    return [
        ('X', XDF, (XDF - 0.1, XDF + 0.1), (0.55, 2), (zb(XDF) - 0.02, shoulder(XDF) + 0.02)),
        ('X', XDR, (XDR - 0.1, XDR + 0.1), (0.55, 2), (zb(XDR) - 0.02, shoulder(XDR) + 0.02)),
        ('Z', zb(0.2), (XDR, XDF), (0.55, 2), (0, 2)),
        ('X', 2.04, (1.9, 2.2), (0, 0.62), (0.45, 2)),          # front lid nose edge
        ('Y', 0.62, (1.28, 2.04), (0, 2), (0.45, 2)),           # front lid sides
        ('X', 1.28, (1.2, 1.4), (0, 0.62), (0.6, 2)),           # front lid at the cowl
        ('X', -1.66, (-1.8, -1.5), (0, 0.6), (0.8, 2)),         # engine lid front
        ('Y', 0.6, (-2.08, -1.66), (0, 2), (0.8, 2)),           # engine lid sides
        ('X', -2.08, (-2.2, -1.95), (0, 0.6), (0.8, 2)),        # engine lid rear
    ]


def cut_gaps(body, half=0.0028, depth=0.0035):
    """Shut lines: two parallel cuts `half` either side of each plane, the strip between them
    recessed `depth` and dark, so the panels read as separate pieces."""
    me = body.data
    if 'gap' not in [m.name if m else '' for m in me.materials]:
        me.materials.append(get_mat('gap'))
    gi = [m.name if m else '' for m in me.materials].index('gap')
    names = [m.name if m else '' for m in me.materials]
    paint = {names.index(n) for n in ('paint', 'livery') if n in names}
    bm = bmesh.new()
    bm.from_mesh(me)
    ax = {'X': 0, 'Y': 1, 'Z': 2}
    for (a, v, xr, yr, zr) in gaps():
        i = ax[a]
        for sgn in ((1, -1) if a == 'Y' else (1,)):
            for off in (-half, half):
                co = [0, 0, 0]
                co[i] = sgn * v + off
                no = [0, 0, 0]
                no[i] = 1
                bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
            moved = set()
            for f in bm.faces:
                if f.material_index not in paint:
                    continue
                c = f.calc_center_median()
                if abs(c[i] - sgn * v) > half * 0.999:
                    continue
                if not (xr[0] <= c.x <= xr[1] and yr[0] <= abs(c.y) <= yr[1] and zr[0] <= c.z <= zr[1]):
                    continue
                f.material_index = gi
                for vv in f.verts:
                    moved.add(vv)
            for vv in moved:
                vv.co -= vv.normal * depth
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()


# ---- lamp and intake pockets ------------------------------------------------------
# A real lamp or intake sits in a hole in the body: each pocket is the outline pushed `depth`
# into the skin (boolean), its walls in `mat`; the lamp parts are projected onto its floor
# afterwards, so they read as set in, not painted on.
def pockets():
    out = []
    for s in (1, -1):
        def side(pts):
            o = [(s * u, v) for (u, v) in pts]
            return o if s > 0 else o[::-1]
        out.append((side(rounded(0.55, 0.405, 0.4, 0.09, 0.03, skew=0.3)), 'x+', 0.05, 'gloss_black'))
        out.append((side([(0.56, 0.32), (0.7, 0.3), (0.68, 0.21), (0.58, 0.21)]), 'x+', 0.06, 'grille'))
    out.append(([(-0.42, 0.32), (0.42, 0.32), (0.5, 0.2), (-0.5, 0.2)], 'x+', 0.07, 'grille'))
    out.append((rounded(0.0, 0.72, 1.64, 0.1, 0.04), 'x-', 0.03, 'gloss_black'))
    for ax in ('y-', 'y+'):
        out.append((rounded(-0.73, 0.5, 0.4, 0.12, 0.045, skew=0.3), ax, 0.07, 'grille'))
    return out


def cut_pockets(body):
    cutters = []
    for (outline, axis, depth, mat) in pockets():
        me = bpy.data.meshes.new('pocket')
        mat_slots(me, [mat])
        bm = bmesh.new()
        ring_o, ring_i = [], []
        for (u, v) in outline:
            if axis == 'x+':
                co = (L2 + 0.4, u, v)
            elif axis == 'x-':
                co = (-L2 - 0.4, u, v)
            else:
                co = (u, -SIDE_Y if axis == 'y-' else SIDE_Y, v)
            ring_o.append(bm.verts.new(co))
            ring_i.append(bm.verts.new(co))
        n = len(outline)
        bm.faces.new(ring_o)
        bm.faces.new(ring_i[::-1])
        for i in range(n):
            j = (i + 1) % n
            bm.faces.new((ring_o[i], ring_o[j], ring_i[j], ring_i[i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(me)
        bm.free()
        ob = new_obj('pocket', me)
        vg = ob.vertex_groups.new(name='inner')   # the verts were made in (outer, inner) pairs
        vg.add([i for i in range(len(me.vertices)) if i % 2 == 1], 1.0, 'REPLACE')
        sw = ob.modifiers.new('sw', 'SHRINKWRAP')
        sw.target = body
        sw.wrap_method = 'PROJECT'
        sw.use_project_x = axis.startswith('x')
        sw.use_project_y = axis.startswith('y')
        sw.use_negative_direction = True
        sw.use_positive_direction = True
        sw.offset = 0.0
        sw.vertex_group = 'inner'
        apply_all(ob)
        # the floor sits `depth` straight in along the view axis, so the walls run parallel to it and
        # every lamp part projected along that axis lands on the floor, not on a wall
        dv = {'x+': (-depth, 0, 0), 'x-': (depth, 0, 0), 'y-': (0, depth, 0), 'y+': (0, -depth, 0)}[axis]
        for i, v in enumerate(ob.data.vertices):
            if i % 2 == 1:
                v.co.x += dv[0]
                v.co.y += dv[1]
        inner = [v.co for i, v in enumerate(ob.data.vertices) if i % 2 == 1]
        missed = sum(1 for c in inner if (abs(c.x) > L2 + 0.1 if axis.startswith('x') else abs(c.y) > 1.2))
        if missed:
            print('pocket skipped (projection missed %d of %d):' % (missed, len(inner)), axis, outline[0])
            bpy.data.objects.remove(ob)
            continue
        cutters.append(ob)
    for c in cutters:
        mod = body.modifiers.new('pocket', 'BOOLEAN')
        mod.operation = 'DIFFERENCE'
        mod.object = c
        mod.solver = 'EXACT'
        mod.material_mode = 'TRANSFER'
        apply_all(body)
        bpy.data.objects.remove(c)


def project_shape(name, mat, outline, target, axis, offset=0.004, n=3):
    """A flat panel with the 2D outline (list of (u, v)) gridded and projected onto the body along
    -axis (shrinkwrap), lifted `offset` off it: lamps, grille, intakes. axis 'x+' front, 'x-' rear."""
    me = bpy.data.meshes.new(name)
    mat_slots(me, [mat])
    bm = bmesh.new()
    us = [p[0] for p in outline]
    vs = [p[1] for p in outline]
    # fill the outline: a fan of strips between its two halves (outline given as a closed loop)
    verts = []
    for (u, v) in outline:
        if axis == 'x+':
            co = (L2 + 0.4, u, v)
        elif axis == 'x-':
            co = (-L2 - 0.4, u, v)
        else:  # 'y-' / 'y+' side, outline in (x, z)
            co = (u, -SIDE_Y if axis == 'y-' else SIDE_Y, v)
        verts.append(bm.verts.new(co))
    f = bm.faces.new(verts)
    bmesh.ops.triangulate(bm, faces=[f])
    bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=n, use_grid_fill=True)
    bm.to_mesh(me)
    bm.free()
    ob = new_obj(name, me)
    sw = ob.modifiers.new('sw', 'SHRINKWRAP')
    sw.target = target
    sw.wrap_method = 'PROJECT'
    sw.use_project_x = axis.startswith('x')
    sw.use_project_y = axis.startswith('y')
    sw.use_negative_direction = True
    sw.use_positive_direction = True
    sw.offset = offset
    apply_all(ob)
    # a vertex the projection missed stays out on the panel plane: drop it
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    far = [v for v in bm.verts if (abs(v.co.x) > L2 + 0.1 if axis.startswith('x') else abs(v.co.y) > SIDE_Y - 0.2)]
    bmesh.ops.delete(bm, geom=far, context='VERTS')
    # face outward (three.js culls back faces; Cycles drew them either way)
    out = Vector((1, 0, 0)) if axis == 'x+' else Vector((-1, 0, 0)) if axis == 'x-' else Vector((0, -1 if axis == 'y-' else 1, 0))
    bm.normal_update()
    if bm.faces and sum((f.normal.dot(out) for f in bm.faces), 0.0) < 0:
        bmesh.ops.reverse_faces(bm, faces=bm.faces[:])
    bm.to_mesh(ob.data)
    bm.free()
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def rounded(cx, cy, w, h, r, n=6, skew=0.0):
    """A rounded rectangle outline (u, v) centered at cx, cy; skew leans its top toward +u."""
    pts = []
    for (qx, qy, a0) in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
        ox, oy = cx + qx * (w / 2 - r), cy + qy * (h / 2 - r)
        for i in range(n + 1):
            a = math.radians(a0 + 90 * i / n)
            pts.append((ox + r * math.cos(a) + skew * (oy + r * math.sin(a) - cy), oy + r * math.sin(a)))
    return pts


def build_details(body):
    parts = []
    # headlights: a thin swept LED blade over two projector lenses in a gloss-black pod
    for s in (1, -1):
        def side(pts):
            out = [(s * u, v) for (u, v) in pts]
            return out if s > 0 else out[::-1]
        parts.append(project_shape('head_house', 'head_house', side(rounded(0.55, 0.405, 0.38, 0.075, 0.03, skew=0.3)), body, 'x+', 0.003))
        parts.append(project_shape('head', 'head', side(rounded(0.55, 0.434, 0.38, 0.018, 0.009, skew=0.3)), body, 'x+', 0.007))
        for u in (0.48, 0.6):
            parts.append(project_shape('head', 'head', side(rounded(u, 0.392, 0.055, 0.04, 0.02)), body, 'x+', 0.006))
        # a vertical LED fang at the inner end of each pod
        parts.append(project_shape('head', 'head', side(rounded(0.39, 0.395, 0.016, 0.07, 0.008, skew=-0.2)), body, 'x+', 0.007))
    # the mouth: a wide trapezoid intake with a mesh look, corner ducts, a splitter lip
    mouth = [(-0.42, 0.32), (0.42, 0.32), (0.5, 0.2), (-0.5, 0.2)]
    parts.append(project_shape('mouth', 'grille', mouth, body, 'x+', 0.004, n=4))
    for s in (1, -1):
        duct = [(s * 0.56, 0.32), (s * 0.7, 0.3), (s * 0.68, 0.21), (s * 0.58, 0.21)]
        parts.append(project_shape('vent', 'grille', duct if s > 0 else duct[::-1], body, 'x+', 0.004))
    parts.append(box_part('splitter', 'trim', (L2 - 0.13, 0, 0.16), (0.16, 1.4, 0.02), 0.006, 1))
    # tail: a full-width light bar over a smoked lens, wrapping corner lamps
    parts.append(project_shape('tail_house', 'tail_lens', rounded(0.0, 0.72, 1.64, 0.1, 0.04), body, 'x-', 0.003))
    parts.append(project_shape('tail', 'tail', rounded(0.0, 0.742, 1.52, 0.016, 0.008), body, 'x-', 0.007))
    for s in (1, -1):
        out = [(s * u, v) for (u, v) in rounded(0.7, 0.715, 0.2, 0.07, 0.03)]
        parts.append(project_shape('tail_end', 'tail', out if s > 0 else out[::-1], body, 'x-', 0.006))
    parts.append(project_shape('plate', 'gloss_black', rounded(0.0, 0.53, 0.52, 0.12, 0.02), body, 'x-', 0.003))
    parts.append(project_shape('diffuser', 'trim', rounded(0.0, 0.31, 1.6, 0.18, 0.04), body, 'x-', 0.004))
    for s in (1, -1):   # quad exhaust tips in the middle of the diffuser, and diffuser fins
        for u in (0.09, 0.22):
            bpy.ops.mesh.primitive_cylinder_add(vertices=20, radius=0.042, depth=0.16, location=(-L2 + 0.04, s * u, 0.29),
                                                rotation=(0, math.pi / 2, 0))
            ex = bpy.context.active_object
            ex.data.materials.append(get_mat('disc'))
            parts.append(ex)
        for u in (0.42, 0.6):
            parts.append(box_part('fin', 'trim', (-L2 + 0.12, s * u, 0.27), (0.3, 0.018, 0.12), 0.004, 0))
    # side air intake ahead of the rear wheel
    for ax in ('y-', 'y+'):
        parts.append(project_shape('scoop', 'grille', rounded(-0.73, 0.5, 0.4, 0.12, 0.045, skew=0.3), body, ax, 0.004))
    # mirrors
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.1, location=(XA - 0.16, s * 0.86, shoulder(XA) + 0.1))
        m = bpy.context.active_object
        m.scale = (0.75, 0.9, 0.5)
        m.data.materials.append(get_mat('paint'))
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.018, depth=0.12, location=(XA - 0.14, s * 0.76, shoulder(XA) + 0.08),
                                            rotation=(math.pi / 2, 0, 0))
        st = bpy.context.active_object
        st.data.materials.append(get_mat('gloss_black'))
        parts.append(st)
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def box_part(name, mat, center, size, bevel=0.03, sub=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center)
    ob = bpy.context.active_object
    ob.name = name
    ob.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = ob.modifiers.new('bev', 'BEVEL')
        b.width = bevel
        b.segments = 2
    if sub:
        sm = ob.modifiers.new('sub', 'SUBSURF')
        sm.levels = sub
    apply_all(ob)
    ob.data.materials.append(get_mat(mat))
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def build_cabin():
    """What the glass shows: a dark tub, two bucket seats, the dash, the wheel, a rear bulkhead."""
    parts = []
    parts.append(box_part('tub', 'cabin', (-0.05, 0, 0.3), (2.3, 1.5, 0.16), 0.04, 0))
    parts.append(box_part('wall', 'cabin', (-0.62, 0, 0.7), (0.08, 1.4, 0.6), 0.02, 0))
    parts.append(box_part('dash', 'cabin', (0.9, 0, 0.7), (0.4, 1.45, 0.16), 0.06, 1))
    for s in (1, -1):
        y = s * 0.36
        parts.append(box_part('seat', 'seat', (0.27, y, 0.44), (0.5, 0.48, 0.14), 0.05, 1))
        sb = box_part('back', 'seat', (-0.02, y, 0.74), (0.13, 0.46, 0.62), 0.05, 1)
        sb.rotation_euler = (0, -0.28, 0)
        parts.append(sb)
        parts.append(box_part('door_in', 'cabin', (0.25, s * 0.68, 0.56), (1.3, 0.05, 0.3), 0.02, 0))
    # steering wheel on the left (the game drives on the right)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.78, 0.32, 0.84), rotation=(0, math.pi / 2 - 0.45, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(get_mat('trim'))
    parts.append(sw)
    return parts


def lathe(bm, prof, seg, mat_index, x0=0.0, closed=False):
    """Revolve profile [(r, y)] about the Y axis (the axle), y across the wheel."""
    rings = []
    for (r, y) in prof:
        row = []
        for i in range(seg):
            a = 2 * math.pi * i / seg
            row.append(bm.verts.new((r * math.cos(a), y, r * math.sin(a))))
        rings.append(row)
    for j in range(len(rings) - 1):
        for i in range(seg):
            f = bm.faces.new((rings[j][i], rings[j][(i + 1) % seg], rings[j + 1][(i + 1) % seg], rings[j + 1][i]))
            f.material_index = mat_index
            f.smooth = True
    return rings


def build_wheel():
    """One wheel at the origin, axle along Y, outer face toward -Y (the game mirrors it per side)."""
    me = bpy.data.meshes.new('wheel')
    names = ['tire', 'rim', 'disc', 'caliper', 'trim', 'tire_hi']
    mat_slots(me, names)
    bm = bmesh.new()
    h = TW / 2
    rr = RR   # rim radius (low-profile tire)
    # tire: rounded shoulders, sidewall bulge
    tp = []
    for i in range(15):
        t = i / 14
        a = math.pi * t
        tp.append((rr + 0.01 + (WR - rr - 0.01) * (0.55 + 0.45 * math.sin(a)) ** 0.35, -h + TW * (0.5 - 0.5 * math.cos(a))))
    tp = [(rr - 0.005, -h + 0.02)] + tp + [(rr - 0.005, h - 0.02)]
    rings = lathe(bm, tp, 48, 0)
    # the outer sidewall's raised band (lettering) a little lighter; the tread in alternating blocks
    for j in range(len(rings) - 1):
        for i in range(48):
            v = rings[j][i]
            for f in v.link_faces:
                if f.material_index != 0:
                    continue
                cy = sum(w.co.y for w in f.verts) / 4
                cr = sum(math.hypot(w.co.x, w.co.z) for w in f.verts) / 4
                if cr > WR - 0.012 and (i % 2) == 0:
                    f.material_index = 5
                elif cy < -h + 0.06 and rr + 0.025 < cr < WR - 0.03:
                    f.material_index = 5
    # rim barrel and lip
    lathe(bm, [(rr, -h + 0.02), (rr + 0.012, -h + 0.03), (rr, -h + 0.04), (rr - 0.02, -h + 0.07), (rr - 0.02, h - 0.03), (rr, h - 0.02)], 48, 1)
    # brake disc and hub
    lathe(bm, [(0.05, -h + 0.13), (0.2, -h + 0.13), (0.2, -h + 0.15), (0.05, -h + 0.15)], 32, 2)
    lathe(bm, [(0.0, -h + 0.045), (0.05, -h + 0.045), (0.06, -h + 0.07), (0.06, -h + 0.13)], 20, 1)
    # spokes: concave split spokes (a Y from each hub arm), a chamfered section, deeper at the hub
    n = SPOKES
    sec = ((-1.0, 0.0), (-0.75, -0.012), (0.75, -0.012), (1.0, 0.0), (0.7, 0.03), (-0.7, 0.03))
    def spoke(a0, pts):
        rows = []
        for (r, y, wdt, da0) in pts:
            row = []
            for (u, dy) in sec:
                aa = a0 + da0 + u * wdt / r
                row.append(bm.verts.new((r * math.cos(aa), y + dy, r * math.sin(aa))))
            rows.append(row)
        m = len(sec)
        for j in range(len(rows) - 1):
            for q in range(m):
                f = bm.faces.new((rows[j][q], rows[j][(q + 1) % m], rows[j + 1][(q + 1) % m], rows[j + 1][q]))
                f.material_index = 1
                f.smooth = True
    for i in range(n):
        a = 2 * math.pi * i / n
        spread = math.pi / n * (0.3 if n <= 6 else 0.42)
        wd = 1.6 if n <= 6 else 1.0
        spoke(a, ((0.06, -h + 0.085, 0.03 * wd, 0.0), (0.11, -h + 0.06, 0.026 * wd, 0.0)))
        for side in (-1, 1):
            spoke(a, ((0.105, -h + 0.062, 0.021 * wd, 0.0), (0.17, -h + 0.045, 0.019 * wd, side * spread * 0.6),
                      (rr - 0.012, -h + 0.03, 0.022 * wd, side * spread)))
    # center cap and lug nuts
    lathe(bm, [(0.0, -h + 0.07), (0.035, -h + 0.072), (0.048, -h + 0.08), (0.06, -h + 0.09)], 24, 2)
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.011, radius2=0.011, depth=0.02,
                              matrix=Matrix.Translation((0.075 * math.cos(a), -h + 0.085, 0.075 * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    # caliper: a block over the disc, top-rear (does not turn with the wheel in reality; fine here)
    bmesh.ops.create_cube(bm, size=1.0, matrix=Matrix.Translation((-0.13, -h + 0.115, 0.1)) @ Matrix.Diagonal((0.12, 0.035, 0.09, 1)))
    for f in bm.faces:
        if f.material_index == 0 and len(f.verts) == 4 and all(abs(v.co.y - (-h + 0.115)) < 0.04 for v in f.verts) and \
                all(abs(v.co.x + 0.13) < 0.07 for v in f.verts):
            f.material_index = 3
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    ob = new_obj('wheel', me)
    return ob


def place_wheels(wheel):
    """Copies of the wheel at the four corners (for the AO bake and renders only)."""
    out = []
    for x in (AX, -AX):
        for s in (1, -1):
            c = wheel.copy()
            c.data = wheel.data
            c.location = (x, s * AZ, WR)
            if s > 0:
                c.rotation_euler = (0, 0, math.pi)
            bpy.context.scene.collection.objects.link(c)
            out.append(c)
    return out


def bake_ao(objs, samples=160):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.world = sc.world or bpy.data.worlds.new('w')
    sc.world.light_settings.distance = 0.4     # occlusion reach (m): contact shading, not a dirty film
    for ob in objs:
        me = ob.data
        if 'ao' not in me.color_attributes:
            me.color_attributes.new('ao', 'FLOAT_COLOR', 'POINT')
        me.color_attributes.active_color = me.color_attributes['ao']
        bpy.context.view_layer.objects.active = ob
        for o in sc.objects:
            o.select_set(o == ob)
        sc.render.bake.target = 'VERTEX_COLORS'
        bpy.ops.object.bake(type='AO', target='VERTEX_COLORS')


def export(parts, path):
    """parts: name -> list of objects. Writes positions/normals/colors/cls/index in the game frame."""
    out = {}
    dg = bpy.context.evaluated_depsgraph_get()
    for name, objs in parts.items():
        P, N, C, K, I = [], [], [], [], []
        for ob in objs:
            ev = ob.evaluated_get(dg)
            me = ev.to_mesh()
            me.calc_loop_triangles()
            mw = ob.matrix_world
            nm = mw.to_3x3().inverted().transposed()
            ao = me.color_attributes.get('ao')
            corner_n = me.corner_normals
            for tri in me.loop_triangles:
                mname = me.materials[tri.material_index].name if me.materials else 'paint'
                base = MATS[mname.split('.')[0]][1]
                cls = CLS[MATS[mname.split('.')[0]][0]]
                for li, vi in zip(tri.loops, tri.vertices):
                    co = mw @ me.vertices[vi].co
                    n = (nm @ corner_n[li].vector).normalized()
                    a = ao.data[vi].color[0] if ao else 1.0
                    a = 0.4 + 0.6 * a
                    I.append(len(P) // 3)
                    P += [co.x, co.z, -co.y]
                    N += [n.x, n.z, -n.y]
                    C += [base[0] * a, base[1] * a, base[2] * a]
                    K.append(cls)
            ev.to_mesh_clear()
        out[name] = {'position': [round(v, 4) for v in P], 'normal': [round(v, 3) for v in N],
                     'color': [round(v, 4) for v in C], 'cls': K}
    os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
    with open(path, 'w') as f:
        json.dump(out, f)


def render(path, views, samples=24):
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = False
    world = sc.world or bpy.data.worlds.new('w')
    sc.world = world
    world.use_nodes = True
    nt = world.node_tree
    bg = nt.nodes.get('Background')
    hdri = os.environ.get('HDRI')
    if hdri:   # a photo studio or street for paint reflections (render only, not shipped)
        env = nt.nodes.new('ShaderNodeTexEnvironment')
        env.image = bpy.data.images.load(hdri)
        nt.links.new(env.outputs[0], bg.inputs[0])
        bg.inputs[1].default_value = float(os.environ.get('HDRI_GAIN', '1'))
        paint = _mats.get('paint')
        if paint:
            b = paint.node_tree.nodes.get('Principled BSDF')
            b.inputs['Base Color'].default_value = tuple(float(c) for c in os.environ.get('PAINT', '0.6,0.03,0.02').split(',')) + (1,)
            b.inputs['Roughness'].default_value = 0.35
            b.inputs['Coat Weight'].default_value = 1.0
            b.inputs['Coat Roughness'].default_value = 0.02
    elif bg:
        bg.inputs[0].default_value = (0.5, 0.55, 0.65, 1)
    if not hdri:
        sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
        sun.data.energy = 3.5
        sun.rotation_euler = (0.7, 0.2, 2.4)
        sc.collection.objects.link(sun)
    me = bpy.data.meshes.new('floor')
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=1, y_segments=1, size=20)
    bm.to_mesh(me)
    bm.free()
    fl = new_obj('floor', me)
    if hdri:
        fm = bpy.data.materials.new('floor')
        fb = fm.node_tree.nodes.get('Principled BSDF')
        fb.inputs['Base Color'].default_value = (0.02, 0.02, 0.025, 1)
        fb.inputs['Roughness'].default_value = 0.22
        me.materials.append(fm)
        sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = 900, 420
    cam = new_obj('cam', bpy.data.cameras.new('cam'))
    sc.camera = cam
    cam.data.lens = 50
    base, ext = os.path.splitext(path)
    sc_ = L2 / 2.275   # bigger cars, the camera further back
    for name, pos in views:
        cam.location = Vector(pos) * sc_
        d = Vector((0, 0, 0.5 * H / 1.23)) - cam.location
        cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
        sc.render.filepath = base + '-' + name + ext
        bpy.ops.render.render(write_still=True)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    body = build_body()
    apply_all(body)
    liners = cut_arches(body)
    cut_pockets(body)
    # fewer triangles, the same silhouette; the edges between materials (glass, trim) stay put so the
    # window outlines stay clean, and the shut lines are cut after, crisp
    keep = body.vertex_groups.new(name='keep')
    me = body.data
    vm = {}
    for p in me.polygons:
        for vi in p.vertices:
            vm.setdefault(vi, set()).add(p.material_index)
    keep.add([vi for vi, ms in vm.items() if len(ms) > 1], 1.0, 'REPLACE')
    dec = body.modifiers.new('dec', 'DECIMATE')
    dec.ratio = DEC
    dec.vertex_group = 'keep'
    dec.invert_vertex_group = True
    apply_all(body)
    cut_gaps(body)
    details = build_details(body)
    cabin_parts = build_cabin()
    details += cabin_parts
    wheel = build_wheel()
    corners = place_wheels(wheel)
    glass_only = '--fast' not in sys.argv
    if '--fast' not in sys.argv:
        # the outside first with the cabin hidden (its door panels sit close behind the skin and
        # blackened the doors), then the cabin with everything in place
        for o in cabin_parts:
            o.hide_render = True
        bake_ao([body, liners, wheel] + [d for d in details if d not in cabin_parts and d.data.materials[0].name not in ('head', 'tail')])
        for o in cabin_parts:
            o.hide_render = False
        bake_ao(cabin_parts)
    if '--out' in sys.argv:
        # the glass faces leave the body for their own part
        # (an open car has no glass in its skin: its screen is a detail part)
        glass = [o for o in details if o.data.materials[0].name == 'glass']
        if any(p.material_index == 2 for p in body.data.polygons):
            bpy.context.view_layer.objects.active = body
            for o in bpy.context.scene.objects:
                o.select_set(o == body)
            bpy.ops.object.mode_set(mode='EDIT')
            bpy.ops.mesh.select_all(action='DESELECT')
            body.active_material_index = 2
            bpy.ops.object.material_slot_select()
            bpy.ops.mesh.separate(type='SELECTED')
            bpy.ops.object.mode_set(mode='OBJECT')
            glass += [o for o in bpy.context.scene.objects if o.name.startswith('body.')][:1]
        lamps = [o for o in details if o.data.materials[0].name in ('head', 'tail')]
        rest = [o for o in details if o not in lamps and o not in glass]
        wheel.location = (0, 0, 0)
        export({'body': [body, liners] + rest, 'glass': glass, 'lamps': lamps, 'wheel': [wheel]},
               sys.argv[sys.argv.index('--out') + 1])
    if '--render' in sys.argv:
        wheel.hide_render = True
        render(sys.argv[sys.argv.index('--render') + 1],
               [('f3q', (6.2, -4.0, 1.9)), ('side', (0, -9, 0.7)), ('r3q', (-6.2, -4.0, 2.2)), ('front', (8, 0, 0.9))])


if __name__ == '__main__':
    main()
