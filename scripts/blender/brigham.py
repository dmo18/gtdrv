# Brigham, the start car: an original four-door sedan with a long hood, a
# notchback trunk and a chrome-framed grille, built on the Kestrel's kit
# (scripts/blender/kestrel.py) with its own design lines.
# Run: python scripts/blender/brigham.py --out build/models/brigham.json [--render /tmp/b/b.png]
# Sizes match the game's 'sedan' spec: 5.1 x 1.85 x 1.47 m, wheels at
# x = +-1.475, radius 0.35, width 0.25, wheel centers +-0.81.
import math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
import kestrel as k
from kestrel import smooth, lerp

k.L2, k.H = 2.55, 1.47
k.AX, k.WR, k.AZ, k.TW = 1.475, 0.35, 0.81, 0.25
k.SPOKES = 8
k.MATS['rim'] = ('ALLOY', (0.42, 0.43, 0.45))   # bright silver alloys
k.XW, k.XRF, k.XRR, k.XG = 0.98, 0.12, -1.0, -1.62
k.XA, k.XC = 0.86, -1.52
XB = -0.36          # B pillar


def sill(x):
    return 0.2 + 0.06 * smooth(-2.1, -2.55, x) + 0.05 * smooth(2.15, 2.55, x)


def shoulder(x):
    y = lerp(0.74, 0.86, smooth(2.5, 0.6, x))
    y = lerp(y, 0.9, smooth(-0.6, -2.3, x))
    return y + 0.02 * math.exp(-((x - k.AX) / 0.4) ** 2) + 0.025 * math.exp(-((x + k.AX) / 0.45) ** 2)


def deck(x):
    y = lerp(0.76, 0.9, smooth(2.55, k.XW, x) ** 0.8)
    return lerp(y, 0.97, smooth(k.XG + 0.15, -1.9, x))


def width(x):
    w = 0.89 + 0.03 * math.exp(-((x - k.AX) / 0.6) ** 2) + 0.035 * math.exp(-((x + k.AX) / 0.6) ** 2)
    return w - 0.07 * smooth(2.05, 2.55, x) ** 2 - 0.06 * smooth(-2.1, -2.55, x) ** 2


def roof(x):
    if x >= k.XW:
        return deck(x)
    if x >= k.XRF:
        t = (k.XW - x) / (k.XW - k.XRF)
        return lerp(deck(k.XW), k.H, math.sin(t * math.pi / 2) ** 1.05)
    if x >= k.XRR:
        return k.H - 0.012 * ((x - 0.5 * (k.XRF + k.XRR)) / (k.XRF - k.XRR)) ** 2 * 4
    if x >= k.XG:
        t = (k.XRR - x) / (k.XRR - k.XG)
        return lerp(k.H - 0.012, deck(k.XG), t ** 1.15)
    return deck(x)


def door(x):
    return 0.0


def band_mat(kk, x):
    if kk <= 1:
        return 'trim'
    if kk == 7 and k.XC < x < k.XA and not (XB - 0.07 < x < XB + 0.07):
        return 'glass'
    if kk >= 9 and k.XRF < x < k.XW - 0.02:
        return 'glass'
    if kk >= 9 and k.XG + 0.02 < x < k.XRR:
        return 'glass'
    return 'paint'


def stations():
    keys = [-k.L2 * 0.99, -2.46, -2.33, -2.18, -2.0, -1.82, k.XG, k.XC, -1.3, k.XRR, -0.7, XB - 0.07, XB + 0.07,
            -0.05, k.XRF, 0.4, 0.65, k.XA, k.XW, 1.15, 1.35, 1.6, 1.85, 2.05, 2.25, 2.4, k.L2 * 0.99]
    return sorted(keys)


