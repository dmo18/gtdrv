// The speed tests on their own (npm run test:perf, the `perf` job of
// pages.yml): only the test files that hold one, one file at a time.
// Handing node every file and a name pattern still loads all of them,
// several side by side, and their set-up work slowed the builds being
// timed: the whole box build read 15 to 22.8 calibrations on one and the
// same code (2026-12-27). The limits were measured on a quiet machine.
import { readFileSync, readdirSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
// The names test:ci leaves out are the ones to run here: no test falls between the two.
const names = /--test-skip-pattern="([^"]+)"/.exec(scripts['test:ci'])[1];
const files = readdirSync('test').filter((f) => f.endsWith('.test.js')).sort().map((f) => 'test/' + f)
  .filter((f) => new RegExp(names).test(readFileSync(f, 'utf8')));
if (!files.length) throw new Error('no speed tests found');
const r = spawnSync(process.execPath, ['--test', '--test-concurrency=1', `--test-name-pattern=${names}`, ...files], { stdio: 'inherit' });
process.exit(r.status ?? 1);
