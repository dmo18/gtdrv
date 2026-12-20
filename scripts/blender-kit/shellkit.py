# Curved-shell rebuild, step 2 (D 2026-12-20: the panel-built kit SUVs looked
# "still incomplete"). The body is the V6 surface engine's smooth shell (the
# approach of the approved Baywood Grand, scripts/blender-kit/shell-dump.mjs);
# Blender adds what the runtime generator cannot do cheaply, placed on that
# shell by ray casts so every part sits on the real surface:
#   - kit wheels (bigger rims, real spokes, calipers),
#   - roof rails on feet, wipers at the cowl, exhaust tips in the valance,
#   - a two-tone black roof,
#   - ambient occlusion baked with the wheels and every part in place.
# Output is the game's packed-part JSON (body, glass, lamps, wheel).
#   python scripts/blender-kit/shellkit.py <shell.json> <out.json> --family tallgrass [--opts '{"TW":0.29,"rails":true}'] [--fast]
import json, math, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import kit
from kit import block, cylinder, tube

# Kit options per model come from fleet.json ('kit'), over these defaults.
DEFAULTS = dict(split=False, spoke_w=0.045, TW=0.25, RIM=None, SPOKES=5, rim=(0.55, 0.56, 0.58), rails=False, two_tone=False, tips=2)
GAIN = 0.35  # how dark full occlusion gets on the shell (to 65 percent; more read as dirt on light paint)

src, dst = sys.argv[1], sys.argv[2]
fam = sys.argv[sys.argv.index('--family') + 1] if '--family' in sys.argv else 'model'
F = {**DEFAULTS, **(json.loads(sys.argv[sys.argv.index('--opts') + 1]) if '--opts' in sys.argv else {})}
data = json.load(open(src))
M = data.pop('meta')
AX, WR = M['axle'], M['wr']
F['RIM'] = F['RIM'] or round(WR * 0.76, 3)
F['AZ'] = F.get('AZ') or round(M['hw'] - F['TW'] / 2 - 0.01, 3)
F['rim'] = tuple(F['rim'])
kit.MATS['rim'] = ('ALLOY', F['rim'])

bpy.ops.wm.read_factory_settings(use_empty=True)


def soup(name, p):
    P, N = p['position'], p['normal']
    n = len(P) // 3
    me = bpy.data.meshes.new(name)
    me.from_pydata([(P[i * 3], -P[i * 3 + 2], P[i * 3 + 1]) for i in range(n)], [], [(i, i + 1, i + 2) for i in range(0, n, 3)])
    me.update()
    me.normals_split_custom_set_from_vertices([(N[i * 3], -N[i * 3 + 2], N[i * 3 + 1]) for i in range(n)])
    return kit.new_obj(name, me)


shell = {k: soup('v6_' + k, v) for k, v in data.items()}
body = shell['body']
bvh = BVHTree.FromObject(body, bpy.context.evaluated_depsgraph_get())


def hit(origin, direction):
    loc, nrm, _, _ = bvh.ray_cast(Vector(origin), Vector(direction).normalized(), 20.0)
    return loc, nrm


def top_z(x, y):
    loc, _ = hit((x, y, 5.0), (0, 0, -1))
    return loc.z if loc else None


def side_y(x, z, s):
    loc, _ = hit((x, s * 4.0, z), (0, -s, 0))
    return abs(loc.y) if loc else None


def rear_x(y, z):
    loc, _ = hit((-6.0, y, z), (1, 0, 0))
    return loc.x if loc else None


parts, lamps = [], []
roof_top = M['roofTop']
ws0, ws1 = M['ws']
bl1, bl0 = M['bl']

# two-tone: the roof and the pillars (paint above the belt) turn gloss black
if F['two_tone']:
    p = data['body']
    P, N, K, C = p['position'], p['normal'], p['cls'], p['color']
    top = max(P[1::3])
    for t in range(0, len(K), 3):
        if K[t] != 0:
            continue
        ys = [P[(t + i) * 3 + 1] for i in range(3)]
        ny = sum(N[(t + i) * 3 + 1] for i in range(3)) / 3
        # the roof, and every painted panel of the greenhouse (pillars, header)
        if (min(ys) > top - 0.16 and ny > 0.55) or sum(ys) / 3 > M['cowl'] + 0.14:
            for i in range(3):
                K[t + i] = 2
                C[(t + i) * 3:(t + i) * 3 + 3] = [0.008, 0.008, 0.009]

