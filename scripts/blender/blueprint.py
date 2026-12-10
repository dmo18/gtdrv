# Draws a car's blueprint sheet (side, top, front and rear body plan) as SVG
# from the same design lines its Blender script builds from, so the drawing
# and the model never disagree.
#
# Run (needs the Blender module only because the car scripts import it):
#   python scripts/blender/blueprint.py kestrel build/blueprints/kestrel.svg
#   python scripts/blender/blueprint.py brigham build/blueprints/brigham.svg
import importlib, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

name, out = sys.argv[1], sys.argv[2]
car = importlib.import_module(name)
k = importlib.import_module('kestrel')   # the design functions live here (Brigham overrides them)

S = 150                      # px per meter
BG, GRID, INK, LINE, GAP, WHEEL = '#0b2545', '#16365f', '#e8f4ff', '#ff8a2b', '#19c3c0', '#9fb8d6'
W, H = 1640, 1060


def xs(n=240):
    return [-k.L2 * 0.995 + 2 * k.L2 * 0.995 * i / (n - 1) for i in range(n)]


def poly(pts, color=INK, width=1.6, close=False, dash=None):
    d = ' '.join(('M' if i == 0 else 'L') + f'{x:.1f},{y:.1f}' for i, (x, y) in enumerate(pts))
    if close:
        d += ' Z'
    da = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<path d="{d}" fill="none" stroke="{color}" stroke-width="{width}" stroke-linejoin="round"{da}/>'


def circle(cx, cy, r, color=WHEEL, width=1.4, dash=None):
    da = f' stroke-dasharray="{dash}"' if dash else ''
    return f'<circle cx="{cx:.1f}" cy="{cy:.1f}" r="{r:.1f}" fill="none" stroke="{color}" stroke-width="{width}"{da}/>'


def text(x, y, s, size=15, color=INK, anchor='start', weight=400):
    return f'<text x="{x:.1f}" y="{y:.1f}" fill="{color}" font-family="Outfit, Helvetica, Arial, sans-serif" font-size="{size}" font-weight="{weight}" text-anchor="{anchor}">{s}</text>'


def dim(x0, x1, y, label):
    return (poly([(x0, y), (x1, y)], INK, 1) + poly([(x0, y - 6), (x0, y + 6)], INK, 1) + poly([(x1, y - 6), (x1, y + 6)], INK, 1)
            + text((x0 + x1) / 2, y - 8, label, 13, INK, 'middle'))


el = []
el.append(f'<rect width="{W}" height="{H}" fill="{BG}"/>')
for gx in range(0, W, 30):
    el.append(f'<line x1="{gx}" y1="0" x2="{gx}" y2="{H}" stroke="{GRID}" stroke-width="1"/>')
for gy in range(0, H, 30):
    el.append(f'<line x1="0" y1="{gy}" x2="{W}" y2="{gy}" stroke="{GRID}" stroke-width="1"/>')

# ---- side view (front to the right) ----
ox, oy = 90 + k.L2 * S, 380          # origin: car middle, ground line
P = lambda x, y: (ox + x * S, oy - y * S)
X = xs()
rings = [(x, k.ring(x)) for x in X]
top = [P(x, max(p[1] for p in r)) for x, r in rings]
bot = [P(x, min(p[1] for p in r)) for x, r in rings]
el.append(poly(top + bot[::-1], INK, 2.2, close=True))
el.append(poly([P(x, r[6][1]) for x, r in rings], LINE, 1.8))                        # shoulder crease
cab = [(x, r) for x, r in rings if k.cabin(x) > 0.5]
el.append(poly([P(x, r[7][1]) for x, r in cab if k.XC <= x <= k.XA], INK, 1.4))      # window base
el.append(poly([P(x, r[8][1]) for x, r in cab if k.XC <= x <= k.XA], INK, 1.4))      # window top
for xw in (k.XA, k.XC):
    r = k.ring(xw)
    el.append(poly([P(xw, r[7][1]), P(xw, r[8][1])], INK, 1.4))
for x0 in (k.AX, -k.AX):
    el.append(circle(*P(x0, k.WR), k.WR * S))
    el.append(circle(*P(x0, k.WR), 0.262 * S, WHEEL, 1, '4 4'))
    el.append(circle(*P(x0, k.WR), (k.WR + 0.045) * S, LINE, 1, '6 5'))
gaps = k.gaps() if hasattr(k, 'gaps') else []
for (a, v, xr, yr, zr) in gaps:
    if a == 'X' and yr[0] > 0.3:
        el.append(poly([P(v, max(zr[0], k.sill(v) + 0.05)), P(v, min(zr[1], k.shoulder(v)))], GAP, 1.6))
    if a == 'Z' and yr[0] > 0.3:
        el.append(poly([P(xr[0], v), P(xr[1], v)], GAP, 1.6))
el.append(poly([(ox - k.L2 * S - 40, oy), (ox + k.L2 * S + 40, oy)], INK, 1, dash='2 6'))
el.append(dim(ox - k.L2 * S, ox + k.L2 * S, oy + 40, f'{2 * k.L2 * 1000:.0f} mm'))
el.append(dim(*[P(-k.AX, 0)[0], P(k.AX, 0)[0]], oy + 70, f'wheelbase {2 * k.AX * 1000:.0f} mm'))
el.append(text(ox - k.L2 * S, 70, 'SIDE', 16, GAP, 'start', 700))
hx = ox + k.L2 * S + 30
el.append(poly([(hx, oy), (hx, oy - k.H * S)], INK, 1) + text(hx + 8, oy - k.H * S / 2, f'{k.H * 1000:.0f} mm', 13))

