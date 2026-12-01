import { runChase } from './policechase.js';
const traffic = process.argv[2] !== 'no';
for (const level of [1, 2, 3, 4]) for (const seed of [1, 2]) {
  const t0 = Date.now();
  const r = runChase({ region: 'south-beach', level, seed, seconds: 180, traffic });
  console.log(`L${level} s${seed} first ${r.first} share ${r.share} units ${r.units} still ${r.stillMax} stuck ${r.stuck} left ${r.left} off ${r.off} overlap ${r.overlap} km ${r.km} (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
}
