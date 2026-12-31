// Occupant audit (D 2026-12-30, 0.58.117: "look at guy sticking out of car"):
// the player's seated figure must be inside every drivable car, as drawn.
// The real game in headless Chromium, started through Play, on Low, Normal
// and High. For every car spec the player is seated in it and the game draws
// with its own draw (never a forced matrix update: the fault was a matrix the
// game's scene walk kept stale), in three states: just entered, back from the
// Cockpit view, and after the figure was bound again in its rest pose (an
// outfit change, personmesh.js dressPerson). Measured from the figure's
// vertices as the renderer skinned them:
//   stale    the bones drawn differ from the bones the pose asks for
//   exposed  closed cars: a vertex of the figure with no body or glass over it
//   outside  a vertex beyond the body's length or width
//   high     open cars and bikes: the head too far over the car
// node scripts/occupant-audit.mjs [--no-build] [--dist dir] [--cars id,id] [--tiers Low,High] [--out file.json]
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';
import { VEHICLE_SPECS } from '../src/entities/vehicle.js';
import { styleFor } from '../src/render/carbody.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const dist = path.resolve(opt('--dist', path.join(here, '..', 'dist', 'occupant-audit')));
const only = opt('--cars', '').split(',').filter(Boolean);
const QUALITY = { Low: 0.75, Normal: 1, High: 1.25 };
const tiers = opt('--tiers', 'Low,Normal,High').split(',').filter((t) => t in QUALITY);
const outFile = opt('--out', '');

// Limits (meters). STALE: drawn bones against posed bones. EXPOSED: the share
// of the figure's vertices with nothing over them in a closed car, and how
// far the highest of those may stand over the body's top (a fingertip at a
// window gap is not a head through the roof). OUT: beyond the body's box.
// OPEN_OVER: an open car's or a bike's rider over the body's top.
export const LIMITS = { stale: 0.005, exposedShare: 0.02, exposedOver: 0.0, out: 0.05, openOver: 0.6, bikeOver: 1.0 };

// Open faults: cars this audit fails that are not fixed yet. They are printed
// on every run and do not fail it; a car on this list that passes fails the
// run, so the list cannot go stale. Never add a car here to get a green run:
// fix the seat. (2026-12-30: the Stockman, the Ironbark and the Larkfield were
// found by the first run and fixed by seatdriver.js fitUnderRoof; none is open.)
export const KNOWN = {};

const cars = Object.values(VEHICLE_SPECS)
  .filter((s) => (!s.kind || s.kind === 'car') && (!only.length || only.includes(s.id)))
  .map((s) => ({ id: s.id, label: s.label || s.id, bike: s.body === 'bike', open: !!styleFor(s).open }));

/** One car, one state, judged against the limits: the list of what is wrong (empty: fine). Pure. */
export function judge(m, car, L = LIMITS) {
  const bad = [];
  if (!m.visible) return ['no driver drawn'];
  if (m.stale > L.stale) bad.push(`drawn ${(m.stale * 3.28).toFixed(2)} ft away from its pose`);
  if (car.bike) {
    if (m.over > L.bikeOver) bad.push(`rider ${(m.over * 3.28).toFixed(2)} ft over the bike`);
    return bad;
  }
  if (m.outX > L.out || m.outZ > L.out) bad.push(`${(Math.max(m.outX, m.outZ) * 3.28).toFixed(2)} ft outside the body`);
  if (car.open) {
    if (m.over > L.openOver) bad.push(`head ${(m.over * 3.28).toFixed(2)} ft over the open car`);
  } else if (m.exposedTop || m.exposedShare > L.exposedShare || m.over > L.exposedOver) {
    bad.push(`through the roof or body (${(m.exposedShare * 100).toFixed(0)}% of the figure uncovered, top ${(m.over * 3.28).toFixed(2)} ft over the body)`);
  }
  return bad;
}

