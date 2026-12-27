"""Dev-time tool (docs/REAL_BUILDINGS.md "The ground"): the real curb lines,
sidewalks, street lights, bus shelters, signals and trees of Miami Beach from
Miami-Dade County's open data (public record, provided as is).
Never imported by src/, never run at runtime.

    python scripts/real-buildings/ground.py fetch     build/real-buildings/ground/<layer>.json (cached)
    node scripts/real-buildings/street-edges.mjs --guessed
    python scripts/real-buildings/ground.py streets   src/world/realstreets.gen.js: every street's real width and place
    node scripts/real-buildings/street-edges.mjs
    python scripts/real-buildings/ground.py check     how much of the street length fits the real curbs

Only shapes and the plain attributes named in LAYERS are asked for: no
owners, addresses or permit numbers.
"""
import json, math, sys, time, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'build' / 'real-buildings' / 'ground'
SERVER = 'https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services'
BOX = (-80.168, 25.744, -80.115, 25.827)  # Miami Beach as fetch-records.mjs BOX holds it
LAYERS = {'pavement': ('EdgeOfPavement2019_gdb', ['LINE_TYPE']), 'pavement2013': ('EdgeOfPavement_gdb', ['LINE_TYPE']), 'sidewalk': ('Sidewalk_gdb', []),
          'lights': ('StreetLightInventory_gdb', []), 'shelters': ('BusShelter_gdb', []), 'stops': ('BusStops_gdb', []),
          'signals': ('TrafficSignals_gdb', []), 'trees': ('TreeInventory11032018', []), 'bikes': ('BikeLane_gdb', [])}
LAT0, LON0, R = 25.78, -80.18, 6371008.8  # the projection of scripts/fetch-map.mjs
KX, KZ = math.pi / 180 * R * math.cos(math.radians(LAT0)), math.pi / 180 * R


def ask(url, **q):
    for k in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{url}?{urllib.parse.urlencode({**q, "f": "json"})}', headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'}), timeout=60) as r:
                j = json.load(r)
            if 'error' not in j:
                return j
            err = j['error']
        except (OSError, ValueError) as e:
            err = e
        time.sleep(2 * (k + 1))
    raise SystemExit(f'{url}: {err}')


def layer(name):
    out = CACHE / f'{name}.json'
    if out.exists():
        return name, len(json.loads(out.read_text()))
    svc, fields = LAYERS[name]
    base = f'{SERVER}/{svc}/FeatureServer/0'
    oid = ask(base)['objectIdField']
    items, at = [], 0
    while True:
        j = ask(base + '/query', where='1=1', geometry=','.join(map(str, BOX)), geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects',
                outFields=','.join(fields) or oid, outSR=4326, orderByFields=oid, resultOffset=at, resultRecordCount=1000)
        for f in j.get('features', []):
            g = f.get('geometry') or {}
            m = lambda p: [round((p[0] - LON0) * KX, 2), round((LAT0 - p[1]) * KZ, 2)]
            parts = [[m(p) for p in part] for part in g.get('paths') or g.get('rings') or []] or ([[m((g['x'], g['y']))]] if 'x' in g else [])
            items.append({'k': [f['attributes'][a] for a in fields], 'p': parts})
        at += len(j.get('features', []))
        if not j.get('exceededTransferLimit'):
            break
    out.write_text(json.dumps(items, separators=(',', ':')))
    return name, len(items)


def fetch():
    CACHE.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(3) as ex:
        for name, n in ex.map(layer, LAYERS):
            print(f'{name}: {n}')


