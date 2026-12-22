# Full-size luxury SUV on the construction kit (candidate for the 'suv'
# spec, the Tallgrass, the most-seen car in South Beach traffic).
# An original design: a tall slab body whose corners sweep back in plan, a
# soft shoulder and a sharp lower character line, a blacked-out greenhouse
# under a floating painted roof, a big chrome grille between slim headlamp
# blades, vertical light blades in the front corners, tall tail lamps up the
# D pillars, running boards, roof rails and bright six-spoke wheels.
# No real make, badge or silhouette.
#
#   python scripts/blender-kit/suv.py --out build/blender-kit/tallgrass.json [--fast] [--studio /tmp/s/s.png]
# Spec 'suv': 5.35 x 2.06 x 1.92 m, axles x = +-1.535, wheel radius 0.41,
# width 0.29, wheel centers +-0.895.
#
# The template is parameterized (P) so the crossover and other tall bodies
# can reuse it with their own proportions (see FAMILY at the end).
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
import kit
from kit import block, prism, cylinder, tube, lamp, groove, cut

P = dict(
    id='tallgrass', L2=2.675, HT=1.92, AX=1.535, WR=0.41, AZ=0.895, TW=0.29, RIM=0.335, SPOKES=6,
    HW=1.0,            # body half width at the shoulder
    SILL=0.43,         # rocker bottom
    BELT=1.2,          # belt line (hood rear and window bottom)
    NOSE=1.15,         # hood front edge height
    WS=(1.24, 0.3),    # windshield base x, top x
    ROOF_R=-2.36,      # roof rear end x (top of the D pillar)
    TAIL_X=-2.6,       # x of the tailgate face at the belt
    G0=0.925,          # greenhouse half width at the belt
    TH=0.135,          # greenhouse tumblehome at the roof
    SWEEP_F=0.14, SWEEP_R=0.09,   # plan-view corner sweep, nose and tail
    B=-0.16, C=-1.44,  # B and C pillar centers
    FACE=1.08,         # top of the upright nose face (the light bar sits just under it)
    GRILLE=(0.55, 0.64, 0.99),   # grille half width, bottom, top
    ROOF_DROP=0.05,    # the roof falls this much toward the rear (a faster, lower look)
    rails=True, boards=True, rim=(0.62, 0.63, 0.66), two_tone=True, clad=True,
)


def smooth(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def bump(x, c, w):
    d = (x - c) / w
    return math.exp(-d * d * 2.5)


# ---- surface functions (the shell's shape and where details sit on it) ----

def half_width(x, z):
    """Half width of the lower body at (x, z): tuck under at the rocker, a soft
    shoulder roll toward the belt, haunches over the wheels."""
    # a barrel side: widest at the haunch line, rolling in toward the belt so
    # the upper flank catches the sky instead of mirroring the road
    w = P['HW'] - 0.05 * smooth(zz(0.7), P['SILL'], z) ** 1.5 - 0.05 * smooth(zz(0.8), P['BELT'], z) ** 1.6
    w -= 0.014 * smooth(zz(0.93), zz(0.95), z)   # the lower character line: a small step catching light
    w -= 0.014 * smooth(zz(1.04), zz(1.07), z)   # the shoulder crease under the belt
    w -= 0.03 * (x / P['L2']) ** 2   # the flank curves in plan, widest at the middle
    haunch = max(bump(x, P['AX'], 0.62), bump(x, -P['AX'], 0.62))
    return w + 0.016 * haunch * smooth(zz(0.55), zz(0.75), z) * smooth(zz(1.05), zz(0.9), z)


def zz(z):
    """A body height drawn on the Tallgrass (sill 0.43, belt 1.2) mapped onto this family."""
    return P['SILL'] + (z - 0.43) * (P['BELT'] - P['SILL']) / (1.2 - 0.43)


def yy(y):
    """A half width drawn on the Tallgrass (1.0) mapped onto this family."""
    return y * P['HW']


def gh_width(x, z):
    t = max(0.0, (z - P['BELT']) / (P['HT'] - P['BELT']))
    return P['G0'] - P['TH'] * t ** 1.3


def sweep(x, y):
    """Plan-view sweep of the nose and tail corners (x shift for a point at |y|)."""
    a = (abs(y) / P['HW']) ** 2.2
    if x > 0:
        return -P['SWEEP_F'] * a * smooth(1.9, P['L2'], x)
    return P['SWEEP_R'] * a * smooth(-1.9, -P['L2'], x)


def nose_x(y):
    return P['L2'] + sweep(P['L2'], y)


def tail_x(y, z=None):
    z = zz(0.9) if z is None else z
    x0 = -P['L2'] if z < P['BELT'] else ghost_rear(z)
    return x0 + sweep(x0, y)


def ws_x(z):
    b, t = P['WS']
    return b + (z - P['BELT']) * (t - b) / (P['HT'] - 0.06 - P['BELT'])


def ghost_rear(z):
    """x of the D pillar / rear glass face at height z."""
    return P['TAIL_X'] + (z - P['BELT']) * (P['ROOF_R'] + 0.04 - P['TAIL_X']) / (P['HT'] - 0.06 - P['BELT'])


def slice_at(bm, axis, values):
    for v in values:
        co = [0, 0, 0]
        co[axis] = v
        no = [0, 0, 0]
        no[axis] = 1
        geom = list(bm.verts) + list(bm.edges) + list(bm.faces)
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no)


