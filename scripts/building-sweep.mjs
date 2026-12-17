// Building sweep, all of South Beach (0.58 owner playtest P0: "players can
// drive through buildings"). Every collision box of a building, as the game
// builds them (landmark footprints too, whose drawn shapes are the solid; the street fronts planned first, as world/sbjobs.js and the
// game do), is driven at by the starter car: each face at its middle and
// both quarter points, each corner on the diagonal, at 30 and 100 mph, and
// reversing into each face middle at 15 mph. A run fails when the car's
// middle gets more than 0.3 m inside the box it was aimed at (tunnelling
// or a push through). scripts/collision-sweep.mjs samples a few buildings
// per class at face middles only; this covers every box, corners included.
//
//   node scripts/building-sweep.mjs [--shard 0/8] [--spec baywood-grand] [--json out.json]
//
// Pure logic (no three.js, no DOM). Sharded so GitHub runs it in parallel
// (.github/workflows/drive-audit.yml); the summary job joins the shards.
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { attachExplore } from '../src/world/adventures.js';
import { planFronts } from '../src/world/sbfronts.js';
import { createVehicle, stepVehicle } from '../src/entities/vehicle.js';
import { STARTER_SPEC } from '../src/core/wallet.js';
import { buildWorld } from './collision-sweep.mjs';

const MPH = 2.23694, DT = 1 / 60, STEPS = 150, IN_MAX = 0.3;

export function buildSouthBeach() {
  const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
  attachExplore(city);
  city.fronts = planFronts(city);
  return buildWorld('south-beach', city);
}

// How far (x, z) is inside box b (<= 0: outside).
const depthIn = (b, x, z) => Math.min(x - b.x0, b.x1 - x, z - b.z0, b.z1 - z);

// The approaches to one box: [px, pz, nx, nz] (a point on the box and the outward direction).
function approaches(b) {
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, out = [];
  for (const f of [0.25, 0.5, 0.75]) {
    const x = b.x0 + (b.x1 - b.x0) * f, z = b.z0 + (b.z1 - b.z0) * f;
    out.push([x, b.z0, 0, -1, f === 0.5], [x, b.z1, 0, 1, f === 0.5], [b.x0, z, -1, 0, f === 0.5], [b.x1, z, 1, 0, f === 0.5]);
  }
  for (const x of [b.x0, b.x1]) for (const z of [b.z0, b.z1]) out.push([x, z, Math.sign(x - cx) * Math.SQRT1_2, Math.sign(z - cz) * Math.SQRT1_2, false]);
  return out;
}

const FWD = { steer: 0, throttle: 1, brake: 0 }, REV = { steer: 0, throttle: 0, brake: 1 };

// One run: the car set back from (px, pz) along n, moving at u toward it. Returns the deepest
// the car's middle got inside b, or null when the start spot is not clear.
function runOne(W, spec, b, px, pz, nx, nz, u, rev) {
  const back = 7 + u * 0.12;
  const sx = px + nx * back, sz = pz + nz * back;
  const mv = Math.atan2(-nz, -nx);
  const v = createVehicle(spec, sx, sz, rev ? mv + Math.PI : mv);
  // The start spot must be clear for the car's half length (it is set down there).
  if (W.collision.resolveCircle(sx, sz, v.spec.length / 2, 0.5).hit) return null;
  v.vx = Math.cos(mv) * u; v.vz = Math.sin(mv) * u;
  let worst = -Infinity;
  for (let k = 0; k < STEPS; k++) {
    stepVehicle(v, rev ? REV : FWD, DT, W.world);
    // A landmark's box is switched off and its drawn shape (the 'landmarks' layer) is the
    // solid: there, inside means the car's middle inside any solid.
    const d = b.off ? (W.collision.resolveCircle(v.x, v.z, 0.05, 0.5).hit ? IN_MAX + 1 : -1) : depthIn(b, v.x, v.z);
    if (d > worst) worst = d;
    if (!Number.isFinite(v.x) || !Number.isFinite(v.z)) return Infinity;
  }
  return worst;
}

export function sweepBuildings(W, { spec = STARTER_SPEC, shard = 0, shards = 1, onFail = null } = {}) {
  const boxes = W.statics.boxes.filter((b) => b.tag);
  const res = { spec, shard, shards, boxes: 0, runs: 0, blocked: 0, fails: 0, examples: [] };
  for (let i = shard; i < boxes.length; i += shards) {
    const b = boxes[i];
    res.boxes++;
    for (const [px, pz, nx, nz, mid] of approaches(b)) {
      const runs = [[30 / MPH, false], [100 / MPH, false]];
      if (mid && (nx === 0 || nz === 0)) runs.push([15 / MPH, true]);
      for (const [u, rev] of runs) {
        const d = runOne(W, spec, b, px, pz, nx, nz, u, rev);
        if (d === null) { res.blocked++; continue; }
        res.runs++;
        if (d > IN_MAX) {
          res.fails++;
          const rec = { box: [b.x0, b.z0, b.x1, b.z1].map((q) => +q.toFixed(1)), tag: b.tag, at: [+px.toFixed(1), +pz.toFixed(1)], dir: [+(-nx).toFixed(2), +(-nz).toFixed(2)], mph: Math.round(u * MPH), rev, inside: Number.isFinite(d) ? +d.toFixed(2) : 'NaN' };
          if (res.examples.length < 20) res.examples.push(rec);
          if (onFail) onFail(rec);
        }
      }
    }
  }
  return res;
}

const isMain = process.argv[1] && process.argv[1].endsWith('building-sweep.mjs');
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const [shard, shards] = arg('--shard', '0/1').split('/').map(Number);
  const t = Date.now();
  const res = sweepBuildings(buildSouthBeach(), { spec: arg('--spec', STARTER_SPEC), shard, shards });
  res.seconds = Math.round((Date.now() - t) / 1000);
  console.log(`buildings ${res.spec} shard ${shard}/${shards}: ${res.boxes} boxes, ${res.runs} runs (${res.blocked} approaches blocked), ${res.fails} through`);
  for (const e of res.examples) console.log('  THROUGH', JSON.stringify(e));
  const out = arg('--json', null);
  if (out) fs.writeFileSync(out, JSON.stringify(res, null, 1));
  process.exitCode = res.fails ? 1 : 0;
}
