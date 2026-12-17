// Compare two Phone check drive results (scripts/perf-phonecheck.mjs --out):
// node scripts/render-perf/compare.mjs base.json head.json
// Prints one Markdown table (main-thread ms a frame at 4x CPU slowdown, the
// frames over the phone's 33 ms, bytes sent to the GPU).
import { readFileSync } from 'node:fs';
const [a, b] = process.argv.slice(2).map((f) => JSON.parse(readFileSync(f, 'utf8')));
const rows = [
  ['Median frame (ms)', 'median'], ['99th percentile frame (ms)', 'p99'], ['Draw, mean (ms)', 'meanDrawMs'],
  ['Step, mean (ms)', 'meanStepMs'], ['Frames over the phone limit', 'over'], ['Frames over half of it', 'half'],
  ['Sent to the GPU (MB)', 'uploadMb'],
];
const f = (x) => (typeof x === 'number' ? +x.toFixed(2) : x ?? '-');
console.log('| Phone check drive, 4x CPU slowdown | Base | This change | Change |\n|---|---|---|---|');
for (const [name, k] of rows) {
  const x = a[k], y = b[k];
  const d = typeof x === 'number' && typeof y === 'number' && x ? `${y > x ? '+' : ''}${(((y - x) / x) * 100).toFixed(0)} %` : '-';
  console.log(`| ${name} | ${f(x)} | ${f(y)} | ${d} |`);
}
