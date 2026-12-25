"""Prepare real photographed skies (ambientCG, CC0 only) for the game's sky dome.

For each sky id: check the asset page states CC0, download the 4K package,
keep the upper half of the tone-mapped panorama (the ground is never shown),
measure where the sun is, and write <out>/<slot>.jpg plus <out>/manifest.json
(source, licence, check date, sun position, size).

Usage: python3 -I scripts/cc0/sky.py <out dir> slot=AssetId [slot=AssetId ...]
       python3 -I scripts/cc0/sky.py assets/sky noon=DaySkyHDRI069A
"""
import datetime, io, json, os, sys, urllib.request, zipfile
from PIL import Image, ImageFilter

API = 'https://ambientcg.com/api/v2/full_json?id={}&include=downloadData'
WIDTH = 4096
QUALITY = 82


def get(url):
  req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch'})
  return urllib.request.urlopen(req, timeout=300).read()


def sun_of(im):
  """Brightest spot of the upper half: (turns across the picture 0..1, elevation 0 horizon..1 zenith, strength 0..1)."""
  small = im.convert('L').resize((256, 64), Image.BILINEAR).filter(ImageFilter.GaussianBlur(2))
  px = small.load()
  best, bx, by = -1, 0, 0
  for y in range(64):
    for x in range(256):
      if px[x, y] > best:
        best, bx, by = px[x, y], x, y
  return round((bx + 0.5) / 256, 4), round(1 - (by + 0.5) / 64, 4), round(best / 255, 3)


def main(out, pairs):
  os.makedirs(out, exist_ok=True)
  today = datetime.date.today().isoformat()
  path = f'{out}/manifest.json'
  skies = {s['slot']: s for s in json.load(open(path))['skies']} if os.path.exists(path) else {}
  for slot, aid in pairs:
    if not slot.isalnum() or not aid.isalnum():
      print('SKIP (bad name):', slot, aid); continue
    page = get(f'https://ambientcg.com/view?id={aid}').decode('utf8', 'replace')
    if 'CC0' not in page:
      print('SKIP (no CC0 on page):', aid); continue
    meta = json.loads(get(API.format(aid)))['foundAssets'][0]
    if meta['dataType'] != 'HDRI':
      print('SKIP (not a sky):', aid); continue
    link = next(f['downloadLink'] for c in meta['downloadFolders']['default']['downloadFiletypeCategories'].values()
                for f in c['downloads'] if f['attribute'] == '4K')
    z = zipfile.ZipFile(io.BytesIO(get(link)))
    name = next(n for n in z.namelist() if n.endswith('_TONEMAPPED.jpg'))
    im = Image.open(io.BytesIO(z.read(name))).convert('RGB')
    w, h = im.size
    im = im.crop((0, 0, w, h // 2))
    if w != WIDTH:
      im = im.resize((WIDTH, WIDTH // 4), Image.LANCZOS)
    im.save(f'{out}/{slot}.jpg', quality=QUALITY)
    turn, elev, strength = sun_of(im)
    skies[slot] = {
      'slot': slot, 'assetId': aid, 'file': f'{slot}.jpg', 'source': f'https://ambientcg.com/view?id={aid}',
      'download': link, 'license': 'CC0 1.0 Universal', 'licenseUrl': 'https://docs.ambientcg.com/license/',
      'licenseChecked': today, 'licenseEvidence': 'asset page states CC0', 'attributionRequired': False,
      'size': list(im.size), 'bytes': os.path.getsize(f'{out}/{slot}.jpg'),
      'sunTurn': turn, 'sunElevation': elev, 'sunStrength': strength,
    }
    print('ok', slot, aid, skies[slot]['bytes'], 'sun', turn, elev, strength)
  json.dump({'note': 'Real photographed skies, CC0 only. Made by scripts/cc0/sky.py; do not edit by hand.',
             'skies': [skies[k] for k in sorted(skies)]}, open(path, 'w'), indent=2)


if __name__ == '__main__':
  main(sys.argv[1], [a.split('=', 1) for a in sys.argv[2:] if '=' in a])