def build_details(body):
    parts = []
    R, ps = k.rounded, k.project_shape
    # wide headlamps either side of a tall grille with a chrome frame
    for s in (1, -1):
        out = [(s * u, v) for (u, v) in R(0.6, 0.66, 0.4, 0.085, 0.03)]
        parts.append(ps('head', 'head', out if s > 0 else out[::-1], body, 'x+', 0.006))
    parts.append(ps('grille', 'grille', R(0.0, 0.55, 0.7, 0.24, 0.05), body, 'x+', 0.005))
    parts.append(ps('lower', 'grille', R(0.0, 0.32, 1.2, 0.1, 0.04), body, 'x+', 0.004))
    # tail lamps: wide units at the corners joined by a thin chrome strip, plate, bumper insert
    for s in (1, -1):
        out = [(s * u, v) for (u, v) in R(0.62, 0.8, 0.38, 0.12, 0.035)]
        parts.append(ps('tail', 'tail', out if s > 0 else out[::-1], body, 'x-', 0.006))
    parts.append(ps('trunk_strip', 'chrome', R(0.0, 0.8, 0.8, 0.03, 0.012), body, 'x-', 0.004))
    parts.append(ps('plate', 'gloss_black', R(0.0, 0.58, 0.56, 0.15, 0.02), body, 'x-', 0.003))
    parts.append(ps('rear_lower', 'trim', R(0.0, 0.33, 1.15, 0.12, 0.04), body, 'x-', 0.004))
    # chrome window line along the belt
    belt = [(k.XA - 0.05, shoulder(k.XA) + 0.035), (k.XC + 0.05, shoulder(k.XC) + 0.035),
            (k.XC + 0.05, shoulder(k.XC) + 0.05), (k.XA - 0.05, shoulder(k.XA) + 0.05)]
    for ax in ('y-', 'y+'):
        parts.append(ps('belt', 'chrome', belt, body, ax, 0.004, 6))
        # door handles
        for x in (0.25, -0.95):
            parts.append(ps('handle', 'chrome', R(x, shoulder(x) - 0.08, 0.16, 0.025, 0.01), body, ax, 0.006))
    for s in (1, -1):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=10, radius=0.1, location=(k.XA - 0.12, s * 0.87, shoulder(k.XA) + 0.1))
        m = bpy.context.active_object
        m.scale = (0.75, 0.9, 0.55)
        m.data.materials.append(k.get_mat('paint'))
        for p in m.data.polygons:
            p.use_smooth = True
        parts.append(m)
    return parts


def build_cabin():
    bp = k.box_part
    parts = [bp('tub', 'cabin', (-0.3, 0, 0.36), (3.0, 1.55, 0.16), 0.04, 0),
             bp('shelf', 'cabin', (-1.42, 0, 0.88), (0.3, 1.4, 0.05), 0.02, 0),
             bp('dash', 'cabin', (0.66, 0, 0.8), (0.4, 1.5, 0.18), 0.06, 1)]
    for s in (1, -1):
        y = s * 0.38
        parts.append(bp('seat', 'seat', (0.12, y, 0.52), (0.52, 0.5, 0.14), 0.05, 1))
        sb = bp('back', 'seat', (-0.18, y, 0.85), (0.13, 0.48, 0.66), 0.05, 1)
        sb.rotation_euler = (0, -0.25, 0)
        parts.append(sb)
        parts.append(bp('door_in', 'cabin', (-0.3, s * 0.8, 0.7), (2.3, 0.06, 0.38), 0.02, 0))
    parts.append(bp('rear_seat', 'seat', (-1.05, 0, 0.52), (0.5, 1.3, 0.14), 0.05, 1))
    rb = bp('rear_back', 'seat', (-1.33, 0, 0.85), (0.13, 1.3, 0.6), 0.05, 1)
    rb.rotation_euler = (0, -0.3, 0)
    parts.append(rb)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.18, minor_radius=0.018, major_segments=24, minor_segments=6,
                                     location=(0.55, 0.38, 0.95), rotation=(0, math.pi / 2 - 0.5, 0))
    sw = bpy.context.active_object
    sw.data.materials.append(k.get_mat('trim'))
    parts.append(sw)
    return parts


def gaps():
    """Shut lines: two doors a side, the hood and the trunk lid (planes, see kestrel.gaps)."""
    zb = lambda x: sill(x) + 0.1
    side = lambda x: ('X', x, (x - 0.1, x + 0.1), (0.55, 2), (zb(x) - 0.02, shoulder(x) + 0.02))
    return [side(0.86), side(XB), side(-1.0),
            ('Z', zb(0.0), (-1.0, 0.86), (0.55, 2), (0, 2)),
            ('X', 2.38, (2.25, 2.5), (0, 0.66), (0.6, 2)),
            ('Y', 0.66, (k.XW + 0.06, 2.38), (0, 2), (0.6, 2)),
            ('X', -1.74, (-1.85, -1.65), (0, 0.66), (0.8, 2)),
            ('Y', 0.66, (-2.42, -1.74), (0, 2), (0.8, 2)),
            ('X', -2.42, (-2.5, -2.3), (0, 0.66), (0.7, 2))]


def pockets():
    R = k.rounded
    out = [(R(0.0, 0.55, 0.78, 0.3, 0.07), 'x+', 0.05, 'chrome'), (R(0.0, 0.32, 1.2, 0.1, 0.04), 'x+', 0.04, 'grille')]
    for sgn in (1, -1):
        def side(pts):
            o = [(sgn * u, v) for (u, v) in pts]
            return o if sgn > 0 else o[::-1]
        out.append((side(R(0.6, 0.66, 0.46, 0.13, 0.045)), 'x+', 0.045, 'head_house'))
        out.append((side(R(0.62, 0.8, 0.44, 0.16, 0.05)), 'x-', 0.03, 'tail_lens'))
    return out


