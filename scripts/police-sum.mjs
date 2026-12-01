// 24 scripted chases on South Beach with traffic (heat 1 to 4, seeds 1 to 6), in node,
// about 80 s: first contact, share of time a cruiser is within 60 m, cars still over
// 8 s, police cars on the drawn sidewalk, median, off the road or across a curb (as
// scripts/seen/c3.mjs: away from the player and near), overlapping. A quick read
// before the browser proof (seen c3).
// Run: node scripts/police-sum.mjs [--where] [--levels=1,2] [--seeds=1,2]
import { runChase } from '../test/policechase.js';
const arg = (k, d) => {
  const a = process.argv.find((s) => s.startsWith(`--${k}=`));
  return a ? a.split('=')[1].split(',').map(Number) : d;
};
const seeds = arg('seeds', [1, 2, 3, 4, 5, 6]), levels = arg('levels', [1, 2, 3, 4]);
const where = process.argv.includes('--where');
let line = '';
const tot = { over25: 0, still8: 0, off: 0, ov: 0, n: 0, stillMax: 0, sidewalk: 0, median: 0, offRoad: 0, curb: 0, near: 0 };
for (const level of levels) {
  let fw = 0, sm = 0, sw = 1, st = 0, stw = 0;
  for (const seed of seeds) {
    const r = runChase({ region: 'south-beach', level, seed, seconds: 180, traffic: true });
    fw = Math.max(fw, r.first); sm += r.share; sw = Math.min(sw, r.share); if (r.stillMax > 8) st++; stw = Math.max(stw, r.stillMax);
    tot.off += r.off; tot.ov += r.overlap; tot.n++; if (r.first >= 25) tot.over25++;
    for (const k of ['sidewalk', 'median', 'offRoad', 'curb', 'near']) tot[k] += r[k];
    if (where) {
      console.log(`L${level} s${seed} share ${r.share} first ${r.first} still ${r.stillMax}`);
      for (const b of r.badAt) console.log('  ', JSON.stringify(b));
      for (const o of r.overlapAt) console.log('   overlap', JSON.stringify(o));
      for (const o of r.stillAt) console.log('   still', JSON.stringify(o));
    }
  }
  tot.still8 += st; tot.stillMax = Math.max(tot.stillMax, stw);
  line += `L${level}: firstWorst ${fw} share mean ${(sm / seeds.length).toFixed(2)} worst ${sw} still>8 ${st}/${seeds.length} worst ${stw}\n`;
}
console.log(line + `TOTAL first>=25: ${tot.over25}/${tot.n}  still>8: ${tot.still8}/${tot.n} (worst ${tot.stillMax})  off(center, any) ${tot.off}  overlap ${tot.ov}\n` +
  `away: sidewalk ${tot.sidewalk} median ${tot.median} off ${tot.offRoad} curb ${tot.curb}  near: ${tot.near}`);
