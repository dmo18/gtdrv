// Dev-time tool (docs/MAP.md "Heights from open data"): fills the
// building heights that OpenStreetMap lacks (or has wrong) from other open
// data, matched to the existing buildings of src/world/data/miami.json by
// footprint overlap. Never imported by src/, never run at runtime. Only
// `h` and the look tags `t` of a matched building change; every feature
// keeps its order, ids and other bytes. Then run node scripts/split-map.mjs.
//
//     node scripts/fetch-heights.mjs            (fetch or read the cache, write)
//     node scripts/fetch-heights.mjs --dry      (report only)
//
// Sources (both cached under build/height-cache, git ignored):
// - Overture Maps buildings theme, release 2026-11-18.0: heights from USGS
//   3DEP lidar (public domain) and Microsoft ML Buildings (ODbL). Overture
//   ships GeoParquet only, so the cut for the map box is made once with
//   the DuckDB command line (see docs/MAP.md) into
//   build/height-cache/overture.ndjson; this script reads that file.
// - Miami-Dade County "Building Footprint 2D 2017" (ITD, lidar 2015),
//   field HEIGHT in feet: fetched here from the county's ArcGIS REST
//   service, 2000 outlines a request, 1 s apart, generic User-Agent.
//
// Which buildings: those whose OSM height is a guess (`t.g`, no `height`
// or `building:levels`), those mapped as a construction site, and those
// whose OSM height is far below both the lidar sources (an old or partial
// levels tag). A lidar height is the roof top over the ground (parapets,
// rooftop rooms) and is used as it is, to 0.5 m.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = path.join(ROOT, 'build', 'height-cache');
const OUT = path.join(ROOT, 'src', 'world', 'data', 'miami.json');
const DRY = process.argv.includes('--dry');
const UA = 'map-build-tool/0.1 (dev tool)';
const MDC = 'https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D2017_gdb/FeatureServer/0/query';
const BOX = { s: 25.745, n: 25.825, w: -80.225, e: -80.115 };
const PAGE = 2000;
const FT = 0.3048;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The projection of scripts/fetch-map.mjs (docs/MAP.md "Area and projection").
const lat0 = 25.78, lon0 = -80.18, R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
const proj = (lon, lat) => [(lon - lon0) * kx, -(lat - lat0) * kz];

fs.mkdirSync(CACHE, { recursive: true });

async function countyPages() {
  const out = [];
  for (let off = 0; ; off += PAGE) {
    const file = path.join(CACHE, `mdc-2017-${off}.json.gz`);
    let text;
    if (fs.existsSync(file)) text = zlib.gunzipSync(fs.readFileSync(file)).toString('utf8');
    else {
      const q = new URLSearchParams({
        where: '1=1', geometry: `${BOX.w},${BOX.s},${BOX.e},${BOX.n}`, geometryType: 'esriGeometryEnvelope', inSR: '4326',
        spatialRel: 'esriSpatialRelIntersects', outFields: 'HEIGHT,TYPE,SOURCE,YEARUPDATE', returnGeometry: 'true', outSR: '4326',
        orderByFields: 'OBJECTID', resultOffset: String(off), resultRecordCount: String(PAGE), f: 'json',
      });
      for (let attempt = 0; attempt < 4 && !text; attempt++) {
        try {
          const res = await fetch(`${MDC}?${q}`, { headers: { 'User-Agent': UA } });
          if (res.ok) text = await res.text();
        } catch { /* retry */ }
        await sleep(1000 * (attempt + 1));
      }
      if (!text) throw new Error('county request failed at offset ' + off);
      fs.writeFileSync(file, zlib.gzipSync(text));
    }
    const d = JSON.parse(text);
    if (d.error) throw new Error(JSON.stringify(d.error));
    for (const f of d.features) {
      const h = f.attributes.HEIGHT;
      if (!(h > 0) || !f.geometry || !f.geometry.rings) continue;
      out.push({ h: h * FT, ring: f.geometry.rings[0].map(([lon, lat]) => proj(lon, lat)) });
    }
    console.log(`county page ${off}: ${d.features.length}`);
    if (!d.exceededTransferLimit && d.features.length < PAGE) break;
  }
  return out;
}

