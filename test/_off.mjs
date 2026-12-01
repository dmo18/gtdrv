import { runChase } from './policechase.js';
const off = [], ov = [];
for (const level of [1, 2, 3, 4]) for (const seed of [1, 2, 3, 4, 5, 6]) {
  const r = runChase({ region: 'south-beach', level, seed, seconds: 180, traffic: true });
  for (const o of r.offAt) off.push(`L${level}s${seed} (${o[0]},${o[1]}) surf${o[2]} ${o[3]} D${o[4]} age${o[5]} st${o[6]} ${String(o[7]).replace(/ L\d+/, '').slice(0, 90)}`);
  for (const o of r.overlapAt) ov.push(`L${level}s${seed} (${o[0]},${o[1]}) ${o[2]} vs ${o[3]}${o[8] ? ':' + o[8] : ''} D${o[4]} age${o[5]} sp${o[6]} osp${o[7]}`);
}
console.log(off.join('\n')); console.log('---'); console.log(ov.join('\n'));
