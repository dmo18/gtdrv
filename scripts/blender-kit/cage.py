# Subdivision-cage SUV (D 2026-12-20: the lofted V6 shells read "like a 1980s
# British concept car, not South Florida kick-ass"; the bar is a car a TikTok
# millennial would pay to drive). Real car modelers shape a coarse cage and
# let subdivision smooth it, with creased edges for crisp character lines.
# This does the same from numbers: a cage of cross sections (one per station
# along the car), Catmull-Clark subdivision with creases on the shoulder,
# belt, rocker and roof edges, boxy fender haunches over each wheel, arches
# cut by boolean, then the kit details (light bars, grille, intakes, wheels).
#   python scripts/blender-kit/cage.py --out build/blender-kit/tallgrass.json [--fast] [--studio /tmp/c.png]
# Spec 'suv' (Tallgrass): 5.35 x 2.06 x 1.92 m, wheelbase 3.07, wheel radius 0.41.
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import bmesh
from mathutils.bvhtree import BVHTree
import kit
from kit import block, cylinder

kit.MATS['rim'] = ('ALLOY', (0.36, 0.365, 0.385))  # gunmetal performance alloys (black discs at range)

LEN, WID, HT = 5.35, 2.06, 1.92
AX, WR, AZ, TW, RIM = 1.535, 0.41, 0.9, 0.3, 0.37
HW = 0.87            # body side half width between the haunches
FLARE = 0.2         # haunch over each wheel (to WID/2 with the arch lip)
ARCH = 0.48


