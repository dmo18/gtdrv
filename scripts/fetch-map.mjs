// Dev-time tool: downloads OpenStreetMap data for the Miami box and writes
// src/world/data/miami.json. Never imported by src/ and never run at runtime.
// Map data (c) OpenStreetMap contributors, ODbL. See docs/MAP.md.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { renameBrands } from '../src/world/brandnames.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'build', 'osm-cache');
const OUT = path.join(ROOT, 'src', 'world', 'data', 'miami.json');
// The data box. 0.9.0 (docs/PLAN_V3.md 2.1 item 1) moved only the east
// edge, -80.135 to -80.115, so the whole of South Beach and the ocean front
// are in. The origin and the projection stay those of the first box
// (ORIGIN_BOX's center, lat 25.78, lon -80.18): every saved position, id
// and placed thing keeps its meaning, and the old tiles keep their cache
// keys (the east strip is fetched as extra tiles after them, so the
// features of the old box keep their order and their source indices).
const ORIGIN_BOX = { s: 25.745, n: 25.815, w: -80.225, e: -80.135 };
const BOX = { s: 25.745, n: 25.815, w: -80.225, e: -80.115 };
// The north strip (2026-12-06, owner approved: South Beach reaches north
// to Mid-Beach, Fontainebleau and Eden Roc, about 47th Street). Only the
// Miami Beach columns (-80.165 to -80.115, x 1502 to 6508), so the dense
// mainland north of the box is not read. The whole box (`bounds`, the
// map id `miami`) stays the box above; the strip (`north`) is data only
// for a region whose crop reaches into it (world/miami.js buildWindow).
// Its tiles are read after the old ones, and a node, way or relation
// already read keeps its old version (first read wins), so every old
// feature keeps its bytes and its source index; the strip's follow.
const NORTH = { s: 25.815, n: 25.825, w: -80.165, e: -80.115 };
const TILE = 0.04;
const MIN_TILE = 0.002;
const UA = 'rustwater-map-build/0.1 (dev tool)';
const ATTRIBUTION = 'Map data (c) OpenStreetMap contributors, ODbL';
const TOL = 1.5;
// --looks: only add building look tags and parts to the existing file (writeLooksOnly).
const LOOKS_ONLY = process.argv.includes('--looks');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const failed = [];

fs.mkdirSync(CACHE, { recursive: true });

async function fetchBox(w, s, e, n, depth = 0) {
  const key = [w, s, e, n].map((v) => v.toFixed(5)).join('_');
  const file = path.join(CACHE, key + '.xml.gz');
  if (fs.existsSync(file)) return [zlib.gunzipSync(fs.readFileSync(file)).toString('utf8')];
  const url = `https://api.openstreetmap.org/api/0.6/map?bbox=${w},${s},${e},${n}`;
  for (let attempt = 0; attempt < 4; attempt++) {
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); } catch {
      await sleep(3000 * (attempt + 1)); continue;
    }
    if (res.status === 400 || res.status === 509) {
      // Too many nodes (or bandwidth limit): split into quarters.
      if (res.status === 509) { await sleep(30000); continue; }
      if (e - w <= MIN_TILE) break;
      console.log(`  split ${key} (too many nodes)`);
      const mx = (w + e) / 2, my = (s + n) / 2, out = [];
      for (const [a, b, c, d] of [[w, s, mx, my], [mx, s, e, my], [w, my, mx, n], [mx, my, e, n]]) {
        out.push(...await fetchBox(a, b, c, d, depth + 1));
        await sleep(1000);
      }
      return out;
    }
    if (!res.ok) { await sleep(3000 * (attempt + 1)); continue; }
    const buf = Buffer.from(await res.arrayBuffer());
    fs.writeFileSync(file, zlib.gzipSync(buf));
    console.log(`  tile ${key} ${(buf.length / 1e6).toFixed(1)} MB`);
    await sleep(1000);
    return [buf.toString('utf8')];
  }
  failed.push(key);
  console.log(`  FAILED ${key}`);
  return [];
}

const nodes = new Map(); // id -> [lat, lon]
const ways = new Map(); // id -> {refs, tags}
const rels = new Map(); // id -> {members, tags}
const placeNodes = new Map();
// Point features read from node tags (2.1 item 2): traffic signals, stop
// signs and slipways. id -> kind.
const pointNodes = new Map();

const unesc = (s) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const attr = (line, name) => {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(line);
  return m ? m[1] : null;
};

// After the old box's tiles are read (`freeze`), a node, way or relation
// seen before is not read again.
let frozen = false;
const oldWays = new Set(), oldRels = new Set(), oldPlaces = new Set(), oldPoints = new Set();
function freeze() {
  frozen = true;
  for (const k of ways.keys()) oldWays.add(k);
  for (const k of rels.keys()) oldRels.add(k);
  for (const k of placeNodes.keys()) oldPlaces.add(k);
  for (const k of pointNodes.keys()) oldPoints.add(k);
}

