"""Dev-time tool (docs/REAL_BUILDINGS.md "The ground"): what covers the ground
of Miami Beach, from the public domain infrared aerial photo (USGS, NAIP) and
the map's own shapes (OpenStreetMap): lawn, planting, sand, dunes, asphalt,
concrete, pavers, courts. Only the kind of ground per 2 m is kept, no picture.
Never imported by src/, never run at runtime.

    python scripts/real-buildings/cover.py fetch     build/real-buildings/infrared/<i>-<j>.jpg and .../ground/osm/ (cached)
    python scripts/real-buildings/cover.py build     build/real-buildings/ground/cover.npy
    node scripts/real-buildings/open-ground.mjs      build/real-buildings/ground/open.bin
    python scripts/real-buildings/cover.py apply     src/world/cover.gen.js
    python scripts/real-buildings/cover.py picture x0 z0 x1 z1 out.png   the photo beside what was read from it
"""
import glob, io, json, sys, time, urllib.error, urllib.parse, urllib.request
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw

import aerial as A

TILES = A.CACHE / 'infrared'  # near infrared, red, green, on the grid of aerial.py
SERVER = 'https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPImagery/ImageServer/exportImage'


def ask(w, n, pw, ph, tries=5):
    """A picture of pw x ph pixels from its northwest corner, or None."""
    q = urllib.parse.urlencode({'bbox': f'{w},{n - ph * A.DY},{w + pw * A.DX},{n}', 'bboxSR': 4326, 'imageSR': 4326, 'size': f'{pw},{ph}', 'bandIds': '3,0,1', 'format': 'jpg', 'f': 'image'})
    for k in range(tries):
        try:
            with urllib.request.urlopen(urllib.request.Request(f'{SERVER}?{q}', headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'}), timeout=60) as r:
                b = r.read()
            if b[:2] == b'\xff\xd8':
                return Image.open(io.BytesIO(b)).convert('RGB')
        except OSError:
            pass
        time.sleep(3 * (k + 1))
    return None


def tile(i, j):
    """One tile in four quarters: the service gives up on whole ones when it is busy."""
    f = TILES / f'{i}-{j}.jpg'
    if f.exists() and f.stat().st_size > 3000:
        return True
    w, n, pw, ph = A.W + i * A.TW * A.DX, A.N - j * A.TH * A.DY, A.TW // 2, A.TH // 2
    out = Image.new('RGB', (A.TW, A.TH))
    whole = True
    for a in range(2):
        for b in range(2):
            part = TILES / f'{i}-{j}.{a}{b}.png'  # kept, so the next try asks only for the rest
            if part.exists():
                q = Image.open(part).convert('RGB')
            else:
                q = ask(w + a * pw * A.DX, n - b * ph * A.DY, pw, ph)
                if q is None:
                    whole = False
                    continue
                q.save(part)
            out.paste(q, (a * pw, b * ph))
    if not whole:
        return False
    out.save(f, quality=92)
    for part in TILES.glob(f'{i}-{j}.*.png'):
        part.unlink()
    return True


def map_area(w, s, e, n, depth=0):
    """One piece of the map's raw data (the server's limit halves it)."""
    f = OSM / f'{w:.5f}_{s:.5f}_{e:.5f}_{n:.5f}.json'
    if f.exists():
        return
    try:
        with urllib.request.urlopen(urllib.request.Request(f'https://api.openstreetmap.org/api/0.6/map.json?bbox={w:.5f},{s:.5f},{e:.5f},{n:.5f}', headers={'User-Agent': 'map-build-tool/0.1 (dev tool)'}), timeout=60) as r:
            f.write_bytes(r.read())
        time.sleep(1)
    except urllib.error.HTTPError as x:
        if x.code != 400 or depth > 3:
            raise
        m, k = (w + e) / 2, (s + n) / 2
        for q in ((w, s, m, k), (m, s, e, k), (w, k, m, n), (m, k, e, n)):
            map_area(*q, depth + 1)


def fetch():
    OSM.mkdir(parents=True, exist_ok=True)
    w, s, e, n = -80.168, 25.744, -80.115, 25.827
    for i in range(3):
        for j in range(5):
            map_area(w + (e - w) / 3 * i, s + (n - s) / 5 * j, w + (e - w) / 3 * (i + 1), s + (n - s) / 5 * (j + 1))
    TILES.mkdir(parents=True, exist_ok=True)
    # The tiles over the map (X0 .. Z1).
    a, b = A.px(X0, Z0), A.px(X1, Z1)
    jobs = [(i, j) for j in range(int(a[1] // A.TH), int(b[1] // A.TH) + 1) for i in range(int(a[0] // A.TW), int(b[0] // A.TW) + 1)]
    with ThreadPoolExecutor(3) as ex:
        ok = list(ex.map(lambda t: tile(*t), jobs))
    # What a busy service left out, one at a time.
    ok = [o or tile(*t) for t, o in zip(jobs, ok)]
    print(f'infrared: {sum(ok)} of {len(jobs)} tiles')
    if not all(ok):
        sys.exit('missing tiles: ' + ' '.join(map(str, [t for t, o in zip(jobs, ok) if not o])))


# The kinds of ground (world/cover.js has the same list).
PAVED, ASPHALT, LAWN, PLANTING, SAND, PAVERS, COURT, CLAY = range(8)
X0, Z0, X1, Z1 = 3150, -4575, 6300, 1790  # the South Beach map (src/world/regions.js)
CELL = 2  # m
COVER = A.CACHE / 'ground' / 'cover.npy'
OSM = A.CACHE / 'ground' / 'osm'


def photo(folder, blur=1):
    """The tiles of `folder` as one meter raster over the map: (h, w, 3) float."""
    h, w = Z1 - Z0, X1 - X0
    out = np.zeros((h, w, 3), np.float32)
    gx, _ = A.px(np.arange(X0, X1) + 0.5, 0)
    _, gy = A.px(0, np.arange(Z0, Z1) + 0.5)
    gx, gy = gx.astype(int), gy.astype(int)
    for i in range(A.NX):
        cols = np.nonzero(gx // A.TW == i)[0]
        for j in range(A.NY):
            rows = np.nonzero(gy // A.TH == j)[0]
            f = folder / f'{i}-{j}.jpg'
            if len(cols) and len(rows) and f.exists():
                im = Image.open(f).convert('RGB')
                im = np.asarray(im, np.float32)
                k = np.pad(im, ((1, 1), (1, 1), (0, 0)), 'edge')
                im = sum(k[1 + a:k.shape[0] - 1 + a, 1 + b:k.shape[1] - 1 + b] for a in (-1, 0, 1) for b in (-1, 0, 1)) / 9
                out[np.ix_(rows, cols)] = im[np.ix_(gy[rows] - j * A.TH, gx[cols] - i * A.TW)]
    return out


def osm():
    """The map's ways over the island: [(points in meters, tags, closed)], rings of relations included."""
    node, ways, rels = {}, {}, {}
    for f in glob.glob(str(OSM / '*.json')):
        for e in json.load(open(f))['elements']:
            if e['type'] == 'node':
                node[e['id']] = ((e['lon'] - A.LON0) * A.KX, (A.LAT0 - e['lat']) * A.KZ)
            elif e['type'] == 'way':
                ways[e['id']] = (e['nodes'], e.get('tags', {}))
            else:
                rels[e['id']] = (e['members'], e.get('tags', {}))
    out = []
    for n, t in ways.values():
        p = [node[i] for i in n if i in node]
        if len(p) > 1:
            out.append((p, t, n[0] == n[-1] and len(p) > 3))
    for m, t in rels.values():
        if t.get('type') != 'multipolygon':
            continue
        lines = [ways[q['ref']][0][:] for q in m if q['type'] == 'way' and q.get('role') != 'inner' and q['ref'] in ways]
        while lines:
            r = lines.pop()
            while r[0] != r[-1]:
                k = next((k for k, l in enumerate(lines) if r[-1] in (l[0], l[-1])), None)
                if k is None:
                    break
                l = lines.pop(k)
                r += l[1:] if l[0] == r[-1] else l[::-1][1:]
            p = [node[i] for i in r if i in node]
            if len(p) > 3:
                out.append((p, t, True))
    return out


def box_sum(a, r):
    """Sums of a over squares of 2 r + 1."""
    c = np.cumsum(np.cumsum(np.pad(a.astype(np.float32), ((r + 1, r), (r + 1, r))), 0, dtype=np.float64), 1)
    n = 2 * r + 1
    return (c[n:, n:] - c[:-n, n:] - c[n:, :-n] + c[:-n, :-n]).astype(np.float32)


SERVICE_W = {'alley': 5, 'parking_aisle': 6, 'driveway': 3.6, 'drive-through': 3.6, 'emergency_access': 4}
CONCRETE = {'concrete', 'concrete:plates', 'concrete:lanes'}
STONE = {'paving_stones', 'sett', 'bricks', 'cobblestone', 'wood'}


def build():
    h, w = Z1 - Z0, X1 - X0
    ir, rgb = photo(TILES), photo(A.TILES)
    ndvi = (ir[..., 0] - ir[..., 1]) / (ir[..., 0] + ir[..., 1] + 1)
    lum = rgb.mean(2)
    marks = Image.new('L', (w, h), 255)  # what the map's shapes say, over what the photo shows
    hint = Image.new('L', (w, h), 0)  # 1: beach, 2: dune or scrub
    park = Image.new('1', (w, h), 0)
    square = Image.new('L', (w, h), 255)  # walking areas: what is not green in them
    dm, dh = ImageDraw.Draw(marks), ImageDraw.Draw(hint)
    at = lambda p: [(x - X0, z - Z0) for x, z in p]

    def line(p, width, kind, d=dm):
        d.line(at(p), fill=kind, width=max(1, round(width)), joint='curve')
    ways = osm()
    for p, t, ring in ways:
        if ring and (t.get('natural') in ('beach', 'sand') or (t.get('surface') == 'sand' and 'highway' not in t)) and t.get('golf') != 'bunker':
            dh.polygon(at(p), fill=1)
    for p, t, ring in ways:
        if ring and (t.get('natural') in ('scrub', 'heath', 'dune') or t.get('landuse') == 'dune'):
            dh.polygon(at(p), fill=2)
    for p, t, ring in ways:
        if ring and (t.get('leisure') in ('park', 'garden', 'golf_course', 'playground') or t.get('landuse') in ('grass', 'cemetery')):
            ImageDraw.Draw(park).polygon(at(p), fill=1)
    for p, t, ring in ways:
        if ring and t.get('amenity') == 'parking' and t.get('parking', 'surface') in ('surface', 'street_side', 'lane'):
            dm.polygon(at(p), fill=ASPHALT)
    for p, t, ring in ways:
        k = t.get('highway')
        surf = t.get('surface', '')
        if t.get('tunnel') or t.get('indoor') == 'yes' or t.get('level', '0') not in ('0', ''):
            continue
        if k == 'service':
            line(p, float(t.get('width', 0) or 0) if t.get('width', '').replace('.', '').isdigit() else SERVICE_W.get(t.get('service'), 5), PAVED if surf in CONCRETE else PAVERS if surf in STONE else ASPHALT)
        elif k in ('footway', 'path', 'cycleway', 'pedestrian', 'steps') and t.get('footway') not in ('sidewalk', 'crossing', 'traffic_island') and t.get('bridge') is None:
            named = 'oardwalk' in t.get('name', '') or 'each Walk' in t.get('name', '') or 'eachwalk' in t.get('name', '')
            kind = SAND if surf in ('sand', 'ground', 'dirt', 'unpaved') else PAVERS if named or surf in STONE else PAVED
            if ring and (t.get('area') == 'yes' or k == 'pedestrian'):
                ImageDraw.Draw(square).polygon(at(p), fill=kind)
            else:
                line(p, 5 if named else 6 if k == 'pedestrian' else 3 if kind == SAND else 2.4, kind)
    for p, t, ring in ways:
        if ring and t.get('leisure') == 'pitch':
            sport = t.get('sport', '')
            dm.polygon(at(p), fill=CLAY if t.get('surface') == 'clay' else SAND if 'beach' in sport or t.get('surface') == 'sand' else COURT if any(q in sport for q in ('tennis', 'basketball', 'pickleball', 'padel', 'paddle')) else LAWN)
        elif ring and t.get('golf') == 'bunker':
            dm.polygon(at(p), fill=SAND)
    marks, hint, park, square = np.asarray(marks), np.asarray(hint), np.asarray(park), np.asarray(square)
    green = ndvi > 0.08
    blind = ir.sum(2) < 1  # no infrared here: green as the eye sees it
    green[blind] = (2 * rgb[..., 1] - rgb[..., 0] - rgb[..., 2] > 14)[blind]
    marks = np.where((marks == 255) & ~green, square, marks)
    dark = lum < 62  # in the shade: read from around it
    kind = np.full((h, w), PAVED, np.uint8)
    kind[(lum < 128) & ~green] = ASPHALT
    kind[green] = LAWN
    kind[(hint == 1) & ~green] = SAND
    kind[(hint == 2) & green] = PLANTING
    kind[(hint == 1) & green] = PLANTING
    # Pale bare ground beside the beach and the dunes is sand, and so are the footpaths over them.
    strand = box_sum(hint > 0, 9) > 90
    kind[strand & (kind == PAVED)] = SAND
    kind[strand & (hint == 1) & ~green] = SAND
    kind[(hint == 2) & ~green] = np.where(lum > 160, SAND, PLANTING)[(hint == 2) & ~green]  # dry scrub is no sand
    # The commonest kind within 2 m (shade has no say).
    votes = np.stack([box_sum((kind == k) & ~(dark & ~green), 2) for k in range(8)])
    kind = votes.argmax(0).astype(np.uint8)
    # Dark ground in a park is the shade of its trees, not asphalt.
    shade = park & (kind == ASPHALT)
    kind[shade] = np.where(box_sum(green, 6)[shade] > 40, LAWN, PAVED)
    kind = np.where(marks < 255, np.where((marks == PAVED) & (box_sum(hint > 0, 4) > 60), SAND, marks), kind)
    # 2 m cells: a marked kind (a path, a drive) counts double.
    c = CELL
    hh, ww = h // c, w // c
    v = np.stack([((kind == k) * (1 + (marks == k)))[:hh * c, :ww * c].reshape(hh, c, ww, c).sum((1, 3)) for k in range(8)])
    out = v.argmax(0).astype(np.uint8)
    # A patch of concrete under 100 m2 inside asphalt is a stain or a worn spot, and the other way round.
    fixed = (marks[c // 2::c, c // 2::c][:hh, :ww] < 255)
    settle(out, fixed, 25)
    np.save(COVER, out)
    print(f'cover {ww} x {hh}: ' + ', '.join(f'{n} {100 * (out == k).mean():.1f}%' for k, n in enumerate('paved asphalt lawn planting sand pavers court clay'.split())))


def settle(a, fixed, most):
    """Patches of up to `most` cells of concrete or asphalt become the other kind when that is most of what is round them."""
    h, w = a.shape
    f, keep = a.ravel().tolist(), fixed.ravel().tolist()
    seen = bytearray(h * w)
    for s in range(h * w):
        k = f[s]
        if seen[s] or k > ASPHALT:
            continue
        seen[s] = 1
        todo, n, edge, held = [s], 0, [0] * 8, False
        while n < len(todo):
            i = todo[n]
            n += 1
            held = held or keep[i]
            x = i % w
            for q, ok in ((i - 1, x > 0), (i + 1, x < w - 1), (i - w, i >= w), (i + w, i < (h - 1) * w)):
                if not ok:
                    continue
                if f[q] != k:
                    edge[f[q]] += 1
                elif not seen[q]:
                    seen[q] = 1
                    todo.append(q)
        if n <= most and not held and edge[1 - k] * 2 > sum(edge):
            for i in todo:
                f[i] = 1 - k
    a[:] = np.array(f, np.uint8).reshape(h, w)


DIGITS = ''.join(chr(c) for c in range(35, 127) if c != 92)
OUT = A.ROOT / 'src' / 'world' / 'cover.gen.js'
SEG = 16  # cells: a stretch of a row just like the row above it is one bit


def pack(rows):
    """The raster through an adaptive binary range coder (world/cover.js unpacks it)."""
    prob, out = {}, bytearray()
    low, span = 0, 0xffffffff

    def bit(ctx, b):
        nonlocal low, span
        p = prob.get(ctx, 2048)
        cut = (span >> 12) * p
        if b:
            low += cut
            span -= cut
            prob[ctx] = p - (p >> 5)
        else:
            span = cut
            prob[ctx] = p + ((4096 - p) >> 5)
        while span < 1 << 24:
            if low >> 32:
                k = len(out) - 1
                while out[k] == 255:
                    out[k] = 0
                    k -= 1
                out[k] += 1
                low &= 0xffffffff
            out.append(low >> 24)
            low = (low << 8) & 0xffffffff
            span = (span << 8) & 0xffffffff
    out.append(0)
    w = len(rows[0])
    up, flags = [0] * (w + 2), [0] * (w // SEG + 2)
    for row in rows:
        cur, prev = [0] * (w + 2), 1
        cur[1:w + 1] = row
        cur[0] = up[1]
        for a in range(1, w + 1, SEG):
            b = min(a + SEG, w + 1)
            q = (a - 1) // SEG
            same = cur[a:b] == up[a:b]
            bit(prev * 4 + flags[q] * 2 + flags[q + 1], same)
            flags[q] = prev = int(same)
            if same:
                continue
            for i in range(a, b):
                left, top, tr, tl, v = cur[i - 1], up[i], up[i + 1], up[i - 1], cur[i]
                ctx = 16 + 128 * left + 64 * (left == top) + 32 * (left == tl) + 16 * (left == tr) + 8 * (top == tr) + 4 * (top == tl)
                bit(ctx, v != left)
                if v == left:
                    continue
                if top != left:
                    bit(ctx + 1, v != top)
                    if v == top:
                        continue
                n = 1
                for k in (2, 1, 0):
                    b1 = v >> k & 1
                    bit(2000 + left * 8 + n, b1)
                    n = n * 2 + b1
        up = cur
    for _ in range(5):
        if low >> 32:
            k = len(out) - 1
            while out[k] == 255:
                out[k] = 0
                k -= 1
            out[k] += 1
            low &= 0xffffffff
        out.append(low >> 24)
        low = (low << 8) & 0xffffffff
    return bytes(out[1:])


def text(b):
    """Bytes as printable characters: 13 bits in two."""
    n = len(DIGITS)
    v = have = 0
    s = []
    for c in b + b'\0\0':
        v = v << 8 | c
        have += 8
        if have >= 13:
            have -= 13
            q = v >> have
            v &= (1 << have) - 1
            s.append(DIGITS[q // n] + DIGITS[q % n])
    return ''.join(s)


def fill(c, free, most=12):
    """Sand spots in the green and green spots in the sand under 12 cells (48 m2) take the kind round them: they are
    single trees, towels and worn turf in the photo, and drew as stepping stones."""
    h, w = c.shape
    for kind, other in ((SAND, (LAWN, PLANTING)), (LAWN, (SAND,)), (PLANTING, (SAND,))):
        m = (c == kind) & free
        seen = np.zeros_like(m)
        n = 0
        for j, i in zip(*np.nonzero(m)):
            if seen[j, i]:
                continue
            seen[j, i] = True
            at, k, edge, by = [(j, i)], 0, 0, {o: 0 for o in other}
            while k < len(at):
                y, x = at[k]
                k += 1
                for dy, dx in ((0, 1), (1, 0), (0, -1), (-1, 0)):
                    q, p = y + dy, x + dx
                    if not (0 <= q < h and 0 <= p < w):
                        continue
                    if m[q, p]:
                        if not seen[q, p]:
                            seen[q, p] = True
                            at.append((q, p))
                    elif c[q, p] in by:
                        by[c[q, p]] += 1
                        edge += 1
                    else:
                        edge -= 1
            if len(at) < most and edge > 0:
                for y, x in at:
                    c[y, x] = max(by, key=by.get)
                n += len(at)
        print(f'{n} cells of kind {kind} filled with {other}')


def apply():
    c = np.load(COVER)
    h, w = c.shape
    free = np.frombuffer((A.CACHE / 'ground' / 'open.bin').read_bytes(), np.uint8).reshape(h, w)
    c[(free == 2) & (c == PAVED)] = ASPHALT  # a parking lot, worn pale
    free = free > 0
    fill(c, free)
    # Under water, roads and buildings nothing shows: the kind left of it (or above), which costs nothing.
    near = box_sum(free, 1) > 0
    at = np.where(near, np.arange(w), -1)
    at = np.maximum.accumulate(at, 1)
    c = np.where(at >= 0, np.take_along_axis(c, np.maximum(at, 0), 1), 0)
    for j in range(1, h):
        k = at[j] < 0
        c[j][k] = c[j - 1][k]
    b = pack(c.tolist())
    s = text(b)
    OUT.write_text(f"""// Generated by scripts/real-buildings/cover.py from the public domain infrared
// aerial photo (USGS, NAIP) and OpenStreetMap (ODbL). Do not edit by hand.
// The kind of ground on every {CELL} m of Miami Beach ({w} x {h}), packed
// (world/cover.js). Pure data: no three.js, no DOM.
export const COVER_X0 = {X0}, COVER_Z0 = {Z0}, COVER_CELL = {CELL}, COVER_W = {w}, COVER_H = {h};
export const COVER_DATA = '{s.replace(chr(39), chr(92) + chr(39))}';
""")
    print(f'{len(b)} bytes, {len(s)} characters')


COLORS = np.array([[205, 198, 184], [120, 120, 118], [120, 170, 80], [70, 120, 60], [240, 224, 180], [214, 160, 120], [60, 120, 160], [190, 90, 60]], np.uint8)


def picture(x0, z0, x1, z1, out):
    c = np.load(COVER)
    a, _, _ = A.crop(x0, z0, x1, z1)
    q = COLORS[c[(z0 - Z0) // CELL:(z1 - Z0) // CELL, (x0 - X0) // CELL:(x1 - X0) // CELL]]
    s = 900 // (x1 - x0) or 1
    size = ((x1 - x0) * s, (z1 - z0) * s)
    im = Image.new('RGB', (size[0] * 2 + 8, size[1]))
    im.paste(Image.fromarray(a).resize(size), (0, 0))
    im.paste(Image.fromarray(q).resize(size, 0), (size[0] + 8, 0))
    im.save(out)


if __name__ == '__main__':
    if sys.argv[1:] == ['fetch']:
        fetch()
    elif sys.argv[1:] == ['build']:
        build()
    elif sys.argv[1:] == ['apply']:
        apply()
    elif sys.argv[1:2] == ['picture']:
        picture(*map(int, sys.argv[2:6]), sys.argv[6])
    else:
        sys.exit(__doc__)
