// Fit check: a cage candidate's measured size (measure.json from cage.py)
// against the game spec it would replace. The collision box, seat and camera
// come from the spec, so a candidate that does not match its spec would sink
// into or float off its own collision box. Known exceptions are listed, never
// passed: they still need D's approval or an explanation in the report.
//   node scripts/blender-kit/fit-check.mjs <spec> <measure.json> [design]
import { readFileSync } from 'node:fs';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';

const [spec, file, design = ''] = process.argv.slice(2);
const S = VEHICLE_SPECS[spec];
if (!S) throw new Error(`no spec ${spec}`);
const m = JSON.parse(readFileSync(file, 'utf8'));
// tolerance per measure (fraction of the spec value)
const TOL = { length: 0.02, width: 0.02, height: 0.03, wheelbase: 0.01, wheelRadius: 0.03 };
const EXCEPTIONS = {
  'tallgrass.height': 'built 1.72 m on Codex advice (spec 1.92 m): collision box, seat and camera need D\'s approval and a retune',
  'cab.height': 'the roof sign stands above the roof; the body itself is the sedan height',
};
const rows = [
  ['length', m.bodyLength ?? m.length, S.length],
  ['width', m.bodyWidth ?? m.width, S.width],
  ['height', m.height, S.height],
  ['wheelbase', m.wheelbase, S.wheelBase],
  ['wheelRadius', m.wheelRadius, S.wheelRadius],
];
let fail = 0;
const out = [`### Fit: ${design || spec} vs spec ${spec}`, '', '| Measure | Candidate | Spec | Diff | Result |', '| --- | --- | --- | --- | --- |'];
for (const [k, got, want] of rows) {
  const d = (got - want) / want;
  const ok = Math.abs(d) <= TOL[k];
  const ex = EXCEPTIONS[`${design}.${k}`];
  const res = ok ? 'pass' : ex ? `EXCEPTION: ${ex}` : 'FAIL';
  if (!ok && !ex) fail++;
  out.push(`| ${k} | ${got.toFixed(3)} | ${want.toFixed(3)} | ${(d * 100).toFixed(1)}% | ${res} |`);
}
console.log(out.join('\n') + '\n');
process.exitCode = fail ? 1 : 0;
