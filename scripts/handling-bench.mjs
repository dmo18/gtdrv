// The road-car bench, before / after (test/realbench.js): prints the
// scenario table for Arcade (the old player car) and Real (the road
// model), or for an older vehicle.js given as the first argument.
//   node scripts/handling-bench.mjs [old/vehicle.js] [car ...]
import * as V from '../src/entities/vehicle.js';
import { bench, formatBench, BENCH_CARS } from '../test/realbench.js';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';

const args = process.argv.slice(2);
const old = args[0] && args[0].endsWith('.js') ? args.shift() : null;
const cars = args.length ? args : BENCH_CARS;
const run = (mod, mode) => { mod.setHandlingMode(mode); mod.setHandlingPreset('standard'); return cars.map((id) => bench(mod, id)); };
if (old) {
  const O = await import(pathToFileURL(resolve(old)).href);
  console.log(`BEFORE ${old} (Arcade)\n${formatBench(run(O, 'arcade'))}\n`);
} else console.log(`BEFORE: Arcade\n${formatBench(run(V, 'arcade'))}\n`);
console.log(`AFTER: Real\n${formatBench(run(V, 'real'))}`);
V.setHandlingMode('arcade');
