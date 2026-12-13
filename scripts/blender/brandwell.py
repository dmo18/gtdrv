# Brandwell, the fire engine: a US-style custom-cab pumper (owner
# 2026-12-11: the cars should look like the real thing, not toys). A tall
# flat-faced cab with a huge split windshield, a chrome grille and bumper,
# a white roof cap, a pump panel, a red locker body with roller doors, a
# hose bed, the roof monitor, a ladder on the rack, a tailboard and chrome
# wheels. Original design: no real make, badge or silhouette.
#
# Faceted plates like the Bulwark (scripts/blender/bulwark.py, whose
# helpers it reuses). The layout follows the game's service kit
# (src/render/servicebody.js), so the light bars, the water jet and the
# monitor stay where the game puts them: cab 3.1 m at the front (rear wall
# at x = 1.4), cab roof 2.9 m, locker body 1.12 to 2.72 m, monitor at
# x = 0.95 on the hose bed.
# Run: python scripts/blender/brandwell.py --out build/models/brandwell.json [--render /tmp/f/f.png]
# Sizes match the 'firetruck' spec: 9.0 x 2.5 x 3.3 m, wheels at x = +-2.5,
# radius 0.52, width 0.4, wheel centers +-1.02.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy, bmesh
from mathutils import Matrix
import kestrel as k
import bulwark as b

TITLE = 'Brandwell'
k.L2, k.H = 4.5, 3.3
k.AX, k.WR, k.AZ, k.TW = 2.5, 0.52, 1.02, 0.4
L2, H, AX, WR, AZ, TW = k.L2, k.H, k.AX, k.WR, k.AZ, k.TW
b.L2, b.H, b.AX, b.WR, b.AZ, b.TW = L2, H, AX, WR, AZ, TW
HW = 1.235
CAB0, ROOF = 1.4, 2.9
Y0, Y1 = 1.12, 2.72
k.MATS['livery'] = ('LIVERY', (0.86, 0.86, 0.84))       # white roof cap and stripe
k.MATS['alloy'] = ('ALLOY', (0.5, 0.51, 0.53))          # roller doors, pump panel, tread plate
k.MATS['rim'] = ('CHROME', (0.6, 0.61, 0.63))           # polished truck wheels
k.MATS['red_lens'] = ('TRIM', (0.45, 0.01, 0.01))       # warning lamps in the grille (lit by the bar)
box, block = b.box, b.block


def build_shell():
    parts = []
    # the cab: tall, flat faced, the front leaning back a little
    cab = block('cab', 'paint', CAB0, L2 - 0.05, HW, HW, 0.55, ROOF, inset=0.04, top_x=(CAB0, L2 - 0.17), bevel=0.07)
    b.arch_cut(cab, WR + 0.08)
    parts.append(cab)
    parts.append(block('roof_cap', 'livery', CAB0 + 0.05, L2 - 0.2, HW - 0.05, HW - 0.05, ROOF - 0.02, ROOF + 0.05, inset=0.03, bevel=0.03, sub=1))
    # the locker body, its lower skirt (rear arch cut), the pump panel between
    body = block('body', 'paint', -L2 + 0.05, CAB0 - 0.42, HW - 0.01, HW - 0.01, Y0, Y1, inset=0.0, bevel=0.03)
    parts.append(body)
    skirt = block('skirt', 'paint', -L2 + 0.05, CAB0 - 0.42, HW - 0.02, HW - 0.02, 0.62, Y0 + 0.02, bevel=0.02)
    b.arch_cut(skirt, WR + 0.08)
    parts.append(skirt)
    parts.append(block('pump', 'alloy', CAB0 - 0.44, CAB0, HW - 0.04, HW - 0.04, 0.62, Y1 - 0.1, bevel=0.02, sub=1))
    parts.append(block('frame', 'trim', -L2 + 0.3, L2 - 0.3, 0.55, 0.55, 0.42, 0.66, bevel=0.0, sub=0))
    return parts


def front_x(z):
    t = (z - 0.55) / (ROOF - 0.55)
    return L2 - 0.05 - 0.12 * t


