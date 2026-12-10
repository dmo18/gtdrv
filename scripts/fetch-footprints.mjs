// Dev-time tool (docs/MAP.md "Footprints from open data"): adds the
// building outlines that src/world/data/miami.json lacks, from the Overture
// Maps buildings theme (OSM multipolygons and newer OSM edits, plus
// Microsoft ML Buildings where OSM has nothing). Never imported by src/,
// never run at runtime. Existing buildings keep their order, ids and bytes:
// new ones are appended, each tagged `t.fs` (footprint source, see
// FOOTPRINT_SOURCES). Then run scripts/fetch-heights.mjs (fills guessed
// heights from the county lidar) and scripts/split-map.mjs.
//
//     node scripts/fetch-footprints.mjs          (write)
//     node scripts/fetch-footprints.mjs --dry    (report only)
//
// Input: build/height-cache/overture.ndjson, cut once with DuckDB as in
// docs/MAP.md (the query there with `id` and the list of source datasets
// `ds` added).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'build', 'height-cache', 'overture.ndjson');
const OUT = path.join(ROOT, 'src', 'world', 'data', 'miami.json');
const DRY = process.argv.includes('--dry');

// t.fs values (the file's `footprintSources`).
export const FOOTPRINT_SOURCES = [
  'fs 1: Overture Maps Foundation buildings, OpenStreetMap outline (ODbL)',
  'fs 2: Overture Maps Foundation buildings, Microsoft ML Buildings outline (ODbL)',
];
// An outline is new when less than this share of it lies inside the
// file's buildings (sampled), and it is at least MIN_AREA m2.
const MAX_COVER = 0.2;
const MIN_AREA = 15;

const lat0 = 25.78, lon0 = -80.18, R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
const proj = (lon, lat) => [(lon - lon0) * kx, -(lat - lat0) * kz];

const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
const B = data.bounds;

function decode(p) {
  const pts = [];
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; pts.push([x / 10, z / 10]); }
  return pts;
}
function area(pts) {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) a += (pts[j][0] - pts[i][0]) * (pts[j][1] + pts[i][1]);
  return a / 2;
}
function inside(pts, x, z) {
  let c = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, zi] = pts[i], [xj, zj] = pts[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c;
  }
  return c;
}
function box(pts) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
  return { x0, z0, x1, z1 };
}

// A 50 m grid of the file's outlines.
const G = 50;
const grid = new Map();
const polys = data.buildings.map((b) => decode(b.p));
polys.forEach((pts, k) => {
  const bb = box(pts);
  for (let i = Math.floor(bb.x0 / G); i <= Math.floor(bb.x1 / G); i++)
    for (let j = Math.floor(bb.z0 / G); j <= Math.floor(bb.z1 / G); j++) {
      const key = i * 100000 + j;
      if (!grid.has(key)) grid.set(key, []);
      grid.get(key).push(k);
    }
});
const inAny = (x, z, list) => {
  const c = grid.get(Math.floor(x / G) * 100000 + Math.floor(z / G));
  if (c) for (const k of c) if (inside(polys[k], x, z)) return true;
  if (list) for (const q of list) if (inside(q, x, z)) return true;
  return false;
};
// Share of an outline covered by the file's buildings (and those added so far).
function cover(pts, added) {
  const bb = box(pts);
  const step = Math.max(1, Math.sqrt(((bb.x1 - bb.x0) * (bb.z1 - bb.z0)) / 300));
  let n = 0, hit = 0;
  for (let x = bb.x0 + step / 2; x < bb.x1; x += step)
    for (let z = bb.z0 + step / 2; z < bb.z1; z += step) {
      if (!inside(pts, x, z)) continue;
      n++;
      if (inAny(x, z, added)) hit++;
    }
  return n ? hit / n : 1;
}

function rings(g) {
  if (g.type === 'Polygon') return [g.coordinates[0]];
  if (g.type === 'MultiPolygon') return g.coordinates.map((p) => p[0]);
  return [];
}

const lines = fs.readFileSync(SRC, 'utf8').split('\n').filter(Boolean);
const rows = lines.map((l) => JSON.parse(l));
// Big outlines first: a multipolygon complex wins over the ML pieces inside it.
const cands = [];
for (const r of rows) {
  const ds = r.ds || [];
  const fsrc = ds.includes('OpenStreetMap') ? 1 : 2;
  for (const ring of rings(typeof r.g === "string" ? JSON.parse(r.g) : r.g)) {
    const pts = ring.slice(0, -1).map(([lon, lat]) => proj(lon, lat));
    if (pts.length < 3) continue;
    const a = Math.abs(area(pts));
    if (a < MIN_AREA) continue;
    const bb = box(pts);
    if (bb.x0 < B.minX || bb.x1 > B.maxX || bb.z0 < B.minZ || bb.z1 > B.maxZ) continue;
    cands.push({ r, pts, a, fsrc });
  }
}
cands.sort((p, q) => q.a - p.a);
// The map's beaches: an ML outline on the sand is a row of cabanas or
// umbrellas, not a building (OSM maps the real beach buildings).
const beaches = (data.beaches || []).map((q) => decode(q.p));
const onBeach = (pts) => {
  let cx = 0, cz = 0;
  for (const [x, z] of pts) { cx += x; cz += z; }
  cx /= pts.length; cz /= pts.length;
  return beaches.some((q) => inside(q, cx, cz));
};
const added = [], addedPts = [];
const stat = { cands: cands.length, covered: 0, beach: 0, osm: 0, ml: 0, hReal: 0, hFloors: 0, hGuess: 0 };
for (const c of cands) {
  // Only nearby added outlines are tested (box overlap).
  const bb = box(c.pts);
  const near = addedPts.filter((q) => q.bb.x0 < bb.x1 && q.bb.x1 > bb.x0 && q.bb.z0 < bb.z1 && q.bb.z1 > bb.z0).map((q) => q.pts);
  if (cover(c.pts, near) >= MAX_COVER) { stat.covered++; continue; }
  if (c.fsrc === 2 && onBeach(c.pts)) { stat.beach++; continue; }
  const r = c.r;
  const t = { fs: c.fsrc };
  let h;
  if (r.height > 0) { h = r.height; stat.hReal++; }
  else if (r.num_floors > 0) { h = r.num_floors * 3.2 + 1; t.lv = r.num_floors; stat.hFloors++; }
  else { h = c.a > 600 ? 8 : 4; t.g = 1; stat.hGuess++; }
  h = Math.round(Math.min(400, Math.max(2.5, h)) * 2) / 2;
  if (r.min_height > 0 && r.min_height < h) t.mh = Math.round(r.min_height * 2) / 2;
  // The file's polyline: integer decimeters, first point absolute, then deltas.
  const p = [];
  let px = 0, pz = 0;
  for (const [x, z] of c.pts) {
    const ix = Math.round(x * 10), iz = Math.round(z * 10);
    p.push(ix - px, iz - pz);
    px = ix; pz = iz;
  }
  added.push({ h, p, t });
  addedPts.push({ pts: c.pts, bb });
  stat[c.fsrc === 1 ? 'osm' : 'ml']++;
}
console.log(JSON.stringify({ existing: data.buildings.length, added: added.length, ...stat }));
if (!DRY) {
  data.buildings.push(...added);
  data.footprintSources = FOOTPRINT_SOURCES;
  fs.writeFileSync(OUT, JSON.stringify(data));
  console.log('wrote', OUT);
}