def sm(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def haunch(x):
    return max(math.exp(-((x - a) / float(os.environ.get('HAUNCH_W', '0.8'))) ** int(os.environ.get('HAUNCH_P', '4'))) for a in (AX, -AX))


# Stations: x, floor z, side scale (plan rounding at the ends), belt z,
# top kind ('hood', 'ws' windshield line, 'cabin', 'bl' back glass, 'deck')
# and top z. Front is +x.
X_F, X_R = 2.62, -2.62
WS_B, WS_T = 1.55, 0.3      # windshield base and top x
BL_T, BL_B = -1.75, -2.5    # back glass top and base x
ROOF = 1.71
def _kind(x):
    if x < BL_B:
        return 'deck'
    if x < BL_T:
        return 'bl'
    if x < WS_T:
        return 'cabin'
    if x < WS_B:
        return 'ws'
    return 'hood'


def _station(x):
    zf = 0.26 + 0.15 * sm(2.3, 2.66, x) ** 1.5 + 0.17 * sm(-2.3, -2.64, x) ** 1.5
    k = 1.0 - 0.035 * sm(2.5, 2.66, x) - 0.05 * sm(-2.5, -2.64, x)
    return (x, zf, k, _kind(x))


# dense stations at the haunch edges so each fender reads as its own volume
# stations spaced by curvature: tighter only at the ends, even along the body
XS = [-2.64, -2.6, -2.52, -2.4, -2.2, -1.9, -1.55, -1.2, -0.85, -0.45, 0.0, 0.45, 0.85, 1.2, 1.55, 1.9, 2.2,
      2.4, 2.52, 2.6, 2.66]
STATIONS = [_station(x) for x in XS]
NP = 10   # profile points per side, bottom center (0) to top center (9)


def belt_z(x):
    return 1.06 + 0.09 * sm(0.8, -2.0, x)       # wedge: the belt kicks up toward the tail


def _hood_u(x):
    return min(1.0, max(0.0, (x - WS_B) / (2.66 - WS_B)))


def hood_z(x):
    # one smooth parabolic droop from the cowl to the nose (C1 at the cowl):
    # a smoothstep over uneven stations rippled the reflections
    return belt_z(x) + 0.04 - 0.09 * _hood_u(x) ** 2


def roof_z(x):
    return ROOF - 0.07 * sm(-0.6, -1.75, x) - 0.03 * sm(0.3, 0.5, x)


def profile(x, zf, k, kind):
    """One side's section, bottom center to top center: (y, z) pairs."""
    fl = FLARE * haunch(x)
    hw = HW * k
    zb = belt_z(x)
    zs = zb - 0.17          # shoulder crease (top of the haunch)
    p = [(0.0, zf), ((hw - 0.2) * k, zf), (hw - 0.05, zf + 0.12), (hw - 0.005 + fl * 0.7, 0.6), (hw + fl, zs), (hw - 0.03, zb)]
    if kind == 'hood':
        zh = hood_z(x)
        u = _hood_u(x)
        dome = 0.025 * 4 * u * (1 - u)                        # restrained central power dome
        # at the cowl the hood points sit under the A-pillar base, then fan in toward
        # the nose: no sideways shear between the last windshield station and the hood
        c = (1 - u) ** 2
        p += [(hw - 0.07, zb + 0.015 - 0.05 * u * u), (hw - 0.22 + 0.1 * c, zh), (hw - 0.48 + 0.26 * c, zh + 0.012 + dome * 0.4),
              (0.0, zh + 0.02 + dome)]
    elif kind == 'deck':
        p += [(hw - 0.07, zb + 0.02), (hw - 0.22, zb + 0.05), (hw - 0.5, zb + 0.06), (0.0, zb + 0.065)]
    else:
        zr = roof_z(x)
        if kind == 'ws':
            t = (WS_B - x) / (WS_B - WS_T)
            zr = hood_z(WS_B) + (roof_z(WS_T) - hood_z(WS_B)) * t
        if kind == 'bl':
            t = (x - BL_B) / (BL_T - BL_B)
            zr = belt_z(BL_B) + 0.06 + (roof_z(BL_T) - belt_z(BL_B) - 0.06) * max(0.0, t)
        inset = 0.06 + 0.06 * sm(zb, ROOF, zr)       # tumblehome
        p += [(hw - 0.07, zb + 0.03), (hw - inset - 0.03, zr - 0.05), (hw - inset - 0.12, zr), (0.0, zr + 0.02)]
    return p


def build_cage():
    bm = bmesh.new()
    rows = []
    for (x, zf, k, kind) in STATIONS:
        pr = profile(x, zf, k, kind)
        left = [bm.verts.new((x, y, z)) for (y, z) in pr]
        right = [left[0]] + [bm.verts.new((x, -y, z)) for (y, z) in pr[1:-1]] + [left[-1]]
        rows.append((left, right, kind, x))
    faces = []
    for i in range(len(rows) - 1):
        for side in (0, 1):
            a, b = rows[i][side], rows[i + 1][side]
            for j in range(NP - 1):
                q = (a[j], a[j + 1], b[j + 1], b[j]) if side == 0 else (a[j], b[j], b[j + 1], a[j + 1])
                f = bm.faces.new(q)
                faces.append((f, i, j))
    # end caps (front fascia, tailgate)
    # Concentric inner rings in the end plane, so the big flat fascia and
    # tailgate are quads; one n-gon pole there shades blotchy after subdivision.
    for idx, rev in ((0, False), (len(rows) - 1, True)):
        left, right = rows[idx][0], rows[idx][1]
        ring = left + right[-2:0:-1]
        zc = sum(v.co.z for v in ring) / len(ring)
        x = ring[0].co.x
        for t in (0.55, 0.22):
            inner = [bm.verts.new((x, v.co.y * t, zc + (v.co.z - zc) * t)) for v in ring]
            n = len(ring)
            for a in range(n):
                q = (ring[a], ring[(a + 1) % n], inner[(a + 1) % n], inner[a])
                bm.faces.new(q[::-1] if rev else q)
            ring = inner
        bm.faces.new(ring[::-1] if rev else ring)
    bm.normal_update()
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    # creases: rocker (2), shoulder (4), belt (5), glass base (6), roof edge (7)
    cl = bm.edges.layers.float.get('crease_edge') or bm.edges.layers.float.new('crease_edge')
    CR = {2: 0.9, 4: 1.0, 5: 1.0, 6: 1.0, 7: 0.85}
    # crease edges that run along the car at one profile index
    # The glass-base and roof-edge creases (6, 7) belong to the greenhouse only:
    # carried onto the hood and deck they fold the panel into ripples.
    vid, vkind = {}, {}
    for (left, right, kind, x) in rows:
        for j in range(NP):
            vid[left[j]] = vid[right[j]] = j
            vkind[left[j]] = vkind[right[j]] = kind
    soft = {'hood', 'deck'}
    for e in bm.edges:
        a, b = e.verts
        if a in vid and b in vid and vid[a] == vid[b] and vid[a] in CR and abs(a.co.x - b.co.x) > 1e-4:
            if vid[a] >= 6 and (vkind[a] in soft or vkind[b] in soft):
                continue
            e[cl] = CR[vid[a]]
    # cap borders: crisp face and tailgate edges
    for idx in (0, len(rows) - 1):
        ring = set(rows[idx][0] + rows[idx][1])
        for e in bm.edges:
            if e.verts[0] in ring and e.verts[1] in ring:
                e[cl] = 1.0
    # materials per cage face
    mat_of = {}
    for (f, i, j) in faces:
        kind = rows[i][2] if rows[i][2] == rows[i + 1][2] else (rows[i][2] + rows[i + 1][2])
        top = j >= 6
        m = 0                                     # paint
        if j <= 0 or (j == 1 and abs(rows[i][3]) < 2.4):
            m = 1                                 # black underbody / sill
        if top:
            kinds = {rows[i][2], rows[i + 1][2]}
            glassy = j == 6 and kinds & {'cabin', 'ws', 'bl'} and kinds != {'hood', 'ws'} and 'deck' not in kinds
            if kinds <= {'cabin', 'ws'} and 'ws' in kinds and j >= 6:
                glassy = True                     # windshield
            if kinds <= {'bl', 'cabin'} and 'bl' in kinds and j >= 6:
                glassy = True                     # back glass
            if kinds == {'hood'} or 'deck' in kinds or kinds == {'hood', 'ws'} and j > 6:
                m = 0
            elif glassy:
                m = 2
            else:
                m = 3                             # gloss black roof (floating roof)
            if kinds == {'hood', 'ws'}:
                m = 0 if j > 6 else 0
        f.material_index = m
    me = bpy.data.meshes.new('cage')
    bm.to_mesh(me)
    bm.free()
    ob = kit.new_obj('body', me)
    for name in ('paint', 'black', 'glass', 'gloss_black'):
        ob.data.materials.append(kit.get_mat(name))
    sub = ob.modifiers.new('sub', 'SUBSURF')
    sub.levels = sub.render_levels = 2
    kit.apply_all(ob)
    for p in ob.data.polygons:
        p.use_smooth = True
    return ob


def strip(name, mat, bvh, facing, zc, h, y0, y1, off=0.004, n=20, mirror=True):
    """A thin band laid on the front (facing 1) or rear (-1) face, following
    the surface found by ray casts, from y0 to y1 (mirrored to -y)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for sgn in ((1, -1) if mirror else (1,)):
        cols = []
        last = None
        for i in range(n + 1):
            y = sgn * (y0 + (y1 - y0) * i / n)
            col = []
            nz = max(1, int(round(h / 0.025)))
            for z in [zc - h / 2 + h * r / nz for r in range(nz + 1)]:
                loc = bvh.ray_cast((facing * 6.0, y, z), (-facing, 0, 0))[0]
                if loc is not None:
                    last = loc.x
                x = (last if last is not None else facing * 2.5) + facing * off
                col.append(bm.verts.new((x, y, z)))
            cols.append(col)
        for i in range(n):
            for r in range(len(cols[i]) - 1):
                a0, a1, b0, b1 = cols[i][r], cols[i][r + 1], cols[i + 1][r], cols[i + 1][r + 1]
                q = (a0, b0, b1, a1) if facing * sgn > 0 else (a0, a1, b1, b0)
                bm.faces.new(q)
    bm.to_mesh(me)
    bm.free()
    return kit._finish(kit.new_obj(name, me), mat, True)


def panel(name, mat, bvh, facing, z0, z1, ya, yb, off=0.006, nu=16, nv=6, mirror=True):
    """A shaped patch on the front (facing 1) or rear (-1) face: rows from z0
    to z1, each spanning ya(t)..yb(t) across (t = 0 bottom .. 1 top), so
    trapezoids, tapers and wedges follow the real surface. Every vertex is
    ray cast and pushed off along the local surface normal; a miss is an
    error, not a guess (Codex review section 5)."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for sgn in ((1, -1) if mirror else (1,)):
        grid = []
        for r in range(nv + 1):
            t = r / nv
            z = z0 + (z1 - z0) * t
            a, b = ya(t), yb(t)
            row = []
            for c in range(nu + 1):
                y = sgn * (a + (b - a) * c / nu)
                hit = bvh.ray_cast((facing * 6.0, y, z), (-facing, 0, 0))
                if hit[0] is None:
                    raise RuntimeError(f'{name}: ray missed the body at y={y:.3f} z={z:.3f}')
                p = hit[0] + hit[1] * off
                row.append(bm.verts.new(p))
            grid.append(row)
        for r in range(nv):
            for c in range(nu):
                q = (grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c])
                bm.faces.new(q if facing * sgn > 0 else q[::-1])
    bm.to_mesh(me)
    bm.free()
    return kit._finish(kit.new_obj(name, me), mat, True)


