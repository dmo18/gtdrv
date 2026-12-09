// Dev tool (docs/MAP.md "Building looks"): how much of the real map's
// look the OSM data holds in four areas, and what the game builds from it
// for a few well-known buildings (data, not pictures).
//
//     node scripts/building-looks.mjs
//
// Per area: buildings, how many have a real height (OSM height or
// levels), levels, roof shape, wall and roof colour, material,
// architecture, historic, year built, building:part stacks; then what the
// build makes of them: boxes, the share drawn with the Deco or MiMo kit,
// pitched roofs. Then each named landmark: its data height, its parts'
// heights, and the build's boxes (tallest, the distinct heights = its
// steps), style and roof. Never imported by src/.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createMiamiCity } from '../src/world/miami.js';
import { lookOf } from '../src/render/miamilook.js';
import { archOf, realHeight } from '../src/world/buildlook.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/world/data', f), 'utf8'));
const data = read('miami.json');

// World meters (x east, z south).
const AREAS = [
  { id: 'Ocean Drive (5th to 15th)', region: 'south-beach', box: [4600, -900, 5150, 650] },
  { id: 'Collins and Washington (5th to 23rd)', region: 'south-beach', box: [4380, -2080, 5300, 610] },
  { id: 'Collins at 41st Street', region: 'south-beach', box: [5250, -4100, 5950, -3300] },
  { id: 'Downtown', region: 'miami-downtown', box: [-1500, 150, -650, 1300] },
];
const LANDMARKS = ['Southeast Financial Center', 'Wells Fargo Center', 'Miami Tower', 'Four Seasons Hotel Miami', 'Panorama Tower', 'Freedom Tower at Miami Dade College', 'Met 1', 'Courts Brickell Key',
  'Continuum on South Beach I', 'Council Towers South', 'Old City Hall', 'Hotel Victor', 'Leslie Hotel', 'Tower 41', 'Cadillac Hotel & Beach Club', 'The Palms Hotel & Spa'];

const inBox = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
const partsOf = new Map();
for (const q of data.parts || []) {
  const l = partsOf.get(q.b);
  if (l) l.push(q); else partsOf.set(q.b, [q]);
}

const cities = {};
function city(region) {
  if (!cities[region]) cities[region] = createMiamiCity(read(region + '.json'), { region });
  return cities[region];
}

const pct = (n, d) => (d ? ((100 * n) / d).toFixed(1) + '%' : '-');
console.log('Tag coverage (OSM data, src/world/data/miami.json)');
for (const A of AREAS) {
  const c = { n: 0, real: 0, lv: 0, s: 0, c: 0, rc: 0, m: 0, a: 0, hi: 0, y: 0, parts: 0, partBldg: 0 };
  data.buildings.forEach((b, k) => {
    const x = b.p[0] / 10, z = b.p[1] / 10;
    if (!inBox(A.box, x, z)) return;
    const t = b.t || {};
    c.n++;
    if (!t.g) c.real++;
    for (const key of ['lv', 's', 'c', 'rc', 'm', 'a', 'hi', 'y']) if (t[key] !== undefined) c[key]++;
    const P = partsOf.get(k);
    if (P) { c.partBldg++; c.parts += P.length; }
  });
  const C = city(A.region);
  let boxes = 0, deco = 0, mimo = 0, pitched = 0, partBoxes = 0, tagged = 0;
  for (const b of C.buildings) {
    const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2;
    if (!inBox(A.box, x, z)) continue;
    boxes++;
    const L = lookOf(C, b);
    if (L && L.deco) deco++;
    if (L && L.mimo) mimo++;
    if (L && L.roofShape > 1) pitched++;
    if (b.part) partBoxes++;
    if (realHeight(b)) tagged++;
  }
  console.log(`\n${A.id}: ${c.n} buildings`);
  console.log(`  real height ${c.real} (${pct(c.real, c.n)}), levels ${c.lv}, roof shape ${c.s}, wall color ${c.c}, roof color ${c.rc}, material ${c.m}, architecture ${c.a}, historic ${c.hi}, year ${c.y}`);
  console.log(`  building:part: ${c.parts} parts on ${c.partBldg} buildings`);
  console.log(`  build (${A.region}): ${boxes} boxes, ${partBoxes} from parts, real height ${tagged}, Deco kit ${deco}, MiMo kit ${mimo}, pitched or dome roofs ${pitched}`);
}

console.log('\nLandmarks: data vs build');
for (const name of LANDMARKS) {
  const k = data.buildings.findIndex((b) => b.name === name);
  if (k < 0) { console.log(`  ${name}: not in the data`); continue; }
  const b = data.buildings[k], x = b.p[0] / 10, z = b.p[1] / 10;
  const P = partsOf.get(k) || [];
  const region = x > 1400 ? (z > 690 ? 'miami-beach' : 'south-beach') : z > 1900 ? 'miami-south' : 'miami-downtown';
  const C = city(region);
  const own = C.buildings.filter((q) => q.fp === k);
  if (!own.length) { console.log(`  ${name}: not built in ${region}`); continue; }
  const top = Math.max(...own.map((q) => q.h));
  const steps = [...new Set(own.map((q) => Math.round(q.h)))].sort((p, q) => q - p);
  const L = lookOf(C, own.reduce((p, q) => (q.h > p.h ? q : p)));
  const t = b.t || {};
  console.log(`  ${name}: data ${b.h} m${t.g ? ' (guessed)' : t.lv ? ` (${t.lv} levels)` : ''}${P.length ? `, ${P.length} parts ${P.map((q) => q.h || '-').join('/')}` : ''}` +
    ` -> build ${own.length} boxes, top ${top} m, steps ${steps.join('/')}, ${L ? L.style : own[0].style}${L && L.deco ? ' deco' : ''}${L && L.mimo ? ' mimo' : ''}${L && L.roofShape ? ' roof ' + L.roofShape : ''}, arch ${archOf(own[0])}`);
}
