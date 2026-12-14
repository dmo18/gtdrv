// Trial promotion in an isolated copy: copies the working tree (tracked and
// untracked, not ignored files) to build/trial/tree, writes the selected
// presets of a batch run there and runs promote.mjs inside the copy. The
// repository itself is never changed. Usage:
//   node scripts/asset-lab/trial.mjs [batchDir=build/asset-lab-v5] [id ...]
import { execFileSync } from 'node:child_process';
import { readFileSync as read, writeFileSync as write, mkdirSync, rmSync, existsSync, symlinkSync, cpSync, readdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

export function trialTree({ batch = 'build/asset-lab-v5', ids = null, tree = 'build/trial/tree', quiet = true } = {}) {
  const root = resolve('.');
  const dest = resolve(tree);
  rmSync(dest, { recursive: true, force: true });
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z'], { cwd: root }).toString().split('\0').filter(Boolean);
  for (const f of files) {
    if (!existsSync(join(root, f))) continue;
    mkdirSync(dirname(join(dest, f)), { recursive: true });
    cpSync(join(root, f), join(dest, f));
  }
  symlinkSync(join(root, 'node_modules'), join(dest, 'node_modules'));
  const summary = JSON.parse(read(join(batch, 'summary.json')));
  const chosen = summary.filter((r) => !ids || ids.includes(r.id));
  for (const r of chosen) {
    const sel = join(batch, r.design, r.id, 'selected.json');
    write(join(dest, 'scripts/asset-lab/vehicles', r.id + '.json'), read(sel));
    // Reuse the batch's generated candidate (same preset digest) instead of building it again.
    const lab = join(batch, r.design, r.id);
    for (const prof of readdirSync(lab, { withFileTypes: true })) {
      if (!prof.isDirectory()) continue;
      for (const h of readdirSync(join(lab, prof.name))) cpSync(join(lab, prof.name, h), join(dest, 'build', r.id + '-lab', h), { recursive: true });
    }
  }
  execFileSync('node', ['scripts/asset-lab/promote.mjs', ...chosen.map((r) => r.id)], { cwd: dest, stdio: quiet ? 'pipe' : 'inherit', env: { ...process.env, PROMOTE_TRIAL: '1' } });
  return { tree: dest, ids: chosen.map((r) => r.id) };
}

if (import.meta.url === 'file://' + process.argv[1]) {
  const [batch, ...ids] = process.argv.slice(2);
  const t = trialTree({ batch: batch || undefined, ids: ids.length ? ids : null, quiet: false });
  console.log('trial tree', t.tree, t.ids.join(' '));
}
