// Dev-time tool (docs/REAL_BUILDINGS.md): fetches the public property
// records of the South Beach map box from Miami-Dade County's GIS service,
// so every building can take the real one's use (hotel, condominium, shop,
// house ...), year built and floor count. Never imported by src/, never run
// at runtime. Run by the `Real buildings` workflow, or by hand:
//
//     node scripts/real-buildings/fetch-records.mjs
//
// Privacy: only the fields named in FIELDS are requested. Owner names,
// mailing addresses, site addresses, folio numbers and values are never
// asked for, never cached and never written to the map file.
//
// Output (git ignored): build/real-buildings/parcels.ndjson, one parcel
// outline a line ({ u, y, f, n, a, p: [x, z, ...] in map meters }), and
// build/real-buildings/units.ndjson, one property record point a line
// ({ u, y, f, n, a, x, z }): a condominium is one outline with no use of
// its own and one point per unit.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
export const CACHE = path.join(ROOT, 'build', 'real-buildings');
const UA = 'map-build-tool/0.1 (dev tool)';
const SERVICE = 'https://gisweb.miamidade.gov/arcgis/rest/services/MD_LandInformation/MapServer';
const PARCELS = 26, POINTS = 24;
// Miami Beach as the map holds it: the beach region's crop (the bay islands,
// Fisher Island and Virginia Key too) and its north strip, with a margin.
export const BOX = { s: 25.744, n: 25.827, w: -80.168, e: -80.115 };
const FIELDS = ['DOR_CODE_CUR', 'YEAR_BUILT', 'FLOOR_COUNT', 'UNIT_COUNT', 'BUILDING_ACTUAL_AREA'];
const PAGE = 1000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The projection of scripts/fetch-map.mjs (docs/MAP.md "Area and projection").
const lat0 = 25.78, lon0 = -80.18, R = 6371008.8;
const kx = (Math.PI / 180) * R * Math.cos((lat0 * Math.PI) / 180), kz = (Math.PI / 180) * R;
export const proj = (lon, lat) => [Math.round((lon - lon0) * kx * 10) / 10, Math.round(-(lat - lat0) * kz * 10) / 10];

async function page(layer, offset, geometry) {
  const q = new URLSearchParams({
    where: '1=1',
    geometry: [BOX.w, BOX.s, BOX.e, BOX.n].join(','),
    geometryType: 'esriGeometryEnvelope',
    inSR: '4326',
    spatialRel: 'esriSpatialRelIntersects',
    outFields: FIELDS.join(','),
    returnGeometry: 'true',
    outSR: '4326',
    orderByFields: 'OBJECTID',
    resultOffset: String(offset),
    resultRecordCount: String(PAGE),
    f: 'json',
  });
  if (geometry === 'polygon') q.set('geometryPrecision', '6');
  const url = `${SERVICE}/${layer}/query?${q}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': UA } });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const j = await res.json();
      if (j.error) throw new Error(j.error.message || 'service error');
      return j;
    } catch (e) {
      // (The county's server can be away for a few minutes: 3 minutes of waits in all.)
      if (attempt >= 7) throw e;
      await sleep(Math.min(60000, 4000 * 2 ** (attempt - 1)));
    }
  }
}

const rec = (a) => ({
  u: String(a.DOR_CODE_CUR || '').trim(),
  y: a.YEAR_BUILT | 0,
  f: a.FLOOR_COUNT | 0,
  n: a.UNIT_COUNT | 0,
  a: Math.round(a.BUILDING_ACTUAL_AREA || 0),
});

async function all(layer, geometry, each) {
  let n = 0;
  for (let offset = 0; ; offset += PAGE) {
    const j = await page(layer, offset, geometry);
    const fs_ = j.features || [];
    for (const f of fs_) if (f.geometry) { each(f); n++; }
    if (fs_.length < PAGE && !j.exceededTransferLimit) break;
    if (!fs_.length) break;
    await sleep(1000);
  }
  return n;
}

async function main() {
  fs.mkdirSync(CACHE, { recursive: true });
  const parcels = fs.createWriteStream(path.join(CACHE, 'parcels.ndjson.part'));
  const np = await all(PARCELS, 'polygon', (f) => {
    // The outer ring only (the largest): a parcel with a hole is rare and
    // a building in the hole would still be the parcel's.
    let best = null, bestN = 0;
    for (const ring of f.geometry.rings || []) if (ring.length > bestN) { best = ring; bestN = ring.length; }
    if (!best || bestN < 4) return;
    const p = [];
    for (const [lon, lat] of best) { const q = proj(lon, lat); p.push(q[0], q[1]); }
    parcels.write(JSON.stringify({ ...rec(f.attributes), p }) + '\n');
  });
  await new Promise((r) => parcels.end(r));
  const units = fs.createWriteStream(path.join(CACHE, 'units.ndjson.part'));
  const nu = await all(POINTS, 'point', (f) => {
    const [x, z] = proj(f.geometry.x, f.geometry.y);
    units.write(JSON.stringify({ ...rec(f.attributes), x, z }) + '\n');
  });
  await new Promise((r) => units.end(r));
  // (Only a whole answer replaces the last good copy.)
  for (const f of ['parcels.ndjson', 'units.ndjson']) fs.renameSync(path.join(CACHE, f + '.part'), path.join(CACHE, f));
  console.log(`property records: ${np} parcel outlines, ${nu} record points`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