function parseXml(text) {
  let cur = null; // {kind, id, refs, members, tags}
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (line.startsWith('<node ')) {
      const id = attr(line, 'id');
      const seen = frozen && nodes.has(id);
      if (!seen) nodes.set(id, [parseFloat(attr(line, 'lat')), parseFloat(attr(line, 'lon'))]);
      cur = line.endsWith('/>') ? null : { kind: 'node', id, tags: {}, seen };
    } else if (line.startsWith('<way ')) {
      cur = { kind: 'way', id: attr(line, 'id'), refs: [], tags: {} };
    } else if (line.startsWith('<relation ')) {
      cur = { kind: 'rel', id: attr(line, 'id'), members: [], tags: {} };
    } else if (line.startsWith('<nd ') && cur) {
      cur.refs.push(attr(line, 'ref'));
    } else if (line.startsWith('<member ') && cur) {
      cur.members.push({ type: attr(line, 'type'), ref: attr(line, 'ref'), role: attr(line, 'role') });
    } else if (line.startsWith('<tag ') && cur) {
      { const k = unesc(attr(line, 'k')); cur.tags[k] = k === 'name' ? renameBrands(unesc(attr(line, 'v'))) : unesc(attr(line, 'v')); }
    } else if (line.startsWith('</') && cur) {
      if (cur.kind === 'way') { if (!(frozen && ways.has(cur.id))) ways.set(cur.id, cur); }
      else if (cur.kind === 'rel') { if (!(frozen && rels.has(cur.id))) rels.set(cur.id, cur); }
      else if (cur.kind === 'node' && !cur.seen) {
        const t = cur.tags;
        if (t.name && (t.place || t.railway === 'station' || t.amenity)) placeNodes.set(cur.id, { tags: t, ll: nodes.get(cur.id) });
        if (t.highway === 'traffic_signals') pointNodes.set(cur.id, 'signal');
        else if (t.highway === 'stop') pointNodes.set(cur.id, 'stop');
        else if (t.leisure === 'slipway') pointNodes.set(cur.id, 'slipway');
      }
      cur = null;
    }
  }
}

// ---- projection ----
const lat0 = (ORIGIN_BOX.s + ORIGIN_BOX.n) / 2, lon0 = (ORIGIN_BOX.w + ORIGIN_BOX.e) / 2;
const R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180);
const kz = (Math.PI / 180) * R;
const proj = ([lat, lon]) => [(lon - lon0) * kx, -(lat - lat0) * kz];
const boundsOf = (b) => ({ minX: (b.w - lon0) * kx, maxX: (b.e - lon0) * kx, minZ: -(b.n - lat0) * kz, maxZ: -(b.s - lat0) * kz });
const bounds = boundsOf(BOX), northBounds = boundsOf(NORTH);

