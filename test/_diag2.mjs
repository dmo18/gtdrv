import { runChase } from './policechase.js';
const [level, seed, secs, every] = process.argv.slice(2).map(Number);
const trace = new Map(); trace.keep = 100000;
const r = runChase({ region: 'south-beach', level, seed, seconds: secs || 40, traffic: true, trace });
console.log(JSON.stringify({ ...r, offAt: undefined, overlapAt: undefined }));
let i = 0;
for (const [v, T] of trace) { if (!Array.isArray(T)) continue; console.log('--- unit', i++); for (let k = 0; k < T.length; k += (every || 6)) console.log(T[k].slice(0, 230)); }
