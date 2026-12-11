# Bulwark, the four-star SWAT unit: an armored tactical truck (owner
# 2026-12-11: "Your SWAT car looks like something from a Benny Hill movie").
# A tall slab-sided armored box on a truck chassis: a ram bar, a long flat
# hood with a slotted grille, small thick windows, a roof hatch, steps and
# rails, big off-road tires on bead-lock wheels. Original design: no real
# make, product, badge or silhouette.
#
# Faceted armor (chamfered plates, flat shading), not the lofted skin of
# the road cars. Reuses the Kestrel kit for materials, AO bake, export and
# renders (scripts/blender/kestrel.py).
# Run: python scripts/blender/bulwark.py --out build/models/bulwark.json [--render /tmp/b/b.png]
# Sizes match the SWAT unit's spec (src/systems/police.js SWAT_SPEC):
# 6.1 x 2.35 x 2.6 m (the ram bar and the rear step inside the box), wheels at x = +-1.75, radius 0.48, width 0.38,
# wheel centers +-0.995.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Matrix, Vector
import kestrel as k

TITLE = 'Bulwark'
k.L2, k.H = 2.95, 2.6
k.AX, k.WR, k.AZ, k.TW = 1.75, 0.48, 0.995, 0.38
L2, H, AX, WR, AZ, TW = k.L2, k.H, k.AX, k.WR, k.AZ, k.TW
HW = 1.16                          # armor half width at the sill
k.MATS['steel'] = ('TRIM', (0.03, 0.032, 0.035))       # bare black steel: ram bar, steps, rails
k.MATS['armor_trim'] = ('TRIM', (0.012, 0.013, 0.015))  # window frames, gun port plates
k.MATS['livery'] = ('LIVERY', (0.42, 0.44, 0.47))      # the reflective side band
k.MATS['rim'] = ('ALLOY', (0.05, 0.052, 0.056))        # black steel bead-lock wheels
k.MATS['bolt'] = ('CHROME', (0.3, 0.31, 0.32))
k.MATS['amber'] = ('GLOW', (0.9, 0.45, 0.05))


def faces_flat(ob):
    for p in ob.data.polygons:
        p.use_smooth = False


def apply(ob):
    k.apply_all(ob)


def solid(name, mat, corners, bevel=0.035, sub=2, flat=True):
    """A plate from 8 corners: bottom four (rear-right, front-right, front-left, rear-left), then the top four."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    v = [bm.verts.new(c) for c in corners]
    for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
        bm.faces.new([v[i] for i in f])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = k.new_obj(name, me)
    bpy.context.view_layer.objects.active = ob
    if bevel:
        b = ob.modifiers.new('bev', 'BEVEL')
        b.width = bevel
        b.segments = 1
        b.limit_method = 'NONE'
    if sub:
        s = ob.modifiers.new('sub', 'SUBSURF')
        s.subdivision_type = 'SIMPLE'   # density for the AO bake, the shape stays faceted
        s.levels = sub
    apply(ob)
    ob.data.materials.append(k.get_mat(mat))
    if flat:
        faces_flat(ob)
    else:
        for p in ob.data.polygons:
            p.use_smooth = True
    return ob


def block(name, mat, x0, x1, hw0, hw1, zb, zt, inset=0.0, top_x=None, bevel=0.035, sub=2, y0=None):
    """A tapered box x0..x1 (rear to front), half widths hw0 (rear) and hw1 (front), the top edges
    drawn in by `inset`; top_x = (rear, front) moves the top face's ends (a raked face)."""
    tx0, tx1 = top_x if top_x else (x0, x1)
    yc = y0 or 0.0
    c = [(x0, yc - hw0, zb), (x1, yc - hw1, zb), (x1, yc + hw1, zb), (x0, yc + hw0, zb),
         (tx0, yc - hw0 + inset, zt), (tx1, yc - hw1 + inset, zt), (tx1, yc + hw1 - inset, zt), (tx0, yc + hw0 - inset, zt)]
    return solid(name, mat, c, bevel, sub)


