# Fieldhand, an original full-size crew-cab pickup: a tall flat hood, a wide
# grille with chrome bars, a short cab and a long open bed. The Tidewinder
# reward truck is the same body with a roof light bar and a bed roll bar.
# Built on the Kestrel's kit (scripts/blender/kestrel.py) with its own lines.
# Run: python scripts/blender/fieldhand.py --out build/models/fieldhand.json [--render /tmp/f/f.png]
#      TIDEWINDER=1 python scripts/blender/fieldhand.py --out build/models/tidewinder.json
# Sizes match the game's 'pickup' spec: 5.3 x 2.0 x 1.85 m, wheels at
# x = +-1.6, radius 0.42, width 0.28, wheel centers +-0.86.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp, bump

WILD = os.environ.get('TIDEWINDER') == '1'
LONG = os.environ.get('IRONBARK') == '1'     # the long-bed heavy-duty crew cab ('crewcab', 5.9 m)
TITLE = 'Tidewinder' if WILD else 'Ironbark' if LONG else 'Fieldhand'
k.L2, k.H = (2.95, 1.95) if LONG else (2.65, 1.85 - (0.07 if WILD else 0.0))   # the light bar rides on top
k.AX, k.WR, k.AZ, k.TW = (1.84, 0.41, 0.87, 0.28) if LONG else (1.6, 0.42, 0.86, 0.28)
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.09, 0.09, 0.1) if WILD else (0.42, 0.43, 0.45))
k.MATS['paint'] = ('PAINT', (1.0, 1.0, 1.0))
k.XW, k.XRF, k.XRR, k.XG = 1.05, 0.5, -0.5, -0.6
k.XA, k.XC = 0.92, -0.54
k.GH_BASE, k.GH_ROOF = 0.88, 0.8
k.DEC = 0.3
XB = -0.02
BED = (-0.72, -k.L2 + 0.09)   # bed box, x from front wall to tailgate
RAIL = 1.16                   # bed rail height


def sill(x):
    return 0.5 + 0.06 * smooth(-k.L2 + 0.4, -k.L2, x) + 0.08 * smooth(k.L2 - 0.45, k.L2, x)


def shoulder(x):
    y = lerp(1.1, RAIL, smooth(k.L2 - 0.05, 1.0, x))
    return y + 0.03 * bump(x, k.AX, 0.45) + 0.03 * bump(x, -k.AX, 0.45)


def deck(x):
    y = lerp(1.14, 1.2, smooth(k.L2, k.XW, x) ** 0.3)
    return lerp(y, RAIL + 0.02, smooth(k.XG + 0.02, k.XG - 0.12, x))


def width(x):
    w = 0.96 + 0.05 * bump(x, k.AX, 0.5) + 0.05 * bump(x, -k.AX, 0.5)
    return w - 0.045 * smooth(k.L2 - 0.35, k.L2, x) ** 2 - 0.02 * smooth(-k.L2 + 0.2, -k.L2, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 0.9)
    if x >= k.XRR:
        return k.H
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H, deck(k.XG), t)
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk == 7 and k.XC < x < k.XA and abs(x - XB) > 0.06:
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    return 'paint'


def stations():
    rear = [-k.L2 + 0.07, -k.L2 + 0.2] + [-0.8 - i * (k.L2 - 1.1) / 7 for i in range(7)]
    front = [k.XW + (k.L2 - 0.1 - k.XW) * i / 6 for i in range(1, 7)]
    keys = [-k.L2 * 0.99] + rear + [k.XG, k.XC, k.XRR, -0.3, XB - 0.06, XB + 0.06, 0.25, k.XRF, 0.75, k.XA, k.XW] + front + [k.L2 * 0.99]
    return sorted(keys)


def cut_bed(body):
    """The open bed: a box cut down from the rail into the body behind the cab."""
    import bmesh
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0.5 * (BED[0] + BED[1]), 0, RAIL + 0.6))
    c = bpy.context.active_object
    c.scale = (BED[0] - BED[1], 1.68, 1.2 + 0.0)
    bpy.ops.object.transform_apply(scale=True)
    for v in c.data.vertices:
        if v.co.z < RAIL:
            v.co.z = 0.74          # bed floor height
    mod = body.modifiers.new('bed', 'BOOLEAN')
    mod.operation = 'DIFFERENCE'
    mod.object = c
    mod.solver = 'EXACT'
    mod.material_mode = 'TRANSFER'
    c.data.materials.append(k.get_mat('trim'))
    k.apply_all(body)
    bpy.data.objects.remove(c)


