// Promote Craft Lab winners into the game (LAB_CRAFT and src/render/models).
// A person's decision for the repository; the live preview and gameplay lab
// use --trial <copy> to promote into an isolated copy instead.
//   node scripts/craft-lab/promote.mjs [--trial DIR] (--all | id ...)
import { readFileSync as read, writeFileSync as write, copyFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

// Promotion rule (D, 2026-12-14): a generated asset replaces its production
// model only after a side-by-side gameplay comparison shows a visible
// improvement. Automated geometry checks alone are not enough. Production
// promotion (no --trial) therefore requires --approved <comparison image>.
const args = process.argv.slice(2);
const ap = args.indexOf('--approved');
if (!args.includes('--trial') && (ap < 0 || !existsSync(args[ap + 1]))) throw new Error('Production promotion needs --approved <comparison image showing a visible improvement>');
const t = args.indexOf('--trial');
const dest = t >= 0 ? resolve(args[t + 1]) : resolve('.');
const rows = JSON.parse(read('build/craft-lab/summary.json'));
const want = args.includes('--all') ? rows.map((r) => r.id) : args.filter((a, i) => !a.startsWith('--') && i !== t + 1 && i !== ap + 1);
const lines = [];
for (const r of rows) {
  // Only designs that replace a game craft are wired in; scenery designs stay lab previews.
  if (!want.includes(r.id) || !r.best || !r.spec) continue;
  const file = 'craft-' + r.id + '.gen.js';
  copyFileSync(join(r.best.dir, 'model.gen.js'), join(dest, 'src/render/models', file));
  lines.push(`  ${JSON.stringify(r.id)}: { kind: ${JSON.stringify(r.kind)}, label: ${JSON.stringify(r.label)}, spec: ${JSON.stringify(r.spec)}, load: () => import('./models/${file}') },`);
}
const src = read(join(dest, 'src/render/labcraft.js'), 'utf8').replace(/export const LAB_CRAFT = \{[\s\S]*?\};/, 'export const LAB_CRAFT = {\n' + lines.join('\n') + '\n};');
write(join(dest, 'src/render/labcraft.js'), src);
// Every shipped asset file needs a license row (test/asset-licenses.test.js).
const lic = join(dest, 'docs/ASSET_LICENSES.md');
let doc = read(lic, 'utf8');
const day = new Date().toISOString().slice(0, 10);
for (const r of rows) {
  const f = 'src/render/models/craft-' + r.id + '.gen.js';
  if (!want.includes(r.id) || !r.best || !r.spec || doc.includes('| ' + f + ' |')) continue;
  const row = `| ${f} | ${r.label} ${r.kind} shell | scripts/craft-lab/crafts.json (${r.id}) | Palmjacked team | Original | ${day} |`;
  doc = doc.replace(/(\| src\/render\/models\/[^\n]*\n)(?!\| src\/render\/models\/)/, (m) => m + row + '\n');
}
write(lic, doc);
console.log('Craft Lab promoted ' + lines.length + (t >= 0 ? ' into ' + dest : ''));
