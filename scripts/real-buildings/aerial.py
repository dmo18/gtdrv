"""Dev-time tool (docs/REAL_BUILDINGS.md "From the aerial picture"): reads
what the public domain aerial photo of Miami Beach shows from above and
writes it as plain data: every building's real roof color. (Paved lots were
tried too, 2026-12-25: what it found beyond the map's own parking areas was
pools, courts and roofs, so those are not read from the picture.)
Never imported by src/, never run at runtime.

    python scripts/real-buildings/aerial.py fetch     the tiles (cached)
    python scripts/real-buildings/aerial.py apply     src/world/aerial.gen.js
    python scripts/real-buildings/aerial.py overlay x0 z0 x1 z1 out.jpg

Picture: USGS The National Map, "USGS Imagery Only" (NAIP, public domain),
https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly .
Nothing of the picture itself is kept in the repository or the game.
Needs numpy, pillow, shapely.
"""
import json, math, sys, time, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'build' / 'real-buildings'
TILES = CACHE / 'aerial'
URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/export'
# Miami Beach as fetch-records.mjs BOX holds it.
W, S, E, N = -80.168, 25.744, -80.115, 25.827
TW, TH = 1500, 1080  # pixels a tile
DX = DY = 6e-6  # degrees a pixel, the same both ways (the service widens any other box): 0.60 by 0.67 m
LAT0, LON0, R = 25.78, -80.18, 6371008.8  # the projection of scripts/fetch-map.mjs
KX = math.pi / 180 * R * math.cos(math.radians(LAT0))
KZ = math.pi / 180 * R
NX, NY = math.ceil((E - W) / (TW * DX)), math.ceil((N - S) / (TH * DY))


def tile(i, j):
    f = TILES / f'{i}-{j}.jpg'
    if f.exists() and f.stat().st_size > 3000:
        return True
    w, n = W + i * TW * DX, N - j * TH * DY
    q = urllib.parse.urlencode({'bbox': f'{w},{n - TH * DY},{w + TW * DX},{n}', 'bboxSR': 4326, 'imageSR': 4326, 'size': f'{TW},{TH}', 'format': 'jpg', 'f': 'image'})
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{URL}?{q}', headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'}), timeout=90) as r:
                b = r.read()
            if b[:2] == b'\xff\xd8':
                f.write_bytes(b)
                return True
        except OSError:
            pass
        time.sleep(3 * (k + 1))
    return False


def fetch():
    TILES.mkdir(parents=True, exist_ok=True)
    jobs = [(i, j) for j in range(NY) for i in range(NX)]
    with ThreadPoolExecutor(3) as ex:
        ok = list(ex.map(lambda t: tile(*t), jobs))
    print(f'aerial: {sum(ok)} of {len(jobs)} tiles')
    if not all(ok):
        sys.exit('missing tiles: ' + ' '.join(map(str, [t for t, o in zip(jobs, ok) if not o])))


def dec(p):
    x = z = 0
    o = []
    for k in range(0, len(p), 2):
        x += p[k]
        z += p[k + 1]
        o.append((x / 10, z / 10))
    return o


_cache = {}


def _tile(i, j):
    if (i, j) not in _cache:
        if len(_cache) > 24:
            _cache.pop(next(iter(_cache)))
        f = TILES / f'{i}-{j}.jpg'
        _cache[(i, j)] = np.asarray(Image.open(f).convert('RGB')) if f.exists() else np.zeros((TH, TW, 3), np.uint8)
    return _cache[(i, j)]


def px(x, z):
    """Map meters to pixels of the whole picture."""
    return ((LON0 + x / KX) - W) / DX, (N - (LAT0 - z / KZ)) / DY