function simplify(pts, tol) {
  if (pts.length < 3) return pts;
  const keep = new Uint8Array(pts.length);
  keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let md = 0, mi = -1;
    const [ax, az] = pts[a], [bx, bz] = pts[b];
    const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz;
    for (let i = a + 1; i < b; i++) {
      const [px, pz] = pts[i];
      let t = len2 ? ((px - ax) * dx + (pz - az) * dz) / len2 : 0;
      t = Math.max(0, Math.min(1, t));
      const d = Math.hypot(px - ax - t * dx, pz - az - t * dz);
      if (d > md) { md = d; mi = i; }
    }
    if (md > tol && mi > 0) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r1 = (v) => Math.round(v * 10) / 10;
// Delta-encoded integer decimeters: [x0, z0, dx1, dz1, ...] (first pair absolute).
const flat = (pts) => {
  const o = []; let px = 0, pz = 0;
  for (const p of pts) {
    const x = Math.round(p[0] * 10), z = Math.round(p[1] * 10);
    o.push(x - px, z - pz); px = x; pz = z;
  }
  return o;
};
const wayPts = (w) => { const o = []; for (const r of w.refs) { const n = nodes.get(r); if (n) o.push(proj(n)); } return o; };
const closed = (w) => w.refs.length >= 4 && w.refs[0] === w.refs[w.refs.length - 1];

function area(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  return a / 2;
}

const LEVEL_H = 3.2;
const DEFAULT_H = { house: 6, residential: 7, detached: 6, apartments: 24, commercial: 18, office: 30, retail: 8, industrial: 9, warehouse: 8, garage: 4, garages: 4, parking: 9, hotel: 30, hospital: 24, school: 10, church: 10, yes: 10 };

function buildingHeight(t) {
  const h = parseFloat(t.height);
  if (h > 0) return Math.round(h);
  const lv = parseFloat(t['building:levels']);
  if (lv > 0) return Math.round(lv * LEVEL_H);
  return DEFAULT_H[t.building] || 10;
}

// ---- Building look tags (docs/MAP.md "Building looks") ----
// Colors quantized to 4 bits a channel: ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
// decode a channel as n * 17.
const NAMED_COLOURS = {
  white: 0xffffff, snow: 0xfffafa, ivory: 0xfffff0, cream: 0xfffdd0, beige: 0xf5f5dc, linen: 0xfaf0e6, wheat: 0xf5deb3, tan: 0xd2b48c,
  sand: 0xe2ca76, khaki: 0xf0e68c, yellow: 0xffff00, lightyellow: 0xffffe0, gold: 0xffd700, orange: 0xffa500, peach: 0xffdab9,
  salmon: 0xfa8072, coral: 0xff7f50, pink: 0xffc0cb, lightpink: 0xffb6c1, red: 0xff0000, darkred: 0x8b0000, maroon: 0x800000,
  brown: 0xa52a2a, sienna: 0xa0522d, terracotta: 0xe2725b, grey: 0x808080, gray: 0x808080, lightgrey: 0xd3d3d3, lightgray: 0xd3d3d3,
  darkgrey: 0xa9a9a9, darkgray: 0xa9a9a9, silver: 0xc0c0c0, gainsboro: 0xdcdcdc, black: 0x000000, blue: 0x0000ff, lightblue: 0xadd8e6,
  skyblue: 0x87ceeb, navy: 0x000080, teal: 0x008080, turquoise: 0x40e0d0, aqua: 0x00ffff, cyan: 0x00ffff, green: 0x008000,
  lightgreen: 0x90ee90, olive: 0x808000, mintcream: 0xf5fffa, lavender: 0xe6e6fa, purple: 0x800080, violet: 0xee82ee,
};
function quantColour(v) {
  if (!v) return undefined;
  const s = String(v).trim().toLowerCase().replace(/[\s_-]/g, '');
  let hex;
  let m = /^#?([0-9a-f]{6})$/.exec(s);
  if (m) hex = parseInt(m[1], 16);
  else if ((m = /^#([0-9a-f]{3})$/.exec(s))) hex = parseInt(m[1].split('').map((c) => c + c).join(''), 16);
  else if (s in NAMED_COLOURS) hex = NAMED_COLOURS[s];
  else return undefined;
  return (((hex >> 20) & 15) << 8) | (((hex >> 12) & 15) << 4) | ((hex >> 4) & 15);
}
// building:material: 1 stucco or plaster, 2 concrete, 3 glass, 4 brick, 5 stone, 6 metal, 7 wood.
const MATERIAL = {
  plaster: 1, stucco: 1, render: 1, cement_block: 2, concrete: 2, reinforced_concrete: 2, glass: 3, mirror: 3, brick: 4,
  stone: 5, limestone: 5, sandstone: 5, granite: 5, marble: 5, coral_stone: 5, coquina: 5, metal: 6, steel: 6, aluminium: 6, aluminum: 6,
  metal_plates: 6, wood: 7, timber_framing: 7,
};
// roof:shape: 1 flat, 2 hipped, 3 gabled, 4 pyramidal, 5 dome, 6 skillion.
const ROOF_SHAPE = {
  flat: 1, hipped: 2, half_hipped: 2, mansard: 2, side_hipped: 2, gabled: 3, gambrel: 3, saltbox: 3, pyramidal: 4,
  dome: 5, onion: 5, round: 5, skillion: 6, lean_to: 6,
};
// roof:material: 1 tile, 2 metal, 3 concrete, 4 glass, 5 asphalt or tar.
const ROOF_MATERIAL = {
  roof_tiles: 1, tile: 1, tiles: 1, clay: 1, metal: 2, copper: 2, metal_sheet: 2, concrete: 3, glass: 4, asphalt: 5, tar_paper: 5,
  asphalt_shingle: 5, gravel: 3,
};
// building:architecture: 1 Art Deco (and Streamline Moderne), 2 Miami Modern (MiMo, mid-century
// modern), 3 Mediterranean Revival (and Spanish, Mission), 4 modern or contemporary.
const ARCH = {
  art_deco: 1, streamline_moderne: 1, deco: 1, miami_modern: 2, mimo: 2, mid_century_modern: 2, 'mid-century_modern': 2,
  mediterranean_revival: 3, mediterranean: 3, spanish_colonial: 3, spanish_revival: 3, mission: 3, mission_revival: 3,
  modern: 4, modernism: 4, contemporary: 4, postmodern: 4, international_style: 4, brutalist: 4, brutalism: 4,
};
const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : NaN; };
// The look of a building or part from its tags: a small object holding
// only the keys it has (docs/MAP.md "Building looks"), or undefined.
function lookTags(t) {
  const o = {};
  const c = quantColour(t['building:colour'] || t.colour);
  if (c !== undefined) o.c = c;
  const m = MATERIAL[(t['building:material'] || t['building:facade:material'] || t.material || '').toLowerCase()];
  if (m) o.m = m;
  const s = ROOF_SHAPE[(t['roof:shape'] || '').toLowerCase()];
  if (s) o.s = s;
  const rc = quantColour(t['roof:colour']);
  if (rc !== undefined) o.rc = rc;
  const rm = ROOF_MATERIAL[(t['roof:material'] || '').toLowerCase()];
  if (rm) o.rm = rm;
  const rh = num(t['roof:height']);
  if (rh > 0 && rh < 80) o.rh = Math.round(rh * 2) / 2;
  else if (num(t['roof:levels']) > 0) o.rh = Math.round(num(t['roof:levels']) * LEVEL_H * 2) / 2;
  const mh = num(t.min_height), ml = num(t['building:min_level']);
  if (mh > 0) o.mh = Math.round(mh);
  else if (ml > 0) o.mh = Math.round(ml * LEVEL_H);
  // g: the height is a guess (no height and no levels tag: DEFAULT_H).
  if (!(num(t.height) > 0) && !(num(t['building:levels']) > 0)) o.g = 1;
  const lv = num(t['building:levels']);
  if (lv > 0 && lv < 200) o.lv = Math.round(lv);
  const a = ARCH[(t['building:architecture'] || '').toLowerCase().split(';')[0].trim()];
  if (a) o.a = a;
  if ((t.historic && t.historic !== 'no') || t.heritage) o.hi = 1;
  const y = parseInt(t.start_date || '', 10);
  if (y > 1800 && y < 2100) o.y = y;
  return Object.keys(o).length ? o : undefined;
}
// A part's height: its own `height`, else its levels (plus its roof), else -1 (the owner's).
function partHeight(t) {
  const h = num(t.height);
  if (h > 0) return Math.round(h);
  const lv = num(t['building:levels']);
  if (lv > 0) return Math.round(lv * LEVEL_H + (num(t['roof:height']) > 0 ? num(t['roof:height']) : 0));
  return -1;
}
const SKIP_PART = new Set(['no', 'roof', 'balcony', 'canopy', 'column', 'steps', 'stairs', 'bridge']);

function stitch(wayList) {
  // join open ways end to end into rings (best effort)
  const rings = [];
  const pool = wayList.map((w) => w.refs.slice());
  while (pool.length) {
    let ring = pool.pop();
    let grew = true;
    while (grew && ring[0] !== ring[ring.length - 1]) {
      grew = false;
      for (let i = 0; i < pool.length; i++) {
        const p = pool[i];
        if (p[0] === ring[ring.length - 1]) ring = ring.concat(p.slice(1));
        else if (p[p.length - 1] === ring[ring.length - 1]) ring = ring.concat(p.slice().reverse().slice(1));
        else if (p[p.length - 1] === ring[0]) ring = p.concat(ring.slice(1));
        else if (p[0] === ring[0]) ring = p.slice().reverse().concat(ring.slice(1));
        else continue;
        pool.splice(i, 1); grew = true; break;
      }
    }
    if (ring[0] === ring[ring.length - 1] && ring.length >= 4) rings.push(ring);
  }
  return rings;
}

// The tiles: the first box's grid (its cached tiles), then the east strip
// ORIGIN_BOX.e .. BOX.e in the same rows, then the north strip NORTH in
// the same columns (`north`).
function tileList() {
  const out = [];
  const cols = Math.ceil((ORIGIN_BOX.e - ORIGIN_BOX.w) / TILE - 1e-9), rows = Math.ceil((BOX.n - BOX.s) / TILE - 1e-9);
  const tw = (ORIGIN_BOX.e - ORIGIN_BOX.w) / cols, th = (BOX.n - BOX.s) / rows;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) out.push([ORIGIN_BOX.w + c * tw, BOX.s + r * th, ORIGIN_BOX.w + (c + 1) * tw, BOX.s + (r + 1) * th]);
  }
  if (BOX.e > ORIGIN_BOX.e) {
    for (let r = 0; r < rows; r++) out.push([ORIGIN_BOX.e, BOX.s + r * th, BOX.e, BOX.s + (r + 1) * th]);
  }
  const t = (w, e) => Object.assign([w, NORTH.s, e, NORTH.n], { north: true });
  for (let c = 0; c < cols; c++) {
    const w = ORIGIN_BOX.w + c * tw, e = ORIGIN_BOX.w + (c + 1) * tw;
    if (e > NORTH.w + 1e-9) out.push(t(Math.max(w, NORTH.w), e));
  }
  if (NORTH.e > ORIGIN_BOX.e) out.push(t(ORIGIN_BOX.e, NORTH.e));
  return out;
}