def build_details():
    parts, glass, lamps = [], [], []
    # windshield: two big panes, a center post, a black surround
    for s in (1, -1):
        ya, yb = (0.05, 1.1) if s > 0 else (-1.1, -0.05)
        za, zb = 1.82, 2.74
        pts = lambda lift, y0, y1, z0, z1: [(front_x(z0) + lift, y0, z0), (front_x(z0) + lift, y1, z0),
                                            (front_x(z1) + lift, y1, z1), (front_x(z1) + lift, y0, z1)]
        parts.append(b.quad('ws_frame', 'gloss_black', pts(0.006, ya - 0.04, yb + 0.04, za - 0.04, zb + 0.04), (1, 0, 0.05)))
        glass.append(b.quad('ws', 'glass', pts(0.014, ya, yb, za, zb), (1, 0, 0.05)))
    # grille, bumper, lamps, horns
    parts.append(box('grille_frame', 'chrome', (L2 - 0.02, 0, 1.28), (0.05, 1.5, 0.78), 0.015))
    parts.append(box('grille', 'grille', (L2 - 0.005, 0, 1.28), (0.04, 1.36, 0.66), 0.01))
    for i in range(6):
        parts.append(box('bar', 'chrome', (L2 + 0.01, 0, 1.0 + i * 0.11), (0.03, 1.34, 0.025), 0.004))
    parts.append(box('badge_bar', 'chrome', (L2 + 0.015, 0, 1.68), (0.03, 0.6, 0.06), 0.006))
    for s in (1, -1):
        for dy in (0.0, 0.2):
            lamps.append(box('head', 'head', (L2 - 0.0, s * (0.95 + dy * 0.5) - s * 0.05, 1.08), (0.03, 0.16, 0.12), 0.01))
        parts.append(box('lamp_bezel', 'chrome', (L2 - 0.02, s * 0.99, 1.08), (0.03, 0.44, 0.18), 0.01))
        parts.append(box('warn', 'red_lens', (L2 + 0.0, s * 0.99, 1.34), (0.03, 0.36, 0.1), 0.008))
        lamps.append(box('turn', 'head', (L2 + 0.0, s * 0.99, 1.5), (0.03, 0.3, 0.06), 0.006))
        parts.append(b.cyl('horn', 'chrome', (L2 - 0.1, s * 0.62, 0.6), 0.07, 0.3, 'X', 12))
    parts.append(box('bumper', 'chrome', (L2 - 0.06, 0, 0.55), (0.14, 2.42, 0.28), 0.03, 1))
    parts.append(box('bumper_top', 'alloy', (L2 - 0.12, 0, 0.7), (0.26, 2.3, 0.02), 0.0))
    # cab sides: big door windows, crew windows, shut lines, chrome handles, steps, mirrors, stripe
    for s in (1, -1):
        for (xa, xb) in ((3.25, 4.15), (1.6, 2.85)):
            y = s * (HW + 0.005)
            parts.append(b.quad('win_frame', 'gloss_black', [(xa - 0.04, y, 1.84), (xb + 0.04, y, 1.84), (xb + 0.04, y, 2.74), (xa - 0.04, y, 2.74)], (0, s, 0)))
            y = s * (HW + 0.012)
            glass.append(b.quad('win', 'glass', [(xa, y, 1.88), (xb, y, 1.88), (xb, y, 2.7), (xa, y, 2.7)], (0, s, 0)))
        for x in (4.25, 3.15, 2.95, 1.5):
            y = s * (HW + 0.006)
            parts.append(b.quad('shut', 'gap', [(x - 0.008, y, 0.62), (x + 0.008, y, 0.62), (x + 0.008, y, 2.78), (x - 0.008, y, 2.78)], (0, s, 0)))
        for x in (3.3, 1.7):
            parts.append(box('handle', 'chrome', (x, s * (HW + 0.02), 1.65), (0.04, 0.03, 0.3), 0.006))
        for z in (0.5, 0.9):
            parts.append(box('step', 'alloy', (3.7, s * (HW + 0.02), z), (0.7, 0.18, 0.04), 0.006))
            parts.append(box('step', 'alloy', (2.2, s * (HW + 0.02), z), (0.9, 0.18, 0.04), 0.006))
        parts.append(box('mirror_arm', 'chrome', (4.2, s * (HW + 0.12), 2.2), (0.04, 0.26, 0.04), 0.004))
        parts.append(box('mirror', 'gloss_black', (4.2, s * (HW + 0.27), 2.05), (0.08, 0.12, 0.5), 0.02))
        y = s * (HW + 0.006)
        parts.append(b.quad('stripe', 'livery', [(-L2 + 0.06, y, 0.95), (L2 - 0.08, y, 0.95), (L2 - 0.08, y, 1.07), (-L2 + 0.06, y, 1.07)], (0, s, 0)))
        parts.append(b.quad('stripe2', 'chrome', [(-L2 + 0.06, y * 1.001, 1.08), (L2 - 0.08, y * 1.001, 1.08), (L2 - 0.08, y * 1.001, 1.1), (-L2 + 0.06, y * 1.001, 1.1)], (0, s, 0)))
        # roller-door lockers along the body
        yl = s * (HW + 0.004)
        for (l0, l1, z0) in ((-4.3, -3.25, Y0 + 0.12), (-3.1, -1.9, 1.62), (-1.75, -0.75, Y0 + 0.12), (-0.6, 0.85, Y0 + 0.12)):
            parts.append(b.quad('door', 'alloy', [(l0, yl, z0), (l1, yl, z0), (l1, yl, Y1 - 0.1), (l0, yl, Y1 - 0.1)], (0, s, 0)))
            n = int((Y1 - 0.1 - z0) / 0.13)
            for kk in range(1, n + 1):
                z = z0 + kk * (Y1 - 0.1 - z0) / (n + 1)
                parts.append(b.quad('rib', 'trim', [(l0, yl * 1.002, z - 0.006), (l1, yl * 1.002, z - 0.006), (l1, yl * 1.002, z + 0.006), (l0, yl * 1.002, z + 0.006)], (0, s, 0)))
            parts.append(box('lbar', 'chrome', ((l0 + l1) / 2, s * (HW + 0.02), z0 + 0.1), (l1 - l0 - 0.2, 0.025, 0.04), 0.006))
        # pump panel gauges and valves
        for i in range(4):
            parts.append(b.cyl('gauge', 'gloss_black', (CAB0 - 0.22, s * (HW - 0.02), 1.6 + i * 0.22), 0.06, 0.03, 'Y', 10))
        for i in range(2):
            parts.append(b.cyl('valve', 'chrome', (CAB0 - 0.22, s * (HW + 0.02), 0.95 + i * 0.25), 0.07, 0.1, 'Y', 10))
        # tail lamps and the rear wall's grab rails
        lamps.append(box('tail', 'tail', (-L2 - 0.012, s * 1.0, 0.85), (0.03, 0.2, 0.2), 0.008))
        lamps.append(box('tail', 'tail', (-L2 - 0.012, s * 1.0, 1.1), (0.03, 0.2, 0.14), 0.008))
        parts.append(box('grab_r', 'chrome', (-L2 + 0.02, s * (HW - 0.12), 1.8), (0.04, 0.04, 1.3), 0.006))
    # top: hose bed, tread plate, the monitor, the ladder on its rack
    parts.append(block('hose_bed', 'gloss_black', -2.4, CAB0 - 0.45, 0.85, 0.85, Y1, Y1 + 0.12, bevel=0.01, sub=0))
    parts.append(block('tread', 'alloy', -L2 + 0.1, -2.45, 1.15, 1.15, Y1, Y1 + 0.03, bevel=0.0, sub=0))
    parts.append(b.cyl('monitor_post', 'alloy', (CAB0 - 0.45, 0, Y1 + 0.22), 0.09, 0.45, 'Z', 12))
    parts.append(b.cyl('monitor', 'livery', (CAB0 - 0.15, 0, Y1 + 0.44), 0.07, 0.6, 'X', 12))
    parts.append(b.cyl('nozzle', 'chrome', (CAB0 + 0.2, 0, Y1 + 0.44), 0.05, 0.14, 'X', 10))
    lx0, lx1, ly = -L2 + 0.15, CAB0 + 1.4, H - 0.04
    for s in (1, -1):
        parts.append(box('ladder_rail', 'chrome', ((lx0 + lx1) / 2, s * 0.42, ly), (lx1 - lx0, 0.06, 0.09), 0.006))
        for bx in (-L2 + 0.4, CAB0 - 0.3):
            parts.append(box('bracket', 'trim', (bx, s * 0.42, (ly + Y1) / 2), (0.08, 0.08, ly - Y1 + 0.05), 0.0))
        parts.append(box('bracket', 'trim', (CAB0 + 1.2, s * 0.42, (ly + ROOF) / 2), (0.08, 0.08, ly - ROOF + 0.05), 0.0))
    for kk in range(19):
        x = lx0 + 0.1 + (lx1 - lx0 - 0.2) * kk / 18
        parts.append(box('rung', 'chrome', (x, 0, ly), (0.04, 0.8, 0.035), 0.0))
    # rear: wall, tailboard, hose reel
    parts.append(block('rear_wall', 'alloy', -L2 - 0.0, -L2 + 0.06, HW - 0.02, HW - 0.02, 0.62, Y1, bevel=0.0, sub=1))
    parts.append(box('tailboard', 'alloy', (-L2 + 0.12, 0, 0.6), (0.28, 2.4, 0.06), 0.006))
    parts.append(b.cyl('reel', 'trim', (-L2 + 0.1, 0, 1.9), 0.2, 1.1, 'Y', 16))
    return parts, glass, lamps


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (2.9, 0, 1.1), (2.9, 2.3, 0.1), 0.0, 0),
             bp('dash', 'cabin', (4.1, 0, 1.75), (0.4, 2.3, 0.3), 0.04, 0),
             bp('wall', 'cabin', (CAB0 + 0.1, 0, 1.9), (0.08, 2.3, 1.8), 0.0, 0)]
    for s in (1, -1):
        parts.append(bp('seat', 'seat', (3.6, s * 0.55, 1.4), (0.5, 0.5, 0.14), 0.04, 0))
        parts.append(bp('back', 'seat', (3.3, s * 0.55, 1.8), (0.12, 0.5, 0.7), 0.04, 0))
        parts.append(bp('crew', 'seat', (1.85, s * 0.55, 1.75), (0.12, 0.5, 0.8), 0.04, 0))
    return parts


