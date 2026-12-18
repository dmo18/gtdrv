# Commercial box truck on the construction kit (prototype for the 'truck' spec,
# the Stockman). An original medium-duty conventional: a long hood with
# separate lower fenders, an upright cab behind the front wheel, a framed
# cargo box on crossmembers over visible chassis rails, swing rear doors with
# hinges and lock rods, commercial steel wheels, a rear underride guard and
# DOT-style lamps and reflectors. No real make, badge or silhouette.
#
# Run (Blender as a Python module, `pip install bpy`):
#   python scripts/blender-kit/boxtruck.py --out build/blender-kit/stockman.json [--fast] [--studio /tmp/s/s.png]
# Spec 'truck': 7.6 x 2.4 x 3.3 m, wheelbase 4.5 (axles x = +-2.25), wheel
# radius 0.5, width 0.32, wheel centers +-1.01. The hitbox and handling are
# unchanged; only the drawn model differs.
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import block, prism, cylinder, tube, lamp, groove, cut, mirror_y, join

L2, HT = 3.8, 3.3
AX, WR, AZ, TW = 2.25, 0.5, 1.01, 0.32
CAB_BACK, CAB_FRONT, ROOF = 1.02, 2.02, 2.62
BOX_FRONT, BOX_BACK, BOX_FLOOR, BOX_HW = 0.94, -L2 + 0.02, 1.06, 1.2
CAB_HW = 1.1


