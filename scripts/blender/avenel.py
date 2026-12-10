# Avenel, an original midsize sedan: a calm three-box shape with a wide
# chrome grille joined to slim lamps, a chrome belt and wide tail lamps.
# Built on the Kestrel's kit (scripts/blender/kestrel.py), Marlow's lines stretched.
# Run: python scripts/blender/avenel.py --out build/models/avenel.json [--render /tmp/a/a.png]
# Sizes match the game's 'midsize' spec: 4.9 x 1.86 x 1.45 m, wheels at
# x = +-1.415, radius 0.345.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

TITLE = 'Avenel'
k.L2, k.H = 2.45, 1.45
k.AX, k.WR, k.AZ, k.TW = 1.415, 0.345, 0.8, 0.23
k.SPOKES = 6
k.MATS['rim'] = ('ALLOY', (0.45, 0.46, 0.48))
k.XW, k.XRF, k.XRR, k.XG = 0.95, 0.15, -0.85, -1.6
k.XA, k.XC = 0.83, -1.38
k.GH_BASE, k.GH_ROOF = 0.68, 0.52
k.DEC = 0.45
XB = -0.3           # B pillar


def sill(x):
    return 0.2 + 0.05 * smooth(-2.05, -2.45, x) + 0.06 * smooth(2.05, 2.45, x)


def shoulder(x):
    # a crisp beltline rising gently to the tail
    return lerp(0.68, 0.86, smooth(2.3, -2.0, x) ** 0.8) + 0.012 * math.exp(-((x + k.AX) / 0.45) ** 2)


def deck(x):
    # a short smooth hood, a fastback falling to a short tail
    y = lerp(0.72, 0.9, smooth(2.45, k.XW, x) ** 0.55)
    return lerp(y, 0.95, smooth(k.XG + 0.1, -1.85, x)) - 0.02 * smooth(-2.25, -2.45, x)


def width(x):
    w = 0.83 + 0.025 * math.exp(-((x - k.AX) / 0.6) ** 2) + 0.035 * math.exp(-((x + k.AX) / 0.6) ** 2)
    return w - 0.07 * smooth(1.95, 2.45, x) ** 2 - 0.05 * smooth(-2.05, -2.45, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 1.1)
    if x >= k.XRR:
        return k.H - 0.012 * ((x - 0.5 * (k.XRF + k.XRR)) / (k.XRF - k.XRR)) ** 2 * 4
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.012, deck(k.XG), t ** 1.3)
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk == 7 and k.XC < x < k.XA and not (XB - 0.06 < x < XB + 0.06):
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    if kk >= 9 and k.XG + 0.03 < x < k.XRR:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.22, -2.1, -1.95, k.XG, -1.58, k.XC, -1.2, -1.0, k.XRR, -0.5, XB - 0.06, XB + 0.06,
            -0.1, k.XRF, 0.35, 0.6, k.XA, k.XW, 1.1, 1.3, 1.5, 1.7, 1.9, 2.05, 2.2, k.L2 * 0.99]
    return sorted(keys)


def build_details(body):
    parts = []
    R, ps, bp = k.rounded, k.project_shape, k.box_part

    def both(pts):
        return [[(s * u, v) for (u, v) in pts][::1 if s > 0 else -1] for s in (1, -1)]
    # nose: a wide chrome-barred grille joined to slim lamps
    parts.append(ps('grille', 'grille', R(0.0, 0.6, 0.86, 0.16, 0.03), body, 'x+', 0.004, 3))
    for v in (0.56, 0.6, 0.64):
        parts.append(ps('bar', 'chrome', R(0.0, v, 0.82, 0.012, 0.005), body, 'x+', 0.01))
    for out in both(R(0.64, 0.61, 0.24, 0.08, 0.025)):
        parts.append(ps('head', 'head', out, body, 'x+', 0.008, 2))
    parts.append(ps('intake', 'grille', R(0.0, 0.33, 0.9, 0.08, 0.03), body, 'x+', 0.004, 3))
    # tail: wide lamps at the corners joined by a chrome strip
    for out in both(R(0.6, 0.8, 0.4, 0.1, 0.03)):
        parts.append(ps('tail', 'tail', out, body, 'x-', 0.008, 2))
    parts.append(ps('strip', 'chrome', R(0.0, 0.8, 0.8, 0.02, 0.008), body, 'x-', 0.005))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.5, 0.52, 0.13, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.27, 1.2, 0.1, 0.03), body, 'x-', 0.004))
    # flush handles and black mirror caps
    for ax in ('y-', 'y+'):
        for x in (0.3, -0.85):
            parts.append(ps('handle', 'gloss_black', R(x, shoulder(x) - 0.07, 0.15, 0.02, 0.008), body, ax, 0.004))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.085, location=(k.XA - 0.1, s * 0.82, shoulder(k.XA) + 0.09))
        m = bpy.context.active_object
        m.scale = (0.85, 0.8, 0.5)
        m.data.materials.append(k.get_mat('gloss_black'))
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.3, 0, 0.34), (2.8, 1.45, 0.16), 0.04, 0),
             bp('shelf', 'cabin', (-1.5, 0, 0.86), (0.3, 1.3, 0.05), 0.02, 0),
             bp('dash', 'cabin', (0.7, 0, 0.8), (0.36, 1.4, 0.14), 0.05, 1)]
    for s in (1, -1):
        y = s * 0.36
        parts.append(bp('seat', 'seat', (0.15, y, 0.5), (0.5, 0.46, 0.13), 0.05, 1))
        sb = bp('back', 'seat', (-0.15, y, 0.82), (0.13, 0.44, 0.62), 0.05, 1)
        sb.rotation_euler = (0, -0.25, 0)
        parts.append(sb)
        parts.append(bp('door_in', 'cabin', (-0.3, s * 0.72, 0.66), (2.0, 0.05, 0.3), 0.02, 0))
    parts.append(bp('rear_seat', 'seat', (-0.95, 0, 0.5), (0.46, 1.2, 0.13), 0.05, 1))
    rb = bp('rear_back', 'seat', (-1.22, 0, 0.8), (0.13, 1.2, 0.56), 0.05, 1)
    rb.rotation_euler = (0, -0.3, 0)
    parts.append(rb)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.17, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.58, 0.36, 0.92), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    """Shut lines: two doors a side, the hood and the trunk lid."""
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.5, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.9), side(XB), side(-1.25),
            ('Z', zb(0.0), (-1.25, 0.9), (0.5, 2), (0, 2)),
            ('X', 2.3, (2.2, 2.4), (0, 0.6), (0.6, 2)),
            ('Y', 0.6, (k.XW + 0.06, 2.3), (0, 2), (0.6, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.6, 0.9, 0.2, 0.04), 'x+', 0.04, 'chrome')]
    for sgn in (1, -1):
        out.append(([(sgn * u, v) for (u, v) in R(0.6, 0.8, 0.44, 0.14, 0.04)][::1 if sgn > 0 else -1], 'x-', 0.03, 'tail_lens'))
    return out


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
