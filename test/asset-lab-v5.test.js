import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { recipe, quality, distinctness, WEIGHTS } from '../scripts/asset-lab/auto.mjs';

const designs = JSON.parse(readFileSync(new URL('../scripts/asset-lab/designs.json', import.meta.url)));
const names = Object.keys(designs).filter((k) => k[0] !== '_');
const CHASSIS = { exotic: ['sports', 'compact', 'muscle', 'sedan'], classic: ['muscle', 'sedan', 'police', 'compact'], utility: ['suv', 'pickup', 'tidewinder', 'van', 'truck'] };
const KEYS = ['hood', 'deck', 'greenhouse', 'stance', 'roof', 'wheelbase'];

// v0.58 round 3 added wagon (Tidewinder), cargo-van and box-truck to the original eight.
test('design system covers eleven families with valid envelopes', () => {
  assert.equal(names.length, 11);
  for (const key of names) {
    const d = designs[key];
    for (const [k, [lo, hi]] of Object.entries(d.targets)) assert.ok(KEYS.includes(k) && lo < hi, key + ' ' + k);
    const seed = createHash('sha256').update('probe').digest();
    for (let i = 0; i < 3; i++) {
      const c = recipe(key, 'probe', i, seed, 'Probe');
      assert.ok(CHASSIS[c.family].includes(c.chassis), key);
      assert.deepEqual(c, recipe(key, 'probe', i, seed, 'Probe'));
      assert.ok(c.cabin[0] < c.cabin[1] && c.cabin[1] < c.cabin[2] && c.cabin[2] < c.cabin[3], key + ' cabin order');
      assert.ok(c.heightRange[0] < c.height && c.height < c.heightRange[1]);
      assert.ok(!Object.values(c).includes(null));
    }
  }
});

test('weighted quality rewards proportion and efficiency, stays in [0,1]', () => {
  assert.equal(Math.round(Object.values(WEIGHTS).reduce((a, b) => a + b) * 1000), 1000);
  const qa = (proportion) => ({ scores: { proportion, geometry: 1, placement: 1 },
    metrics: { proportions: { hood: .33, deck: .08, greenhouse: .35, stance: 1.45, roof: .18, wheelbase: .57 } } });
  const good = quality(qa(1), .8, 15000, 100000, 'classic-muscle');
  assert.ok(good.total > quality(qa(.5), .8, 15000, 100000, 'classic-muscle').total);
  assert.ok(good.total > quality(qa(1), .8, 21000, 190000, 'classic-muscle').total);
  assert.ok(good.total > 0 && good.total <= 1);
  const d = distinctness(qa(1).metrics.proportions, 'suv');
  assert.ok(d >= 0 && d <= 1);
});