// Road tags kept (2.1 item 2). oneway: 1 along the way, -1 against it
// (`oneway=-1`); traffic circles and motorways are one-way by default.
const ONEWAY_YES = new Set(['yes', 'true', '1']);
function onewayOf(t) {
  if (ONEWAY_YES.has(t.oneway)) return 1;
  if (t.oneway === '-1' || t.oneway === 'reverse') return -1;
  if (t.oneway === 'no') return undefined;
  if (t.junction === 'roundabout' || t.highway === 'motorway' || t.highway === 'motorway_link') return 1;
  return undefined;
}
const intTag = (v) => {
  const n = parseInt(v, 10);
  return Number.isFinite(n) && n > 0 && n < 20 ? n : undefined;
};
// maxspeed in mph (the US tag is "30 mph"; a bare number is km/h).
function mphOf(v) {
  if (!v) return undefined;
  const m = /^(\d+)\s*(mph)?/.exec(v);
  if (!m) return undefined;
  const n = parseInt(m[1], 10);
  const mph = m[2] ? n : Math.round(n / 1.609);
  return mph >= 5 && mph <= 85 ? mph : undefined;
}
const PED_MALLS = new Set(['Lincoln Road', 'Espanola Way', 'Española Way']);
const BARRIER_LINES = new Set(['wall', 'retaining_wall', 'fence', 'guard_rail', 'hedge', 'jersey_barrier', 'city_wall', 'handrail']);

