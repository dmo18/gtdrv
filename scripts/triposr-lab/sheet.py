# Phase 3 sheet: production | rejected cage | TripoSR A | TripoSR B, same
# paint, cameras, hours and graphics settings (scripts/blender-kit/trial.mjs),
# Normal day, night and chase, Low near/medium/far, then the neutral studio and
# the same-camera level strips; plus SUMMARY.md with the measured numbers.
#   python scripts/triposr-lab/sheet.py lab
import json, os, sys
from PIL import Image, ImageDraw

D = sys.argv[1]
COLS = [c for c in ('production', 'cage', 'tsr-a', 'tsr-b') if c == 'production' or os.path.isdir(os.path.join(D, c))]
NAME = {'production': 'Production (in game today)', 'cage': 'Rejected cage (PR 256)', 'tsr-a': 'TripoSR A (18 deg input)', 'tsr-b': 'TripoSR B (6 deg input)'}
TW, TH = 420, 189
BG = (32, 32, 32)
ROWS = [('normal', 'sports_f3q_13.jpg', 'Front 3/4, noon', 1), ('normal', 'sports_side_13.jpg', 'Side, noon', 1),
        ('normal', 'sports_r3q_13.jpg', 'Rear 3/4, noon', 1), ('normal', 'sports_chase_13.jpg', 'Chase camera', 1),
        ('normal', 'sports_f3q_22.jpg', 'Front 3/4, night', 1),
        ('low', 'sports_close_13.jpg', 'Low near (forced)', 1), ('low', 'sports_medium_13.jpg', 'Low medium (forced)', 0.45),
        ('low', 'sports_far_13.jpg', 'Low far (forced)', 0.3)]


def tile(path, zoom=1.0):
    if not os.path.exists(path):
        im = Image.new('RGB', (TW, TH), (60, 20, 20))
        ImageDraw.Draw(im).text((10, TH // 2), 'missing', fill=(230, 230, 230))
        return im
    im = Image.open(path).convert('RGB')
    if zoom < 1:
        w, h = im.size
        cw, ch = int(w * zoom), int(h * zoom)
        im = im.crop(((w - cw) // 2, (h - ch) // 2, (w + cw) // 2, (h + ch) // 2))
    return im.resize((TW, TH), Image.LANCZOS)


def grid(rows, path, title):
    lw = 150
    W, H = lw + len(COLS) * (TW + 4), 30 + 24 + len(rows) * (TH + 4)
    sh = Image.new('RGB', (W, H), BG)
    d = ImageDraw.Draw(sh)
    d.text((8, 8), title, fill=(240, 240, 240))
    for j, c in enumerate(COLS):
        d.text((lw + j * (TW + 4) + 6, 34), NAME[c], fill=(240, 220, 160))
    for i, (label, files) in enumerate(rows):
        y = 54 + i * (TH + 4)
        d.text((8, y + TH // 2 - 6), label, fill=(220, 220, 220))
        for j, (f, z) in enumerate(files):
            sh.paste(tile(f, z), (lw + j * (TW + 4), y))
    sh.save(path, quality=86)


rows = [(label, [(os.path.join(D, c, sub, f), z) for c in COLS]) for sub, f, label, z in ROWS]
grid(rows, os.path.join(D, 'sheet-game.jpg'), 'Kestrel: same paint, cameras, hours and settings in the real game renderer (trial.mjs). Lab evidence, not an approval.')
st = [(v, [(os.path.join(D, 'studio', f'kestrel-{c}-{v}.png'), 1) for c in COLS]) for v in ('f3q', 'side', 'r3q', 'front', 'rear')]
grid(st, os.path.join(D, 'sheet-studio.jpg'), 'Neutral surface inspection: grey paint, same studio lights and cameras (scripts/blender-kit/studio.py)')

# level strips (same camera, Low): one row per column
strips = []
for c in COLS:
    src = 'cage' if c == 'production' else c
    p = os.path.join(D, src, f'{c}-levels.jpg')
    if os.path.exists(p):
        strips.append((c, Image.open(p).convert('RGB')))
if strips:
    w = max(s.width for _, s in strips) + 200
    sh = Image.new('RGB', (w, 30 + sum(s.height + 6 for _, s in strips)), BG)
    d = ImageDraw.Draw(sh)
    d.text((8, 8), 'Same camera, Low, forced near | medium | distant (cropped to the car)', fill=(240, 240, 240))
    y = 30
    for c, s in strips:
        d.text((8, y + s.height // 2), NAME[c], fill=(240, 220, 160))
        sh.paste(s, (200, y))
        y += s.height + 6
    sh.save(os.path.join(D, 'sheet-levels.jpg'), quality=88)

# summary
L = ['# TripoSR Kestrel lab: measurements', '', '| | ' + ' | '.join(NAME[c] for c in COLS) + ' |', '|---' * (len(COLS) + 1) + '|']
J = lambda c, f: json.load(open(os.path.join(D, c, f))) if os.path.exists(os.path.join(D, c, f)) else None
levels = {}
for c in COLS:
    src = 'cage' if c == 'production' else c
    lv = J(src, 'levels.json')
    for col in (lv or {}).get('columns', []):
        levels[col['name']] = col
row = lambda name, fn: L.append(f'| {name} | ' + ' | '.join(str(fn(c)) for c in COLS) + ' |')
meas = {c: J(c, 'measure.json') or {} for c in COLS}
pack = {c: J(c, 'pack.json') or {} for c in COLS}
row('Near triangles assembled (body+glass+lamps+4 wheels)', lambda c: meas[c].get('trianglesNearAssembled', '-'))
row('Triangles by part', lambda c: json.dumps(pack[c].get('tris') or meas[c].get('triangles', '-')))
row('Packed model bytes', lambda c: pack[c].get('bytes', '-'))
row('Body L x W x H (m)', lambda c: ' x '.join(str(meas[c].get(k, '-')) for k in ('length', 'width', 'height')) if meas[c] else '-')
row('Build seconds (runner)', lambda c: (J(c, 'build-time.json') or {}).get('build_seconds', '-'))
row('Production lamps to new surface (m)', lambda c: json.dumps(meas[c].get('lamp_fit_m', '-')))
for k, (a, b) in enumerate((('near', 'medium'), ('medium', 'distant'))):
    row(f'Low {a} to {b}, same camera (share, colour; limits 35 %, 16)',
        lambda c, k=k: ('{:.1%}, {}{}'.format(levels[c]['steps'][k]['share'], levels[c]['steps'][k]['color'], '' if levels[c]['steps'][k]['pass'] else ' FAIL')) if c in levels else '-')
row('Drawn at near (id, level, source, tris, draws)', lambda c: (lambda r: f"{r['id']}, {r['level']}, {r['source']}, {r['tris']}, {r['draws']}" if r else '-')(levels.get(c, {}).get('drawn', {}).get('mid0')))
L += ['', 'Frame time, load time and memory on a phone: not measured here (needs the Android Play Lab or a device).', '']
for c in COLS[1:]:
    p = os.path.join(D, c, 'perf.md')
    if os.path.exists(p):
        L += [f'## {NAME[c]} vs production, game-reported per view', '', open(p).read(), '']
open(os.path.join(D, 'SUMMARY.md'), 'w').write('\n'.join(L) + '\n')
print('\n'.join(L))