# roof rails on four feet, following the crowned roof
if F['rails']:
    xa, xb = bl1 + 0.12, ws1 - 0.2
    yr = (side_y((xa + xb) / 2, roof_top - 0.06, 1) or 0.8) - 0.12
    for s in (1, -1):
        pts = []
        for i in range(9):
            x = xa + (xb - xa) * i / 8
            z = top_z(x, s * yr) or roof_top
            pts.append((x, s * yr, z + 0.055))
        parts.append(tube('rail', 'alu', pts, 0.017, 10))
        for x in (xa + 0.02, (xa + xb) / 2, xb - 0.02):
            z = top_z(x, s * yr) or roof_top
            parts.append(block('rfoot', 'black', (x - 0.055, s * yr - 0.022, z - 0.01), (x + 0.055, s * yr + 0.022, z + 0.06), 0.015, 2))

# wipers parked on the cowl
zc = top_z(ws0 + 0.06, 0.0)
if zc:
    for y0, y1 in ((-0.78, -0.05), (0.02, 0.7)):
        parts.append(tube('wiper', 'black', [(ws0 + 0.07, y0, zc + 0.012), (ws0 + 0.04, y1, zc + 0.03)], 0.009, 6))

# exhaust tips set into the rear valance
for s in (1, -1)[:F['tips']]:
    y, z = s * 0.45, WR + 0.12
    xr = rear_x(y, z)
    if xr is not None:
        parts.append(cylinder('tip', 'chrome', (xr + 0.02, y, z), 0.042, 0.1, 'X', 18))
        parts.append(cylinder('tip_in', 'black', (xr - 0.025, y, z), 0.032, 0.02, 'X', 16))

wheel = kit.passenger_wheel(WR, F['TW'], F['RIM'], spokes=F['SPOKES'], split=F['split'], spoke_w=F['spoke_w'])
corners = []
for x in (AX, -AX):
    for s in (1, -1):
        c = wheel.copy()
        c.data = wheel.data
        c.location = (x, s * F['AZ'], WR)
        if s > 0:
            c.rotation_euler = (0, 0, math.pi)
        bpy.context.scene.collection.objects.link(c)
        corners.append(c)

samples = int(os.environ.get('AO_SAMPLES', '96'))
if '--fast' not in sys.argv:
    kit.bake_ao([body], samples=samples)
    if parts:
        kit.bake_ao(parts + [wheel], samples=samples)
    else:
        kit.bake_ao([wheel], samples=samples)
    # The shell is a triangle soup, so each corner was baked on its own and
    # neighbouring triangles disagree (blotchy, faceted paint). Weld the
    # samples by position, then relax them over the surface a few times so
    # the occlusion reads as soft contact shading, not dirt.
    ao = body.data.color_attributes['ao'].data
    P = data['body']['position']
    n = len(P) // 3
    key = {}
    grp = [key.setdefault((round(P[i * 3], 3), round(P[i * 3 + 1], 3), round(P[i * 3 + 2], 3)), len(key)) for i in range(n)]
    g = len(key)
    val = [0.0] * g
    cnt = [0] * g
    for i in range(n):
        val[grp[i]] += ao[i].color[0]
        cnt[grp[i]] += 1
    val = [v / c for v, c in zip(val, cnt)]
    for _ in range(int(os.environ.get('AO_RELAX', '3'))):
        acc = val[:]
        num = [1] * g
        for t in range(0, n, 3):
            a, b, c = grp[t], grp[t + 1], grp[t + 2]
            for u, v in ((a, b), (b, c), (c, a)):
                acc[u] += val[v]
                num[u] += 1
                acc[v] += val[u]
                num[v] += 1
        val = [s / k for s, k in zip(acc, num)]
    C = data['body']['color']
    for i in range(len(C) // 3):
        a = 1 - GAIN + GAIN * val[grp[i]]
        C[i * 3] *= a
        C[i * 3 + 1] *= a
        C[i * 3 + 2] *= a

for c in corners:
    c.hide_set(True)
tmp = dst + '.kit.json'
kit.export({'body': parts, 'lamps': lamps, 'wheel': [wheel]}, tmp)
extra = json.load(open(tmp))
os.remove(tmp)
out = {}
for k in ('body', 'glass', 'lamps'):
    a = data.get(k, {'position': [], 'normal': [], 'color': [], 'cls': []})
    b = extra.get(k, {'position': [], 'normal': [], 'color': [], 'cls': []})
    out[k] = {f: [round(v, 4) for v in a[f]] + b[f] for f in ('position', 'normal', 'color')}
    out[k]['cls'] = list(a['cls']) + list(b['cls'])
out['wheel'] = extra['wheel']
os.makedirs(os.path.dirname(dst) or '.', exist_ok=True)
json.dump(out, open(dst, 'w'))
print(json.dumps({'id': fam, 'tris': {k: len(v['cls']) // 3 for k, v in out.items()}}))

