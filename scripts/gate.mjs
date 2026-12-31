// Runs the publish gate in order and stops at the first failure.
// Usage: npm run gate            lint, test, release:check (after build), smoke --extra, touch-test
//        npm run gate -- --ui    also runs the ui-test (about 8 minutes)
//        npm run gate -- --regions  also loads and drives every Miami region
//                                (scripts/smoke-regions.mjs, PLAN_V2 5.4)
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';

const ui = process.argv.includes('--ui');
const regions = process.argv.includes('--regions');
const node = process.execPath;
const steps = [
  ['lint', 'npx', ['eslint', '.']],
  // Speed tests are machine dependent: they run last as a warning (owner approved 2026-12-02,
  // same as CI). Everything else blocks. See SPEED_WARN below.
  ['test', node, ['--test', '--test-skip-pattern=build budget|builds in under 3 s|H1 budget|cost under 0.05 ms|helpers are cheap', 'test/*.test.js']],
  ['build', node, ['scripts/build.mjs', '--clean']],
  ['release:check', node, ['scripts/release-check.mjs']],
  ['smoke --extra', node, ['scripts/smoke.mjs', '--extra']],
  // the seated driver inside every car, as drawn, on every graphics level (scripts/occupant-audit.mjs)
  ['occupants', node, ['scripts/occupant-audit.mjs']],
  // multi-touch steering at the owner's phone sizes: no lost, stolen, reversed or stuck steer (docs/UI.md)
  ['touch-test', node, ['scripts/touch-test.mjs']],
];
if (regions) steps.push(['smoke regions', node, ['scripts/smoke-regions.mjs', '--no-build']]);
if (ui) steps.push(['ui-test', node, ['scripts/ui-test.mjs']]);

// Seen-in-the-game scripts (docs/SEEN.md), each with --quick.
let seenScripts = [];
try { seenScripts = readdirSync('scripts/seen').filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)); } catch { /* none */ }
// c2: the siren check needs 20 moving cars met, which one quick pass cannot give,
// so the gate runs the full siren proof (same thresholds, no --quick).
// a1: judge the mean of three Ocean Drive trips from different light-cycle moments (a single trip swings 233 to 282 s)
const FULL = { c2: ['--only=siren', '--maxs=300'], a1: ['--quick', '--trip=ocean', '--repeat=3'] };
for (const name of seenScripts) steps.push([`seen ${name}`, node, ['scripts/seen.mjs', name, ...(FULL[name] || ['--quick']), '--no-build']]);

// Owner-approved open items (scripts/seen/open.json): they still run and are
// printed as OPEN when they fail, but do not fail the gate. Each needs a reason.
let open = {};
try { open = JSON.parse(readFileSync('scripts/seen/open.json', 'utf8')); } catch { /* none */ }

const rows = [];
let failed = false;
for (const [name, cmd, args] of steps) {
  const t0 = Date.now();
  console.log(`\n=== ${name} ===`);
  const r = spawnSync(cmd, args, { stdio: 'inherit', shell: cmd === 'npx' });
  const ok = r.status === 0;
  const openKey = name.startsWith('seen ') ? name.slice(5) : '';
  const isOpen = !ok && !!open[openKey];
  rows.push([name, ok ? 'pass' : isOpen ? 'OPEN' : 'FAIL', `${((Date.now() - t0) / 1000).toFixed(1)}s`]);
  if (isOpen) console.log(`OPEN (not passing, owner approved): ${open[openKey]}`);
  else if (!ok) { failed = true; break; }
}
// Speed tests: run and report, never block.
{
  const t0 = Date.now();
  console.log('\n=== speed tests (warn only) ===');
  const r = spawnSync(node, ['--test', '--test-name-pattern=build budget|builds in under 3 s|H1 budget|cost under 0.05 ms|helpers are cheap', 'test/*.test.js'], { stdio: 'inherit' });
  rows.push(['speed tests', r.status === 0 ? 'pass' : 'SPEED WARN', `${((Date.now() - t0) / 1000).toFixed(1)}s`]);
}
console.log('\nstep                     result  time');
for (const [n, s, t] of rows) console.log(`${n.padEnd(24)} ${s.padEnd(7)} ${t}`);
if (!regions) console.log('smoke regions   skipped (add --regions)');
if (!ui) console.log('ui-test         skipped (add --ui)');
console.log(failed ? 'GATE FAILED' : 'GATE PASSED');
process.exit(failed ? 1 : 0);
