// Spot codes and links (core/spotcode.js) and the trip (systems/spots.js): a
// shared place round-trips, a mistyped code is noticed, a code never reaches
// a map that is not being played or a place past its edge, and the trip is
// refused while the player is wanted or in a mission.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  encodeSpot, decodeSpot, looksLikeSpot, spotAllowed, spotLink, spotFromSearch, searchWithoutSpot, spotMessage, spotPlace,
  SPOT_MAPS, SPOT_STEP, SPOT_URL, SPOT_EDGE, SPOT_SAYS,
} from '../src/core/spotcode.js';
import { createSpots, SPOT_BUSY, SPOT_INDOORS, SPOT_LABEL, SPOT_PINNED } from '../src/systems/spots.js';
import { decodeLook, encodeLook } from '../src/core/lookcode.js';
import { REGIONS, LAUNCH_MAPS, regionFor } from '../src/world/regions.js';
import { REFUSED_WANTED } from '../src/core/travel.js';
import { createRng } from '../src/core/rng.js';

const SB = regionFor('south-beach');
const sbCity = () => ({ mapId: 'south-beach', region: SB });

test('a spot round-trips to within a step, on every map of the list', () => {
  const rng = createRng(7);
  for (const map of SPOT_MAPS) {
    for (let i = 0; i < 200; i++) {
      const x = rng.range(-8000, 8000), z = rng.range(-8000, 8000), h = rng.range(-10, 10);
      const code = encodeSpot(map, x, z, h);
      assert.match(code, /^GO-[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}$/);
      const s = decodeSpot(code);
      assert.equal(s.ok, true);
      assert.equal(s.map, map);
      assert.ok(Math.abs(s.x - x) <= SPOT_STEP / 2 + 1e-9 && Math.abs(s.z - z) <= SPOT_STEP / 2 + 1e-9);
      const turn = Math.abs(((s.heading - h) % (Math.PI * 2) + Math.PI * 3) % (Math.PI * 2) - Math.PI);
      assert.ok(turn <= Math.PI / 8 + 1e-9);
    }
  }
});

test('every map of the game has a number, and the list only grows', () => {
  for (const r of REGIONS) assert.ok(SPOT_MAPS.includes(r.id), r.id);
  for (const id of LAUNCH_MAPS) assert.ok(SPOT_MAPS.includes(id));
  assert.deepEqual(SPOT_MAPS.slice(0, 8), ['south-beach', 'miami-downtown', 'miami-beach', 'miami-north', 'miami-west', 'miami-south', 'island', 'miami']);
  assert.ok(SPOT_MAPS.length <= 8);
  // Pinned: this code must mean this place forever (Ocean Drive, South Beach).
  assert.equal(encodeSpot('south-beach', 5600, 300, 0), 'GO-8TY2-2B11');
});

test('places no code can hold give no code', () => {
  assert.equal(encodeSpot('nowhere', 0, 0, 0), '');
  assert.equal(encodeSpot('south-beach', NaN, 0, 0), '');
  assert.equal(encodeSpot('south-beach', 9000, 0, 0), '');
  assert.equal(encodeSpot('south-beach', 0, -9000, 0), '');
});

test('reading: lower case, spaces, a whole message or a link, O for 0 and I or L for 1', () => {
  const code = encodeSpot('south-beach', 5600, 300, 1);
  const want = decodeSpot(code);
  const raw = code.replace(/-/g, '');
  for (const t of [code.toLowerCase(), ' ' + code + ' ', raw.slice(0, 2) + ' ' + raw.slice(2, 6) + ' ' + raw.slice(6), spotMessage('Ocean Drive', code), spotLink(code), code.replace(/0/g, 'O').replace(/1/g, 'I')]) {
    assert.deepEqual(decodeSpot(t), want, t);
  }
  assert.equal(decodeSpot('').reason, 'empty');
  assert.equal(decodeSpot('FREECAR').reason, 'empty');
  assert.equal(decodeSpot('GOLDRUSH').reason, 'empty');
  assert.equal(decodeSpot('GO').reason, 'short');
  assert.equal(decodeSpot('GO-12').reason, 'short');
  assert.equal(decodeSpot(code.slice(0, -1)).reason, 'short');
  assert.equal(decodeSpot(code + 'A').reason, 'bad');
  assert.equal(decodeSpot('GO-UUUU-UUUU').reason, 'bad');
});

