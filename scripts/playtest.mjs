// Playtest of the first 15 minutes (docs/PLAYTEST.md): the real game in
// headless Chromium at phone landscape size with a touch screen, booted the
// way a new player boots it (the title, a tap on Play, the steering
// question), then played through the cold open, A1 to A3, free roam, a crime
// and its chase, and a shop. A picture every few seconds of game time and a
// timeline of every toast, objective line and story stage go to
// dist/playtest/ (not kept in the repo); the pictures are for reading.
//
// Taps are real touches (Chrome DevTools Protocol). Driving is the scripted
// driver of scripts/seen/play-slice.mjs in slices of a few seconds, so the
// game steps at a fixed 1/60 s and a slow machine plays the same game.
//
// usage: node scripts/playtest.mjs [--no-build] [--only=open,a1,a2,a3,roam,chase,shop] [--every=4]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildGame, serve } from './build.mjs';
import { installBot } from './seen/play-slice.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const out = path.join(here, '..', 'dist', 'playtest');
const args = process.argv.slice(2);
const flag = (k, d) => { const a = args.find((x) => x.startsWith('--' + k + '=')); return a ? a.split('=')[1] : d; };
const only = flag('only', 'open,a1,a2,a3,roam,chase,shop').split(',');
const EVERY = Number(flag('every', 4));
const [W, H] = flag('size', '780x360').split('x').map(Number);
let chromium;
try { ({ chromium } = await import('playwright')); } catch { ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright')); }

if (!args.includes('--no-build')) await buildGame();
mkdirSync(out, { recursive: true });
const srv = await serve(0);
const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await br.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
const pg = await ctx.newPage();
pg.setDefaultTimeout(300000);
const errs = [];
pg.on('pageerror', (e) => errs.push(String(e)));
const cdp = await ctx.newCDPSession(pg);
const timeline = [];
let shotN = 0;

const tapAt = async (x, y) => {
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y, id: 1 }] });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
};
const rectOf = (sel, text) => pg.evaluate(([s, t]) => {
  const e = [...document.querySelectorAll(s)].find((q) => { const r = q.getBoundingClientRect(); return r.width > 0 && r.height > 0 && (!t || (q.textContent || '').trim().toUpperCase().indexOf(t) >= 0); });
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height, text: (e.textContent || '').trim().slice(0, 60) };
}, [sel, text || '']);
const tap = async (sel, text) => { const r = await rectOf(sel, text); if (r) await tapAt(r.x, r.y); return r; };

// What a player can read on the screen now (text of the visible HUD parts).
const state = () => pg.evaluate(() => {
  const g = window.__rw, s = g.story, p = g.player, v = p.vehicle;
  const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
  const texts = [];
  for (const e of document.querySelectorAll('#ui *')) {
    if (e.children.length || !vis(e)) continue;
    const t = (e.textContent || '').trim();
    if (t && t.length > 3) texts.push(t.slice(0, 50));
  }
  return {
    t: +(g.time || 0).toFixed(1), active: s && s.active, stage: s && s.run ? s.run.stage : -1, pin: s && s.pin ? s.pin.id : '',
    mode: p.mode, car: v ? v.spec && v.spec.id : '', x: Math.round(p.x), z: Math.round(p.z), mph: v ? Math.round(Math.abs(v.speed || 0) * 2.237) : 0,
    stars: g.police ? g.police.stars : 0, paused: !!g.paused, texts,
  };
});
const shot = async (name) => {
  // The chase camera follows by draws; the driver draws only now and then, so
  // play half a second with a draw on every step before the picture.
  await pg.evaluate(() => { const g = window.__rw; if (g && g.__tick && !g.paused) g.__tick(30, 1); else if (g && g.draw) g.draw(1, 1 / 60); });
  const n = String(++shotN).padStart(3, '0');
  const file = `${n}-${name}.png`;
  await pg.screenshot({ path: path.join(out, file) });
  let st;
  try { st = await state(); } catch { st = null; }
  timeline.push({ shot: file, ...(st || {}) });
  return file;
};
const tick = (n, draw = 6) => pg.evaluate(([a, b]) => window.__rw.__tick(a, b), [n, draw]);
// Play `s` seconds of game time, a picture every EVERY seconds.
const watch = async (name, s) => {
  for (let t = 0; t < s; t += EVERY) { await tick(Math.round(Math.min(EVERY, s - t) * 60)); await shot(name); }
};
// Drive with the scripted driver in slices, a picture after each; stops when `until` says so.
const driveSlices = async (name, opts, maxS, until) => {
  for (let t = 0; t < maxS; t += EVERY) {
    const r = await pg.evaluate((o) => {
      const g = window.__rw;
      if (o.goalHome) o.goal = g.storySlice.home.bay;
      if (o.goalA3) o.goal = g.story.placeOf('A3');
      if (o.goalVar && window.__goal) o.goal = window.__goal;
      return g.__bot.go(o);
    }, { ...opts, maxS: EVERY });
    await shot(name);
    if (r.why === 'stage' || r.why === 'stopped' || r.why === 'out' || r.why === 'no car' || r.why === 'no goal') return r;
    if (until && await pg.evaluate(until)) return r;
  }
  return { why: 'time' };
};

