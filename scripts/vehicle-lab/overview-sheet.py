"""One-page fleet overview for a person's review: per candidate one row of
production and candidate tiles (hero front three-quarter and side, 13h).

    python scripts/vehicle-lab/overview-sheet.py out.jpg build/gameplay-lab [more gameplay-lab dirs ...]

Reads each dir's report.json (gameplay.mjs --donors). Evidence only; it never approves anything.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

out, dirs = sys.argv[1], sys.argv[2:]
W = 300
rows = []
for src in dirs:
    path = os.path.join(src, 'report.json')
    if not os.path.exists(path):
        continue
    shots = json.load(open(path))['shots']
    key = lambda s: (s.get('asked') or s['level'], s['view'], s['hour'])
    for car in dict.fromkeys(s['car'] for s in shots if s.get('generated')):
        tiles = []
        for view in ('front', 'side'):
            new = next((s for s in shots if s.get('generated') and s['car'] == car and key(s) == ('hero', view, 13)), None)
            cur = new and next((s for s in shots if not s.get('generated') and s.get('of') == car and key(s) == key(new)), None)
            if cur:
                tiles += [os.path.join(src, 'shots', cur['file']), os.path.join(src, 'shots', new['file'])]
        if len(tiles) == 4:
            rows.append((car, tiles))
if not rows:
    sys.exit('no rows')
first = Image.open(rows[0][1][0])
H = round(first.height * W / first.width)
sheet = Image.new('RGB', (4 * W + 18, 34 + len(rows) * (H + 20)), (24, 18, 40))
d = ImageDraw.Draw(sheet)
d.text((8, 8), 'Each row: production front | candidate front | production side | candidate side (hero level, 13h)', fill=(255, 220, 120))
for i, (car, tiles) in enumerate(rows):
    y = 34 + i * (H + 20)
    d.text((8, y), car, fill=(230, 230, 230))
    for j, f in enumerate(tiles):
        sheet.paste(Image.open(f).convert('RGB').resize((W, H)), (j * (W + 6), y + 14))
sheet.save(out, quality=82)
print('overview', len(rows), 'cars ->', out)
