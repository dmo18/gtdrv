import { runChase } from './policechase.js';
const [level, seed, every] = process.argv.slice(2).map(Number);
const trace = new Map(); trace.keep = 100000;
runChase({ region: 'south-beach', level, seed, seconds: 180, traffic: process.argv[5] !== 'no', trace });
const cut = (l) => l.replace(/ L\d+ /, ' ').replace(/ lpd.*?w[\d.]+/, '').replace(/ h-?[\d.]+ s\d/, '');
let i = 0;
for (const [, T] of trace) { if (!Array.isArray(T)) continue; console.log('--- unit', i++); for (let k = 0; k < T.length; k += (every || 30)) console.log(cut(T[k]).slice(0, 200)); }