// In the page: the figure of the player's car as the last draw skinned it.
function measure() {
  const g = window.__rw;
  const v = g.player.vehicle, sd = g.seatDriver, ud = v.mesh.userData;
  const P = sd.mesh.userData.person;
  const V = g.camera.position.constructor;
  const visible = !!(sd.holder.visible && sd.holder.parent);
  if (!visible) return { visible };
  const frame = ud.body || ud.rig || v.mesh; // the body's own frame (it rolls with the rig)
  const inv = frame.matrixWorld.clone().invert();
  const skin = P.lod.levels.map((l) => l.object).find((o) => o.visible) || P.skin;
  // The figure's vertices in the body's frame, from the bone matrices of the last draw.
  const pos = skin.geometry.attributes.position, n = pos.count;
  const pts = new Float32Array(n * 3);
  const p = new V();
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity, top = -Infinity, topI = 0;
  for (let i = 0; i < n; i++) {
    skin.getVertexPosition(i, p);
    p.applyMatrix4(skin.matrixWorld).applyMatrix4(inv);
    pts[i * 3] = p.x; pts[i * 3 + 1] = p.y; pts[i * 3 + 2] = p.z;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;
    if (p.y > top) { top = p.y; topI = i; }
  }
  // The body and the glass over the figure: triangles whose plan reaches the figure's.
  const shells = [];
  if (ud.body && ud.body.geometry) shells.push(ud.body.geometry);
  const gl = (ud.glassLevels && ud.glassLevels[0]) || (ud.glass && ud.glass.levels && ud.glass.levels[0] && ud.glass.levels[0].object);
  if (gl && gl.geometry) shells.push(gl.geometry);
  let bMinX = Infinity, bMaxX = -Infinity, bMinZ = Infinity, bMaxZ = -Infinity, bTop = -Infinity;
  const tris = [];
  for (const geo of shells) {
    const a = geo.attributes.position, idx = geo.index;
    const cnt = idx ? idx.count : a.count;
    for (let t = 0; t < cnt; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      const x0 = a.getX(i0), y0 = a.getY(i0), z0 = a.getZ(i0), x1 = a.getX(i1), y1 = a.getY(i1), z1 = a.getZ(i1), x2 = a.getX(i2), y2 = a.getY(i2), z2 = a.getZ(i2);
      if (geo === shells[0]) {
        bMinX = Math.min(bMinX, x0, x1, x2); bMaxX = Math.max(bMaxX, x0, x1, x2);
        bMinZ = Math.min(bMinZ, z0, z1, z2); bMaxZ = Math.max(bMaxZ, z0, z1, z2);
        bTop = Math.max(bTop, y0, y1, y2);
      }
      if (Math.max(x0, x1, x2) < minX || Math.min(x0, x1, x2) > maxX || Math.max(z0, z1, z2) < minZ || Math.min(z0, z1, z2) > maxZ) continue;
      tris.push(x0, y0, z0, x1, y1, z1, x2, y2, z2);
    }
  }
  // Covered: some triangle is straight over the vertex.
  const covered = (i) => {
    const x = pts[i * 3], y = pts[i * 3 + 1], z = pts[i * 3 + 2];
    for (let t = 0; t < tris.length; t += 9) {
      const x0 = tris[t], z0 = tris[t + 2], x1 = tris[t + 3], z1 = tris[t + 5], x2 = tris[t + 6], z2 = tris[t + 8];
      const d = (z1 - z2) * (x0 - x2) + (x2 - x1) * (z0 - z2);
      if (d === 0) continue;
      const u = ((z1 - z2) * (x - x2) + (x2 - x1) * (z - z2)) / d;
      const w = ((z2 - z0) * (x - x2) + (x0 - x2) * (z - z2)) / d;
      if (u < 0 || w < 0 || u + w > 1) continue;
      if (u * tris[t + 1] + w * tris[t + 4] + (1 - u - w) * tris[t + 7] >= y - 0.01) return true;
    }
    return false;
  };
  let exposed = 0;
  for (let i = 0; i < n; i++) if (!covered(i)) exposed++;
  // Stale: the head, the hips and both hands as drawn against a full recompute of the same pose.
  const bones = [P.head, P.body, P.elbowL, P.elbowR];
  const drawn = bones.map((b) => new V().setFromMatrixPosition(b.matrixWorld));
  v.mesh.updateMatrixWorld(true);
  let stale = 0;
  bones.forEach((b, i) => { stale = Math.max(stale, drawn[i].distanceTo(p.setFromMatrixPosition(b.matrixWorld))); });
  const r = (x) => Math.round(x * 1000) / 1000;
  return {
    visible, seat: [r(sd.holder.position.x), r(sd.holder.position.y), r(sd.holder.position.z)], verts: n, bodyVerts: ud.body && ud.body.geometry ? ud.body.geometry.attributes.position.count : 0,
    stale: r(stale), exposedShare: r(exposed / n), exposedTop: !covered(topI), over: r(Math.max(0, top - bTop)),
    outX: r(Math.max(0, bMinX - minX, maxX - bMaxX)), outZ: r(Math.max(0, bMinZ - minZ, maxZ - bMaxZ)),
  };
}

