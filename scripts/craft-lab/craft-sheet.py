"""Craft side-by-side sheet from gameplay.mjs --crafts shots: game craft left,
generated craft right, same spot, camera and hour. Evidence for review only.

    python scripts/craft-lab/craft-sheet.py [shots=build/gameplay-lab/shots] [out=build/craft-compare]
"""
import os
import sys

from PIL import Image, ImageDraw

src = sys.argv[1] if len(sys.argv) > 1 else 'build/gameplay-lab/shots'
out = sys.argv[2] if len(sys.argv) > 2 else 'build/craft-compare'
os.makedirs(out, exist_ok=True)
specs = sorted(f[6:-13] for f in os.listdir(src) if f.startswith('craft_') and f.endswith('_original.jpg'))
W, rows = 640, []
for s in specs:
    gen = os.path.join(src, f'craft_{s}_generated.jpg')
    if not os.path.exists(gen):
        continue
    a = Image.open(os.path.join(src, f'craft_{s}_original.jpg')).convert('RGB')
    b = Image.open(gen).convert('RGB')
    h = round(a.height * W / a.width)
    row = Image.new('RGB', (2 * W, h + 22), (22, 20, 43))
    row.paste(a.resize((W, h)), (0, 22))
    row.paste(b.resize((W, h)), (W, 22))
    ImageDraw.Draw(row).text((6, 5), f'{s}: game today (left) | generated candidate (right)', fill=(255, 210, 63))
    rows.append(row)
if rows:
    sheet = Image.new('RGB', (2 * W, sum(r.height for r in rows)), (22, 20, 43))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y))
        y += r.height
    sheet.save(os.path.join(out, 'crafts.jpg'), quality=85)
print(f'craft sheet: {len(rows)} crafts -> {out}/crafts.jpg')
