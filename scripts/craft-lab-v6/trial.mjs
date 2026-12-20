// Craft Lab V6 trial: production craft vs V6 candidate through the real game
// renderer. Builds the candidates, copies the working tree to
// build/craft-lab-v6/tree with only these candidates in LAB_CRAFT (the
// repository is never changed), shoots both with
// scripts/vehicle-lab/gameplay.mjs --crafts, and writes the side-by-side
// sheet with scripts/craft-lab/craft-sheet.py. Evidence for D's review,
// never a promotion (CLAUDE.md promotion rule).
//   node scripts/craft-lab-v6/trial.mjs [id,id2] [--views front,rear,side,close,far] [--hour 13]
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, cpSync, renameSync, symlinkSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname, basename } from 'node:path';
import { buildCraft, allDesigns } from './build.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const ids = process.argv[2] && !process.argv[2].startsWith('--') ? process.argv[2].split(',') : allDesigns();
const views = arg('views', 'front,rear,side,far'), hour = arg('hour', '13');
const root = resolve('.'), out = resolve('build/craft-lab-v6'), tree = join(out, 'tree');
rmSync(tree, { recursive: true, force: true });
const rows = [];
for (const id of ids) rows.push(await buildCraft(id, join(out, 'models')));
writeFileSync(join(out, 'report.json'), JSON.stringify(rows, null, 1));
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
for (const f of files) {
  if (!existsSync(join(root, f))) continue;
  mkdirSync(dirname(join(tree, f)), { recursive: true });
  cpSync(join(root, f), join(tree, f));
}
symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'));
const lines = rows.map((r) => {
  cpSync(r.file, join(tree, 'src/render/models', basename(r.file)));
  return `  ${JSON.stringify(r.id)}: { kind: ${JSON.stringify(r.kind)}, label: ${JSON.stringify(r.label)}, spec: ${JSON.stringify(r.spec)}, load: () => import('./models/${basename(r.file)}') },`;
});
const lab = join(tree, 'src/render/labcraft.js');
writeFileSync(lab, readFileSync(lab, 'utf8').replace(/export const LAB_CRAFT = \{[\s\S]*?\};/, 'export const LAB_CRAFT = {\n' + lines.join('\n') + '\n};'));
const { LAB_FLEET } = await import(join(tree, 'src/entities/labfleet.js'));
const car = Object.keys(LAB_FLEET)[0];
execFileSync('node', ['scripts/vehicle-lab/gameplay.mjs', '--tree', tree, '--ids', car, '--crafts', '--craft-views', views, '--hour', hour], { stdio: 'inherit' });
rmSync(join(out, 'shots'), { recursive: true, force: true });
renameSync(resolve('build/gameplay-lab/shots'), join(out, 'shots'));
cpSync(resolve('build/gameplay-lab/report.json'), join(out, 'gameplay.json'));
execFileSync('python3', ['scripts/craft-lab/craft-sheet.py', join(out, 'shots'), join(out, 'sheets')], { stdio: 'inherit' });
for (const r of rows) console.log(`${r.id}: ${r.triangles} tris, ${(r.gzip / 1024).toFixed(1)} KB${r.fail.length ? ' QA: ' + r.fail.join('; ') : ''}`);