// Polygon helpers for matching parts to outlines and fresh outlines to the file's.
function decodeP(p) {
  const o = []; let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; o.push([x / 10, z / 10]); }
  return o;
}
function inPoly(pts, x, z) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function centroid(pts) {
  let a = 0, cx = 0, cz = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
    a += f; cx += (pts[j][0] + pts[i][0]) * f; cz += (pts[j][1] + pts[i][1]) * f;
  }
  if (Math.abs(a) < 1e-9) return pts[0];
  return [cx / (3 * a), cz / (3 * a)];
}
// A 50 m grid of building outlines: (x, z) -> indices whose box holds the point.
function outlineGrid(list) {
  const G = 50, cells = new Map(), polys = [];
  list.forEach((b, k) => {
    const pts = decodeP(b.p);
    polys.push(pts);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    for (let i = Math.floor(x0 / G); i <= Math.floor(x1 / G); i++) {
      for (let j = Math.floor(z0 / G); j <= Math.floor(z1 / G); j++) {
        const key = i * 100000 + j;
        const c = cells.get(key);
        if (c) c.push(k); else cells.set(key, [k]);
      }
    }
  });
  return { polys, at: (x, z) => cells.get(Math.floor(x / G) * 100000 + Math.floor(z / G)) || [] };
}
// building:part ways and multipolygon relations, each with its owner: the
// smallest outline (an index of `list`) holding the part's centroid.
// Parts keep their own height (else -1: the owner's), min_height and look.
function buildParts(list) {
  const grid = outlineGrid(list);
  const found = [];
  const add = (id, t, pts) => {
    if (SKIP_PART.has(t['building:part'])) return;
    const s = simplify(pts, TOL);
    if (s.length < 3 || Math.abs(area(s)) < 15) return;
    const [cx, cz] = centroid(s);
    let best = -1, ba = Infinity;
    for (const k of grid.at(cx, cz)) {
      if (!inPoly(grid.polys[k], cx, cz)) continue;
      const a = Math.abs(area(grid.polys[k]));
      if (a < ba) { ba = a; best = k; }
    }
    if (best < 0) return;
    const h = partHeight(t);
    const lt = lookTags(t);
    if (lt) delete lt.g; // a part without a height takes its owner's
    found.push({ id: Number(id), part: { b: best, h: h > 0 ? h : undefined, t: lt && Object.keys(lt).length ? lt : undefined, p: flat(s) } });
  };
  for (const w of ways.values()) {
    const t = w.tags;
    if (!t['building:part'] || !closed(w)) continue;
    add(w.id, t, wayPts(w).slice(0, -1));
  }
  for (const rel of rels.values()) {
    const t = rel.tags;
    if (!t['building:part'] || t.type !== 'multipolygon') continue;
    const outer = rel.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => ways.get(m.ref)).filter(Boolean);
    for (const ring of stitch(outer)) {
      const pts = [];
      for (const ref of ring.slice(0, -1)) { const n = nodes.get(ref); if (n) pts.push(proj(n)); }
      add(rel.id, t, pts);
    }
  }
  // Owner order, then OSM id: a stable list.
  found.sort((a, b) => a.part.b - b.part.b || a.id - b.id);
  return found.map((f) => f.part);
}

