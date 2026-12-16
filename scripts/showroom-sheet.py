"""Contact sheet of scripts/showroom-shots.mjs: every car up close, 4 per row,
one sheet per phone size. Usage: python scripts/showroom-sheet.py [build/showroom]"""
import glob
import os
import sys

from PIL import Image, ImageDraw

src = sys.argv[1] if len(sys.argv) > 1 else 'build/showroom'
sizes = sorted({os.path.basename(f).split('-')[0] for f in glob.glob(os.path.join(src, '*-car-*.jpg'))})
for size in sizes:
    files = sorted(glob.glob(os.path.join(src, size + '-car-*.jpg')))
    tw = 460
    first = Image.open(files[0])
    th = round(first.height * tw / first.width)
    cols = 4
    rows = (len(files) + cols - 1) // cols
    sheet = Image.new('RGB', (cols * tw, rows * (th + 18)), (24, 18, 40))
    d = ImageDraw.Draw(sheet)
    for i, f in enumerate(files):
        x, y = (i % cols) * tw, (i // cols) * (th + 18)
        sheet.paste(Image.open(f).convert('RGB').resize((tw, th)), (x, y + 18))
        d.text((x + 4, y + 3), os.path.basename(f)[len(size) + 5:-4], fill=(255, 220, 120))
    sheet.save(os.path.join(src, 'contact-' + size + '.jpg'), quality=80)
    print('contact sheet', size, len(files), 'cars')
