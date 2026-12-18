// Hidden spots (world/hiddenspots.js, systems/hiddenspots.js): the Shaare
// Ezra door on West 41st Street plays Forshay Minyan Rush. The door stands
// on open ground in front of the street face, the first visit is a
// discovery, the game stops while the minigame is open and goes on after.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld, fillCollision } from '../src/world/collision.js';
import { inside } from '../src/world/landmarkshapes.js';
import {
  HIDDEN_SPOTS, spotsIn, spotAt, doorOf, sanitizeSpots, loadSpots, saveSpots, SPOTS_KEY, SPOT_BONUS, SPOT_R,
} from '../src/world/hiddenspots.js';
import { createHiddenSpots } from '../src/systems/hiddenspots.js';

const beach = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/miami-beach.json', import.meta.url), 'utf8')), { region: 'miami-beach' });

test('hidden spots: Shaare Ezra stands on the Beach map, its door on open ground at the 41st Street face', () => {
  const spots = spotsIn(beach);
  // The Beach preview builds Shaare Ezra and the Deco Vault (the Grand Crescent is north of its crop).
  assert.deepEqual(spots.map((s) => s.def.id), ['shaare-ezra', 'vault-stacks']);
  const s = spots[0], def = HIDDEN_SPOTS[0];
  assert.ok(!inside(def.poly, s.x, s.z), 'the door spot is outside the building');
  // In front of the street face: south of the building (41st Street runs below it), near 945 W 41st St.
  assert.ok(Math.hypot(s.x - 4500.2, s.z - -3718) < 2.5, `door at ${s.x.toFixed(1)}, ${s.z.toFixed(1)}`);
  assert.ok(Math.sin(s.heading) < 0, 'facing the door looks north, into the building');
  // A walker can stand there: nothing solid at the spot.
  const col = fillCollision(beach, createCollisionWorld());
  assert.equal(col.heightAt(s.x, s.z), 0, 'nothing built on the door spot');
  const r = col.resolveCircle(s.x, s.z, 0.35);
  assert.ok(Math.hypot(r.x - s.x, r.z - s.z) < 0.05, 'a walker stands there unpushed');
});

// South Beach (the launch map): all three doors, each on open ground a
// walker reaches, outside its building, off the road.
const sb = createMiamiCity(JSON.parse(fs.readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });

test('hidden spots: South Beach holds all three, each door on open ground off the road', () => {
  const spots = spotsIn(sb);
  assert.deepEqual(spots.map((s) => s.def.id), ['shaare-ezra', 'vault-stacks', 'crescent-cellar']);
  const col = fillCollision(sb, createCollisionWorld());
  for (const s of spots) {
    assert.ok(!inside(s.def.poly, s.x, s.z), s.def.id + ' door outside the building');
    assert.ok(sb.isLand(s.x, s.z) && !sb.onRoad(s.x, s.z) && !sb.inBuilding(s.x, s.z, 0.3), s.def.id + ' open ground');
    assert.equal(col.heightAt(s.x, s.z), 0, s.def.id + ' nothing built on the door spot');
    const r = col.resolveCircle(s.x, s.z, 0.35);
    assert.ok(Math.hypot(r.x - s.x, r.z - s.z) < 0.05, s.def.id + ' a walker stands there unpushed');
    assert.ok(s.def.prompt && s.def.prompt.startsWith('Tap ENTER'), s.def.id);
    assert.ok(s.def.page || (s.def.note && s.def.note.length < 140), s.def.id + ' a minigame or a discovery line');
  }
  for (let i = 0; i < spots.length; i++) {
    for (let j = i + 1; j < spots.length; j++) assert.ok(Math.hypot(spots[i].x - spots[j].x, spots[i].z - spots[j].z) > 500, 'spread out');
  }
});

test('hidden spots: none on the island, and the finder reaches only SPOT_R', () => {
  assert.deepEqual(spotsIn({ buildings: [] }), []);
  const d = doorOf(HIDDEN_SPOTS[0]), spots = [{ def: HIDDEN_SPOTS[0], ...d }];
  assert.ok(spotAt(spots, d.x + SPOT_R - 0.1, d.z));
  assert.equal(spotAt(spots, d.x + SPOT_R + 0.1, d.z), null);
});

test('hidden spots: the saved record keeps only known ids', () => {
  assert.deepEqual(sanitizeSpots({ found: ['shaare-ezra', 'x', 'shaare-ezra', 5], plays: -3 }), { found: ['shaare-ezra'], plays: 0 });
  assert.deepEqual(sanitizeSpots('junk'), { found: [], plays: 0 });
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveSpots(storage, { found: ['shaare-ezra'], plays: 2 });
  assert.deepEqual(loadSpots(storage), { found: ['shaare-ezra'], plays: 2 });
  mem.set(SPOTS_KEY, '{broken');
  assert.deepEqual(loadSpots(storage), { found: [], plays: 0 });
});

