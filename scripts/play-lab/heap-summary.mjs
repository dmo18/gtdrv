import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const dir = process.argv[2] || 'heap-results';
function totals(at) {
  const data = JSON.parse(readFileSync(join(dir, `heap-${at}.heapsnapshot`), 'utf8'));
  const { node_fields: fields, node_types: types } = data.snapshot.meta;
  const name = fields.indexOf('name'), type = fields.indexOf('type'), size = fields.indexOf('self_size');
  if ([name, type, size].includes(-1)) throw new Error('Unrecognized heap snapshot schema');
  const classes = new Map();
  for (let i = 0; i < data.nodes.length; i += fields.length) {
    const key = types[type][data.nodes[i + type]] + ': ' + data.strings[data.nodes[i + name]];
    let row = classes.get(key);
    if (!row) classes.set(key, row = { count: 0, bytes: 0 });
    row.count++;
    row.bytes += data.nodes[i + size];
  }
  return classes;
}
const before = totals(process.argv[3] || 600), after = totals(process.argv[4] || 3000);
const growth = [];
for (const [name, row] of after) {
  const old = before.get(name) || { count: 0, bytes: 0 };
  const bytes = row.bytes - old.bytes;
  if (bytes > 0) growth.push({ name, bytes, count: row.count - old.count, before: old.count, after: row.count });
}
growth.sort((a,b) => b.bytes - a.bytes);
const sum = classes => [...classes.values()].reduce((bytes, row) => bytes + row.bytes, 0);
const baseline = sum(before), final = sum(after);
const result = { metric: 'Shallow heap snapshot bytes; object classes are suspects, not retaining paths.',
  baseline, final, percent: +(100 * (final / baseline - 1)).toFixed(2), top: growth.slice(0, 30) };
writeFileSync(join(dir, 'heap-summary.json'), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result));
