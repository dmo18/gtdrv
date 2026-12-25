// Landmark buildings (docs/STATUS.md B1): one compact shape recipe per
// real place, built on its real footprint from the map data plus its
// real massing (height, tiers, roof form, signature feature, color).
// Pure data and geometry helpers: no three.js, no DOM. The renderer
// (render/landmarkmesh.js) draws the parts in place of the generated
// boxes of the same footprints; world/collision.js adds the outlines of
// the solid parts, so a car or a walker cannot enter the drawn mass.
//
// A recipe is { id, name, fps, pts, site, at, conf, build(K, ctx) }:
// - fps: footprint ids of the whole data file (building.fp) it replaces;
// - pts: points, each replacing the footprint of the box that holds it
//   (for regions whose footprint ids are not known here);
// - site: a landmark site id (MIAMI_SPOTS.landmarks) whose boxes it replaces;
// - cover: a polygon; every box with its middle inside is replaced, and
//   the recipe applies wherever the anchor is inside the city (for a
//   footprint too large for the data's box cutter);
// - at: the anchor (the tile it is drawn with), [x, z] in meters.
// Coordinates are the data frame: x east, z south, meters. Polygons are
// flat arrays [x, z, x, z, ...]. Nothing here uses randomness.
import { glyph } from './sbfronts.js';

const TAU = Math.PI * 2;

// ---- polygon helpers ------------------------------------------------------

