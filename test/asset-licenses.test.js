// Every shipped asset needs a row in docs/ASSET_LICENSES.md with a license
// that is safe for a Play Store release (no NC, ND, SA or paid store terms).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ALLOWED = ['Original', 'CC0', 'Public domain', 'CC-BY 4.0', 'CC-BY 3.0', 'MIT', 'OFL', 'ODbL'];

// Folders whose every file ships with the game or its store listing, and which
// files in them count as assets.
const SHIPPED = [
  { dir: 'public', match: () => true },
  { dir: 'scripts/brand', match: () => true },
  { dir: 'src/world/data', match: () => true },
  { dir: 'src/render/models', match: (f) => f.endsWith('.gen.js') },
  { dir: 'assets', match: () => true },
];

function walk(rel, out) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) return out;
  for (const e of fs.readdirSync(abs, { withFileTypes: true })) {
    const r = rel + '/' + e.name;
    if (e.isDirectory()) walk(r, out);
    else out.push(r);
  }
  return out;
}

function rows() {
  const md = fs.readFileSync(path.join(ROOT, 'docs/ASSET_LICENSES.md'), 'utf8');
  const out = [];
  for (const line of md.split('\n')) {
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells.length !== 6 || cells[0] === 'Path' || /^-+$/.test(cells[0])) continue;
    out.push({ path: cells[0], source: cells[2], author: cells[3], license: cells[4], added: cells[5] });
  }
  return out;
}

test('every row names an allowed license, a source, an author and a date', () => {
  const list = rows();
  assert.ok(list.length > 5, 'license table parsed');
  for (const r of list) {
    assert.ok(ALLOWED.includes(r.license), `${r.path}: license "${r.license}" is not allowed`);
    assert.ok(!/\b(NC|ND|SA)\b/.test(r.license), `${r.path}: NC, ND and SA licenses are not allowed`);
    assert.ok(r.source && r.author, `${r.path}: source and author required`);
    assert.match(r.added, /^\d{4}-\d{2}-\d{2}$/, `${r.path}: date added`);
  }
});

test('every shipped asset file has a license row', () => {
  const list = rows();
  const missing = [];
  for (const s of SHIPPED) {
    for (const f of walk(s.dir, [])) {
      if (!s.match(f)) continue;
      const ok = list.some((r) => (r.path.endsWith('/') ? f.startsWith(r.path) : f === r.path));
      if (!ok) missing.push(f);
    }
  }
  assert.deepEqual(missing, [], 'add these to docs/ASSET_LICENSES.md');
});
