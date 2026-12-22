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

# restrained dark wheels (Codex review: no bright starbursts). In game the
# ALLOY class mirrors the street and TRIM still takes a sky sheen (lab run
# 50687302633); the matte RUBBER class keeps the rims a dark graphite.
kit.MATS['rim'] = ('TRIM', (0.3, 0.31, 0.33))   # satin graphite spokes: a soft sheen, no chrome starburst
# the wheel dish behind the spokes (lab run 50689987859: the bright part was this
# chrome-class disc, not the spokes): dark, so the spokes read against depth
kit.MATS['stripe'] = ('LIVERY', (0.05, 0.05, 0.056))   # twin racing stripes (fixed colour, any paint)
kit.MATS['sign'] = ('LIVERY', (0.96, 0.94, 0.86))   # taxi roof sign
kit.MATS['disc'] = ('RUBBER', (0.09, 0.092, 0.1))

LEN, WID, HT = 5.35 - 0.011, 2.06, 1.92   # LEN: shell; splitter and tips add 11 mm to reach 5.35
AX, WR, AZ, TW, RIM = 1.535, 0.41, 0.9, 0.3, 0.35
HW = 0.87            # body side half width between the haunches
FLARE = 0.2         # haunch over each wheel (to WID/2 with the arch lip)
ARCH = 0.48

# Designs (cage_designs.json, CAGE_DESIGN=<name>): the body is always built in
# the Tallgrass frame above (so every proven station, crease and detail stays
# as tuned), with that design's greenhouse and shoulder overrides, then scaled
# to the design's own box (KX, KY, KZ) before the wheel arches are cut at the
# design's real axles. Tallgrass itself is the identity.
DESIGN = {}
if os.environ.get('CAGE_DESIGN'):
    with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'cage_designs.json')) as fh:
        DESIGN = json.load(fh)[os.environ['CAGE_DESIGN']]
T = DESIGN.get('frame', {})          # Tallgrass-frame shape overrides
if os.environ.get('CAGE_FRAME'):     # experiments: extra frame overrides as JSON
    T = {**T, **json.loads(os.environ['CAGE_FRAME'])}
F = DESIGN.get('final', {})          # the real car: box, axles, wheels
KX = F.get('length', LEN) / LEN
KY = F.get('width', WID) / WID
AX_F, WR_F, AZ_F = F.get('axle', AX), F.get('wheelRadius', WR), F.get('track', AZ)
TW_F, RIM_F, ARCH_F = F.get('tireWidth', TW), F.get('rimRadius', RIM), F.get('arch', ARCH)
AX = AX_F / KX                       # haunches sit over the real axles in the build frame
FLARE = T.get('flare', FLARE)


POCKET_N, LENS_N = 0.42, 0.5   # facing-normal limits for housings and lenses (see _clip)