function overture() {
  const file = path.join(CACHE, 'overture.ndjson');
  if (!fs.existsSync(file)) { console.log('No ' + file + ' (see docs/MAP.md): Overture skipped'); return []; }
  const out = [];
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    if (!(r.height > 0) || !r.hsrc || r.hsrc === 'OpenStreetMap') continue; // OSM's own heights are in the file already
    const g = typeof r.g === 'string' ? JSON.parse(r.g) : r.g;
    const ring = g.type === 'Polygon' ? g.coordinates[0] : g.type === 'MultiPolygon' ? g.coordinates[0][0] : null;
    if (!ring) continue;
    out.push({ h: r.height, src: r.hsrc === 'USGS Lidar' ? 2 : 3, ring: ring.map(([lon, lat]) => proj(lon, lat)) });
  }
  return out;
}

// ---- geometry ----
function decodeP(p) {
  const pts = [];
  let x = 0, z = 0;
  for (let i = 0; i < p.length; i += 2) { x += p[i]; z += p[i + 1]; pts.push([x / 10, z / 10]); }
  return pts;
}
function inRing(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, zi] = ring[i], [xj, zj] = ring[j];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const boxOf = (ring) => {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const [x, z] of ring) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return [x0, z0, x1, z1];
};
// Sample points of a ring on a grid (about 60 to 400 points).
function samples(ring, bb) {
  const w = bb[2] - bb[0], d = bb[3] - bb[1];
  const step = Math.max(0.5, Math.sqrt((w * d) / 300));
  const pts = [];
  for (let x = bb[0] + step / 2; x < bb[2]; x += step) for (let z = bb[1] + step / 2; z < bb[3]; z += step) if (inRing(ring, x, z)) pts.push([x, z]);
  return pts;
}
// Index source outlines on a 50 m grid.
function index(list) {
  const G = 50, grid = new Map();
  list.forEach((s, k) => {
    s.bb = boxOf(s.ring);
    for (let i = Math.floor(s.bb[0] / G); i <= Math.floor(s.bb[2] / G); i++) {
      for (let j = Math.floor(s.bb[1] / G); j <= Math.floor(s.bb[3] / G); j++) {
        const key = i * 100000 + j, c = grid.get(key);
        if (c) c.push(k); else grid.set(key, [k]);
      }
    }
  });
  return { G, grid, list };
}
// The source outline best matching a building: the one covering most of
// it, kept when it covers at least 60 % of the building and the building
// covers at least 40 % of it (so a block-wide outline does not give its
// height to every shop in it). Returns { s, cov, back } or null.
function match(I, ring, bb, pts) {
  if (!pts.length) return null;
  const seen = new Set();
  let best = null;
  for (let i = Math.floor(bb[0] / I.G); i <= Math.floor(bb[2] / I.G); i++) {
    for (let j = Math.floor(bb[1] / I.G); j <= Math.floor(bb[3] / I.G); j++) {
      for (const k of I.grid.get(i * 100000 + j) || []) {
        if (seen.has(k)) continue;
        seen.add(k);
        const s = I.list[k];
        if (s.bb[2] < bb[0] || s.bb[0] > bb[2] || s.bb[3] < bb[1] || s.bb[1] > bb[3]) continue;
        let n = 0;
        for (const [x, z] of pts) if (inRing(s.ring, x, z)) n++;
        const cov = n / pts.length;
        if (cov < 0.6 || (best && cov <= best.cov)) continue;
        if (!s.pts) s.pts = samples(s.ring, s.bb);
        let m = 0;
        for (const [x, z] of s.pts) if (inRing(ring, x, z)) m++;
        const back = s.pts.length ? m / s.pts.length : 0;
        if (back >= 0.4) best = { s, cov, back };
      }
    }
  }
  return best;
}