def smooth(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def cab_taper(x, z):
    return 0.075 * smooth(1.8, 2.62, z)


def build_cab():
    """Cab shell: extruded side profile, tumblehome, beveled; arch, shut lines and window openings cut."""
    prof = [(CAB_BACK, 0.9), (1.66, 0.9), (1.7, 1.18), (CAB_FRONT, 1.18), (CAB_FRONT, 1.8), (2.0, 1.83),
            (1.8, 2.55), (1.72, ROOF), (1.08, ROOF), (CAB_BACK, 2.56)]
    cab = prism('cab', 'paint', prof, -CAB_HW, CAB_HW, cab_taper, bev=0.045, seg=3, step=0.42)
    # windows go through: what the glass shows is the cab's own interior faces
    win = prism('win', 'cabin', [(1.2, 1.84), (1.86, 1.84), (1.72, 2.51), (1.2, 2.51)], -2, 2, bev=0.04, seg=2)
    cut(cab, win)
    ws = prism('ws', 'cabin', [(1.3, 1.9), (2.2, 1.9), (2.2, 2.51), (1.3, 2.51)], -0.96, 0.96, bev=0.05, seg=2)
    # the windshield cutter leans with the glass
    for v in ws.data.vertices:
        if v.co.x > 1.9:
            v.co.x = 2.0 - (v.co.z - 1.83) * (0.2 / 0.72) + 0.2
    cut(cab, ws)
    cut(cab, block('rw', 'cabin', (0.8, -0.55, 1.98), (1.3, 0.55, 2.34), 0.04, 2))
    # wheel arch through the cab corner
    cut(cab, cylinder('arch', 'black', (AX, 0, WR), 0.6, 3.0, 'Y', 40))
    # shut lines (6 mm grooves): door front, rear, bottom
    for s in (1, -1):
        y0, y1 = (CAB_HW - 0.04, CAB_HW + 0.1) if s > 0 else (-CAB_HW - 0.1, -CAB_HW + 0.04)
        groove(cab, 'seal', (1.885, y0, 1.19), (1.892, y1, 1.83))
        groove(cab, 'seal', (1.12, y0, 0.93), (1.127, y1, 2.5))
        groove(cab, 'seal', (1.12, y0, 0.93), (1.66, y1, 0.937))
        groove(cab, 'seal', (1.12, y0, 2.545), (1.76, y1, 2.552))
    return cab


def build_hood():
    hood = prism('hood', 'paint', [(1.98, 1.15), (3.68, 1.15), (3.72, 1.4), (3.68, 1.64), (3.5, 1.72), (1.98, 1.79)],
                 -0.8, 0.8, lambda x, z: 0.05 * smooth(1.55, 1.79, z), bev=0.07, seg=4, step=0.42)
    # grille opening in the nose
    groove(hood, 'grille', (3.6, -0.62, 1.2), (3.9, 0.62, 1.58))
    # hood shut line where it meets the cowl
    groove(hood, 'seal', (2.06, -1, 1.7), (2.067, 1, 1.9))
    fenders = []
    for s in (1, -1):
        y0, y1 = (0.8, 1.16) if s > 0 else (-1.16, -0.8)
        f = prism('fender', 'paint', [(1.98, 0.72), (3.6, 0.72), (3.68, 1.08), (3.6, 1.4), (3.2, 1.5), (2.2, 1.52), (1.98, 1.5)],
                  y0, y1, None, bev=0.06, seg=4, step=0.42)
        cut(f, cylinder('arch', 'black', (AX, 0, WR), 0.59, 3.0, 'Y', 40))
        fenders.append(f)
    return [hood] + fenders


def build_front():
    out = []
    # chrome grille surround, alloy bars, emblem-free badge plate
    out.append(block('gsur_t', 'chrome', (3.66, -0.66, 1.56), (3.71, 0.66, 1.61), 0.015))
    out.append(block('gsur_b', 'chrome', (3.66, -0.66, 1.17), (3.71, 0.66, 1.22), 0.015))
    for s in (1, -1):
        out.append(block('gsur_s', 'chrome', (3.66, s * 0.62 - 0.025, 1.17), (3.71, s * 0.62 + 0.025, 1.61), 0.015))
    for i in range(6):
        z = 1.25 + i * 0.058
        out.append(block('gbar', 'alu', (3.63, -0.6, z), (3.67, 0.6, z + 0.022), 0.008))
    out.append(block('gbar_v', 'alu', (3.62, -0.02, 1.22), (3.665, 0.02, 1.56), 0.008))
    # headlamps in the fender fronts, turn lamps below, a black lower valance
    lamps = []
    for s in (1, -1):
        h, l = lamp('head', 'head', (3.66, s * 0.98, 1.18), (0.26, 0.15), 'x+', 'head_house')
        out.append(h)
        lamps.append(l)
        h, l = lamp('turn', 'amber', (3.66, s * 0.98, 0.97), (0.26, 0.07), 'x+')
        out += [h, l]
    # steel bumper: a deep channel with wrapped ends and tow hooks
    out.append(block('bumper', 'alu', (3.58, -1.17, 0.56), (3.8, 1.17, 0.84), 0.04, 3))
    out.append(block('bump_ch', 'alu_dark', (3.79, -1.05, 0.64), (3.805, 1.05, 0.76), 0.01))
    for s in (1, -1):
        out.append(tube('hook', 'black', [(3.6, s * 0.55, 0.6), (3.8, s * 0.55, 0.6), (3.8, s * 0.55, 0.52)], 0.022, 6))
    out.append(block('valance', 'black', (3.5, -0.75, 0.84), (3.66, 0.75, 1.16), 0.02))
    return out, lamps


def build_cab_details():
    out, lamps = [], []
    for s in (1, -1):
        y = CAB_HW * s
        out += kit.west_coast_mirror(1.98, CAB_HW - 0.06, 2.02, s)
        # door handle, grab handle, steps
        out.append(block('handle', 'chrome', (1.2, y - 0.03, 1.66), (1.38, y + 0.03 * s + (0.01 if s > 0 else -0.01), 1.7), 0.012))
        out.append(tube('grab', 'chrome', [(1.06, s * (CAB_HW + 0.01), 1.1), (1.06, s * (CAB_HW + 0.06), 1.15),
                                           (1.06, s * (CAB_HW + 0.06), 2.0), (1.06, s * (CAB_HW + 0.01), 2.05)], 0.016, 6))
        out.append(block('step', 'alu_dark', (1.14, min(y, y + s * 0.08) - 0.0 if s > 0 else y - 0.1, 0.5),
                         (1.62, y + 0.1 if s > 0 else y, 0.56), 0.01))
        out.append(block('step_h', 'chassis', (1.18, s * 0.9 - 0.04, 0.52), (1.58, s * 1.12, 0.9), 0.01))
        # cab side marker on the fender
        h, l = lamp('fmark', 'amber', (3.35, s * 1.16, 1.28), (0.1, 0.05), 'y+' if s > 0 else 'y-')
        out += [h, l]
    # glass: windshield (raked), side windows, back light; inset 12 mm from the skin
    glass = []
    me = bpy.data.meshes.new('wsg')
    zb, zt = 1.86, 2.53
    xb, xt = 2.0 - (zb - 1.83) * (0.2 / 0.72) - 0.012, 2.0 - (zt - 1.83) * (0.2 / 0.72) - 0.012
    w = 0.97
    me.from_pydata([(xb, -w, zb), (xb, w, zb), (xt, w - 0.04, zt), (xt, -w + 0.04, zt)], [], [(0, 1, 2, 3)])
    glass.append(kit._finish(kit.new_obj('wsg', me), 'glass'))
    for s in (1, -1):
        me = bpy.data.meshes.new('sg')
        def yy(z):
            return s * (CAB_HW - cab_taper(0, z) - 0.012)
        pts = [(1.2, yy(1.85), 1.85), (1.86, yy(1.85), 1.85), (1.72, yy(2.51), 2.51), (1.2, yy(2.51), 2.51)]
        me.from_pydata(pts if s > 0 else pts[::-1], [], [(0, 1, 2, 3)])
        glass.append(kit._finish(kit.new_obj('sg', me), 'glass'))
    me = bpy.data.meshes.new('bg')
    me.from_pydata([(CAB_BACK + 0.012, 0.55, 1.98), (CAB_BACK + 0.012, -0.55, 1.98), (CAB_BACK + 0.012, -0.55, 2.34), (CAB_BACK + 0.012, 0.55, 2.34)], [], [(0, 1, 2, 3)])
    glass.append(kit._finish(kit.new_obj('bg', me), 'glass'))
    # cabin: seats, dash, steering wheel (seen through the openings)
    cabin = [block('dash', 'dash', (1.78, -1.0, 1.55), (1.98, 1.0, 1.9), 0.05, 2)]
    for s in (1, -1):
        cabin.append(block('seat', 'seat', (1.2, s * 0.5 - 0.27, 1.25), (1.62, s * 0.5 + 0.27, 1.42), 0.05, 2))
        cabin.append(block('back', 'seat', (1.08, s * 0.5 - 0.26, 1.42), (1.2, s * 0.5 + 0.26, 2.12), 0.05, 2))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.22, minor_radius=0.022, major_segments=24, minor_segments=6,
                                     location=(1.74, 0.5, 1.92), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(kit.get_mat('black'))
    cabin.append(sw)
    return out, glass, cabin, lamps


def build_box():
    out, lamps = [], []
    x0, x1, hw = BOX_BACK, BOX_FRONT, BOX_HW
    # skin: white panels, inset between the extrusions
    out.append(block('skin', 'box_skin', (x0 + 0.04, -hw + 0.012, BOX_FLOOR + 0.12), (x1 - 0.03, hw - 0.012, HT - 0.06), 0.01, 1, step=0.45))
    # extrusions: top and bottom rails, corner posts
    for s in (1, -1):
        y0, y1 = (hw - 0.05, hw) if s > 0 else (-hw, -hw + 0.05)
        out.append(block('rail_t', 'alu', (x0, y0, HT - 0.1), (x1, y1, HT), 0.012, 2))
        out.append(block('rail_b', 'alu', (x0, y0 - 0.01 * s, BOX_FLOOR), (x1, y1, BOX_FLOOR + 0.16), 0.012, 2))
        out.append(block('post_f', 'alu', (x1 - 0.07, y0, BOX_FLOOR), (x1, y1, HT), 0.012, 2))
        # side seams (vertical extrusions every ~0.93 m)
        n = 5
        for i in range(1, n):
            x = x0 + (x1 - x0) * i / n
            out.append(block('seam', 'alu', (x - 0.022, s * (hw - 0.018) - 0.006, BOX_FLOOR + 0.15), (x + 0.022, s * (hw - 0.004) + 0.006 * s, HT - 0.09), 0.006, 1))
        # conspicuity tape on the bottom rail: red and white
        n = 10
        for i in range(n):
            xa = x0 + 0.2 + (x1 - x0 - 0.4) * i / n
            m = 'tape_red' if i % 2 == 0 else 'tape_white'
            yy = s * hw
            out.append(block('tape', m, (xa, yy - 0.004 if s > 0 else yy - 0.006, BOX_FLOOR + 0.05), (xa + 0.3, yy + 0.006 if s > 0 else yy + 0.004, BOX_FLOOR + 0.1)))
        # side markers: amber at the front, red at the back, at sill height
        h, l = lamp('smk', 'amber', (x1 - 0.25, s * (hw + 0.002), BOX_FLOOR + 0.24), (0.1, 0.05), 'y+' if s > 0 else 'y-')
        out += [h, l]
        h, l = lamp('smk', 'tail', (x0 + 0.25, s * (hw + 0.002), BOX_FLOOR + 0.24), (0.1, 0.05), 'y+' if s > 0 else 'y-')
        out.append(h)
        lamps.append(l)
    out.append(block('rail_ft', 'alu', (x1 - 0.06, -hw, HT - 0.1), (x1, hw, HT), 0.012, 2))
    # five amber clearance markers across the box's front header (over the
    # cab roof, where the body probe reads the cab and box apart)
    for y in (-0.8, -0.4, 0.0, 0.4, 0.8):
        out.append(block('mk_base', 'black', (x1, y - 0.07, HT - 0.085), (x1 + 0.012, y + 0.07, HT - 0.015), 0.004))
        out.append(block('mk', 'amber', (x1 + 0.012, y - 0.055, HT - 0.075), (x1 + 0.028, y + 0.055, HT - 0.025), 0.006))
    out.append(block('rail_fb', 'alu', (x1 - 0.06, -hw, BOX_FLOOR), (x1, hw, BOX_FLOOR + 0.12), 0.012, 2))
    # roof: a slightly lighter translucent-look panel line along the middle
    out.append(block('roof', 'alu', (x0 + 0.05, -hw + 0.04, HT - 0.02), (x1 - 0.05, hw - 0.04, HT - 0.005)))
    # rear frame: header, sill, posts
    out.append(block('r_head', 'alu', (x0 - 0.02, -hw, HT - 0.3), (x0 + 0.06, hw, HT), 0.015, 2))
    out.append(block('r_sill', 'alu_dark', (x0 - 0.02, -hw, BOX_FLOOR - 0.02), (x0 + 0.06, hw, BOX_FLOOR + 0.17), 0.015, 2))
    for s in (1, -1):
        out.append(block('r_post', 'alu', (x0 - 0.02, s * hw - 0.12 if s > 0 else -hw, BOX_FLOOR), (x0 + 0.06, hw if s > 0 else -hw + 0.12, HT), 0.015, 2))
    # swing doors with a center gap, seals, hinges, lock rods, cams and handles
    zd0, zd1 = BOX_FLOOR + 0.17, HT - 0.3
    for s in (1, -1):
        ya, yb = (0.008, hw - 0.12) if s > 0 else (-hw + 0.12, -0.008)
        out.append(block('door', 'box_skin', (x0 - 0.035, ya, zd0 + 0.01), (x0 + 0.02, yb, zd1 - 0.01), 0.012, 2, step=0.45))
        for z in (zd0 + 0.25, zd0 + 0.75, zd1 - 0.75, zd1 - 0.25):
            out.append(block('hinge', 'chassis', (x0 - 0.06, s * (hw - 0.17) - 0.07, z - 0.05), (x0 - 0.02, s * (hw - 0.17) + 0.07, z + 0.05), 0.01))
            out.append(cylinder('pin', 'alu', (x0 - 0.055, s * (hw - 0.105), z), 0.016, 0.12, 'Z', 8))
        for yr in (0.22, 0.72):
            y = s * yr
            out.append(tube('rod', 'chrome', [(x0 - 0.06, y, zd0 - 0.04), (x0 - 0.06, y, zd1 + 0.04)], 0.014, 8))
            for z in (zd0 + 0.02, zd1 - 0.02):
                out.append(block('guide', 'chassis', (x0 - 0.07, y - 0.035, z - 0.03), (x0 - 0.03, y + 0.035, z + 0.03), 0.008))
            for z in (zd0 - 0.04, zd1 + 0.04):
                out.append(block('cam', 'alu_dark', (x0 - 0.07, y - 0.03, z - 0.025), (x0 - 0.02, y + 0.03, z + 0.025), 0.008))
            hz = zd0 + 0.55
            out.append(tube('lever', 'chrome', [(x0 - 0.06, y, hz), (x0 - 0.07, y - s * 0.16, hz)], 0.013, 6))
            out.append(block('keeper', 'chassis', (x0 - 0.07, y - s * 0.2 - 0.025, hz - 0.03), (x0 - 0.035, y - s * 0.2 + 0.025, hz + 0.03), 0.008))
        # red-white tape down the rear posts and along the sill
        for i, z in enumerate((BOX_FLOOR + 0.3, BOX_FLOOR + 0.6, HT - 0.55)):
            out.append(block('rtape', 'tape_red' if i % 2 == 0 else 'tape_white', (x0 - 0.026, s * hw - 0.09 if s > 0 else -hw + 0.03, z), (x0 - 0.018, hw - 0.03 if s > 0 else -hw + 0.09, z + 0.28)))
    out.append(block('seal_c', 'seal', (x0 - 0.02, -0.008, zd0), (x0 + 0.0, 0.008, zd1)))
    for i in range(8):
        y = -0.95 + i * 0.27
        out.append(block('stape', 'tape_red' if i % 2 == 0 else 'tape_white', (x0 - 0.026, y, BOX_FLOOR + 0.02), (x0 - 0.018, y + 0.26, BOX_FLOOR + 0.1)))
    # lamps: ID bar (three red) and corner clearance lamps on the header
    for y in (-0.15, 0.0, 0.15):
        h, l = lamp('id', 'tail', (x0 - 0.02, y, HT - 0.14), (0.07, 0.04), 'x-')
        out.append(h)
        lamps.append(l)
    for s in (1, -1):
        h, l = lamp('clr', 'tail', (x0 - 0.02, s * (hw - 0.06), HT - 0.14), (0.07, 0.04), 'x-')
        out.append(h)
        lamps.append(l)
    # crossmembers under the box floor and the long sills (gap over the chassis rails)
    for i in range(12):
        x = x0 + 0.25 + i * (x1 - x0 - 0.45) / 11
        out.append(block('xmem', 'chassis', (x - 0.03, -hw + 0.06, 0.88), (x + 0.03, hw - 0.06, BOX_FLOOR), 0.006))
    for s in (1, -1):
        out.append(block('lsill', 'chassis', (x0 + 0.1, s * 0.46 - 0.06, 0.88), (x1 - 0.1, s * 0.46 + 0.06, BOX_FLOOR), 0.006))
    return out, lamps


def build_chassis():
    out, lamps = [], []
    for s in (1, -1):
        out.append(block('rail', 'chassis', (-3.55, s * 0.42 - 0.04, 0.6), (3.45, s * 0.42 + 0.04, 0.86), 0.01))
        # leaf springs and hangers at both axles
        for ax in (AX, -AX):
            out.append(block('leaf', 'chassis', (ax - 0.6, s * 0.42 - 0.04, 0.52), (ax + 0.6, s * 0.42 + 0.04, 0.6), 0.02, 2))
            out.append(block('hanger', 'chassis', (ax - 0.64, s * 0.42 - 0.03, 0.5), (ax - 0.56, s * 0.42 + 0.03, 0.66), 0.01))
        # mud flaps behind the rear wheels on a steel bracket
        out.append(block('flap', 'tire', (-AX - 0.66, s * 1.0 - 0.17, 0.2), (-AX - 0.63, s * 1.0 + 0.17, 0.86), 0.01))
        out.append(block('flap_br', 'chassis', (-AX - 0.66, s * 0.44, 0.8), (-AX - 0.62, s * 1.0 + 0.15 * s, 0.85)))
        # inner dual tire (static) behind each rear wheel
        t = kit.lathe_obj('dual', ['tire', 'hub'], [(0.3, -0.15, 0), (WR - 0.02, -0.15, 0), (WR, -0.12, 0), (WR, 0.12, 0), (WR - 0.02, 0.15, 0), (0.3, 0.15, 0), (0.3, -0.15, 1)], 32,
                          center=(-AX, s * 0.69, WR))
        out.append(t)
    # axles: front beam, rear housing with differential
    out.append(block('fbeam', 'chassis', (AX - 0.06, -0.9, 0.42), (AX + 0.06, 0.9, 0.52), 0.02, 2))
    out.append(cylinder('rhouse', 'chassis', (-AX, 0, WR), 0.07, 1.7, 'Y', 12))
    out.append(cylinder('diff', 'chassis', (-AX - 0.05, 0, WR), 0.2, 0.3, 'Y', 16, bev=0.05))
    out.append(cylinder('dshaft', 'chassis', (-0.1, 0, 0.55), 0.045, 4.0, 'X', 10))
    # fuel tank (left) on straps, battery and tool box (right), exhaust
    out.append(cylinder('tank', 'alu', (0.05, 0.8, 0.62), 0.26, 1.1, 'X', 24, bev=0.04))
    for dx in (-0.35, 0.45):
        out.append(cylinder('strap', 'chassis', (0.05 + dx, 0.8, 0.62), 0.265, 0.05, 'X', 24))
    out.append(block('tbox', 'chassis', (-0.6, -1.1, 0.42), (0.6, -0.5, 0.86), 0.02, 2))
    out.append(block('tbox_lid', 'alu_dark', (-0.58, -1.105, 0.5), (0.58, -1.09, 0.8), 0.01))
    out.append(cylinder('muffler', 'alu_dark', (1.2, -0.7, 0.55), 0.13, 0.8, 'X', 16, bev=0.03))
    out.append(tube('tail_pipe', 'alu_dark', [(0.8, -0.7, 0.55), (-1.2, -0.9, 0.45), (-1.4, -1.05, 0.45)], 0.04, 8))
    # rear underride guard and the tail lamps on it
    out.append(block('ur_bar', 'chassis', (BOX_BACK - 0.02, -1.12, 0.42), (BOX_BACK + 0.12, 1.12, 0.6), 0.02, 2))
    for s in (1, -1):
        out.append(block('ur_leg', 'chassis', (BOX_BACK + 0.06, s * 0.6 - 0.05, 0.55), (BOX_BACK + 0.2, s * 0.6 + 0.05, 0.9), 0.01))
        for y, m in ((0.98, 'tail'), (0.78, 'amber'), (0.58, 'reverse')):
            h, l = lamp('tl', m, (BOX_BACK - 0.03, s * y, 0.72), (0.16, 0.16), 'x-')
            out.append(h)
            (lamps if m == 'tail' else out).append(l)
        out.append(block('tl_bar', 'chassis', (BOX_BACK - 0.03, s * 0.48, 0.62), (BOX_BACK + 0.1, s * 1.08, 0.64) if s > 0 else (BOX_BACK + 0.1, -0.48, 0.64)))
        out.append(block('refl', 'reflector', (BOX_BACK - 0.035, s * 0.5 - 0.04, 0.45), (BOX_BACK - 0.02, s * 0.5 + 0.04, 0.57), 0.005))
    out.append(block('ur_tape', 'tape_red', (BOX_BACK - 0.028, -0.4, 0.46), (BOX_BACK - 0.018, 0.4, 0.56)))
    return out, lamps


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    cab = build_cab()
    hood = build_hood()
    front, l1 = build_front()
    cabd, glass, cabin, l2 = build_cab_details()
    box, l3 = build_box()
    chassis, l4 = build_chassis()
    lamps = l1 + l2 + l3 + l4
    wheel = kit.commercial_wheel(WR, TW, 0.29, dish=0.09, seg=30)  # hub dome inside the tire width
    body = [cab] + hood + front + cabd + box + chassis
    report = {'id': 'stockman', 'family': 'commercial-truck', 'kit': 'blender-kit v0',
              'tris': {'body': kit.tri_count(body + cabin), 'glass': kit.tri_count(glass), 'lamps': kit.tri_count(lamps), 'wheel': kit.tri_count([wheel])}}
    report['tris']['total'] = sum(report['tris'].values())
    if '--fast' not in sys.argv:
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
        for o in cabin:
            o.hide_render = True
        kit.bake_ao(body + [wheel], samples=int(os.environ.get('AO_SAMPLES', '96')))
        for o in cabin:
            o.hide_render = False
        kit.bake_ao(cabin, samples=32)
        for c in corners:
            bpy.data.objects.remove(c, do_unlink=True)
    if '--out' in sys.argv:
        path = sys.argv[sys.argv.index('--out') + 1]
        kit.export({'body': body + cabin, 'glass': glass, 'lamps': lamps, 'wheel': [wheel]}, path)
        report['lod'] = kit.lod_report(body + cabin)
        with open(os.path.splitext(path)[0] + '.report.json', 'w') as f:
            json.dump(report, f, indent=1)
    print(json.dumps(report))
    if '--studio' in sys.argv:
        for x in (AX, -AX):
            for s in (1, -1):
                c = wheel.copy()
                c.data = wheel.data
                c.location = (x, s * AZ, WR)
                if s > 0:
                    c.rotation_euler = (0, 0, math.pi)
                bpy.context.scene.collection.objects.link(c)
        wheel.hide_render = True
        kit.studio_render(sys.argv[sys.argv.index('--studio') + 1], VIEWS, target=(0, 0, 1.4))


VIEWS = [('f3q', (9.5, -7.0, 2.6)), ('side', (0, -12.5, 1.6)), ('r3q', (-9.5, -7.0, 2.8)), ('front', (12, 0, 1.6)), ('rear', (-12, 0, 1.8))]

if __name__ == '__main__':
    main()