test('a mistyped character is noticed nearly always, and never read as another kind of code', () => {
  const ABC = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
  const code = encodeSpot('south-beach', 5600, 300, 1);
  let tried = 0, passed = 0;
  for (let i = 3; i < code.length; i++) {
    if (code[i] === '-') continue;
    for (const c of ABC) {
      if (c === code[i]) continue;
      tried++;
      if (decodeSpot(code.slice(0, i) + c + code.slice(i + 1)).ok) passed++;
    }
  }
  assert.ok(passed / tried < 0.05, passed + ' of ' + tried);
  // The two kinds of code never read as each other.
  assert.equal(decodeLook(code).ok, false);
  const look = encodeLook('sedan', { paint: 2, finish: 0, wheels: 1, tint: 0, decal: 0, spoiler: 0, bumper: 0 });
  assert.equal(looksLikeSpot(look), false);
  assert.equal(decodeSpot(look).reason, 'empty');
  assert.equal(looksLikeSpot('go-ab'), true);
  assert.equal(looksLikeSpot('GOLD'), false);
});

test('only the map being played, and only inside its edge', () => {
  const city = sbCity();
  const c = SB.crop;
  const mid = decodeSpot(encodeSpot('south-beach', (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2));
  assert.equal(spotAllowed(mid, city), '');
  // A spot on a map that is not open at launch is refused on South Beach, wherever it lies.
  for (const r of REGIONS) {
    if (r.id === 'south-beach') continue;
    const s = decodeSpot(encodeSpot(r.id, (c.x0 + c.x1) / 2, (c.z0 + c.z1) / 2));
    assert.equal(spotAllowed(s, city), 'map', r.id);
  }
  assert.equal(spotAllowed(decodeSpot(encodeSpot('island', 0, 0)), city), 'map');
  // Past the edge, or closer to it than the margin: refused.
  assert.equal(spotAllowed(decodeSpot(encodeSpot('south-beach', c.x0 - 500, 0)), city), 'edge');
  assert.equal(spotAllowed(decodeSpot(encodeSpot('south-beach', c.x1 - SPOT_EDGE + 4, 0)), city), 'edge');
  assert.equal(spotAllowed(decodeSpot(encodeSpot('south-beach', 5000, c.z1 + 10)), city), 'edge');
  assert.equal(spotAllowed(decodeSpot(encodeSpot('south-beach', 5000, c.z0 - 10)), city), 'edge');
  assert.equal(spotAllowed(decodeSpot('GO-0000-0000'), city), 'bad');
  for (const k of ['short', 'bad', 'newer', 'map', 'edge']) assert.ok(SPOT_SAYS[k]);
});

test('links: the spot is read from the address and taken out of it', () => {
  const code = encodeSpot('south-beach', 5600, 300, 1);
  assert.equal(spotLink(code), SPOT_URL + '?go=' + code);
  assert.equal(spotFromSearch(new URL(spotLink(code)).search), code);
  assert.equal(spotFromSearch('?autostart&map=miami'), '');
  assert.equal(spotFromSearch(''), '');
  assert.equal(searchWithoutSpot('?go=' + code), '');
  assert.equal(searchWithoutSpot('?corner=grip&go=' + code), '?corner=grip');
  assert.ok(spotMessage('Ocean Drive at 10th Street', code).includes('on Ocean Drive at 10th Street'));
  assert.ok(spotMessage('', code).includes(code));
});

test('a place is named by its street and the cross street at the nearer corner', () => {
  const nodes = [{ x: 0, z: 0 }, { x: 200, z: 0 }, { x: 0, z: 100 }, { x: 200, z: -100 }];
  const E = (a, b, name, ped = false) => {
    const dx = nodes[b].x - nodes[a].x, dz = nodes[b].z - nodes[a].z, length = Math.hypot(dx, dz);
    return { a, b, name, ped, length, ux: dx / length, uz: dz / length };
  };
  const edges = [E(0, 1, 'Ocean Drive'), E(0, 2, '10th Street'), E(1, 3, '11th Street'), E(0, 2, 'Beach Walk', true)];
  const city = { nodes, edges, edgesNear(x, z, r, out) { for (let i = 0; i < edges.length; i++) out.push(i); return out; } };
  assert.equal(spotPlace(city, 20, 4), 'Ocean Drive at 10th Street');
  assert.equal(spotPlace(city, 190, -3), 'Ocean Drive at 11th Street');
  assert.equal(spotPlace(city, 100, 500), '');
  assert.equal(spotPlace(null, 0, 0), '');
});

// ---- the trip -----------------------------------------------------------------
function fakeGame(over = {}) {
  const toasts = [], on = {};
  const game = {
    city: sbCity(),
    player: { x: 5000, z: 0, heading: 0, wanted: 0, vehicle: null, walker: { x: 5000, z: 0, heading: 0, life: 'ok' } },
    hud: { toast: (t) => toasts.push(t) },
    events: { on: (k, f) => { on[k] = f; }, emit: (k, ...a) => { if (on[k]) on[k](...a); } },
    waypoint: null,
    map: {
      setWaypoint(p) { game.waypoint = p; },
      clearWaypoint() { game.waypoint = null; },
    },
    went: [],
    // The landing itself is core/teleport.js (test/teleport.test.js): here it lands where asked.
    teleportPlayer(x, z, say) { game.went.push({ x, z, say }); game.player.x = x; game.player.z = z; return ''; },
    toasts,
    ...over,
  };
  return game;
}
const SPOT = { x: 5600, z: 300 };
const CODE = encodeSpot('south-beach', SPOT.x, SPOT.z, Math.PI / 2);

test('here(): the code of the player\'s place, or of a point on the map; none indoors', () => {
  const game = fakeGame();
  const spots = createSpots(game);
  const at = spots.here();
  assert.deepEqual({ x: decodeSpot(at.code).x, z: decodeSpot(at.code).z }, { x: 5000, z: 0 });
  assert.equal(at.link, spotLink(at.code));
  assert.ok(at.text.includes(at.link) && at.text.includes(at.code));
  assert.equal(decodeSpot(spots.here(SPOT.x, SPOT.z).code).x, SPOT.x);
  assert.equal(spots.here(SB.crop.x0 - 300, 0), null); // past the edge: nothing to share
  game.interiors = { world: {} };
  assert.equal(spots.here(), null);
});

test('tryCode: not a spot code is left to the other kinds; a good one is the trip', () => {
  const game = fakeGame();
  const spots = createSpots(game);
  assert.equal(spots.tryCode('FREECAR'), null);
  assert.equal(spots.tryCode('PJ-00000-00000'), null);
  assert.equal(spots.tryCode(''), null);
  assert.deepEqual(spots.tryCode('GO-12'), { ok: false, message: SPOT_SAYS.short });
  assert.deepEqual(spots.tryCode('GO-UUUU-UUUU'), { ok: false, message: SPOT_SAYS.bad });
  assert.equal(game.went.length, 0);
  const r = spots.tryCode(' ' + CODE.toLowerCase() + ' ');
  assert.equal(r.ok, true);
  assert.deepEqual({ x: game.went[0].x, z: game.went[0].z }, SPOT);
  assert.deepEqual(game.toasts, ['Arrived at the shared spot']);
  assert.equal(game.player.walker.heading, Math.PI / 2); // on foot: facing as the friend did
  // Another map's spot, or one past the edge, moves nobody.
  assert.deepEqual(spots.tryCode(encodeSpot('miami-downtown', 0, 0)), { ok: false, message: SPOT_SAYS.map });
  assert.deepEqual(spots.tryCode(encodeSpot('south-beach', 0, 0)), { ok: false, message: SPOT_SAYS.edge });
  assert.equal(game.went.length, 1);
});

test('the trip is refused while wanted, in a mission or job, and indoors; the landing may refuse too', () => {
  const cases = [
    [(g) => { g.player.wanted = 2; }, REFUSED_WANTED],
    [(g) => { g.story = { active: 'B2' }; }, SPOT_BUSY],
    [(g) => { g.story = { active: 'A1' }; g.coldOpen = { running: true }; }, SPOT_BUSY],
    [(g) => { g.jobs = { active: true }; }, SPOT_BUSY],
    [(g) => { g.activities = { active: {} }; }, SPOT_BUSY],
    [(g) => { g.streetEvents = { active: true }; }, SPOT_BUSY],
    [(g) => { g.sidejobs = { active: true }; }, SPOT_BUSY],
    [(g) => { g.interiors = { world: {} }; }, SPOT_INDOORS],
    [(g) => { g.teleportPlayer = () => 'No safe spot near there'; }, 'No safe spot near there'],
  ];
  for (const [set, why] of cases) {
    const game = fakeGame();
    set(game);
    const spots = createSpots(game);
    assert.deepEqual(spots.tryCode(CODE), { ok: false, message: why });
    assert.equal(game.went.length, 0);
  }
});

test('a link: the spot waits for play to begin, then the player is there; the address is cleaned', () => {
  const game = fakeGame();
  let url = null;
  const location = { search: '?go=' + CODE + '&corner=grip', pathname: '/gtdrv/', hash: '' };
  const spots = createSpots(game, { location, history: { state: null, replaceState: (s, t, u) => { url = u; } } });
  assert.equal(url, '/gtdrv/?corner=grip');
  assert.equal(spots.waiting, true);
  assert.ok(spots.titleLine);
  assert.equal(spots.opensLater, false);
  assert.equal(spots.arrive(), true);
  assert.deepEqual({ x: game.went[0].x, z: game.went[0].z }, SPOT);
  assert.equal(spots.waiting, false);
  assert.equal(spots.arrive(), false); // once
  assert.equal(game.went.length, 1);
});

test('a link in a new game: the opening plays first, the spot is the GPS pin, said when the mission ends', () => {
  const game = fakeGame({ coldOpen: { ready: () => true, running: false } });
  const spots = createSpots(game, { location: { search: '?go=' + CODE } });
  assert.equal(spots.opensLater, true);
  assert.equal(spots.arrive({ opening: true }), false);
  assert.equal(game.went.length, 0);
  assert.deepEqual(game.waypoint, { x: SPOT.x, z: SPOT.z, label: SPOT_LABEL });
  assert.equal(game.toasts.length, 0); // the opening says one thing at a time
  game.events.emit('storyResult');
  for (let i = 0; i < 60 * 5; i++) spots.fixedUpdate(1 / 60);
  assert.deepEqual(game.toasts, [SPOT_PINNED]);
});

test('a link that cannot be followed says why and moves nobody', () => {
  for (const [code, why] of [[encodeSpot('miami-downtown', 0, 0), SPOT_SAYS.map], ['GO-UUUU-UUUU', SPOT_SAYS.bad], ['hello', SPOT_SAYS.bad], [encodeSpot('south-beach', 0, 0), SPOT_SAYS.edge]]) {
    const game = fakeGame();
    const spots = createSpots(game, { location: { search: '?go=' + code } });
    assert.equal(spots.waiting, false);
    assert.equal(spots.titleLine, '');
    assert.equal(spots.arrive(), false);
    assert.deepEqual(game.toasts, [why]);
    assert.equal(game.went.length, 0);
  }
  // Wanted on arrival (a saved chase): the spot becomes the GPS pin.
  const game = fakeGame();
  game.player.wanted = 1;
  const spots = createSpots(game, { location: { search: '?go=' + CODE } });
  assert.equal(spots.arrive(), false);
  assert.equal(game.waypoint.label, SPOT_LABEL);
  assert.equal(game.went.length, 0);
});