def build_wheel():
    """A truck wheel: a road tire, a polished dish with hand holes and a hub cone. Outer face toward -Y."""
    me = bpy.data.meshes.new('wheel')
    k.mat_slots(me, ['tire', 'rim', 'bolt', 'tire_hi', 'trim'])
    bm = bmesh.new()
    h = TW / 2
    rr = 0.3
    SEG = 28
    prof = [(rr - 0.005, -h + 0.03), (rr + 0.03, -h + 0.005)]
    for i in range(7):
        t = i / 6
        a = math.pi * t
        prof.append((rr + 0.04 + (WR - rr - 0.04) * (0.55 + 0.45 * math.sin(a)) ** 0.3, -h + TW * (0.5 - 0.5 * math.cos(a))))
    prof += [(rr + 0.03, h - 0.005), (rr - 0.005, h - 0.03)]
    rings = k.lathe(bm, prof, SEG, 0)
    for j in range(len(prof)):
        if prof[j][0] > WR - 0.01:
            for i in range(SEG):
                for f in rings[j][i].link_faces:
                    if i % 2 == 0:
                        f.material_index = 3
    # the polished dish, deep toward the hub
    k.lathe(bm, [(rr, -h + 0.03), (rr - 0.01, -h + 0.05), (0.2, -h + 0.07), (0.13, -h + 0.12), (0.0, -h + 0.13)], SEG, 1)
    k.lathe(bm, [(0.0, -h + 0.02), (0.06, -h + 0.04), (0.11, -h + 0.11), (0.11, -h + 0.13)], 16, 1)
    for i in range(10):
        a = 2 * math.pi * i / 10
        bmesh.ops.create_cone(bm, cap_ends=True, segments=6, radius1=0.016, radius2=0.012, depth=0.03,
                              matrix=Matrix.Translation((0.15 * math.cos(a), -h + 0.1, 0.15 * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    for i in range(5):
        a = 2 * math.pi * i / 5 + 0.3
        bmesh.ops.create_cone(bm, cap_ends=True, segments=8, radius1=0.045, radius2=0.045, depth=0.004,
                              matrix=Matrix.Translation((0.245 * math.cos(a), -h + 0.06, 0.245 * math.sin(a))) @ Matrix.Rotation(math.pi / 2, 4, 'X'))
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        c = p.center
        r = math.hypot(c.x, c.z)
        if p.material_index == 0 and r < rr - 0.002:
            p.material_index = 2 if r < 0.2 else 4
        p.use_smooth = True
    return k.new_obj('wheel', me)


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shell = build_shell()
    details, glass, lamps = build_details()
    details = [d for d in details if d is not None]
    cabin = build_cabin()
    wheel = build_wheel()
    k.place_wheels(wheel)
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