def solid(name, mat, profile, y_half, xs, zs, ys, width_fn):
    """A side profile extruded across, sliced on the given planes, then shaped:
    every vertex's y is scaled to width_fn(x, z) and the corners swept in plan."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    a = [bm.verts.new((x, -y_half, z)) for x, z in profile]
    b = [bm.verts.new((x, y_half, z)) for x, z in profile]
    n = len(profile)
    bm.faces.new(a[::-1])
    bm.faces.new(b)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((a[i], a[j], b[j], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    slice_at(bm, 0, xs)
    slice_at(bm, 2, zs)
    slice_at(bm, 1, ys)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)   # planes through profile corners leave twins
    bmesh.ops.dissolve_degenerate(bm, dist=1e-4, edges=bm.edges)
    for v in bm.verts:
        x, y, z = v.co
        w = width_fn(x, z)
        y2 = y * w / y_half
        v.co.y = y2
        v.co.x = x + sweep(x, y2)
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    ob = kit.new_obj(name, me)
    kit._finish(ob, mat, False)
    return ob


def seam(target, pts, side, depth=0.03, w=0.0035, mat='seal'):
    """A shut line along a polyline [(x, z), ...] on one side (side=+1/-1)."""
    for (x0, z0), (x1, z1) in zip(pts, pts[1:]):
        dx, dz = x1 - x0, z1 - z0
        ln = math.hypot(dx, dz)
        nx, nz = -dz / ln * w, dx / ln * w
        e = 0.004
        ex, ez = dx / ln * e, dz / ln * e
        prof = [(x0 - ex - nx, z0 - ez - nz), (x1 + ex - nx, z1 + ez - nz), (x1 + ex + nx, z1 + ez + nz), (x0 - ex + nx, z0 - ez + nz)]
        y_out = max(half_width(x0, z0), half_width(x1, z1)) + 0.05
        y_in = min(half_width(x0, z0), half_width(x1, z1)) - depth
        c = prism('seam', mat, prof, y_in, y_out) if side > 0 else prism('seam', mat, prof, -y_out, -y_in)
        cut(target, c)


def light_strip(name, mat, xfn, zc, h, half, facing, off, n=24):
    """A thin strip of light (or its housing) bent along the swept face x = xfn(|y|),
    from -half to +half, facing +x (1) or -x (-1), standing off the face by off."""
    me = bpy.data.meshes.new(name)
    bm = bmesh.new()
    cols = []
    for i in range(n + 1):
        y = -half + 2 * half * i / n
        x = xfn(abs(y)) + facing * off
        cols.append((bm.verts.new((x, y, zc - h / 2)), bm.verts.new((x, y, zc + h / 2))))
    for i in range(n):
        (a0, a1), (b0, b1) = cols[i], cols[i + 1]
        bm.faces.new((a0, b0, b1, a1) if facing > 0 else (a0, a1, b1, b0))
    bm.to_mesh(me)
    bm.free()
    return kit._finish(kit.new_obj(name, me), mat, True)


def build_shell():
    L2, BELT, SILL, NOSE = P['L2'], P['BELT'], P['SILL'], P['NOSE']
    AX = P['AX']
    prof = [(-L2 + 0.05, 0.5), (-AX - 0.6, SILL), (AX + 0.6, SILL), (L2 - 0.06, 0.47), (L2, 0.6),
            (L2 + 0.005, P['FACE']), (L2 - 0.03, NOSE - 0.02), (L2 - 0.1, NOSE), (P['WS'][0] + 0.05, BELT - 0.01),
            (P['WS'][0], BELT), (P['TAIL_X'] + 0.02, BELT), (-L2 + 0.03, BELT - 0.05), (-L2, 0.98), (-L2, 0.6)]
    xs = [x * 0.25 for x in range(-11, 12)]
    zs = [zz(z) for z in (0.55, 0.64, 0.75, 0.86, 0.93, 0.95, 0.98, 1.04, 1.08, 1.12, 1.16)]
    sh = solid('shell', 'paint', prof, P['HW'], xs, zs, [-0.75, -0.45, -0.2, 0.2, 0.45, 0.75], half_width)
    # hood crown: the middle of the hood stands proud of its sides
    for v in sh.data.vertices:
        if v.co.x > P['WS'][0] and v.co.z > NOSE - 0.06:
            v.co.z += 0.03 * max(0.0, 1 - (v.co.y / P['HW']) ** 2) * smooth(L2, L2 - 0.3, v.co.x)
    kit.bevel(sh, 0.07, 4, 28)   # generous radii: finished, pressed-metal edges
    # the cabin tub: hollow under the greenhouse so the seats and dash show
    tub = block('tub', 'cabin', (P['TAIL_X'] + 0.12, -P['HW'] + 0.11, zz(0.72)), (P['WS'][0] - 0.02, P['HW'] - 0.11, BELT + 0.2))
    cut(sh, tub)
    # wheel arches (black liners from the cut) with painted lips
    for x in (AX, -AX):
        cut(sh, cylinder('arch', 'arch', (x, 0, P['WR'] + 0.01), P['WR'] + 0.045, 3.0, 'Y', 48))
    return sh


def build_greenhouse():
    BELT, HT = P['BELT'], P['HT']
    top = HT - 0.06
    prof = [(P['WS'][0] + 0.02, BELT - 0.04), (P['WS'][0], BELT), (P['WS'][1], top), (P['WS'][1] - 0.14, HT - 0.01),
            (P['ROOF_R'] + 0.1, HT - 0.01), (P['ROOF_R'], top), (P['TAIL_X'], BELT), (P['TAIL_X'] + 0.02, BELT - 0.04)]
    zs = [BELT + 0.06, BELT + 0.2, 1.4, 1.55, 1.7, 1.8]
    g = solid('greenhouse', 'gloss_black', prof, P['G0'], [x * 0.3 for x in range(-9, 5)], zs, [-0.4, 0.4], gh_width)
    kit.bevel(g, 0.05, 3, 30)
    # hollow it: a slightly smaller copy of the same volume
    inner = solid('gh_in', 'cabin', [(x - 0.06 if x > 0 else x + 0.06, z + (0.0 if z < BELT else -0.045)) for x, z in
                                     [(P['WS'][0] - 0.02, BELT - 0.2), (P['WS'][0] - 0.02, BELT), (P['WS'][1], top), (P['ROOF_R'] + 0.02, top),
                                      (P['TAIL_X'] + 0.02, BELT), (P['TAIL_X'] + 0.02, BELT - 0.2)]],
                  P['G0'], [], [], [], lambda x, z: gh_width(x, max(z, BELT)) - 0.05)
    cut(g, inner)
    # window openings: front door, rear door, quarter, windshield, backlight
    zb, zt = BELT + 0.05, top - 0.09
    B, C = P['B'], P['C']
    wins = [
        [(B + 0.05, zb), (ws_x(zb) - 0.09, zb), (ws_x(zt) - 0.09, zt), (B + 0.05, zt)],
        [(C + 0.07, zb), (B - 0.05, zb), (B - 0.05, zt), (C + 0.07, zt)],
        [(ghost_rear(zb) + 0.16, zb), (C - 0.07, zb), (C - 0.07, zt), (ghost_rear(zt) + 0.2, zt)],
    ]
    for w in wins:
        cut(g, prism('win', 'gloss_black', w, -2, 2, bev=0.03, seg=2))
    wc = prism('wsc', 'gloss_black', [(ws_x(zb) - 0.4, zb + 0.02), (ws_x(zb) + 0.4, zb + 0.02), (ws_x(zt + 0.03) + 0.4, zt + 0.03), (ws_x(zt + 0.03) - 0.4, zt + 0.03)],
               -1, 1, bev=0.03, seg=2)
    for v in wc.data.vertices:
        v.co.y *= (gh_width(0, v.co.z) - 0.09)
    cut(g, wc)
    rc = prism('rwc', 'gloss_black', [(ghost_rear(zb + 0.08) - 0.4, zb + 0.08), (ghost_rear(zb + 0.08) + 0.4, zb + 0.08), (ghost_rear(zt) + 0.4, zt), (ghost_rear(zt) - 0.4, zt)],
               -1, 1, bev=0.03, seg=2)
    for v in rc.data.vertices:
        v.co.y *= (gh_width(0, v.co.z) - 0.11)
    cut(g, rc)
    return g, wins, (zb, zt)


def build_roof():
    HT = P['HT']
    w = gh_width(0, HT - 0.045) + 0.012
    prof = [(P['WS'][1] + 0.04, HT - 0.05), (P['WS'][1] - 0.16, HT + 0.012), (P['ROOF_R'] + 0.12, HT + 0.012), (P['ROOF_R'] - 0.03, HT - 0.05)]
    r = prism('roof', 'gloss_black' if P['two_tone'] else 'paint', prof, -w, w, step=0.25)
    for v in r.data.vertices:   # a crowned roof, not a flat lid
        if v.co.z > HT - 0.03:
            v.co.z += 0.03 * max(0.0, 1 - (v.co.y / w) ** 2)
    kit.bevel(r, 0.035, 3, 25)
    out = [r]
    if P['rails']:
        for s in (1, -1):
            y = s * (w - 0.1)
            out.append(tube('rail', 'alu', [(P['ROOF_R'] + 0.22, y, HT + 0.06), (P['WS'][1] - 0.32, y, HT + 0.06)], 0.018, 10))
            for x in (P['ROOF_R'] + 0.2, P['WS'][1] - 0.3):
                out.append(block('rfoot', 'black', (x - 0.06, y - 0.025, HT), (x + 0.06, y + 0.025, HT + 0.07), 0.015, 2))
    h, l = lamp('hmsl', 'tail', (P['ROOF_R'] - 0.035, 0, HT - 0.02), (0.36, 0.025), 'x-')
    return out + [h], [l]


def build_details():
    out, lamps = [], []
    L2, AX, BELT, SILL, WR = P['L2'], P['AX'], P['BELT'], P['SILL'], P['WR']
    gw, gb, gt = P['GRILLE']
    # arch lips: painted flares around each wheel opening
    for x in (AX, -AX):
        for s in (1, -1):
            y = s * half_width(x, zz(0.8))
            fm = 'gloss_black' if P.get('clad') else 'paint'
            fl = cylinder('flare', fm, (x, y + s * 0.006, WR + 0.01), WR + 0.1, 0.05, 'Y', 48)
            cut(fl, cylinder('fl_in', 'paint', (x, y, WR + 0.01), WR + 0.045, 0.3, 'Y', 48))
            cut(fl, block('fl_low', 'paint', (x - 0.8, y - 0.3, -0.5), (x + 0.8, y + 0.3, WR - 0.02)))
            kit.bevel(fl, 0.012, 2, 40)
            out.append(fl)
    for s in (1, -1):
        hw = lambda x, z: s * half_width(x, z)
        if P.get('clad'):   # black lower cladding along the rocker
            out.append(block('clad', 'gloss_black', (-AX + 0.42, hw(0, SILL + 0.08) - 0.012 * s, SILL - 0.01), (AX - 0.42, hw(0, SILL + 0.08) + 0.012 * s, SILL + 0.13), 0.02, 2))
        # chrome belt strip and rocker strip
        out.append(block('belt', 'chrome', (P['TAIL_X'] + 0.08, hw(0, BELT) - 0.012, BELT - 0.018), (P['WS'][0] - 0.02, hw(0, BELT) + 0.012, BELT + 0.008), 0.006, 2))
        out.append(block('rock', 'chrome', (-AX + 0.5, hw(0, 0.56) - 0.01, 0.54), (AX - 0.5, hw(0, 0.56) + 0.01, 0.575), 0.006, 2))
        # door handles
        for x in (P['B'] - 0.12, P['C'] + 0.35):
            out.append(block('handle', 'chrome', (x - 0.12, hw(x, zz(1.08)) - 0.016, zz(1.065)), (x + 0.12, hw(x, zz(1.08)) + 0.016, zz(1.065) + 0.032), 0.0155, 4))
            out.append(block('h_cup', 'seal', (x - 0.1, hw(x, zz(1.08)) - 0.006, zz(1.05)), (x + 0.1, hw(x, zz(1.08)) + 0.006, zz(1.05) + 0.06), 0.02, 3))
        # fender vent with a chrome bar behind the front wheel
        out.append(block('vent', 'chrome', (AX - 0.62, hw(AX - 0.55, zz(0.98)) - 0.008, zz(0.965)), (AX - 0.36, hw(AX - 0.55, zz(0.98)) + 0.008, zz(0.985)), 0.005, 2))
        # mirror on a stalk from the door
        mx, mz = P['WS'][0] - 0.16, BELT + 0.1
        y0 = s * (half_width(mx, BELT) - 0.01)
        out.append(block('m_arm', 'gloss_black', (mx - 0.05, min(y0, y0 + s * 0.1), mz - 0.025), (mx + 0.05, max(y0, y0 + s * 0.1), mz + 0.03), 0.012, 2))
        yc = y0 + s * 0.13
        mh = block('m_head', 'gloss_black' if P['two_tone'] else 'paint', (mx - 0.07, yc - 0.11, mz - 0.03), (mx + 0.07, yc + 0.11, mz + 0.15), 0.06, 5)
        for v in mh.data.vertices:   # teardrop in plan: thinner toward the door
            v.co.x += -0.035 * max(0.0, (v.co.x - mx)) / 0.07 * (1 - min(1.0, abs(v.co.y - yc - s * 0.11) / 0.22))
        out.append(mh)
        out.append(block('m_gl', 'mirror_glass', (mx - 0.078, yc - 0.085, mz - 0.015), (mx - 0.07, yc + 0.085, mz + 0.125), 0.005))
        out.append(block('m_turn', 'amber', (mx - 0.04, yc + s * 0.095 - 0.006, mz + 0.0), (mx + 0.03, yc + s * 0.095 + 0.006, mz + 0.02)))
        if P['boards']:
            y1 = s * (half_width(0, 0.5) + 0.03)
            out.append(block('board', 'black', (-AX + 0.48, min(y1, s * yy(0.82)), SILL - 0.07), (AX - 0.48, max(y1, s * yy(0.82)), SILL - 0.02), 0.02, 2))
            out.append(block('board_t', 'alu', (-AX + 0.5, min(y1, s * yy(0.82)) + 0.01, SILL - 0.02), (AX - 0.5, max(y1, s * yy(0.82)) - 0.01, SILL - 0.014), 0.004))
        # the light signature: a full-width bar across the top of the nose that
        # wraps the swept corners, vertical blades down the corners (a C of light
        # on each side), and slim projector pods under the bar
        yb = yy(0.9)
        xb = nose_x(yb)
        h, l = lamp('blade', 'head', (xb + 0.002, s * yb, (gb + P['FACE'] - 0.02) / 2), (0.035, P['FACE'] - 0.02 - gb), 'x+', 'gloss_black', depth=0.04, bev=0.008)
        out.append(h)
        lamps.append(l)
        yh = (gw + yb) / 2
        xh = nose_x(yh)
        pw = yb - gw - 0.07
        h, l = lamp('head', 'glass', (xh + 0.004, s * yh, gt - 0.05), (pw, 0.07), 'x+', 'head_house', depth=0.05, bev=0.014)
        out += [h, l]
        for k in (-1, 1):
            yp = s * (yh + k * pw / 4)
            out.append(cylinder('proj_ring', 'chrome', (nose_x(abs(yp)) - 0.004, yp, gt - 0.05), 0.027, 0.012, 'X', 20))
            lamps.append(cylinder('proj', 'head', (nose_x(abs(yp)) + 0.001, yp, gt - 0.05), 0.019, 0.008, 'X', 20))
        h, l = lamp('drl', 'head', (xh + 0.006, s * yh, gt - 0.012), (pw, 0.012), 'x+', 'gloss_black', depth=0.02, bev=0.004)
        out.append(h)
        lamps.append(l)
        h, l = lamp('head_w', 'head', (nose_x(yy(0.95)) - 0.08, s * (half_width(L2 - 0.08, P['FACE'] - 0.03) + 0.001), P['FACE'] - 0.03), (0.16, 0.025),
                    'y+' if s > 0 else 'y-', 'gloss_black', depth=0.03, bev=0.006)
        out.append(h)
        lamps.append(l)
        h, l = lamp('fog', 'head', (nose_x(yy(0.72)) + 0.012, s * yy(0.72), zz(0.5)), (0.14, 0.035), 'x+', 'gloss_black')
        out.append(h)
        lamps.append(l)
        # tall tail lamps up the D pillars, and the lower tail lamp in the corner
        # a fast (raked) tailgate keeps the pillar lamp short so it stays on the glass face
        z_top = P['HT'] - 0.16 if P['ROOF_R'] - P['TAIL_X'] < 0.3 else BELT + 0.2
        for z0, z1, xa in ((zz(0.86), BELT - 0.02, None), (BELT + 0.04, z_top, 1)):
            zc = (z0 + z1) / 2
            yt = yy(0.86) if xa is None else gh_width(0, zc) - 0.07
            xt = tail_x(yt, zc) - 0.003
            h, l = lamp('tail', 'tail', (xt, s * yt, zc), (0.11, z1 - z0), 'x-', 'gloss_black', depth=0.04, bev=0.01)
            out.append(h)
            lamps.append(l)
        h, l = lamp('rrefl', 'reflector', (tail_x(yy(0.8)) - 0.01, s * yy(0.8), zz(0.56)), (0.16, 0.03), 'x-')
        out += [h, l]
        out.append(cylinder('tip', 'chrome', (-L2 + 0.03, s * yy(0.42), zz(0.5)), 0.04, 0.1, 'X', 16))
        # shut lines: front door, rear door (around the arch), hood sides, tailgate
        x_fd = AX - 0.56
        seam_pts = {
            'front': [(x_fd, SILL + 0.06), (x_fd, BELT + 0.02)],
            'bpil': [(P['B'] - 0.004, SILL + 0.06), (P['B'] - 0.004, BELT + 0.02)],
            'rear': [(-AX + 0.55, SILL + 0.06), (-AX + 0.55, zz(0.84)), (P['C'] + 0.03, zz(0.98)), (P['C'] + 0.03, BELT + 0.02)],
            'sill': [(-AX + 0.55, SILL + 0.06), (x_fd, SILL + 0.06)],
        }
        sh = SHELL[0]
        for pts in seam_pts.values():
            seam(sh, pts, s)
    sh = SHELL[0]
    # hood: cowl line and the two side seams on top
    groove(sh, 'seal', (P['WS'][0] + 0.1, -yy(0.86), BELT - 0.12), (P['WS'][0] + 0.107, yy(0.86), BELT + 0.05))
    for s in (1, -1):
        groove(sh, 'seal', (P['WS'][0] + 0.1, s * yy(0.86) - 0.0035, P['NOSE'] - 0.1), (L2 - 0.12, s * yy(0.86) + 0.0035, BELT + 0.05))
    # tailgate seams
    for s in (1, -1):
        groove(sh, 'seal', (-L2 - 0.1, s * yy(0.8) - 0.0035, zz(0.64)), (-L2 + 0.04, s * yy(0.8) + 0.0035, BELT + 0.05))
    groove(sh, 'seal', (-L2 - 0.1, -yy(0.8), zz(0.64)), (-L2 + 0.04, yy(0.8), zz(0.64) + 0.007))
    # full-width light bars: one continuous strip each, bent to the swept nose and tail
    out.append(light_strip('fbar_h', 'gloss_black', nose_x, gt + 0.025, 0.05, yy(0.92), 1, 0.003))
    lamps.append(light_strip('fbar', 'head', nose_x, gt + 0.025, 0.026, yy(0.9), 1, 0.007))
    zr = zz(1.0) + 0.015
    out.append(light_strip('rbar_h', 'gloss_black', lambda y: tail_x(y, zr), zr, 0.055, yy(0.88), -1, 0.003))
    lamps.append(light_strip('rbar', 'tail', lambda y: tail_x(y, zr), zr, 0.032, yy(0.86), -1, 0.007))
    # grille: a deep recess, a chrome frame, chrome bars
    gx = nose_x(gw)
    groove(sh, 'grille', (gx - 0.06, -gw, gb), (L2 + 0.2, gw, gt))
    fr = 0.03
    for lo, hi in (((gx - 0.03, -gw - fr, gt), (L2 + 0.02, gw + fr, gt + fr)), ((gx - 0.03, -gw - fr, gb - fr), (L2 + 0.02, gw + fr, gb)),
                   ((gx - 0.03, -gw - fr, gb), (L2 + 0.02, -gw, gt)), ((gx - 0.03, gw, gb), (L2 + 0.02, gw + fr, gt))):
        out.append(block('gframe', 'chrome', lo, hi, 0.012, 2))
    n = 7
    for i in range(n):
        z = gb + (gt - gb) * (i + 0.5) / n
        out.append(block('gbar', 'chrome', (L2 - 0.035, -gw + 0.01, z - 0.012), (L2 - 0.005, gw - 0.01, z + 0.012), 0.006, 2))
    for i in range(1, 16):
        y = -gw + 2 * gw * i / 16
        out.append(block('gslat', 'gloss_black', (L2 - 0.06, y - 0.006, gb), (L2 - 0.03, y + 0.006, gt), 0.003, 1))
    out.append(cylinder('emblem', 'chrome', (L2 + 0.002, 0, (gb + gt) / 2), 0.055, 0.025, 'X', 28, bev=0.006))
    out.append(cylinder('emblem_c', 'gloss_black', (L2 + 0.012, 0, (gb + gt) / 2), 0.038, 0.012, 'X', 24))
    # lower bumper: black intake with a chrome skid plate, plate holder
    groove(sh, 'grille', (L2 - 0.08, -yy(0.62), zz(0.47)), (L2 + 0.2, yy(0.62), zz(0.58)))
    out.append(block('skid', 'alu', (L2 - 0.1, -yy(0.5), zz(0.43)), (L2 + 0.01, yy(0.5), zz(0.47)), 0.012, 2))
    out.append(block('plate', 'livery', (L2 + 0.003, -0.2, gb - 0.12), (L2 + 0.012, 0.2, gb - 0.03)))
    # rear: chrome bar across the tailgate, plate recess, black lower valance
    groove(sh, 'gap', (-L2 - 0.1, -0.22, zz(0.73)), (-L2 + 0.015, 0.22, zz(0.73) + 0.14))
    out.append(block('rplate', 'livery', (-L2 + 0.01, -0.2, zz(0.73) + 0.01), (-L2 + 0.02, 0.2, zz(0.73) + 0.13)))
    out.append(block('diffuser', 'alu', (-L2 + 0.0, -yy(0.6), zz(0.47) - 0.012), (-L2 + 0.16, yy(0.6), zz(0.47) + 0.006), 0.005, 2))
    out.append(block('valance', 'gloss_black', (-L2 - 0.012, -yy(0.78), zz(0.47)), (-L2 + 0.2, yy(0.78), zz(0.58)), 0.02, 2))
    # wipers parked at the base of the windshield
    zw = BELT + 0.03
    for y0, y1 in ((-yy(0.78), -yy(0.05)), (yy(0.02), yy(0.7))):
        out.append(tube('wiper', 'black', [(ws_x(zw) + 0.05, y0, zw), (ws_x(zw) + 0.03, y1, zw + 0.015)], 0.009, 6))
    # underbody: floor pan, axles, tank, exhaust
    out.append(block('pan', 'chassis', (-AX - 0.3, -0.72, 0.3), (AX + 0.3, 0.72, SILL + 0.03), 0.02))
    for x in (AX, -AX):
        out.append(cylinder('axle', 'chassis', (x, 0, WR), 0.055, 1.5, 'Y', 12))
    out.append(block('tank', 'chassis', (-1.3, -0.7, 0.2), (-0.5, -0.1, 0.3), 0.04, 2))
    out.append(tube('exh', 'alu_dark', [(0.8, 0.3, 0.3), (-L2 + 0.7, yy(0.42), 0.32)], 0.03, 8))
    return out, lamps


def build_glass_cabin(wins, zr):
    zb, zt = zr
    glass = []

    def pane(pts, flip):
        me = bpy.data.meshes.new('g')
        me.from_pydata(pts if not flip else pts[::-1], [], [tuple(range(len(pts)))])
        return kit._finish(kit.new_obj('g', me), 'glass')
    for w in wins:
        for s in (1, -1):
            pts = []
            for x, z in w:
                y = gh_width(x, z) - 0.014
                pts.append((x + sweep(x, y), s * y, z))
            glass.append(pane(pts, s < 0))
    # windshield and backlight follow their planes
    for zf, fn, off, inset, flip in ((zb + 0.02, ws_x, -0.012, 0.09, False), (zb + 0.08, ghost_rear, 0.012, 0.11, True)):
        z0, z1 = zf, zt + (0.03 if fn is ws_x else 0)
        pts = [(fn(z0) + off, -(gh_width(0, z0) - inset + 0.02), z0), (fn(z0) + off, gh_width(0, z0) - inset + 0.02, z0),
               (fn(z1) + off, gh_width(0, z1) - inset + 0.02, z1), (fn(z1) + off, -(gh_width(0, z1) - inset + 0.02), z1)]
        if fn is ghost_rear:
            pts = [(x + sweep(x, y), y, z) for x, y, z in pts]
        glass.append(pane(pts, flip))
    BELT = P['BELT']
    ws0 = P['WS'][0]
    cabin = [block('dash', 'dash', (ws0 - 0.55, -yy(0.9), BELT - 0.3), (ws0 + 0.02, 0.9, BELT + 0.04), 0.06, 2),
             block('console', 'dash', (ws0 - 1.4, -0.12, zz(0.72)), (ws0 - 0.5, 0.12, zz(0.98)), 0.04, 2),
             block('cfloor', 'cabin', (P['TAIL_X'] + 0.1, -yy(0.92), zz(0.72)), (ws0, yy(0.92), zz(0.72) + 0.02)),
             block('cargo', 'cabin', (P['TAIL_X'] + 0.1, -yy(0.92), zz(0.74)), (P['C'] - 0.3, yy(0.92), zz(0.95))),
             block('headliner', 'seat', (P['ROOF_R'] + 0.1, -0.84, P['HT'] - 0.09), (P['WS'][1] - 0.05, 0.84, P['HT'] - 0.07))]
    rows = [(P['B'] + 0.35, (0.45, -0.45)), (P['C'] + 0.55, (0.42, 0.0, -0.42))]
    for x, ys in rows:
        for y in ys:
            wd = 0.24 if len(ys) == 2 else 0.2
            cabin.append(block('seat', 'seat', (x - 0.2, y - wd, zz(0.78)), (x + 0.26, y + wd, zz(0.78) + 0.14), 0.05, 2))
            cabin.append(block('back', 'seat', (x - 0.32, y - wd + 0.01, zz(0.9)), (x - 0.18, y + wd - 0.01, P['HT'] - 0.4), 0.05, 2))
            cabin.append(block('rest', 'seat', (x - 0.32, y - 0.1, P['HT'] - 0.38), (x - 0.22, y + 0.1, P['HT'] - 0.24), 0.03, 2))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.02, major_segments=24, minor_segments=6,
                                     location=(ws0 - 0.62, yy(0.45), BELT - 0.08), rotation=(0, math.pi / 2 - 0.45, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(kit.get_mat('black'))
    cabin.append(sw)
    return glass, cabin


SHELL = []
FAMILY = {
    'tallgrass': {},
    # Sandpiper, the 'crossover' spec: 4.68 x 1.9 x 1.68 m, axles +-1.385, r 0.36.
    'sandpiper': dict(id='sandpiper', L2=2.34, HT=1.68, AX=1.385, WR=0.36, AZ=0.83, TW=0.25, RIM=0.285, SPOKES=5, HW=0.93,
                      SILL=0.4, BELT=1.06, NOSE=0.98, WS=(1.18, 0.12), ROOF_R=-1.8, TAIL_X=-2.22, G0=0.855, TH=0.13,
                      B=-0.24, C=-1.3, FACE=0.92, GRILLE=(0.36, 0.58, 0.845), ROOF_DROP=0.09, rails=True, boards=False, clad=True,
                      rim=(0.16, 0.165, 0.18), two_tone=True),
}


def main():
    fam = sys.argv[sys.argv.index('--family') + 1] if '--family' in sys.argv else 'tallgrass'
    P.update(FAMILY[fam])
    kit.MATS['rim'] = ('ALLOY', P['rim'])
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sh = build_shell()
    SHELL.append(sh)
    gh, wins, zr = build_greenhouse()
    roof, rlamps = build_roof()
    det, lamps = build_details()
    lamps += rlamps
    glass, cabin = build_glass_cabin(wins, zr)
    # the roof falls toward the rear: everything above the belt, by how far back it sits
    for ob in [gh] + roof + det + lamps + glass + cabin:
        mw = ob.matrix_world
        inv = mw.inverted()
        for v in ob.data.vertices:
            co = mw @ v.co
            co.z -= P['ROOF_DROP'] * smooth(P['WS'][1], P['ROOF_R'], co.x) * smooth(P['BELT'] + 0.1, P['HT'], co.z)
            v.co = inv @ co
    wheel = kit.passenger_wheel(P['WR'], P['TW'], P['RIM'], spokes=P['SPOKES'])
    body = [sh, gh] + roof + det
    report = {'id': P['id'], 'family': 'suv', 'kit': 'blender-kit v1 (suv template)',
              'tris': {'body': kit.tri_count(body + cabin), 'glass': kit.tri_count(glass), 'lamps': kit.tri_count(lamps), 'wheel': kit.tri_count([wheel])}}
    report['tris']['total'] = sum(report['tris'].values())
    corners = []
    for x in (P['AX'], -P['AX']):
        for s in (1, -1):
            c = wheel.copy()
            c.data = wheel.data
            c.location = (x, s * P['AZ'], P['WR'])
            if s > 0:
                c.rotation_euler = (0, 0, math.pi)
            bpy.context.scene.collection.objects.link(c)
            corners.append(c)
    if '--fast' not in sys.argv:
        for o in cabin:
            o.hide_render = True
        kit.bake_ao(body + [wheel], samples=int(os.environ.get('AO_SAMPLES', '96')))
        for o in cabin:
            o.hide_render = False
        kit.bake_ao(cabin, samples=32)
    if '--out' in sys.argv:
        path = sys.argv[sys.argv.index('--out') + 1]
        os.makedirs(os.path.dirname(path) or '.', exist_ok=True)
        for c in corners:
            c.hide_set(True)
        kit.export({'body': body + cabin, 'glass': glass, 'lamps': lamps, 'wheel': [wheel]}, path)
        report['lod'] = kit.lod_report(body + cabin)
        with open(os.path.splitext(path)[0] + '.report.json', 'w') as f:
            json.dump(report, f, indent=1)
    print(json.dumps(report))
    if '--studio' in sys.argv:
        wheel.hide_render = True
        kit.studio_render(sys.argv[sys.argv.index('--studio') + 1],
                          [('f3q', (6.2, -4.6, 1.9)), ('r3q', (-6.2, -4.6, 2.0)), ('side', (0, -9, 1.3)), ('front', (9, 0, 1.4))], target=(0, 0, 0.9),
                          samples=int(os.environ.get('STUDIO_SAMPLES', '16')))


if __name__ == '__main__':
    main()
