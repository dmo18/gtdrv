// The game's own ad board (core/housead.js, systems/housesign.js; D 2026-12-30).
import test from 'node:test';
import assert from 'node:assert/strict';
import { houseAds, adKey, boardPlan, BOARD_RATIO, BOARD_MAX_W } from '../src/core/housead.js';
import { createHouseSignSystem, TURN_S } from '../src/systems/housesign.js';

const special = { id: 'muscle', carName: 'Redtail', percent: 25, price: 56300, daysLeft: 5 };
const gift = { ready: true, next: 3, points: () => 500 };

test('the board says the weekly special, the waiting gift, or the standing line', () => {
  const both = houseAds(special, gift);
  assert.equal(both.length, 2);
  assert.deepEqual(both[0], { tag: 'THIS WEEK AT CORAL MOTORS', big: 'REDTAIL', line: '25% OFF   56,300 PTS', foot: '5 DAYS LEFT' });
  assert.deepEqual(both[1], { tag: 'DAILY GIFT', big: 'DAY 3 IS WAITING', line: '+500 POINTS', foot: 'PAUSE, THEN REWARDS' });
  assert.equal(houseAds({ ...special, daysLeft: 1 }, null)[0].foot, 'LAST DAY');
  assert.equal(houseAds(null, { ...gift, ready: false }).length, 1);
  assert.equal(houseAds(null, null)[0].tag, 'CORAL MOTORS');
  const out = [];
  assert.equal(houseAds(special, null, out), out, 'the list is reused');
  for (const ad of both) for (const k of ['tag', 'big', 'line', 'foot']) assert.equal(ad[k], ad[k].toUpperCase());
  assert.notEqual(adKey(both[0]), adKey(both[1]));
});

const place = { id: 'showroom', front: 4, frame: { ox: 100, oz: 50, tx: 1, tz: 0, nx: 0, nz: 1 } };

test('the board stands on the roof edge, beside a center fin, and is left out on a narrow front', () => {
  const p = boardPlan(place, { w: 14, h: 9 });
  assert.ok(Math.abs(p.y0 - 9.12) < 1e-9, 'over the roof: no window, ledge or sign is covered');
  const w = Math.hypot(p.bx - p.ax, p.bz - p.az);
  assert.ok(Math.abs(w * BOARD_RATIO - (p.y1 - p.y0)) < 1e-9 && w <= BOARD_MAX_W + 1e-9);
  assert.ok(Math.abs(p.az - 50.06) < 1e-9 && Math.abs(p.bz - 50.06) < 1e-9, 'on the face line, nothing on the sidewalk');
  // Seen from the street (from +z looking at -z) left is -x here.
  assert.ok(p.ax < p.bx);
  assert.ok(Math.abs((p.ax + p.bx) / 2 - 100) < 1e-9, 'centered without a fin');
  const fin = boardPlan(place, { w: 14, h: 9, recipe: { fin: true, finW: 2 } });
  assert.ok(fin.bx <= 100 - 1 - 0.35 + 1e-9, 'clear of the fin, on the left');
  assert.ok(fin.ax >= 100 - 7, 'and still on the roof');
  // The same board whichever way the frame's tangent runs.
  const flip = boardPlan({ ...place, frame: { ...place.frame, tx: -1 } }, { w: 14, h: 9, recipe: { fin: true, finW: 2 } });
  assert.ok(Math.abs(flip.ax - fin.ax) < 1e-9 && Math.abs(flip.bx - fin.bx) < 1e-9);
  assert.equal(boardPlan(place, { w: 4, h: 9 }), null);
  assert.equal(boardPlan(place, { w: 9, h: 9, recipe: { fin: true, finW: 2 } }), null);
  assert.equal(boardPlan(null, null), null);
});

test('the system takes turns on game time and redraws only when the words change', () => {
  const drawn = [];
  const game = {
    city: { places: [place], fronts: [{ id: 4, w: 14, h: 9, recipe: { gf: 3.6 } }] }, scene: {},
    special, gift, testMode: false,
  };
  const sys = createHouseSignSystem(game, { createSign: () => ({ draw: (ad) => drawn.push(ad.tag), dispose() {} }) });
  assert.deepEqual(drawn, ['THIS WEEK AT CORAL MOTORS']);
  for (let i = 0; i < 60 * (TURN_S - 1); i++) sys.update(1 / 60);
  assert.equal(drawn.length, 1);
  for (let i = 0; i < 61; i++) sys.update(1 / 60);
  assert.deepEqual(drawn, ['THIS WEEK AT CORAL MOTORS', 'DAILY GIFT']);
  game.gift = { ...gift, ready: false };
  for (let i = 0; i < 60 * TURN_S * 2 + 2; i++) sys.update(1 / 60);
  assert.equal(drawn.length, 3, 'one board left: drawn once more, then left alone');
  // No scene, no shop: still safe.
  const bare = createHouseSignSystem({ city: {} });
  bare.update(10);
  assert.equal(bare.plan, null);
  assert.ok(bare.shown.startsWith('CORAL MOTORS'));
});
