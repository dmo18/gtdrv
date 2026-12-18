# Before / after sheet for scripts/look-shots.mjs: one row a view, the old
# build left, the new one right, labeled.
# usage: python3 scripts/look-sheet.py BEFORE_DIR AFTER_DIR OUT.jpg [view ...]
import sys
from PIL import Image, ImageDraw, ImageFont

bdir, adir, out = sys.argv[1], sys.argv[2], sys.argv[3]
views = sys.argv[4:]
rows = []
for v in views:
    a = Image.open(f'{bdir}/{v}-before.jpg').convert('RGB')
    b = Image.open(f'{adir}/{v}-after.jpg').convert('RGB')
    rows.append((v, a, b))
W, H = rows[0][1].size
BAR = 30
sheet = Image.new('RGB', (W * 2 + 8, (H + BAR) * len(rows)), (26, 16, 40))
d = ImageDraw.Draw(sheet)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 18)
except OSError:
    font = ImageFont.load_default()
for i, (v, a, b) in enumerate(rows):
    y = i * (H + BAR)
    d.text((8, y + 5), f'{v}: before (live 0.58.39)', fill=(247, 208, 70), font=font)
    d.text((W + 16, y + 5), f'{v}: after (look pass)', fill=(39, 181, 176), font=font)
    sheet.paste(a, (0, y + BAR))
    sheet.paste(b, (W + 8, y + BAR))
sheet.save(out, quality=85)
