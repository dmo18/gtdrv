// V6 trial: production vs candidate through the real game renderer.
//   node scripts/vehicle-lab-v6/trial.mjs baywood-grand[,brigham]  (design ids = model file names) [--levels hero,medium,distant]
//        [--views front,rear,side,drive] [--hours 13,19.2]
// Builds each candidate (build.mjs), copies the working tree to
// build/v6-trial/tree with the candidate models swapped in (the repository is
// never changed), shoots both with scripts/vehicle-lab/gameplay.mjs (same
// spot, camera, paint, hour, level), and writes side-by-side sheets with
// compare.py to build/v6-trial/sheets. Evidence for D's review, never a
// promotion (CLAUDE.md promotion rule).
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, existsSync, cpSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCandidate } from './build.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const ids = (process.argv[2] || 'baywood-grand').split(',');
const levels = arg('levels', 'hero,medium,distant'), views = arg('views', 'front,rear,side,drive'), hours = arg('hours', '13,19.2');
const root = resolve('.'), out = resolve('build/v6-trial'), tree = join(out, 'tree');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
const reports = [];
// A design is named after the packed model file it replaces (designs/brigham.mjs
// -> src/render/models/brigham.gen.js). A production model's design exports
// SPEC, the spec id that draws it (brigham: 'sedan'); the trial parks that
// spec. Lab-fleet designs (baywood-grand) are their own spec.
const specs = [], colors = [];
for (const id of ids) {
  reports.push(await buildCandidate(id, join(out, 'models')));
  const d = await import(pathToFileURL(resolve('scripts/vehicle-lab-v6/designs', id + '.mjs')).href);
  specs.push(typeof d.SPEC === 'string' ? d.SPEC : id);
  if (Number.isFinite(d.COLOR)) colors.push(specs[specs.length - 1] + '=' + d.COLOR.toString(16)); // sheet paint, both sides
}
writeFileSync(join(out, 'candidates.json'), JSON.stringify(reports, null, 1));
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
for (const f of files) {
  if (!existsSync(join(root, f))) continue;
  mkdirSync(dirname(join(tree, f)), { recursive: true });
  cpSync(join(root, f), join(tree, f));
}
symlinkSync(join(root, 'node_modules'), join(tree, 'node_modules'));
for (const id of ids) cpSync(join(out, 'models', id + '.gen.js'), join(tree, 'src/render/models', id + '.gen.js'));
const shoot = (t, name) => {
  execFileSync('node', ['scripts/vehicle-lab/gameplay.mjs', '--tree', t, '--ids', specs.join(','), '--levels', levels, '--views', views, '--hours', hours, ...(colors.length ? ['--colors', colors.join(',')] : [])], { stdio: 'inherit' });
  renameSync(resolve('build/gameplay-lab'), join(out, name));
};
shoot(root, 'production');
shoot(tree, 'candidate');
execFileSync('python3', ['scripts/vehicle-lab-v6/compare.py', out], { stdio: 'inherit' });
