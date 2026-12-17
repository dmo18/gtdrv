"""Contact sheets of scripts/ui-sweep.mjs: every view at one phone size, 4 per
row, each labelled with its view and its failed checks (red) from report.json.
Usage: python scripts/ui-sweep-sheet.py [build/ui-sweep] [--only id,id]"""
import glob
import json
import os
import sys

from PIL import Image, ImageDraw

args = [a for a in sys.argv[1:] if not a.startswith('--')]
src = args[0] if args else 'build/ui-sweep'
only = None
if '--only' in sys.argv:
    only = set(sys.argv[sys.argv.index('--only') + 1].split(','))
def label(f, size):
    """The view id: the file name without the size and a 3-digit order number (ui-sweep) if any."""
    n = os.path.basename(f)[len(size) + 1:-4]
    return n[4:] if n[:3].isdigit() and n[3:4] == '-' else n


report = json.load(open(os.path.join(src, 'report.json')))
issues = {}
for v in report['views']:
    if v.get('skipped') or v.get('missing'):
        continue
    bad = [k for k in ('inaccessible', 'small', 'overlap', 'clipped') if v.get(k)]
    issues[v['file']] = ', '.join(k + ' ' + str(len(v[k])) for k in bad)
for size in report['sizes']:
    files = sorted(f for f in glob.glob(os.path.join(src, size + '-*.jpg')))
    if only:
        files = [f for f in files if label(f, size) in only]
    if not files:
        continue
    tw = 480
    first = Image.open(files[0])
    th = round(first.height * tw / first.width)
    cols = 4
    rows = (len(files) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * (th + 20)), (24, 18, 40))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        x, y = (i % cols) * tw, (i // cols) * (th + 20)
        sheet.paste(Image.open(f).convert('RGB').resize((tw, th)), (x, y + 20))
        name = os.path.basename(f)
        d.text((x + 4, y + 4), label(f, size), fill=(255, 220, 120))
        if issues.get(name):
            d.text((x + 200, y + 4), issues[name], fill=(255, 110, 110))
    tag = '-only' if only else ''
    sheet.save(os.path.join(src, 'sheet-' + size + tag + '.jpg'), quality=78)
    print('sheet', size, len(files), 'views')
