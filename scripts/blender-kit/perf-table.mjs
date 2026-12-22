// Performance table for a lab candidate vs production, from what the game
// itself reported while rendering the trial shots (drawn triangles, draw
// calls, materials per view and level) plus packed model sizes. Frame time,
// load time and memory need a device run (Android Play Lab) and are listed
// as unverified here, never estimated.
//   node scripts/blender-kit/perf-table.mjs <id> <shots.json>... > perf.md
import { readFileSync, statSync, existsSync } from 'node:fs';

const [id, ...files] = process.argv.slice(2);
const rows = new Map();
for (const f of files) {
  if (!existsSync(f)) continue;
  for (const s of JSON.parse(readFileSync(f, 'utf8')).shots) {
    if (!s.tris) continue;
    const key = `${s.view} ${s.level ?? ''}`.trim();
    const r = rows.get(key) || {};
    r[s.column] = s;
    rows.set(key, r);
  }
}
const size = (p) => (existsSync(p) ? statSync(p).size : null);
const kb = (n) => (n == null ? 'n/a' : `${(n / 1024).toFixed(0)} KB`);
const pct = (a, b) => (a && b ? `${(((b - a) / a) * 100).toFixed(0)}%` : '');
const out = [`# ${id}: performance vs production`, '', '| View (level) | Prod tris | Kit tris | Change | Prod draws | Kit draws | Prod mats | Kit mats |', '|---|---|---|---|---|---|---|---|'];
for (const [key, r] of rows) {
  const p = r.production || {};
  const k = r.kit || {};
  out.push(`| ${key} | ${p.tris ?? ''} | ${k.tris ?? ''} | ${pct(p.tris, k.tris)} | ${p.draws ?? ''} | ${k.draws ?? ''} | ${(p.materials || []).length || ''} | ${(k.materials || []).length || ''} |`);
}
const ps = size(`src/render/models/${id}.gen.js`);
const ks = size(`build/blender-kit/${id}.gen.js`);
out.push('', `Packed model (base64 module): production ${kb(ps)}, candidate ${kb(ks)} ${pct(ps, ks)}`, '',
  'Unverified here (need the Android Play Lab on the shortlisted candidate): frame time, load time, memory.');
console.log(out.join('\n'));