try {
  // ---- the title, as a new player ----
  await pg.goto(`http://127.0.0.1:${srv.address().port}/?map=south-beach`);
  await pg.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 150000 });
  await pg.waitForTimeout(1500);
  await pg.screenshot({ path: path.join(out, '000-title.png') });
  const buttons = await pg.evaluate(() => [...document.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0).map((b) => (b.textContent || '').trim()));
  timeline.push({ title: buttons });
  const play = await tap('#play');
  timeline.push({ tappedPlay: play });
  await pg.waitForFunction(() => window.__rw.loop.running && window.__rw.introReel && (window.__rw.introReel.active || window.__rw.story.active), null, { timeout: 150000 });
  await pg.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    // The toasts' clocks run on UI time (a 100 ms timer, ui/hud.js), which
    // stands still inside a long scripted step: here they are ticked with the
    // game's steps instead, so a toast stays up as long as it does in play.
    g.__tick = (n, drawEvery) => {
      for (let i = 0; i < n; i++) {
        if (g.touch && g.touch.update) g.touch.update(1 / 60);
        g.step(1 / 60);
        if (g.hud.tick) g.hud.tick(1 / 60);
        if (drawEvery && i % drawEvery === 0) g.draw(1, 1 / 60);
      }
    };
    g.__toasts = [];
    const t0 = g.hud.toast.bind(g.hud);
    g.hud.toast = (text, ...rest) => { g.__toasts.push([+(g.time || 0).toFixed(1), String(text)]); return t0(text, ...rest); };
    g.__stages = [];
    for (const ev of ['storyStart', 'storyDone', 'storyStage', 'storyQuit', 'storyFail', 'storyRetry', 'heatUp', 'heatDown', 'wanted', 'escaped', 'busted']) g.events.on(ev, (e) => g.__stages.push([+(g.time || 0).toFixed(1), ev, e && (e.id || e.level || e.stage) || '']));
  });
  await pg.evaluate(installBot);

  if (only.includes('open')) {
    // The cold open: watch it without touching anything for 12 s.
    for (let i = 0; i < 6; i++) { await tick(120); await shot('open'); }
    // The steering question, if it came: pick the default with a tap.
    const ask = await rectOf('.rw-menu-ask button[aria-checked="true"], .rw-menu-ask button');
    timeline.push({ steeringAsk: ask });
    if (ask) { await tapAt(ask.x, ask.y); await tick(30); await shot('open-after-ask'); }
    // Do nothing for 24 s: what does the game tell an idle new player?
    await watch('idle', 24);
  } else {
    // A phase asked for alone: through the cold open, and the steering question answered.
    await tick(60 * 10, 0);
    await tap('.rw-menu-ask button[aria-checked="true"], .rw-menu-ask button');
    await tick(30, 0);
  }

  const note = (o) => timeline.push(o);
  const hold = async (sel, s, name) => {
    const r = await rectOf(sel);
    if (!r) { note({ noButton: sel }); return false; }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: r.x, y: r.y, id: 2 }] });
    await watch(name, s);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    return true;
  };
  // A phase asked for alone: the missions before it are finished with SKIP (the story's own way).
  const skipTo = async (id) => {
    const r = await pg.evaluate((id) => {
      const g = window.__rw, s = g.story, log = [];
      for (const k of ['A1', 'A2', 'A3']) {
        if (k === id) break;
        if (s.medal(k)) continue;
        if (s.active !== k) s.start(k);
        let n = 0;
        while (s.active === k && n < 40) { s.run.canSkip = true; s.skip(); g.__tick(30, 0); n++; }
        g.__tick(360, 0);
        log.push([k, s.medal(k), n]);
      }
      if (g.map.fullMap.isOpen()) g.map.fullMap.close();
      return log;
    }, id);
    if (r.length) note({ skipped: r });
  };
  const nearestCar = () => pg.evaluate(() => {
    const g = window.__rw, w = g.player.walker;
    if (g.player.vehicle || !w) return !!g.player.vehicle;
    let best = null, bd = 1e9;
    for (const c of g.vehicles) { if (c.removed || c.kind !== 'car' || c.wrecked) continue; const d = Math.hypot(c.x - w.x, c.z - w.z); if (d < bd) { bd = d; best = c; } }
    return best ? g.__bot.board(best, 40) : false;
  });

  if (only.includes('a1')) {
    // Floor it: a real finger on GAS for 4 s.
    await hold('.rw-gas', 4, 'a1-gas');
    const route = await pg.evaluate(() => {
      const g = window.__rw, v = g.player.vehicle, pts = [];
      for (let d = 10; d < 600; d += 10) pts.push({ x: v.x + Math.cos(v.heading) * d, z: v.z + Math.sin(v.heading) * d });
      return pts;
    });
    // A new player drives down the street at about 35 mph.
    await driveSlices('a1-drive', { pts: route, mph: 36, untilStage: false }, 60, () => window.__rw.story.active !== 'A1' || window.__rw.story.run.stage >= 3);
    // The star: the player does not know where to go and keeps driving for 12 s.
    await driveSlices('a1-star', { pts: route, mph: 36, untilStage: false }, 12, () => !window.__rw.story.run || window.__rw.story.run.stage !== 3);
    // Then to the bay (the gold pin).
    await driveSlices('a1-tobay', { mph: 28, stop: true, stopR: 1.6, goalHome: true, untilStage: false }, 100, () => !window.__rw.story.run || window.__rw.story.run.stage >= 5);
    await watch('a1-parked', 4);
    // The map: the minimap, top left, tapped twice (it grows, then the full map opens).
    // No picture between the taps: the grown minimap shrinks again after 5 s
    // of wall clock, and a picture here takes longer than that.
    await tapAt(45, 45);
    await tick(4);
    await tapAt(45, 45);
    await tick(20); await shot('a1-map');
    note({ mapOpen: await pg.evaluate(() => window.__rw.map.fullMap.isOpen()) });
    await pg.evaluate(() => { const g = window.__rw; if (g.map.fullMap.isOpen()) g.map.fullMap.close(); if (g.paused) g.paused = false; });
    await watch('a1-aftermap', 4);
    // EXIT, then walk in the front door.
    note({ exit: await tap('.rw-touch .rw-btn', 'EXIT') });
    await tick(90); await shot('a1-out');
    for (let t = 0; t < 40; t += EVERY) {
      const done = await pg.evaluate((s) => { const g = window.__rw; if (g.story.active !== 'A1') return true; g.__bot.walk(g.storySlice.home.door, s); return g.story.active !== 'A1'; }, EVERY);
      await shot('a1-walk');
      if (done) break;
    }
    // The result: watch 16 s without touching anything.
    await watch('a1-result', 16);
  }

  if (only.includes('a2')) {
    await skipTo('A2');
    // Walk to the A2 start, read the briefing, tap START.
    for (let t = 0; t < 90; t += EVERY) {
      const r = await pg.evaluate((s) => {
        const g = window.__rw, st = g.story, b = g.__bot, p = st.placeOf('A2');
        b.out();
        const w = g.player.walker, src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
        let n = 0;
        while (n < s * 60 && st.offered !== 'A2' && st.active !== 'A2') { if (Math.hypot(p.x - w.x, p.z - w.z) > 1.2) b.stick(src, p.x, p.z); else { src.moveX = src.moveY = 0; src.throttle = 0; } g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
        src.moveX = src.moveY = src.throttle = 0;
        return { offered: st.offered, active: st.active, d: Math.round(Math.hypot(p.x - w.x, p.z - w.z)) };
      }, EVERY);
      await shot('a2-walk');
      if (r.offered === 'A2' || r.active === 'A2') break;
    }
    note({ a2Start: await tap('[data-role="story-start"]') });
    await tick(60); await shot('a2-started');
    await watch('a2-idle', 8);
    note({ boardedVan: await pg.evaluate(() => window.__rw.__bot.board(window.__rw.storySlice.van, 30)) });
    await shot('a2-van');
    await driveSlices('a2-drive', { mph: 35, stop: true, stopR: 2.5, untilStage: false }, 260, () => window.__rw.story.active !== 'A2');
    await watch('a2-result', 16);
  }

  if (only.includes('a3')) {
    await skipTo('A3');
    note({ afterA2: await pg.evaluate(() => { const s = window.__rw.story, p = s.placeOf('A3'), q = window.__rw.player; return { pin: s.pin && s.pin.id, a3m: Math.round(Math.hypot(p.x - q.x, p.z - q.z)), ready: ['A3', 'B1', 'C1'].map((k) => [k, s.ready(k)]) }; }) });
    // The map, to find A3 as the player would.
    await tapAt(45, 45); await tick(20); await tapAt(45, 45); await tick(20); await shot('a3-map');
    await pg.evaluate(() => { const g = window.__rw; if (g.map.fullMap.isOpen()) g.map.fullMap.close(); if (g.paused) g.paused = false; const p = g.story.placeOf('A3'); if (g.map.setWaypoint) g.map.setWaypoint({ x: p.x, z: p.z }); });
    note({ gotCar: await nearestCar() });
    await driveSlices('a3-toclub', { mph: 35, stop: true, stopR: 3, untilStage: false, goalA3: true }, 140, () => window.__rw.story.offered === 'A3' || window.__rw.story.active === 'A3');
    await watch('a3-offer', 4);
    note({ a3Start: await tap('[data-role="story-start"]') });
    await tick(60); await shot('a3-started');
    await pg.evaluate(() => { const g = window.__rw; g.__bot.out(); g.__bot.board(g.storySlice.sports, 30); });
    await shot('a3-sports');
    // Two stars: flee south at 50 mph, not waiting behind police cars.
    for (let k = 0; k < 6; k++) {
      const still = await pg.evaluate((k) => { const g = window.__rw, s = g.story, sl = g.storySlice; if (s.active !== 'A3' || s.run.stage !== 1) return false; const goal = k % 2 ? s.placeOf('A1') : sl.home.bay; window.__goal = { x: goal.x, z: goal.z }; if (g.map.setWaypoint) g.map.setWaypoint(window.__goal); g.__tick(20, 10); return true; }, k);
      if (!still) break;
      await driveSlices('a3-chase', { mph: 50, police: false, goalVar: true }, 44, () => window.__rw.story.active !== 'A3' || window.__rw.story.run.stage !== 1);
    }
    await pg.evaluate(() => { const g = window.__rw; if (g.map.clearWaypoint) g.map.clearWaypoint(); });
    await driveSlices('a3-lift', { mph: 30, stop: true, stopR: 3, untilStage: false }, 200, () => window.__rw.story.active !== 'A3');
    await watch('a3-result', 20);
  }

  if (only.includes('roam')) {
    await skipTo('B1');
    // After A3: what now? Idle 12 s, then the map.
    await watch('roam-idle', 12);
    await tapAt(45, 45); await tick(20); await tapAt(45, 45); await tick(20); await shot('roam-map');
    await pg.evaluate(() => { const g = window.__rw; if (g.map.fullMap.isOpen()) g.map.fullMap.close(); if (g.paused) g.paused = false; });
    note({ roam: await pg.evaluate(() => { const g = window.__rw, s = g.story, q = g.player; return { pin: s.pin && { id: s.pin.id, m: Math.round(Math.hypot(s.pin.x - q.x, s.pin.z - q.z)) } }; }) });
    // Drive toward the gold pin for a minute.
    await nearestCar();
    await pg.evaluate(() => { const s = window.__rw.story; window.__goal = s.pin ? { x: s.pin.x, z: s.pin.z } : null; });
    await driveSlices('roam-drive', { mph: 35, goalVar: true, untilStage: false, stop: true, stopR: 3 }, 60, () => !!window.__rw.story.offered || !!window.__rw.story.active);
  }

  if (only.includes('chase')) {
    await skipTo('B1');
    await pg.evaluate(() => { const g = window.__rw; if (g.story.active && g.story.quit) g.story.quit(); });
    await nearestCar();
    note({ chaseStart: await state() });
    // A crime as a player commits it: FIRE held for 3 s in the street (a real
    // finger), then, with no star yet, rams at speed into moving traffic
    // (backing off after each hit).
    await watch('chase-before', EVERY);
    await hold('.rw-dbfire', 3, 'chase-fire');
    note({ afterFire: await pg.evaluate(() => ({ stars: window.__rw.police.heat.level, t: +window.__rw.time.toFixed(1) })) });
    for (let k = 0; k < 10; k++) {
      if (await pg.evaluate(() => window.__rw.police.heat.level > 0)) break;
      const r = await pg.evaluate((s) => {
        const g = window.__rw, v = g.player.vehicle;
        if (!v) return { stars: g.police.heat.level, none: true };
        const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
        let n = 0;
        while (n < s * 60 && g.police.heat.level === 0) {
          let best = null, bd = 1e9;
          for (const c of g.vehicles) { if (c === v || c.removed || c.kind !== 'car' || c.police || !c.traffic || c.wrecked) continue; const d = Math.hypot(c.x - v.x, c.z - v.z); if (d > 12 && d < bd) { bd = d; best = c; } }
          if (!best) { g.__tick(1, 0); n++; continue; }
          let d = Math.atan2(best.z - v.z, best.x - v.x) - v.heading;
          while (d > Math.PI) d -= 2 * Math.PI;
          while (d < -Math.PI) d += 2 * Math.PI;
          // Stuck against something: back off for a second and a half, then again.
          window.__stuck = Math.abs(v.speed || 0) < 1 ? (window.__stuck || 0) + 1 : 0;
          if (window.__stuck > 60) window.__back = 90;
          if (window.__back > 0) { window.__back--; window.__stuck = 0; src.steer = -Math.sign(d || 1); src.throttle = 0; src.brake = 1; } else { src.steer = Math.max(-1, Math.min(1, d * 2)); src.throttle = 1; src.brake = 0; }
          g.__tick(1, n % 30 === 0 ? 1 : 0); n++;
        }
        src.steer = src.throttle = src.brake = 0;
        return { stars: g.police.heat.level, t: +g.time.toFixed(1) };
      }, EVERY);
      await shot('chase-crime');
      note({ crime: r });
      if (r.stars > 0) break;
    }
    // Wanted: flee along the streets for 72 s; the nearest police car's distance with each picture.
    for (let t = 0; t < 72; t += EVERY) {
      const r = await pg.evaluate((s) => {
        const g = window.__rw, v = g.player.vehicle;
        if (!v) return null;
        if (!window.__flee || Math.hypot(window.__flee.x - v.x, window.__flee.z - v.z) < 40) {
          const N = g.city.nodes; let best = null, bs = -1;
          for (let i = 0; i < N.length; i += 7) { const d = Math.hypot(N[i].x - v.x, N[i].z - v.z); if (d > 500 && d < 900 && d > bs) { bs = d; best = N[i]; } }
          if (best) { window.__flee = { x: best.x, z: best.z }; if (g.map.setWaypoint) g.map.setWaypoint(window.__flee); g.__tick(20, 10); }
        }
        g.__bot.go({ goal: window.__flee, mph: 45, police: false, untilStage: false, maxS: s });
        let near = 1e9, units = 0, sirens = 0;
        for (const c of g.vehicles) { if (!c.police || c.removed) continue; units++; if (c.siren) sirens++; near = Math.min(near, Math.hypot(c.x - v.x, c.z - v.z)); }
        return { stars: g.police.heat.level, units, sirens, near: units ? Math.round(near) : -1 };
      }, EVERY);
      await shot('chase-flee');
      note({ chase: r });
    }
    await pg.evaluate(() => { const g = window.__rw; if (g.map.clearWaypoint) g.map.clearWaypoint(); });
    // Stop and wait 20 s: busted, or do the stars fade?
    await watch('chase-stop', 20);
  }

  if (only.includes('shop')) {
    await pg.evaluate(() => { const g = window.__rw; if (g.story.active && g.story.quit) g.story.quit(); const h = g.police && g.police.heat; if (h) { h.level = 0; h.points = 0; } });
    await tick(120);
    const pl = await pg.evaluate(() => { const g = window.__rw, p = g.player; let best = null, bd = 1e9; for (const q of g.interiors.places) { const d = Math.hypot(q.door.x - p.x, q.door.z - p.z); if (d < bd) { bd = d; best = q; } } return best ? { id: best.id, door: best.door, frame: best.frame, d: Math.round(bd) } : null; });
    note({ shop: pl });
    if (pl) {
      await pg.evaluate((pl) => { window.__goal = { x: pl.door.x, z: pl.door.z }; const g = window.__rw; if (g.map.setWaypoint) g.map.setWaypoint(window.__goal); g.__tick(20, 10); }, pl);
      if (await pg.evaluate(() => !!window.__rw.player.vehicle)) await driveSlices('shop-drive', { mph: 35, goalVar: true, untilStage: false, stop: true, stopR: 14 }, 150);
      await pg.evaluate(() => window.__rw.__bot.out());
      await shot('shop-out');
      for (let t = 0; t < 40; t += EVERY) {
        const d = await pg.evaluate(([pl, s]) => { const g = window.__rw; const to = { x: pl.door.x + pl.frame.nx * 1.2, z: pl.door.z + pl.frame.nz * 1.2 }; return g.__bot.walk(to, s).d; }, [pl, EVERY]);
        await shot('shop-walk');
        if (d < 1) break;
      }
      note({ enterTap: await tap('.rw-touch .rw-enter') });
      await tick(90); await shot('shop-inside');
      await watch('shop-inside', 8);
      note({ shopInside: await pg.evaluate(() => String(window.__rw.interiors.active || '')) });
    }
  }
} catch (e) {
  timeline.push({ threw: String(e && e.stack || e) });
} finally {
  let toasts = [], stages = [];
  try { toasts = await pg.evaluate(() => window.__rw.__toasts || []); stages = await pg.evaluate(() => window.__rw.__stages || []); } catch { /* page gone */ }
  writeFileSync(path.join(out, 'timeline.json'), JSON.stringify({ size: [W, H], errs, toasts, stages, timeline }, null, 1));
  console.log(`playtest: ${shotN} pictures in ${out}, ${errs.length} page errors`);
  await br.close();
  srv.close();
}
