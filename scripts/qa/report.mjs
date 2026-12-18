// Integration QA report: merges the outputs of the integration-qa workflow
// jobs into one JSON and one Markdown summary.
// usage: node scripts/qa/report.mjs <inDir> [outDir=inDir]
// <inDir> holds one folder per job (unit, smoke, soak), each with
// <step>.exit (exit code), <step>.log and, for unit tests, <step>.jsonl
// from scripts/qa/reporter.mjs, plus meta.json (sha, run url, reuse note).
// A required step with no exit file counts as missing, and missing fails.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { join, basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const inDir = process.argv[2] || 'qa-out';
const outDir = process.argv[3] || inDir;
const here = dirname(fileURLToPath(import.meta.url));
const groups = JSON.parse(readFileSync(join(here, 'groups.json'), 'utf8')).groups;

const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : null);
// Steps: [job, step, title, blocking]
const STEPS = [
  ['unit', 'lint', 'Lint', true],
  ['unit', 'unit', 'Unit tests (test:ci)', true],
  ['unit', 'build', 'Build', true],
  ['unit', 'perf', 'Speed tests (test:perf, non-blocking as in CI)', false],
  ['smoke', 'presmoke', 'Collision and parked-car presmoke tests', true],
  ['smoke', 'smoke', 'Smoke: phone-size Chromium, Play Lab report, 80 m/s stream', true],
  ['soak', 'soak', 'Soak: streaming, craft switching, heap samples', true],
];

function meta(job) {
  const m = read(join(inDir, job, 'meta.json'));
  return m ? JSON.parse(m) : null;
}

const steps = STEPS.map(([job, step, title, blocking]) => {
  const code = read(join(inDir, job, step + '.exit'));
  const m = meta(job);
  const status = code === null ? 'missing' : Number(code) === 0 ? 'pass' : 'fail';
  return { job, step, title, blocking, status, exit: code === null ? null : Number(code), sha: m && m.sha, reused: !!(m && m.reused) };
});

// Unit tests by group, failures deduplicated by file + name.
function tests(step) {
  const raw = read(join(inDir, 'unit', step + '.jsonl'));
  if (!raw) return [];
  return raw.split('\n').filter(Boolean).map((l) => JSON.parse(l));
}
const fileToGroup = new Map();
for (const g of groups) for (const f of g.files) if (!fileToGroup.has(f)) fileToGroup.set(f, g.id);
const groupOf = (file) => fileToGroup.get(basename(file).replace(/\.test\.js$/, '')) || 'other';
const rows = new Map([...groups.map((g) => [g.id, g.title]), ['other', 'All other unit tests']].map(([id, title]) => [id, { id, title, pass: 0, fail: 0, todo: 0, skip: 0, files: new Set() }]));
const failures = new Map();
for (const t of tests('unit')) {
  const r = rows.get(groupOf(t.file));
  r[t.status]++;
  r.files.add(t.file);
  if (t.status === 'fail') {
    const key = t.file + ' :: ' + t.name;
    const f = failures.get(key) || { file: t.file, test: t.name, group: r.id, error: t.error, count: 0 };
    f.count++;
    failures.set(key, f);
  }
}
const unitGroups = [...rows.values()].map((r) => ({ ...r, files: r.files.size, status: r.fail ? 'fail' : r.pass ? 'pass' : 'missing' }));
const perfFails = tests('perf').filter((t) => t.status === 'fail').map((t) => ({ file: t.file, test: t.name, error: t.error }));

