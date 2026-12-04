// The street side of the walk-in places (D2): a pin on the map for each
// shop, a route to its door, and the sign with the lit door frame.
import test from 'node:test';
import assert from 'node:assert/strict';
import { regionCity } from './regionfixture.js';
import { planFronts, strokeCount } from '../src/world/sbfronts.js';
import { planPlaces } from '../src/world/sbplaces.js';
import { toLocal } from '../src/world/interiors.js';
import { emitSign, signPlan, SIGN_COLORS, SIGN_INK, SIGN_BOARD, LETTER_MAX, DOOR_HALF, DOOR_TOP, MAT_OUT } from '../src/world/shopsigns.js';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createWalker } from '../src/entities/onfoot.js';
import { createInteriors } from '../src/systems/interiors.js';
import { SHOPS, SHOP_IDS } from '../src/core/shopstock.js';

const city = regionCity('south-beach');
city.fronts = planFronts(city);
const places = planPlaces(city);

test('sign: the name fits the front, sits over the ground floor and clear of a porch roof', () => {
  for (const pl of places) {
    const f = city.fronts[pl.front], title = SHOPS[pl.id].title;
    const P = signPlan(f, title);
    assert.ok(P.lh > 0.2 && P.lh <= LETTER_MAX, pl.id + ' letters ' + P.lh);
    assert.ok(P.boardW <= f.w, pl.id + ': board ' + P.boardW + ' on a front of ' + f.w);
    assert.ok(P.y0 > f.recipe.gf && P.y0 > DOOR_TOP, 'over the door and the porch roof');
    assert.ok(P.o > (f.recipe.porchD || 0) && P.o < f.gap, 'in front of the porch, short of the curb');
  }
  // A narrow front shrinks the letters instead of running past its ends.
  const narrow = signPlan({ w: 4, recipe: { gf: 3.5, porchD: 0 } }, 'SEAGRAPE THREADS');
  assert.ok(narrow.boardW <= 4 && narrow.lh < LETTER_MAX);
  assert.ok(signPlan(null, 'X').lh > 0, 'no front: still a plan');
});

test('sign quads: board, name strokes, door frame, mat and beacon, all on the street side of the face', () => {
  for (const pl of places) {
    const f = city.fronts[pl.front], title = SHOPS[pl.id].title, P = signPlan(f, title);
    const quads = [];
    const n = emitSign(pl, f, title, (...q) => quads.push(q));
    assert.equal(n, quads.length);
    assert.equal(n, 1 + 4 + strokeCount(title) + 3 + 1 + 2, pl.id);
    const colors = new Set(quads.map((q) => q[12]));
    assert.deepEqual([...colors].sort(), [SIGN_BOARD, SIGN_INK, SIGN_COLORS[pl.id]].sort());
    let top = 0;
    const L = { u: 0, v: 0 };
    for (const q of quads) {
      for (let k = 0; k < 4; k++) {
        const x = q[k * 3], y = q[k * 3 + 1], z = q[k * 3 + 2];
        assert.ok(Number.isFinite(x + y + z));
        toLocal(pl.frame, x, z, L);
        assert.ok(L.v < 0, pl.id + ': a corner behind the face');
        assert.ok(-L.v <= Math.max(P.o + 0.5, MAT_OUT) + 1e-6);
        assert.ok(Math.abs(L.u) <= Math.max(P.boardW / 2, DOOR_HALF) + 0.2);
        assert.ok(y > 0.1 && y < P.y1 + 1.5);
        top = Math.max(top, y);
      }
    }
    assert.ok(top > P.y1, 'the beacon is over the board');
    // The mat lies where the door prompt is offered.
    const mat = quads.find((q) => q[1] === q[4] && q[4] === q[7] && q[7] === q[10]);
    assert.ok(mat && mat[12] === SIGN_COLORS[pl.id]);
    const cx = (mat[0] + mat[3] + mat[6] + mat[9]) / 4, cz = (mat[2] + mat[5] + mat[8] + mat[11]) / 4;
    assert.ok(Math.hypot(cx - pl.door.x, cz - pl.door.z) < 0.5, 'mat under the door spot');
  }
  assert.equal(new Set(SHOP_IDS.map((id) => SIGN_COLORS[id])).size, 3, 'three colors');
});

test('system: a map pin for each shop, a route to a door, signs only with a scene', () => {
  const marks = [];
  let way = null, made = 0;
  const game = {
    city, events: createEvents(), progress: defaultProgress(), vehicles: [], garage: [],
    player: { x: 0, z: 0, heading: 0, vehicle: null, mode: 'foot', walker: createWalker(0, 0, 0) },
    map: { addMarker: (m) => marks.push(m), setWaypoint: (p) => { way = p; } },
  };
  const it = createInteriors(game, null, { createSigns: () => { made++; return {}; } });
  assert.equal(made, 0, 'no scene: no mesh');
  assert.equal(it.signs, null);
  assert.equal(marks.length, 3);
  assert.deepEqual(marks.map((m) => m.label), ['Coral Motors', 'Tidewater Gear', 'Seagrape Threads']);
  for (let i = 0; i < 3; i++) {
    const m = marks[i], pl = it.places[i];
    assert.equal(m.type, 'shop');
    assert.match(m.color, /^#[0-9a-f]{6}$/);
    assert.deepEqual([m.x, m.z], [pl.door.x, pl.door.z]);
  }
  assert.equal(it.route('clothing'), true);
  assert.deepEqual(way, { x: it.places[2].door.x, z: it.places[2].door.z, label: 'Seagrape Threads' });
  assert.equal(it.route('nowhere'), false);
  // With a scene the sign maker gets the places, the fronts and the three titles.
  let got = null;
  const g2 = { ...game, scene: {}, map: null };
  const it2 = createInteriors(g2, null, { createSigns: (scene, pls, fronts, titles) => { got = { pls, fronts, titles }; return { ok: 1 }; } });
  assert.deepEqual(it2.signs, { ok: 1 });
  assert.equal(got.pls.length, 3);
  assert.equal(got.fronts, city.fronts);
  assert.deepEqual(got.titles, { showroom: 'CORAL MOTORS', gear: 'TIDEWATER GEAR', clothing: 'SEAGRAPE THREADS' });
  // A map without places: no pins, no signs.
  const g3 = { ...game, city: regionCity('miami-downtown'), map: { addMarker: () => { throw new Error('pin'); } }, scene: {} };
  assert.equal(createInteriors(g3, null, { createSigns: () => { throw new Error('sign'); } }).signs, null);
});