def build_details(body):
    cut_bed(body)
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # a wide grille with heavy chrome bars, lamps at its corners
    parts.append(ps('grille', 'grille', R(0.0, 0.88, 1.0, 0.3, 0.03), body, 'x+', 0.004, 4))
    for v in (0.8, 0.88, 0.96):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.96, 0.035, 0.012), body, 'x+', 0.012))
    for out in both(R(0.76, 0.95, 0.36, 0.08, 0.02)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.76, 0.86, 0.32, 0.03, 0.012)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    for out in both(R(0.72, 0.62, 0.1, 0.06, 0.025)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.007, 2))
    parts.append(bp('bumper', 'gloss_black' if WILD else 'chrome', (k.L2 - 0.02, 0, 0.6), (0.14, 1.9, 0.16), 0.03, 1))
    # tail: tall lamps at the bed corners, a tailgate handle, a step bumper
    for out in both(R(0.88, 0.98, 0.1, 0.3, 0.03)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.007, 2))
    parts.append(ps('handle', 'gloss_black', R(0.0, 1.06, 0.28, 0.05, 0.02), body, 'x-', 0.004))
    parts.append(bp('rear_bumper', 'gloss_black' if WILD else 'chrome', (-k.L2 + 0.03, 0, 0.6), (0.16, 1.9, 0.14), 0.03, 1))
    # the bed's front wall (the shell is hollow, so the cut leaves it open toward the cab)
    parts.append(bp('bed_front', 'trim', (BED[0] - 0.02, 0, 0.5 * (0.74 + RAIL)), (0.04, 1.7, RAIL - 0.74 + 0.02), 0.0, 0))
    # the cab's back wall with its window
    zc = 0.5 * (RAIL + k.H - 0.04)
    parts.append(bp('cab_back', 'paint', (k.XG + 0.01, 0, zc), (0.1, 1.64, k.H - 0.04 - RAIL), 0.03, 1))
    parts.append(bp('backlite', 'glass', (k.XG - 0.045, 0, zc + 0.08), (0.012, 1.2, 0.36), 0.03, 0))
    # side: running boards, door handles, black arch flares on the wild one
    for s in (1, -1):
        parts.append(bp('board', 'trim', (-0.1, s * 0.95, 0.48), (1.6, 0.14, 0.05), 0.012, 0))
        for x in (0.62, -0.32):
            parts.append(ps('handle', 'chrome', R(x, shoulder(x) - 0.1, 0.18, 0.03, 0.012), body, 'y-' if s < 0 else 'y+', 0.007))
        m = bp('mirror', 'gloss_black', (k.XA - 0.05, s * 0.97, shoulder(k.XA) + 0.16), (0.12, 0.14, 0.2), 0.03, 1)
        parts.append(m)
    if WILD:
        # a roof light bar and a roll bar in the bed: the share-a-photo truck
        parts.append(bp('lightbar', 'gloss_black', (0.25, 0, k.H + 0.035), (0.16, 1.5, 0.07), 0.02, 0))
        for i in range(-5, 6):
            parts.append(bp('head', 'head', (0.335, i * 0.13, k.H + 0.035), (0.01, 0.1, 0.05), 0.004, 0))
        for s in (1, -1):
            parts.append(bp('foot', 'gloss_black', (0.25, s * 0.72, k.H - 0.005), (0.1, 0.06, 0.03), 0.01, 0))
            parts.append(bp('hoop', 'gloss_black', (-0.85, s * 0.78, RAIL + 0.28), (0.07, 0.07, 0.6), 0.02, 0))
        parts.append(bp('hoop_top', 'gloss_black', (-0.85, 0, RAIL + 0.56), (0.07, 1.63, 0.07), 0.02, 0))
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (0.1, 0, 0.66), (1.5, 1.7, 0.16), 0.04, 0),
             bp('dash', 'cabin', (0.78, 0, 1.12), (0.36, 1.7, 0.2), 0.06, 1),
             bp('wall', 'cabin', (-0.55, 0, 1.1), (0.06, 1.7, 0.7), 0.02, 0)]
    for row, x in enumerate((0.3, -0.35)):
        for s in (1, -1):
            y = s * 0.42
            parts.append(bp('seat', 'seat', (x, y, 0.82), (0.42, 0.52, 0.14), 0.05, 1))
            c = (x - 0.24, y, 1.14)
            sb = bp('back', 'seat', c, (0.12, 0.5, 0.56), 0.05, 1)
            # box_part bakes its location into the mesh: recline about the seat back's own center
            from mathutils import Matrix, Vector
            sb.data.transform(Matrix.Translation(c) @ Matrix.Rotation(-0.15, 4, 'Y') @ Matrix.Translation(-Vector(c)))
            parts.append(sb)
    for s in (1, -1):
        parts.append(bp('door_in', 'cabin', (0.2, s * 0.86, 0.95), (1.3, 0.05, 0.3), 0.02, 0))
    bpy.ops.mesh.primitive_torus_add(major_radius=0.19, minor_radius=0.02, major_segments=24, minor_segments=6,
                                     location=(0.66, 0.42, 1.3), rotation=(0, math.pi / 2 - 0.45, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.6, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.98), side(XB), side(-0.62),
            ('Z', zb(0.0), (-0.62, 0.98), (0.6, 2), (0, 2)),
            ('X', k.L2 - 0.19, (k.L2 - 0.29, k.L2 - 0.07), (0, 0.82), (1.0, 2)),
            ('Y', 0.82, (k.XW + 0.08, k.L2 - 0.19), (0, 2), (1.0, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.88, 1.06, 0.36, 0.04), 'x+', 0.05, 'chrome')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.76, 0.91, 0.4, 0.18, 0.03)), 'x+', 0.04, 'head_house'))
        out.append((side(R(0.88, 0.98, 0.12, 0.34, 0.03)), 'x-', 0.03, 'tail_lens'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
