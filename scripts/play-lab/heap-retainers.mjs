// Where the heap grew: every object in the later snapshot whose id was not
// in the earlier one (V8 keeps ids stable within one page), attributed to
// its shortest retaining path from the GC roots (weak edges skipped). The
// new bytes are summed per path prefix, so the tree shows which owner
// (window.__rw.<system>.<field>...) holds the growth, not only which class.
// usage: node --max-old-space-size=6144 scripts/play-lab/heap-retainers.mjs <dir> [before=600] [after=3000]
// writes <dir>/heap-retainers.json and prints the top prefixes.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'heap-results';
const beforeAt = process.argv[3] || '600', afterAt = process.argv[4] || '3000';
const MAX_DEPTH = 14;

function load(at) {
  const data = JSON.parse(readFileSync(join(dir, `heap-${at}.heapsnapshot`), 'utf8'));
  const m = data.snapshot.meta;
  return { data, nf: m.node_fields.length, ef: m.edge_fields.length, m };
}

function idsOf(snap) {
  const { data, nf, m } = snap;
  const idI = m.node_fields.indexOf('id');
  const ids = new Set();
  for (let i = 0; i < data.nodes.length; i += nf) ids.add(data.nodes[i + idI]);
  return ids;
}

const old = idsOf(load(beforeAt));
const snap = load(afterAt);
const { data, nf, ef, m } = snap;
const N = data.nodes, E = data.edges, S = data.strings;
const F = m.node_fields, EF = m.edge_fields;
const tI = F.indexOf('type'), nI = F.indexOf('name'), idI = F.indexOf('id'), szI = F.indexOf('self_size'), ecI = F.indexOf('edge_count');
const etI = EF.indexOf('type'), enI = EF.indexOf('name_or_index'), toI = EF.indexOf('to_node');
const nodeTypes = m.node_types[tI], edgeTypes = m.edge_types[etI];
const count = N.length / nf;
const first = new Uint32Array(count + 1);
for (let i = 0, e = 0; i < count; i++) { first[i] = e; e += N[i * nf + ecI] * ef; }
first[count] = E.length;

const weak = edgeTypes.indexOf('weak'), shortcut = edgeTypes.indexOf('shortcut');
const elementT = edgeTypes.indexOf('element'), hiddenT = edgeTypes.indexOf('hidden');
const parent = new Int32Array(count).fill(-1), parentEdge = new Int32Array(count).fill(-1);
// Paths start at the page's global (Window in Chrome, the global object in
// node) when one exists, as DevTools does, so the owner reads as a
// property chain; whatever only the engine holds is reached from the roots after.
const queue = new Uint32Array(count);
let qh = 0, qt = 0;
for (let n = 1; n < count; n++) {
  const name = S[N[n * nf + nI]];
  if (nodeTypes[N[n * nf + tI]] === 'object' && (/^Window( |$)/.test(name) || name === 'global')) { parent[n] = 0; queue[qt++] = n; }
}
parent[0] = 0;
queue[qt++] = 0;
while (qh < qt) {
  const n = queue[qh++];
  for (let e = first[n]; e < first[n + 1]; e += ef) {
    const t = E[e + etI];
    if (t === weak || t === shortcut) continue;
    const to = E[e + toI] / nf;
    if (parent[to] !== -1) continue;
    parent[to] = n;
    parentEdge[to] = e;
    queue[qt++] = to;
  }
}

const label = (n) => {
  const t = nodeTypes[N[n * nf + tI]];
  const name = S[N[n * nf + nI]];
  if (t === 'object' || t === 'closure' || t === 'native') return (name || t).slice(0, 40);
  return '(' + t + ')';
};
const edgeName = (e) => {
  const t = E[e + etI];
  if (t === elementT || t === hiddenT) return '[]';
  return String(S[E[e + enI]]).slice(0, 40);
};

const tree = new Map(); // prefix -> { bytes, count }
let newBytes = 0, newCount = 0, unreached = 0;
const hops = [];
for (let n = 1; n < count; n++) {
  if (old.has(N[n * nf + idI])) continue;
  const size = N[n * nf + szI];
  newBytes += size;
  newCount++;
  if (parent[n] === -1) { unreached += size; continue; }
  hops.length = 0;
  for (let c = n; c !== 0 && hops.length < 64; c = parent[c]) { hops.push(c); if (parent[c] === 0 && parentEdge[c] < 0) break; }
  hops.reverse();
  let key = '';
  for (let d = 0; d < hops.length && d < MAX_DEPTH; d++) {
    const c = hops[d];
    key += d === 0 && parentEdge[c] < 0 ? label(c) : (d ? ' > ' : '') + label(parent[c]) + '.' + edgeName(parentEdge[c]);
    let row = tree.get(key);
    if (!row) tree.set(key, (row = { bytes: 0, count: 0, depth: d + 1 }));
    row.bytes += size;
    row.count++;
  }
}

// Report the deepest prefixes that still hold at least 2% of the new bytes
// (a prefix whose single child holds nearly all of it is folded into the child).
const floor = Math.max(1, newBytes * 0.02);
const rows = [...tree.entries()].filter(([, r]) => r.bytes >= floor).map(([path, r]) => ({ path, ...r }));
const keep = rows.filter((r) => !rows.some((c) => c.depth === r.depth + 1 && c.path.startsWith(r.path + ' > ') && c.bytes >= r.bytes * 0.9));
keep.sort((a, b) => b.bytes - a.bytes);
const result = { before: +beforeAt, after: +afterAt, newObjects: newCount, newBytes, unreachedBytes: unreached, top: keep.slice(0, 40) };
writeFileSync(join(dir, 'heap-retainers.json'), JSON.stringify(result, null, 2) + '\n');
console.log(`new since ${beforeAt}: ${newCount} objects, ${newBytes} bytes (${unreached} unreached)`);
for (const r of result.top.slice(0, 25)) console.log(`${String(r.bytes).padStart(10)} ${String(r.count).padStart(7)}  ${r.path}`);
