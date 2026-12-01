import { runChase } from './policechase.js';
const [level, seed, n] = process.argv.slice(2).map(Number);
const trace = new Map(); trace.keep = 60;
runChase({ region: 'south-beach', level, seed, seconds: 180, traffic: true, trace });
const cut = (l) => l.replace(/ L\d+ /, ' ').replace(/ lpd.*?w[\d.]+/, '');
for (const T of (trace.dump || []).slice(0, n || 1)) { console.log('--- off'); for (let k = 0; k < T.length; k += 3) console.log(cut(T[k]).slice(0, 260)); }
