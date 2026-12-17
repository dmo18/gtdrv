"""Comparison sheets for scripts/blender-kit/trial.mjs.

    python3 scripts/blender-kit/sheets.py build/kit-trial

Per spec: <spec>-full-<view>-<hour>.jpg (one row, every column at full
resolution), <spec>-sheet.jpg (every view and hour, half size) and a compact
contact sheet of every spec (contact.jpg), plus index.md with triangles, draw
calls and source per shot. If build/kit-trial/studio/<spec>-<column>-<view>.png
exist (scripts/blender-kit/studio.py) they get their own studio sheet.
"""
import json, os, sys
from PIL import Image, ImageDraw

src = sys.argv[1]
out = os.path.join(src, 'sheets')
os.makedirs(out, exist_ok=True)
meta = json.load(open(os.path.join(src, 'shots.json')))
cols = [c['name'] for c in meta['columns']]
labels = {c['name']: c['label'] for c in meta['columns']}
by = {}
for s in meta['shots']:
    by[(s['spec'], s['view'], s['hour'], s['column'])] = s
BG, FG, HI = (24, 18, 40), (255, 255, 255), (255, 214, 102)


def row(spec, view, hour, scale=1.0):
    ims = []
    for c in cols:
        s = by.get((spec, view, hour, c))
        if not s:
            return None
        im = Image.open(os.path.join(src, 'shots', c, s['file'])).convert('RGB')
        if scale != 1.0:
            im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
        ims.append((c, s, im))
    w, h = ims[0][2].size
    bar = 26
    r = Image.new('RGB', (w * len(ims) + 6 * (len(ims) - 1), h + bar), BG)
    d = ImageDraw.Draw(r)
    for i, (c, s, im) in enumerate(ims):
        x = i * (w + 6)
        r.paste(im, (x, bar))
        d.text((x + 6, 7), f"{labels[c]}  |  {view} {hour}h  |  {s.get('tris', '?')} tris, {s.get('draws', '?')} draws, {s.get('source', '?')}",
               fill=HI if c == 'kit' else FG)
    return r


def stack(rows, path, q=82):
    rows = [r for r in rows if r]
    if not rows:
        return None
    W = max(r.width for r in rows)
    sheet = Image.new('RGB', (W, sum(r.height for r in rows)), BG)
    y = 0
    for r in rows:
        sheet.paste(r, (0, y))
        y += r.height
    sheet.save(path, quality=q)
    return sheet


lines = ['# Construction-kit trial', '', 'Columns: ' + ', '.join(labels[c] for c in cols) +
         '. Same spot, camera, paint, hour and level (game renderer, SwiftShader, 915x412 phone viewport).', '']
contact = []
for spec, model in meta['pairs']:
    keys = sorted({(s['view'], s['hour']) for s in meta['shots'] if s['spec'] == spec}, key=lambda k: (k[1], k[0]))
    order = ['f3q', 'r3q', 'side', 'front', 'rear', 'drive', 'medium', 'chase', 'cockpit']
    keys.sort(key=lambda k: (k[1], order.index(k[0]) if k[0] in order else 99))
    for view, hour in keys:
        name = f"{spec}-full-{view}-{str(hour).replace('.', 'h')}.jpg"
        r = row(spec, view, hour)
        if r:
            r.save(os.path.join(out, name), quality=88)
            lines.append(f'- [{name}]({name})')
    stack([row(spec, v, h, 0.5) for v, h in keys], os.path.join(out, f'{spec}-sheet.jpg'))
    lines.append(f'- [{spec}-sheet.jpg]({spec}-sheet.jpg): every view and hour')
    contact += [row(spec, v, h, 0.32) for v, h in keys if (v in ('f3q', 'r3q', 'side', 'drive') and h == keys[0][1])]
    # studio sheet, if rendered
    sd = os.path.join(src, 'studio')
    if os.path.isdir(sd):
        srows = []
        for view in ('f3q', 'r3q', 'side', 'front', 'rear'):
            ims = [(c, os.path.join(sd, f'{model}-{c}-{view}.png')) for c in cols]
            if not all(os.path.exists(p) for _, p in ims):
                continue
            ims = [(c, Image.open(p).convert('RGB')) for c, p in ims]
            w, h = ims[0][1].size
            r = Image.new('RGB', (w * len(ims) + 6 * (len(ims) - 1), h + 26), BG)
            d = ImageDraw.Draw(r)
            for i, (c, im) in enumerate(ims):
                r.paste(im, (i * (w + 6), 26))
                d.text((i * (w + 6) + 6, 7), f'{labels[c]}  |  studio {view} (neutral light, identical camera)', fill=HI if c == 'kit' else FG)
            srows.append(r)
        if srows:
            stack(srows, os.path.join(out, f'{spec}-studio.jpg'))
            lines.append(f'- [{spec}-studio.jpg]({spec}-studio.jpg): studio, neutral light')
stack(contact, os.path.join(out, 'contact.jpg'), 80)
lines += ['', '| spec | view | hour | ' + ' | '.join(labels[c] + ' tris / draws' for c in cols) + ' |', '|---|---|---|' + '---|' * len(cols)]
for (spec, view, hour) in sorted({(s['spec'], s['view'], s['hour']) for s in meta['shots']}):
    cells = []
    for c in cols:
        s = by.get((spec, view, hour, c))
        cells.append(f"{s['tris']} / {s['draws']} ({s['source']})" if s else '-')
    lines.append(f'| {spec} | {view} | {hour} | ' + ' | '.join(cells) + ' |')
open(os.path.join(out, 'index.md'), 'w').write('\n'.join(lines) + '\n')
print('sheets ->', out)