export const poly = (pairs) => pairs.flat();
export function area2(p) {
  let a = 0;
  for (let i = 0, n = p.length; i < n; i += 2) {
    const j = (i + 2) % n;
    a += p[i] * p[j + 1] - p[j] * p[i + 1];
  }
  return a;
}
// The winding whose walls face out (meshbuilder wall(): seen from the
// right-hand side): a negative shoelace sum in (x, z).
export function outward(p) {
  if (area2(p) <= 0) return p;
  const q = new Array(p.length);
  for (let i = 0, n = p.length; i < n; i += 2) { q[i] = p[n - 2 - i]; q[i + 1] = p[n - 1 - i]; }
  return q;
}
export function centroid(p) {
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; }
  return [x / (p.length / 2), z / (p.length / 2)];
}
export function scale(p, s, cx, cz, sz = s) {
  if (cx === undefined) [cx, cz] = centroid(p);
  const q = new Array(p.length);
  for (let i = 0; i < p.length; i += 2) { q[i] = cx + (p[i] - cx) * s; q[i + 1] = cz + (p[i + 1] - cz) * sz; }
  return q;
}
// A rectangle l (along the heading) by w, turned by rot (heading 0 faces +x).
export function rect(cx, cz, l, w, rot = 0) {
  const c = Math.cos(rot), s = Math.sin(rot), hx = l / 2, hz = w / 2;
  return [cx - hx * c - hz * s, cz - hx * s + hz * c, cx + hx * c - hz * s, cz + hx * s + hz * c, cx + hx * c + hz * s, cz + hx * s - hz * c, cx - hx * c + hz * s, cz - hx * s - hz * c];
}
export function oval(cx, cz, rx, rz, n, rot = 0, a0 = 0, a1 = TAU) {
  const p = [], c = Math.cos(rot), s = Math.sin(rot), full = a1 - a0 >= TAU - 1e-9;
  const m = full ? n : n + 1;
  for (let i = 0; i < m; i++) {
    const a = a0 + ((a1 - a0) * i) / n, u = Math.cos(a) * rx, v = Math.sin(a) * rz;
    p.push(cx + u * c - v * s, cz + u * s + v * c);
  }
  return p;
}
// The part of p with nx * x + nz * z <= d (one straight cut).
export function clip(p, nx, nz, d) {
  const q = [], n = p.length;
  for (let i = 0; i < n; i += 2) {
    const j = (i + 2) % n;
    const da = nx * p[i] + nz * p[i + 1] - d, db = nx * p[j] + nz * p[j + 1] - d;
    if (da <= 0) q.push(p[i], p[i + 1]);
    if ((da < 0 && db > 0) || (da > 0 && db < 0)) {
      const t = da / (da - db);
      q.push(p[i] + (p[j] - p[i]) * t, p[i + 1] + (p[j + 1] - p[i + 1]) * t);
    }
  }
  return q;
}
// Triangles of a simple polygon (ear clipping): index triples into its points.
export function inside(p, x, z) {
  let c = false;
  for (let i = 0, n = p.length, j = n - 2; i < n; j = i, i += 2) {
    if ((p[i + 1] > z) !== (p[j + 1] > z) && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c;
  }
  return c;
}
export function triangulate(p) {
  const n = p.length / 2, out = [];
  if (n < 3) return out;
  const idx = [];
  for (let i = 0; i < n; i++) idx.push(i);
  const sign = area2(p) < 0 ? -1 : 1;
  const cross = (a, b, c) => ((p[2 * b] - p[2 * a]) * (p[2 * c + 1] - p[2 * a + 1]) - (p[2 * b + 1] - p[2 * a + 1]) * (p[2 * c] - p[2 * a])) * sign;
  let guard = 0;
  while (idx.length > 3 && guard++ < 10000) {
    let cut = false;
    for (let i = 0; i < idx.length; i++) {
      const a = idx[(i + idx.length - 1) % idx.length], b = idx[i], c = idx[(i + 1) % idx.length];
      if (cross(a, b, c) <= 1e-9) continue;
      let ear = true;
      for (const q of idx) {
        if (q === a || q === b || q === c) continue;
        if (cross(a, b, q) >= 0 && cross(b, c, q) >= 0 && cross(c, a, q) >= 0) { ear = false; break; }
      }
      if (!ear) continue;
      out.push(a, b, c);
      idx.splice(i, 1);
      cut = true;
      break;
    }
    if (!cut) idx.splice(0, 1); // a degenerate corner: drop it
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

// ---- the kit a recipe draws with --------------------------------------------
// Part kinds (plain objects, read by the renderer and the collision fill):
// prism { p, y0, y1, mat, color, top, under, s1, cx, cz, bay, fh, far, solid, sh0, sh1 }
//   an upright extrusion of polygon p from y0 to y1; the top is p scaled
//   by s1 about (cx, cz); top / under: the cap colors (-1: none); mat is a
//   tile builder key ('plain', 'glass', 'office', 'stucco', 'brick',
//   'havana', 'corrugated', 'trim'); far false: not in the far copy;
//   near false: only in the far copy (a coarse stand-in, no mass);
//   air true: an overhang or a skin (a roof rim, a bridge over a road, a
//   glass wall proud of the mass) that is drawn but is no mass below it.
// cyl { x, z, y0, y1, r0, r1, n, color, cap, far, solid, mat }
// ball { x, y, z, r, color, far }
// face { v: [x, y, z] x 3 or 4, color, two, far, mat, lit }
//   lit 'sign': a name letter or a lit panel (white at night), 'warm': a
//   window lit warm at night; both drawn with the street signs' atlas
//   material (render/landmarkmesh.js), near level only.
const WINDOWED = new Set(['glass', 'office', 'stucco', 'brick', 'havana']);
export const isWindowed = (mat) => WINDOWED.has(mat);

class Kit {
  constructor() { this.parts = []; }
  prism(p, y0, y1, o = {}) {
    const q = outward(p), c = centroid(q);
    const part = {
      t: 'prism', p: q, y0, y1, mat: o.mat || 'plain', color: o.color ?? 0xdedad2, top: o.top ?? 0x8f8c84, under: o.under ?? -1,
      s1: o.s1 ?? 1, cx: o.cx ?? c[0], cz: o.cz ?? c[1], bay: o.bay || 3.2, fh: o.fh || 3.6, far: o.far !== false, near: o.near !== false,
      solid: o.solid ?? y0 < 2.5, air: !!o.air, sh0: o.sh0 ?? 0.86, sh1: o.sh1 ?? 1, tris: null,
    };
    this.parts.push(part);
    return part;
  }
  // Stacked prisms through levels [[y, s], ...] (s: scale about the center).
  loft(p, levels, o = {}) {
    const c = o.cx === undefined ? centroid(p) : [o.cx, o.cz];
    for (let k = 0; k + 1 < levels.length; k++) {
      const [y0, s0] = levels[k], [y1, s1] = levels[k + 1], last = k + 2 === levels.length;
      this.prism(scale(p, s0, c[0], c[1]), y0, y1, { ...o, cx: c[0], cz: c[1], s1: s1 / s0, top: last ? o.top : -1, solid: o.solid ?? (k === 0 && y0 < 2.5) });
    }
  }
  cyl(x, z, y0, y1, r0, r1, n, color, o = {}) {
    this.parts.push({ t: 'cyl', x, z, y0, y1, r0, r1, n, color, cap: o.cap !== false && r1 > 0, top: o.top ?? color, far: o.far !== false, solid: o.solid ?? y0 < 2.5, mass: o.mass ?? Math.max(r0, r1) >= 1.5, mat: o.mat || 'plain' });
  }
  ball(x, y, z, r, color, o = {}) {
    this.parts.push({ t: 'ball', x, y, z, r, color, far: o.far !== false, segs: o.segs || 12, rings: o.rings || 7 });
  }
  // A walkable surface (a stair, a ramp, a terrace): people on foot stand
  // on f(x, z) inside polygon p (walkSurface below); vehicles meet the
  // drawn mass under it as solid. Lot features under it are left out.
  // `clear`: the polygon kept free of lot features (the surface and the
  // way to it from the street); the surface's own when left out.
  walk(p, f, clear = p) {
    const box = (q) => {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
      for (let i = 0; i < q.length; i += 2) { x0 = Math.min(x0, q[i]); x1 = Math.max(x1, q[i]); z0 = Math.min(z0, q[i + 1]); z1 = Math.max(z1, q[i + 1]); }
      return [x0, z0, x1, z1];
    };
    const b = box(p), c = box(clear);
    this.parts.push({ t: 'walk', p, f, x0: b[0], z0: b[1], x1: b[2], z1: b[3], clear, cx0: c[0], cz0: c[1], cx1: c[2], cz1: c[3], far: false });
  }
  // A red aircraft warning light (a glow at night).
  light(x, y, z) {
    this.parts.push({ t: 'light', x, y, z, far: false });
  }
  // o.out [nx, nz]: the side the face is seen from (its corners are put
  // in the order whose normal points there).
  face(v, color, o = {}) {
    if (o.out) {
      const a = v[0], b = v[1], c = v[2];
      const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = c[0] - a[0], wy = c[1] - a[1], wz = c[2] - a[2];
      if ((uy * wz - uz * wy) * o.out[0] + (ux * wy - uy * wx) * o.out[1] < 0) v = v.slice().reverse();
    }
    this.parts.push({ t: 'face', v, color, two: !!o.two, far: o.lit ? false : o.far !== false, mat: o.mat || 'plain', lit: o.lit || '' });
  }
  // A name in stroke letters (the street fronts' glyphs), lit at night:
  // at(s, y) is the point s m along the wall (to the right as seen from
  // outside) at height y, out(s) the wall's outward [nx, nz] there; the
  // text is centered on s = mid, its letters lh tall from y0 up.
  letters(text, at, out, mid, y0, lh, color) {
    const u = lh / 6, cw = 4 * u, gap = 1.6 * u, th = Math.max(0.06, u * 1.1);
    let a = mid - (text.length * cw + (text.length - 1) * gap) / 2;
    for (const ch of text) {
      for (const g of glyph(ch)) {
        const s0 = a + g[0] * u, y1 = y0 + g[1] * u, s1 = a + g[2] * u, y2 = y0 + g[3] * u;
        const l = Math.hypot(s1 - s0, y2 - y1) || 1, dx = ((s1 - s0) / l) * th * 0.5, dy = ((y2 - y1) / l) * th * 0.5;
        this.face([at(s0 - dx + dy, y1 - dy - dx), at(s1 + dx + dy, y2 + dy - dx), at(s1 + dx - dy, y2 + dy + dx), at(s0 - dx - dy, y1 - dy + dx)], color, { out: out((s0 + s1) / 2), lit: 'sign' });
      }
      a += cw + gap;
    }
  }
}
// A flat wall for Kit.letters: through (ox, oz), facing out along
// (nx, nz), off m in front of it; s runs to the right seen from outside.
export const wallAt = (ox, oz, nx, nz, off) => [(s, y) => [ox + nz * s + nx * off, y, oz - nx * s + nz * off], () => [nx, nz]];

// ---- footprints from the map data (meters, rounded) -------------------------

const TIDEWATER = poly([[-749, -204], [-774, -215], [-800, -217], [-826, -212], [-852, -196], [-864, -182], [-877, -148], [-873, -137], [-854, -108], [-847, -102], [-829, -91], [-803, -85], [-778, -86], [-751, -98], [-735, -112], [-723, -129], [-713, -154], [-724, -176], [-741, -198]]);
const TIDEWATER_EAST = poly([[-741, -198], [-728, -182], [-714, -186], [-711, -175], [-654, -189], [-662, -217], [-710, -200]]);
const FREEDOM = poly([[-975, -15], [-999, -14], [-1000, -49], [-946, -52], [-945, -15]]);
const MIAMI_TOWER = poly([[-1182, 855], [-1160, 833], [-1128, 832], [-1131, 853], [-1134, 862], [-1147, 877], [-1160, 884], [-1180, 888], [-1181, 871]]);

const OPERA = poly([[-971, -833], [-964, -827], [-964, -818], [-951, -816], [-949, -813], [-948, -810], [-954, -794], [-1016, -792], [-1020, -801], [-1035, -800], [-1051, -832], [-1049, -881], [-1019, -900], [-937, -905], [-936, -873], [-957, -857], [-970, -836]]);
const CONCERT = poly([[-818, -885], [-816, -817], [-825, -812], [-834, -805], [-854, -797], [-884, -797], [-894, -813], [-897, -839], [-886, -858], [-895, -881], [-897, -905], [-873, -906], [-836, -902], [-831, -894], [-821, -886]]);
const MUSEUM_PARK = poly([[-737, -639], [-744, -655], [-819, -620], [-819, -617], [-825, -614], [-827, -610], [-834, -611], [-842, -608], [-846, -600], [-845, -593], [-841, -588], [-845, -583], [-846, -573], [-846, -542], [-811, -537], [-802, -541], [-802, -544], [-757, -563], [-758, -565], [-731, -580], [-694, -592], [-663, -610], [-663, -613], [-559, -661], [-590, -727], [-694, -678], [-686, -663], [-729, -643], [-732, -649], [-734, -648], [-731, -642], [-734, -640]]);
// The shopping blocks of the one footprint (its bridges over South
// Miami Avenue and Southeast 7th Street are drawn above the roads).
const BCC_WEST = poly([[-1496, 1420], [-1494, 1501], [-1347, 1496], [-1350, 1415], [-1456, 1419]]);
const BCC_MID = poly([[-1325, 1415], [-1322, 1494], [-1221, 1491], [-1223, 1412], [-1279, 1413]]);
const BCC_NORTH = poly([[-1227, 1304], [-1330, 1307], [-1327, 1392], [-1280, 1391], [-1225, 1389]]);

// South Beach and Miami Beach (M2 landmarks, docs/PLAN_V5.md): footprints
// from the map data, the same ids in the whole file and the region files.
// The Deco Vault (fp 21751, 10th Street and Washington Avenue): its first
// two points are the Washington Avenue face, south to north.
export const DECO_VAULT = poly([[4748.3, -120], [4742.2, -89.9], [4771.2, -84.1], [4777.3, -114.1]]);
// Sound Garden Hall (fp 21250, 17th Street): its last and first points
// are the 17th Street face; the third and fourth the SoundScape Park face.
const NEW_WORLD = poly([[4638.5, -1342.9], [4640.9, -1251.6], [4684.4, -1252.7], [4682, -1344]]);
// Shaare Ezra Sephardic Congregation (fp 18758, West 41st Street): its
// second and third points are the 41st Street face.
export const SHAARE_EZRA = poly([[4480.6, -3742.4], [4493.3, -3714.8], [4507, -3721.1], [4494.2, -3748.7]]);
// The Giller Building at the corner (fp 18761), its first two points the 41st Street face: the front block of four floors and the taller rear wing.
const GILLER_FRONT = poly([[4459.7, -3708.5], [4478.2, -3707.8], [4472.6, -3721.8], [4463.1, -3734.4], [4450.8, -3728.7]]);
const GILLER_REAR = poly([[4472.6, -3721.8], [4487, -3728.5], [4480.6, -3742.4], [4463.1, -3734.4], [4468.6, -3722.4]]);
// The curved glass office building behind the row (fp 18879): its north west side follows the arc of the aerial photo.
const CURVE_ARC = [[4450.8, -3745.7], [4454.6, -3754.5], [4459.8, -3762.3], [4464, -3768], [4468.9, -3772.8], [4476.6, -3779.7], [4485.5, -3785.1], [4491.5, -3788]];
const CURVE = poly([...CURVE_ARC, [4503.7, -3761.9], [4492.1, -3756], [4485.7, -3771.7], [4468, -3752.8], [4472.1, -3746.8], [4459.8, -3741.2]]);
// The three stores east of it (fp 18755, 21346, 21345), their street faces in line with its own.
const W41_MINT = poly([[4507, -3721.1], [4496.8, -3743.3], [4510.6, -3749.7], [4520.9, -3727.6], [4513.9, -3724.3]]);
const W41_BEIGE = poly([[4510.6, -3749.7], [4520.9, -3727.6], [4534.7, -3734], [4520.5, -3761], [4508.1, -3755.2]]);
// The shops and the office building further east on the same side (fp 21344, 21205, 21228, 21200).
const W41_BANK = poly([[4570.5, -3750.4], [4575.7, -3751.9], [4576.5, -3756], [4562.9, -3779], [4557.6, -3776.5], [4560.2, -3770.7], [4545.1, -3763.8], [4542.3, -3769.9], [4536.4, -3767.2], [4548.7, -3740.4]]);
const W41_COFFEE = poly([[4582.5, -3777.5], [4590, -3760.5], [4603.3, -3766.5], [4591.5, -3792.5], [4586.8, -3789.5], [4590.5, -3781]]);
// (The tile store runs under two meters east, to the office building's wall, so no sliver of ground is shut in between the two.)
const W41_TILE = poly([[4591.5, -3792.5], [4603.3, -3766.5], [4618.9, -3773.5], [4606.4, -3800.9], [4590.8, -3793.9]]);
const W41_OFFICE = poly([[4607, -3798.9], [4617.5, -3776.4], [4646.7, -3789.9], [4636.2, -3812.4]]);
// (The last runs a meter into its neighbor on the east, fp 21344, so no sliver of ground is shut in between the two.)
const W41_SAGE = poly([[4534.7, -3734], [4525.5, -3753.7], [4540.5, -3760.5], [4549.6, -3740.8], [4541.8, -3737.2]]);

// Mid-Beach (2026-12-06, the north strip of the map data): the two Morris
// Lapidus hotels on Collins Avenue at 44th and 45th Street. Footprints
// from the map data (the low podium of each resort, Collins Avenue on the
// west, the beach on the east).
// Grand Crescent (fp 22912).
export const GRAND_CRESCENT = poly([[5757.9, -4175.4], [5773, -4178.4], [5783.9, -4189.1], [5793.4, -4192.1], [5804.6, -4193.5], [5805.7, -4191.4], [5820.2, -4189.4], [5820.9, -4194.5], [5827.4, -4195], [5830.6, -4218.2], [5832.4, -4218], [5835.6, -4193.8], [5863.3, -4189.7], [5860.2, -4214], [5857.8, -4214.4], [5858.6, -4220.1], [5865.2, -4219.2], [5869.8, -4253.4], [5881.3, -4251.9], [5883, -4265], [5877.6, -4265.7], [5877.8, -4267.3], [5888.7, -4265.8], [5896, -4320], [5815.9, -4330.8], [5816.2, -4333], [5811.8, -4333.6], [5811.5, -4331.5], [5766.2, -4337.6], [5766.4, -4339.8], [5749.1, -4342.1], [5748.9, -4321.7], [5743, -4277.8], [5744.7, -4275.8], [5739.6, -4276.3], [5737.5, -4266.8], [5733.3, -4267.5], [5730.7, -4251.1], [5739.7, -4232.4], [5739.4, -4217.8], [5732.4, -4201.4], [5724.2, -4190.8], [5736.8, -4180.8], [5735.7, -4165.6], [5725, -4163.1], [5718, -4148.6], [5711.3, -4148.9], [5710.1, -4132.6], [5719.8, -4124.9], [5735.3, -4129.6], [5733.6, -4135.7], [5740.6, -4139.6], [5746.2, -4147.1], [5746.6, -4155.1], [5744.4, -4160], [5756.8, -4160]]);
// Palm Rock (fp 22832).
const EDEN_ROC = poly([[5760.9, -4448.9], [5914.8, -4430.9], [5904.8, -4363.3], [5886.3, -4352.5], [5880.9, -4330], [5750, -4348], [5751.3, -4368.7], [5757.6, -4386.6], [5748, -4391.9], [5752.3, -4403.5], [5745.5, -4405.1], [5748.2, -4416.4], [5755, -4414.7], [5757.9, -4424.2]]);
// A curved slab: the band between radii r0 and r1 about (cx, cz), from
// angle a0 to a1 (radians, heading convention), n segments a side.
export function arcBand(cx, cz, r0, r1, a0, a1, n) {
  const out = oval(cx, cz, r1, r1, n, 0, a0, a1), inner = oval(cx, cz, r0, r0, n, 0, a0, a1);
  for (let i = inner.length - 2; i >= 0; i -= 2) out.push(inner[i], inner[i + 1]);
  return out;
}

// A frame on one face of a footprint: from point a toward point b, s m
// along the face and d m out of it (d < 0 is inside); `rect(s0, s1, d0, d1)`
// is the polygon of that span, `at(s, d)` one point.
export function faceFrame(ax, az, bx, bz, cx, cz) {
  const l = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / l, uz = (bz - az) / l;
  // The normal that points away from the center (cx, cz).
  let nx = -uz, nz = ux;
  if (nx * (cx - ax) + nz * (cz - az) > 0) { nx = -nx; nz = -nz; }
  const at = (s, d) => [ax + ux * s + nx * d, az + uz * s + nz * d];
  return {
    len: l, ux, uz, nx, nz, at,
    rect: (s0, s1, d0, d1) => [...at(s0, d0), ...at(s1, d0), ...at(s1, d1), ...at(s0, d1)],
  };
}

// A ground point [x, z] at height y, as [x, y, z].
const up = (q, y) => [q[0], y, q[1]];

// Street furniture of West 41st Street: a black post with three lanterns, one at the top and one on each arm (2017 street photos).
function lantern(K, x, z, ux = 0.909, uz = -0.418) {
  const O = { solid: false, far: false, cap: false }, IRON = 0x1b1d1c;
  K.cyl(x, z, 0, 0.8, 0.2, 0.12, 4, IRON, O);
  K.cyl(x, z, 0.8, 4.3, 0.08, 0.07, 4, IRON, O);
  K.face([[x - ux * 0.62, 3.55, z - uz * 0.62], [x + ux * 0.62, 3.55, z + uz * 0.62], [x + ux * 0.62, 3.67, z + uz * 0.62], [x - ux * 0.62, 3.67, z - uz * 0.62]], IRON, { two: true, far: false });
  for (const [s, y, h] of [[0, 4.3, 0.62], [-0.6, 3.67, 0.46], [0.6, 3.67, 0.46]]) {
    K.cyl(x + ux * s, z + uz * s, y, y + h, 0.1, 0.19, 4, 0xe9dfb8, O);
    K.cyl(x + ux * s, z + uz * s, y + h, y + h + 0.26, 0.22, 0.02, 4, IRON, O);
  }
}
// A clipped planting bed along the curb: dark sides, a lighter top.
const bed = (K, r) => K.prism(r, 0, 0.62, { color: 0x3f5f2c, top: 0x5f7f3c, solid: false, air: true, far: false });
// Machines on a flat roof: gray boxes [x, z, half length, half width, height] turned by rot.
const roofUnits = (K, y, rot, list) => { for (const [x, z, a, b, h] of list) K.prism(rect(x, z, a * 2, b * 2, rot), y, y + h, { color: 0xb4b4b0, top: 0xc4c4c0, solid: false, far: false }); };
const WHITE = 0xf1efe9, STONE = 0xd8cbb4, ROOF = 0xb9bbbd, CONCRETE = 0xbdb8ae;

// A wavy band over a path (the Brickell climate ribbon), on thin posts
// where it runs over a roof (`roofs`: polygons).
function ribbon(K, path, width, y, color, postY, roofs) {
  // Catmull-Rom through the path points.
  const pts = [], n = path.length;
  for (let k = 0; k + 1 < n; k++) {
    const a = path[Math.max(0, k - 1)], b = path[k], c = path[k + 1], d = path[Math.min(n - 1, k + 2)];
    for (let q = 0; q < 4; q++) {
      const t = q / 4, t2 = t * t, t3 = t2 * t;
      pts.push([
        0.5 * (2 * b[0] + (c[0] - a[0]) * t + (2 * a[0] - 5 * b[0] + 4 * c[0] - d[0]) * t2 + (3 * b[0] - a[0] - 3 * c[0] + d[0]) * t3),
        0.5 * (2 * b[1] + (c[1] - a[1]) * t + (2 * a[1] - 5 * b[1] + 4 * c[1] - d[1]) * t2 + (3 * b[1] - a[1] - 3 * c[1] + d[1]) * t3),
      ]);
    }
  }
  pts.push(path[n - 1]);
  const row = [];
  let run = 0;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, nz = (b[0] - a[0]) / l;
    if (i) run += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const w = (width * (0.75 + 0.25 * Math.sin(run * 0.05))) / 2;
    const yl = y + 2.2 * Math.sin(run * 0.07), yr = y + 2.2 * Math.sin(run * 0.07 + 1.9);
    row.push([pts[i][0] + nx * w, yl, pts[i][1] + nz * w, pts[i][0] - nx * w, yr, pts[i][1] - nz * w]);
    if (i % 4 === 2 && roofs.some((r) => inside(r, pts[i][0], pts[i][1]))) K.cyl(pts[i][0], pts[i][1], postY, Math.min(yl, yr) + 0.6, 0.35, 0.35, 5, 0xd9dde0, { far: false, solid: false, cap: false, mat: 'trim' });
  }
  for (let i = 0; i + 1 < row.length; i++) {
    const a = row[i], b = row[i + 1];
    K.face([[a[0], a[1], a[2]], [b[0], b[1], b[2]], [b[3], b[4], b[5]], [a[3], a[4], a[5]]], color, { two: true });
  }
}

// ---- the recipes -----------------------------------------------------------------

export const LANDMARK_SHAPES = [
  {
    // Bayfront arena: the white oval bowl with its overhanging roof disc,
    // the glass lobby and broad stair toward Biscayne Boulevard (west).
    id: 'kaseya-center', name: 'Tidewater Arena', fps: [17186, 17197], at: [-795, -151], conf: 'high',
    build(K) {
      const [cx, cz] = [-795, -151];
      // The plaza stair on the Biscayne Boulevard side (the data's plaza
      // lot, northwest of the bowl): STEPS low curved steps up to the lobby
      // terrace at TERRACE m, walkable (K.walk). It keeps north of the car
      // park's listed spots and off the road.
      const TERRACE = 5.1, STEPS = 20, gT = 1.1, gF = 1.29;
      const flank = (g) => clip(clip(clip(clip(scale(TIDEWATER, g, cx, cz), 0, 1, -163), 0, -1, 208), 1, 0, -860), -1, 0, 904);
      for (let k = 1; k <= STEPS; k++) K.prism(flank(gF - ((gF - gT) * (k - 1)) / STEPS), 0, (TERRACE * k) / STEPS, { color: 0xd3ccbf, top: k === STEPS ? 0xdcd6ca : 0xd9d3c7, solid: false, far: false, sh0: 1 });
      for (const [g, y] of [[gF, 1.7], [(gF + gT) / 2, 3.4], [gT, TERRACE]]) K.prism(flank(g), 0, y, { color: 0xd3ccbf, top: 0xd9d3c7, solid: false, near: false, sh0: 1 });
      K.walk(flank(gF), (x, z) => {
        const g = gauge(TIDEWATER, cx, cz, x, z);
        return Math.min(TERRACE, Math.max(0, (TERRACE * (gF - g)) / (gF - gT) + (0.5 * TERRACE) / STEPS));
      }, clip(clip(clip(clip(scale(TIDEWATER, 1.7, cx, cz), 0, 1, -163), 0, -1, 208), 1, 0, -858), -1, 0, 924));
      K.prism(TIDEWATER, 0, 9, { color: 0xdcd8ce, top: -1 });
      K.loft(TIDEWATER, [[9, 0.985], [31, 0.985]], { color: WHITE, top: -1, cx, cz, sh0: 0.92 });
      // Glass lobby wall facing the boulevard.
      K.prism(clip(scale(TIDEWATER, 1.012, cx, cz), 1, 0, -861), 5.1, 26, { mat: 'glass', color: 0x86b2c8, top: -1, solid: false, air: true, bay: 3, fh: 4.2 });
      // A dark ribbon of windows round the bowl.
      K.loft(TIDEWATER, [[17, 0.992], [19.6, 0.992]], { color: 0x33475a, top: -1, cx, cz, solid: false, far: false, sh0: 1 });
      // The roof: an overhanging white rim, then the shallow dome.
      K.prism(scale(TIDEWATER, 1.035, cx, cz), 29, 31, { color: 0xfafaf6, top: ROOF, under: 0xb8b6b0, solid: false, air: true });
      K.loft(TIDEWATER, [[31, 0.9], [35, 0.78], [38, 0.55], [39.5, 0.25]], { color: ROOF, top: 0xa9acb0, cx, cz, solid: false, sh0: 1 });
      // The bay side wing (terraces and restaurants).
      K.prism(TIDEWATER_EAST, 0, 13, { mat: 'stucco', color: WHITE, top: 0xa9a7a0, fh: 4.3 });
    },
  },
  {
    // Cream Mediterranean Revival tower (1925) on a wide three storey
    // base: square shaft, belfry, octagonal lantern and cupola.
    id: 'freedom-tower', name: 'Freedom Tower', fps: [17242], at: [-973, -33], conf: 'high',
    build(K) {
      const C = 0xf6e2b0, T = 0xfaf0cc, x = -973, z = -33;
      K.prism(FREEDOM, 0, 15.5, { mat: 'stucco', color: C, top: 0xb7a98a, fh: 5 });
      K.prism(scale(FREEDOM, 1.025), 15, 16.2, { color: T, top: 0xb7a98a, solid: false, far: false, air: true });
      K.prism(rect(x, z, 15.5, 15.5), 15.5, 52, { mat: 'stucco', color: C, top: -1, bay: 3.9, fh: 3.65, solid: false });
      K.prism(rect(x, z, 17.5, 17.5), 51.2, 52.6, { color: T, top: T, under: 0xbfb08a, solid: false });
      K.prism(rect(x, z, 12.5, 12.5), 52.6, 62, { mat: 'stucco', color: C, top: T, bay: 4.2, fh: 4.7, solid: false });
      for (const [ox, oz] of [[-7.6, -7.6], [7.6, -7.6], [7.6, 7.6], [-7.6, 7.6]]) K.cyl(x + ox, z + oz, 52.6, 57, 0.9, 0.15, 5, T, { far: false, solid: false, cap: false });
      K.prism(oval(x, z, 5.4, 5.4, 8, Math.PI / 8), 62, 69.5, { color: T, top: T, solid: false });
      K.cyl(x, z, 69.5, 74.5, 4.9, 1.5, 8, 0xdcc78c, { solid: false, cap: false });
      K.cyl(x, z, 74.5, 78, 1.5, 0.3, 6, 0xdcc78c, { solid: false, cap: false });
      K.cyl(x, z, 78, 83, 0.18, 0.05, 4, 0x6a6458, { solid: false, cap: false, far: false });
      K.light(x, 83.2, z);
    },
  },
  {
    // Two halls facing each other across Biscayne Boulevard: stepped
    // stone volumes with glass lobbies, and the kept Art Deco tower.
    id: 'arsht-center', name: 'Opal Opera House', fps: [17247, 17257], at: [-915, -850], conf: 'medium',
    build(K) {
      const G = { mat: 'glass', color: 0x9cc4d0, top: -1, solid: false, air: true, bay: 3, fh: 4.5 };
      // Opera house (west of the boulevard): podium, two terraces, fly tower.
      const O = clip(OPERA, 1, 0, -950), oc = [-1000, -850];
      K.prism(O, 0, 13, { color: STONE, top: 0xb7ad9b });
      K.loft(O, [[13, 0.84], [22, 0.84]], { color: STONE, top: 0xb7ad9b, cx: oc[0], cz: oc[1], solid: false });
      K.loft(O, [[22, 0.66], [30, 0.66]], { color: 0xe0d4be, top: 0xb7ad9b, cx: oc[0], cz: oc[1], solid: false });
      K.prism(rect(-1014, -852, 30, 44), 30, 43, { color: 0xcdbfa8, top: 0xa9a092, solid: false });
      K.prism(clip(scale(O, 1.02, oc[0], oc[1]), -1, 0, 984), 1, 19, G);
      // The Art Deco tower kept from the old store, at the plaza corner.
      K.prism(oval(-940, -819, 8.6, 8.6, 8, Math.PI / 8), 0, 27, { mat: 'stucco', color: 0xf3eee2, top: 0xcfc8b8, bay: 3.3, fh: 3.8 });
      K.prism(oval(-940, -819, 6.4, 6.4, 8, Math.PI / 8), 27, 31, { color: 0xf3eee2, top: 0xcfc8b8, solid: false });
      K.prism(oval(-940, -819, 4, 4, 8, Math.PI / 8), 31, 34.5, { color: 0xf3eee2, top: 0xcfc8b8, solid: false, far: false });
      // Concert hall (east of the boulevard).
      const hc = [-857, -852];
      K.prism(CONCERT, 0, 12, { color: STONE, top: 0xb7ad9b });
      K.loft(CONCERT, [[12, 0.84], [22, 0.84]], { color: STONE, top: 0xb7ad9b, cx: hc[0], cz: hc[1], solid: false });
      K.loft(CONCERT, [[22, 0.6], [37, 0.6]], { color: 0xe0d4be, top: 0xa9a092, cx: hc[0], cz: hc[1], solid: false });
      K.prism(clip(scale(CONCERT, 1.02, hc[0], hc[1]), 1, 0, -878), 1, 19, G);
    },
  },
  {
    // Museum Park's shared podium (one footprint in the data) with the
    // art museum (a broad flat canopy on thin columns over a raised
    // platform, hanging gardens) and the science museum (two bars, the
    // aquarium core, the white planetarium ball).
    id: 'museum-park', name: 'Bayview Art Museum and Starlight Science Museum', fps: [18307, 17765], at: [-700, -630], conf: 'medium',
    build(K) {
      K.prism(MUSEUM_PARK, 0, 4.2, { color: CONCRETE, top: 0xb1ada3 });
      // Art museum. Long axis along the platform's long side.
      const cx = -626.5, cz = -669.5, rot = Math.atan2(-48, 104), ux = Math.cos(rot), uz = Math.sin(rot), vx = -uz, vz = ux;
      K.prism(rect(cx, cz, 113, 71, rot), 0, 6, { color: 0xc4bfb4, top: 0xa8a297 });
      K.prism(rect(cx - ux * 4, cz - uz * 4, 70, 42, rot), 6, 17.5, { mat: 'office', color: 0xb4b2aa, top: 0x8f8c84, solid: false, bay: 5, fh: 5.6 });
      K.prism(rect(cx, cz, 113, 71, rot), 19.6, 20.7, { color: 0xa69c8c, top: 0x958b7c, under: 0x6f675c, solid: false });
      for (let u = -52; u <= 52; u += 13) {
        for (const v of u === -52 || u === 52 ? [-32, -16, 0, 16, 32] : [-32, 32]) {
          K.cyl(cx + ux * u + vx * v, cz + uz * u + vz * v, 6, 19.6, 0.42, 0.42, 5, 0xd3cfc6, { far: false, solid: false, cap: false, mat: 'trim' });
        }
      }
      // Hanging gardens: green columns under the canopy on the bay and park sides.
      for (let v = -26; v <= 26; v += 7.4) K.cyl(cx + ux * 45 + vx * v, cz + uz * 45 + vz * v, 8, 19.6, 0.95, 0.95, 5, 0x3f7a3a, { far: false, solid: false, cap: false });
      for (let u = -40; u <= 36; u += 9.5) K.cyl(cx + ux * u + vx * 27, cz + uz * u + vz * 27, 8.5, 19.6, 0.95, 0.95, 5, 0x47843f, { far: false, solid: false, cap: false });
      // Science museum.
      const W = 0xe9e9e4, fr = Math.atan2(-35, 75);
      K.prism(rect(-776.8, -627.5, 76, 19, fr), 4.2, 30, { mat: 'office', color: W, top: 0xb9b9b4, solid: false, bay: 4.4, fh: 4.3 });
      K.prism(rect(-834, -573, 21, 54), 4.2, 28, { mat: 'office', color: W, top: 0xb9b9b4, solid: false, bay: 4.4, fh: 4.3 });
      K.loft(oval(-800, -585, 14, 14, 14), [[4.2, 1], [23, 1.16]], { color: 0xdfe3e2, top: 0x3d8fb0, solid: false });
      K.cyl(-757, -607, 4.2, 9, 6.5, 6.5, 10, 0xd4d4d0, { solid: false, cap: false });
      K.ball(-757, 16, -607, 10.6, 0xf6f6f2);
    },
  },
  {
    // The shopping blocks joined by bridges and the long wavy climate
    // ribbon canopy over their roofs and the two streets.
    id: 'brickell-city-ctr', name: 'Twin Spires', fps: [9605], at: [-1330, 1410], conf: 'medium',
    build(K) {
      const o = { mat: 'office', color: 0xd9d5ca, top: 0xa9a59b, bay: 4.5, fh: 5.2 };
      for (const p of [BCC_WEST, BCC_MID, BCC_NORTH]) K.prism(p, 0, 21, o);
      K.prism(poly([[-1350, 1444], [-1350, 1467], [-1322, 1467], [-1322, 1444]]), 8, 21, { ...o, under: 0x8f8b82, solid: false, air: true });
      K.prism(poly([[-1307, 1390], [-1307, 1414], [-1279, 1414], [-1279, 1390]]), 8, 21, { ...o, under: 0x8f8b82, solid: false, air: true });
      ribbon(K, [[-1278, 1312], [-1268, 1352], [-1286, 1392], [-1270, 1426], [-1284, 1462], [-1312, 1476], [-1344, 1458], [-1398, 1468], [-1448, 1452], [-1486, 1462]], 19, 30, 0xe6f0f4, 21, [BCC_WEST, BCC_MID, BCC_NORTH]);
    },
  },
  {
    // Three stepped glass tiers with curved faces (1987).
    id: 'miami-tower', name: 'Miami Tower', fps: [9199, 9200, 9201], at: [-1158, 858], conf: 'high',
    build(K) {
      const o = { mat: 'office', color: 0xf1f4f6, cx: -1171, cz: 844, bay: 3, fh: 3.9 };
      // The data footprint's west edge stands on the street: back to the sidewalk line.
      const T = clip(MIAMI_TOWER, -1, 0, 1178.5);
      K.prism(T, 0, 118, { ...o, top: 0xe9ecee });
      K.prism(scale(T, 0.85, o.cx, o.cz), 118, 158, { ...o, top: 0xe9ecee, solid: false });
      K.prism(scale(T, 0.7, o.cx, o.cz), 158, 191, { ...o, top: 0xe9ecee, solid: false });
      // Its parking podium wraps the curved side (two more footprints).
      const G = { mat: 'office', color: 0xd3d6d8, top: 0xa4a6a8, bay: 4, fh: 3.2 };
      K.prism(poly([[-1129, 838], [-1125, 832], [-1105, 831], [-1105, 856], [-1178, 896], [-1176, 888], [-1160, 884], [-1147, 877], [-1134, 862], [-1130, 845]]), 0, 35, G);
      K.prism(poly([[-1178, 896], [-1178, 909], [-1103, 907], [-1105, 856]]), 0, 32, G);
      // Roof mast with its warning light.
      K.cyl(-1162, 852, 191, 205, 0.22, 0.06, 5, 0xd8d8d8, { solid: false, cap: false, far: false });
      K.light(-1162, 205.2, 852);
    },
  },
  {
    // The 1927 Mediterranean Revival storage building on Washington
    // Avenue: a tall, almost windowless sand block, the later top floors
    // set back, the carved stone frontispiece round the door, columns,
    // corner finials and a small tiled belvedere on the roof.
    id: 'wolfsonian', name: 'The Deco Vault', fps: [21751], at: [4759.8, -102], conf: 'medium',
    build(K) {
      const W = DECO_VAULT, [cx, cz] = centroid(W), F = faceFrame(W[0], W[1], W[2], W[3], cx, cz), m = F.len / 2;
      // Pale stucco, few and small windows (it was built as a warehouse).
      const SAND = 0xecdcbc, CARVED = 0xd2ad7c, TRIM = 0xf7ecd6, TILE = 0xb4583a;
      K.prism(W, 0, 24.5, { color: SAND, top: 0x9c8f7e });
      // Small windows in a few upright rows on each face (none behind the
      // frontispiece); some lit at night.
      for (let i = 0; i < W.length; i += 2) {
        const j = (i + 2) % W.length, G = faceFrame(W[i], W[i + 1], W[j], W[j + 1], cx, cz);
        for (let c = 0; c < 4; c++) {
          const s = G.len * (0.14 + 0.24 * c);
          if (i === 0 && Math.abs(s - m) < 7) continue;
          for (let r = 0; r < 5; r++) {
            const y = 3.6 + r * 4.3, a = G.at(s - 0.55, 0.04), b = G.at(s + 0.55, 0.04);
            K.face([up(a, y), up(b, y), up(b, y + 1.7), up(a, y + 1.7)], (c + r + i) % 3 ? 0x3d3a36 : 0xf0f0f0, (c + r + i) % 3 ? { out: [G.nx, G.nz], far: false } : { out: [G.nx, G.nz], lit: 'warm' });
          }
        }
      }
      K.prism(scale(W, 1.018, cx, cz), 23.7, 24.6, { color: TRIM, top: 0x9c8f7e, under: 0xcdb48c, solid: false, air: true });
      K.prism(scale(W, 0.86, cx, cz), 24.5, 28.5, { mat: 'stucco', color: 0xf2e6cc, top: 0x9c8f7e, bay: 3.4, fh: 4, solid: false });
      // The frontispiece: proud of the face, stepped at the top.
      K.prism(F.rect(m - 5.5, m + 5.5, -0.2, 0.7), 0, 15.5, { color: CARVED, top: 0xe2c193 });
      K.prism(F.rect(m - 3.5, m + 3.5, -0.2, 0.7), 15.5, 17.5, { color: CARVED, top: 0xe2c193, solid: false });
      K.prism(F.rect(m - 1.5, m + 1.5, -0.2, 0.7), 17.5, 19.5, { color: CARVED, top: 0xe2c193, solid: false });
      const panel = (s0, s1, y0, y1, color) => {
        const a = F.at(s0, 0.72), b = F.at(s1, 0.72);
        K.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], color, { two: true, far: false });
      };
      panel(m - 4.3, m + 4.3, 7, 13.5, 0xa97a48); // the carved field
      panel(m - 1.9, m + 1.9, 0.05, 5.2, 0x3a2a20); // the door
      panel(m - 3.8, m + 3.8, 5.2, 6.45, 0xf1dfb8); // the lintel
      for (const s of [m - 4.7, m + 4.7]) { const [x, z] = F.at(s, 1.15); K.cyl(x, z, 0, 6.6, 0.45, 0.45, 6, 0xdcb680, { far: false }); }
      // The name on the lintel, lit at night (s runs to the right seen from the avenue).
      const o = F.at(m, 0.75);
      K.letters('DECO VAULT', ...wallAt(o[0], o[1], F.nx, F.nz, 0), 0, 5.45, 0.75, 0x5a3a1c);
      // Finials on the parapet corners.
      for (let i = 0; i < W.length; i += 2) K.cyl(W[i], W[i + 1], 24.6, 26.8, 0.5, 0.08, 4, TRIM, { far: false, solid: false, cap: false });
      // The tower above the Washington Avenue face: an open arcaded
      // belvedere under a tiled hip, seen over the parapet from the street.
      const bel = F.rect(m - 4.5, m + 4.5, -11, -3.4);
      K.prism(bel, 28.5, 35.5, { mat: 'stucco', color: TRIM, top: -1, bay: 2.2, fh: 3.5, solid: false });
      K.prism(scale(bel, 1.1), 35.5, 36.2, { color: 0xfbf3e2, top: -1, under: 0xd9c9a8, solid: false, air: true });
      K.loft(bel, [[36.2, 1.1], [39.5, 0.12]], { color: TILE, top: TILE, solid: false });
    },
  },
  {
    // Frank Gehry's concert hall (2011): a plain white box, the tall glass
    // wall of the atrium and the big projection wall both facing
    // SoundScape Park (east), the hall's taller box above the roof and a
    // thin white canopy over the park entrance.
    id: 'new-world-center', name: 'Sound Garden Hall', fps: [21250], at: [4661.4, -1297.8], conf: 'medium',
    build(K) {
      const P = NEW_WORLD, [cx, cz] = centroid(P), E = faceFrame(P[6], P[7], P[4], P[5], cx, cz);
      const BODY = 0xf3f2ec;
      K.prism(P, 0, 24, { color: BODY, top: 0xc9c9c4, sh0: 0.9 });
      K.prism(E.rect(24, 72, -10, -36), 24, 33, { color: BODY, top: 0xc3c3be, solid: false });
      // The atrium glass, the full height of the park face's north half.
      K.prism(E.rect(3, 50, -0.3, 0.4), 0.6, 22.5, { mat: 'glass', color: 0x8fb8c8, top: -1, solid: false, air: true, bay: 3, fh: 4.2 });
      // The projection wall, a smooth pale screen with a dark rim.
      const face = (s0, s1, d, y0, y1, color, o) => {
        const a = E.at(s0, d), b = E.at(s1, d);
        K.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], color, o);
      };
      face(53, 89, 0.4, 2.5, 21.5, 0x5d6266, { two: true });
      face(54, 88, 0.45, 3.2, 20.8, 0xe6eaee, { two: true });
      // The screen lit at night (the park's open air shows), near level only.
      face(54, 88, 0.47, 3.2, 20.8, 0xe6eaee, { out: [E.nx, E.nz], lit: 'sign' });
      // The white angular volumes of the atrium seen through the glass
      // (drawn just in front of it), lit white at night.
      const vol = (q, color) => K.face(q.map(([s, y]) => up(E.at(s, 0.46), y)), color, { out: [E.nx, E.nz], lit: 'sign' });
      vol([[7, 2.4], [19.5, 4.6], [18.6, 13.6], [8.2, 11.4]], 0xf6f6f1);
      vol([[21.5, 8.6], [35.5, 7.2], [36.6, 17.6], [22.6, 19.8]], 0xe4e5e0);
      vol([[37.6, 1.8], [46.5, 3.6], [45.6, 11.8], [38.6, 10.6]], 0xfbfbf7);
      vol([[10.5, 14.8], [20.4, 15.9], [19.6, 20.8], [11.2, 20.2]], 0xdadbd5);
      // The cantilevered canopy over the entrance plaza.
      K.prism(E.rect(1, 34, 0.4, 6.5), 7.2, 7.8, { color: 0xfbfbf8, top: 0xdedfda, under: 0xd4d5d0, solid: false, air: true });
      // The name, lit at night: on the hall box toward the park and high on
      // the 17th Street face.
      K.letters('SOUND GARDEN HALL', ...wallAt(...E.at(48, -9.82), E.nx, E.nz, 0), 0, 27.4, 2.2, 0x2c3540);
      const N = faceFrame(P[6], P[7], P[0], P[1], cx, cz), q = N.at(N.len / 2, 0.18);
      K.letters('SOUND GARDEN HALL', ...wallAt(q[0], q[1], N.nx, N.nz, 0), 0, 19.2, 1.7, 0x2c3540);
    },
  },
  {
    // 945 West 41st Street, Shaare Ezra Sephardic Congregation (fp 18758),
    // from the 2017 street photos (docs/REAL_BUILDINGS_PHOTOS.md): a low
    // flat front right at the sidewalk. At the ground a glass entrance
    // between white posts and, east of it, a screen of tilted concrete
    // slabs; over them a pale stone band with the name, one long strip of
    // mirror glass and a blank gray concrete parapet in panels. Its west
    // wall, over the parking lot, is plain and pale. A planting bed with
    // royal palms and black lantern posts stand along the curb.
    id: 'shaare-ezra', name: 'Shaare Ezra Sephardic Congregation', fps: [18758], at: [4493.8, -3731.8], conf: 'medium',
    build(K) {
      const P = SHAARE_EZRA, [cx, cz] = centroid(P), S = faceFrame(P[2], P[3], P[4], P[5], cx, cz), A = S.len;
      const CONC = 0xb7b3a8, STONEB = 0xdedbd0, DARK = 0x1c2022, SLAB = 0xcac7ba;
      const at = (s, y, d = 0.05) => { const q = S.at(s, d); return [q[0], y, q[1]]; };
      const out = { out: [S.nx, S.nz], far: false };
      const quad = (s0, s1, y0, y1, color, d = 0.05, o = out) => K.face([at(s0, y0, d), at(s1, y0, d), at(s1, y1, d), at(s0, y1, d)], color, o);
      K.prism(P, 0, 8, { color: CONC, top: 0x9c9a94 });
      // The ground floor in shade behind the slabs.
      quad(0.1, A - 0.1, 0.05, 2.7, DARK, 0.03);
      // The entrance: tan panels over the glass, white posts, the double door in the middle of the front.
      quad(2.5, 9.5, 2.15, 2.7, 0xb89a6c, 0.05);
      for (const s of [2.5, 4.3, 6.35, 8.75, 9.5]) quad(s - 0.07, s + 0.07, 0.05, 2.7, 0xe8e6de, 0.09);
      quad(6.45, 8.65, 0.05, 2.15, 0x39474c, 0.06);
      quad(7.52, 7.58, 0.05, 2.15, 0xe8e6de, 0.08);
      // The tilted slabs, wide at the foot and narrow at the top, each standing out on one edge.
      const slab = (s) => K.face([at(s, 0.05, 0.42), at(s + 0.62, 0.05, 0.12), at(s + 0.7, 2.7, 0.06), at(s + 0.24, 2.7, 0.3)], SLAB, { two: true, far: false });
      for (const s of [0.15, 1]) slab(s);
      for (let k = 0; k < 7; k++) slab(9.75 + k * 0.76);
      // The stone band with the name, a little proud of the wall, its panel joints.
      K.prism(S.rect(0, A, 0, 0.45), 2.7, 4.1, { color: STONEB, top: 0xd0cdc2, under: 0x9d9a90, solid: false, air: true });
      const c = S.at(A / 2, 0.49);
      K.letters('SHAARE EZRA', ...wallAt(c[0], c[1], S.nx, S.nz, 0), 0, 3.42, 0.46, 0x4a3b2a);
      K.letters('SEPHARDIC CONGREGATION', ...wallAt(c[0], c[1], S.nx, S.nz, 0), 0, 2.98, 0.24, 0x4a3b2a);
      // The strip of mirror glass: sky and palms in its panes.
      const PANE = [0xb9cdd2, 0x5d7376, 0x9fb8be, 0x45595b, 0xaec4c9];
      quad(0.35, A - 0.35, 4.1, 6.1, DARK, 0.04);
      for (let k = 0, n = 10, w = (A - 0.8) / 10; k < n; k++) quad(0.4 + k * w + 0.05, 0.4 + (k + 1) * w - 0.05, 4.16, 6.04, PANE[(k * 3) % 5], 0.06);
      // The parapet's panel joints and coping.
      for (let k = 1; k < 6; k++) { const s = (A * k) / 6; quad(s - 0.025, s + 0.025, 6.15, 7.95, 0x8f8b80, 0.04); quad(s - 0.02, s + 0.02, 2.72, 4.08, 0xb4b0a4, 0.47); }
      K.prism(S.rect(-0.05, A + 0.05, -0.35, 0.08), 7.95, 8.12, { color: 0xc9c6bb, top: 0xc9c6bb, solid: false, air: true, far: false });
      // The pale west wall over the parking lot.
      const W = faceFrame(P[0], P[1], P[2], P[3], cx, cz);
      K.face([up(W.at(0, 0.04), 0), up(W.at(W.len, 0.04), 0), up(W.at(W.len, 0.04), 8), up(W.at(0, 0.04), 8)], 0xf4f2ea, { out: [W.nx, W.nz], far: false });
      roofUnits(K, 8, Math.atan2(S.uz, S.ux), [[4489, -3735, 1.3, 0.9, 1.3], [4495.5, -3738.5, 0.8, 0.8, 0.9], [4498, -3727.5, 0.7, 0.9, 0.8]]);

      // ---- its sidewalk: paved from the wall to the curb strip, beds and lantern posts (the royal palms are the map's, data.palms) ----
      const r = S.rect(0, A, 0, 5.6);
      K.face([[r[0], 0.13, r[1]], [r[2], 0.13, r[3]], [r[4], 0.13, r[5]], [r[6], 0.13, r[7]]], 0xb9b3a6, { two: true, far: false });
      for (const [s0, s1] of [[1.2, 6], [8.9, A]]) bed(K, S.rect(s0, s1, 3.1, 4.5));
      lantern(K, ...S.at(0.5, 4));
    },
  },
  {
    // The Giller Building at 975 West 41st Street (fp 18761, 1957) and the
    // parking lot between it and Shaare Ezra, from the same street photos
    // and the aerial: a white block of four floors with an open balcony
    // between white slabs at every floor of the street face, a blank
    // white wall over the lot with a strip window under a concrete eyebrow
    // at each floor, a dark hedge at its foot, and a taller white wing with
    // ribbon windows behind.
    id: 'w41-giller', name: 'West 41st Street corner office building', fps: [18761], at: [4465, -3722], conf: 'medium',
    build(K) {
      const WALL = 0xf6f7f4, SLAB = 0xffffff, GLASS = 0x2f3d44;
      const F = faceFrame(4459.7, -3708.5, 4478.2, -3707.8, 4463, -3722); // the street face
      const G = faceFrame(4478.2, -3707.8, 4472.6, -3721.8, 4460, -3718); // the wall over the lot
      const W = faceFrame(4459.7, -3708.5, 4450.8, -3728.7, 4465, -3722); // the west side
      const quad = (X, s0, s1, y0, y1, color, d = 0.05) => K.face([up(X.at(s0, d), y0), up(X.at(s1, d), y0), up(X.at(s1, d), y1), up(X.at(s0, d), y1)], color, { out: [X.nx, X.nz], far: false });
      const slab = (X, s0, s1, y0, y1, d) => K.prism(X.rect(s0, s1, 0, d), y0, y1, { color: SLAB, top: SLAB, under: 0xcfd0cc, solid: false, air: true });
      K.prism(GILLER_FRONT, 0, 13.6, { color: WALL, top: 0xaaa89f });
      K.prism(GILLER_REAR, 0, 20, { color: WALL, top: 0xaaa89f });
      const FL = [3.4, 6.75, 10.1]; // the upper floors
      // The street face: the lobby glass, three floors of balconies between slabs.
      quad(F, 1, F.len - 1, 0.1, 2.9, GLASS);
      for (const y of FL) {
        quad(F, 0.5, F.len - 0.4, y + 0.3, y + 2.95, 0x5c7076);
        slab(F, 0, F.len, y - 0.15, y + 0.25, 1.3);
        quad(F, 0.5, F.len - 0.4, y + 0.95, y + 1.02, 0x3a4144, 1.25);
      }
      slab(F, 0, F.len, 13.3, 13.75, 1.3);
      for (const s of [0, F.len / 2, F.len - 0.25]) K.prism(F.rect(s, s + 0.25, 0, 1.25), 0, 13.3, { color: SLAB, top: -1, solid: false, air: true, far: false });
      // The wall over the lot: strip windows at the back half, each under its eyebrow, the hedge at the foot.
      for (const y of [2.6, 5.9, 9.3]) { quad(G, 8.2, G.len - 0.4, y, y + 0.85, GLASS); slab(G, 7.8, G.len, y + 0.95, y + 1.25, 0.5); }
      K.prism(G.rect(0.6, G.len, 0.05, 0.8), 0, 1.5, { color: 0x2c4024, top: 0x4a6a32, solid: false, air: true, far: false });
      // The west side: ribbon windows on every floor.
      for (const y of [1, ...FL.map((v) => v + 0.9)]) quad(W, 1.5, W.len - 1.5, y, y + 1.5, GLASS);
      // The rear wing: ribbon windows between white bands on the three sides that show.
      const R = [faceFrame(4472.6, -3721.8, 4487, -3728.5, 4475, -3732), faceFrame(4487, -3728.5, 4480.6, -3742.4, 4475, -3732), faceFrame(4480.6, -3742.4, 4463.1, -3734.4, 4475, -3732)];
      R.forEach((X, i) => {
        for (const y of [3.9, 7.2, 10.5, 13.9, 17.2]) if (i !== 1 || y > 8) quad(X, 0.8, X.len - 0.8, y, y + 1.5, GLASS);
        slab(X, 0, X.len, 19.4, 20.2, 0.7);
      });
      roofUnits(K, 20, R[0] ? Math.atan2(R[0].uz, R[0].ux) : 0, [[4476, -3732, 2, 1.4, 1.8]]);
      roofUnits(K, 13.6, 0.4, [[4461, -3722, 1.4, 1, 1.3]]);

      // ---- the parking lot: asphalt from wall to wall, open to the street; stalls against the hedge (their cars are the map's, LANDMARK_BAYS) ----
      const LOT = [4478.2, -3707.8, 4472.6, -3721.8, 4487, -3728.5, 4493.3, -3714.8];
      const flat = (r, y, color) => K.face([[r[0], y, r[1]], [r[2], y, r[3]], [r[4], y, r[5]], [r[6], y, r[7]]], color, { two: true, far: false });
      flat(LOT, 0.16, 0x55565a);
      for (let k = 0; k <= 5; k++) {
        const s = 0.7 + k * 2.75;
        flat(G.rect(s - 0.06, s + 0.06, 0.95, 5.9), 0.19, 0xe8e8e4);
        if (k < 5) K.prism(G.rect(s + 0.5, s + 2.25, 1.05, 1.25), 0, 0.3, { color: 0xc9c7bf, top: 0xd6d4cc, solid: false, air: true, far: false });
      }
      // The sidewalk in front of the lot and the corner: no tree in the driveway.
      const S = faceFrame(4493.3, -3714.8, 4507, -3721.1, 4494, -3732);
      flat(S.rect(-16.6, 0, 0, 5.6), 0.13, 0xb9b3a6);
      K.walk(G.rect(0, 0.4, 0.1, 0.5), () => 0, [...LOT.slice(0, 6), ...S.at(0, 0), ...S.at(0, 7.5), ...S.at(-11.5, 7.5)]);
      lantern(K, ...S.at(-14.8, 2.6));
      // The parking strip on its west side, stalls against the building behind a hedge (aerial photo).
      const Q = W.rect(1, W.len, 0.05, 12.5);
      flat(Q, 0.15, 0x55565a);
      K.prism(W.rect(1, W.len, 0.05, 1.1), 0, 0.9, { color: 0x3f5f2c, top: 0x5f7f3c, solid: false, air: true, far: false });
      for (let s = 1; s <= W.len; s += 2.75) flat(W.rect(s - 0.06, s + 0.06, 1.4, 6.4), 0.18, 0xe8e8e4);
      K.walk(W.rect(1, 1.4, 0.1, 0.5), () => 0, Q);
    },
  },
  {
    // The curved office building behind the row (fp 18879), from the
    // aerial photo: one side a long arc of blue glass in seven or eight
    // bands under a white rim, the others white with ribbon windows.
    id: 'w41-curve', name: 'Curved office building behind West 41st Street', fps: [18879], at: [4476, -3766], conf: 'medium',
    build(K) {
      K.prism(CURVE, 0, 28, { mat: 'office', color: 0xf1f1ec, top: 0xaaa8a0, bay: 3.4, fh: 3.5 });
      // The glass arc, half a meter proud of the wall, and its rim.
      const arc = (d0, d1) => {
        const o = [], i = [];
        CURVE_ARC.forEach((p, k) => {
          const a = CURVE_ARC[Math.max(0, k - 1)], b = CURVE_ARC[Math.min(CURVE_ARC.length - 1, k + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const nx = (b[1] - a[1]) / l, nz = -(b[0] - a[0]) / l;
          o.push(p[0] + nx * d1, p[1] + nz * d1); i.unshift([p[0] + nx * d0, p[1] + nz * d0]);
        });
        return [...o, ...i.flat()];
      };
      K.prism(arc(-0.3, 0.5), 3.6, 27.4, { mat: 'glass', color: 0x5f93ad, top: 0xe9e9e4, under: 0xcfcfca, bay: 2.6, fh: 3.4, solid: false, air: true });
      K.prism(arc(-0.6, 0.9), 27.4, 28.5, { color: 0xf6f6f2, top: 0xe4e4de, under: 0xcfcfca, solid: false, air: true });
      roofUnits(K, 28, 0.42, [[4467, -3763, 2, 1.2, 1.6], [4476, -3772, 2.2, 1, 1.4], [4494, -3772, 1.6, 2.2, 1.8], [4489, -3780, 1.2, 1, 1.2]]);
    },
  },
  {
    // The three stores east of Shaare Ezra on West 41st Street, from the
    // same 2017 street photos: a mint green one with a black awning and
    // a louvered upper band (fp 18755), a beige stucco one of three
    // floors with a small dark awning over its door (21346) and a low
    // gray green shop under a deep sloped fascia (21345). Attached, right
    // at the sidewalk, lantern posts in front.
    id: 'w41-stores', name: 'West 41st Street stores', fps: [18755, 21346, 21345], at: [4521, -3741], conf: 'medium',
    build(K) {
      const P = SHAARE_EZRA, [cx, cz] = centroid(P), S = faceFrame(P[2], P[3], P[4], P[5], cx, cz);
      const SHOP = 0x2c3840;
      const at = (s, y, d = 0.05) => { const q = S.at(s, d); return [q[0], y, q[1]]; };
      const out = { out: [S.nx, S.nz], far: false };
      const quad = (s0, s1, y0, y1, color, d = 0.05, o = out) => K.face([at(s0, y0, d), at(s1, y0, d), at(s1, y1, d), at(s0, y1, d)], color, o);
      const A = S.len, B = A + 15.3, C = B + 15.2, D = C + 15.4;
      // ---- the mint green store (18755) ----
      const MINT = 0x9fd2b6;
      K.prism(W41_MINT, 0, 6.5, { color: MINT, top: 0xa8a69c });
      // Shop windows and two glass doors under the black awning.
      quad(A + 0.5, B - 0.5, 0.35, 2.7, SHOP, 0.04);
      for (const s of [A + 4.2, A + 11]) quad(s - 0.9, s + 0.9, 0.05, 2.6, 0x1b2226, 0.06);
      for (let s = A + 2.6; s < B - 1; s += 2.6) quad(s - 0.05, s + 0.05, 0.35, 2.7, 0xcfe6d8, 0.07);
      K.face([at(A + 0.3, 3.45, 0.02), at(B - 0.3, 3.45, 0.02), at(B - 0.3, 2.85, 1.7), at(A + 0.3, 2.85, 1.7)], 0x1c1c1e, { two: true, far: false });
      quad(A + 0.3, B - 0.3, 2.5, 2.85, 0x141416, 1.7, { two: true, far: false });
      // The louvered band of the upper floor in its mint frame.
      quad(A + 0.9, B - 0.9, 3.75, 5.15, 0xb9b4a4, 0.04);
      for (let s = A + 1.6; s < B - 1; s += 0.9) quad(s - 0.07, s + 0.07, 3.75, 5.15, 0x8f8b7e, 0.06);
      for (const s of [A + 5.6, A + 10.3]) quad(s - 0.12, s + 0.12, 3.75, 5.15, MINT, 0.08);
      K.prism(S.rect(A + 0.6, B - 0.6, 0, 0.25), 5.15, 5.4, { color: 0xb9e2cb, top: 0xb9e2cb, under: 0x8fbfa4, solid: false, air: true, far: false });

      // ---- the beige stucco store of three floors (21346) ----
      const BEIGE = 0xe4dac4;
      K.prism(W41_BEIGE, 0, 12, { color: BEIGE, top: 0xa9a59b });
      // Tall narrow windows in threes on the two upper floors.
      for (const y of [4.6, 8.3]) for (const s0 of [B + 2.2, B + 9.4]) for (let k = 0; k < 3; k++) quad(s0 + k * 1.25, s0 + k * 1.25 + 0.85, y, y + 2.5, 0x27323a, 0.04);
      K.prism(S.rect(B + 0.2, C - 0.2, 0, 0.45), 7.5, 7.75, { color: 0xf1ead9, top: 0xf1ead9, under: 0xcfc6b0, solid: false, air: true, far: false });
      // Shop windows at the sidewalk and the door under its small dark awning.
      quad(B + 0.8, B + 5.6, 0.5, 3, SHOP, 0.04);
      quad(B + 9.6, C - 0.8, 0.5, 3, SHOP, 0.04);
      quad(B + 6.6, B + 8.6, 0.05, 2.6, 0x1b2226, 0.05);
      K.face([at(B + 6.3, 3.5, 0.02), at(B + 8.9, 3.5, 0.02), at(B + 8.9, 2.7, 1.1), at(B + 6.3, 2.7, 1.1)], 0x3a1f22, { two: true, far: false });

      // ---- the low gray green shop under its deep sloped fascia (21345) ----
      const SAGE = 0xa9cdbc;
      K.prism(W41_SAGE, 0, 5.2, { color: SAGE, top: 0xa7a59c });
      quad(C + 0.5, D - 0.5, 0.3, 2.75, SHOP, 0.04);
      for (let s = C + 3; s < D - 1; s += 3.1) quad(s - 0.05, s + 0.05, 0.3, 2.75, 0xd5e6dc, 0.06);
      quad(C + 6.8, C + 8.6, 0.05, 2.6, 0x1b2226, 0.06);
      K.face([at(C + 0.1, 5.2, 0.02), at(D - 0.1, 5.2, 0.02), at(D - 0.1, 2.9, 1.3), at(C + 0.1, 2.9, 1.3)], SAGE, { two: true, far: false });
      quad(C + 0.1, D - 0.1, 2.75, 2.9, 0x8fb3a2, 1.3, { two: true, far: false });
      // Its sign: gold letters over red ones, on a board at the fascia's foot.
      const b0 = S.at(C + 5.2, 1.36);
      K.letters('NAIL BAR', ...wallAt(b0[0], b0[1], S.nx, S.nz, 0), 0, 3.25, 0.5, 0xc23a2e);

      // ---- the sidewalk ----
      { const r = S.rect(A, D + 10, 0, 5.6); K.face([[r[0], 0.13, r[1]], [r[2], 0.13, r[3]], [r[4], 0.13, r[5]], [r[6], 0.13, r[7]]], 0xb9b3a6, { two: true, far: false }); }
      for (const [s0, s1] of [[A, 20.5], [23, 28.5], [31.5, 40], [44, 49.5], [53, 58.5]]) bed(K, S.rect(s0, s1, 3.1, 4.5));
      for (const s of [21.8, 42]) lantern(K, ...S.at(s, 4));
    },
  },
  {
    // The shops on the north side of West 41st Street between the 945 row
    // and Meridian Avenue, from the 2017 street photos: a beige stucco
    // bank with stepped piers, three dark red awnings and a glass drum at
    // its east corner (fp 21344); a low white coffee shop, all glass under
    // a deep fascia with a red sign band, green umbrellas beside it
    // (21205); a white store with patterned tile panels and blue awnings
    // (21228).
    id: 'w41-shops', name: 'West 41st Street shops', fps: [21344, 21205, 21228], at: [4585, -3772], conf: 'medium',
    build(K) {
      const SHOP = 0x2c3840;
      const front = (P, i, j) => { const [cx, cz] = centroid(P); return faceFrame(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], cx, cz); };
      const kit = (F) => {
        const at = (s, y, d = 0.05) => { const q = F.at(s, d); return [q[0], y, q[1]]; };
        const o = { out: [F.nx, F.nz], far: false };
        return { at, quad: (s0, s1, y0, y1, color, d = 0.05, oo = o) => K.face([at(s0, y0, d), at(s1, y0, d), at(s1, y1, d), at(s0, y1, d)], color, oo) };
      };
      const awning = (F, s0, s1, y, color) => {
        const { at, quad } = kit(F);
        K.face([at(s0, y + 0.65, 0.02), at(s1, y + 0.65, 0.02), at(s1, y, 1.2), at(s0, y, 1.2)], color, { two: true, far: false });
        quad(s0, s1, y - 0.22, y, color, 1.2, { two: true, far: false });
      };

      // ---- the bank (21344) ----
      {
        const BEIGE = 0xe6dcc8, F = front(W41_BANK, 9, 0), { quad } = kit(F);
        K.prism(W41_BANK, 0, 5.6, { color: BEIGE, top: 0xa9a59b });
        for (const s of [1.2, 8.6, 16]) {
          K.prism(F.rect(s, s + 1.3, 0, 0.3), 0, 6.3, { color: 0xeee6d4, top: 0xb5b0a4, solid: false, air: true, far: false });
          quad(s + 2.1, s + 6.6, 0.9, 2.7, SHOP, 0.04);
          awning(F, s + 1.8, s + 6.9, 2.85, 0x7a2222);
        }
        // The glass drum of the entrance at the east corner.
        K.cyl(4574.6, -3753.6, 0, 8.4, 3.1, 3.1, 8, 0x8fb9bf, { top: 0xdfe3e0, far: false });
        K.cyl(4574.6, -3753.6, 8.4, 8.8, 3.4, 3.4, 8, 0xf1efe8, { top: 0xdfe3e0, solid: false, far: false });
        // The hedge at the foot of the wall.
        K.prism(F.rect(1, F.len - 4, 1.4, 2.3), 0, 0.9, { color: 0x2f6b34, top: 0x3a7a3e, solid: false, air: true, far: false });
      }

      // ---- the coffee shop (21205) ----
      {
        const WHITE_ = 0xf2f1ec, F = front(W41_COFFEE, 1, 2), { quad } = kit(F);
        K.prism(W41_COFFEE, 0, 5.4, { color: WHITE_, top: 0xb0aea6 });
        quad(0.6, F.len - 0.6, 0.3, 3.1, SHOP, 0.04);
        for (let s = 3; s < F.len - 1; s += 2.9) quad(s - 0.05, s + 0.05, 0.3, 3.1, 0xe9e9e4, 0.06);
        quad(0.6, F.len - 0.6, 3.15, 3.6, 0xb03a30, 0.05);
        K.prism(F.rect(-0.3, F.len + 0.3, 0, 0.6), 3.7, 5.4, { color: 0xfafaf6, top: 0xc9c7bf, under: 0xd9d8d2, solid: false, air: true, far: false });
        // The clipped hedge along the curb side of its terrace and front (the photos show one down the whole block).
        K.prism(F.rect(-7, F.len - 1.5, 3.9, 4.8), 0, 0.95, { color: 0x2f6b34, top: 0x3a7a3e, solid: false, air: true, far: false });
        // Green umbrellas on the terrace at its west corner.
        for (const [s, d] of [[-2.6, 2.4], [-5.6, 3.4], [-3.8, 6]]) {
          const [x, z] = F.at(s, d);
          K.cyl(x, z, 0, 2.3, 0.05, 0.05, 4, 0x3a3a3a, { solid: false, far: false, cap: false });
          K.cyl(x, z, 2.3, 2.95, 1.6, 0.05, 6, 0x2f6b4a, { solid: false, far: false, cap: false, mass: false });
        }
      }

      // ---- the tile panel store (21228) ----
      {
        const WHITE_ = 0xf0efe9, F = front(W41_TILE, 1, 2), { quad } = kit(F);
        K.prism(W41_TILE, 0, 8, { color: WHITE_, top: 0xb0aea6 });
        // Four patterned panels (a blue gray lattice on white) and the door between them.
        for (const s of [0.8, 4.2, 9.2, 12.4]) {
          quad(s, s + 2.4, 0.5, 4.2, 0xc3d2da, 0.04);
          for (let k = 1; k < 4; k++) quad(s + 0.6 * k - 0.05, s + 0.6 * k + 0.05, 0.5, 4.2, 0xf4f3ee, 0.06);
          for (let k = 1; k < 5; k++) quad(s, s + 2.4, 0.5 + 0.74 * k - 0.05, 0.5 + 0.74 * k + 0.05, 0xf4f3ee, 0.06);
        }
        quad(7.1, 8.7, 0.05, 2.6, 0x1b2226, 0.05);
        awning(F, 1.5, 6, 5, 0x2a5fb0);
        awning(F, 9, 13.5, 5, 0x2a5fb0);
        // The low hedge of the planting bed in front.
        K.prism(F.rect(0.5, F.len - 0.5, 3.9, 4.8), 0, 0.95, { color: 0x2f6b34, top: 0x3a7a3e, solid: false, air: true, far: false });
      }
    },
  },
  {
    // The office building at Meridian Avenue, north side of West 41st
    // Street (fp 21200), from the 2017 street photos: six floors of white
    // concrete bands and strip windows over an orange ground floor of
    // shop glass.
    id: 'w41-office', name: 'West 41st Street office building', fps: [21200], at: [4627, -3794], conf: 'medium',
    build(K) {
      const P = W41_OFFICE, [cx, cz] = centroid(P);
      K.prism(P, 0, 4.4, { color: 0xe08a3c, top: 0xb7b5ad });
      K.prism(P, 4.4, 31, { mat: 'office', color: 0xf0efe9, top: 0xb7b5ad, bay: 3.2, fh: 4.4, solid: false });
      K.prism(scale(P, 1.03, cx, cz), 4.2, 4.7, { color: 0xfbfaf6, top: 0xdcdad3, under: 0xd3d1ca, solid: false, air: true });
      // The hedge of the planting bed along its 41st Street face.
      { const F = faceFrame(P[2], P[3], P[4], P[5], cx, cz); K.prism(F.rect(1, F.len - 6, 3.6, 4.5), 0, 0.95, { color: 0x2f6b34, top: 0x3a7a3e, solid: false, air: true, far: false }); }
      // Shop glass in the orange base, on the 41st Street and Meridian Avenue faces.
      for (const [i, j] of [[1, 2], [2, 3]]) {
        const F = faceFrame(P[2 * i], P[2 * i + 1], P[2 * j], P[2 * j + 1], cx, cz);
        for (let s = 1.5; s + 4.5 < F.len; s += 6) {
          const a = F.at(s, 0.05), b = F.at(s + 4.5, 0.05);
          K.face([[a[0], 0.4, a[1]], [b[0], 0.4, b[1]], [b[0], 3.5, b[1]], [a[0], 3.5, a[1]]], 0x2c3840, { out: [F.nx, F.nz], far: false });
        }
      }
    },
  },
  {
    // Grand Crescent (Morris Lapidus, 1954): the Chateau, a long white
    // slab of fourteen floors bent into a quarter moon, its hollow side
    // to the pool and the ocean; the straight Versailles wing running to
    // the beach from its north end and a taller later tower toward the
    // south end, all on the low podium of the footprint, the pool deck on it.
    id: 'fontainebleau', name: 'Grand Crescent Hotel', fps: [22912], at: [5801.5, -4254.5], conf: 'medium',
    build(K) {
      const BODY = 0xf4f2ec, ROOFC = 0xb7b8b4, rot = 0.148;
      // The podium (lobby, ballrooms, the pool deck on its roof).
      K.prism(GRAND_CRESCENT, 0, 6, { mat: 'stucco', color: 0xe9e6dc, top: 0xd5d0c4, bay: 6, fh: 5 });
      // The Chateau: the arc about a point out on the beach.
      const cx = 5962, cz = -4256, a = 0.31;
      K.prism(arcBand(cx, cz, 178, 196, Math.PI - a, Math.PI + a, 14), 0, 50, { mat: 'stucco', color: BODY, top: ROOFC, bay: 3.4, fh: 3.25, sh0: 0.9 });
      // The roof band, a little proud of the slab.
      K.prism(arcBand(cx, cz, 177.4, 196.6, Math.PI - a, Math.PI + a, 14), 49.4, 51, { color: 0xfbfaf7, top: ROOFC, under: 0xd7d4cc, solid: false, air: true });
      // The Versailles wing to the beach.
      K.prism(rect(5846, -4302, 76, 17, rot), 0, 47, { mat: 'stucco', color: 0xeeebe3, top: ROOFC, bay: 3.4, fh: 3.25 });
      // The later tower toward the south end, taller, cream, standing
      // behind the Chateau as seen from Collins Avenue.
      K.prism(rect(5818, -4216, 40, 18, rot), 0, 64, { mat: 'stucco', color: 0xeee0bf, top: ROOFC, bay: 3.2, fh: 3.2 });
      K.prism(rect(5818, -4216, 41.5, 19.5, rot), 63.4, 65, { color: 0xf6efdc, top: ROOFC, under: 0xd6cdb6, solid: false, air: true });
      // The name across the top floors of the Collins Avenue (convex) face,
      // lit at night; s runs south along the arc, as read from the street.
      const R1 = 196.3;
      K.letters('GRAND CRESCENT', (q, y) => { const t = Math.PI - q / R1; return [cx + R1 * Math.cos(t), y, cz + R1 * Math.sin(t)]; },
        (q) => { const t = Math.PI - q / R1; return [Math.cos(t), Math.sin(t)]; }, 0, 44.2, 4, 0x24364a);
      // The lobby entrance on the drive: a glass front lit at night under
      // a thin cantilevered canopy (no posts: the drive stays open).
      const D = faceFrame(5733.3, -4267.5, 5730.7, -4251.1, 5801.5, -4254.5);
      for (let k = 0; k < 4; k++) {
        const s0 = 2 + k * 3.2, s1 = s0 + 2.9;
        K.face([up(D.at(s0, 0.12), 0.1), up(D.at(s1, 0.12), 0.1), up(D.at(s1, 0.12), 4.2), up(D.at(s0, 0.12), 4.2)], 0xffffff, { out: [D.nx, D.nz], lit: 'warm' });
      }
      K.prism(D.rect(0.5, 16, 0, 8), 4.6, 5.1, { color: 0xfbfaf7, top: 0xe3e1db, under: 0xf0eee8, solid: false, air: true, far: false });
      // The pool on the deck, east of the Chateau's hollow side.
      K.prism(oval(5843, -4262, 16, 9, 12, rot), 6, 6.12, { color: 0x3fa7c9, top: 0x52bcd8, solid: false, far: false, sh0: 1 });
    },
  },
  {
    // Palm Rock (Morris Lapidus, 1956), next north of Grand Crescent: a tall
    // white slab of rooms across the lot on its south side, the lower curved wing sweeping round its pool toward the
    // beach and the later glass ocean tower at the east end, on the podium
    // of the footprint.
    id: 'eden-roc', name: 'Palm Rock', fps: [22832], at: [5828.7, -4390.7], conf: 'low',
    build(K) {
      const BODY = 0xf3f1ea, ROOFC = 0xb7b8b4, rot = 0.116;
      K.prism(EDEN_ROC, 0, 6, { mat: 'stucco', color: 0xe8e4da, top: 0xd5d0c4, bay: 6, fh: 5 });
      // The main slab, east to west across the lot.
      K.prism(rect(5812, -4357, 96, 17, rot), 0, 53, { mat: 'stucco', color: BODY, top: ROOFC, bay: 3.3, fh: 3.3, sh0: 0.9 });
      K.prism(rect(5812, -4357, 97.6, 18.6, rot), 52.4, 54, { color: 0xfbfaf7, top: ROOFC, under: 0xd7d4cc, solid: false, air: true });
      // The curved wing, hollow side to the ocean.
      K.prism(arcBand(5902, -4400, 112, 127, Math.PI - 0.36, Math.PI + 0.24, 10), 0, 29, { mat: 'stucco', color: 0xf0ede4, top: ROOFC, bay: 3.3, fh: 3.3 });
      // The ocean tower: white, its ocean and street ends glazed in the middle.
      K.prism(rect(5879, -4401, 32, 21, rot), 0, 74, { mat: 'stucco', color: 0xf2f1ec, top: ROOFC, bay: 3, fh: 3.3 });
      K.prism(rect(5879, -4401, 32.8, 12, rot), 6.6, 72.6, { mat: 'glass', color: 0xd2e4ea, top: -1, solid: false, air: true, bay: 3, fh: 3.3 });
      K.prism(rect(5879, -4401, 33.4, 22.4, rot), 73.4, 75, { color: 0xf2f2ee, top: ROOFC, under: 0xcfd0cc, solid: false, air: true });
      // The name at the top of the slab's west end, toward Collins Avenue.
      K.letters('PALM ROCK', ...wallAt(5812 - 48 * Math.cos(rot), -4357 - 48 * Math.sin(rot), -Math.cos(rot), -Math.sin(rot), 0.18), 0, 48.6, 2.1, 0x24364a);
      // The pool in the wing's hollow.
      K.prism(oval(5845, -4412, 12, 7, 10, rot), 6, 6.12, { color: 0x3fa7c9, top: 0x52bcd8, solid: false, far: false, sh0: 1 });
    },
  },
];

