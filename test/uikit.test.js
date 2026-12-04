import test from 'node:test';
import assert from 'node:assert/strict';
import { TOKENS, tokensCss, checkTokens, storeRows, destinationText, edgePointer, pinAt, STORE_SELLS } from '../src/core/uikit.js';
import { SHOPS } from '../src/core/shopstock.js';

test('ui tokens: text never under 16 px, targets never under 48 px, spacing on a rising 4 px grid', () => {
  assert.deepEqual(checkTokens(), []);
  assert.ok(TOKENS.text.min >= 16);
  assert.ok(TOKENS.hit.min >= 48);
  assert.ok(checkTokens({ ...TOKENS, text: { ...TOKENS.text, min: 12 } }).length > 0, 'a 12 px size is refused');
  assert.ok(checkTokens({ ...TOKENS, hit: { min: 44, large: 56 } }).length > 0, 'a 44 px target is refused');
  assert.ok(checkTokens({ ...TOKENS, space: [4, 8, 8, 16] }).length > 0, 'a flat step is refused');
});

test('ui tokens: the CSS names every token once', () => {
  const css = tokensCss();
  assert.match(css, /^:root \{ /);
  for (const name of ['--ui-s1: 4px', '--ui-s6: 32px', '--ui-t-min: 16px', '--ui-t-title: 22px', '--ui-hit: 48px', '--ui-hit-lg: 56px', '--ui-r-card: 14px', '--ui-accent: #e2733a', '--ui-accent-hi: ', '--ui-raise-2: ']) {
    assert.equal(css.split(name).length, 2, name);
  }
  assert.ok(!/undefined|NaN/.test(css));
});

test('store rows: nearest first, US units, what each store sells', () => {
  const pins = [
    { x: 1000, z: 0, shop: 'clothing', label: 'Seagrape Threads', color: '#38b6a6' },
    { x: 100, z: 0, shop: 'showroom', label: 'Coral Motors', color: '#ff6a4a' },
    { x: 0, z: 3000, shop: 'gear', label: 'Tidewater Gear' },
    { x: NaN, z: 0, shop: 'gear', label: 'broken' },
  ];
  const rows = storeRows(pins, 0, 0);
  assert.deepEqual(rows.map((r) => r.id), ['showroom', 'clothing', 'gear']);
  assert.equal(rows[0].distance, '328 ft');
  assert.equal(rows[1].distance, '0.6 mi');
  assert.equal(rows[2].distance, '1.9 mi');
  assert.equal(rows[0].sells, 'Cars and paint');
  assert.equal(rows[2].color, '#ff6a4a', 'a pin without a color gets the shop color');
  assert.deepEqual(storeRows(null, 0, 0), []);
  for (const id in SHOPS) assert.ok(STORE_SELLS[id], 'a line for ' + id);
  for (const r of rows) assert.ok(!/\d m\b|km/.test(r.distance), 'no meters or kilometers');
});

test('destination line: label, distance in feet or miles, time', () => {
  assert.equal(destinationText('Coral Motors', 500, '2 min'), 'Coral Motors: 0.3 mi, 2 min');
  assert.equal(destinationText('', 100, '1 min'), '328 ft, 1 min');
  assert.equal(destinationText('Waypoint', 100, '1 min', true), 'Waypoint: 328 ft, 1 min (nearest road)');
  assert.match(destinationText('X', 900, '3 min'), / (ft|mi), \d+ min/);
});

test('edge pointer: inside the view it stays on the player, outside it sits on the padded edge toward them', () => {
  const o = {};
  edgePointer(300, 200, 800, 400, 40, o);
  assert.equal(o.off, false);
  assert.deepEqual([o.x, o.y], [300, 200]);
  edgePointer(2000, 200, 800, 400, 40, o);
  assert.equal(o.off, true);
  assert.equal(o.x, 760);
  assert.equal(o.y, 200);
  assert.equal(o.angle, 0);
  edgePointer(400, -900, 800, 400, 40, o);
  assert.equal(o.off, true);
  assert.equal(o.y, 40);
  assert.equal(o.x, 400);
  assert.ok(Math.abs(o.angle + Math.PI / 2) < 1e-9);
  edgePointer(-5000, 5000, 800, 400, 40, o);
  assert.ok(o.x >= 40 - 1e-9 && o.x <= 760 && Math.abs(o.y - 360) < 1e-9, 'a far corner lands on the nearer edge');
  edgePointer(20, 200, 800, 400, 40, o);
  assert.equal(o.off, true, 'inside the screen but under the padding counts as off');
});

test('pin under a tap: the nearest accepted pin within reach, across lists', () => {
  const marks = [{ x: 0, z: 0, type: 'shop' }, { x: 30, z: 0, type: 'checkpoint' }];
  const pois = [{ x: 31, z: 1, type: 'marina' }];
  const o = {};
  assert.equal(pinAt([marks, pois], 29, 0, 10, null, o), marks[1]);
  assert.deepEqual([o.list, o.index], [0, 1]);
  assert.equal(pinAt([marks, pois], 29, 0, 10, (m) => m.type !== 'checkpoint', o), pois[0]);
  assert.deepEqual([o.list, o.index], [1, 0]);
  assert.equal(pinAt([marks, null, pois], 500, 500, 10, null, o), null);
  assert.deepEqual([o.list, o.index], [-1, -1]);
});