def sm(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def haunch(x):
    if T.get('fenderRun') and x > AX:
        # the front fender runs on to the nose corner instead of falling away
        # ahead of the wheel (that left a dimple behind each headlamp)
        return 1.0 - T['fenderRun'] * sm(AX, 2.66, x)
    return max(math.exp(-((x - a) / float(os.environ.get('HAUNCH_W', '0.8'))) ** int(os.environ.get('HAUNCH_P', '4'))) for a in (AX, -AX))


# Stations: x, floor z, side scale (plan rounding at the ends), belt z,
# top kind ('hood', 'ws' windshield line, 'cabin', 'bl' back glass, 'deck')
# and top z. Front is +x.
X_F, X_R = 2.62, -2.62
WS_B, WS_T = T.get('ws', [1.55, 0.3])      # windshield base and top x
BL_T, BL_B = T.get('bl', [-1.75, -2.5])    # back glass top and base x
ROOF = T.get('roof', 1.71)
KZ = F.get('height', ROOF) / ROOF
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
    zf = 0.26 + T.get('noseLift', 0.15) * sm(2.3, 2.66, x) ** 1.5 + T.get('tailLift', 0.17) * sm(-2.3, -2.64, x) ** 1.5
    k = 1.0 - T.get('noseTaper', 0.035) * sm(T.get('noseTaperFrom', 2.5), 2.66, x) - T.get('tailTaper', 0.05) * sm(T.get('tailTaperFrom', -2.5), -2.64, x)
    return (x, zf, k, _kind(x))


# dense stations at the haunch edges so each fender reads as its own volume
# stations spaced by curvature: tighter only at the ends, even along the body
# 1.5: the windshield foot sits right on the hood's rear edge (a tight cowl
# shut line) instead of a tall painted cowl that twisted between 1.2 and 1.55
XS = [-2.64, -2.6, -2.52, -2.4, -2.2, -1.9, -1.55, -1.2, -0.85, -0.45, 0.0, 0.45, 0.85, 1.2, 1.5, 1.55, 1.9, 2.2,
      2.4, 2.52, 2.6, 2.66]
XS = T.get('stations', XS)
STATIONS = [_station(x) for x in XS]
NP = 10   # profile points per side, bottom center (0) to top center (9)


def belt_z(x):
    # wedge: the belt kicks up toward the tail, and eases down over the nose
    # with the hood so no valley forms between fender peak and hood
    b0, rise = T.get('belt', [1.06, 0.09])
    return b0 + rise * sm(0.8, -2.0, x) - T.get('beltDrop', 0.06) * _hood_u(x) ** 2


def _hood_u(x):
    return min(1.0, max(0.0, (x - WS_B) / (2.66 - WS_B)))


def hood_z(x):
    # one smooth parabolic droop from the cowl to the nose (C1 at the cowl):
    # a smoothstep over uneven stations rippled the reflections
    return belt_z(x) + 0.04 - T.get('hoodDroop', 0.03) * _hood_u(x) ** 2


def roof_z(x):
    return ROOF - 0.07 * sm(-0.6, -1.75, x) - 0.03 * sm(0.3, 0.5, x)


def _glass_top(x):
    """z of the side-glass head (profile point 7) before subdivision."""
    st = _station(x)
    return profile(*st)[7][1]


def profile(x, zf, k, kind):
    """One side's section, bottom center to top center: (y, z) pairs."""
    fl = FLARE * haunch(x)
    hw = HW * k
    zb = belt_z(x)
    zs = zb - 0.17          # shoulder crease (top of the haunch)
    # the waist point keeps clear of the lifted chin and tail (a fixed 0.6 met
    # the floor corner there and pinched the nose and tail corners)
    zw = max(0.6, (zf + 0.12 + zs) / 2) if T.get('waistFollow') else 0.6
    p = [(0.0, zf), ((hw - 0.2) * k, zf), (hw - 0.05, zf + 0.12), (hw - 0.005 + fl * 0.7, zw), (hw + fl, zs), (hw - 0.03, zb)]
    if kind == 'hood':
        zh = hood_z(x)
        u = _hood_u(x)
        dome = T.get('dome', 0.025) * 4 * u * (1 - u)                        # restrained central power dome
        # at the cowl the hood points sit under the A-pillar base, then fan in toward
        # the nose: no sideways shear between the last windshield station and the hood
        c = (1 - u) ** 2
        y1, z1 = hw - 0.07, zb + 0.015 - 0.02 * u * u
        y3, z3 = hw - 0.48 + 0.26 * c, zh + 0.012 + dome * 0.4
        y2 = hw - 0.22 + 0.1 * c
        # hood edge point sits just above the chord from the fender edge to the
        # crown, so the section stays convex all the way to the nose (no valley
        # between hood and fender that bends the reflections)
        z2 = max(zh - 0.012, z1 + (z3 - z1) * (y1 - y2) / (y1 - y3) + 0.005)
        p += [(y1, z1), (y2, z2), (y3, z3), (0.0, zh + 0.02 + dome)]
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
        inset = (0.06 + 0.06 * sm(zb, ROOF, zr)) * T.get('tumble', 1.0)       # tumblehome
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
        bulge = T.get('capBulge', 0.0) * (1 if x > 0 else T.get('tailBulgeK', 1.0))
        for t in (0.55, 0.22):
            inner = [bm.verts.new((x + math.copysign(bulge * (1 - t * t), x), v.co.y * t,
                                   zc + (v.co.z - zc) * t)) for v in ring]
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
    CR = {2: 0.9, 4: float(os.environ.get('SH_CR', T.get('shoulderCrease', 0.6))), 5: float(os.environ.get('BELT_CR', T.get('beltCrease', 0.7))), 6: 1.0, 7: 0.85}
    if T.get('lowerCrease'):            # a lower body-side character line
        CR[3] = T['lowerCrease']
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
            fade = 1.0
            if T.get('creaseFade') and vid[a] in (3, 4, 5):
                f0 = T['creaseFade']           # x from which the side creases ease out to the caps
                xm = max(abs(a.co.x), abs(b.co.x))
                fade = 1.0 - sm(f0, 2.66, xm)
            e[cl] = CR[vid[a]] * fade
    # cross creases at the windshield base and the cowl: without them the
    # subdivision spreads the glass-to-hood corner into a broad concave fillet
    # over the rear third of the hood, which bends every reflection into an S
    XC = {max(x for x in XS if x < WS_B): 1.0, min(x for x in XS if x >= WS_B): float(os.environ.get('COWL_CR', '0.6'))}
    for (left, right, kind, x) in rows:
        if x in XC:
            for side in (left, right):
                for j in range(6, NP - 1):
                    e = bm.edges.get((side[j], side[j + 1]))
                    if e:
                        e[cl] = XC[x]
    # cap borders: crisp face and tailgate edges
    for idx in (0, len(rows) - 1):
        ring = set(rows[idx][0] + rows[idx][1])
        for e in bm.edges:
            if e.verts[0] in ring and e.verts[1] in ring:
                e[cl] = T.get('capCrease', 1.0)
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
                m = 0 if T.get('roofPaint') else 3  # gloss black floating roof, or body colour
            if kinds == {'hood', 'ws'}:
                m = 0 if j > 6 else 0
            if T.get('cargo') is not None and max(rows[i][3], rows[i + 1][3]) <= T['cargo'] and m in (2, 3):
                m = 0                             # panel van: no glass behind the front doors
        f.material_index = m
    me = bpy.data.meshes.new('cage')
    bm.to_mesh(me)
    bm.free()
    ob = kit.new_obj('body', me)
    for name in ('paint', 'black', 'glass', 'gloss_black'):
        ob.data.materials.append(kit.get_mat(name))
    # a level-4 twin of the same cage, close to the limit surface: its normals
    # are transferred onto the level-2 game mesh, so reflections follow the
    # true smooth surface instead of the coarse facets (no extra triangles)
    global HI
    HI = kit.new_obj('cage_hi', ob.data.copy())
    for ob_, lv in ((ob, 2), (HI, 4)):
        sub = ob_.modifiers.new('sub', 'SUBSURF')
        sub.levels = sub.render_levels = lv
        kit.apply_all(ob_)
        for p in ob_.data.polygons:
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


def _clip(bvh, facing, z, a, b, sgn, nmin):
    """Outer end of a row on the front (or rear) face: from a toward b, stop
    where the surface turns away (normal along the facing axis below nmin).
    A pocket or lens carried round a corner meets the surface at a grazing
    angle and the boolean shreds it into slivers (Codex review: incomplete
    lamp edges), so every housing ends while the face still looks forward."""
    last = a
    for i in range(41):
        y = a + (b - a) * i / 40
        hit = bvh.ray_cast((facing * 6.0, sgn * y, z), (-facing, 0, 0))
        if hit[0] is None or hit[1].x * facing < nmin:
            break
        last = y
    return last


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
            if mirror and facing > 0:
                b = _clip(bvh, facing, z, a, b, sgn, LENS_N)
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


def pocket(body, name, mat, facing, z0, z1, ya, yb, depth, nu=16, nv=6, mirror=True):
    """Cut a recess into the body itself: a closed cutter that follows the real
    surface (ray cast, along the local normal) from 5 cm outside to `depth`
    inside. The pocket walls and floor take `mat`, and the opening edge is the
    body's own cut edge, so lamps and intakes sit in continuous housings
    instead of floating decals (Codex review P0)."""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for sgn in ((1, -1) if mirror else (1,)):
        out, inn = [], []
        for r in range(nv + 1):
            t = r / nv
            z = z0 + (z1 - z0) * t
            a, b = ya(t), yb(t)
            if mirror and facing > 0:     # the tails wrap their corners cleanly
                b = _clip(bvh, facing, z, a, b, sgn, POCKET_N)
            ro, ri = [], []
            for c in range(nu + 1):
                y = sgn * (a + (b - a) * c / nu)
                hit = bvh.ray_cast((facing * 6.0, y, z), (-facing, 0, 0))
                if hit[0] is None:
                    raise RuntimeError(f'{name}: ray missed the body at y={y:.3f} z={z:.3f}')
                # extrude along the ray, not the normal: the grid stays a height
                # field in x, so the cutter can never fold over itself at a crease
                h = hit[0]
                ro.append(bm.verts.new((h.x + facing * 0.05, h.y, h.z)))
                ri.append(bm.verts.new((h.x - facing * depth, h.y, h.z)))
            out.append(ro)
            inn.append(ri)
        fl = facing * sgn > 0
        def quad(q):
            bm.faces.new(q if fl else q[::-1])
        for r in range(nv):
            for c in range(nu):
                quad((out[r][c], out[r][c + 1], out[r + 1][c + 1], out[r + 1][c]))
                quad((inn[r][c], inn[r + 1][c], inn[r + 1][c + 1], inn[r][c + 1]))
        for c in range(nu):
            quad((out[0][c], inn[0][c], inn[0][c + 1], out[0][c + 1]))
            quad((out[nv][c], out[nv][c + 1], inn[nv][c + 1], inn[nv][c]))
        for r in range(nv):
            quad((out[r][0], out[r + 1][0], inn[r + 1][0], inn[r][0]))
            quad((out[r][nu], inn[r][nu], inn[r + 1][nu], out[r + 1][nu]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    cutter = kit.new_obj(name, me)
    _carve(body, cutter, mat, name)


def side_slot(body, name, mat, xs, z0, z1, width, depth, nv=8):
    """A thin vertical groove cut into both body sides (door shut lines):
    rays along y follow the real side surface, the cutter is extruded along
    y, so the seam is the body's own edge (no floating decal)."""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for xc in xs:
        for s in (1, -1):
            out, inn = [], []
            for r in range(nv + 1):
                z = z0(xc) + (z1(xc) - z0(xc)) * r / nv
                ro, ri = [], []
                for x in (xc - width / 2, xc + width / 2):
                    hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))[0]
                    if hit is None:
                        raise RuntimeError(f'{name}: ray missed the side at x={x:.3f} z={z:.3f}')
                    ro.append(bm.verts.new((hit.x, hit.y + s * 0.03, hit.z)))
                    ri.append(bm.verts.new((hit.x, hit.y - s * depth, hit.z)))
                out.append(ro)
                inn.append(ri)
            fl = s > 0
            def quad(q):
                bm.faces.new(q if fl else q[::-1])
            for r in range(nv):
                quad((out[r][0], out[r + 1][0], out[r + 1][1], out[r][1]))
                quad((inn[r][0], inn[r][1], inn[r + 1][1], inn[r + 1][0]))
                quad((out[r][0], inn[r][0], inn[r + 1][0], out[r + 1][0]))
                quad((out[r][1], out[r + 1][1], inn[r + 1][1], inn[r][1]))
            quad((out[0][0], out[0][1], inn[0][1], inn[0][0]))
            quad((out[nv][0], inn[nv][0], inn[nv][1], out[nv][1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    # float first: on some designs the exact solver ran out of memory on these
    # thin slots (Kestrel, 2026-12-21); a slot is simple enough for float
    _carve(body, kit.new_obj(name, me), mat, name, ('FLOAT', 'EXACT'))


def side_scoop(body, name, mat, x0, x1, z0, z1, depth, nu=14, nv=4):
    """A sculpted side scoop cut into both flanks (sports cars): a wedge that
    opens toward the rear axle, z0(t)..z1(t) over t = 0 front .. 1 rear, and
    deepens toward the rear (depth(t)), so it reads as a real intake feeding
    the rear wheels rather than a decal."""
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    for s in (1, -1):
        out, inn = [], []
        for r in range(nv + 1):
            ro, ri = [], []
            for c in range(nu + 1):
                t = c / nu
                x = x0 + (x1 - x0) * t
                z = z0(t) + (z1(t) - z0(t)) * r / nv
                hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))[0]
                if hit is None:
                    raise RuntimeError(f'{name}: ray missed the side at x={x:.3f} z={z:.3f}')
                ro.append(bm.verts.new((hit.x, hit.y + s * 0.05, hit.z)))
                ri.append(bm.verts.new((hit.x, hit.y - s * depth(t), hit.z)))
            out.append(ro)
            inn.append(ri)
        def quad(q):
            bm.faces.new(q)
        for r in range(nv):
            for c in range(nu):
                quad((out[r][c], out[r][c + 1], out[r + 1][c + 1], out[r + 1][c]))
                quad((inn[r][c], inn[r + 1][c], inn[r + 1][c + 1], inn[r][c + 1]))
        for c in range(nu):
            quad((out[0][c], inn[0][c], inn[0][c + 1], out[0][c + 1]))
            quad((out[nv][c], out[nv][c + 1], inn[nv][c + 1], inn[nv][c]))
        for r in range(nv):
            quad((out[r][0], out[r + 1][0], inn[r + 1][0], inn[r][0]))
            quad((out[r][nu], inn[r][nu], inn[r + 1][nu], out[r + 1][nu]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    _carve(body, kit.new_obj(name, me), mat, name, ('FLOAT', 'EXACT'))


def _carve(body, cutter, mat, name, solvers=('EXACT', 'FLOAT')):
    m = kit.get_mat(mat)
    cutter.data.materials.append(m)
    if m.name not in [x.name for x in body.data.materials]:
        body.data.materials.append(m)
    before, n0 = body.data.copy(), len(body.data.polygons)
    for solver in solvers:
        b = body.modifiers.new('carve', 'BOOLEAN')
        b.operation, b.object, b.solver = 'DIFFERENCE', cutter, solver
        if solver == 'EXACT':
            b.use_self = b.use_hole_tolerant = True
        kit.apply_all(body)
        if len(body.data.polygons) > 0.8 * n0:
            break
        old = body.data
        body.data = before.copy()
        bpy.data.meshes.remove(old)
    else:
        raise RuntimeError(f'{name}: boolean failed with every solver')
    bpy.data.meshes.remove(before)
    bpy.data.objects.remove(cutter, do_unlink=True)


def details(body):
    zn = hood_z(2.62) - 0.05
    zt = belt_z(-2.6) - 0.06 - T.get('tailDrop', 0.0)
    C = lambda v: (lambda t: v)
    L = lambda a, b: (lambda t: a + (b - a) * t)
    # Recesses first (Codex review P0): lamps, intake, curtains, tail bar and
    # diffuser are pockets cut into the fascia, so every housing edge is the
    # body's own clean edge and the lenses sit inside, below the paint.
    # Lamp: a hockey-stick pocket, projector box below, the thin signature
    # sweeping inboard along its top edge.
    face = T.get('face', 'stick')
    if face == 'blade':
        # sports: a thin LED slash that climbs outboard, one wide low mouth
        lya = lambda t: 0.44 + 0.16 * t
        lyb = lambda t: 0.66 + 0.16 * t
        bt = T.get('bladeTall', 0.0)       # taller slash: a real lamp at night (Shoreline)
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.05 - bt, zn + 0.004, lya, lyb, 0.016, 12, 5)
        pocket(body, 'intake_pk', 'gloss_black', 1, 0.48, 0.66, L(-0.72, -0.56), L(0.72, 0.56), 0.08, 31, 6, False)
    elif face == 'grille':
        # sedan: upright grille between wide rectangular lamps, small lower mouth
        lya, lyb = C(0.5), C(0.8)
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.07, zn + 0.01, lya, lyb, 0.018, 12, 6)
        pocket(body, 'grille_pk', 'gloss_black', 1, zn - 0.2, zn + 0.0, L(-0.4, -0.44), L(0.4, 0.44), 0.05, 25, 6, False)
        pocket(body, 'intake_pk', 'gloss_black', 1, 0.47, 0.58, L(-0.5, -0.46), L(0.5, 0.46), 0.05, 25, 4, False)
    elif face == 'wide':
        # modern American sedan: a broad grille almost the width of the nose,
        # thin lamps tucked into its top corners, the mouth merged into it
        lya, lyb = C(0.54), C(0.8)
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.075, zn + 0.008, lya, lyb, 0.016, 12, 4)
        pocket(body, 'grille_pk', 'gloss_black', 1, 0.5, zn - 0.02, L(-0.54, -0.5), L(0.54, 0.5), 0.05, 31, 8, False)
    elif face == 'lightbar':
        # midsize: one connected light bar across the nose that thickens into
        # the lamp units at the ends, a wide low mouth (no upright grille)
        lya = lambda t: 0.004 + 0.54 * (1 - sm(0.62, 0.8, t))
        lyb = lambda t: 0.8
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.055, zn + 0.006, lya, lyb, 0.016, 26, 6)
        pocket(body, 'intake_pk', 'gloss_black', 1, 0.47, 0.62, L(-0.62, -0.54), L(0.62, 0.54), 0.06, 31, 5, False)
    elif face == 'split':
        # crossover: slim DRL brow up top, main lamps low in the bumper corners
        lya = lambda t: 0.42 - 0.04 * t
        lyb = lambda t: 0.82 + 0.02 * t
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.022, zn + 0.012, lya, lyb, 0.014, 14, 3)
        pocket(body, 'low_pk', 'gloss_black', 1, 0.6, 0.7, C(0.6), C(0.77), 0.03, 6, 4)
        pocket(body, 'intake_pk', 'gloss_black', 1, 0.47, 0.66, L(-0.52, -0.42), L(0.52, 0.42), 0.07, 25, 6, False)
    else:
        lya = lambda t: 0.47 - 0.25 * sm(0.55, 0.8, t)
        lyb = lambda t: 0.8 + 0.04 * t
        pocket(body, 'lamp_pk', 'gloss_black', 1, zn - 0.075, zn + 0.016, lya, lyb, 0.018, 12, 7)
        pocket(body, 'intake_pk', 'gloss_black', 1, 0.48, 0.68, L(-0.62, -0.5), L(0.62, 0.5), 0.07, 31, 6, False)
        pocket(body, 'curtain_pk', 'gloss_black', 1, 0.47, 0.69, L(0.69, 0.72), L(0.79, 0.81), 0.05, 4, 6)
    tail = T.get('tail', 'bar')
    tyb = lambda t: 0.72 + 0.08 * math.sin(math.pi * t)
    if tail == 'twin':
        # two separate wraparound units with paint between them
        pocket(body, 'tail_pk', 'gloss_black', -1, zt - 0.03, zt + 0.02, L(0.34, 0.38), L(0.8, 0.8), 0.016, 12, 3)
    else:
        pocket(body, 'tail_pk', 'gloss_black', -1, zt - 0.026, zt + 0.026, lambda t: -tyb(t), tyb, 0.016, 23, 2, False)
    # rear: a recessed painted tailgate panel under the light bar
    pocket(body, 'gate_pk', 'paint', -1, zt - 0.27, zt - 0.11, L(-0.44, -0.47), L(0.44, 0.47), 0.02, 23, 4, False)
    pocket(body, 'diff_pk', 'black', -1, 0.38, 0.53, L(-0.74, -0.7), L(0.74, 0.7), 0.05, 31, 3, False)
    # door shut lines: front door leading edge, B-pillar split, rear door end
    side_slot(body, 'seam', 'black', tuple(T.get('seams', (0.98, -0.02, -0.98))), lambda x: 0.44, lambda x: belt_z(x) - 0.005, 0.006, 0.008, 4)
    if T.get('bed'):
        # pickup: an open load bed carved down from the deck, walls keep paint
        bx0, bx1 = T['bed']
        zb = belt_z(bx1) - T.get('bedDepth', 0.45)
        for solver in ('EXACT', 'FLOAT'):
            _carve(body, block('bedcut', 'black', (bx1, -HW + 0.1, zb), (bx0, HW - 0.1, 3.0)), 'black', 'bedcut', (solver,))
            hit = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get()).ray_cast(((bx0 + bx1) / 2, 0.0, 5.0), (0, 0, -1))[0]
            if hit is not None and hit.z < zb + 0.05:
                break                       # the floor is where it should be: the cut took
        else:
            raise RuntimeError('bedcut: no solver opened the bed')
    if T.get('scoop'):
        # front of the scoop on the door, open end just ahead of the rear arch
        x0, x1 = T['scoop']
        zb0 = belt_z(x1)
        side_scoop(body, 'scoop', 'gloss_black', x0, x1,
                   lambda t: zb0 - 0.2 - 0.1 * t, lambda t: zb0 - 0.17 + 0.02 * t, lambda t: 0.004 + 0.05 * t ** 1.5)
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    out, glow = [], []
    # lenses on the pocket floors, inset from every edge
    if face == 'blade':
        glow.append(panel('drl', 'head', bvh, 1, zn - 0.006, zn - 0.0, lambda t: lya(0.9) + 0.01, lambda t: lyb(0.9) - 0.01, 0.003, 16, 1))
        bt = T.get('bladeTall', 0.0)
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.04 - bt, zn - 0.016, lambda t: lya(0.2) + 0.03 - 0.6 * bt, lambda t: lyb(0.2) - 0.05 + 0.4 * bt, 0.004, 6, 2 if bt else 1))
        for k in range(4):
            zb = 0.505 + 0.04 * k
            out.append(panel('ibar', 'alu_dark', bvh, 1, zb, zb + 0.008, C(-0.66 + 0.03 * k), C(0.66 - 0.03 * k), 0.05, 23, 1, False))
    elif face == 'grille':
        glow.append(panel('drl', 'head', bvh, 1, zn - 0.064, zn - 0.056, C(0.52), C(0.78), 0.003, 12, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.045, zn - 0.005, C(0.54), C(0.64), 0.004, 4, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.045, zn - 0.005, C(0.67), C(0.77), 0.004, 4, 1))
        for k in range(4):                  # fine horizontal bars, chrome top bar
            zb = zn - 0.17 + 0.045 * k
            out.append(panel('slat', 'chrome' if k == 3 else 'alu_dark', bvh, 1, zb, zb + 0.008, C(-0.39), C(0.39), 0.03, 23, 1, False))
        out.append(panel('ibar', 'alu_dark', bvh, 1, 0.515, 0.525, C(-0.46), C(0.46), 0.03, 23, 1, False))
    elif face == 'wide':
        glow.append(panel('drl', 'head', bvh, 1, zn - 0.006, zn + 0.0, C(0.57), C(0.79), 0.003, 12, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.064, zn - 0.012, C(0.59), C(0.785), 0.004, 6, 2))
        nb = 6
        for k in range(nb):                 # fine horizontal bars, chrome frame top and bottom
            zb = 0.515 + (zn - 0.06 - 0.515) * k / (nb - 1)
            out.append(panel('slat', 'chrome' if k in (0, nb - 1) else 'alu_dark', bvh, 1, zb, zb + 0.01, C(-0.5), C(0.5), 0.03, 25, 1, False))
    elif face == 'lightbar':
        glow.append(panel('drl', 'head', bvh, 1, zn - 0.009, zn - 0.001, lambda t: 0.012, lambda t: 0.79, 0.003, 30, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.046, zn - 0.022, C(0.58), C(0.78), 0.004, 6, 1))
        # staggered diamond mesh across the mouth (its own grille, not bars)
        me = bpy.data.meshes.new('mesh_grille')
        bm = bmesh.new()
        for r in range(4):
            zc = 0.495 + 0.034 * r
            half = 0.56 - 0.02 * r
            n = int(half / 0.05)
            for c in range(-n, n + 1):
                yc = c * 0.05 + (0.025 if r % 2 else 0.0)
                if abs(yc) > half - 0.02:
                    continue
                hit = bvh.ray_cast((6.0, yc, zc), (-1, 0, 0))[0]
                if hit is None:
                    continue
                x = hit.x - 0.03
                q = [bm.verts.new((x, yc + dy, zc + dz)) for (dy, dz) in ((0.0, -0.013), (0.017, 0.0), (0.0, 0.013), (-0.017, 0.0))]
                bm.faces.new(q)
        bm.to_mesh(me)
        bm.free()
        out.append(kit._finish(kit.new_obj('mesh_grille', me), 'alu_dark', False))
    elif face == 'split':
        glow.append(panel('drl', 'head', bvh, 1, zn - 0.008, zn + 0.0, lambda t: lya(0.5) + 0.01, lambda t: lyb(0.5) - 0.01, 0.003, 24, 1))
        glow.append(panel('lamp', 'head', bvh, 1, 0.62, 0.68, C(0.62), C(0.68), 0.004, 3, 1))
        glow.append(panel('lamp', 'head', bvh, 1, 0.62, 0.68, C(0.695), C(0.75), 0.004, 3, 1))
        for k in range(3):
            zb = 0.52 + 0.05 * k
            out.append(panel('ibar', 'alu_dark', bvh, 1, zb, zb + 0.012, C(-0.48 + 0.03 * k), C(0.48 - 0.03 * k), 0.035, 23, 1, False))
    else:
        glow.append(panel('drl', 'head', bvh, 1, zn + 0.0, zn + 0.009, lambda t: lya(1) + 0.012, lambda t: lyb(1) - 0.012, 0.003, 24, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.058, zn - 0.03, C(0.53), C(0.63), 0.004, 4, 1))
        glow.append(panel('lamp', 'head', bvh, 1, zn - 0.058, zn - 0.03, C(0.67), C(0.76), 0.004, 4, 1))
        for k in range(3):
            zb = 0.53 + 0.05 * k
            out.append(panel('ibar', 'alu_dark', bvh, 1, zb, zb + 0.012, C(-0.58 + 0.06 * k), C(0.58 - 0.06 * k), 0.035, 23, 1, False))
    out.append(panel('splitter', 'black', bvh, 1, 0.43, 0.47, L(-0.74, -0.78), L(0.74, 0.78), 0.012, 31, 2, False))
    if T.get('skid', not DESIGN):      # Tallgrass default                   # SUV: brushed skid plates under both bumpers
        out.append(panel('skid', 'alu_dark', bvh, 1, 0.405, 0.43, L(-0.46, -0.5), L(0.46, 0.5), 0.014, 23, 1, False))
        out.append(panel('skid', 'alu_dark', bvh, -1, 0.36, 0.385, L(-0.5, -0.52), L(0.5, 0.52), 0.014, 23, 1, False))
    if tail == 'twin':
        glow.append(panel('tail', 'tail', bvh, -1, zt - 0.02, zt + 0.01, L(0.36, 0.4), C(0.78), 0.004, 12, 2))
    else:
        glow.append(panel('tail', 'tail', bvh, -1, zt - 0.012, zt + 0.012, C(-0.76), C(0.76), 0.004, 39, 1, False))
    # quad tips, seated in the diffuser pocket, faces just proud of the bumper
    for y in T.get('tips', (0.42, 0.58)):
        for s in (1, -1):
            loc = bvh.ray_cast((-6.0, s * y, 0.455), (1, 0, 0))[0]
            x = loc.x if loc else -2.62
            out.append(cylinder('tip', 'chrome', (x - 0.015, s * y, 0.455), 0.04, 0.07, 'X', 18))
            out.append(cylinder('tip_in', 'black', (x - 0.046, s * y, 0.455), 0.031, 0.012, 'X', 16))
    # side glass: a slim bright surround along the window base and head, so
    # the glass reads as windows framed in a floating black roof
    from kit import tube
    for s in (1, -1):
        for zf in (lambda x: belt_z(x) + 0.03, lambda x: _glass_top(x) - 0.012):
            pts = []
            for k in range(21):
                x = 1.42 - (1.42 + 1.62) * k / 20
                hit = bvh.ray_cast((x, s * 3.0, zf(x)), (0, -s, 0))
                if hit[0] is not None and abs(hit[0].y) > 0.4:
                    pts.append(tuple(hit[0] + hit[1] * 0.006))
            if len(pts) > 3:
                out.append(tube('dlo', 'chrome', pts, 0.007, 4))
    # integrated roof spoiler over the back glass
    if T.get('checker'):                  # taxi checker band along both sides
        xa, xb = T['checker']
        me = bpy.data.meshes.new('checker')
        bm = bmesh.new()
        sq = 0.07
        n = int((xa - xb) / sq)
        for s in (1, -1):
            for r in range(2):
                for c in range(n):
                    if (r + c) % 2:
                        continue
                    x0 = xa - c * sq
                    zb = belt_z(x0) - 0.16 + r * sq
                    q = []
                    for (x, z) in ((x0, zb), (x0 - sq, zb), (x0 - sq, zb + sq), (x0, zb + sq)):
                        hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))[0]
                        if hit is None:
                            q = None
                            break
                        q.append(bm.verts.new((hit.x, hit.y + s * 0.003, hit.z)))
                    if q:                 # -x then +z winds outward on +y
                        bm.faces.new(q if s > 0 else q[::-1])
        bm.to_mesh(me)                    # no recalc: open quads, it flipped one side inward
        bm.free()
        out.append(kit._finish(kit.new_obj('checker', me), 'stripe', False))
    if T.get('roofSign'):                 # taxi sign on the roof centre
        zr = roof_z(-0.35)
        out.append(block('sign', 'sign', (-0.55, -0.32, zr - 0.02), (-0.15, 0.32, zr + 0.16), 0.03, 2))
    if T.get('spoiler', 'roof') == 'none':
        pass
    elif T.get('spoiler', 'roof') == 'roof':
        zr = roof_z(BL_T)
        out.append(block('spoiler', 'gloss_black', (BL_T - 0.02, -0.6, zr - 0.02), (BL_T + 0.16, 0.6, zr + 0.012), 0.012, 2))
    else:                               # ducktail on the deck edge
        hit = bvh.ray_cast((-2.45, 0.0, 3.0), (0, 0, -1))[0]
        zd = hit.z if hit else belt_z(-2.5) + 0.06
        out.append(block('spoiler', 'gloss_black', (-2.52, -0.55, zd - 0.01), (-2.38, 0.55, zd + 0.025), 0.012, 2))
    # mirrors and door handles
    for s in (1, -1):
        mx = T.get('mirror', 1.08)
        # seat the mirror on the real door top (tumblehome moves the side
        # inboard on low cars, and a fixed y left the mirror floating)
        hit = bvh.ray_cast((mx + 0.09, s * 3.0, belt_z(mx) + 0.03), (0, -s, 0))[0]
        yi = abs(hit.y) - 0.02 if hit else HW - 0.08
        y0, y1 = sorted((s * yi, s * (yi + 0.19)))
        out.append(block('mirror', 'gloss_black', (mx, y0, belt_z(mx) + 0.04), (mx + 0.18, y1, belt_z(mx) + 0.15), 0.03, 2))
        for x in T.get('handles', (0.32, -0.9)):
            loc = bvh.ray_cast((x, s * 3.0, belt_z(x) - 0.09), (0, -s, 0))[0]
            yy = loc.y if loc else s * HW
            out.append(block('handle', 'chrome', (x - 0.09, yy - 0.012, belt_z(x) - 0.105), (x + 0.09, yy + 0.012, belt_z(x) - 0.08), 0.006, 1))
    return out, glow


