"""Side-by-side sheets for scripts/vehicle-lab-v6/trial.mjs.

    python3 scripts/vehicle-lab-v6/compare.py build/v6-trial

For every car: <id>-<hour>.jpg, one row per (level, view), production on the
left and the candidate on the right (same camera, light, distance), plus
index.md with triangle counts. Evidence for a person's review only.
"""
import json, os, sys
from PIL import Image, ImageDraw

src = sys.argv[1]
out = os.path.join(src, 'sheets')
os.makedirs(out, exist_ok=True)
prod = json.load(open(os.path.join(src, 'production', 'report.json')))['shots']
cand = {s['file']: s for s in json.load(open(os.path.join(src, 'candidate', 'report.json')))['shots']}
groups = {}
for s in prod:
    if s['file'] in cand:
        groups.setdefault((s['car'], s['hour']), []).append(s)
lines = ['# V6 trial sheets', '', 'Left: production. Right: V6 candidate. Same spot, camera, paint, hour and level.', '']
for (cid, hour), shots in sorted(groups.items()):
    rows = []
    for s in shots:
        a = Image.open(os.path.join(src, 'production', 'shots', s['file'])).convert('RGB')
        b = Image.open(os.path.join(src, 'candidate', 'shots', s['file'])).convert('RGB')
        w, h = a.size
        row = Image.new('RGB', (w * 2 + 6, h + 22), (24, 18, 40))
        row.paste(a, (0, 22)); row.paste(b, (w + 6, 22))
        d = ImageDraw.Draw(row)
        c = cand[s['file']]
        d.text((6, 5), f"{cid} {s['level']} {s['view']} {hour}h  production: {s.get('tris', '?')} tris", fill=(255, 255, 255))
        d.text((w + 12, 5), f"V6 candidate: {c.get('tris', '?')} tris", fill=(255, 225, 120))
        rows.append(row)
    sheet = Image.new('RGB', (rows[0].width, sum(r.height for r in rows)))
    y = 0
    for r in rows:
        sheet.paste(r, (0, y)); y += r.height
    name = f'{cid}-{str(hour).replace(".", "h")}.jpg'
    sheet.save(os.path.join(out, name), quality=82)
    lines.append(f'- {name}: {len(rows)} rows')
cands = json.load(open(os.path.join(src, 'candidates.json')))
lines += ['', '| car | body | glass | lamps | wheel | total | bytes | flipped normals |', '|---|---|---|---|---|---|---|---|']
for r in cands:
    t = r['tris']
    lines.append(f"| {r['id']} | {t.get('body')} | {t.get('glass')} | {t.get('lamps')} | {t.get('wheel')} | {r['total']} | {r['bytes']} | {sum(v['flipped'] for v in r['checks'].values())} |")
open(os.path.join(out, 'index.md'), 'w').write('\n'.join(lines) + '\n')
print('sheets ->', out)
