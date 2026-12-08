import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BRAND_RENAMES, renameBrands } from '../src/world/brandnames.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'src');

test('renameBrands maps real names to the invented ones', () => {
  assert.equal(renameBrands('Kaseya Center'), 'Tidewater Arena');
  assert.equal(renameBrands('Adrienne Arsht Center'), 'Opal Opera');
  assert.equal(renameBrands('Adrienne Arsht Center for the Performing Arts'), 'Opal Opera House');
  assert.equal(renameBrands('Brickell City Ctr.'), 'Twin Spires');
  assert.equal(renameBrands('College Bayside'), 'College Bayfront');
  assert.equal(renameBrands('The Wolfsonian - FIU'), 'The Deco Vault');
  assert.equal(renameBrands('Fontainebleau'), 'Grand Crescent Hotel');
  assert.equal(renameBrands('Eden Roc Resort Miami Beach'), 'Palm Rock Resort');
  assert.equal(renameBrands('Hotel Breakwater South Beach'), 'Hotel Seabreak South Beach');
  assert.equal(renameBrands('Lummus Park'), 'Lummus Park');
  assert.equal(renameBrands('McKnight Center'), 'McKnight Center');
  assert.equal(renameBrands(undefined), undefined);
});

test('BRAND_RENAMES is longest first', () => {
  for (let i = 1; i < BRAND_RENAMES.length; i++) {
    const [a] = BRAND_RENAMES[i - 1];
    const [b] = BRAND_RENAMES[i];
    assert.ok(!a.includes(b) || a.length >= b.length, `${a} before ${b}`);
    assert.ok(!b.includes(a) || a === b, `${b} contains earlier ${a}`);
  }
});

const BANNED = [
  /kaseya/i, /fontainebleau/i, /eden roc/i, /versace/i, /bayside/i,
  /brickell city (centre|ctr)/i, /arsht/i, /p[ée]rez art/i, /frost museum/i,
  /wynwood walls/i, /new world center/i, /wolfsonian/i, /bass museum/i,
  /(?<![a-z])knight center/i, /clevelander/i, /carlyle/i, /cardozo/i,
  /breakwater/i, /park central/i, /news cafe/i, /colony hotel/i, /avalon/i,
];

// Landmark ids are save keys and fixtures: lowercase slugs such as
// 'kaseya-center' or 'wolfsonian' stay. Everything else is player visible.
const stripIds = (s) => s.replace(/(['"`])[a-z0-9]+(?:-[a-z0-9]+)*\1/g, '$1$1')
  .replace(/landmark-[a-z0-9-]+\.png/g, '');

function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith('.js') || e.name.endsWith('.json')) out.push(p);
  }
  return out;
}

test('no real brand names remain in src or the map data', () => {
  const hits = [];
  for (const f of walk(SRC)) {
    if (f.endsWith(path.join('world', 'brandnames.js'))) continue;
    const text = f.endsWith('.json') ? fs.readFileSync(f, 'utf8') : stripIds(fs.readFileSync(f, 'utf8'));
    for (const re of BANNED) {
      const m = re.exec(text);
      if (m) hits.push(`${path.relative(ROOT, f)}: ${m[0]}`);
    }
  }
  assert.deepEqual(hits, []);
});
