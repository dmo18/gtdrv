# Full-size cargo van on the construction kit (prototype for the 'van' spec,
# the Cartway). An original contemporary design: a short sloped hood under a
# big raked windshield, a tall slab-sided cargo body with a sliding curb-side
# door and its track, twin rear doors with hinges and windows, black wheel-arch
# flares and lower cladding, roof ribs, upright tail lamps on the rear
# pillars and steel commercial wheels. No real make, badge or silhouette.
#
#   python scripts/blender-kit/van.py --out build/blender-kit/cartway.json [--fast] [--studio /tmp/v/v.png]
# Spec 'van': 5.95 x 2.03 x 2.1 m, wheelbase 3.3 (axles x = +-1.65), wheel
# radius 0.38, width 0.26, wheel centers +-0.895. Curb side is Blender -Y
# (game +z), where the sliding door goes.
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kit
from kit import block, prism, cylinder, tube, lamp, groove, cut

L2, HT = 2.975, 2.1
AX, WR, AZ, TW = 1.65, 0.38, 0.895, 0.26
HW = 1.0
WS_B, WS_T = (2.18, 1.17), (1.48, 1.93)   # windshield base and top (x, z)
SILL = 0.43


def smooth(a, b, t):
    t = max(0.0, min(1.0, (t - a) / (b - a)))
    return t * t * (3 - 2 * t)


def taper(x, z):
    return 0.07 * smooth(1.15, 2.1, z) + 0.06 * smooth(1.9, 2.95, x) * smooth(0.6, 1.2, z)


def ws_x(z):
    """x of the windshield plane at height z."""
    return WS_B[0] + (z - WS_B[1]) * (WS_T[0] - WS_B[0]) / (WS_T[1] - WS_B[1])


def build_shell():
    prof = [(-2.95, SILL), (2.86, SILL), (2.96, 0.62), (2.95, 0.9), (2.82, 1.04), (WS_B[0] + 0.04, WS_B[1] - 0.02),
            WS_B, WS_T, (1.36, 2.06), (1.2, HT), (-2.86, HT), (-2.95, 2.02)]
    sh = prism('shell', 'paint', prof, -HW, HW, taper, bev=0.06, seg=3, step=0.3)
    # glass openings go through (the cabin shows behind them)
    w = prism('win', 'cabin', [(0.98, 1.2), (ws_x(1.2) - 0.1, 1.2), (ws_x(1.86) - 0.1, 1.86), (0.98, 1.86)], -2, 2, bev=0.04, seg=2)
    cut(sh, w)
    wc = prism('wsc', 'cabin', [(1.0, 1.22), (2.6, 1.22), (2.6, 1.9), (1.0, 1.9)], -HW + 0.13, HW - 0.13, bev=0.05, seg=2)
    for v in wc.data.vertices:
        if v.co.x > 2.0:
            v.co.x = ws_x(v.co.z) + 0.3
    cut(sh, wc)
    # rear door windows
    for s in (1, -1):
        cut(sh, block('rwin', 'cabin', (-3.2, s * 0.08 if s > 0 else -0.86, 1.32), (-2.7, 0.86 if s > 0 else -0.08, 1.86), 0.05, 2))
    # wheel arches
    for x in (AX, -AX):
        cut(sh, cylinder('arch', 'black', (x, 0, WR), 0.46, 3.0, 'Y', 40))
    # shut lines: front doors both sides, sliding door and its track (curb side, -Y), rear doors
    for s in (1, -1):
        y0, y1 = (HW - 0.06, HW + 0.1) if s > 0 else (-HW - 0.1, -HW + 0.06)
        groove(sh, 'seal', (0.93, y0, SILL + 0.06), (0.937, y1, 2.0))
        groove(sh, 'seal', (0.94, y0, SILL + 0.06), (2.02, y1, SILL + 0.067))
        groove(sh, 'seal', (0.94, y0, 1.995), (1.36, y1, 2.002))
        # A-pillar line: a narrow cutter along the windshield edge
        c = prism('apl', 'seal', [(ws_x(SILL + 0.6) + 0.02, SILL + 0.06), (ws_x(SILL + 0.6) + 0.027, SILL + 0.06), (ws_x(1.99) + 0.027, 1.99), (ws_x(1.99) + 0.02, 1.99)], y0, y1)
        cut(sh, c)
    ys0, ys1 = -HW - 0.1, -HW + 0.06
    groove(sh, 'seal', (-0.45, ys0, SILL + 0.06), (-0.443, ys1, 1.96))
    groove(sh, 'seal', (-0.45, ys0, 1.955), (0.92, ys1, 1.962))
    groove(sh, 'seal', (-0.45, ys0, SILL + 0.06), (0.92, ys1, SILL + 0.067))
    groove(sh, 'seal', (-2.6, ys0, 1.58), (-0.45, ys1, 1.61))          # sliding door track
    groove(sh, 'seal', (-3.1, -0.004, SILL + 0.08), (-2.9, 0.004, 2.0))  # rear door split
    return sh


