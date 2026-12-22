// Fleet rebuild runner: builds every model of the given kit families in
// headless Blender, packs them, and renders production vs kit through the
// real game renderer on Normal (day, sunset, night) and on Low as close and
// distant traffic, plus a neutral studio comparison. Writes review/<family>/.
// Evidence for D's review, never a promotion (CLAUDE.md promotion rule).
//   node scripts/blender-kit/fleet.mjs suv[,sedan,...] [--python python3] [--quick] [--prev <dir>] [--force]
// Incremental: a family whose inputs hash (generator files, its designs and
// fleet.json entry) matches the manifests in --prev (the last published
// review/blender-fleet) is skipped and its previous review kept.
// Every candidate gets build/blender-kit/<model>.manifest.json (manifest.mjs).
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, cpSync, rmSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { manifest, GENERATOR } from './manifest.mjs';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const py = arg('python', 'python3');
const quick = process.argv.includes('--quick');
const fleet = JSON.parse(readFileSync('scripts/blender-kit/fleet.json', 'utf8'));
const families = (process.argv[2] || 'suv').split(',').filter((f) => fleet[f]);
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
const summary = [];
const prev = arg('prev', null);
const force = process.argv.includes('--force');
// Files every shell-built model depends on (a change here rebuilds every family).
const SHARED = ['scripts/blender-kit/shell-dump.mjs', 'scripts/blender-kit/shellkit.py', 'scripts/blender-kit/kit.py', 'scripts/blender/kestrel.py',
  'scripts/blender-kit/pack.mjs', 'scripts/pack-model.mjs', ...readdirSync('scripts/vehicle-lab-v6').filter((f) => f.endsWith('.mjs')).map((f) => 'scripts/vehicle-lab-v6/' + f)];
function inputsHash(fam) {
  const h = createHash('sha256').update(GENERATOR).update(JSON.stringify(fleet[fam]));
  const files = [...SHARED];
  for (const e of fleet[fam]) {
    const d = `scripts/vehicle-lab-v6/designs/${e.model}.mjs`;
    if (existsSync(d)) {
      files.push(d);
      // designs extend another design (e.g. causeway-xl): include what they import
      for (const m of readFileSync(d, 'utf8').matchAll(/from '\.\/([\w-]+\.mjs)'/g)) files.push('scripts/vehicle-lab-v6/designs/' + m[1]);
    }
    if (e.script) files.push('scripts/blender-kit/' + e.script);
  }
  for (const f of [...new Set(files)].sort()) if (existsSync(f)) h.update(f).update(readFileSync(f));
  return h.digest('hex').slice(0, 16);
}

for (const fam of families) {
  const entries = fleet[fam];
  const reports = [];
  const hash = inputsHash(fam);
  const old = prev && entries.map((e) => join(prev, fam, e.model + '.manifest.json'));
  if (!force && old && old.every((f) => existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).inputsHash === hash)) {
    console.log(`${fam}: inputs unchanged (${hash}), keeping the previous review`);
    cpSync(join(prev, fam), join('review', fam), { recursive: true });
    summary.push(`## ${fam}\nunchanged (${hash}), previous review kept`);
    continue;
  }
  for (const e of entries) {
    if (e.shell) {
      run(process.execPath, ['scripts/blender-kit/shell-dump.mjs', e.model, `build/blender-kit/${e.model}.shell.json`, JSON.stringify(e.shell)]);
      run(py, ['scripts/blender-kit/shellkit.py', `build/blender-kit/${e.model}.shell.json`, `build/blender-kit/${e.model}.json`, '--family', e.model, '--opts', JSON.stringify(e.kit || {})]);
    } else {
      run(py, [join('scripts/blender-kit', e.script), ...e.args, '--out', `build/blender-kit/${e.model}.json`]);
    }
    const rep = JSON.parse(execFileSync(process.execPath, ['scripts/blender-kit/pack.mjs', e.model]).toString());
    reports.push(rep);
  }
  const pairs = entries.map((e) => `${e.spec}=${e.model}`).join(',');
  const dest = join('review', fam);
  rmSync(dest, { recursive: true, force: true });
  mkdirSync(dest, { recursive: true });
  // Normal graphics: the player's own car up close, day, sunset and night.
  run(process.execPath, ['scripts/blender-kit/trial.mjs', pairs, '--no-v6', '--quality', '1',
    '--hours', quick ? '13' : '13,19.2,22', '--views', 'f3q,r3q,side,front,rear,drive,medium']);
  // Studio: neutral light, identical cameras (modeling quality apart from the street).
  for (const e of entries) {
    run(process.execPath, ['scripts/blender-kit/studio-dump.mjs', e.model, `production=src/render/models/${e.model}.gen.js`, `kit=build/blender-kit/${e.model}.gen.js`]);
    const s = e.studio;
    run(py, ['scripts/blender-kit/studio.py', e.model, 'production,kit', '--axle', s.axle, '--track', s.track, '--wr', s.wr, '--len', s.len, '--height', s.height,
      '--paint', '0.55,0.06,0.04'].map(String));
    // studio.py names files by model; sheets.py looks them up by spec
    for (const f of readdirSync('build/kit-trial/studio')) {
      if (f.startsWith(e.model + '-') && f.endsWith('.png')) cpSync(join('build/kit-trial/studio', f), join('build/kit-trial/studio', f.replace(e.model + '-', e.spec + '-')));
    }
  }
  run(py, ['scripts/blender-kit/sheets.py', 'build/kit-trial']);
  cpSync('build/kit-trial/sheets', join(dest, 'normal'), { recursive: true });
  // Low graphics: what most phones draw, the car as traffic (the game's own level at that distance).
  run(process.execPath, ['scripts/blender-kit/trial.mjs', pairs, '--no-v6', '--quality', '0', '--hours', quick ? '13' : '13,22', '--views', 'f3q,close,medium', '--no-cockpit']);
  cpSync('build/kit-trial/sheets', join(dest, 'low'), { recursive: true });
  writeFileSync(join(dest, 'models.json'), JSON.stringify(reports, null, 1));
  for (const e of entries) {
    const mf = await manifest(e.spec, e.model, { hash, images: `${fam}/normal, ${fam}/low` });
    reports.find((r) => r.id === e.model).dims = mf.dims.diffPercent;
    reports.find((r) => r.id === e.model).checks = mf.checks;
    for (const ext of ['.gen.js', '.report.json', '.manifest.json']) if (existsSync(`build/blender-kit/${e.model}${ext}`)) cpSync(`build/blender-kit/${e.model}${ext}`, join(dest, e.model + ext));
  }
  summary.push(`## ${fam} (inputs ${hash})\n` + reports.map((r) => `- ${r.id}: ${r.total} triangles, ${Math.round(r.bytes / 1024)} KB packed, dims vs spec ${JSON.stringify(r.dims)}${r.checks.length ? ', CHECKS: ' + r.checks.join('; ') : ''}`).join('\n'));
}
writeFileSync('review/SUMMARY.md', summary.join('\n\n') + '\n');
console.log(summary.join('\n\n'));
