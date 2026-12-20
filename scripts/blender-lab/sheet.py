# Blender Lab, step 5: one before/after contact sheet per run from the game's
# own pictures (scripts/seen/cars.mjs, --tag=before and --tag=after), and a
# short markdown summary with the triangle table (pack.mjs report.json).
#   python scripts/blender-lab/sheet.py <preview dir> <report.json> <out dir>
import json, os, sys
from PIL import Image, ImageDraw, ImageFont

prev, report, out = sys.argv[1:4]
os.makedirs(out, exist_ok=True)
tier = os.environ.get('TIER', 'low')
shots = sorted(f[len('seen-cars-before-'):] for f in os.listdir(prev) if f.startswith('seen-cars-before-' + tier))
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 22)
except OSError:
    font = ImageFont.load_default()
rows = []
for s in shots:
    a, b = os.path.join(prev, 'seen-cars-before-' + s), os.path.join(prev, 'seen-cars-after-' + s)
    if os.path.exists(b):
        rows.append((s[:-4], Image.open(a).convert('RGB'), Image.open(b).convert('RGB')))
if rows:
    w, h = rows[0][1].size
    W, H, top = w * 2 + 12, h + 34, 0
    sheet = Image.new('RGB', (W, H * len(rows)), (26, 20, 46))
    d = ImageDraw.Draw(sheet)
    for i, (name, a, b) in enumerate(rows):
        y = i * H
        d.text((8, y + 4), f'{name}: current', fill=(255, 214, 120), font=font)
        d.text((w + 20, y + 4), f'{name}: Blender Lab', fill=(120, 240, 220), font=font)
        sheet.paste(a, (0, y + 32))
        sheet.paste(b, (w + 12, y + 32))
    sheet.save(os.path.join(out, 'before-after.jpg'), quality=86)
    for name, a, b in rows:  # one pair per file as well, for the review copy
        pair = Image.new('RGB', (W, h), (26, 20, 46))
        pair.paste(a, (0, 0)); pair.paste(b, (w + 12, 0))
        pair.save(os.path.join(out, f'{name}.jpg'), quality=86)
rep = json.load(open(report))
lines = ['| Model | Hidden faces removed | Levels: Blender Lab / current triangles |', '|---|---|---|']
for k, r in rep.items():
    pct = round(100 * r['hidden']['body'] / max(1, r['full']['body']))
    lv = ', '.join(f"{n} {v['blender']}/{v['production']}" + ('' if v['ok'] else ' (kept current)') for n, v in r['levels'].items())
    lines.append(f'| {k} | {pct}% of body | {lv} |')
open(os.path.join(out, 'summary.md'), 'w').write(
    '# Blender Lab run\n\nBlender removes what no camera sees and bakes occlusion; the game\'s own reducer then makes every level at the same triangle budget.\n\n'
    + '\n'.join(lines) + f"\n\nPictures: {len(rows)} before/after pairs, Low graphics, game renderer (SwiftShader, not a phone).\n")
print(f'sheet: {len(rows)} pairs, {len(rep)} models')