// --looks: keep src/world/data/miami.json as it is (every feature, its
// order, ids and bytes) and only add the look tags (`t`) to its buildings
// and the `parts` list, matched from today's OSM data: a building whose
// outline is unchanged matches exactly; else the fresh outline whose
// centroid lies within 3 m and whose area is within 20 %.
function writeLooksOnly(fresh, freshParts) {
  const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const byP = new Map();
  fresh.forEach((b, k) => byP.set(b.p.join(','), k));
  const grid = new Map(), G = 20;
  const info = fresh.map((b) => { const pts = decodeP(b.p); const c = centroid(pts); return { c, a: Math.abs(area(pts)) }; });
  info.forEach((f, k) => {
    const key = Math.floor(f.c[0] / G) * 100000 + Math.floor(f.c[1] / G);
    const c = grid.get(key); if (c) c.push(k); else grid.set(key, [k]);
  });
  const map = new Int32Array(data.buildings.length).fill(-1);
  let exact = 0, near = 0;
  data.buildings.forEach((b, k) => {
    const e = byP.get(b.p.join(','));
    if (e !== undefined) { map[k] = e; exact++; return; }
    const pts = decodeP(b.p), [cx, cz] = centroid(pts), a = Math.abs(area(pts));
    let best = -1, bd = 3;
    for (let i = Math.floor(cx / G) - 1; i <= Math.floor(cx / G) + 1; i++) {
      for (let j = Math.floor(cz / G) - 1; j <= Math.floor(cz / G) + 1; j++) {
        for (const q of grid.get(i * 100000 + j) || []) {
          const d = Math.hypot(info[q].c[0] - cx, info[q].c[1] - cz);
          if (d < bd && Math.abs(info[q].a - a) < 0.2 * a) { bd = d; best = q; }
        }
      }
    }
    if (best >= 0) { map[k] = best; near++; }
  });
  const back = new Int32Array(fresh.length).fill(-1);
  for (let k = 0; k < map.length; k++) if (map[k] >= 0 && back[map[k]] < 0) back[map[k]] = k;
  let tagged = 0;
  data.buildings = data.buildings.map((b, k) => {
    const f = map[k] >= 0 ? fresh[map[k]] : null;
    const o = { ...b };
    delete o.t;
    if (f && f.t) { o.t = f.t; tagged++; }
    // A height filled from open data (scripts/fetch-heights.mjs, `hs`) stays filled.
    if (b.t && b.t.hs) { o.t = { ...(o.t || {}), hs: b.t.hs }; delete o.t.g; }
    return o;
  });
  // Parts: owners re-pointed to the file's buildings (parts of an outline the file does not hold are dropped).
  const parts = [];
  for (const q of freshParts) {
    const k = back[q.b];
    if (k < 0) continue;
    parts.push({ ...q, b: k });
  }
  parts.sort((a, b) => a.b - b.b);
  data.parts = parts;
  const json = JSON.stringify(data);
  fs.writeFileSync(OUT, json);
  console.log(`Looks: ${data.buildings.length} buildings, ${exact} matched exactly, ${near} by centroid, ${tagged} with look tags; ${parts.length} parts (of ${freshParts.length})`);
  console.log(`Wrote ${OUT} (${(json.length / 1e6).toFixed(2)} MB). Now run node scripts/split-map.mjs.`);
  if (failed.length) console.log('FAILED tiles:', failed.join(', '));
}

