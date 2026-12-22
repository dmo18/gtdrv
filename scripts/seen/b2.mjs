// B2 Better people (docs/DESIGN_SB.md B2): the proof in the running game.
// Run: npm run seen -- b2   (South Beach is the default map)
//   - close pictures of the clips on staged figures (peds.stage: drawn by the
//     same code as the player and the pedestrians, walking on the spot):
//     walk, run, idle, sit;
//   - a real seated pedestrian at a bench and the real crowd on Ocean Drive;
//   - numbers: draw calls and triangles that 40 visible people add (Normal
//     and Low tier), how many of them are skinned, draw time, and simulation
//     steps per second with the street crowd alive.
// --quick: skips the wait for a seated pedestrian.
import { join } from 'node:path';

export const item = 'b2';
const pic = (name) => join(process.cwd(), `docs/preview/seen-b2-${name}.png`);

const MAX_CALLS_40 = 16; // the tier's skinned people plus the one crowd call (was 40)
const MAX_TRIS_40 = 45000; // was about 80,000 (40 near bodies)

export async function run(h) {
  const page = h.page;
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const T0 = Date.now();
  const log = (m) => console.log(`[b2 ${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);

  const od = await page.evaluate(() => { const s = window.__rw.city.spawn; return { x: s.x, z: s.z, h: s.heading || 0 }; });
  await h.at(od.x, od.z, od.h);
  await h.steps(120, 20);

  // Stage `list` (offsets along the view: f forward, r right, in meters), let the
  // clips settle, then look from (cf, cr, cy) at (tf, tr, ty) and save a picture.
  const closeUp = async (name, list, cam, settle = 90) => {
    await page.evaluate(([list, settle]) => {
      const g = window.__rw, p = g.player, hd = p.walker && p.mode === 'foot' ? p.walker.heading : p.vehicle ? p.vehicle.heading : 0;
      const fx = Math.cos(hd), fz = Math.sin(hd);
      window.__b2 = { x: p.x, z: p.z, fx, fz };
      g.peds.stage(list.map((it) => ({ ...it, x: p.x + fx * it.f - fz * it.r, z: p.z + fz * it.f + fx * it.r, heading: hd + (it.turn || 0) })));
      g.draw(1, 1 / 60);
      for (let i = 0; i < settle; i++) g.peds.render(1); // clip time only: a full draw is slow in software
    }, [list, settle]);
    const view = () => page.evaluate(([c]) => {
      const g = window.__rw, o = window.__b2;
      g.draw(1, 1 / 60);
      const at = (f, r) => [o.x + o.fx * f - o.fz * r, o.z + o.fz * f + o.fx * r];
      const [cx, cz] = at(c.cf, c.cr), [tx, tz] = at(c.tf, c.tr);
      g.camera.position.set(cx, c.cy, cz);
      g.camera.lookAt(tx, c.ty, tz);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
    }, [cam]);
    await view();
    const path = pic(name);
    await page.screenshot({ path });
    h.pics.push(path);
    return path;
  };

  // Five figures in a file, seen from the side.
  // (Beside the player's car, on its right, so the car is behind the camera.)
  const row = (act, speed, looks) => looks.map((look, i) => ({ f: -2 + i * 1.25, r: 8.4, act, speed, look }));
  const side = { cf: 0.5, cr: 4.6, cy: 1.2, tf: 0.5, tr: 8.4, ty: 0.95 };
  await closeUp('walk', row('walk', 1.4, [0, 10, 13, 2, 18]), side);
  log('walk');
  await closeUp('run', row('run', 5, [12, 11, 4, 16, 6]), side);
  log('run');
  // Idle, waiting and chatting, turned toward the camera.
  const quarter = { cf: -1.2, cr: 4.8, cy: 1.4, tf: 0.8, tr: 8.4, ty: 0.95 };
  const T = -Math.PI / 2; // facing the camera side
  await closeUp('idle', [
    { f: -1.4, r: 8.6, act: 'idle', look: 5, turn: T - 0.3 }, { f: -0.3, r: 8.1, act: 'wait', look: 15, turn: T },
    { f: 0.8, r: 8.5, act: 'chat', look: 9, turn: T + 1.3 }, { f: 1.6, r: 8.4, act: 'chat', look: 19, turn: T - 1.7 },
    { f: 2.8, r: 8.2, act: 'idle', look: 1, turn: T + 0.4 },
  ], quarter, 200);
  log('idle');
  await closeUp('sit', [
    { f: -1.2, r: 8.4, act: 'sit', look: 3, turn: T - 0.7 }, { f: -0.1, r: 8.4, act: 'sit', look: 13, turn: T - 0.7 },
    { f: 1.0, r: 8.4, act: 'sit', look: 17, turn: T + 0.9 }, { f: 2.1, r: 8.4, act: 'sit', look: 8, turn: T + 0.9 },
  ], quarter, 150);
  log('sit (staged, no bench)');

  // ---- 40 visible people: what they add to the frame ----
  const forty = [];
  for (let i = 0; i < 40; i++) forty.push({ f: 4 + (i % 8) * 4.5 + (i % 3), r: ((i / 8) | 0) * 2.2 - 4.4, act: i % 9 === 0 ? 'idle' : i % 7 === 0 ? 'run' : 'walk', speed: i % 9 === 0 ? 0 : i % 7 === 0 ? 5 : 1.4, look: i, turn: i % 2 ? Math.PI : 0 });
  const wide = { cf: 1, cr: 0, cy: 4.5, tf: 20, tr: 0, ty: 0.8 };
  const measure = async (name) => {
    // Without the staged people, with the same camera.
    await closeUp(`${name}-empty`, [], wide, 60);
    h.pics.pop();
    const base = await page.evaluate(() => { const gr = window.__rw.graphics || {}, r = window.__rw.renderer.info.render, i = { calls: gr.calls || r.calls, triangles: gr.triangles || r.triangles }; return { calls: i.calls, triangles: i.triangles, street: window.__rw.peds.drawn.skinned + window.__rw.peds.drawn.crowd }; });
    await closeUp(name, forty, wide, 150);
    const full = await page.evaluate(() => {
      const g = window.__rw, gr = g.graphics || {}, r = g.renderer.info.render, i = { calls: gr.calls || r.calls, triangles: gr.triangles || r.triangles }, d = g.peds.drawn;
      const out = { calls: i.calls, triangles: i.triangles, skinned: d.skinned, crowd: d.crowd, ring: +g.peds.nearRing.toFixed(1), programs: g.renderer.info.programs.length };
      const t = [];
      for (let k = 0; k < 7; k++) { const a = performance.now(); g.draw(1, 1 / 60); t.push(performance.now() - a); }
      t.sort((a, b) => a - b);
      out.drawMs = +t[3].toFixed(2);
      return out;
    });
    return { callsFor40: full.calls - base.calls, trianglesFor40: full.triangles - base.triangles, skinned: full.skinned, inCrowd: full.crowd, streetPeopleAlso: base.street, ringMeters: full.ring, drawMsMedian: full.drawMs, frameCalls: full.calls, frameTriangles: full.triangles, programs: full.programs };
  };
  const normal = await measure('forty');
  log('forty normal ' + JSON.stringify(normal));
  await page.evaluate(() => { window.__rw.quality = 0.75; });
  await h.steps(30, 10);
  const low = await measure('forty-low');
  log('forty low ' + JSON.stringify(low));
  await page.evaluate(() => { window.__rw.quality = 1; });
  Object.assign(numbers, {
    callsFor40: normal.callsFor40, trianglesFor40: normal.trianglesFor40, skinnedOf40: normal.skinned, crowdOf40: normal.inCrowd, ringMeters: normal.ringMeters,
    drawMsWith40: normal.drawMsMedian, frameCalls: normal.frameCalls, frameTriangles: normal.frameTriangles, programs: normal.programs,
    lowCallsFor40: low.callsFor40, lowTrianglesFor40: low.trianglesFor40, lowSkinnedOf40: low.skinned, lowDrawMsWith40: low.drawMsMedian, lowFrameCalls: low.frameCalls, lowFrameTriangles: low.frameTriangles,
    callsFor40Before: 40, trianglesFor40Before: 80000,
  });
  check(normal.callsFor40 <= MAX_CALLS_40, `calls for 40 people ${normal.callsFor40} (max ${MAX_CALLS_40})`);
  check(normal.trianglesFor40 <= MAX_TRIS_40, `triangles for 40 people ${normal.trianglesFor40} (max ${MAX_TRIS_40})`);
  check(low.callsFor40 <= normal.callsFor40 && low.trianglesFor40 < normal.trianglesFor40, 'Low is cheaper than Normal');
  await page.evaluate(() => { window.__rw.peds.stage([]); });

  // ---- The real street: steps per second, the crowd, a seated person ----
  await h.at(od.x, od.z, od.h);
  await page.evaluate(() => { window.__rw.clock = 12; });
  await h.steps(900, 150);
  const sim = await page.evaluate(() => {
    const g = window.__rw, a = performance.now();
    g.__tick(600, 0);
    const ms = performance.now() - a;
    return { stepsPerSecond: Math.round(600000 / ms), alive: g.peds.slots.filter((s) => s.ped.active).length };
  });
  numbers.stepsPerSecond = sim.stepsPerSecond;
  numbers.streetPeopleAlive = sim.alive;
  check(sim.stepsPerSecond >= 120, `steps per second ${sim.stepsPerSecond} (need 120, twice real time)`);
  await h.shot('crowd');
  const street = await page.evaluate(() => { const d = window.__rw.peds.drawn; return { skinned: d.skinned, crowd: d.crowd }; });
  numbers.streetSkinned = street.skinned;
  numbers.streetInCrowd = street.crowd;
  // The busiest spot of the real street crowd, from 4 m up and 14 m away.
  const busy = await page.evaluate(() => {
    const g = window.__rw, list = g.peds.slots.map((s) => s.ped).filter((p) => p.active);
    let best = null, bn = -1;
    for (const p of list) {
      let n = 0;
      for (const q of list) if (Math.hypot(q.x - p.x, q.z - p.z) < 18) n++;
      if (n > bn) { bn = n; best = p; }
    }
    g.draw(1, 1 / 60);
    if (!best) return 0;
    const a = Math.atan2(g.player.z - best.z, g.player.x - best.x);
    g.camera.position.set(best.x + Math.cos(a) * 14, 4, best.z + Math.sin(a) * 14);
    g.camera.lookAt(best.x, 1, best.z);
    g.camera.updateMatrixWorld(true);
    if (g.renderFrame) g.renderFrame(1 / 60);
    else g.renderer.render(g.scene, g.camera);
    return bn;
  });
  numbers.peopleWithin18mOfBusiestSpot = busy;
  await page.screenshot({ path: pic('crowd-high') });
  h.pics.push(pic('crowd-high'));
  log('crowd');

  // A real pedestrian in the sit act, at its bench.
  let seat = null;
  const spots = h.quick ? [[0, 0]] : [[0, 0], [0, -300], [0, 300], [-60, -150]];
  const findSeat = () => page.evaluate(() => {
    const g = window.__rw, px = g.player.x, pz = g.player.z;
    let best = null, bd = 1e9;
    for (const s of g.peds.slots) {
      const p = s.ped;
      if (!p.active || p.act !== 'sit') continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bd) { bd = d; best = { x: p.x, z: p.z, h: p.heading, sx: p.seat ? p.seat.x : p.x, sz: p.seat ? p.seat.z : p.z }; }
    }
    return best;
  });
  for (const [dx, dz] of spots) {
    await h.at(od.x + dx, od.z + dz, 0);
    for (let k = 0; k < 5 && !seat; k++) {
      await h.steps(300, 30);
      seat = await findSeat();
    }
    if (seat) break;
  }
  numbers.seatedPersonFound = seat ? 1 : 0;
  if (seat) {
    await h.at(seat.x + Math.cos(seat.h) * 7, seat.z + Math.sin(seat.h) * 7, seat.h + Math.PI);
    await h.steps(60, 30);
    const ok = await page.evaluate(([seat]) => {
      const g = window.__rw;
      let slot = null;
      for (const s of g.peds.slots) if (s.ped.active && s.ped.act === 'sit' && s.ped.seat && Math.hypot(s.ped.x - seat.x, s.ped.z - seat.z) < 0.5) slot = s;
      if (!slot) return null;
      g.draw(1, 1 / 60);
      for (let i = 0; i < 60; i++) g.peds.render(1);
      g.draw(1, 1 / 60);
      const a = seat.h + 0.7;
      g.camera.position.set(seat.sx + Math.cos(a) * 3.6, 1.5, seat.sz + Math.sin(a) * 3.6);
      g.camera.lookAt(seat.sx, 0.7, seat.sz);
      g.camera.updateMatrixWorld(true);
      if (g.renderFrame) g.renderFrame(1 / 60);
      else g.renderer.render(g.scene, g.camera);
      const P = slot.mesh.userData.person;
      return { visible: slot.mesh.visible, hipDrop: +P.body.position.y.toFixed(2), thigh: +P.legL.rotation.z.toFixed(2), off: +Math.hypot(slot.mesh.position.x - slot.ped.seat.x, slot.mesh.position.z - slot.ped.seat.z).toFixed(2), bodyOff: +Math.hypot(slot.ped.x - slot.ped.seat.x, slot.ped.z - slot.ped.seat.z).toFixed(2) };
    }, [seat]);
    if (ok) {
      await page.screenshot({ path: pic('sit-bench') });
      h.pics.push(pic('sit-bench'));
      numbers.seatedHipDrop = ok.hipDrop;
      numbers.seatedThighAngle = ok.thigh;
      numbers.seatedDrawnOffBenchM = ok.off;
      numbers.seatedLogicBodyOffBenchM = ok.bodyOff;
      check(ok.visible && ok.hipDrop < -0.3 && ok.thigh > 1.2 && ok.off < 0.05, `seated pose ${JSON.stringify(ok)}`);
    } else numbers.seatedPersonFound = 0;
  }
  if (!h.quick) check(numbers.seatedPersonFound === 1, 'no seated pedestrian found');

  // The player on foot: the same body and clips, then the eye-level view hides it (D1).
  await h.at(od.x, od.z, od.h);
  await page.evaluate(() => { const g = window.__rw; if (g.player.mode !== 'foot') { g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(20, 8); } });
  const fp = await page.evaluate(() => {
    const g = window.__rw;
    if (g.player.mode !== 'foot') return { tested: 0, hidden: 0, shown: 0 };
    if (g.chase.isFirstPerson()) { g.input.press('camera'); g.__tick(3, 1); g.input.release('camera'); g.__tick(10, 5); }
    const src = g.input.addSource({ moveX: 0, moveY: 0 });
    src.moveY = 1;
    g.__tick(100, 10);
    g.draw(1, 1 / 60);
    const shown = !g.chase.isFirstPerson() && g.personMesh.visible ? 1 : 0;
    window.__b2src = src;
    return { tested: 1, hidden: 0, shown };
  });
  if (fp.tested) {
    await h.shot('player-walk');
    fp.hidden = await page.evaluate(() => {
      const g = window.__rw;
      window.__b2src.moveY = 0;
      g.input.press('camera'); g.__tick(3, 1); g.input.release('camera'); g.__tick(10, 5);
      // Eye level: the body is drawn without its head (render/personmesh.js eyeBody), or not at all.
      const hidden = g.chase.isFirstPerson() && (!g.personMesh.visible || g.personMesh.userData.person.head.scale.x < 0.01) ? 1 : 0;
      g.input.press('camera'); g.__tick(3, 1); g.input.release('camera'); g.__tick(10, 5);
      return hidden;
    });
    check(fp.shown === 1, 'own body not drawn in chase view');
  }
  numbers.firstPersonTested = fp.tested;
  numbers.firstPersonBodyHidden = fp.hidden;
  if (fp.tested) check(fp.hidden === 1, 'own head in the way in first person');

  numbers.pictures = h.pics.length;
  if (h.errors.length) fails.push('page errors: ' + h.errors.slice(0, 2).join(' | '));
  if (fails.length) console.log('b2 failures:', fails.join(' | '));
  return { numbers, pass: fails.length === 0 };
}
