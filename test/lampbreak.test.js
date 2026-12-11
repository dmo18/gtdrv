// A lamp sheared on Ocean Drive by 10th Street (QA report 0.48.2,
// PJ-REG-03): the post stood drawn through the car because its tile was
// drawn again only after every new street tile ahead had been built. Now
// a shown tile with a broken prop is built before any new tile.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createMiamiCity } from '../src/world/miami.js';
import { createCollisionWorld } from '../src/world/collision.js';
import { buildRealCity } from '../src/render/realcity.js';

const region = 'south-beach';
const city = createMiamiCity(JSON.parse(fs.readFileSync(new URL(`../src/world/data/${region}.json`, import.meta.url), 'utf8')), { region });
const rect = { u0: 0, u1: 1, v0: 0, v1: 1, w: 64, h: 64 };
const rects = new Proxy({}, { get: (o, k) => (typeof k === 'string' ? rect : undefined) });
const tex = new Proxy({}, { get: (o, k) => (k === 'decals' || k === 'details' ? { rects } : {}) });

test('a sheared lamp\'s tile is drawn again before the new tiles ahead', () => {
  let lamp = null, bd = Infinity;
  for (const p of city.props) {
    if (p.type !== 'lamp' || p.kit !== 'oceandrive') continue;
    const d = Math.hypot(p.x - 4943, p.z + 29);
    if (d < bd) { bd = d; lamp = p; }
  }
  assert.ok(lamp && bd < 5, 'the beach-side lamp by 10th Street');
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try { group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 }); } finally { console.warn = warn; }
  const st = group.userData.stream;
  const cam = { position: { x: lamp.x - 4, y: 3, z: lamp.z - 10 } };
  // Only the lamp's tile is built: every other tile in reach is still to come.
  st.update({ position: { x: lamp.x, y: 0, z: lamp.z } }, Infinity, 1, true);
  const k = st.tileOf(lamp.x, lamp.z), t = st.tiles[k];
  assert.ok(t.group, 'the lamp tile is built');
  st.update(cam, 0); // shown, nothing built
  assert.ok(t.shown);
  let broken = true;
  city.propBroken = (x, z) => broken && Math.hypot(x - lamp.x, z - lamp.z) < 0.6;
  const g0 = t.group, built0 = st.stats.built;
  st.propBreak(lamp.x, lamp.z);
  let n = 0;
  while (n < 600 && t.group === g0) { st.update(cam, 3); n++; }
  assert.ok(t.group !== g0, `built again without the lamp (${n} frames)`);
  // (Its beach tile, when the lamp stands on one, is drawn again too.)
  assert.ok(st.stats.built - built0 <= 2, `the lamp tile went first: ${st.stats.built - built0} tiles built`);
  while (n < 600 && t.oldGroup) { st.update(cam, 3); n++; }
  assert.ok(!t.oldGroup, `the old tile with the standing lamp is gone (${n} frames)`);
  broken = false;
  delete city.propBroken;
});