// ---- binding to a city -------------------------------------------------------------

const BOUND = new WeakMap();
// { list: [{ shape, x, z, parts }], skip: Set of the building boxes a
// landmark replaces } for a city (worked out once; the Set is read by
// the renderer, the list by the renderer and the collision fill).
export function landmarkShapesOf(city) {
  let r = BOUND.get(city);
  if (r) return r;
  r = { list: [], skip: new Set(), of: new Map(), walks: [] };
  BOUND.set(city, r);
  const B = city.buildings || [];
  if (!city.landmarkSites) return r; // the island: no real places
  const byFp = new Map();
  for (const S of LANDMARK_SHAPES) for (const f of S.fps || []) byFp.set(f, S);
  const found = new Map();
  const add = (S, b) => {
    r.skip.add(b);
    r.of.set(b, S);
    found.set(S, (found.get(S) || 0) + 1);
  };
  const ptFp = new Map();
  for (const b of B) {
    if (b.fp < 0) continue;
    const S = byFp.get(b.fp);
    if (S) add(S, b);
    else for (const T of LANDMARK_SHAPES) for (const q of T.pts || []) if (q[0] >= b.x0 && q[0] <= b.x1 && q[1] >= b.z0 && q[1] <= b.z1) ptFp.set(b.fp, T);
  }
  if (ptFp.size) for (const b of B) { const S = ptFp.get(b.fp); if (S && b.fp >= 0) add(S, b); }
  for (const S of LANDMARK_SHAPES) {
    let ctx = null;
    if (S.site) {
      const site = city.landmarkSites.find((t) => t.id === S.site);
      if (!site) continue;
      for (const k of site.buildings) add(S, B[k]);
      ctx = site;
    }
    if (S.cover) {
      const bd = city.bounds;
      if (!bd || S.at[0] < bd.x0 || S.at[0] > bd.x1 || S.at[1] < bd.z0 || S.at[1] > bd.z1) continue;
      for (const b of B) if (inside(S.cover, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) add(S, b);
      found.set(S, (found.get(S) || 0) + 1);
    }
    if (!found.get(S)) continue;
    const K = new Kit();
    S.build(K, ctx);
    const L = { shape: S, x: ctx ? ctx.x : S.at[0], z: ctx ? ctx.z : S.at[1], parts: K.parts };
    r.list.push(L);
    for (const part of K.parts) if (part.t === 'walk') r.walks.push(part);
    for (const [b, T] of r.of) if (T === S) r.of.set(b, L);
  }
  return r;
}

// The height of the walkable landmark surface at (x, z) (a stair, a
// terrace), or -1 where there is none. Allocates nothing.
export function walkSurface(city, x, z) {
  const W = landmarkShapesOf(city).walks;
  for (let k = 0; k < W.length; k++) {
    const part = W[k];
    if (x < part.x0 || x > part.x1 || z < part.z0 || z > part.z1 || !inside(part.p, x, z)) continue;
    return part.f(x, z);
  }
  return -1;
}
// Whether a lot feature at (x, z) is in the ground kept clear for a
// walkable surface (world/lots.js leaves those out: no tree, parked car
// or bench stands in a stair or across the way to it).
export function underWalk(city, x, z) {
  const W = landmarkShapesOf(city).walks;
  for (let k = 0; k < W.length; k++) {
    const part = W[k];
    if (x >= part.cx0 && x <= part.cx1 && z >= part.cz0 && z <= part.cz1 && inside(part.clear, x, z)) return true;
  }
  return false;
}
export function walkBoxes(city) {
  return landmarkShapesOf(city).walks;
}

// The scale about (cx, cz) at which polygon p's edge passes through
// (x, z): under 1 inside, for a polygon seen whole from its center.
function gauge(p, cx, cz, x, z) {
  const dx = x - cx, dz = z - cz;
  let best = 0;
  for (let i = 0, n = p.length; i < n; i += 2) {
    const j = (i + 2) % n;
    const ax = p[i] - cx, az = p[i + 1] - cz, ex = p[j] - p[i], ez = p[j + 1] - p[i + 1];
    const den = dx * ez - dz * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = (ax * ez - az * ex) / den, u = (ax * dz - az * dx) / den;
    if (t > 0 && u >= 0 && u <= 1 && t > best) best = t;
  }
  return best > 0 ? 1 / best : 0;
}

// The drawn top of one part over (x, z), 0 where it is not over it.
function partHeight(part, x, z) {
  if (part.t === 'prism') {
    if (part.air || !part.near) return 0;
    // The part's bounds, worked out once: most cells of a landmark's grid
    // lie outside most of its parts.
    let bb = part.bb;
    if (!bb) {
      bb = part.bb = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < part.p.length; i += 2) {
        if (part.p[i] < bb[0]) bb[0] = part.p[i];
        if (part.p[i] > bb[2]) bb[2] = part.p[i];
        if (part.p[i + 1] < bb[1]) bb[1] = part.p[i + 1];
        if (part.p[i + 1] > bb[3]) bb[3] = part.p[i + 1];
      }
    }
    if (x < bb[0] || x > bb[2] || z < bb[1] || z > bb[3] || !inside(part.p, x, z)) return 0;
    if (part.s1 === 1) return part.y1;
    const g = gauge(part.p, part.cx, part.cz, x, z);
    return g <= part.s1 ? part.y1 : part.y0 + ((1 - g) / (1 - part.s1)) * (part.y1 - part.y0);
  }
  if (part.t === 'cyl') {
    if (!part.mass) return 0;
    const d = Math.hypot(x - part.x, z - part.z), r0 = Math.max(part.r0, part.r1);
    if (d > r0) return 0;
    return d <= part.r1 || part.r1 >= part.r0 ? part.y1 : part.y0 + ((part.r0 - d) / (part.r0 - part.r1)) * (part.y1 - part.y0);
  }
  if (part.t === 'ball') {
    const d2 = (x - part.x) ** 2 + (z - part.z) ** 2;
    return d2 < part.r * part.r ? part.y + Math.sqrt(part.r * part.r - d2) : 0;
  }
  return 0;
}
// The drawn mass of a bound landmark as a height field: the highest
// drawn top over (x, z), 0 on open ground. Collision is made from this
// (eachLandmarkSolid), so what stops a body or carries a landing is what
// is drawn, tier by tier.
export function landmarkHeight(L, x, z) {
  let h = 0;
  for (const part of L.parts) {
    const y = partHeight(part, x, z);
    if (y > h) h = y;
  }
  return h;
}
export const SOLID_CELL = 2; // m, the grid the height field is boxed on
const SPOT_CLEAR = 2.8; // m kept open round a listed parking spot