# ---- top view, under the side view ----
ty = 680
T = lambda x, z: (ox + x * S, ty - z * S)
half = [T(x, max(abs(p[0]) for p in r)) for x, r in rings]
el.append(poly(half + [(px, 2 * ty - py) for (px, py) in half[::-1]], INK, 2.2, close=True))
gh = [(x, r) for x, r in rings if k.cabin(x) > 0.5]
up = [T(x, r[8][0]) for x, r in gh]
el.append(poly(up + [(px, 2 * ty - py) for (px, py) in up[::-1]], INK, 1.4, close=True))
for sgn in (1, -1):
    el.append(poly([(px, ty - sgn * (ty - py)) for (px, py) in [T(x, r[6][0]) for x, r in rings]], LINE, 1.6))
for x0 in (k.AX, -k.AX):
    for sgn in (1, -1):
        cx, cz = T(x0, sgn * k.AZ)
        el.append(f'<rect x="{cx - k.WR * S:.1f}" y="{cz - k.TW * S / 2:.1f}" width="{2 * k.WR * S:.1f}" height="{k.TW * S:.1f}" fill="none" stroke="{WHEEL}" stroke-width="1.4"/>')
for (a, v, xr, yr, zr) in gaps:
    if a == 'Y':
        for sgn in (1, -1):
            el.append(poly([T(xr[0], sgn * v), T(xr[1], sgn * v)], GAP, 1.6))
    if a == 'X' and yr[1] < 1.0:
        el.append(poly([T(v, yr[1]), T(v, -yr[1])], GAP, 1.6))
wmax = max(max(abs(p[0]) for p in r) for x, r in rings)
el.append(dim(ox + k.L2 * S + 50, ox + k.L2 * S + 50 + 0.001, ty, ''))
el.append(poly([(ox + k.L2 * S + 40, ty - wmax * S), (ox + k.L2 * S + 40, ty + wmax * S)], INK, 1)
          + text(ox + k.L2 * S + 48, ty + 5, f'{2 * wmax * 1000:.0f} mm', 13))
el.append(text(ox - k.L2 * S, ty - 190, 'TOP', 16, GAP, 'start', 700))

# ---- body plan: front half sections right of the center line, rear half left ----
bx, by = 1340, 380
B = lambda z, y: (bx + z * S, by - y * S)
for i in range(13):
    x = k.L2 * 0.995 * i / 12
    r = k.ring(x)
    el.append(poly([B(p[0], p[1]) for p in r], INK if i % 3 == 0 else WHEEL, 1.4 if i % 3 == 0 else 0.9))
    r = k.ring(-x)
    el.append(poly([B(-p[0], p[1]) for p in r], INK if i % 3 == 0 else WHEEL, 1.4 if i % 3 == 0 else 0.9))
el.append(poly([(bx, by + 20), (bx, by - k.H * S - 30)], INK, 1, dash='8 4 2 4'))
el.append(poly([(bx - 1.05 * S, by), (bx + 1.05 * S, by)], INK, 1, dash='2 6'))
for sgn in (1, -1):
    cx = bx + sgn * k.AZ * S
    el.append(f'<rect x="{cx - k.TW * S / 2:.1f}" y="{by - 2 * k.WR * S:.1f}" width="{k.TW * S:.1f}" height="{2 * k.WR * S:.1f}" rx="10" fill="none" stroke="{WHEEL}" stroke-width="1.2"/>')
el.append(text(bx - 1.05 * S, 70, 'REAR', 16, GAP, 'start', 700))
el.append(text(bx + 1.05 * S, 70, 'FRONT', 16, GAP, 'end', 700))
el.append(text(bx, by + 50, 'body plan: sections every 190 mm', 13, WHEEL, 'middle'))

# ---- title block ----
title = getattr(car, 'TITLE', name.capitalize())
el.append(f'<rect x="{W - 430}" y="{H - 170}" width="400" height="140" fill="none" stroke="{INK}" stroke-width="1.4"/>')
el.append(text(W - 410, H - 125, title.upper(), 30, INK, 'start', 800))
el.append(text(W - 410, H - 95, 'Palmjacked original design. No real make or badge.', 13, WHEEL))
el.append(text(W - 410, H - 72, f'Wheels {k.WR * 2000:.0f} mm, track {k.AZ * 2000:.0f} mm, rim 524 mm', 13, WHEEL))
el.append(text(W - 410, H - 50, 'orange: character lines   teal: shut lines', 13, WHEEL))
el.append(text(W - 410, H - 36, 'scripts/blender/' + name + '.py', 11, WHEEL))

os.makedirs(os.path.dirname(out) or '.', exist_ok=True)
with open(out, 'w') as f:
    f.write(f'<svg xmlns="http://www.w3.org/2000/svg" width="{W}" height="{H}" viewBox="0 0 {W} {H}">' + ''.join(el) + '</svg>')
print('wrote', out)
