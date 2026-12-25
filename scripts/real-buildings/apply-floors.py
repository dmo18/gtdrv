"""Dev-time tool (docs/REAL_BUILDINGS.md "Heights from the floor count"):
a Miami Beach hotel, condominium, shop or office block whose height in the
map file was never measured (no `hs` source) and is far too low for the
floors the county records, takes floors x 3.2 m. Never run at runtime.

    python scripts/real-buildings/apply-floors.py [--dry]

Only the parcel's largest building, only where the recorded floor area
fills at least 45 % of that many floors of its outline (else the floors are a
tower on part of it, and where it stands is not in the record), and never a
building the map gives parts or eight levels or more. Then run
node scripts/split-map.mjs. Needs shapely, and the cache of
fetch-records.mjs.
"""
import json, re, sys
from pathlib import Path
from shapely.geometry import Polygon
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[2]
MAP = ROOT / 'src' / 'world' / 'data' / 'miami.json'
SOURCE = 'hs 5: Miami-Dade County Property Appraiser floor count x 3.2 m (public record, provided as is)'


def dec(p):
    x = z = 0
    o = []
    for k in range(0, len(p), 2):
        x += p[k]
        z += p[k + 1]
        o.append((x / 10, z / 10))
    return o


text = MAP.read_text()
M = json.loads(text)
parts = {q.get('b') for q in M['parts']} | {q.get('of') for q in M['parts']}
polys, ids = [], []
for i, b in enumerate(M['buildings']):
    p = dec(b['p'])
    if len(p) > 2 and p[0][0] > 3000:
        polys.append(Polygon(p).buffer(0))
        ids.append(i)
tree, done = STRtree(polys), {}
partboxes = STRtree([Polygon(dec(q['p'])).buffer(0) for q in M['parts']])
for line in open(ROOT / 'build' / 'real-buildings' / 'parcels.ndjson'):
    P = json.loads(line)
    if not P['a']:
        continue
    q = Polygon(list(zip(P['p'][::2], P['p'][1::2]))).buffer(0)
    ks = [k for k in tree.query(q) if q.contains(polys[k].representative_point())]
    if not ks:
        continue
    k = max(ks, key=lambda n: polys[n].area)
    b, area = M['buildings'][ids[k]], polys[k].area
    t = b.get('t') or {}
    r = t.get('r') or 0
    floors, use = r // 1000 % 100, r // 100000 % 100
    if t.get('hs') or not 1 <= use <= 5 or floors < 3 or b['h'] >= floors * 2.4 or area < 220 or (t.get('lv') or 0) >= 8:
        continue
    if P['a'] * 0.0929 / floors < area * 0.45:
        continue
    if any(partboxes.geometries[n].intersection(polys[k]).area > 20 for n in partboxes.query(polys[k])):
        continue
    done[ids[k]] = round(floors * 3.2 * 2) / 2
for i, h in sorted(done.items()):
    b = M['buildings'][i]
    print(i, b['h'], '->', h, 'floors', b['t']['r'] // 1000 % 100, [round(v) for v in dec(b['p'])[0]])
    b['h'] = h
    b['t'].pop('g', None)
    b['t'].pop('lv', None)
    b['t']['hs'] = 5
print(len(done), 'heights from the floor count')
if '--dry' not in sys.argv:
    if SOURCE not in M['heightSources']:
        M['heightSources'].append(SOURCE)
    MAP.write_text(json.dumps(M, separators=(',', ':'), ensure_ascii=False) + ('\n' if text.endswith('\n') else ''))
