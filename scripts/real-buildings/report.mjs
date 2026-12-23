// Dev-time tool (docs/REAL_BUILDINGS.md): one Markdown summary of what the
// real buildings tools matched, read from the map file itself and the
// tools' reports. Printed for the workflow's job summary and saved as
// build/real-buildings/summary.md. `summarize` is pure (test/realbuildings.test.js).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { useOf, yearOf, floorsOf, roofOf, USE_NAMES } from '../../src/world/buildlook.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = path.join(ROOT, 'build', 'real-buildings');

/** Coverage of a map data object's buildings by the record tag, and its eras. */
export function summarize(data, steps) {
  const out = { buildings: data.buildings.length, use: 0, year: 0, floors: 0, pitched: 0, stepped: steps ? steps.size : 0, byUse: {}, byEra: { 'to 1929': 0, '1930 to 1945': 0, '1946 to 1966': 0, '1967 on': 0 } };
  for (const b of data.buildings) {
    const t = b.t;
    const u = useOf(t), y = yearOf(t);
    if (u) { out.use++; out.byUse[USE_NAMES[u]] = (out.byUse[USE_NAMES[u]] || 0) + 1; }
    if (y) { out.year++; out.byEra[y <= 1929 ? 'to 1929' : y <= 1945 ? '1930 to 1945' : y <= 1966 ? '1946 to 1966' : '1967 on']++; }
    if (floorsOf(t)) out.floors++;
    if (roofOf(t) >= 2) out.pitched++;
  }
  return out;
}

async function main() {
  const data = JSON.parse(fs.readFileSync(path.join(ROOT, 'src', 'world', 'data', 'south-beach.json'), 'utf8'));
  const { REAL_STEPS } = await import('../../src/world/sbsteps.gen.js');
  const s = summarize(data, REAL_STEPS);
  const pct = (n) => `${n} (${((100 * n) / s.buildings).toFixed(1)} %)`;
  const size = (f) => fs.statSync(path.join(ROOT, 'src', 'world', 'data', f)).size;
  const lines = [
    '## Real buildings: South Beach',
    '',
    `| | Buildings of ${s.buildings} |`,
    '|---|---|',
    `| Real use (hotel, condominium, shop, house ...) | ${pct(s.use)} |`,
    `| Real year built | ${pct(s.year)} |`,
    `| Real floor count | ${pct(s.floors)} |`,
    `| Real pitched roof | ${pct(s.pitched)} |`,
    `| Real height steps | ${s.stepped} |`,
    '',
    '| Use | Buildings |', '|---|---|',
    ...Object.entries(s.byUse).sort((a, b) => b[1] - a[1]).map(([k, v]) => `| ${k} | ${v} |`),
    '',
    '| Built | Buildings |', '|---|---|',
    ...Object.entries(s.byEra).map(([k, v]) => `| ${k} | ${v} |`),
    '',
    `Map files: south-beach.json ${size('south-beach.json')} bytes, miami-beach.json ${size('miami-beach.json')} bytes (limit 1,050,000 each), miami.json ${size('miami.json')} bytes.`,
  ];
  for (const f of ['records-report.json', 'shapes-report.json', 'shapes-apply-report.json']) {
    const p = path.join(CACHE, f);
    if (fs.existsSync(p)) lines.push('', `\`${f}\`: \`${JSON.stringify(JSON.parse(fs.readFileSync(p, 'utf8')))}\``);
  }
  const md = lines.join('\n') + '\n';
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(path.join(CACHE, 'summary.md'), md);
  process.stdout.write(md);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
