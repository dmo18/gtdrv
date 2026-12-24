// Dev-time tool (docs/REAL_BUILDINGS.md): gives every building of the map
// file the use, year built and floor count of the real building, from the
// county property records fetched by fetch-records.mjs. Never imported by
// src/, never run at runtime. Only the look tags `t` of a matched building
// change (key r: use, floors and year packed, world/buildlook.js packRecord); every feature keeps its order, ids and other
// bytes. Then run node scripts/split-map.mjs.
//
//     node scripts/real-buildings/apply-records.mjs          (write)
//     node scripts/real-buildings/apply-records.mjs --dry    (report only)
//
// Matching: a building is the parcel's that holds most of it (sampled on
// a grid of about 60 points; at least 40 % inside). A parcel with no use
// or year of its own (a condominium: one reference outline, one record a
// unit) takes its units': the most frequent use and year, the most floors.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useOfCode, packRecord, USE_NAMES, USE_HOUSE } from '../../src/world/buildlook.js';
import { decode, bbox, inside, samples, grid, mode, JOIN_WEST, inMapFile, recordsModule } from './lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = path.join(ROOT, 'build', 'real-buildings');
const OUT = path.join(ROOT, 'src', 'world', 'data', 'miami.json');
const DRY = process.argv.includes('--dry');
export const RECORD_SOURCES = [
  'r: Miami-Dade County Property Appraiser land use, floor count and year built, from the county GIS service (public record, provided as is)',
];
const MIN_INSIDE = 0.4;
const GEN = path.join(ROOT, 'src', 'world', 'mbrecords.gen.js');
const YEAR0 = 1880, YEAR1 = 2030;

const lines = (f) => fs.readFileSync(path.join(CACHE, f), 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l));

export function joinRecords(parcels, units, buildings) {
  // 1. Parcels on a grid; units gathered into the parcel that holds them.
  const G = grid(60);
  for (const p of parcels) { p.box = bbox(p.p); p.units = []; G.add(p, p.box); }
  const holder = (x, z) => {
    for (const p of G.near(x, z)) if (x >= p.box[0] && x <= p.box[2] && z >= p.box[1] && z <= p.box[3] && inside(p.p, x, z)) return p;
    return null;
  };
  for (const u of units) { const p = holder(u.x, u.z); if (p) p.units.push(u); }
  for (const p of parcels) {
    let use = useOfCode(p.u), year = p.y, floors = p.f;
    if (p.units.length) {
      const uses = [], years = [];
      for (const u of p.units) {
        const k = useOfCode(u.u);
        if (k) uses.push(k);
        if (u.y >= YEAR0 && u.y <= YEAR1) years.push(u.y);
        if (u.f > floors) floors = u.f;
      }
      if (!use && uses.length) use = mode(uses);
      if (!(year >= YEAR0 && year <= YEAR1) && years.length) year = mode(years);
    }
    p.use = use;
    p.year = year >= YEAR0 && year <= YEAR1 ? year : 0;
    p.floors = floors > 0 && floors < 90 ? floors : 0;
  }
  // 2. Each building to the parcel that holds most of it.
  const stat = { buildings: 0, matched: 0, use: 0, year: 0, floors: 0, byUse: new Array(USE_NAMES.length).fill(0) };
  const out = new Map();
  for (let i = 0; i < buildings.length; i++) {
    // Miami Beach as the map holds it (lib.mjs JOIN_WEST): the other
    // regions keep their buildings as they are.
    if (buildings[i].p[0] / 10 < JOIN_WEST) continue;
    const pts = decode(buildings[i].p), S = samples(pts);
    const votes = new Map();
    for (let k = 0; k < S.length; k += 2) { const p = holder(S[k], S[k + 1]); if (p) votes.set(p, (votes.get(p) || 0) + 1); }
    if (!votes.size) continue;
    stat.buildings++;
    let best = null, bestN = 0;
    for (const [p, n] of votes) if (n > bestN) { best = p; bestN = n; }
    if (bestN < (S.length / 2) * MIN_INSIDE) continue;
    if (!best.use && !best.year && !best.floors) continue;
    stat.matched++;
    if (best.use) { stat.use++; stat.byUse[best.use]++; }
    if (best.year) stat.year++;
    // A floor count is the main building's, so not a house's (a shed or
    // a garage behind it would take it, and a house is one or two).
    const fl = best.floors && best.use !== USE_HOUSE ? best.floors : 0;
    if (fl) stat.floors++;
    const r = packRecord(best.use, fl, best.year);
    out.set(i, r);
  }
  return { out, stat };
}

function main() {
  const data = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const before = fs.statSync(OUT).size;
  const parcels = lines('parcels.ndjson'), units = lines('units.ndjson');
  // Only the buildings inside the fetched box are looked at.
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const p of parcels) { const b = bbox(p.p); x0 = Math.min(x0, b[0]); z0 = Math.min(z0, b[1]); x1 = Math.max(x1, b[2]); z1 = Math.max(z1, b[3]); }
  const { out, stat } = joinRecords(parcels, units, data.buildings);
  for (const b of data.buildings) if (b.t) { delete b.t.r; delete b.t.u; delete b.t.yb; delete b.t.fl; if (!Object.keys(b.t).length) delete b.t; }
  const outside = [];
  for (const [i, r] of out) {
    const b = data.buildings[i];
    if (!r) continue;
    if (inMapFile(b)) b.t = Object.assign(b.t || {}, { r });
    else outside.push([i, r]);
  }
  outside.sort((p, q) => p[0] - q[0]);
  data.recordSources = RECORD_SOURCES;
  const report = {
    parcels: parcels.length, units: units.length, outsideTheMapFile: outside.length, box: [x0, z0, x1, z1].map(Math.round),
    buildingsOnParcels: stat.buildings, matched: stat.matched, withUse: stat.use, withYear: stat.year, withFloors: stat.floors,
    byUse: Object.fromEntries(USE_NAMES.map((n, k) => [n || 'none', stat.byUse[k]]).filter(([n]) => n !== 'none')),
  };
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, 'records-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
  if (DRY) return;
  const json = JSON.stringify(data);
  fs.writeFileSync(OUT, json);
  fs.writeFileSync(GEN, recordsModule(outside));
  console.log(`Wrote ${OUT}: ${before} -> ${json.length} bytes. Now run node scripts/split-map.mjs.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