def build_details():
    out, lamps = [], []
    # black lower cladding and wheel-arch flares
    for s in (1, -1):
        y = s * HW
        out.append(block('clad', 'black', (-2.9, y - 0.03 if s > 0 else y - 0.012, SILL - 0.02), (2.7, y + 0.012 if s > 0 else y + 0.03, SILL + 0.14), 0.015, 2))
        for x in (AX, -AX):
            fl = cylinder('flare', 'black', (x, s * (HW - 0.02), WR), 0.52, 0.09, 'Y', 40)
            cut(fl, cylinder('fl_in', 'black', (x, s * (HW - 0.02), WR), 0.455, 0.3, 'Y', 40))
            cut(fl, block('fl_low', 'black', (x - 0.7, s * HW - 0.3, -0.5), (x + 0.7, s * HW + 0.3, WR - 0.08)))
            out.append(fl)
        # side markers, door handles, mirror
        h, l = lamp('smk', 'amber', (2.45, s * (HW - 0.005), 0.78), (0.08, 0.04), 'y+' if s > 0 else 'y-')
        out += [h, l]
        out.append(block('handle', 'black', (1.45, y - 0.02 if s > 0 else y - 0.03, 1.08), (1.65, y + 0.03 if s > 0 else y + 0.02, 1.13), 0.012))
        mx, mz = ws_x(1.25) - 0.06, 1.38
        out.append(block('m_arm', 'black', (mx - 0.06, s * (HW - 0.02) - 0.03, mz - 0.03), (mx + 0.06, s * (HW + 0.1) + 0.03 * s, mz + 0.03), 0.01))
        mh = block('m_head', 'black', (mx - 0.08, s * (HW + 0.14) - 0.1, mz - 0.18), (mx + 0.02, s * (HW + 0.14) + 0.1, mz + 0.16), 0.03, 3)
        out.append(mh)
        out.append(block('m_gl', 'mirror_glass', (mx - 0.088, s * (HW + 0.14) - 0.085, mz - 0.03), (mx - 0.08, s * (HW + 0.14) + 0.085, mz + 0.14)))
        out.append(block('m_gl2', 'mirror_glass', (mx - 0.088, s * (HW + 0.14) - 0.085, mz - 0.16), (mx - 0.08, s * (HW + 0.14) + 0.085, mz - 0.05)))
        # upright tail lamps on the rear pillars, reflector below
        h, l = lamp('tail', 'tail', (-2.955, s * 0.93, 1.05), (0.12, 0.55), 'x-', bev=0.02)
        out.append(h)
        lamps.append(l)
        h, l = lamp('turn_r', 'amber', (-2.955, s * 0.93, 0.7), (0.12, 0.12), 'x-')
        out += [h, l]
        # rear door hinges (two per door, on the outer edges) and handles
        for z in (0.75, 1.75):
            out.append(block('hinge', 'black', (-3.0, s * 0.83 - 0.05, z - 0.06), (-2.94, s * 0.83 + 0.05, z + 0.06), 0.01))
    out.append(block('rhandle', 'black', (-2.99, -0.26, 1.08), (-2.94, -0.06, 1.13), 0.012))
    # roof ribs and a high brake lamp
    for i in range(9):
        x = -2.6 + i * 0.44
        out.append(block('rib', 'paint', (x - 0.03, -HW + 0.14, HT - 0.01), (x + 0.03, HW - 0.14, HT + 0.02), 0.012))
    h, l = lamp('hmsl', 'tail', (-2.96, 0, 1.99), (0.3, 0.04), 'x-')
    out.append(h)
    lamps.append(l)
    # front: grille, headlamps, bumper with fog lamps and a plate
    groove_box = block('grille', 'grille', (2.9, -0.56, 0.64), (2.975, 0.56, 0.86), 0.02, 2)
    out.append(groove_box)
    for i in range(3):
        z = 0.68 + i * 0.065
        out.append(block('gbar', 'chrome', (2.955, -0.54, z), (2.985, 0.54, z + 0.02), 0.006))
    for s in (1, -1):
        # headlamp cluster: a wide lens in the fascia corner, wrapping onto the side
        hb, hl = lamp('head', 'head', (2.958, s * 0.71, 0.84), (0.4, 0.13), 'x+', 'head_house', bev=0.025)
        out.append(hb)
        lamps.append(hl)
        hb, hl = lamp('head_w', 'head', (2.82, s * (HW - 0.065), 0.84), (0.16, 0.11), 'y+' if s > 0 else 'y-', 'head_house', bev=0.02)
        out.append(hb)
        lamps.append(hl)
        h, l = lamp('drl', 'amber', (2.962, s * 0.86, 0.75), (0.12, 0.035), 'x+')
        out += [h, l]
        h, l = lamp('fog', 'head', (2.985, s * 0.72, 0.42), (0.12, 0.06), 'x+')
        out.append(h)
        lamps.append(l)
    out.append(block('fbump', 'black', (2.75, -HW + 0.02, 0.28), (2.99, HW - 0.02, 0.56), 0.04, 3))
    out.append(block('plate', 'livery', (2.99, -0.2, 0.34), (3.0, 0.2, 0.44)))
    out.append(block('rbump', 'black', (-3.0, -HW + 0.02, 0.3), (-2.8, HW - 0.02, 0.52), 0.03, 3))
    out.append(block('rstep', 'alu_dark', (-3.04, -0.45, 0.46), (-2.9, 0.45, 0.5), 0.01))
    out.append(block('rplate', 'livery', (-2.96, -0.2, 0.72), (-2.95, 0.2, 0.82)))
    # underbody: floor pan, fuel tank, exhaust, rear axle
    out.append(block('pan', 'chassis', (-2.7, -0.85, 0.22), (2.6, 0.85, SILL + 0.02), 0.02))
    out.append(block('tank', 'chassis', (-1.2, 0.15, 0.18), (-0.2, 0.75, 0.28), 0.04, 2))
    out.append(tube('exh', 'alu_dark', [(1.0, -0.3, 0.2), (-2.6, -0.35, 0.2), (-2.95, -0.4, 0.22)], 0.035, 8))
    out.append(cylinder('raxle', 'chassis', (-AX, 0, WR), 0.06, 1.5, 'Y', 12))
    return out, lamps