def box(name, mat, c, s, bevel=0.012, sub=0):
    return block(name, mat, c[0] - s[0] / 2, c[0] + s[0] / 2, s[1] / 2, s[1] / 2, c[2] - s[2] / 2, c[2] + s[2] / 2,
                 bevel=bevel, sub=sub, y0=c[1])


def cyl(name, mat, c, r, depth, axis='Z', seg=16, flat=False):
    rot = {'Z': (0, 0, 0), 'X': (0, math.pi / 2, 0), 'Y': (math.pi / 2, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=seg, radius=r, depth=depth, location=c, rotation=rot)
    ob = bpy.context.active_object
    ob.name = name
    apply(ob)
    ob.data.materials.append(k.get_mat(mat))
    for p in ob.data.polygons:
        p.use_smooth = not flat and len(p.vertices) == 4
    return ob


def quad(name, mat, pts, out):
    """A flat panel on a face: four corners and the face's outward normal (offset along it)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    o = Vector(out).normalized()
    vs = [bm.verts.new(Vector(p) + o * 0.0) for p in pts]
    f = bm.faces.new(vs)
    bm.normal_update()
    if f.normal.dot(o) < 0:
        f.normal_flip()
    bm.to_mesh(me)
    bm.free()
    ob = k.new_obj(name, me)
    ob.data.materials.append(k.get_mat(mat))
    faces_flat(ob)
    return ob


def arch_cut(ob, r=WR + 0.07):
    """Wheel arches: cylinders through the body at both axles."""
    for x in (AX, -AX):
        bpy.ops.mesh.primitive_cylinder_add(vertices=28, radius=r, depth=4, location=(x, 0, WR + 0.02), rotation=(math.pi / 2, 0, 0))
        cut = bpy.context.active_object
        m = ob.modifiers.new('arch', 'BOOLEAN')
        m.operation = 'DIFFERENCE'
        m.solver = 'EXACT'
        m.object = cut
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.modifier_apply(modifier=m.name)
        bpy.data.objects.remove(cut, do_unlink=True)
    faces_flat(ob)


# ---- the cab's raked face and sloped sides ----------------------------------------
CAB_X0, CAB_XF, CAB_XT = -L2, 1.2, 0.62    # rear, front at the base, front at the roof
CAB_ZB, CAB_ZT = 1.0, 2.5
CAB_IN = 0.13                              # the sides lean in this much over the cab's height


def cab_front(z):
    t = (z - CAB_ZB) / (CAB_ZT - CAB_ZB)
    return CAB_XF + (CAB_XT - CAB_XF) * t, HW - CAB_IN * t


def cab_side(z):
    return HW - CAB_IN * (z - CAB_ZB) / (CAB_ZT - CAB_ZB)


def side_panel(name, mat, xa, xb, za, zb, s, lift=0.008):
    ya, yb = cab_side(za) + lift, cab_side(zb) + lift
    pts = [(xa, s * ya, za), (xb, s * ya, za), (xb, s * yb, zb), (xa, s * yb, zb)]
    lean = CAB_IN / (CAB_ZT - CAB_ZB)
    return quad(name, mat, pts, (0, s, lean))


def front_panel(name, mat, ya, yb, za, zb, lift=0.008):
    xa, _ = cab_front(za)
    xb, _ = cab_front(zb)
    rake = (CAB_XF - CAB_XT) / (CAB_ZT - CAB_ZB)
    n = Vector((1, 0, rake)).normalized()
    pts = [Vector((xa, ya, za)) + n * lift, Vector((xa, yb, za)) + n * lift, Vector((xb, yb, zb)) + n * lift, Vector((xb, ya, zb)) + n * lift]
    return quad(name, mat, pts, n)


def rear_panel(name, mat, ya, yb, za, zb, lift=0.008):
    x = -L2 - lift
    return quad(name, mat, [(x, ya, za), (x, ya, zb), (x, yb, zb), (x, yb, za)], (-1, 0, 0))


def build_shell():
    parts = []
    # the cab and the armored box behind it: one tall plate box, raked face, sides leaning in
    cab = block('cab', 'paint', CAB_X0, CAB_XF, HW, HW, CAB_ZB, CAB_ZT, inset=CAB_IN, top_x=(CAB_X0 + 0.05, CAB_XT), bevel=0.05)
    parts.append(cab)
    # the lower body down to the sill, the wheel arches cut out
    low = block('lower', 'paint', -L2 + 0.02, 2.62, HW, HW - 0.04, 0.6, 1.08, inset=0.0, bevel=0.04)
    arch_cut(low)
    parts.append(low)
    # the hood: a long flat armored hood, a little lower at the nose, chamfered top
    parts.append(block('hood', 'paint', 1.05, 2.72, 1.04, 1.0, 1.0, 1.58, inset=0.1, top_x=(1.05, 2.62), bevel=0.04))
    parts.append(block('hood_ridge', 'paint', 1.2, 2.55, 0.42, 0.38, 1.5, 1.62, inset=0.06, bevel=0.025, sub=1))
    # square fender flares, black, over both axles
    for x in (AX, -AX):
        for s in (1, -1):
            fl = block('flare', 'steel', x - 0.72, x + 0.72, 0.09, 0.09, 0.62, 1.12, bevel=0.02, sub=1, y0=s * (HW - 0.02))
            arch_cut(fl, WR + 0.05)
            parts.append(fl)
    # chassis rails and the belly between the wheels
    parts.append(block('belly', 'steel', -L2 + 0.25, 2.6, 0.82, 0.82, 0.34, 0.62, bevel=0.02, sub=0))
    return parts


def build_details():
    parts, glass, lamps = [], [], []
    # front: a slotted black grille, square lamps in steel cages, a ram bar with a winch
    parts.append(box('grille', 'grille', (2.73, 0, 1.22), (0.04, 1.2, 0.5), 0.01))
    for i in range(9):
        y = -0.52 + i * 0.13
        parts.append(box('slat', 'steel', (2.755, y, 1.22), (0.03, 0.035, 0.46), 0.006))
    for s in (1, -1):
        parts.append(box('lamp_house', 'armor_trim', (2.72, s * 0.83, 1.24), (0.06, 0.3, 0.24), 0.012))
        for dz in (0.05, -0.05):
            lamps.append(box('head', 'head', (2.755, s * 0.83, 1.24 + dz), (0.02, 0.24, 0.07), 0.006))
        for dy in (-0.1, 0.0, 0.1):   # the cage bars
            parts.append(box('cage', 'steel', (2.78, s * 0.83 + dy, 1.24), (0.02, 0.02, 0.26), 0.004))
        lamps.append(box('turn', 'amber', (2.74, s * 1.07, 1.24), (0.04, 0.1, 0.12), 0.006))
    parts.append(box('bumper', 'steel', (2.8, 0, 0.72), (0.24, 2.3, 0.32), 0.02, 1))
    parts.append(box('ram', 'steel', (2.94, 0, 0.72), (0.08, 2.1, 0.2), 0.012))
    for y in (-0.5, 0.5):
        parts.append(box('push_post', 'steel', (2.9, y, 1.0), (0.08, 0.09, 0.82), 0.012))
    parts.append(box('push_top', 'steel', (2.9, 0, 1.38), (0.08, 1.1, 0.08), 0.012))
    parts.append(box('winch', 'armor_trim', (2.88, 0, 0.92), (0.14, 0.5, 0.18), 0.02))
    for s in (1, -1):
        lamps.append(box('fog', 'head', (2.85, s * 0.85, 0.66), (0.02, 0.14, 0.07), 0.005))
        parts.append(box('tow_hook', 'steel', (2.92, s * 0.72, 0.6), (0.1, 0.05, 0.12), 0.01))

    # windshield: two small thick panes in a heavy frame, split down the middle
    parts.append(front_panel('ws_frame', 'armor_trim', -0.98, 0.98, 1.68, 2.34, 0.006))
    for s in (1, -1):
        ya, yb = (0.07, 0.9) if s > 0 else (-0.9, -0.07)
        glass.append(front_panel('ws', 'glass', ya, yb, 1.74, 2.28, 0.014))
        parts.append(front_panel('wiper', 'steel', ya + 0.15, yb - 0.25, 1.76, 1.78, 0.02))
    # sides: small door windows, gun ports, shut lines, handles, the reflective band, steps
    for s in (1, -1):
        for (xa, xb) in ((0.05, 0.82), (-0.95, -0.2)):
            parts.append(side_panel('win_frame', 'armor_trim', xa - 0.06, xb + 0.06, 1.82, 2.32, s, 0.006))
            glass.append(side_panel('win', 'glass', xa, xb, 1.87, 2.27, s, 0.014))
            parts.append(side_panel('port', 'armor_trim', (xa + xb) / 2 - 0.09, (xa + xb) / 2 + 0.09, 1.56, 1.7, s, 0.01))
        for (xa, xb) in ((-2.75, -1.2),):
            parts.append(side_panel('vent', 'armor_trim', xa, xb, 2.2, 2.3, s, 0.008))
        for x in (0.9, -0.12, -1.1):
            parts.append(side_panel('shut', 'gap', x - 0.008, x + 0.008, 1.04, 2.4, s, 0.005))
        for x in (0.62, -0.38):
            parts.append(side_panel('handle', 'steel', x - 0.12, x + 0.12, 1.62 - 0.1, 1.62 - 0.06, s, 0.02))
        parts.append(side_panel('band', 'livery', -2.9, 1.18, 1.32, 1.4, s, 0.006))
        y = s * (HW + 0.04)
        parts.append(box('step', 'steel', (-0.1, y, 0.56), (1.9, 0.15, 0.06), 0.01))
        parts.append(box('step_arm', 'steel', (-0.1, s * (HW - 0.02), 0.6), (1.6, 0.1, 0.05), 0.0))
        # mirrors on long steel stalks
        parts.append(box('mirror_arm', 'steel', (0.92, s * (HW + 0.05), 1.85), (0.05, 0.16, 0.04), 0.005))
        parts.append(box('mirror', 'armor_trim', (0.92, s * (HW + 0.13), 1.78), (0.07, 0.07, 0.36), 0.015))
        # side marker lamps along the roof edge
        lamps.append(box('marker', 'amber', (0.4, s * (cab_side(2.45) + 0.01), 2.45), (0.08, 0.02, 0.04), 0.004))
        # grab rail by the rear door
        parts.append(box('grab', 'steel', (-2.88, s * (HW - 0.12), 1.7), (0.04, 0.04, 0.7), 0.006))

    # roof: a hatch with a ring, a low parapet round the rear, spot lamps, antennas
    parts.append(cyl('hatch_ring', 'steel', (-0.55, 0, CAB_ZT + 0.03), 0.42, 0.06, seg=20))
    parts.append(cyl('hatch', 'paint', (-0.55, 0, CAB_ZT + 0.07), 0.36, 0.05, seg=20))
    parts.append(box('hatch_shield', 'paint', (-0.2, 0, CAB_ZT + 0.06), (0.05, 0.7, 0.1), 0.01))
    ry = cab_side(CAB_ZT) - CAB_IN - 0.05
    for s in (1, -1):
        parts.append(box('rail', 'steel', (-1.6, s * ry, CAB_ZT + 0.05), (2.4, 0.04, 0.04), 0.005))
        for x in (-2.7, -1.6, -0.5):
            parts.append(box('rail_post', 'steel', (x, s * ry, CAB_ZT + 0.025), (0.04, 0.04, 0.06), 0.0))
        parts.append(box('spot', 'armor_trim', (0.5, s * 0.72, CAB_ZT + 0.06), (0.14, 0.16, 0.12), 0.012))
        lamps.append(box('spot_lens', 'head', (0.575, s * 0.72, CAB_ZT + 0.06), (0.01, 0.12, 0.09), 0.003))
        parts.append(box('antenna', 'steel', (-2.6, s * 0.75, CAB_ZT + 0.05), (0.03, 0.03, 0.1), 0.0))
    # rear: twin doors with small windows, a deep step bumper, tall lamps, a ladder
    parts.append(rear_panel('door_line', 'gap', -0.008, 0.008, 1.05, 2.4, 0.005))
    for s in (1, -1):
        ya, yb = (0.18, 0.62) if s > 0 else (-0.62, -0.18)
        parts.append(rear_panel('rwin_frame', 'armor_trim', ya - 0.05, yb + 0.05, 1.86, 2.28, 0.006))
        glass.append(rear_panel('rwin', 'glass', ya, yb, 1.9, 2.24, 0.012))
        parts.append(rear_panel('rport', 'armor_trim', (ya + yb) / 2 - 0.09, (ya + yb) / 2 + 0.09, 1.55, 1.69, 0.01))
        lamps.append(box('tail', 'tail', (-L2 - 0.02, s * 1.0, 1.32), (0.04, 0.16, 0.36), 0.006))
        lamps.append(box('tail_turn', 'amber', (-L2 - 0.02, s * 1.0, 1.06), (0.04, 0.16, 0.12), 0.006))
        parts.append(box('rhandle', 'steel', (-L2 - 0.03, s * 0.12, 1.6), (0.03, 0.03, 0.22), 0.004))
    parts.append(box('rbumper', 'steel', (-L2 + 0.0, 0, 0.72), (0.2, 2.2, 0.26), 0.02, 1))
    parts.append(box('rstep', 'steel', (-L2 - 0.03, 0, 0.62), (0.16, 1.1, 0.05), 0.01))
    parts.append(box('plate', 'gloss_black', (-L2 - 0.01, 0, 0.9), (0.02, 0.5, 0.14), 0.004))
    for z in (1.1, 1.4, 1.7, 2.0, 2.3):
        parts.append(box('rung', 'steel', (-L2 - 0.06, -0.86, z), (0.03, 0.26, 0.03), 0.0))
    for y in (-0.98, -0.74):
        parts.append(box('ladder', 'steel', (-L2 - 0.06, y, 1.72), (0.03, 0.03, 1.4), 0.0))
    # exhaust stack behind the right front wheel
    parts.append(cyl('exhaust', 'steel', (-0.95, -(HW + 0.06), 0.5), 0.05, 0.25, 'Y', 10))
    return parts, glass, lamps


def build_cabin():
    """What the small windows show: a dark interior, two seats, a dash."""
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.9, 0, 1.08), (3.6, 2.0, 0.12), 0.02, 0),
             bp('dash', 'cabin', (0.75, 0, 1.6), (0.5, 1.9, 0.25), 0.05, 0),
             bp('bulk', 'cabin', (-1.25, 0, 1.75), (0.08, 2.0, 1.4), 0.0, 0)]
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (0.1, s * 0.48, 1.3), (0.5, 0.5, 0.14), 0.04, 0))
        parts.append(bp('back', 'seat', (-0.16, s * 0.48, 1.68), (0.12, 0.5, 0.7), 0.04, 0))
    return parts


def build_wheel():
    """An off-road wheel: a tall tire with chunky tread blocks, a black steel bead-lock rim with bolts.
    At the origin, axle along Y, outer face toward -Y (the game mirrors it per side)."""
    me = bpy.data.meshes.new('wheel')
    k.mat_slots(me, ['tire', 'rim', 'bolt', 'tire_hi', 'steel'])
    bm = bmesh.new()
    h = TW / 2
    rr = 0.28
    SEG = 28
    prof = [(rr - 0.005, -h + 0.03), (rr + 0.03, -h + 0.005)]
    for i in range(7):
        t = i / 6
        a = math.pi * t
        r = rr + 0.04 + (WR - rr - 0.04) * (0.5 + 0.5 * math.sin(a)) ** 0.25
        prof.append((min(r, WR - 0.03), -h + TW * (0.5 - 0.5 * math.cos(a))))
    prof += [(rr + 0.03, h - 0.005), (rr - 0.005, h - 0.03)]
    rings = k.lathe(bm, prof, SEG, 0)
    # tread blocks: alternating lugs across the crown, staggered left and right
    for j in range(2, len(prof) - 2):
        r0, y0 = prof[j]
        if r0 < WR - 0.06:
            continue
        for i in range(SEG):
            v = rings[j][i]
            side = 1 if y0 > 0 else -1
            lug = ((i + (0 if side > 0 else 1)) % 2) == 0
            grow = 0.03 if lug else 0.0
            if abs(y0) < 0.04:
                grow = 0.03
            s = (r0 + grow) / r0
            v.co.x *= s
            v.co.z *= s
    for f in bm.faces:
        if f.material_index == 0:
            cr = sum(math.hypot(w.co.x, w.co.z) for w in f.verts) / len(f.verts)
            if cr > WR - 0.015:
                f.material_index = 3
    # the rim: a deep dish, a bead-lock ring with bolts, a center hub
    k.lathe(bm, [(rr, -h + 0.03), (rr, -h + 0.06), (rr - 0.03, -h + 0.08), (rr - 0.03, h - 0.03), (rr, h - 0.03)], SEG, 1)
    k.lathe(bm, [(rr + 0.02, -h + 0.012), (rr + 0.02, -h + 0.03), (rr - 0.045, -h + 0.03), (rr - 0.045, -h + 0.012)], SEG, 4)
    k.lathe(bm, [(0.0, -h + 0.09), (0.12, -h + 0.09), (rr - 0.03, -h + 0.1), (rr - 0.03, -h + 0.13)], 24, 1)
    k.lathe(bm, [(0.0, -h + 0.05), (0.07, -h + 0.05), (0.09, -h + 0.07), (0.09, -h + 0.1)], 12, 4)
    for i in range(10):
        a = 2 * math.pi * i / 10
        rb = rr - 0.012
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.011, radius2=0.011, depth=0.02,
                              matrix=Matrix.Translation((rb * math.cos(a), -h + 0.01, rb * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    # the rim's windows: dark holes in the dish
    for i in range(8):
        a = 2 * math.pi * i / 8
        rb = 0.19
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.04, radius2=0.04, depth=0.004,
                              matrix=Matrix.Translation((rb * math.cos(a), -h + 0.094, rb * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for i in range(6):
        a = 2 * math.pi * i / 6 + 0.2
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.012, radius2=0.012, depth=0.03,
                              matrix=Matrix.Translation((0.06 * math.cos(a), -h + 0.045, 0.06 * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    # cones get material 0 (tire): bolts chrome, windows dark
    for p in me.polygons:
        c = p.center
        r = math.hypot(c.x, c.z)
        if p.material_index == 0 and r < rr - 0.002:
            if abs(r - (rr - 0.012)) < 0.02 and c.y < -h + 0.03:
                p.material_index = 2
            elif abs(r - 0.19) < 0.05:
                p.material_index = 4
            else:
                p.material_index = 2
    for p in me.polygons:
        p.use_smooth = True
    return k.new_obj('wheel', me)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shell = build_shell()
    details, glass, lamps = build_details()
    cabin = build_cabin()
    wheel = build_wheel()
    corners = k.place_wheels(wheel)
    if '--fast' not in sys.argv:
        for o in cabin + glass + lamps:
            o.hide_render = True
        k.bake_ao(shell + details + [wheel])
        for o in cabin:
            o.hide_render = False
        k.bake_ao(cabin)
        for o in glass + lamps:
            o.hide_render = False
    if '--out' in sys.argv:
        k.export({'body': shell + details + cabin, 'glass': glass, 'lamps': lamps, 'wheel': [wheel]},
                 sys.argv[sys.argv.index('--out') + 1])
    if '--render' in sys.argv:
        wheel.hide_render = True
        k.render(sys.argv[sys.argv.index('--render') + 1],
                 [('f3q', (6.2, -4.0, 1.9)), ('side', (0, -9, 0.7)), ('r3q', (-6.2, -4.0, 2.2)), ('front', (8, 0, 0.9))])


if __name__ == '__main__':
    main()
