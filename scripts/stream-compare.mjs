// One stream-drive scenario as a Markdown table: this commit beside the
// base when its JSON is there (stream-audit.yml step summary).
//   node scripts/stream-compare.mjs <name> head.json [base.json]
import { existsSync, readFileSync } from 'node:fs';

const [name, headPath, basePath] = process.argv.slice(2);
const load = (p) => (p && existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const head = load(headPath), base = load(basePath);
const rows = [
  ['stream mean ms', (d) => d.stream.meanMs],
  ['stream p95 ms', (d) => d.stream.p95],
  ['stream p99 ms', (d) => d.stream.p99],
  ['stream worst ms', (d) => d.stream.worst],
  ['frames stream > 4 ms', (d) => d.stream.over4],
  ['frames stream > 8 ms', (d) => d.stream.over8],
  ['frames stream > 16 ms', (d) => d.stream.over16],
  ['step mean ms', (d) => d.step.meanMs],
  ['step p95 ms', (d) => d.step.p95],
  ['step p99 ms', (d) => d.step.p99],
  ['steps > 8 ms', (d) => d.step.over8],
  ['bare under car (frames)', (d) => d.bareUnderCar],
  ['bare 60 m ahead (frames)', (d) => d.bareAheadM ?? d.bareAhead60m],
  ['undrawn solids near car', (d) => Object.values(d.invisibleExposure || {}).reduce((a, b) => a + b, 0)],
  ['hits on undrawn solids', (d) => d.hitsInvisible],
  ['mean speed m/s', (d) => d.meanSpeed],
];
console.log(`### Stream drive: ${name}`);
if (!head) { console.log('No result (the run failed).'); process.exit(0); }
console.log(base ? '| | this commit | base |\n|---|---|---|' : '| | this commit |\n|---|---|');
for (const [label, f] of rows) console.log(`| ${label} | ${f(head)} |${base ? ` ${f(base)} |` : ''}`);
if (head.stream.over8By) console.log(`\nOver 8 ms by cause (this commit): \`${JSON.stringify(head.stream.over8By)}\``);
