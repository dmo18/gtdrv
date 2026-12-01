globalThis.__PD = true;
import { runChase } from './policechase.js';
const [level, seed, secs] = process.argv.slice(2).map(Number);
const trace = new Map(); trace.keep = 700; trace.longAt = 100;
const r = runChase({ region: 'south-beach', level, seed, seconds: secs || 180, traffic: true, trace });
console.log(JSON.stringify({ ...r, overlapAt: undefined }));
const cut = (l) => l.replace(/ e(\d+) L.* w[\d.]+/, ' e$1');
if (trace.still) { console.log('--- first still > 8 s'); for (let k = 0; k < trace.still.length; k += 12) console.log(cut(trace.still[k])); }
if (trace.long) { console.log('--- long still'); for (let k = Math.max(0, trace.long.length - 150); k < trace.long.length; k += 12) console.log(cut(trace.long[k])); }