async function main() {
  const county = index(await countyPages());
  const ov = index(overture());
  console.log(`county outlines with a height: ${county.list.length}; Overture lidar or ML heights: ${ov.list.length}`);
  const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const before = fs.statSync(OUT).size;
  const stats = { guessed: 0, filled: 0, construction: 0, raised: 0, bySrc: [0, 0, 0, 0], none: 0 };
  const report = [];
  const hasParts = new Set((data.parts || []).map((q) => q.b));
  // Building centroids on a 50 m grid: is the lidar outline's tower mapped
  // as a building of its own (then a low outline under it is a podium)?
  const cent = data.buildings.map((b) => { const r = decodeP(b.p); let x = 0, z = 0; for (const [px, pz] of r) { x += px; z += pz; } return [x / r.length, z / r.length]; });
  const cgrid = new Map();
  cent.forEach(([x, z], k) => { const key = Math.floor(x / 50) * 100000 + Math.floor(z / 50); const c = cgrid.get(key); if (c) c.push(k); else cgrid.set(key, [k]); });
  const towerMapped = (s, self) => {
    for (let i = Math.floor(s.bb[0] / 50); i <= Math.floor(s.bb[2] / 50); i++) {
      for (let j = Math.floor(s.bb[1] / 50); j <= Math.floor(s.bb[3] / 50); j++) {
        for (const q of cgrid.get(i * 100000 + j) || []) {
          if (q !== self && data.buildings[q].h >= 0.7 * s.h && inRing(s.ring, cent[q][0], cent[q][1])) return true;
        }
      }
    }
    return false;
  };
  data.buildings.forEach((b, k) => {
    const t = b.t || {};
    // A construction site only when the building is an old one (built
    // before 2000: under renovation, standing in the lidar); a new tower
    // going up keeps its site (the lidar shows what stood there before).
    const oldSite = b.kind === 'construction' && t.y > 0 && t.y < 2000;
    if (b.kind === 'construction' && !oldSite) return;
    const guessed = !!t.g || oldSite;
    const ring = decodeP(b.p), bb = boxOf(ring), pts = samples(ring, bb);
    if (guessed) stats.guessed++;
    const mc = match(county, ring, bb, pts), mo = match(ov, ring, bb, pts);
    // The height: county lidar (whole county, one survey), else Overture's
    // USGS lidar, else Overture's ML estimate (only for a guessed height).
    let h = 0, src = 0;
    if (mc) { h = mc.s.h; src = 1; }
    else if (mo && (mo.s.src === 2 || guessed)) { h = mo.s.h; src = mo.s.src; }
    if (!src || !(h >= 2.5) || h > 400) { if (guessed) stats.none++; return; }
    let why = '';
    if (guessed) why = oldSite ? 'construction' : 'guessed';
    // A real OSM height far below the lidar's: an old or partial tag (a
    // 3-level tag on a 12-storey hotel). Only both lidar sources agreeing,
    // or the county alone for a big gap.
    // Not a building drawn from its parts, and not a podium whose tower is
    // mapped as a building of its own inside the same lidar outline.
    else if (!hasParts.has(k) && mc && h > b.h * 1.8 && h - b.h > 12 && (!mo || mo.s.src !== 2 || mo.s.h > b.h * 1.5) && !towerMapped(mc.s, k)) why = 'raised';
    if (!why) return;
    const nh = Math.round(h * 2) / 2;
    report.push({ k, name: b.name, kind: b.kind, old: b.h, h: nh, src, why, x: b.p[0] / 10, z: b.p[1] / 10 });
    if (why === 'construction') stats.construction++;
    else if (why === 'raised') stats.raised++;
    else stats.filled++;
    stats.bySrc[src]++;
    if (DRY) return;
    b.h = nh;
    const o = { ...t };
    delete o.g;
    o.hs = src;
    b.t = o;
    if (oldSite) delete b.kind; // standing, not a building site
  });
  const LIST = process.argv.includes('--list');
  for (const r of report.filter((q) => LIST || q.name || Math.abs(q.h - q.old) > 30).slice(0, LIST ? 1e6 : 60)) {
    console.log(`  #${r.k} ${r.name || '-'}${r.kind ? ' [' + r.kind + ']' : ''}: ${r.old} -> ${r.h} m (${['', 'county', 'USGS', 'ML'][r.src]}, ${r.why})`);
  }
  console.log(`guessed or construction: ${stats.guessed}; filled ${stats.filled}, construction ${stats.construction}, raised ${stats.raised}, unmatched guessed ${stats.none}`);
  console.log(`by source: county ${stats.bySrc[1]}, USGS ${stats.bySrc[2]}, ML ${stats.bySrc[3]}`);
  if (DRY) return;
  if (!data.heightSources) data.heightSources = HEIGHT_SOURCES;
  const json = JSON.stringify(data);
  fs.writeFileSync(OUT, json);
  console.log(`Wrote ${OUT}: ${before} -> ${json.length} bytes. Now run node scripts/split-map.mjs.`);
}
const HEIGHT_SOURCES = [
  'hs 1: Miami-Dade County, Building Footprint 2D 2017 (ITD; lidar 2015), public record, provided as is',
  'hs 2: Overture Maps Foundation buildings (USGS 3DEP lidar, public domain)',
  'hs 3: Overture Maps Foundation buildings (Microsoft ML Buildings, ODbL)',
];

main().catch((e) => { console.error(e); process.exit(1); });
