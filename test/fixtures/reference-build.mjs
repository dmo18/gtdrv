// The city builder of a fixed earlier release, for test/build-budget.test.js:
// both versions are built on the same machine in the same run, so a fast or
// slow machine moves both (D, 2026-12-27). Returns the folder it stands in.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Release 0.58.94. Moving it forgives every slowdown since: only with D's yes.
export const REFERENCE = 'c6b4d10a342a3da7d2466829295481b5f00df709';
const ROOT = fileURLToPath(new URL('../../', import.meta.url));

export function referenceBuild() {
  const dir = path.join(ROOT, 'build', 'reference-city', REFERENCE.slice(0, 8));
  if (existsSync(path.join(dir, 'done'))) return dir;
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  // (A shallow checkout, as on GitHub, has only the newest commit.)
  if (git('cat-file', '-e', REFERENCE + '^{commit}').status !== 0) git('fetch', '--quiet', '--depth=1', 'origin', REFERENCE);
  mkdirSync(dir, { recursive: true });
  const tar = path.join(dir, 'src.tar');
  const a = git('archive', '--format=tar', '-o', tar, REFERENCE, 'package.json', 'src', 'test/fixtures/build-budget-run.mjs');
  if (a.status !== 0) throw new Error(`the reference release ${REFERENCE} is not in this checkout: ${a.stderr}`);
  const x = spawnSync('tar', ['-xf', tar, '-C', dir], { encoding: 'utf8' });
  if (x.status !== 0) throw new Error(x.stderr);
  mkdirSync(path.join(dir, 'done'));
  return dir;
}
