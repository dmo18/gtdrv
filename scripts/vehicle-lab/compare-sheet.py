"""Side-by-side gameplay sheets: current production model vs proposed candidate.

    python scripts/vehicle-lab/compare-sheet.py [build/gameplay-lab] [out=build/fleet-compare]

Reads report.json from scripts/vehicle-lab/gameplay.mjs --donors. For every
generated car it writes <id>.jpg: one row per (hour, level, view), the current
model on the left and the candidate on the right, same camera, light and
distance. index.md lists the sheets and the draw/triangle numbers per level.
A sheet is evidence for a person's review; it never approves anything.
"""
import json
import os
import sys

from PIL import Image, ImageDraw

src = sys.argv[1] if len(sys.argv) > 1 else 'build/gameplay-lab'
out = sys.argv[2] if len(sys.argv) > 2 else 'build/fleet-compare'
os.makedirs(out, exist_ok=True)
shots = json.load(open(os.path.join(src, 'report.json')))['shots']
def lvl(s):
    # Pair by the level the lab asked for ('asked'); older reports only have the
    # drawn level, where 'near-full' (the hero mesh) pairs with production 'near'.
    return s.get('asked') or s['level'].split('-')[0]


W = 640  # each tile; two tiles per row keeps a sheet readable on a phone
gen = [s for s in shots if s.get('generated')]
lines = ['# Fleet refresh: current vs proposed (gameplay renderer)', '',
         'Left: production model in the game today. Right: candidate. Same spot, camera, hour and detail level.', '',
         '| Candidate | Replaces | Sheet | Near tris (cur / new) | Hero tris | Medium tris | Distant tris | Near draws |', '|---|---|---|---|---|---|---|---|']
for car in dict.fromkeys(s['car'] for s in gen):
    mine = [s for s in gen if s['car'] == car]
    pairs = []
    for s in mine:
        cur = next((d for d in shots if not d.get('generated') and d.get('of') == car and d['hour'] == s['hour'] and lvl(d) == lvl(s) and d['view'] == s['view']), None)
        if cur:
            pairs.append((cur, s))
    if not pairs:
        continue
    tiles = []
    for cur, new in pairs:
        a = Image.open(os.path.join(src, 'shots', cur['file'])).convert('RGB')
        b = Image.open(os.path.join(src, 'shots', new['file'])).convert('RGB')
        h = round(a.height * W / a.width)
        tiles.append((a.resize((W, h)), b.resize((W, h)), f"{lvl(new)} {new['view']} {new['hour']}h"))
    th = tiles[0][0].height
    sheet = Image.new('RGB', (2 * W + 6, len(tiles) * (th + 22) + 30), (24, 18, 40))
    d = ImageDraw.Draw(sheet)
    d.text((8, 8), f"CURRENT {pairs[0][0]['car']}  |  PROPOSED {car}", fill=(255, 220, 120))
    for i, (a, b, label) in enumerate(tiles):
        y = 30 + i * (th + 22)
        d.text((8, y), label, fill=(230, 230, 230))
        sheet.paste(a, (0, y + 16))
        sheet.paste(b, (W + 6, y + 16))
    sheet.save(os.path.join(out, car + '.jpg'), quality=82)

    def tri(level, generated, key='tris'):
        for c, n in pairs:
            s = n if generated else c
            if lvl(s) == level:
                return s.get(key, '')
        return ''
    cell = lambda lv, key='tris': f"{tri(lv, False, key)} / {tri(lv, True, key)}"
    lines.append(f"| {car} | {pairs[0][0]['car']} | {car}.jpg | {cell('near')} | {cell('hero')} | {cell('medium')} | {cell('distant')} | {cell('near', 'draws')} |")
open(os.path.join(out, 'index.md'), 'w').write('\n'.join(lines) + '\n')
print('compare sheets ->', out)
