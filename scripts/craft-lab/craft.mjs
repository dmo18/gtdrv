// Craft Lab: boats, aircraft and bikes from scripts/craft-lab/crafts.json,
// with no AI step. For each design: the target box from the game craft it
// replaces (donor.mjs; scenery designs give dims), three variants (paint and
// proportion offsets from a hash of the ID), the Python generator with its QA
// gate and automatic fit, score ranking, packing (pack-model.mjs) and a cache
// keyed by the generator, preset and box. Writes build/craft-lab/<id>/ and
// build/craft-lab/summary.json.
//   node scripts/craft-lab/craft.mjs [id ...]      (no IDs: every design)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync as read, writeFileSync as write, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { packParts } from '../pack-model.mjs';
import { donorBox } from './donor.mjs';

const designs = JSON.parse(read('scripts/craft-lab/crafts.json'));
const gen = read('scripts/craft-lab/craft.py');
const root = resolve('build/craft-lab');
const PAINTS = [[0.1, 0.76, 0.75], [1, 0.37, 0.36], [1, 0.54, 0.17], [1, 0.82, 0.25], [0.36, 0.16, 0.53], [0.95, 0.95, 0.93]];

export async function buildCraft(id) {
  const d = designs[id];
  const box = d.spec ? (await donorBox(d.spec)).box : null;
  const dims = box ? [box[1][0] - box[0][0], box[1][2] - box[0][2], box[1][1] - box[0][1]] : d.dims;
  const seed = createHash('sha256').update(id).digest();
  const tried = [];
  for (let i = 0; i < 3; i++) {
    const paint = (d.paints || PAINTS)[(seed[0] + i) % (d.paints || PAINTS).length];
    const shape = { ...(d.shape || {}), sheer: 0.05 + 0.03 * i };
    const preset = { ...d, id, category: d.template, dims, shape, accent: PAINTS[(seed[1] + i) % PAINTS.length], paint };
    const hash = createHash('sha256').update(gen).update(JSON.stringify(preset)).digest('hex').slice(0, 16);
    const dir = join(root, id, hash);
    mkdirSync(dir, { recursive: true });
    write(join(dir, 'preset.json'), JSON.stringify(preset));
    const cached = existsSync(join(dir, 'model.gen.js'));
    if (!cached) {
      try {
        execFileSync(process.env.PYTHON || 'python3', ['scripts/craft-lab/craft.py', dir, join(dir, 'preset.json')], { stdio: 'pipe' });
      } catch (e) {
        tried.push({ i, error: String(e.stderr || e.message).trim().split('\n').pop() });
        continue;
      }
      const model = JSON.parse(read(join(dir, 'candidate.json')));
      // Body paint carries the variant colour; the game tints class 0 with the craft's own paint.
      const { head, bytes } = packParts(model);
      write(join(dir, 'model.gen.js'), 'export const HEAD=' + JSON.stringify(head) + ";export const DATA='" + Buffer.from(bytes).toString('base64') + "';\n");
    }
    const qa = JSON.parse(read(join(dir, 'qa.json')));
    const gz = gzipSync(read(join(dir, 'model.gen.js'))).length;
    tried.push({ i, dir, hash, cached, score: qa.score, triangles: qa.triangles, gzip: gz, fit: qa.fit, paint });
  }
  const ok = tried.filter((t) => t.dir && t.gzip < 120000).sort((a, b) => b.score - a.score || a.triangles - b.triangles);
  const best = ok[0] || null;
  const row = { id, label: d.label, family: d.family, template: d.template, spec: d.spec || null, kind: d.kind, box, best, variants: tried.length, passed: ok.length };
  write(join(root, id, 'selected.json'), JSON.stringify(row, null, 1));
  return row;
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(designs);
  const rows = [];
  for (const id of ids) {
    const r = await buildCraft(id);
    rows.push(r);
    console.log(`${id}: ${r.best ? `${r.passed}/3 passed, best score ${r.best.score}, ${r.best.triangles} tris, ${(r.best.gzip / 1024).toFixed(1)} KB${r.best.cached ? ' (cached)' : ''}` : 'FAILED'}`);
  }
  if (process.argv.slice(2).length === 0) write(join(root, 'summary.json'), JSON.stringify(rows, null, 1));
  process.exit(rows.every((r) => r.best) ? 0 : 1);
}