def curbs():
    from shapely.geometry import LineString
    from shapely.strtree import STRtree
    lines = [LineString(p) for i in json.loads((CACHE / 'pavement.json').read_text()) for p in i['p'] if len(p) > 1]
    tree = STRtree(lines)

    def reach(x, z, nx, nz, far=26):
        """Meters from (x, z) to the first curb along (nx, nz), or None."""
        ray, best = LineString([(x, z), (x + nx * far, z + nz * far)]), None
        for k in tree.query(ray):
            g = ray.intersection(lines[k])
            for q in getattr(g, 'geoms', [g]):
                if not q.is_empty:
                    d = math.hypot(q.coords[0][0] - x, q.coords[0][1] - z)
                    best = d if best is None or d < best else best
        return best
    return reach


def median(v):
    v = sorted(v)
    n = len(v)
    return (v[(n - 1) // 2] + v[n // 2]) / 2


def measure(edges, reach):
    """edge id -> (left, right): meters from its node line to the real curbs, left negative."""
    near = {}
    for e in edges:
        for k in range(int(e['len'] // 20) + 1):
            d = min(e['len'], k * 20)
            near.setdefault((int((e['x'] + e['ux'] * d) // 40), int((e['z'] + e['uz'] * d) // 40)), set()).add(e['id'])
    by = {e['id']: e for e in edges}
    out = {}
    for e in edges:
        if e['br'] or e['deck'] or e['inner'] or e['ped'] or e['len'] < 18 or e['cls'].endswith('_link'):
            continue
        rx, rz, got = -e['uz'], e['ux'], []
        n = max(5, min(15, int(e['len'] // 8)))
        for k in range(n):
            d = e['len'] * (0.18 + 0.64 * k / (n - 1))
            x, z = e['x'] + e['ux'] * d, e['z'] + e['uz'] * d
            l, r = reach(x, z, -rx, -rz), reach(x, z, rx, rz)
            if l is None or r is None:
                continue
            # Another street's line inside these curbs (one roadway mapped as two): the middle between the lines is the edge of this one.
            for i in {i for a in (-1, 0, 1) for b in (-1, 0, 1) for i in near.get((int(x // 40) + a, int(z // 40) + b), ())}:
                o = by[i]
                if i == e['id'] or abs(o['ux'] * e['ux'] + o['uz'] * e['uz']) < 0.9:
                    continue
                t = (x - o['x']) * o['ux'] + (z - o['z']) * o['uz']
                if t < 0 or t > o['len']:
                    continue
                s = (o['x'] + o['ux'] * t - x) * rx + (o['z'] + o['uz'] * t - z) * rz
                if 1 < s < r:
                    r = s / 2
                elif 1 < -s < l:
                    l = -s / 2
            got.append((-l, r))
        if len(got) < max(3, n // 2):
            continue
        w = [b - a for a, b in got]
        m = median(w)
        ok = [g for g in got if abs(g[1] - g[0] - m) < 1.2]
        if len(ok) < len(got) * 0.5 or not 4.6 <= m <= 30:
            continue
        out[e['id']] = (median([g[0] for g in ok]), median([g[1] for g in ok]))
    return out


STEP_COST = 100  # m2: a street changes width only where that saves this much error (1 m over 100 m, 2 m over 50 m)
GAP = 90  # m: a block without readings this close to one that has them lies to the same side


def chains(edges):
    """The edges of each street in driving order: runs of one name and kind, straight on at every node."""
    by, at = {e['id']: e for e in edges}, {}
    for e in edges:
        if not (e['br'] or e['ped']) and e['name']:
            for n in (e['a'], e['b']):
                at.setdefault((n, e['name'], e['one']), []).append(e['id'])
    used = set()

    def onward(i, n):
        e = by[i]
        s = 1 if e['b'] == n else -1
        best, bd = None, 0.7
        for k in at[(n, e['name'], e['one'])]:
            o = by[k]
            d = s * (1 if o['a'] == n else -1) * (e['ux'] * o['ux'] + e['uz'] * o['uz'])
            if k != i and k not in used and d > bd:
                best, bd = k, d
        return best
    for e in edges:
        if e['id'] in used or e['br'] or e['ped'] or not e['name']:
            continue
        used.add(e['id'])
        run = [e['id']]
        for n in (e['b'], e['a']):
            i = e['id']
            while (k := onward(i, n)) is not None:
                used.add(k)
                run.append(k)
                n = by[k]['b'] if by[k]['a'] == n else by[k]['a']
                i = k
            run.reverse()
        yield run


def levels(widths, lens):
    """The steps closest to `widths` (None: no reading) with STEP_COST for each change."""
    vals = sorted({round(w, 1) for w in widths if w is not None})
    cost, back = [0.0] * len(vals), []
    for w, l in zip(widths, lens):
        j = min(range(len(vals)), key=cost.__getitem__)
        row = [k if cost[k] <= cost[j] + STEP_COST else j for k in range(len(vals))]
        cost = [cost[row[k]] + (STEP_COST if row[k] != k else 0) + (abs(w - v) * l if w is not None else 0) for k, v in enumerate(vals)]
        back.append(row)
    k = min(range(len(vals)), key=cost.__getitem__)
    out = []
    for row in reversed(back):
        out.append(vals[k])
        k = row[k]
    return out[::-1]


def smooth(edges, real):
    """edge id -> (width, middle): each street in long even stretches, blocks without readings as the street around them (a bridge is as wide as its street)."""
    by = {e['id']: e for e in edges}
    out = {i: (r - l, (l + r) / 2) for i, (l, r) in real.items()}

    def crowded(i, w):
        """Whether a roadway w wide on block i would reach into a street running beside it."""
        e = by[i]
        x, z = e['x'] + e['ux'] * e['len'] / 2, e['z'] + e['uz'] * e['len'] / 2
        for o in edges:
            t = (x - o['x']) * o['ux'] + (z - o['z']) * o['uz']
            if o['id'] != i and 0 <= t <= o['len'] and abs(o['ux'] * e['ux'] + o['uz'] * e['uz']) > 0.9:
                if abs((x - o['x']) * o['uz'] - (z - o['z']) * o['ux']) < (w + o['w']) / 2 + 1:
                    return True
        return False
    for run in chains(edges):
        if not any(i in real for i in run):
            continue
        lv = levels([real[i][1] - real[i][0] if i in real else None for i in run], [by[i]['len'] for i in run])
        side = [1]  # which way each edge runs along the street
        for p, q in zip(run, run[1:]):
            side.append(side[-1] * (1 if by[p]['ux'] * by[q]['ux'] + by[p]['uz'] * by[q]['uz'] > 0 else -1))
        known = [k for k, i in enumerate(run) if i in real]
        for k, i in enumerate(run):
            if i in real:
                out[i] = (lv[k], (real[i][0] + real[i][1]) / 2)
                continue
            # The width the street has around it; its place only from close by.
            j = min(known, key=lambda j: abs(j - k))
            if crowded(i, lv[k]):
                continue
            gap = sum(by[run[n]]['len'] for n in range(min(j, k) + 1, max(j, k)))
            out[i] = (lv[k], side[k] * side[j] * sum(real[run[j]]) / 2 if gap < GAP else 0)
    return out


def apart(edges, real):
    """The two sides of a divided road measured into each other: both give way at the line between them."""
    side = {i: [m - w / 2, m + w / 2] for i, (w, m) in real.items()}
    by = {e['id']: e for e in edges}
    for i in real:
        e = by[i]
        for f in (0.2, 0.35, 0.5, 0.65, 0.8):
            x, z = e['x'] + e['ux'] * e['len'] * f, e['z'] + e['uz'] * e['len'] * f
            for o in edges:
                turn = o['ux'] * e['ux'] + o['uz'] * e['uz']
                t = (x - o['x']) * o['ux'] + (z - o['z']) * o['uz']
                if o['id'] == i or abs(turn) < 0.9 or not 0 <= t <= o['len'] or {e['a'], e['b']} & {o['a'], o['b']}:
                    continue
                s = -(o['x'] + o['ux'] * t - x) * e['uz'] + (o['z'] + o['uz'] * t - z) * e['ux']  # o's line, m right of e's
                if not 2 < abs(s) < 30:
                    continue
                q = side.get(o['id'], [-o['w'] / 2, o['w'] / 2])
                q0 = s + (q[0] if turn > 0 else -q[1])
                q1 = s + (q[1] if turn > 0 else -q[0])
                k = 1 if s > 0 else 0
                over = side[i][1] - q0 if k else q1 - side[i][0]
                if over > -0.2:
                    side[i][k] -= (1 if k else -1) * (over / 2 + 0.15)
                    if o['id'] in side:
                        side[o['id']][(0 if turn > 0 else 1) if k else (1 if turn > 0 else 0)] += (1 if turn > 0 else -1) * (1 if k else -1) * (over / 2 + 0.15)
    return {i: (b - a, (a + b) / 2) for i, (a, b) in side.items() if b - a >= 3.5}


DIGITS = ''.join(chr(c) for c in range(35, 127) if c != 92)
OUT = ROOT / 'src' / 'world' / 'realstreets.gen.js'


def streets():
    edges = json.loads((CACHE / 'edges.json').read_text())
    real = apart(edges, smooth(edges, measure(edges, curbs())))
    n = len(DIGITS)

    def num(v, k):
        v = int(round(v))
        assert 0 <= v < n ** k, v
        s = ''
        for _ in range(k):
            s = DIGITS[v % n] + s
            v //= n
        return s
    s = ''
    for e in edges:
        if e['id'] in real:
            w, m = real[e['id']]
            s += (num(e['x'] + 1e4, 3) + num(e['z'] + 1e4, 3) + num(e['x'] + e['ux'] * e['len'] + 1e4, 3) + num(e['z'] + e['uz'] * e['len'] + 1e4, 3)
                  + num(w * 10, 2) + num(max(-4, min(4, m)) * 10 + 40, 1))
    OUT.write_text(f"""// Generated by scripts/real-buildings/ground.py from Miami-Dade County's
// road edge lines of 2019 (public record, provided as is; docs/REAL_BUILDINGS.md
// "The ground"). Do not edit by hand. Pure data: no three.js, no DOM.
// The real curb to curb width of {len(real)} Miami Beach streets, 15 characters each
// (world/realstreets.js reads them): both ends (m + 10000), the width and the
// middle of the roadway right of the line between them (0.1 m, + 40).
export const STREETS = '{s.replace(chr(39), chr(92) + chr(39))}';
""")
    print(f'{len(edges)} edges, {len(real)} with real curbs, {len(s)} characters')


def check():
    edges, reach = json.loads((CACHE / 'edges.json').read_text()), curbs()
    tot = fit = off = 0
    for e in edges:
        if e['br'] or e['inner'] or e['len'] < 25:
            continue
        rx, rz, got = -e['uz'], e['ux'], []
        for d, l, r in e['at']:
            m = (l + r) / 2
            x, z = e['x'] + e['ux'] * d + rx * m, e['z'] + e['uz'] * d + rz * m
            a, b = reach(x, z, -rx, -rz), reach(x, z, rx, rz)
            if a and b:
                got.append((a + b - (r - l), (b - a) / 2))
        if len(got) >= 3:
            tot += e['len']
            fit += e['len'] * (abs(median([g[0] for g in got])) < 1.5)
            off += e['len'] * (abs(median([g[1] for g in got])) > 1.5)
    print(f'{tot / 1000:.1f} km of street with real curbs both sides: width within 1.5 m on {100 * fit / tot:.0f}%, more than 1.5 m aside on {100 * off / tot:.0f}%')


if __name__ == '__main__':
    if sys.argv[1:] == ['fetch']:
        fetch()
    elif sys.argv[1:] == ['streets']:
        streets()
    elif sys.argv[1:] == ['check']:
        check()
    else:
        sys.exit(__doc__)
