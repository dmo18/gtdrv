// Level consistency audit (owner directive section 10): does each car stay
// the same car as it changes distance level? For every fleet model, each
// level against the full model and each swap the player sees (Normal: near
// to mid to far; Low: near to low to far), measured from 13 views by
// levelcheck.js levelConsistency: outline change, position jump, paint color
// change and parts moving (windows, lamps, wheels). Report only (no limits
// yet): this is the baseline the limits will be set from.
// usage: node scripts/lod-audit/consistency.mjs [--json out.json] [--md out.md] [key ...]
import { writeFileSync } from 'node:fs';
import { VEHICLE_SPECS } from '../../src/entities/vehicle.js';
import { labEntry, modelKey } from '../../src/render/vehiclemesh.js';
import { loadAuthored, hasAuthored, authoredParts } from '../../src/render/authored.js';
import { wheelLayout, isFleetModel } from '../../src/render/carbody.js';
import { levelConsistency, mergeParts } from '../../src/render/levelcheck.js';

const args = process.argv.slice(2);
const opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args.splice(i, 2)[1] : null; };
const jsonOut = opt('--json'), mdOut = opt('--md');
const part = (g, extra) => ({ position: g.attributes.position.array, cls: g.attributes.aCls.array, color: g.attributes.color.array, index: g.index.array, ...extra });
const PAIRS = [['full', 'near'], ['full', 'mid'], ['full', 'low'], ['full', 'far'], ['near', 'mid'], ['mid', 'far'], ['near', 'low'], ['low', 'far']];
const rows = [], seen = new Set();
for (const [id, spec] of Object.entries(VEHICLE_SPECS)) {
  if (spec.body === 'bike' || !isFleetModel(spec)) continue;
  const key = modelKey(spec);
  if (seen.has(key) || !hasAuthored(key) || (args.length && !args.includes(key))) continue;
  seen.add(key);
  await loadAuthored(key);
  const full = authoredParts(key), L = labEntry(spec);
  if (!full || !L) continue;
  const { ax, az, wr } = wheelLayout(spec);
  const at = [{ x: ax, y: wr, z: az }, { x: -ax, y: wr, z: az }, { x: ax, y: wr, z: -az, flip: true }, { x: -ax, y: wr, z: -az, flip: true }];
  const lamps = part(full.lamps, { lamps: true });
  const M = {
    full: mergeParts([part(full.body), part(full.glass), lamps, part(full.wheel, { at })]),
    near: mergeParts([part(L.near), lamps, part(L.wheel, { at })]),
    mid: part(L.mid), low: part(L.low), far: part(L.far),
  };
  const size = spec.length / 2 + 0.6, row = { id, key, pairs: {} };
  for (const [a, b] of PAIRS) {
    const r = levelConsistency(M[a], M[b], size);
    row.pairs[`${a}>${b}`] = { silhouette: +r.silhouette.toFixed(4), shift: +r.shift.toFixed(3), paint: +r.paint.toFixed(4), parts: +r.parts.toFixed(4), worst: r.worst.view };
  }
  rows.push(row);
  console.log(key.padEnd(16), Object.entries(row.pairs).map(([p, r]) => `${p} sil ${(r.silhouette * 100).toFixed(1)}%`).join('  '));
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
if (mdOut) {
  const pct = (x) => (x * 100).toFixed(1) + '%';
  const lines = ['# Level consistency (outline change, worst view; paint change; parts moved)', '',
    '| Model | ' + PAIRS.map(([a, b]) => `${a} > ${b}`).join(' | ') + ' |', '|---|' + PAIRS.map(() => '---').join('|') + '|'];
  for (const r of rows) lines.push(`| ${r.key} | ` + PAIRS.map(([a, b]) => { const x = r.pairs[`${a}>${b}`]; return `${pct(x.silhouette)} / ${pct(x.paint)} / ${pct(x.parts)}`; }).join(' | ') + ' |');
  const worst = (p) => rows.reduce((m, r) => (r.pairs[p].silhouette > m.v ? { v: r.pairs[p].silhouette, k: r.key } : m), { v: 0, k: '' });
  lines.push('', 'Worst outline change per swap: ' + PAIRS.map(([a, b]) => { const w = worst(`${a}>${b}`); return `${a}>${b} ${w.k} ${pct(w.v)}`; }).join(', '));
  writeFileSync(mdOut, lines.join('\n') + '\n');
}
console.log(`${rows.length} models measured`);
