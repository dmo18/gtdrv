"""Sheets for a vehicle review package (scripts/vehicle-review/package.mjs).

    python3 scripts/vehicle-review/compose.py build/vehicle-review/<label>

Writes, next to results.json:
  full/<id>/<scene>.jpg   one matched pair at full resolution (production left)
  full/<id>.jpg           every pair of one vehicle, full resolution
  lite/<id>.jpg           the same pairs at half size in two columns (review branch)
  lite/contact.jpg        master contact sheet: studio front and rear three-quarter
                          and the driving view of every vehicle, small
"""
import json, os, sys
from PIL import Image, ImageDraw

src = sys.argv[1]
res = json.load(open(os.path.join(src, 'results.json')))
full, lite = os.path.join(src, 'full'), os.path.join(src, 'lite')
os.makedirs(full, exist_ok=True)
os.makedirs(lite, exist_ok=True)
BG, HEAD = (24, 18, 40), 24
LEFT = 'game\'s own' if res['kind'] == 'craft' else 'production'


def pair(sid, scene, s):
    a = os.path.join(src, 'shots', 'production', sid, scene + '.jpg')
    b = os.path.join(src, 'shots', 'candidate', sid, scene + '.jpg')
    if not (os.path.exists(a) and os.path.exists(b)):
        return None
    a, b = Image.open(a).convert('RGB'), Image.open(b).convert('RGB')
    w, h = a.size
    row = Image.new('RGB', (w * 2 + 6, h + HEAD), BG)
    row.paste(a, (0, HEAD))
    row.paste(b, (w + 6, HEAD))
    d = ImageDraw.Draw(row)
    p, c = (s.get('drawn') or {}).get('production') or {}, (s.get('drawn') or {}).get('candidate') or {}
    d.text((6, 6), f"{s['name']}  {scene}  {LEFT}" + (f"  {p.get('tris')} tris" if p else ''), fill=(255, 255, 255))
    d.text((w + 12, 6), 'candidate' + (f"  {c.get('tris')} tris" if c else ''), fill=(255, 225, 120))
    return row


def stack(rows, cols=1, scale=1.0):
    rows = [r.resize((int(r.width * scale), int(r.height * scale)), Image.LANCZOS) if scale != 1 else r for r in rows]
    w, h = rows[0].size
    n = (len(rows) + cols - 1) // cols
    sheet = Image.new('RGB', (w * cols + 4 * (cols - 1), h * n + 4 * (n - 1)), BG)
    for i, r in enumerate(rows):
        sheet.paste(r, ((i % cols) * (w + 4), (i // cols) * (h + 4)))
    return sheet


contact = []
for s in res['subjects']:
    sid = s['id']
    os.makedirs(os.path.join(full, sid), exist_ok=True)
    rows = {}
    for scene in res['scenes']:
        r = pair(sid, scene, s)
        if r is None:
            continue
        r.save(os.path.join(full, sid, scene + '.jpg'), quality=90)
        rows[scene] = r
    if not rows:
        continue
    stack(list(rows.values())).save(os.path.join(full, sid + '.jpg'), quality=85)
    stack(list(rows.values()), cols=2, scale=0.5).save(os.path.join(lite, sid + '.jpg'), quality=72)
    pick = [rows[k] for k in ('studio-fq', 'studio-rq', 'day-drive') if k in rows]
    contact.append(stack(pick, cols=len(pick), scale=0.33))
if contact:
    stack(contact).save(os.path.join(lite, 'contact.jpg'), quality=74)
print('sheets ->', full, lite)
