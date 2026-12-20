// Promote an approved Craft Lab V6 design into the game:
//   node scripts/craft-lab-v6/promote.mjs <design> --approved <comparison image>
// CLAUDE.md promotion rule: only after a side-by-side gameplay comparison
// shows a visible improvement and D approves it. The image must exist; the
// approval is recorded in docs/VEHICLE-V6.md by the person promoting.
// Writes src/render/models/craft-<design>.gen.js and adds (or replaces) its
// spec's entry in LAB_CRAFT, keeping every other promoted craft.
import { existsSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { basename } from 'node:path';
import { buildCraft } from './build.mjs';

const argv = process.argv.slice(2), ap = argv.indexOf('--approved');
const id = argv[0];
if (!/^[a-z0-9-]+$/.test(id || '')) throw new Error('usage: promote.mjs <design> --approved <image>');
if (ap < 0 || !existsSync(argv[ap + 1] || '')) throw new Error('Production promotion needs --approved <comparison image showing a visible improvement>');
const r = await buildCraft(id, 'build/craft-lab-v6');
if (r.fail && r.fail.length) throw new Error(`${id} fails its checks: ${r.fail.join(', ')}`);
const file = basename(r.file);
copyFileSync(r.file, `src/render/models/${file}`);
const lab = 'src/render/labcraft.js';
const text = readFileSync(lab, 'utf8');
const body = text.match(/export const LAB_CRAFT = \{([\s\S]*?)\};/)[1];
const keep = body.split('\n').filter((l) => l.trim() && !l.includes(`spec: ${JSON.stringify(r.spec)},`));
keep.push(`  ${JSON.stringify(r.id)}: { kind: ${JSON.stringify(r.kind)}, label: ${JSON.stringify(r.label)}, spec: ${JSON.stringify(r.spec)}, load: () => import('./models/${file}') }, // approved: ${argv[ap + 1]}`);
writeFileSync(lab, text.replace(/export const LAB_CRAFT = \{[\s\S]*?\};/, 'export const LAB_CRAFT = {\n' + keep.join('\n') + '\n};'));
console.log(id, 'promoted as', r.spec, r.triangles, 'triangles');