async function main() {
  const tiles = tileList();
  console.log(`Fetching ${tiles.length} tiles (cache: ${CACHE})`);
  for (const tile of tiles) {
    const [w, s, e, n] = tile;
    if (tile.north && !frozen) freeze();
    const texts = await fetchBox(w, s, e, n);
    for (const t of texts) parseXml(t);
  }
  console.log(`Parsed ${nodes.size} nodes, ${ways.size} ways, ${rels.size} relations`);

  const roads = [], buildings = [], water = [], coast = [], parks = [], labels = [];
  const parking = [], beaches = [], piers = [], slipways = [], barriers = [];
  const inB = (b, x, z) => x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
  const inBox = (x, z) => inB(bounds, x, z) || inB(northBounds, x, z);

  // The old box's features first (ways, then relations, as before), then
  // the north strip's, so the old lists keep their order.
  const wayList = [...ways.values()], relList = [...rels.values()];
  const oldW = frozen ? wayList.filter((w) => oldWays.has(w.id)) : wayList;
  const oldR = frozen ? relList.filter((r) => oldRels.has(r.id)) : relList;
  const newW = frozen ? wayList.filter((w) => !oldWays.has(w.id)) : [];
  const newR = frozen ? relList.filter((r) => !oldRels.has(r.id)) : [];
  readWays(oldW);
  readRels(oldR);
  readWays(newW);
  readRels(newR);
  function readWays(list) {
  for (const w of list) {
    const t = w.tags;
    // The two pedestrian streets of South Beach (2.1 item 8): Lincoln Road
    // Mall is mapped as a footway; it is kept as a `pedestrian` way
    // (`mall: 1`), drivable in the sandbox.
    const mall = t.highway === 'footway' && PED_MALLS.has(t.name);
    if (mall) {
      const pts = simplify(wayPts(w), TOL);
      if (pts.length >= 2) roads.push({ class: 'pedestrian', name: t.name, mall: 1, p: flat(pts) });
    } else if (t.highway && !['proposed', 'construction', 'platform', 'bus_stop', 'elevator', 'footway', 'steps', 'path', 'track', 'cycleway', 'corridor', 'bridleway'].includes(t.highway)) {
      const pts = simplify(wayPts(w), TOL);
      if (pts.length >= 2) {
        roads.push({
          class: t.highway, name: t.name || undefined, oneway: onewayOf(t), bridge: t.bridge && t.bridge !== 'no' ? 1 : undefined,
          lanes: intTag(t.lanes), lf: intTag(t['lanes:forward']), lb: intTag(t['lanes:backward']), mph: mphOf(t.maxspeed),
          turn: t['turn:lanes'] ? t['turn:lanes'].slice(0, 60) : undefined, svc: t.highway === 'service' && t.service ? t.service : undefined,
          area: t.area === 'yes' ? 1 : undefined, p: flat(pts),
        });
      }
    } else if (t.building && t.building !== 'no' && closed(w)) {
      const pts = simplify(wayPts(w).slice(0, -1), TOL);
      if (pts.length >= 3 && Math.abs(area(pts)) > 15) buildings.push({ h: buildingHeight(t), kind: t.building === 'yes' ? undefined : t.building, name: t.name || undefined, p: flat(pts), t: lookTags(t) });
    } else if (t.natural === 'coastline') {
      const pts = simplify(wayPts(w), TOL);
      if (pts.length >= 2) coast.push({ p: flat(pts) });
    } else if (t.natural === 'water' || t.waterway || t.landuse === 'reservoir') {
      const pts = wayPts(w);
      if (closed(w) && t.natural === 'water') { const s = simplify(pts.slice(0, -1), TOL); if (s.length >= 3) water.push({ name: t.name || undefined, p: flat(s) }); }
      else if (t.waterway) { const s = simplify(pts, TOL); if (s.length >= 2) water.push({ line: 1, kind: t.waterway, name: t.name || undefined, p: flat(s) }); }
    } else if ((t.leisure === 'park' || t.landuse === 'grass' || t.landuse === 'forest') && closed(w)) {
      const s = simplify(wayPts(w).slice(0, -1), TOL);
      if (s.length >= 3) parks.push({ kind: t.leisure || t.landuse, name: t.name || undefined, p: flat(s) });
    }
    // 0.9.0 features (2.1 item 2). Checked apart from the chain above, so
    // the old feature lists stay exactly as they were.
    if (t.amenity === 'parking' && closed(w)) {
      // No business names: only the kind of the lot.
      const s = simplify(wayPts(w).slice(0, -1), TOL);
      if (s.length >= 3 && Math.abs(area(s)) > 20) parking.push({ kind: t.parking || undefined, p: flat(s) });
    } else if (t.natural === 'beach' && closed(w)) {
      const s = simplify(wayPts(w).slice(0, -1), TOL);
      if (s.length >= 3) beaches.push({ name: t.name || undefined, p: flat(s) });
    }
    if (t.man_made === 'pier') {
      const pts = wayPts(w);
      const s = closed(w) ? simplify(pts.slice(0, -1), TOL) : simplify(pts, TOL);
      if (s.length >= 2) piers.push({ area: closed(w) && t.area !== 'no' ? 1 : undefined, name: t.name || undefined, p: flat(s) });
    }
    if (t.leisure === 'slipway') {
      const s = simplify(wayPts(w), TOL);
      if (s.length >= 2) slipways.push({ p: flat(s) });
    }
    if (t.barrier && BARRIER_LINES.has(t.barrier)) {
      const s = simplify(wayPts(w), TOL);
      if (s.length >= 2) barriers.push({ kind: t.barrier, p: flat(s) });
    }
  }

  }

  // multipolygon water and parks (outer rings only)
  function readRels(list) {
  for (const rel of list) {
    const t = rel.tags;
    if (t.type !== 'multipolygon') continue;
    if (t.amenity === 'parking' || t.natural === 'beach') {
      const outer = rel.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => ways.get(m.ref)).filter(Boolean);
      for (const ring of stitch(outer)) {
        const pts = [];
        for (const ref of ring.slice(0, -1)) { const n = nodes.get(ref); if (n) pts.push(proj(n)); }
        const s = simplify(pts, TOL);
        if (s.length < 3) continue;
        if (t.amenity === 'parking') parking.push({ kind: t.parking || undefined, p: flat(s) });
        else beaches.push({ name: t.name || undefined, p: flat(s) });
      }
      continue;
    }
    const isWater = t.natural === 'water', isPark = t.leisure === 'park' || t.landuse === 'grass' || t.landuse === 'forest';
    if (!isWater && !isPark) continue;
    const outer = rel.members.filter((m) => m.type === 'way' && m.role === 'outer').map((m) => ways.get(m.ref)).filter(Boolean);
    for (const ring of stitch(outer)) {
      const pts = [];
      for (const ref of ring.slice(0, -1)) { const n = nodes.get(ref); if (n) pts.push(proj(n)); }
      const s = simplify(pts, TOL);
      if (s.length < 3) continue;
      if (isWater) water.push({ name: t.name || undefined, p: flat(s) });
      else parks.push({ kind: t.leisure || t.landuse, name: t.name || undefined, p: flat(s) });
    }
  }
  }

  // labels: places, stations, a few named amenities, big named parks and roads handled by name in data
  const KEEP_AMENITY = new Set(['hospital', 'university', 'college', 'theatre', 'arts_centre', 'townhall', 'courthouse', 'library', 'marketplace']);
  // The old box's (old nodes inside `bounds`) first, then the strip's.
  const llIn = (b, ll) => { const [x, z] = proj(ll); return inB(b, x, z); };
  const firstPass = ([k, ll]) => (!frozen || oldPlaces.has(k) || oldPoints.has(k)) && ll && llIn(bounds, ll);
  const placeList = [...placeNodes.entries()];
  const placeFirst = placeList.filter(([k, n]) => firstPass([k, n.ll]));
  const placeNext = placeList.filter(([k, n]) => !firstPass([k, n.ll]) && n.ll && llIn(northBounds, n.ll));
  for (const [, n] of [...placeFirst, ...placeNext]) {
    const t = n.tags;
    const ok = t.place || t.railway === 'station' || KEEP_AMENITY.has(t.amenity);
    if (!ok || !n.ll) continue;
    const [x, z] = proj(n.ll);
    labels.push({ name: t.name, kind: t.place || (t.railway === 'station' ? 'station' : t.amenity), x: r1(x), z: r1(z) });
  }

  // Signals, stop signs and slipway points: absolute integer decimeters,
  // [x0, z0, x1, z1, ...], inside the box, in node id order.
  const signals = [], stops = [];
  const byId = (a, b) => Number(a[0]) - Number(b[0]);
  const pointList = [...pointNodes.entries()];
  const oldPts = pointList.filter(([k]) => firstPass([k, nodes.get(k)])).sort(byId);
  const newPts = pointList.filter(([k]) => !firstPass([k, nodes.get(k)]) && nodes.get(k) && llIn(northBounds, nodes.get(k))).sort(byId);
  for (const [id, kind] of [...oldPts, ...newPts]) {
    const ll = nodes.get(id);
    if (!ll) continue;
    const [x, z] = proj(ll);
    if (!inBox(x, z)) continue;
    const xi = Math.round(x * 10), zi = Math.round(z * 10);
    if (kind === 'signal') signals.push(xi, zi);
    else if (kind === 'stop') stops.push(xi, zi);
    else slipways.push({ p: [xi, zi] });
  }

  // Building parts (building:part ways and multipolygons) for every
  // building, matched to their outline (docs/MAP.md "Building looks").
  const parts = buildParts(buildings);
  if (LOOKS_ONLY) return writeLooksOnly(buildings, parts);

  const out = {
    attribution: ATTRIBUTION,
    encoding: 'Polyline field p is delta-encoded integer decimeters [x0,z0,dx,dz,...]; decode: x=sum(dx)/10 meters. Label x,z are plain meters.',
    source: 'OpenStreetMap API 0.6',
    origin: { lat: lat0, lon: lon0, note: 'x east, z south, meters; equirectangular, x=(lon-lon0)*R*cos(lat0), z=-(lat-lat0)*R' },
    bounds: { minX: r1(bounds.minX), maxX: r1(bounds.maxX), minZ: r1(bounds.minZ), maxZ: r1(bounds.maxZ) },
    latLonBox: BOX,
    // The north strip (data for South Beach to Mid-Beach; not in the whole box).
    north: { minX: r1(northBounds.minX), maxX: r1(northBounds.maxX), minZ: r1(northBounds.minZ), maxZ: r1(northBounds.maxZ) },
    latLonNorth: NORTH,
    roads, buildings, water, coastline: coast, parks, labels,
    // 0.9.0 (docs/PLAN_V3.md 2.1 item 2; docs/MAP.md "Contents").
    parking, beaches, piers, slipways, barriers,
    points: 'signals and stops are absolute integer decimeters [x0, z0, x1, z1, ...]',
    signals, stops,
    parts,
  };
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  const json = JSON.stringify(out);
  fs.writeFileSync(OUT, json);
  console.log('Origin lat/lon:', lat0, lon0);
  console.log('Bounds (m):', JSON.stringify(out.bounds));
  console.log('Now run node scripts/split-map.mjs to write the region files (docs/PLAN_V2.md 3.6).');
  console.log(`Counts: roads ${roads.length}, buildings ${buildings.length}, water ${water.length}, coastline ${coast.length}, parks ${parks.length}, labels ${labels.length}`);
  console.log(`  parking ${parking.length}, beaches ${beaches.length}, piers ${piers.length}, slipways ${slipways.length}, barriers ${barriers.length}, signals ${signals.length / 2}, stops ${stops.length / 2}`);
  console.log(`Wrote ${OUT} (${(json.length / 1e6).toFixed(2)} MB)`);
  if (failed.length) console.log('FAILED tiles:', failed.join(', '));
}

main().catch((e) => { console.error(e); process.exit(1); });
