import sys, json, os
from PIL import Image, ImageDraw, ImageFont
# Vehicle card: the candidate beside production in the same game shots.
# usage: card.py <labdir> <spec> <title> <subtitle> <out>
d, M, title, sub, out = sys.argv[1:6]
views = [('f3q_13', 'Front 3/4, day'), ('r3q_13', 'Rear 3/4, day'), ('side_13', 'Side, day'), ('chase_13', 'Chase camera'), ('f3q_22', 'Front 3/4, night')]
low = [('close_13', 'Low, near level'), ('medium_13', 'Low, medium level'), ('far_13', 'Low, far level'),
       ('side2_13', 'Low, far side'), ('sideclose_13', 'Low, far side, near level'),
       ('sidemedium_13', 'Low, far side, medium level'), ('sidefar_13', 'Low, far side, far level')]
def font(s):
    for p in ('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/dejavu/DejaVuSans-Bold.ttf'):
        if os.path.exists(p): return ImageFont.truetype(p, s)
    return ImageFont.load_default()
W = 760
cells = []
for v, lab in views:
    row = []
    for src in ('production', 'normal'):
        p = f'{d}/game/{src}/{M}_{v}.jpg'
        im = Image.open(p).convert('RGB')
        w, h = im.size
        # car sits mid-frame: keep the central 70% width, 60% height
        im = im.crop((int(w * .15), int(h * .2), int(w * .85), int(h * .8))).resize((W, int(W * .6 * h / (.7 * w))))
        row.append(im)
    cells.append((lab, row))
for v, lab in low:
    a, b = f'{d}/game/low/production-{M}_{v}.jpg', f'{d}/game/low/{M}_{v}.jpg'
    if os.path.exists(a) and os.path.exists(b):
        row = []
        for p in (a, b):
            im = Image.open(p).convert('RGB')
            w, h = im.size
            im = im.crop((int(w * .15), int(h * .2), int(w * .85), int(h * .8))).resize((W, int(W * .6 * h / (.7 * w))))
            row.append(im)
        cells.append((lab, row))
ch = cells[0][1][0].height
H = 130 + len(cells) * (ch + 34)
o = Image.new('RGB', (W * 2 + 30, H), (24, 22, 34))
g = ImageDraw.Draw(o)
g.text((14, 12), title, font=font(40), fill=(255, 200, 90))
g.text((14, 62), sub, font=font(20), fill=(200, 230, 230))
g.text((14 + W // 2 - 80, 98), 'IN GAME NOW', font=font(22), fill=(230, 230, 230))
g.text((24 + W + W // 2 - 90, 98), 'NEW (candidate)', font=font(22), fill=(64, 224, 208))
y = 130
for lab, row in cells:
    o.paste(row[0], (10, y)); o.paste(row[1], (20 + W, y))
    g.text((14, y + ch + 4), lab, font=font(18), fill=(180, 180, 190))
    y += ch + 34
o.save(out, quality=88)
