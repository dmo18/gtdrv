// Craft Lab V6 build: designs/<id>.mjs -> build/craft-lab-v6/models/craft-<id>.gen.js
// plus a QA report. Each design exports { spec, kind, label, make(box) },
// where box is the donor craft's static box (scripts/craft-lab/donor.mjs):
// the game scales the shell into that box (render/craftmodels.js graftCraft).
//   node scripts/craft-lab-v6/build.mjs [id ...]   (no IDs: every design)
import { readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { gzipSync } from 'node:zlib';
import { packParts } from '../pack-model.mjs';
import { donorBox } from '../craft-lab/donor.mjs';
import { qa } from './kit.mjs';

const dir = resolve('scripts/craft-lab-v6/designs');
export const allDesigns = () => readdirSync(dir).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4));

export async function buildCraft(id, out = resolve('build/craft-lab-v6/models')) {
  const d = (await import(pathToFileURL(join(dir, id + '.mjs')).href)).default;
  const { box } = await donorBox(d.spec);
  const model = d.make(box);
  const q = qa(model);
  const { head, bytes } = packParts(model);
  const src = 'export const HEAD=' + JSON.stringify(head) + ";export const DATA='" + Buffer.from(bytes).toString('base64') + "';\n";
  mkdirSync(out, { recursive: true });
  const file = join(out, 'craft-' + id + '.gen.js');
  writeFileSync(file, src);
  const donor = box[1].map((v, k) => +(v - box[0][k]).toFixed(3));
  const fit = q.size.map((v, k) => +(donor[k] / v).toFixed(3));
  const fail = [];
  if (q.bad) fail.push(q.bad + ' bad numbers or normals');
  if (Math.abs(q.zMean) > 0.02) fail.push('not symmetric (z mean ' + q.zMean + ')');
  if (fit.some((s) => s < 0.85 || s > 1.15)) fail.push('shell box differs from the donor box by more than 15% (scale ' + fit.join(' x ') + ')');
  const wheel = model.wheel ? model.wheel.cls.length / 3 : 0;
  return { id, spec: d.spec, kind: d.kind, label: d.label, file, triangles: q.triangles - wheel, wheelTriangles: wheel, gzip: gzipSync(src).length, size: q.size, donor, fit, fail };
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const ids = process.argv.slice(2).length ? process.argv.slice(2) : allDesigns();
  const rows = [];
  for (const id of ids) {
    const r = await buildCraft(id);
    rows.push(r);
    console.log(`${id} (${r.spec}): ${r.triangles} tris${r.wheelTriangles ? ' + wheel ' + r.wheelTriangles : ''}, ${(r.gzip / 1024).toFixed(1)} KB gzip, scale ${r.fit.join(' x ')}${r.fail.length ? ' FAIL: ' + r.fail.join('; ') : ''}`);
  }
  writeFileSync(resolve('build/craft-lab-v6/report.json'), JSON.stringify(rows, null, 1));
  process.exit(rows.every((r) => !r.fail.length) ? 0 : 1);
}
