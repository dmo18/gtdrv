"""Fetch CC0 assets from ambientCG, verify license per asset, downscale.

Usage: python3 -I scripts/cc0/fetch.py <out_dir> [size]
Writes <out_dir>/<id>/{color,normal,roughness}.jpg (or sky.hdr) and
<out_dir>/manifest.json. Dev-time only; the game never fetches at runtime.
"""
import io, json, re, sys, urllib.request, zipfile, datetime
from PIL import Image

ASSETS = {  # id: intended use
  'Asphalt031': 'street asphalt (roads)',
  'Road007': 'lane-marked road reference',
  'PaintedPlaster017': 'Art Deco stucco walls (tint pastel: pink, mint, turquoise, lemon)',
  'Plaster001': 'plain stucco walls',
  'Ground054': 'beach sand',
  'Concrete046': 'American concrete sidewalks (score joints added in kit)',
  'Tiles141': 'pool deck / hotel tiles',
  'Terrazzo013': 'Miami Art Deco lobby and plaza terrazzo',
  'Planks037A': 'beach boardwalk and lifeguard stand planks',
  'Rubber004': 'tire sidewalls (vehicle kit)',
  'DaySkyHDRI069A': 'daytime sky lighting (Blender Lab renders)',
  'EveningSkyHDRI049A': 'sunset sky lighting (Blender Lab renders)',
}
MAPS = {'Color': 'color', 'NormalGL': 'normal', 'Roughness': 'roughness'}
API = 'https://ambientcg.com/api/v2/full_json?id={}&include=downloadData'

def get(url):
  req = urllib.request.Request(url, headers={'User-Agent': 'asset-fetch'})
  return urllib.request.urlopen(req, timeout=120).read()

def main(out, size):
  today = datetime.date.today().isoformat()
  manifest = []
  for aid, use in ASSETS.items():
    page = get(f'https://ambientcg.com/view?id={aid}').decode('utf8', 'replace')
    if 'CC0' not in page:
      print('SKIP (no CC0 on page):', aid); continue
    meta = json.loads(get(API.format(aid)))['foundAssets'][0]
    hdri = meta['dataType'] == 'HDRI'
    want = '1K' if hdri else '1K-JPG'
    link = next(f['downloadLink'] for c in meta['downloadFolders']['default']['downloadFiletypeCategories'].values()
                for f in c['downloads'] if f['attribute'] == want)
    z = zipfile.ZipFile(io.BytesIO(get(link)))
    d = f'{out}/{aid}'; import os; os.makedirs(d, exist_ok=True)
    files = []
    for n in z.namelist():
      if hdri and n.endswith('_HDR.exr'):
        open(f'{d}/sky.exr', 'wb').write(z.read(n)); files.append('sky.exr')
      m = re.search(r'_(Color|NormalGL|Roughness)\.jpg$', n)
      if m and not hdri:
        im = Image.open(io.BytesIO(z.read(n))).convert('L' if m[1] == 'Roughness' else 'RGB')
        im = im.resize((size, size), Image.LANCZOS)
        name = MAPS[m[1]] + '.jpg'; im.save(f'{d}/{name}', quality=82); files.append(name)
    manifest.append({'assetId': aid, 'type': meta['dataType'], 'source': f'https://ambientcg.com/view?id={aid}',
      'download': link, 'license': 'CC0 1.0 Universal', 'licenseUrl': 'https://docs.ambientcg.com/license/',
      'licenseChecked': today, 'licenseEvidence': 'asset page states CC0', 'files': sorted(files),
      'resolution': '1K EXR' if hdri else f'{size}px JPG', 'intendedUse': use, 'usedIn': [], 'promoted': False})
    print('ok', aid, files)
  json.dump({'note': 'Only CC0 assets. Verify each new asset license separately before adding.', 'assets': manifest},
            open(f'{out}/manifest.json', 'w'), indent=2)

def verify(out):
  """Add licensing, attribution, size and mobile-fit checks to the manifest."""
  import os
  path = f'{out}/manifest.json'
  data = json.load(open(path))
  for a in data['assets']:
    d = f"{out}/{a['assetId']}"
    sizes, dims = {}, {}
    for f in a['files']:
      sizes[f] = os.path.getsize(f'{d}/{f}')
      if f.endswith('.jpg'):
        dims[f] = list(Image.open(f'{d}/{f}').size)
    total = sum(sizes.values())
    sky = a['type'] == 'HDRI'
    a['verification'] = {
      'licenseIsCC0': a['license'].startswith('CC0'),
      'attributionRequired': False,
      'bytes': sizes, 'totalBytes': total, 'dimensions': dims,
      'shippedInRuntime': False,
      'mobileFit': ('Blender Lab only; never bundled (EXR, dev-time lighting)' if sky else
                    'fits Low budget: 512px, <=256 KB per set; bake into atlases or shared '
                    'materials before any runtime use, with before/after evidence'),
      'withinBudget': sky or (total <= 256 * 1024 and all(max(v) <= 512 for v in dims.values())),
    }
  json.dump(data, open(path, 'w'), indent=2)
  bad = [a['assetId'] for a in data['assets'] if not (a['verification']['licenseIsCC0'] and a['verification']['withinBudget'])]
  print('verify:', 'all pass' if not bad else f'FAIL {bad}')


if __name__ == '__main__':
  if sys.argv[1] == '--verify':
    verify(sys.argv[2]); sys.exit(0)
  main(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 512)
  verify(sys.argv[1])
