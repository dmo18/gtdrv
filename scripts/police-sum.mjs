// 24 scripted chases on South Beach with traffic (heat 1 to 4, seeds 1 to 6), in node,
// about 60 s: first contact, share of time a cruiser is within 60 m, cars still over
// 8 s, off the roadway, overlapping. A quick read before the browser proof (seen c3).
// Run: node scripts/police-sum.mjs
import { runChase } from '../test/policechase.js';
const seeds = [1, 2, 3, 4, 5, 6];
let line = '';
const tot = { first: 0, over25: 0, still8: 0, off: 0, ov: 0, n: 0, stillMax: 0 };
for (const level of [1, 2, 3, 4]) {
  let fw = 0, sm = 0, sw = 1, st = 0, stw = 0;
  for (const seed of seeds) {
    const r = runChase({ region: 'south-beach', level, seed, seconds: 180, traffic: true });
    fw = Math.max(fw, r.first); sm += r.share; sw = Math.min(sw, r.share); if (r.stillMax > 8) st++; stw = Math.max(stw, r.stillMax);
    tot.off += r.off; tot.ov += r.overlap; tot.n++; if (r.first >= 25) tot.over25++;
  }
  tot.still8 += st; tot.stillMax = Math.max(tot.stillMax, stw);
  line += `L${level}: firstWorst ${fw} share mean ${(sm / seeds.length).toFixed(2)} worst ${sw} still>8 ${st}/6 worst ${stw}\n`;
}
console.log(line + `TOTAL first>=25: ${tot.over25}/24  still>8: ${tot.still8}/24 (worst ${tot.stillMax})  off ${tot.off}  overlap ${tot.ov}`);