def build_glass_cabin():
    glass = []

    def pane(pts):
        me = bpy.data.meshes.new('g')
        me.from_pydata(pts, [], [tuple(range(len(pts)))])
        return kit._finish(kit.new_obj('g', me), 'glass')
    w = HW - 0.13
    zb, zt = 1.22, 1.9
    glass.append(pane([(ws_x(zb) - 0.012, -w, zb), (ws_x(zb) - 0.012, w, zb), (ws_x(zt) - 0.012, w - 0.06, zt), (ws_x(zt) - 0.012, -w + 0.06, zt)]))
    for s in (1, -1):
        def yy(x, z):
            return s * (HW - taper(x, z) - 0.012)
        pts = [(0.98, yy(0.98, 1.21), 1.21), (ws_x(1.21) - 0.1, yy(ws_x(1.21) - 0.1, 1.21), 1.21), (ws_x(1.85) - 0.1, yy(ws_x(1.85) - 0.1, 1.85), 1.85), (0.98, yy(0.98, 1.85), 1.85)]
        glass.append(pane(pts if s > 0 else pts[::-1]))
        ya, yb = (0.08, 0.86) if s > 0 else (-0.86, -0.08)
        pts = [(-2.938, yb, 1.32), (-2.938, ya, 1.32), (-2.938, ya, 1.86), (-2.938, yb, 1.86)]
        glass.append(pane(pts if s > 0 else pts[::-1]))
    cabin = [block('dash', 'dash', (1.85, -0.92, 0.95), (2.25, 0.92, 1.22), 0.05, 2),
             block('bulk', 'cabin', (0.62, -0.95, SILL), (0.68, 0.95, 2.0)),
             block('cfloor', 'cabin', (-2.9, -0.95, SILL + 0.1), (0.62, 0.95, SILL + 0.12))]
    for s in (1, -1):
        cabin.append(block('seat', 'seat', (1.0, s * 0.5 - 0.25, 0.78), (1.45, s * 0.5 + 0.25, 0.92), 0.05, 2))
        cabin.append(block('back', 'seat', (0.86, s * 0.5 - 0.24, 0.9), (0.98, s * 0.5 + 0.24, 1.6), 0.05, 2))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.02, major_segments=24, minor_segments=6,
                                     location=(1.8, 0.5, 1.22), rotation=(0, math.pi / 2 - 0.6, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(kit.get_mat('black'))
    cabin.append(sw)
    return glass, cabin


def main():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    shell = build_shell()
    det, lamps = build_details()
    glass, cabin = build_glass_cabin()
    wheel = kit.commercial_wheel(WR, TW, 0.235, holes=6, studs=6, dish=0.035)
    body = [shell] + det
    report = {'id': 'cartway', 'family': 'commercial-van', 'kit': 'blender-kit v0',
              'tris': {'body': kit.tri_count(body + cabin), 'glass': kit.tri_count(glass), 'lamps': kit.tri_count(lamps), 'wheel': kit.tri_count([wheel])}}
    report['tris']['total'] = sum(report['tris'].values())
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
    if '--fast' not in sys.argv:
        for o in cabin:
            o.hide_render = True
        kit.bake_ao(body + [wheel], samples=int(os.environ.get('AO_SAMPLES', '96')))
        for o in cabin:
            o.hide_render = False
        kit.bake_ao(cabin, samples=32)
    if '--out' in sys.argv:
        path = sys.argv[sys.argv.index('--out') + 1]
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
                          [('f3q', (7.5, -5.6, 2.0)), ('r3q', (-7.5, -5.6, 2.1)), ('side', (0, -10, 1.3)), ('front', (10, 0, 1.4))], target=(0, 0, 1.0))


if __name__ == '__main__':
    main()