def details(body):
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    out, glow = [], []
    zn = hood_z(2.62) - 0.05
    # Front (Codex review section 5): thin tapered light signatures over
    # recessed dark projector housings, a broad low trapezoid intake, outer
    # air curtains and a splitter, all shaped on the real raked surface.
    C = lambda v: (lambda t: v)
    L = lambda a, b: (lambda t: a + (b - a) * t)
    out.append(panel('proj_h', 'gloss_black', bvh, 1, zn - 0.075, zn - 0.005, L(0.5, 0.44), L(0.8, 0.84), 0.004, 14, 3))
    glow.append(panel('sig', 'head', bvh, 1, zn - 0.006, zn + 0.012, L(0.2, 0.2), L(0.84, 0.86), 0.008, 24, 1))
    glow.append(panel('proj', 'head', bvh, 1, zn - 0.055, zn - 0.03, C(0.56), C(0.66), 0.009, 4, 1))
    glow.append(panel('proj2', 'head', bvh, 1, zn - 0.055, zn - 0.03, C(0.69), C(0.77), 0.009, 4, 1))
    out.append(panel('intake', 'gloss_black', bvh, 1, 0.48, 0.68, L(0.0, 0.0), L(0.62, 0.5), 0.005, 16, 6))
    for k in range(3):
        zb = 0.53 + 0.05 * k
        out.append(panel('ibar', 'alu_dark', bvh, 1, zb, zb + 0.012, C(0.0), C(0.6 - 0.06 * k), 0.011, 12, 1))
    out.append(panel('curtain', 'gloss_black', bvh, 1, 0.48, 0.68, L(0.7, 0.72), L(0.79, 0.8), 0.005, 3, 6))
    out.append(panel('splitter', 'black', bvh, 1, 0.43, 0.47, C(0.0), L(0.74, 0.78), 0.02, 16, 2))
    # rear: a full-width tail bar, a black diffuser, quad tips
    zt = belt_z(-2.6) - 0.06
    out.append(strip('tail_h', 'gloss_black', bvh, -1, zt, 0.07, 0.0, 0.84, 0.003))
    glow.append(strip('tail', 'tail', bvh, -1, zt, 0.03, 0.0, 0.82, 0.006))
    out.append(strip('diff', 'black', bvh, -1, 0.46, 0.18, 0.0, 0.78, 0.004))
    for y in (0.42, 0.58):
        for s in (1, -1):
            loc = bvh.ray_cast((-6.0, s * y, 0.44), (1, 0, 0))[0]
            x = loc.x if loc else -2.65
            out.append(cylinder('tip', 'chrome', (x - 0.03, s * y, 0.44), 0.042, 0.1, 'X', 18))
            out.append(cylinder('tip_in', 'black', (x - 0.075, s * y, 0.44), 0.032, 0.02, 'X', 16))
    # rolled arch lips: a paint tube following each cut arch edge on the real
    # side surface, with a dark flange inside it (candidate B, Codex review 4)
    if os.environ.get('ARCH_LIP', '1') == '1':
        from kit import tube
        for ax in (AX, -AX):
            for s in (1, -1):
                pts, inner = [], []
                for k in range(17):
                    a = math.radians(-8 + 196 * k / 16)
                    x, z = ax + (ARCH + 0.012) * math.cos(a), WR + (ARCH + 0.012) * math.sin(a)
                    hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))
                    if hit[0] is None:
                        continue
                    p = hit[0] + hit[1] * 0.008
                    pts.append(tuple(p))
                    inner.append((ax + (ARCH - 0.015) * math.cos(a), p.y - s * 0.03, WR + (ARCH - 0.015) * math.sin(a)))
                if len(pts) > 3:
                    out.append(tube('lip', 'paint', pts, 0.02, 6))
                    out.append(tube('flange', 'black', inner, 0.022, 5))
    # integrated roof spoiler over the back glass
    zr = roof_z(BL_T)
    out.append(block('spoiler', 'gloss_black', (BL_T - 0.02, -0.6, zr - 0.02), (BL_T + 0.16, 0.6, zr + 0.012), 0.012, 2))
    # mirrors and door handles
    for s in (1, -1):
        out.append(block('mirror', 'gloss_black', (1.08, s * (HW + 0.02) - 0.1, belt_z(1.1) + 0.06), (1.26, s * (HW + 0.02) + 0.1, belt_z(1.1) + 0.17), 0.03, 2))
        for x in (0.32, -0.9):
            loc = bvh.ray_cast((x, s * 3.0, belt_z(x) - 0.09), (0, -s, 0))[0]
            yy = loc.y if loc else s * HW
            out.append(block('handle', 'chrome', (x - 0.09, yy - 0.012, belt_z(x) - 0.105), (x + 0.09, yy + 0.012, belt_z(x) - 0.08), 0.008, 2))
    return out, glow