def arch_returns(body):
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    out = []
    # Wheel openings (Codex review P0): no separate cords. A painted return
    # ribbon runs from the cut skin edge straight inboard to the liner, so the
    # opening reads as one thick rolled fender edge with no gap behind it.
    for ax in (AX_F, -AX_F):
        for s in (1, -1):
            sk, inn = [], []
            for k in range(25):
                a = math.radians(-6 + 192 * k / 24)
                ca, sa = math.cos(a), math.sin(a)
                x, z = ax + (ARCH_F + 0.004) * ca, WR_F + (ARCH_F + 0.004) * sa
                hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))[0]
                if hit is None:
                    continue
                sk.append((ax + (ARCH_F - 0.002) * ca, hit.y - s * 0.004, WR_F + (ARCH_F - 0.002) * sa))
                inn.append((ax + (ARCH_F - 0.002) * ca, s * (HW * KY - 0.12), WR_F + (ARCH_F - 0.002) * sa))
            if len(sk) > 3:
                me = bpy.data.meshes.new('arch_ret')
                bm = bmesh.new()
                A = [bm.verts.new(p) for p in sk]
                B = [bm.verts.new(p) for p in inn]
                for i in range(len(A) - 1):
                    q = (A[i], A[i + 1], B[i + 1], B[i])
                    bm.faces.new(q if s > 0 else q[::-1])
                bm.to_mesh(me)
                bm.free()
                out.append(kit._finish(kit.new_obj('arch_ret', me), 'black', True))
    return out