function fakeGame(def = HIDDEN_SPOTS[0], city = beach) {
  const d = doorOf(def);
  const calls = [], points = [], toasts = [];
  const game = {
    city,
    paused: false,
    player: { vehicle: null, walker: { x: d.x + 1, z: d.z, life: 'ok' }, wanted: 0 },
    police: { stars: 0 },
    events: { emit: (n, v) => calls.push([n, v]) },
    loop: { stop: () => calls.push(['stop']), start: () => calls.push(['start']) },
    hud: { toast: (t) => toasts.push(t) },
    score: { add: (p) => points.push(p) },
  };
  return { game, calls, points, toasts };
}
const steps = (sys, n = 6) => { for (let i = 0; i < n; i++) sys.fixedUpdate(1 / 60); };

test('hidden spots: ENTER at the door plays the minigame, the first visit is a discovery, Leave goes back', () => {
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const { game, calls, points, toasts } = fakeGame();
  const sys = createHiddenSpots(game, storage);
  steps(sys);
  assert.match(sys.prompt, /Shaare Ezra/);
  assert.equal(sys.use(), true);
  assert.equal(sys.isOpen(), true);
  assert.equal(game.paused, true);
  assert.deepEqual(points, [SPOT_BONUS]);
  assert.match(toasts[0], /Hidden spot found: Shaare Ezra/);
  assert.ok(calls.some((c) => c[0] === 'stop'));
  assert.deepEqual(sys.names(), ['Shaare Ezra']);
  sys.close();
  assert.equal(sys.isOpen(), false);
  assert.equal(game.paused, false);
  assert.deepEqual(calls.filter((c) => c[0] === 'pause').map((c) => c[1]), [true, false]);
  assert.ok(calls.some((c) => c[0] === 'start'));
  // A second visit plays again without a second bonus; the record survives a reload.
  sys.use();
  sys.close();
  assert.deepEqual(points, [SPOT_BONUS]);
  assert.deepEqual(loadSpots(storage), { found: ['shaare-ezra'], plays: 2 });
});

test('hidden spots: a door with no minigame shows its discovery line once, play goes on', () => {
  const mem = new Map(), storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  const def = HIDDEN_SPOTS.find((q) => q.id === 'vault-stacks');
  const { game, calls, points, toasts } = fakeGame(def, sb);
  const sys = createHiddenSpots(game, storage);
  steps(sys);
  assert.equal(sys.prompt, def.prompt);
  assert.equal(sys.use(), true);
  assert.equal(sys.isOpen(), false, 'no frame');
  assert.equal(game.paused, false, 'the game never stops');
  assert.ok(!calls.some((c) => c[0] === 'stop' || c[0] === 'pause'));
  assert.deepEqual(points, [SPOT_BONUS]);
  assert.equal(toasts.length, 1);
  assert.match(toasts[0], /^Hidden spot found: The Vault Stacks/);
  assert.ok(toasts[0].includes(def.note));
  sys.use();
  assert.deepEqual(points, [SPOT_BONUS], 'no second bonus');
  assert.ok(toasts[1].startsWith('The Vault Stacks: '));
  assert.deepEqual(loadSpots(storage), { found: ['vault-stacks'], plays: 2 });
});

test('hidden spots: no door in a car, with a wanted level or away from it', () => {
  const { game } = fakeGame();
  const sys = createHiddenSpots(game, null);
  game.police.stars = 2;
  steps(sys);
  assert.equal(sys.prompt, null);
  assert.equal(sys.use(), false);
  game.police.stars = 0;
  game.player.vehicle = {};
  steps(sys);
  assert.equal(sys.prompt, null);
  game.player.vehicle = null;
  game.player.walker.x += 10;
  steps(sys);
  assert.equal(sys.prompt, null);
  assert.equal(game.paused, false);
});

test('hidden spots: the minigame page stays offline', () => {
  const html = fs.readFileSync(new URL('../public/minyan/index.html', import.meta.url), 'utf8');
  const js = fs.readFileSync(new URL('../public/minyan/game.js', import.meta.url), 'utf8');
  for (const text of [html, js]) {
    assert.ok(!/https?:\/\//.test(text.replace(/<!--[\s\S]*?-->/g, '')), 'no address of another site');
    assert.ok(!/\bfetch\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon/.test(text), 'no network calls');
  }
  assert.match(html, /connect-src 'none'/);
  assert.match(html, /<script src="game.js"><\/script>/);
  assert.match(js, /palmjacked-minigame-exit/);
});
