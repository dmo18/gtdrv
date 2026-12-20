// Level identity audit (src/render/levelcheck.js) over every car model:
// the near, medium and distant level each against the full model.
// node scripts/lod-audit/audit.mjs [--json out.json] [--check] [id ...]
// --check: exit 1 when a level passes LEVEL_LIMITS (holes, inside showing).
import { writeFileSync } from 'node:fs';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';
import { createVehicle } from '../../src/entities/vehicle.js';
import { createVehicleMesh, updateVehicleMesh, setHeroDetail, labEntry, modelKey } from '../../src/render/vehiclemesh.js';
import { loadAuthored, hasAuthored, authoredParts } from '../../src/render/authored.js';
import { wheelLayout, isFleetModel } from '../../src/render/carbody.js';
import { compareLevels, mergeParts, LEVEL_LIMITS } from '../../src/render/levelcheck.js';

const args = process.argv.slice(2);
const ji = args.indexOf('--json');
const jsonOut = ji >= 0 ? args.splice(ji, 2)[1] : null;
const ci = args.indexOf('--check'), check = ci >= 0;
if (check) args.splice(ci, 1);
const fails = [];
const part = (g, extra) => g && g.index ? { position: g.attributes.position.array, cls: g.attributes.aCls ? g.attributes.aCls.array : new Float32Array(g.attributes.position.count), index: g.index.array, ...extra } : null;
const seen = new Set(), rows = [];
const ids = args.length ? args : Object.keys(VEHICLE_SPECS);
for (const id of ids) {
  const spec = VEHICLE_SPECS[id];
  if (!spec || spec.body === 'bike' || !isFleetModel(spec)) continue;
  const key = modelKey(spec);
  if (seen.has(key)) continue;
  seen.add(key);
  const lab = hasAuthored(key);
  if (lab) await loadAuthored(key);
  setHeroDetail(true);
  const v = createVehicle(id, 0, 0, 0);
  const m = createVehicleMesh(v.spec, v.color);
  updateVehicleMesh(m, v, 1, 0);
  const ud = m.userData;
  const { ax, az, wr } = wheelLayout(spec);
  const at = [{ x: ax, y: wr, z: az }, { x: -ax, y: wr, z: az }, { x: ax, y: wr, z: -az, flip: true }, { x: -ax, y: wr, z: -az, flip: true }];
  const full = lab ? authoredParts(key) : null;
  const L = lab ? labEntry(spec) : null;
  const ref = full
    ? mergeParts([part(full.body), part(full.glass), part(full.lamps, { lamps: true }), part(full.wheel, { at })])
    : mergeParts([part(ud.body.geometry), part(ud.glass.geometry), part(ud.lamps.geometry, { lamps: true }), part(ud.wheels[0].geometry, { at })].filter(Boolean));
  const levels = { mid: part(ud.bodyMid.geometry), far: part(ud.far.geometry) };
  if (L) {
    // The near level's see-through glass is its own mesh (0.58.51): its
    // panes, not the contact shadow (class 9) on the ground.
    const g = part(L.glass), keep = [];
    for (let t = 0; t < g.index.length; t += 3) if (g.cls[g.index[t]] < 8.5) keep.push(g.index[t], g.index[t + 1], g.index[t + 2]);
    levels.near = mergeParts([part(L.near), { ...g, index: Uint32Array.from(keep) }, part(full.lamps, { lamps: true }), part(L.wheel, { at })]);
    levels.low = part(L.low);
  }
  const size = spec.length / 2 + 0.6;
  const row = { id, key, lab, tris: {}, levels: {} };
  for (const [n, g] of Object.entries(levels)) {
    if (!g) continue;
    row.tris[n] = g.index.length / 3;
    row.levels[n] = compareLevels(ref, g, size);
  }
  rows.push(row);
  const f = (x) => (x * 100).toFixed(1).padStart(5);
  for (const [n, r] of Object.entries(row.levels)) if (r.holes > LEVEL_LIMITS[n][0] || r.deep > LEVEL_LIMITS[n][1]) fails.push(`${key} ${n}`);
  for (const [n, r] of Object.entries(row.levels)) console.log(`${key.padEnd(16)} ${lab ? 'lab ' : 'proc'} ${n.padEnd(4)} tris ${String(row.tris[n]).padStart(5)} holes ${f(r.holes)}% deep ${f(r.deep)}% glass ${f(r.glass)}% extra ${f(r.extra)}% worst ${r.worst.view}`);
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
console.log(fails.length ? `FAIL ${fails.length} levels over the limits: ${fails.join(', ')}` : `PASS ${rows.length} models, every level inside the limits`);
if (check && fails.length) process.exitCode = 1;