async function run() {
  let chromium;
  try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }
  if (!args.includes('--no-build')) await buildGame({ outDir: dist });
  const srv = await serve(0, dist);
  const base = `http://127.0.0.1:${srv.address().port}/`;
  const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const rows = [];
  const errors = [];
  try {
    for (const tier of tiers) {
      // A small picture: the audit reads geometry, the draws only have to run the game's own scene walk.
      const ctx = await br.newContext({ viewport: { width: 320, height: 148 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
      await ctx.addInitScript((q) => {
        localStorage.setItem('rustwater.save.v1', JSON.stringify({ settings: { quality: q, qualityBenchmarked: true, qualityChosen: true } }));
      }, QUALITY[tier]);
      const pg = await ctx.newPage();
      pg.on('pageerror', (e) => errors.push(`${tier}: ${e.message}`));
      await pg.goto(`${base}?map=south-beach`);
      await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 180000 });
      await pg.waitForTimeout(500);
      await pg.evaluate(() => document.getElementById('play').click());
      await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 180000 });
      const drawn = await pg.evaluate(() => {
        const g = window.__rw;
        g.loop.stop();
        if (g.graphics && 'adaptive' in g.graphics) g.graphics.adaptive = false; // the tier asked for, not a stepped-down one
        g.__oa = (n) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (i >= n - 2) g.draw(1, 1 / 60); } };
        g.__oa(150); // past the opening's camera sweep
        return g.cityMesh.userData.tier;
      });
      // The opening's own car first (the state D saw), then every spec.
      const list = [{ id: '', label: 'opening car', first: true }, ...cars];
      for (const car of list) {
        const ok = await pg.evaluate(async (c) => {
          const g = window.__rw;
          if (!c.first) {
            const pv = g.player.vehicle;
            const v = g.debug.spawnCar(c.id, pv.x, pv.z, pv.heading);
            g.enterVehicle(v);
            pv.x += 60;
            // The car's real model and glass arrive a moment later (a stand-in body
            // first): wait until nothing is loading and the body has stopped changing.
            let last = '', same = 0;
            for (let i = 0; i < 100 && same < 3; i++) {
              g.step(1 / 60);
              g.draw(1, 1 / 60);
              await new Promise((r) => setTimeout(r, 80));
              const b = v.mesh && v.mesh.userData.body;
              const id = b && b.geometry ? b.geometry.uuid : '';
              same = id && id === last && !(g.debug.modelsPending && g.debug.modelsPending()) ? same + 1 : 0;
              last = id;
            }
            if (g.player.vehicle !== v) return null;
          }
          g.chase.setView('Chase');
          g.__oa(4);
          // Measured on the authored bodies (the earlier cars loaded their packs); a car met
          // on its stand-in body in play is not covered here.
          const s = g.player.vehicle.spec;
          return { id: s.id, label: s.label || s.id };
        }, car);
        if (!ok) { rows.push({ tier, car: car.id, label: car.label, state: 'enter', bad: ['could not seat the player'] }); continue; }
        const spec = cars.find((c) => c.id === ok.id) || { id: ok.id, label: ok.label, bike: false, open: false };
        const label = car.first ? `${ok.label} (opening)` : ok.label;
        const states = [
          ['entered', () => {}],
          ['back from Cockpit', () => { const g = window.__rw; g.chase.setView('Cockpit'); g.__oa(4); g.chase.setView('Chase'); g.__oa(4); }],
          // What an outfit change does (personmesh.js dressPerson): the bones in their rest pose, composed by three.js's own walk.
          ['after an outfit change', () => { const g = window.__rw, sd = g.seatDriver, P = sd.mesh.userData.person; const bs = P.skin.skeleton.bones; for (let i = 0; i < bs.length; i++) bs[i].rotation.set(0, 0, 0); P.body.position.set(0, 0, 0); sd.mesh.updateMatrixWorld(true); g.__oa(4); }],
        ];
        for (const [state, act] of states) {
          await pg.evaluate(act);
          const m = await pg.evaluate(measure);
          rows.push({ tier, drawnTier: drawn, car: ok.id, label, state, ...m, bad: judge(m, spec) });
        }
      }
      console.log(`${tier}: ${rows.filter((r) => r.tier === tier).length} checks ran.`); // progress, so a run cut off by a time limit shows how far it got
      await ctx.close();
    }
  } finally {
    await br.close();
    srv.close();
  }
  const known = rows.filter((r) => r.bad.length && KNOWN[r.car]);
  const bad = rows.filter((r) => r.bad.length && !KNOWN[r.car]);
  // A listed car with no fault left, on every level that ran: the list is out of date.
  for (const id of Object.keys(KNOWN)) {
    const mine = rows.filter((r) => r.car === id);
    if (mine.length && !mine.some((r) => r.bad.length)) bad.push({ tier: 'all', label: id, state: 'known list', bad: ['passes now: remove it from KNOWN'] });
  }
  const want = tiers.length * (cars.length + 1) * 3;
  console.log(`Occupant audit: ${rows.length} of ${want} checks ran (${cars.length} cars and the opening car, ${tiers.join(', ')}, 3 states), ${bad.length} failed.`);
  for (const r of bad) console.log(`FAIL ${r.tier} ${r.label} ${r.state}: ${r.bad.join('; ')}`);
  for (const r of known) console.log(`KNOWN ${r.tier} ${r.label} ${r.state}: ${r.bad.join('; ')}`);
  for (const e of errors) console.log(`FAIL page error ${e}`);
  if (outFile) fs.writeFileSync(outFile, JSON.stringify({ limits: LIMITS, rows }, null, 1));
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ['## Occupant audit', '', `${rows.length} of ${want} checks ran, ${bad.length} failed, ${known.length} known open faults (${[...new Set(known.map((r) => r.label))].join(', ') || 'none'}).`, ''];
    if (bad.length) { lines.push('| level | car | state | fault |', '|---|---|---|---|'); for (const r of bad.slice(0, 60)) lines.push(`| ${r.tier} | ${r.label} | ${r.state} | ${r.bad.join('; ')} |`); }
    fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n') + '\n');
  }
  // A check that did not run is a failure, never a pass.
  if (bad.length || errors.length || rows.length !== want) process.exit(1);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await run();