# PATROL=1: the Brigham Patrol ('police', 5.1 x 1.9 x 1.46 m): black paint from
# the game, white doors and roof (fixed livery), a push bar, a spotlight and an
# antenna; the light bar is the game's own (vehiclemesh.js).
# CAB=1: the Brigham Cab ('taxi'): a lit roof sign and a checker band on the doors.
PATROL, CAB = os.environ.get('PATROL') == '1', os.environ.get('CAB') == '1'
if PATROL:
    TITLE = 'Brigham Patrol'
    k.WR, k.AZ = 0.34, 0.835
    k.EXTRA_BODY_MATS = ['livery']
    k.RR = 0.26                                    # bigger black wheels (owner 2026-12-11: bolder cars)
    k.SPOKES = 7
    k.DEC *= 0.93                                  # (the bumper and spotlights within the 42k budget)
    k.MATS['rim'] = ('ALLOY', (0.05, 0.05, 0.055))
    # (no END_CREASE: the Brigham's tail cap folds out with it)
    _width, _band, _details = width, band_mat, build_details

    def width(x):
        return _width(x) + 0.025

    def band_mat(kk, x):
        m = _band(kk, x)
        if m == 'paint' and 2 <= kk <= 6 and -1.0 < x < k.XA:
            return 'livery'
        if m == 'paint' and kk >= 8 and k.XRR < x < k.XRF:
            return 'livery'
        return m

    def build_details(body):
        parts = _details(body)
        bp = k.box_part
        # a heavy push bumper: tall uprights, crossbars, wraps round the lamps
        X = k.L2 + 0.04
        for s in (1, -1):
            parts.append(bp('bar_post', 'gloss_black', (X, s * 0.3, 0.55), (0.08, 0.08, 0.56), 0.012, 0))
            parts.append(bp('bar_wrap', 'gloss_black', (X - 0.06, s * 0.62, 0.72), (0.05, 0.5, 0.05), 0.01, 0))
            parts.append(bp('bar_wrap_end', 'gloss_black', (X - 0.12, s * 0.86, 0.66), (0.05, 0.05, 0.16), 0.01, 0))
            parts.append(bp('bar_lamp', 'tail_lens', (X + 0.045, s * 0.3, 0.74), (0.012, 0.05, 0.1), 0.004, 0))
        parts.append(bp('bar_top', 'gloss_black', (X, 0, 0.81), (0.08, 0.68, 0.06), 0.012, 0))
        parts.append(bp('bar_mid', 'gloss_black', (X, 0, 0.6), (0.08, 0.68, 0.05), 0.012, 0))
        parts.append(bp('bar_plate', 'gloss_black', (X - 0.02, 0, 0.36), (0.1, 0.9, 0.1), 0.012, 0))
        for s in (1, -1):
            parts.append(bp('spot', 'chrome', (k.XW - 0.18, s * 0.9, shoulder(k.XW) + 0.14), (0.12, 0.08, 0.08), 0.03, 1))
        parts.append(bp('antenna', 'gloss_black', (-1.4, 0, roof(-1.4) + 0.12), (0.012, 0.012, 0.24), 0.0, 0))
        return parts
elif CAB:
    TITLE = 'Brigham Cab'
    k.MATS['sign'] = ('LIVERY', (0.96, 0.9, 0.62))
    _details = build_details

    def build_details(body):
        parts = _details(body)
        R, ps, bp = k.rounded, k.project_shape, k.box_part
        xm = 0.5 * (k.XRF + k.XRR) - 0.08
        parts.append(bp('sign', 'sign', (xm, 0, k.H + 0.11), (0.24, 0.78, 0.2), 0.04, 1))
        parts.append(bp('sign_base', 'gloss_black', (xm, 0, k.H + 0.01), (0.3, 0.84, 0.03), 0.01, 0))
        # a checker band along the doors: two rows of small black squares
        for ax in ('y-', 'y+'):
            i = 0
            x = 0.8
            while x > -0.98:
                for (row, v) in ((0, 0.6), (1, 0.66)):
                    if (i + row) % 2 == 0:
                        parts.append(ps('check', 'gloss_black', R(x, v, 0.06, 0.06, 0.004, n=1), body, ax, 0.003, 0))
                x -= 0.06
                i += 1
        return parts


for f in (sill, shoulder, deck, width, roof, door, band_mat, stations, build_details, build_cabin, gaps, pockets):
    setattr(k, f.__name__, f)

if __name__ == '__main__':
    k.main()
