// The street ahead of a fast car goes before a tile to the side that was
// already half built (render/realcity.js update), and the streamer's cold
// start (stream.cold) is the same start whatever streamed before it.
// Smoke's 80 m/s check (scripts/play-lab/graphics.mjs) failed one run in
// three on the runners until 0.58.72: the drive began with a side tile half
// built, as far along as the machine had got, and that tile was finished
// before the street ahead was begun. This is that drive in node, on a work
// count (one clock reading = 0.01 ms, as there).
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

test('at 80 m/s from a cold start the street ahead is built before a half-built side tile, the same after any history', () => {
  const warn = console.warn;
  console.warn = () => {};
  let group;
  try { group = buildRealCity(city, createCollisionWorld(), { textures: tex, startNear: -1 }); } finally { console.warn = warn; }
  const ud = group.userData, st = ud.stream;
  ud.tier = 1;
  const { x, z } = city.spawn;
  const sign = x < (city.bounds.x0 + city.bounds.x1) / 2 ? 1 : -1;
  const at = { position: { x, y: 3, z } };
  let work = 0;
  st.setWorkClock(() => (work += 0.01));
  st.stats.groundDrive = true;
  st.stats.busy = false;
  // standing: frames the car stands at the start first, the streamer on a tile to the side.
  const drive = (standing) => {
    // (From 0 each time: the count's rounding moves a slice's end by a reading as it grows.)
    work = 0;
    st.cold();
    st.flush(at, 150);
    st.stats.speed = 0;
    const b0 = st.stats.built;
    for (let i = 0; i < standing; i++) st.update(at, 3, undefined, false, null);
    const stoodBuilt = st.stats.built - b0;
    st.stats.speed = 80;
    const cam = { position: { x, y: 3, z } }, lead = { x, z };
    const done = [];
    let bad = 0, first = -1, last = st.stats.built;
    for (let i = 0; i <= 360; i++) {
      cam.position.x = x + sign * i * 80 / 30;
      lead.x = cam.position.x + sign * 220;
      st.update(cam, 3, undefined, false, lead);
      if (st.stats.built !== last) { last = st.stats.built; done.push(i); }
      const k = st.tileOf(cam.position.x, z), t = st.tiles[k];
      if (st.stats.hold || !t.group || !t.shown || !st.nearMask[k]) { bad++; if (first < 0) first = i; }
    }
    return { stoodBuilt, bad, first, done: done.join(' ') };
  };
  const runs = [0, 20, 30, 60].map(drive);
  // Another history first: the far end of the path streamed in, caches warm.
  st.flush({ position: { x: x + sign * 900, y: 3, z } });
  const again = [0, 20, 30, 60].map(drive);
  st.setWorkClock(null);
  console.log(`# 80 m/s from a cold start, tiles finished at frames: ${runs.map((r, i) => `[stood ${[0, 20, 30, 60][i]}: ${r.done}]`).join(' ')}`);
  assert.equal(runs[1].stoodBuilt, 0, 'after 20 standing frames the side tile is still half built');
  for (const r of runs) assert.equal(r.bad, 0, `the car entered an unfinished tile (frame ${r.first}; tiles finished at ${r.done})`);
  assert.deepEqual(again, runs, 'a cold start gives the same drive whatever was streamed before it');
});
