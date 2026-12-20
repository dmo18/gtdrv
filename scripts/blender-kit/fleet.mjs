// Fleet rebuild runner: builds every model of the given kit families in
// headless Blender, packs them, and renders production vs kit through the
// real game renderer on Normal (day, sunset, night) and on Low as close and
// distant traffic, plus a neutral studio comparison. Writes review/<family>/.
// Evidence for D's review, never a promotion (CLAUDE.md promotion rule).
//   node scripts/blender-kit/fleet.mjs suv[,sedan,...] [--python python3] [--quick]
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdirSync, cpSync, rmSync, existsSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const py = arg('python', 'python3');
const quick = process.argv.includes('--quick');
const fleet = JSON.parse(readFileSync('scripts/blender-kit/fleet.json', 'utf8'));
const families = (process.argv[2] || 'suv').split(',').filter((f) => fleet[f]);
const run = (cmd, args, env = {}) => execFileSync(cmd, args, { stdio: 'inherit', env: { ...process.env, ...env } });
const summary = [];

for (const fam of families) {
  const entries = fleet[fam];
  const reports = [];
  for (const e of entries) {
    if (e.shell) {
      run(process.execPath, ['scripts/blender-kit/shell-dump.mjs', e.model, `build/blender-kit/${e.model}.shell.json`, JSON.stringify(e.shell)]);
      run(py, ['scripts/blender-kit/shellkit.py', `build/blender-kit/${e.model}.shell.json`, `build/blender-kit/${e.model}.json`, '--family', e.model]);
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
    for (const ext of ['.gen.js', '.report.json']) if (existsSync(`build/blender-kit/${e.model}${ext}`)) cpSync(`build/blender-kit/${e.model}${ext}`, join(dest, e.model + ext));
  }
  summary.push(`## ${fam}\n` + reports.map((r) => `- ${r.id}: ${r.total} triangles, ${Math.round(r.bytes / 1024)} KB packed`).join('\n'));
}
writeFileSync('review/SUMMARY.md', summary.join('\n\n') + '\n');
console.log(summary.join('\n\n'));