def crop(x0, z0, x1, z1):
    """The picture over a box of map meters, and its left and top pixel."""
    a, b = px(x0, z0)
    c, d = px(x1, z1)
    a, b, c, d = int(a), int(b), int(c) + 1, int(d) + 1
    if a < 0 or b < 0 or c >= NX * TW or d >= NY * TH:
        return None, a, b
    out = np.zeros((d - b, c - a, 3), np.uint8)
    for j in range(b // TH, (d - 1) // TH + 1):
        for i in range(a // TW, (c - 1) // TW + 1):
            y0, y1, xx0, xx1 = max(b, j * TH), min(d, (j + 1) * TH), max(a, i * TW), min(c, (i + 1) * TW)
            out[y0 - b:y1 - b, xx0 - a:xx1 - a] = _tile(i, j)[y0 - j * TH:y1 - j * TH, xx0 - i * TW:xx1 - i * TW]
    return out, a, b


def under(poly):
    """The pixels (n x 3, int) under a shapely polygon, or None."""
    from shapely.geometry import MultiPolygon
    if poly.is_empty:
        return None
    im, a, b = crop(*poly.bounds)
    if im is None:
        return None
    m = Image.new('1', (im.shape[1], im.shape[0]))
    d = ImageDraw.Draw(m)
    for g in (poly.geoms if isinstance(poly, MultiPolygon) else [poly]):
        d.polygon([(u - a, v - b) for u, v in (px(x, z) for x, z in g.exterior.coords)], fill=1)
        for h in g.interiors:
            d.polygon([(u - a, v - b) for u, v in (px(x, z) for x, z in h.coords)], fill=0)
    return im[np.asarray(m)].astype(int)


# The roof colors kept: a small set, each a flat paint for the game's light.
ROOFS = [0xaa7766, 0x996655, 0x775544, 0xbb9988, 0xf0eee8, 0xdad8d2, 0xbab8b2, 0x969490, 0x6c6b69, 0x7fa595, 0x7693ad]


def roof(p):
    """The index in ROOFS of what the pixels p of a roof show, or -1 (trees, too few)."""
    if p is None or len(p) < 25:
        return -1
    r, g, b = p[:, 0], p[:, 1], p[:, 2]
    lum = (r * 3 + g * 5 + b * 2) / 10
    tree = (g > r + 4) & (g > b + 8) & (lum < 125)
    shade = lum < 62
    ok = ~(tree | shade)
    if ok.sum() < max(20, len(p) * 0.3):
        return -1
    warm = r - b
    clay = ok & (warm > 20) & (r > g + 9)
    if clay.sum() > ok.sum() * 0.45:
        m = np.median(p[clay], axis=0)
        l = (m[0] * 3 + m[1] * 5 + m[2] * 2) / 10
        if m[0] - m[1] < 20 and l > 138:
            return 3
        return 0 if l > 134 else 1 if l > 104 else 2
    rest = ok & ~clay
    m = np.median(p[rest], axis=0)
    l = (m[0] * 3 + m[1] * 5 + m[2] * 2) / 10
    if m[2] - m[0] > 22:
        return 10
    if m[1] - m[0] > 16 and m[1] - m[2] > -6 and l > 100:
        return 9
    return 4 if l > 208 else 5 if l > 180 else 6 if l > 150 else 7 if l > 112 else 8


def analyse():
    from shapely.geometry import Polygon
    M = json.loads((ROOT / 'src/world/data/miami.json').read_text())
    x0, x1, z0, z1 = (W - LON0) * KX, (E - LON0) * KX, -(N - LAT0) * KZ, -(S - LAT0) * KZ
    ids, bp = [], []
    for k, b in enumerate(M['buildings']):
        pts = dec(b['p'])
        if len(pts) < 3:
            continue
        x, z = pts[0]
        if x0 < x < x1 and z0 < z < z1:
            ids.append(k)
            bp.append(Polygon(pts).buffer(0))
    roofs = {}
    for k, g in zip(ids, bp):
        q = roof(under(g.buffer(-1.5) if g.buffer(-1.5).area > 20 else g))
        if q >= 0:
            roofs[k] = q
    return M, ids, bp, roofs


def overlay(x0, z0, x1, z1, out):
    M, ids, bp, roofs = analyse()
    im, a, b = crop(x0, z0, x1, z1)
    im = Image.fromarray(im).resize((im.shape[1] * 2, im.shape[0] * 2), 3)
    d = ImageDraw.Draw(im)
    P = lambda g: [((u - a) * 2, (v - b) * 2) for u, v in (px(x, z) for x, z in g.exterior.coords)]
    for k, g in zip(ids, bp):
        if g.geom_type == 'Polygon' and g.bounds[2] > x0 and g.bounds[0] < x1 and g.bounds[3] > z0 and g.bounds[1] < z1:
            d.line(P(g), fill='yellow', width=1)
            if k in roofs:
                q = ROOFS[roofs[k]]
                c = P(g.centroid.buffer(3.5))
                d.polygon(c, fill=(q >> 16, q >> 8 & 255, q & 255), outline='black')
    for q in M['parking']:
        d.line([((u - a) * 2, (v - b) * 2) for u, v in (px(x, z) for x, z in dec(q['p']))], fill='cyan', width=3)
    im.save(out, quality=85)
    print(len(ids), 'buildings', len(roofs), 'roofs')


OUT = ROOT / 'src' / 'world' / 'aerial.gen.js'


def apply():
    M, ids, bp, roofs = analyse()
    lo, hi = min(roofs), max(roofs)
    s = ''.join('0123456789a'[roofs[k]] if k in roofs else '.' for k in range(lo, hi + 1))
    c12 = [((c >> 16) + 8) // 17 << 8 | ((c >> 8 & 255) + 8) // 17 << 4 | ((c & 255) + 8) // 17 for c in ROOFS]
    OUT.write_text(f"""// Generated by scripts/real-buildings/aerial.py from the public domain
// aerial photo of The National Map (USGS, NAIP; docs/REAL_BUILDINGS.md). Do
// not edit by hand. Pure data: no three.js, no DOM.
// The real roof color of {len(roofs)} Miami Beach buildings: one character a
// building from footprint id ROOF_FROM on (the building's index in the whole
// map file), an index into ROOF_COLORS (12-bit, as the `rc` tag of
// world/buildlook.js), '.' for none read (trees over it, too small).
export const ROOF_COLORS = [{', '.join(map(hex, c12))}];
export const ROOF_FROM = {lo};
export const ROOF_CODES = '{s}';
/** The 12-bit roof color of footprint id, or -1. */
export function aerialRoof(id) {{
  const c = ROOF_CODES.charCodeAt(id - ROOF_FROM); // (NaN past either end)
  return c >= 97 ? ROOF_COLORS[c - 87] : c >= 48 ? ROOF_COLORS[c - 48] : -1;
}}
""")
    from collections import Counter
    print(len(ids), 'buildings', len(roofs), 'roofs', Counter(roofs.values()))


if __name__ == '__main__':
    if sys.argv[1:2] == ['apply']:
        apply()
    if sys.argv[1:2] == ['fetch']:
        fetch()
    elif sys.argv[1:2] == ['overlay']:
        overlay(*map(float, sys.argv[2:6]), sys.argv[6])
