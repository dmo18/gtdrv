// Developer teleport: the hidden About unlock turns it on (and keeps it on),
// and a tap on the map lands the player, or the craft they drive, on the
// nearest safe spot (core/teleport.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEV_KEY, devUnlocked, setDevUnlocked } from '../src/core/devtools.js';
import { planTeleport, teleportMode } from '../src/core/teleport.js';
import { fillAbout, RESET_TAPS } from '../src/ui/title.js';
import { requestFullReset } from '../src/core/reset.js';
import { carOnSpot, SPAWN_GAP } from '../src/core/spawnclear.js';

function memStore(init = {}) {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i) => [...m.keys()][i] ?? null,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); },
  };
}
function domDoc() {
  const el = (tag) => ({
    tag, dataset: {}, children: [], listeners: {}, _text: '', disabled: false,
    appendChild(c) { this.children.push(c); return c; },
    addEventListener(t, f) { (this.listeners[t] ||= []).push(f); },
    click() { for (const f of this.listeners.click || []) f(); },
    get textContent() { return this._text; },
    set textContent(v) { this._text = v; this.children = []; },
  });
  return { createElement: el };
}
const byRole = (root, role) => {
  for (const c of root.children) {
    if (c.dataset.role === role) return c;
    const f = byRole(c, role);
    if (f) return f;
  }
  return null;
};

test('five taps on the version line turn on the dev tools, which stay on until turned off or reset', () => {
  const storage = memStore();
  const doc = domDoc();
  const root = doc.createElement('div');
  fillAbout(doc, root, { version: '1.0.0', storage, onReset() {} });
  assert.equal(devUnlocked(storage), false);
  assert.equal(byRole(root, 'about-dev-h'), null);
  const ver = byRole(root, 'about-version');
  for (let i = 0; i < RESET_TAPS; i++) ver.click();
  assert.equal(devUnlocked(storage), true);
  assert.equal(storage.getItem(DEV_KEY), '1');
  assert.ok(byRole(root, 'about-dev-h'));
  assert.ok(byRole(root, 'about-reset'), 'the same taps still show the full reset');

  // Next visit to About: already unlocked, the section shows without taps.
  const root2 = doc.createElement('div');
  fillAbout(doc, root2, { version: '1.0.0', storage, onReset() {} });
  assert.ok(byRole(root2, 'about-dev-h'));
  assert.ok(byRole(root2, 'about-reset'));
  byRole(root2, 'about-dev-off').click();
  assert.equal(devUnlocked(storage), false);

  // A full reset takes the unlock away like every other game key.
  setDevUnlocked(storage, true);
  requestFullReset(storage, memStore());
  assert.equal(devUnlocked(storage), false);
  assert.equal(devUnlocked(null), false);
});

// A small world: land west of x = 100 (sea east of it), one road along z = 0
// (|z| < 5), a building at x 20..40, z -30..-10.
const city = {
  isLand: (x) => x < 100,
  shoreDist: (x) => 100 - x,
  onRoad: (x, z) => x < 100 && Math.abs(z) < 5,
  inBuilding: (x, z, r = 0) => x > 20 - r && x < 40 + r && z > -30 - r && z < -10 + r,
};
const collision = { resolveCircle: () => ({ hit: false }) };
const car = (x, z, heading = 0) => ({ kind: 'car', x, z, y: 0, heading, spec: { length: 4.6, width: 1.9 } });

test('on foot: lands on a road or sidewalk, a tap in the water lands on the shore', () => {
  const out = {};
  planTeleport(city, collision, [], 50, 0, null, out);
  assert.deepEqual([out.ok, out.mode, out.x, out.z], [true, 'foot', 50, 0]);
  planTeleport(city, collision, [], 30, -20, null, out); // inside the building
  assert.equal(out.ok, true);
  assert.equal(city.inBuilding(out.x, out.z, 0.6), false);
  planTeleport(city, collision, [], 140, 0, null, out); // out at sea
  assert.equal(out.ok, true);
  assert.ok(out.x < 100, 'on land');
});

test('driving: the car lands on the road, clear of other cars and buildings', () => {
  const mine = car(-200, 0);
  const other = car(60, 0);
  const out = {};
  planTeleport(city, collision, [mine, other], 60, 0, mine, out);
  assert.equal(out.ok, true);
  assert.equal(out.mode, 'car');
  assert.ok(Math.abs(out.z) < 5 && out.x < 100);
  assert.ok(Math.hypot(out.x - other.x, out.z - other.z) > 0.5, 'moved off the tap');
  assert.equal(carOnSpot(null, out.x, out.z, out.heading, 2.3, 0.95, SPAWN_GAP, mine, [mine, other]), null, 'not on the other car');
  // Tapped in the sea: the nearest road.
  planTeleport(city, collision, [mine], 120, 0, mine, out);
  assert.equal(out.ok, true);
  assert.ok(out.x < 100 && city.onRoad(out.x, out.z));
  // Tapped on a building: off it, on the road.
  planTeleport(city, collision, [mine], 30, -20, mine, out);
  assert.equal(out.ok, true);
  assert.ok(city.onRoad(out.x, out.z));
});

test('boats go to open water, flying aircraft keep flying over the tap', () => {
  const boat = { kind: 'boat', x: 150, z: 0, heading: 1, spec: { length: 8, width: 3 } };
  const out = {};
  planTeleport(city, collision, [boat], 50, 0, boat, out); // tapped on land
  assert.equal(out.ok, true);
  assert.equal(out.mode, 'boat');
  assert.ok(city.shoreDist(out.x, out.z) < -6);
  const jet = { kind: 'plane', x: 0, z: 0, y: 300, onGround: false, heading: 0.5, spec: { length: 15, width: 12 } };
  assert.equal(teleportMode(jet), 'air');
  planTeleport(city, collision, [jet], 30, -20, jet, out);
  assert.deepEqual([out.ok, out.x, out.z, out.heading], [true, 30, -20, 0.5]);
  const parked = { kind: 'plane', x: 0, z: 0, y: 0, onGround: true, spec: { length: 9, width: 11 } };
  assert.equal(teleportMode(parked), 'car');
  assert.equal(teleportMode(null), 'foot');
  planTeleport(city, collision, [], NaN, 0, null, out);
  assert.equal(out.ok, false);
});