// The ground kept open in a landmark for the data's parking spots (the
// data lists a few in the slivers of a footprint, and a spot must stay
// clear): points [x, z, ...] a meter apart, each spot and, for a spot
// under the drawn mass, the shortest straight way out of it, so the
// opening is never a sealed pocket.
export function landmarkClear(city, L) {
  if (L.clear) return L.clear;
  const out = (L.clear = []);
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const part of L.parts) {
    if (part.t !== 'prism' || part.air) continue;
    for (let i = 0; i < part.p.length; i += 2) { x0 = Math.min(x0, part.p[i]); x1 = Math.max(x1, part.p[i]); z0 = Math.min(z0, part.p[i + 1]); z1 = Math.max(z1, part.p[i + 1]); }
  }
  for (const q of city.parkingSpots || []) {
    if (q.x < x0 - 4 || q.x > x1 + 4 || q.z < z0 - 4 || q.z > z1 + 4) continue;
    out.push(q.x, q.z);
    if (landmarkHeight(L, q.x, q.z) <= 0) continue;
    let best = 0, bx = 0, bz = 0;
    for (let k = 0; k < 16; k++) {
      const cx = Math.cos((k / 16) * TAU), cz = Math.sin((k / 16) * TAU);
      for (let d = 1; d <= 40 && (!best || d < best); d++) {
        if (landmarkHeight(L, q.x + cx * d, q.z + cz * d) > 0 || landmarkHeight(L, q.x + cx * (d + 2), q.z + cz * (d + 2)) > 0) continue;
        best = d; bx = cx; bz = cz;
        break;
      }
    }
    for (let d = 1; d <= best + 3; d++) out.push(q.x + bx * d, q.z + bz * d);
  }
  return out;
}