def side_glass_pillars(body):
    """Black pillars between the side windows: the B and C pillars."""
    out = []
    for (x0, x1) in ((-0.08, 0.04), (-1.28, -1.16)):
        for s in (1, -1):
            out.append(block('pillar', 'gloss_black', (x0, s * 0.66 - 0.2, belt_z(x0) + 0.04), (x1, s * 0.66 + 0.2, roof_z(x0) - 0.04)))
    return out


def build_body(upto='C'):
    """The painted shell, stage by stage (diagnostics stop early):
    A subdivided cage, B scaled, swept and raked, C wheel arches cut."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.K._mats.clear()          # the reset freed the cached materials
    body = build_cage()
    if upto == 'A':
        return body
    # scale the subdivided cage to the spec box (subdivision shrinks it)
    bb = [body.matrix_world @ v.co for v in body.data.vertices]
    xs = [v.x for v in bb]; ys = [v.y for v in bb]; zs = [v.z for v in bb]
    sx = LEN / (max(xs) - min(xs)); sy = (WID - 0.02) / (max(ys) - min(ys))
    for v in body.data.vertices:
        v.co.x *= sx
        v.co.y *= sy
    # plan sweep at the corners and a raked face, front and rear
    for v in body.data.vertices:
        x, y, z = v.co
        if x > 1.8:
            v.co.x -= 0.16 * sm(2.0, 2.7, x) * (y / HW) ** 2 + 0.1 * sm(0.5, 1.05, z) * sm(2.2, 2.7, x)
        if x < -1.9:
            v.co.x += 0.22 * sm(-1.9, -2.7, x) * (y / HW) ** 2 + 0.12 * sm(0.7, 1.2, z) * sm(-2.2, -2.7, x)
    bb = [v.co.copy() for v in body.data.vertices]
    xs = [v.x for v in bb]
    sx2 = LEN / (max(xs) - min(xs))
    for v in body.data.vertices:
        v.co.x *= sx2
    body.data.update()
    print(json.dumps({'cage_scale': [round(sx, 3), round(sy, 3)], 'height': round(max(zs), 3)}))
    if upto == 'B':
        return body
    # wheel arches
    for x in (AX, -AX):
        c = cylinder('archcut', 'black', (x, 0, WR), ARCH, 3.0, 'Y', 48)
        kit.cut(body, c)
    return body


def main():
    body = build_body('C')
    parts = [body]
    # dark cabin volume behind the tinted glass (no see-through to the far body side)
    parts.append(block('cabin_box', 'dash', (-1.9, -HW + 0.28, 0.6), (0.9, HW - 0.28, ROOF - 0.26), 0.1, 2))
    extra, glow = details(body)
    parts += extra + glow
    for x in (AX, -AX):
        for s in (1, -1):
            parts.append(cylinder('liner', 'black', (x, s * (HW - 0.12), WR), ARCH - 0.005, 0.2, 'Y', 40))
    wheel = kit.passenger_wheel(WR, TW, RIM, spokes=10, split=False, spoke_w=0.022, seg=32)
    corners = []
    for x in (AX, -AX):
        for s in (1, -1):
            c = wheel.copy()
            c.data = wheel.data
            c.location = (x, s * AZ, WR)
            if s > 0:
                c.rotation_euler = (0, 0, math.pi)
            bpy.context.scene.collection.objects.link(c)
            corners.append(c)
    return parts, wheel, corners


def relax_ao(ob, passes=3):
    me = ob.data
    ao = me.color_attributes['ao'].data
    val = [c.color[0] for c in ao]
    for _ in range(passes):
        acc, num = val[:], [1] * len(val)
        for e in me.edges:
            a, b = e.vertices
            acc[a] += val[b]; num[a] += 1
            acc[b] += val[a]; num[b] += 1
        val = [x / n for x, n in zip(acc, num)]
    # export shades by 0.4 + 0.6 * ao, far too dirty on big paint panels:
    # store the value that gives a gentle 1 - 0.35 * (1 - ao) instead
    for c, v in zip(ao, val):
        t = (0.65 + 0.35 * v - 0.4) / 0.6
        c.color = (t, t, t, 1)


def split_glass(body):
    gi = [i for i, m in enumerate(body.data.materials) if m.name.split('.')[0] == 'glass']
    glass = body.copy()
    glass.data = body.data.copy()
    bpy.context.scene.collection.objects.link(glass)
    for ob, keep in ((body, False), (glass, True)):
        bm = bmesh.new()
        bm.from_mesh(ob.data)
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.material_index in gi) != keep], context='FACES')
        bm.to_mesh(ob.data)
        bm.free()
    return glass


if __name__ == '__main__':
    parts, wheel, corners = main()
    body = parts[0]
    glass = split_glass(body)
    lamps = [o for o in parts if o.name.split('.')[0] in ('drl', 'lamp', 'tail')]
    rest = [o for o in parts if o not in lamps]
    if '--fast' not in sys.argv:
        kit.bake_ao(rest + [wheel], samples=int(os.environ.get('AO_SAMPLES', '64')))
        relax_ao(body)
    if '--out' in sys.argv:
        for c in corners:
            c.hide_set(True)
        dst = sys.argv[sys.argv.index('--out') + 1]
        kit.export({'body': rest, 'glass': [glass], 'lamps': lamps, 'wheel': [wheel]}, dst)
        # assembled measurements, wheels included (Codex review sections 6 and 8)
        pts = [o.matrix_world @ v.co for o in rest + [glass] + lamps + corners for v in o.data.vertices]
        dg = bpy.context.evaluated_depsgraph_get()
        tris = {}
        for k, objs in (('body', rest), ('glass', [glass]), ('lamps', lamps), ('wheel', [wheel])):
            n = 0
            for o in objs:
                me = o.evaluated_get(dg).to_mesh()
                me.calc_loop_triangles()
                n += len(me.loop_triangles)
                o.evaluated_get(dg).to_mesh_clear()
            tris[k] = n
        rep = {'length': round(max(p.x for p in pts) - min(p.x for p in pts), 3),
               'width': round(max(p.y for p in pts) - min(p.y for p in pts), 3),
               'height': round(max(p.z for p in pts), 3), 'wheelbase': 2 * AX, 'wheelRadius': WR,
               'triangles': tris, 'trianglesNearAssembled': tris['body'] + tris['glass'] + tris['lamps'] + 4 * tris['wheel']}
        with open(os.path.splitext(dst)[0] + '.measure.json', 'w') as fh:
            json.dump(rep, fh, indent=1)
        print(json.dumps(rep))
        for c in corners:
            c.hide_set(False)
    if '--studio' in sys.argv:
        wheel.hide_render = True
        kit.studio_render(sys.argv[sys.argv.index('--studio') + 1],
                          [('f3q', (7.5, -5.6, 2.0)), ('r3q', (-7.5, -5.6, 2.1)), ('side', (0, -10, 1.3)), ('front', (10, 0, 1.4))], target=(0, 0, 1.0), samples=8)