// Smoke: "ok  label" / "FAIL label" lines.
const smokeLog = read(join(inDir, 'smoke', 'smoke.log')) || '';
const smokeChecks = [];
for (const line of smokeLog.split('\n')) {
  const m = /^(ok {2}|FAIL) (.+)$/.exec(line.replace(/\r$/, ''));
  if (m) smokeChecks.push({ check: m[2].trim(), status: m[1] === 'FAIL' ? 'fail' : 'pass' });
}
// Soak: heap samples, fast drive and the final line.
const soakLog = read(join(inDir, 'soak', 'soak.log')) || '';
const heap = [];
let fastDrive = null, soakLine = null, regressions = null;
for (const line of soakLog.split('\n')) {
  let m;
  if ((m = /LAB_HEAP (\{.*\})/.exec(line))) heap.push(JSON.parse(m[1]));
  else if ((m = /fast drive: (\{.*\})/.exec(line))) fastDrive = JSON.parse(m[1]);
  else if ((m = /regressions (.*)$/.exec(line))) regressions = m[1];
  else if (/^soak: /.test(line)) soakLine = line.trim();
}
const lastHeap = heap[heap.length - 1];
const memory = heap.length ? {
  samples: heap.length,
  baselineMB: +(heap[0].usedSize / 1048576).toFixed(1),
  finalMB: +(lastHeap.usedSize / 1048576).toFixed(1),
  growthPct: lastHeap.growth,
  maxGrowthPct: Math.max(...heap.map((h) => h.growth)),
  note: 'Short regression soak only; the 10% gate is judged on the two-hour South Beach run.',
} : null;

const blockingFailed = steps.some((s) => s.blocking && s.status !== 'pass');
const report = {
  result: blockingFailed ? 'fail' : 'pass',
  sha: (steps.find((s) => s.sha) || {}).sha || null,
  run: (meta('unit') || meta('smoke') || {}).run || null,
  steps,
  unitGroups,
  failures: [...failures.values()],
  perfFailures: perfFails,
  smokeChecks,
  soak: { line: soakLine, regressions, fastDrive, memory },
};
writeFileSync(join(outDir, 'qa-report.json'), JSON.stringify(report, null, 2) + '\n');

const icon = (s) => (s === 'pass' ? 'pass' : s === 'fail' ? '**FAIL**' : '**MISSING**');
const md = [];
md.push(`# Integration QA: ${report.result.toUpperCase()}`, '');
md.push(`Commit \`${report.sha || '?'}\`${report.run ? ` · [run](${report.run})` : ''}`, '');
md.push('| Step | Result | Reused |', '|---|---|---|');
for (const s of steps) md.push(`| ${s.title}${s.blocking ? '' : ' (info)'} | ${icon(s.status)} | ${s.reused ? 'yes' : ''} |`);
md.push('', '| Area | Pass | Fail | Todo | Skip | Files |', '|---|---:|---:|---:|---:|---:|');
for (const g of unitGroups) md.push(`| ${g.title} | ${g.pass} | ${g.fail} | ${g.todo} | ${g.skip} | ${g.files} |`);
if (report.failures.length) {
  md.push('', '## Failing tests (deduplicated)', '');
  for (const f of report.failures) md.push(`- \`${f.file}\` ${f.test}: ${f.error}`);
}
if (perfFails.length) {
  md.push('', '## Speed test failures (non-blocking)', '');
  for (const f of perfFails) md.push(`- \`${f.file}\` ${f.test}: ${f.error}`);
}
if (smokeChecks.length) {
  md.push('', `## Smoke checks (${smokeChecks.filter((c) => c.status === 'pass').length}/${smokeChecks.length})`, '');
  for (const c of smokeChecks.filter((c) => c.status === 'fail')) md.push(`- FAIL ${c.check}`);
}
md.push('', '## Soak', '', soakLine || 'no soak summary line', '');
if (regressions) md.push(`Regressions: ${regressions}`, '');
if (fastDrive) md.push(`Fast drive: ${JSON.stringify(fastDrive)}`, '');
if (memory) md.push(`Heap: ${memory.baselineMB} MB to ${memory.finalMB} MB over ${memory.samples} samples (${memory.growthPct}% final, ${memory.maxGrowthPct}% max). ${memory.note}`, '');
writeFileSync(join(outDir, 'qa-report.md'), md.join('\n') + '\n');
console.log(md.join('\n'));
if (readdirSync(inDir).length === 0) process.exit(2);
