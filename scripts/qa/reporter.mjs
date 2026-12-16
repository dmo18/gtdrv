// node:test reporter for the integration QA pipeline: one JSON line per
// finished leaf test (file, name, status, ms, first error line).
// Usage: node --test --test-reporter=./scripts/qa/reporter.mjs --test-reporter-destination=out.jsonl ...
import { relative } from 'node:path';

function firstLine(err) {
  if (!err) return '';
  const e = err.cause || err;
  return String((e && e.message) || e).split('\n')[0].slice(0, 300);
}

export default async function* reporter(source) {
  for await (const ev of source) {
    if (ev.type !== 'test:pass' && ev.type !== 'test:fail') continue;
    const d = ev.data;
    // Suites report too; keep leaf tests (a suite's own failure has a "subtestsFailed" cause).
    if (d.details && d.details.type === 'suite') continue;
    let status = ev.type === 'test:pass' ? 'pass' : 'fail';
    if (d.skip !== undefined && d.skip !== false) status = 'skip';
    else if (d.todo !== undefined && d.todo !== false) status = 'todo';
    yield JSON.stringify({
      file: d.file ? relative(process.cwd(), d.file) : '',
      name: d.name,
      status,
      ms: Math.round((d.details && d.details.duration_ms) || 0),
      error: status === 'fail' ? firstLine(d.details && d.details.error) : '',
    }) + '\n';
  }
}