def sill(body):
    """Gloss black rocker blade between the arches (final frame): breaks up
    tall slab sides and lowers the visual mass, like real cladding."""
    z0, z1 = T['sill']
    z0, z1 = z0 * KZ, z1 * KZ
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new('sill')
    bm = bmesh.new()
    xa, xb = -AX_F + ARCH_F + 0.03, AX_F - ARCH_F - 0.03
    nu, nv = 24, 3
    for s in (1, -1):
        grid = []
        for r in range(nv + 1):
            z = z0 + (z1 - z0) * r / nv
            row = []
            for c in range(nu + 1):
                x = xa + (xb - xa) * c / nu
                hit = bvh.ray_cast((x, s * 3.0, z), (0, -s, 0))
                if hit[0] is None:
                    raise RuntimeError(f'sill: ray missed at x={x:.3f} z={z:.3f}')
                row.append(bm.verts.new(hit[0] + hit[1] * 0.005))
            grid.append(row)
        for r in range(nv):
            for c in range(nu):
                q = (grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c])
                bm.faces.new(q if s < 0 else q[::-1])
    bm.to_mesh(me)
    bm.free()
    return [kit._finish(kit.new_obj('sill', me), 'gloss_black', True)]


def stripes(body):
    """Twin racing stripes over hood, roof and deck: ribbons laid on the real
    top surface (ray cast down), skipped over glass, so they read as paint."""
    y0, y1 = T['stripes']
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    names = [m.name.split('.')[0] for m in body.data.materials]
    me = bpy.data.meshes.new('stripe')
    bm = bmesh.new()
    n = 90
    for s in (1, -1):
        rows = []
        for k in range(n + 1):
            x = 2.64 - 5.26 * k / n
            row = []
            for y in (y0, y1):
                hit = bvh.ray_cast((x, s * y, 5.0), (0, 0, -1))
                if hit[0] is None or hit[1].z < 0.75 or names[body.data.polygons[hit[2]].material_index] != 'paint':
                    row = None
                    break
                row.append(bm.verts.new(hit[0] + hit[1] * 0.003))
            rows.append(row)
        for a, b in zip(rows, rows[1:]):
            if a and b:
                q = (a[0], a[1], b[1], b[0])
                bm.faces.new(q if s < 0 else q[::-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    return [kit._finish(kit.new_obj('stripe', me), 'stripe', True)]


def side_glass_pillars(body):
    """Black pillars between the side windows: the B and C pillars."""
    out = []
    bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())
    for (x0, x1) in T.get('pillars', ((-0.09, 0.05),)):
        for s in (1, -1):
            z0, z1 = belt_z(x0) + 0.04, _glass_top(x0) - 0.03
            hit = bvh.ray_cast((x0, s * 3.0, (z0 + z1) / 2), (0, -s, 0))[0]
            yy = hit.y if hit else s * 0.8
            out.append(block('pillar', 'black', (x0, yy - 0.12, z0), (x1, yy + s * 0.004, z1), 0.01, 1) if s > 0 else
                       block('pillar', 'black', (x0, yy - 0.004, z0), (x1, yy + 0.12, z1), 0.01, 1))
    return out


SMOOTH_ENDS = bool(T.get('smoothEnds'))


def build_body(upto='C', keep_hi=False):
    """The painted shell, stage by stage (diagnostics stop early):
    A subdivided cage, B scaled, swept and raked, C wheel arches cut."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    kit.K._mats.clear()          # the reset freed the cached materials
    body = build_cage()
    if upto == 'A':
        bpy.data.objects.remove(HI, do_unlink=True)
        return body
    # scale the subdivided cage to the spec box (subdivision shrinks it)
    bb = [body.matrix_world @ v.co for v in body.data.vertices]
    xs = [v.x for v in bb]; ys = [v.y for v in bb]; zs = [v.z for v in bb]
    sx = LEN / (max(xs) - min(xs)); sy = WID / (max(ys) - min(ys))
    sx2 = None
    for ob in (body, HI):          # identical deformation for the game mesh and its twin
        for v in ob.data.vertices:
            v.co.x *= sx
            v.co.y *= sy
        # plan sweep at the corners and a raked face, front and rear
        for v in ob.data.vertices:
            x, y, z = v.co
            # smoothEnds: the plan sweep stops growing past the body side (the
            # haunch flare stood out of it and pushed a lump into each corner)
            # and the face rakes over its whole height, not in a narrow band
            # that folded the corner
            yy = min(1.0, abs(y) / HW) if SMOOTH_ENDS else y / HW
            if x > 1.8:
                band = sm(0.3, 1.0, z) if SMOOTH_ENDS else sm(0.6, 0.86, z)
                v.co.x -= T.get('sweep', 0.16) * sm(2.0, 2.7, x) * yy ** 2 + float(os.environ.get('RAKE', T.get('rake', 0.15))) * band * sm(2.2, 2.7, x)
                # chinTuck: pull the lower nose back instead, an upright face
                # with its top edge leading (no rounded chin pushed forward)
                v.co.x -= T.get('chinTuck', 0.0) * (1 - sm(0.3, 0.75, z)) * sm(2.1, 2.7, x)
            if x < -1.9:
                band = sm(0.4, 1.25, z) if SMOOTH_ENDS else sm(0.7, 1.2, z)
                v.co.x += 0.22 * sm(-1.9, -2.7, x) * yy ** 2 + 0.12 * band * sm(-2.2, -2.7, x)
                v.co.x += T.get('tailTuck', 0.0) * (1 - sm(0.35, 0.8, z)) * sm(-2.1, -2.7, x)
        if sx2 is None:
            xs = [v.co.x for v in ob.data.vertices]
            sx2 = LEN / (max(xs) - min(xs))
        for v in ob.data.vertices:
            v.co.x *= sx2
        ob.data.update()
    if upto != 'C' and not keep_hi:
        skin_normals(body)
        bpy.data.objects.remove(HI, do_unlink=True)
    print(json.dumps({'cage_scale': [round(sx, 3), round(sy, 3)], 'height': round(max(zs), 3)}))
    if upto == 'B':
        return body
    # wheel arches
    for x in (AX, -AX):
        c = cylinder('archcut', 'black', (x, 0, WR), ARCH, 3.0, 'Y', 48)
        kit.cut(body, c)
    if not keep_hi:
        skin_normals(body)
        bpy.data.objects.remove(HI, do_unlink=True)
    return body


def skin_normals(body):
    """Shading normals from the level-4 twin for every skin face (paint, glass,
    roof, sill) that
    lies on the smooth surface (so the coarse level-2 facets and the boolean
    triangulation around seams and pockets never show as patches); pocket
    walls, floors and any face turned away from the skin keep their own flat
    normal, which keeps housing and seam edges crisp. No extra triangles."""
    if os.environ.get('CAGE_NT', '1') != '1':
        return
    nt = body.modifiers.new('nt', 'DATA_TRANSFER')
    nt.object = HI
    nt.use_loop_data = True
    nt.data_types_loops = {'CUSTOM_NORMAL'}
    nt.loop_mapping = 'POLYINTERP_NEAREST'
    kit.apply_all(body)
    # walls and floors of pockets and seams: their own flat normal wherever the
    # transferred one disagrees with the face (crisp edges, no smeared rims)
    me = body.data
    cn = me.corner_normals
    out = []
    for poly in me.polygons:
        fn = poly.normal
        for li in poly.loop_indices:
            n = cn[li].vector
            out.append(tuple(n) if n.dot(fn) > 0.5 else tuple(fn))
    me.normals_split_custom_set(out)


def to_final(objs):
    """Scale build-frame objects to the design's box (identity for Tallgrass)."""
    if KX == KY == KZ == 1.0:
        return
    for o in objs:
        o.data = o.data.copy() if o.data.users > 1 else o.data
        for v in o.data.vertices:
            v.co.x *= KX
            v.co.y *= KY
            v.co.z *= KZ
        o.data.update()


def main():
    # build frame: shell, pockets, seams, lenses, trim (everything tuned on Tallgrass)
    body = build_body('B', keep_hi=True)
    parts = [body]
    # dark cabin volume behind the tinted glass (no see-through to the far body side)
    cx0, cx1 = T.get('cabin', (-1.9, 0.9))
    ctop = belt_z(0.0) + 0.02 if T.get('topless') else ROOF - 0.26
    parts.append(block('cabin_box', 'dash', (cx0, -HW + 0.28, 0.6), (cx1, HW - 0.28, ctop), 0.1, 2))
    if T.get('topless'):
        # open car: cut the roof and side glass away behind the windscreen
        # header, keeping the door tops; seat backs fill the open cabin
        x0, x1 = T['topless']
        zc = belt_z(0.0) + 0.03
        _carve(body, block('topcut', 'black', (x1, -HW + 0.07, zc), (x0, HW - 0.07, 3.0)), 'dash', 'topcut', ('EXACT', 'FLOAT'))
        if T.get('tonneau'):           # painted hard cover over the rear of the open cabin (two-seater)
            t0, t1 = T['tonneau']
            parts.append(block('tonneau', 'paint', (t1, -HW + 0.09, zc - 0.06), (t0, HW - 0.09, zc + 0.015), 0.03, 2))
        for xs in T.get('seats', (-0.35, -1.15)):
            for s in (1, -1):
                parts.append(block('seat', 'dash', (xs - 0.12, s * 0.38 - 0.22, zc - 0.25), (xs + 0.02, s * 0.38 + 0.22, zc + 0.24), 0.05, 2))
                parts.append(block('headrest', 'dash', (xs - 0.1, s * 0.38 - 0.1, zc + 0.27), (xs - 0.01, s * 0.38 + 0.1, zc + 0.41), 0.045, 3))
    extra, glow = details(body)
    extra += side_glass_pillars(body)
    if T.get('stripes'):
        extra += stripes(body)
    parts += extra + glow
    # the real car: scale, then wheel arches at the real axles
    to_final(parts + [HI])
    for x in (AX_F, -AX_F):
        _carve(body, cylinder('archcut', 'black', (x, 0, WR_F), ARCH_F, 3.0, 'Y', 48), 'black', 'archcut', ('FLOAT', 'EXACT'))
    parts += arch_returns(body)
    if T.get('sill'):
        parts += sill(body)
    skin_normals(body)                  # after every carve, so seams, pockets and arches shade cleanly
    bpy.data.objects.remove(HI, do_unlink=True)
    for x in (AX_F, -AX_F):
        for s in (1, -1):
            parts.append(cylinder('liner', 'black', (x, s * (HW * KY - 0.12), WR_F), ARCH_F - 0.005, 0.2, 'Y', 28))
    # wheel design per car: spoke count, twin spokes, spoke width (wide = aero)
    wheel = kit.passenger_wheel(WR_F, TW_F, RIM_F, spokes=F.get('spokes', 6), split=F.get('splitSpokes', False),
                                spoke_w=F.get('spokeW', 0.03), seg=24)
    corners = []
    for x in (AX_F, -AX_F):
        for s in (1, -1):
            c = wheel.copy()
            c.data = wheel.data
            c.location = (x, s * AZ_F, WR_F)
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
        if T.get('glassOpacity'):      # clearer glass (open car windscreen), read by pack.mjs
            with open(dst) as fh:
                model = json.load(fh)
            model['glassOpacity'] = T['glassOpacity']
            with open(dst, 'w') as fh:
                json.dump(model, fh)
        # assembled measurements, wheels included (Codex review sections 6 and 8)
        pts = [o.matrix_world @ v.co for o in rest + [glass] + lamps + corners for v in o.data.vertices]
        bp = [body.matrix_world @ v.co for v in body.data.vertices]
        mp = [o.matrix_world @ v.co for o in rest if o.name.startswith('mirror') for v in o.data.vertices]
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
               'height': round(max(p.z for p in pts), 3), 'wheelbase': round(2 * AX_F, 3), 'wheelRadius': WR_F,
               # extents split out (Codex review P1): painted body shell alone,
               # and overall including mirrors, splitter and tips
               'bodyLength': round(max(p.x for p in bp) - min(p.x for p in bp), 3),
               'bodyWidth': round(max(p.y for p in bp) - min(p.y for p in bp), 3),
               'mirrorWidth': round(max(p.y for p in mp) - min(p.y for p in mp), 3),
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
