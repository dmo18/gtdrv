// Net growth between two heap snapshots by object shape (its first
// property names), with the bytes of each object and of the numbers it
// holds: which kind of game object grows, where heap-summary.mjs counts
// classes (all plain objects are "Object") and heap-retainers.mjs counts
// new objects (churn included). Agent 9 memory work, 0.58.
// usage: node scripts/play-lab/heap-shapes.mjs heap-results 3000 7200
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'heap-results';
function shapes(at) {
  const B = JSON.parse(readFileSync(join(dir, `heap-${at}.heapsnapshot`), 'utf8'));
  const N = B.nodes, S = B.strings, E = B.edges, m = B.snapshot.meta, NF = m.node_fields.length, EF = m.edge_fields.length;
  const tI = m.node_fields.indexOf('type'), nI = m.node_fields.indexOf('name'), ecI = m.node_fields.indexOf('edge_count'), sI = m.node_fields.indexOf('self_size');
  const etypes = m.edge_types[0], types = m.node_types[0];
  const etI = m.edge_fields.indexOf('type'), enI = m.edge_fields.indexOf('name_or_index'), toI = m.edge_fields.indexOf('to_node');
  const out = new Map();
  let e = 0;
  for (let k = 0; k < N.length / NF; k++) {
    const ec = N[k * NF + ecI], t = types[N[k * NF + tI]];
    let sz = N[k * NF + sI];
    const names = [];
    for (let q = 0; q < ec; q++, e += EF) {
      if (t !== 'object') continue;
      const et = etypes[E[e + etI]], to = E[e + toI];
      if (et === 'property') {
        const nm = S[E[e + enI]];
        if (nm !== 'map' && nm !== '__proto__' && names.length < 8) names.push(nm);
        if (types[N[to + tI]] === 'number') sz += N[to + sI];
      } else if (et === 'internal' && S[E[e + enI]] === 'elements') sz += N[to + sI];
      else if (et === 'internal' && S[E[e + enI]] === 'properties') sz += N[to + sI];
    }
    const key = t === 'object' ? `${S[N[k * NF + nI]]} {${names.join(',')}}` : `${t}: ${t === 'code' || t === 'native' ? S[N[k * NF + nI]].slice(0, 60) : ''}`;
    const r = out.get(key);
    if (r) { r[0]++; r[1] += sz; } else out.set(key, [1, sz]);
  }
  return out;
}
const at0 = process.argv[3] || 3000, at1 = process.argv[4] || 7200;
const A = shapes(at0);
global.gc && global.gc();
const B = shapes(at1);
const rows = [];
for (const [k, [c1, b1]] of B) {
  const [c0, b0] = A.get(k) || [0, 0];
  rows.push({ shape: k, count0: c0, count1: c1, bytes: b1 - b0 });
}
for (const [k, [c0, b0]] of A) if (!B.has(k)) rows.push({ shape: k, count0: c0, count1: 0, bytes: -b0 });
rows.sort((a, b) => b.bytes - a.bytes);
const net = rows.reduce((s, r) => s + r.bytes, 0);
const res = { before: +at0, after: +at1, netBytes: net, grow: rows.slice(0, 60), shrink: rows.slice(-15).reverse() };
writeFileSync(join(dir, 'heap-shapes.json'), JSON.stringify(res, null, 1));
console.log(`net ${(net / 1048576).toFixed(2)} MB, ${at0} to ${at1} s`);
for (const r of rows.slice(0, 30)) console.log(`${(r.bytes / 1024).toFixed(0).padStart(8)} KB ${String(r.count0).padStart(7)} -> ${String(r.count1).padStart(7)}  ${r.shape.slice(0, 120)}`);
