// Merge the QA driver reports of every matrix job (downloaded artifacts,
// one folder each) into one compact, deduplicated failure summary: the
// workflow's summary page shows only what failed, with its job and repro.
//   node scripts/qa-driver/merge.mjs <dir-with-artifact-folders>
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

const OWNER = {
  1: 'driving and collision ("Fix starter car fire and shooting")',
  2: 'gameplay ("Polish starting experience and content")',
  3: 'vehicle rendering ("Fix transparent and peeling vehicle bodies")',
  4: 'progress and economy', 5: 'HUD ("Verify all menus at four phone sizes")', 7: 'QA harness',
};
const dir = process.argv[2] || 'all';
const by = new Map();
let jobs = 0, visits = 0;
const missing = [];
const names = await readdir(dir).catch(() => []); // no artifacts: every job was cancelled or never ran
for (const name of names.sort()) {
  let r;
  try { r = JSON.parse(await readFile(join(dir, name, 'report.json'), 'utf8')); } catch { missing.push(name); continue; }
  jobs++;
  visits += (r.coverage || []).length;
  for (const [list, tri] of [[r.defects || [], false], [r.triage || [], true]]) {
    for (const d of list) {
      const cur = by.get(d.key);
      if (cur) { cur.hits += d.hits || 1; cur.jobs.add(name); continue; }
      by.set(d.key, { ...d, tri, hits: d.hits || 1, jobs: new Set([name]) });
    }
  }
}
const rows = [...by.values()].sort((a, b) => a.tri - b.tri || a.owner - b.owner || b.hits - a.hits);
const cut = (s, n) => String(s || '').replace(/\|/g, '/').replace(/\s+/g, ' ').slice(0, n);
const out = [`# QA driver: ${rows.filter((x) => !x.tri).length} defects, ${rows.filter((x) => x.tri).length} to triage (${jobs} jobs, ${visits} checks)`, ''];
if (missing.length) out.push(`Jobs with no report (cancelled or crashed): ${missing.join(', ')}`, '');
if (rows.length) {
  out.push('| | Owner | Kind | Detail | Hits | Repro (job, seed, actions) |', '|---|---|---|---|---|---|');
  for (const x of rows) out.push(`| ${x.tri ? 'triage' : 'DEFECT'} | ${OWNER[x.owner] || x.owner} | ${x.kind} | ${cut(x.detail, 220)} | ${x.hits} | ${[...x.jobs].join(' ')}, seed ${x.seed}, ${cut((x.actions || []).join(' > '), 160)} |`);
}
console.log(out.join('\n'));
