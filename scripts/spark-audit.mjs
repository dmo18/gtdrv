// Spark and fire audit (0.58 owner playtest P0: "unexplained fire in the
// middle of the starting vehicle", "sparks appear during ordinary
// driving"). The starter car is driven over South Beach by the long drive
// driver (scripts/longdrive.mjs: planned legs, lane keeping, traffic
// speeds, no boost), in fixed steps, and every step is read the way
// render/effects.js reads it:
//   spark  speed over 4 m/s and a touch or rub in the last 0.1 s
//          (effects.js scrape sparks); a spark with no solid within the
//          car's half length plus 0.5 m is a phantom (nothing to scrape);
//   fire   v.onFire or v.wrecked (effects.js hood flames);
//   smoke  health under CRASH_FEEL.smokeAt (hood smoke);
//   flame  v.boostOn (tailpipe flames; the driver never boosts).
// Fails on any phantom spark, any fire, smoke or flame, and on sparks in
// more than 1 % of the moving steps (an ordinary drive scrapes rarely).
//
//   node scripts/spark-audit.mjs [--km 6] [--seeds 1,2,3] [--spec baywood-grand] [--json out.json]
import fs from 'node:fs';
import { runLongDrive } from './longdrive.mjs';
import { buildSouthBeach } from './building-sweep.mjs';
import { STARTER_SPEC } from '../src/core/wallet.js';
import { CRASH_FEEL } from '../src/core/feelprofile.js';
import { staticTouch } from '../src/core/contact.js';

export const SPARK_SHARE_MAX = 0.01;

export function sparkAudit(W, { spec = STARTER_SPEC, seed = 1, km = 6 } = {}) {
  const r = { spec, seed, km: 0, moving: 0, sparks: 0, phantom: 0, fire: 0, smoke: 0, flame: 0, examples: [] };
  const note = (kind, car, t) => { if (r.examples.length < 12) r.examples.push({ kind, t: +t.toFixed(2), x: +car.x.toFixed(1), z: +car.z.toFixed(1), speed: +car.speed.toFixed(1), health: +(car.health || 0).toFixed(0) }); };
  const W2 = { ...W };
  const drive = runLongDrive(W2, {
    region: 'south-beach', seed, spec, km,
    onStep(step, car) {
      const now = step / 60, spd = Math.hypot(car.vx, car.vz);
      // As game.js stamps a contact after each vehicle step.
      if (car.impact > 0) staticTouch(car, now, car.impact);
      if (spd > 4) r.moving++;
      if (spd > 4 && (now - car.touchT < 0.1 || now - car.rubT < 0.1) && !car.wrecked) {
        r.sparks++;
        if (!W.collision.resolveCircle(car.x, car.z, car.spec.length / 2 + 0.5, 0.5).hit) { r.phantom++; note('phantom spark', car, now); }
      }
      if (car.onFire || car.wrecked) { r.fire++; note('fire', car, now); }
      if ((car.health || 0) / (car.spec.health || 1) < CRASH_FEEL.smokeAt) r.smoke++;
      if (car.boostOn) r.flame++;
    },
  });
  r.km = drive.km;
  r.sparkShare = r.moving ? +(r.sparks / r.moving).toFixed(4) : 0;
  r.ok = r.phantom === 0 && r.fire === 0 && r.smoke === 0 && r.flame === 0 && r.sparkShare <= SPARK_SHARE_MAX;
  return r;
}

const isMain = process.argv[1] && process.argv[1].endsWith('spark-audit.mjs');
if (isMain) {
  const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
  const W = buildSouthBeach();
  const rows = [];
  for (const seed of arg('--seeds', '1,2,3').split(',').map(Number)) {
    const r = sparkAudit(W, { spec: arg('--spec', STARTER_SPEC), seed, km: +arg('--km', 6) });
    rows.push(r);
    console.log(`${r.ok ? 'ok  ' : 'FAIL'} ${r.spec} seed ${seed}: ${r.km} km, sparks ${r.sparks} of ${r.moving} moving steps (${(r.sparkShare * 100).toFixed(2)} %), phantom ${r.phantom}, fire ${r.fire}, smoke ${r.smoke}, flame ${r.flame}`);
    for (const e of r.examples) console.log('   ', JSON.stringify(e));
  }
  const out = arg('--json', null);
  if (out) fs.writeFileSync(out, JSON.stringify(rows, null, 1));
  process.exitCode = rows.every((r) => r.ok) ? 0 : 1;
}