// fn(x0, z0, x1, z1, h) for the boxes of a landmark's height field:
// cells of SOLID_CELL m (heights to 0.5 m), equal cells joined along x
// and then down z.
function eachBlock(city, L, fn) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const grow = (x, z, r) => { x0 = Math.min(x0, x - r); x1 = Math.max(x1, x + r); z0 = Math.min(z0, z - r); z1 = Math.max(z1, z + r); };
  for (const part of L.parts) {
    if (part.t === 'prism' && !part.air) for (let i = 0; i < part.p.length; i += 2) grow(part.p[i], part.p[i + 1], 0);
    else if (part.t === 'cyl' && part.mass) grow(part.x, part.z, Math.max(part.r0, part.r1));
    else if (part.t === 'ball') grow(part.x, part.z, part.r);
  }
  if (x0 > x1) return;
  const C = SOLID_CELL, i0 = Math.floor(x0 / C), i1 = Math.ceil(x1 / C), j0 = Math.floor(z0 / C), j1 = Math.ceil(z1 / C);
  const spots = landmarkClear(city, L);
  // Open runs of the row above, by "i0:i1:h", to join equal runs down z.
  let above = new Map();
  for (let j = j0; j < j1; j++) {
    const row = new Map(), z = (j + 0.5) * C;
    let start = 0, cur = 0;
    for (let i = i0; i <= i1; i++) {
      let h = 0;
      if (i < i1) {
        const x = (i + 0.5) * C;
        h = landmarkHeight(L, x, z);
        if (h > 0) {
          h = Math.max(0.5, Math.round(h * 2) / 2);
          for (let k = 0; k < spots.length; k += 2) if ((spots[k] - x) ** 2 + (spots[k + 1] - z) ** 2 < SPOT_CLEAR * SPOT_CLEAR) { h = 0; break; }
        }
      }
      if (h === cur) continue;
      if (cur > 0) {
        const k = start + ':' + i + ':' + cur, up = above.get(k);
        if (up) { above.delete(k); row.set(k, up); } else row.set(k, j);
      }
      start = i; cur = h;
    }
    for (const [k, jj] of above) { const [a, b, h] = k.split(':').map(Number); fn(a * C, jj * C, b * C, j * C, h); }
    above = row;
  }
  for (const [k, jj] of above) { const [a, b, h] = k.split(':').map(Number); fn(a * C, jj * C, b * C, j1 * C, h); }
}

