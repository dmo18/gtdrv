"""Prepare real photographed skies (ambientCG, CC0 only) for the game's sky dome.

For each sky id: check the asset page states CC0, download the 4K package,
keep the upper half of the tone-mapped panorama (the ground is never shown),
measure where the sun is, and write <out>/<slot>.jpg plus <out>/manifest.json
(source, license, check date, sun position, size).

Usage: python3 -I scripts/cc0/sky.py <out dir> slot=AssetId[@width] ...
       python3 -I scripts/cc0/sky.py public/sky noon=DaySkyHDRI047B overcast=DaySkyHDRI021B@2048
With no slots it rebuilds the set in SKIES.
"""
import datetime, io, json, os, sys, urllib.request, zipfile
from PIL import Image, ImageFilter

API = 'https://ambientcg.com/api/v2/full_json?id={}&include=downloadData'
WIDTH = 4096
QUALITY = 80
# The game's set: slot, asset, width. Featureless skies ship at half size.
SKIES = [
  ('dawn', 'MorningSkyHDRI007B', 2048), ('morning', 'MorningSkyHDRI005B', 4096),
  ('noon', 'DaySkyHDRI047B', 4096), ('afternoon', 'DaySkyHDRI008B', 4096),
  ('sunset', 'EveningSkyHDRI022B', 4096), ('dusk', 'EveningSkyHDRI016B', 2048),
  ('night', 'NightSkyHDRI016B', 2048), ('overcast', 'DaySkyHDRI021B', 2048),
  ('storm', 'DaySkyHDRI020B', 2048),
]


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


def horizon_of(im):
  """Mean color of the sky just above the horizon (7 to 9 degrees up) and how
  high anything dark (trees, roofs) stands above the horizon, in degrees."""
  w, h = im.size
  band = im.crop((0, int(h * (1 - 9 / 90)), w, int(h * (1 - 7 / 90)))).resize((1, 1), Image.BOX).getpixel((0, 0))
  small = im.convert('L').resize((360, 90), Image.BOX)
  px = small.load()
  clutter = 0
  for x in range(360):
    ref = px[x, 70]  # 19 degrees up: sky for certain
    for y in range(89, 70, -1):
      if px[x, y] < ref * 0.45 - 4:
        clutter = max(clutter, 90 - y)
      else:
        break
  return list(band), clutter


def main(out, pairs):
  os.makedirs(out, exist_ok=True)
  today = datetime.date.today().isoformat()
  path = f'{out}/manifest.json'
  skies = {s['slot']: s for s in json.load(open(path))['skies']} if os.path.exists(path) else {}
  for slot, aid, width in pairs:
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
    if w != width:
      im = im.resize((width, width // 4), Image.LANCZOS)
    im.save(f'{out}/{slot}.jpg', quality=QUALITY)
    turn, elev, strength = sun_of(im)
    horizon, clutter = horizon_of(im)
    skies[slot] = {
      'slot': slot, 'assetId': aid, 'file': f'{slot}.jpg', 'source': f'https://ambientcg.com/view?id={aid}',
      'download': link, 'license': 'CC0 1.0 Universal', 'licenseUrl': 'https://docs.ambientcg.com/license/',
      'licenseChecked': today, 'licenseEvidence': 'asset page states CC0', 'attributionRequired': False,
      'size': list(im.size), 'bytes': os.path.getsize(f'{out}/{slot}.jpg'),
      'sunTurn': turn, 'sunElevation': elev, 'sunStrength': strength,
      'horizon': horizon, 'horizonClutterDeg': clutter,
    }
    print('ok', slot, aid, skies[slot]['bytes'], 'sun', turn, elev, strength, 'horizon', horizon, 'clutter', clutter)
  json.dump({'note': 'Real photographed skies, CC0 only. Made by scripts/cc0/sky.py; do not edit by hand.',
             'skies': [skies[k] for k in sorted(skies)]}, open(path, 'w'), indent=2)


if __name__ == '__main__':
  args = []
  for a in sys.argv[2:]:
    if '=' in a:
      slot, rest = a.split('=', 1)
      aid, _, width = rest.partition('@')
      args.append((slot, aid, int(width or WIDTH)))
  main(sys.argv[1], args or SKIES)