// The triangles of a prism's cap (worked out once per part).
export function capTris(part) {
  return part.tris || (part.tris = triangulate(part.p));
}

function spotNear(pts, x0, z0, x1, z1, r) {
  const sx = x1 - x0, sz = z1 - z0, l2 = sx * sx + sz * sz || 1;
  for (let k = 0; k < pts.length; k += 2) {
    const t = Math.max(0, Math.min(1, ((pts[k] - x0) * sx + (pts[k + 1] - z0) * sz) / l2));
    if (Math.hypot(pts[k] - x0 - sx * t, pts[k + 1] - z0 - sz * t) < r) return true;
  }
  return false;
}

// The collision of the landmarks: fn(kind, a, b, c, d, h) with kind 2 a
// box (x0, z0, x1, z1) of the drawn height field (these stand in for the
// replaced data boxes), 0 a wall segment (x0, z0, x1, z1) along the
// outline of a part that stands on the ground, 1 a thin post (x, z, r).
export function eachLandmarkSolid(city, fn) {
  for (const L of landmarkShapesOf(city).list) {
    const clear = landmarkClear(city, L);
    eachBlock(city, L, (x0, z0, x1, z1, h) => fn(2, x0, z0, x1, z1, h));
    for (const part of L.parts) {
      if (!part.solid) continue;
      if (part.t === 'cyl') { if (!part.mass) fn(1, part.x, part.z, Math.max(part.r0, part.r1), 0, part.y1); } else if (part.t === 'prism') {
        const p = part.p, n = p.length;
        for (let i = 0; i < n; i += 2) {
          const j = (i + 2) % n;
          // No wall across the ground kept open for a parking spot.
          if (!spotNear(clear, p[i], p[i + 1], p[j], p[j + 1], 1.7)) fn(0, p[i], p[i + 1], p[j], p[j + 1], part.y1);
        }
      }
    }
  }
}
