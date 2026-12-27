// Seen-in-the-game gate (docs/SEEN.md): one harness every item uses to prove
// its work in the running game. Builds once, serves dist/, opens headless
// Chromium at phone size and hands a seen script the helpers below.
//
// usage: npm run seen -- <item> [--quick] [--no-build] [--size=780x360] [--map=<id>]
//        node scripts/seen.mjs <item> ...
// A seen script (scripts/seen/<item>.mjs) exports { item, run(h) } and returns
// { numbers, pass }; the thresholds live in the script. The result is written
// to docs/seen/<item>.json, pictures to docs/preview/seen-<item>-<name>.png.
// Exit code 1 when the script fails, throws, or the page raised an error.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

// A screenshot waits for a drawn frame; on a 2-core runner a frame of the city has taken 30 s and more.
const SHOT_WAIT = 120000;
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
// Flip to 'south-beach' once the A1 slice lands (docs/DESIGN_SB.md 2.4).
export const DEFAULT_MAP = 'south-beach';
export const DEFAULT_SIZE = [780, 360];

/**
 * Pure result checker. A seen result is { numbers: {name: finite number},
 * pass: boolean }. Returns a list of problem strings (empty means valid).
 */
export function checkResult(res) {
  const problems = [];
  if (!res || typeof res !== 'object') return ['result is not an object'];
  if (typeof res.pass !== 'boolean') problems.push('pass must be true or false');
  if (!res.numbers || typeof res.numbers !== 'object' || Array.isArray(res.numbers)) {
    problems.push('numbers must be an object');
  } else {
    for (const [k, v] of Object.entries(res.numbers)) {
      if (typeof v !== 'number' || !Number.isFinite(v)) problems.push(`number "${k}" is not a finite number`);
    }
  }
  return problems;
}

/** Median and worst of a list of numbers (pure, no allocation beyond a copy). */
export function summarize(list) {
  if (!list.length) return { median: 0, worst: 0 };
  const s = list.slice().sort((a, b) => a - b);
  const mid = s.length >> 1;
  return { median: s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2, worst: s[s.length - 1] };
}

/** Arguments: positional item name plus --flag and --flag=value. */
export function parseArgs(argv) {
  const out = { item: null, flags: {} };
  for (const a of argv) {
    if (a.startsWith('--')) {
      const [k, v] = a.slice(2).split('=');
      out.flags[k] = v === undefined ? true : v;
    } else if (!out.item) out.item = a;
  }
  return out;
}

async function loadChromium() {
  try {
    return (await import('playwright')).chromium;
  } catch {
    return createRequire('/opt/node-tools/node_modules/')('playwright').chromium;
  }
}

/**
 * Opens the game and returns the helper object h. Call h.close() when done.
 * opts: { build = true, size, map, item, quick }
 */
export async function openGame(opts = {}) {
  const { buildGame, serve } = await import('./build.mjs');
  if (opts.build !== false) await buildGame();
  const server = await serve(0);
  const chromium = await loadChromium();
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const [W, H] = opts.size || DEFAULT_SIZE;
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
  page.setDefaultTimeout(300000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  const map = opts.map || DEFAULT_MAP;
  // fixedWork: the city stream's draw-time work is counted, not timed (game.js),
  // so a run plays the same on a slow and a fast machine (a script that plays a
  // game through, d5; not for one that times draws: the work per draw is fixed).
  // --people=v2: the People v2 lab style before the first figure is built (core/peoplestyle.js).
  if (opts.flags && opts.flags.people === 'v2') await page.addInitScript(() => { globalThis.__pjPeopleV2 = true; });
  await page.goto(`http://127.0.0.1:${server.address().port}/?autostart${opts.fixedWork ? '&fixedwork' : ''}${opts.startCar ? '&startcar=' + opts.startCar : ''}&map=${map}`);
  // Stop the game's own loop in the same animation frame it starts in (this
  // poll runs on requestAnimationFrame too, ahead of the loop's first frame),
  // so no wall clock steps happen before the script takes the clock: on a
  // loaded machine the old gap ran a varying number of steps and runs drifted.
  await page.waitForFunction(() => {
    const g = window.__rw;
    if (!g || !g.loop.running) return false;
    g.loop.stop();
    return true;
  }, null, { timeout: 150000, polling: 'raf' });
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(13);
    const times = (g.__stepMs = []);
    // One fixed step, timed; every `draw` steps also a draw. No per-frame
    // allocation beyond the timing list, which only grows when measuring.
    // A draw only queues GL work; nothing here presents a frame, so on a
    // 2-core software GPU queued draws piled up faster than they rendered and
    // a later screenshot waited behind minutes of backlog (d5 on CI: a 1 px
    // readPixels took over 20 s). Reading one pixel after each draw waits for
    // that draw, so the queue never grows. Same draws, same total GPU work.
    const px = new Uint8Array(4);
    g.__sync = () => {
      const c = g.renderer && g.renderer.getContext && g.renderer.getContext();
      if (c) c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px);
    };
    g.__tick = (n, drawEvery, measure) => {
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        g.step(1 / 60);
        if (measure) times.push(performance.now() - t);
        if (drawEvery && i % drawEvery === 0) { g.draw(1, 1 / 60); g.__sync(); }
      }
    };
  });

  const pics = [];
  let shotRetries = 0; // shots that needed a second try (reported in the result)
  const h = {
    page, errors, map, size: [W, H], flags: opts.flags || {}, quick: !!opts.quick, item: opts.item || 'seen', pics, get shotRetries() { return shotRetries; },
    /** n fixed steps (1/60 s each), drawing every `drawEvery`th. */
    steps: (n, drawEvery = 8, measure = false) => page.evaluate(([a, b, c]) => window.__rw.__tick(a, b, c), [n, drawEvery, measure]),
    /** Put the player (and the car, if driving) at x, z facing heading. */
    async at(x, z, heading = 0) {
      await page.evaluate(([x, z, hd]) => {
        const g = window.__rw, v = g.player.vehicle, w = g.player.walker;
        if (g.player.mode === 'foot' && w) { w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = hd; } else if (v) {
          v.x = v.px = x; v.z = v.pz = z; v.heading = v.pheading = hd; v.vx = v.vz = 0; v.speed = 0;
        }
        g.player.x = x; g.player.z = z;
        g.snapCam();
        const st = g.cityMesh && g.cityMesh.userData.stream;
        if (st) st.flush(g.camera);
      }, [x, z, heading]);
      await h.steps(30, 10);
    },
    /** Hold a keyboard key (KeyW, ArrowLeft, ...) for `s` seconds of game time. */
    async hold(key, s) {
      await page.keyboard.down(key);
      await h.steps(Math.round(s * 60), 8);
      await page.keyboard.up(key);
    },
    /**
     * Drive the player's car along `route` (array of {x, z}) at about `mph`.
     * Steers toward the next point and holds speed; returns meters driven and
     * the steps taken. Gives up after 3 minutes of game time.
     */
    // around: past the cars in the way as a player would. Of the places across
    // the street it takes the clear one nearest the route; with none clear it
    // stops short, and backs off when it stands against something.
    drive: (route, mph = 30, { around = false } = {}) => page.evaluate(([route, mph, around]) => {
      const g = window.__rw, v = g.player.vehicle;
      const target = mph * 0.44704;
      const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
      let i = 0, steps = 0, dist = 0, px = v.x, pz = v.z;
      let off = 0, still = 0, back = 0, tries = 0, freed = 0;
      // The route from the car's nearest place on it: a point every 3 m for
      // `reach` m, with the direction there, as [x, z, ux, uz, meters].
      const line = (reach) => {
        const out = [];
        let a = route[i - 1] || { x: v.x, z: v.z }, s = 0;
        for (let k = i; k < route.length && s < reach; k++) {
          const b = route[k], L = Math.hypot(b.x - a.x, b.z - a.z) || 1, ux = (b.x - a.x) / L, uz = (b.z - a.z) / L;
          const from = k === i ? Math.max(0, Math.min(L, (v.x - a.x) * ux + (v.z - a.z) * uz)) + 3 : 0;
          for (let q = from; q < L && s < reach; q += 3) { s += 3; out.push([a.x + ux * q, a.z + uz * q, ux, uz, s]); }
          a = b;
        }
        return out;
      };
      // How far along `pts`, `o` meters to the right, the way is clear.
      const clear = (pts, o, now) => {
        for (const [x, z, ux, uz, s] of pts) {
          const cx = x - uz * o, cz = z + ux * o, t = s / Math.max(5, now);
          if (g.collision.resolveCircle(cx, cz, 1.1, 0).hit) return s;
          for (const c of g.vehicles) {
            if (c === v || c.removed || Math.abs(c.x - cx) > 40 || Math.abs(c.z - cz) > 40) continue;
            const hx = Math.cos(c.heading), hz = Math.sin(c.heading);
            const dx = cx - c.x - (c.vx || 0) * t, dz = cz - c.z - (c.vz || 0) * t;
            const u = Math.max(-1.6, Math.min(1.6, dx * hx + dz * hz));
            if (Math.hypot(dx - hx * u, dz - hz * u) < 2.3) return s;
          }
        }
        return 1e3;
      };
      while (i < route.length && steps < 60 * 180) {
        const p = route[i];
        const away = Math.hypot(p.x - v.x, p.z - v.z);
        if (away < 6) { i++; continue; }
        let ax = p.x, az = p.z, room = 1e3, most = 1e3;
        if (around) {
          const now = Math.hypot(v.vx || 0, v.vz || 0);
          const pts = line(10 + now * 2);
          if (pts.length && away < 14 && (p.x - v.x) * pts[0][2] + (p.z - v.z) * pts[0][3] < 0 && i + 1 < route.length) { i++; continue; } // passed beside it
          if (steps % 6 === 0 && pts.length) {
            let best = -1e9, bo = 0;
            for (let o = -6; o <= 6; o += 1) {
              const score = Math.min(40, clear(pts, o, now)) * 2 - Math.abs(o) - Math.abs(o - off) * 0.7;
              if (score > best) { best = score; bo = o; }
            }
            off = bo;
          }
          room = pts.length ? clear(pts, off, now) : 1e3;
          // As fast as still lets it brake to 9 m/s for the next corner.
          const c = Math.cos(v.heading), s = Math.sin(v.heading);
          for (const q of pts) if (q[2] * c + q[3] * s < 0.8) { most = Math.sqrt(81 + 11 * Math.max(0, q[4] - 6)); break; }
          const q = pts[Math.min(pts.length - 1, 1 + Math.round(now / 5))];
          if (q) { ax = q[0] - q[3] * off; az = q[1] + q[2] * off; }
          still = now < 1 ? still + 1 : 0;
          // (Farther back each time it is stuck in the same place.)
          if (still > 40 && !back) { back = 70 + 50 * Math.min(4, tries++); still = 0; }
          freed = now > 6 ? freed + 1 : 0;
          if (freed > 90) tries = 0;
        }
        let d = Math.atan2(az - v.z, ax - v.x) - v.heading;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        src.steer = Math.max(-1, Math.min(1, d * 2));
        const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
        src.throttle = sp < target ? 1 : 0;
        src.brake = sp > target * 1.15 ? 1 : 0;
        if (room < 1e3 && sp > Math.max(3, Math.sqrt(12 * Math.max(0, room - 5)))) { src.throttle = 0; src.brake = 1; }
        if (sp > most) { src.throttle = 0; src.brake = 1; }
        if (back) { back--; src.throttle = 0; src.brake = 1; src.steer = -src.steer; }
        g.__tick(1, steps % 8 === 0 ? 1 : 0, true);
        dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
        steps++;
      }
      src.steer = src.throttle = src.brake = 0;
      return { reached: i >= route.length, meters: Math.round(dist), steps };
    }, [route, mph, around]),
    /** Route of `meters` along the street the player's car is on, as {x, z} every 10 m. */
    routeAhead: (meters) => page.evaluate((meters) => {
      const g = window.__rw, c = g.city, v = g.player.vehicle, N = c.nodes, E = c.edges;
      const adj = N.map(() => []);
      for (const e of E) { adj[e.a].push(e); adj[e.b].push(e); }
      const at = c.streetAt(v.x, v.z);
      let e = E[at && at.edge >= 0 ? at.edge : 0];
      let from = Math.cos(v.heading) * e.ux + Math.sin(v.heading) * e.uz >= 0 ? e.a : e.b;
      const pts = [{ x: v.x, z: v.z }];
      const seen = new Set();
      let total = 0, d0 = Math.max(0, Math.min(e.length, Math.hypot(v.x - N[from].x, v.z - N[from].z)));
      while (total < meters && seen.size < 200) {
        seen.add(e.id);
        const to = e.a === from ? e.b : e.a, a = N[from], b = N[to];
        const ux = (b.x - a.x) / e.length, uz = (b.z - a.z) / e.length;
        const lw = e.laneW || 3.3, ctr = e.center || 0;
        const sdiv = (e.off || 0) - e.width / 2 + 0.3 + (e.parkL || 0) + (e.lanesB || 0) * lw + ctr / 2;
        const fwd = e.a === from, legal = fwd || !e.oneway;
        const o = !legal ? -(sdiv + 0.5 * lw) : fwd ? sdiv + ctr / 2 + 0.5 * lw : -sdiv + ctr / 2 + 0.5 * lw;
        for (let d = d0 + 10; d < e.length && total + (d - d0) <= meters; d += 10) {
          pts.push({ x: a.x + ux * d - uz * o, z: a.z + uz * d + ux * o });
        }
        total += e.length - d0; d0 = 0;
        let best = null, bs = -1e9;
        for (const q of adj[to]) {
          if (q === e || q.bridge || q.ped || q.length < 1) continue;
          const dot = ((N[q.a === to ? q.b : q.a].x - b.x) * ux + (N[q.a === to ? q.b : q.a].z - b.z) * uz) / q.length;
          if (dot < -0.7) continue;
          const s = dot * 3 + (q.name && q.name === e.name ? 3 : 0) + (!(q.oneway && q.b === to) ? 2 : 0) - (seen.has(q.id) ? 8 : 0);
          if (s > bs) { bs = s; best = q; }
        }
        if (!best) break;
        from = to; e = best;
      }
      return pts;
    }, meters),
    /** Step out and walk on foot to x, z (holds forward, faces the target). Returns steps taken or -1. */
    walk: (to) => page.evaluate(async ([to]) => {
      const g = window.__rw;
      if (g.player.mode !== 'foot') {
        g.input.press('enter');
        g.__tick(60, 8);
        g.input.release('enter');
      }
      const w = g.player.walker;
      if (!w) return -1;
      const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
      let n = 0;
      while (Math.hypot(to.x - w.x, to.z - w.z) > 1.5 && n < 60 * 120) {
        w.heading = w.pheading = Math.atan2(to.z - w.z, to.x - w.x);
        src.moveY = 1; src.throttle = 1;
        g.__tick(1, n % 8 === 0 ? 1 : 0, true);
        n++;
      }
      src.moveY = src.throttle = 0;
      return Math.hypot(to.x - w.x, to.z - w.z) > 1.5 ? -1 : n;
    }, [to]),
    /** Save the view to docs/preview/seen-<item>-<name>.png; returns the path. */
    async shot(name) {
      mkdirSync(join(ROOT, 'docs/preview'), { recursive: true });
      await page.evaluate(() => { window.__rw.draw(1, 1 / 60); window.__rw.__sync(); });
      const p = join(ROOT, `docs/preview/seen-${h.item}-${name}.png`);
      try {
        await page.screenshot({ path: p, timeout: SHOT_WAIT });
      } catch (first) {
        // No frame in SHOT_WAIT: record what the page and its GL context look like, draw once
        // more and try a second time; a second miss fails as before.
        let gl = await page.evaluate(() => {
          const g = window.__rw, r = g && g.renderer, c = r && r.getContext && r.getContext();
          return { contextLost: !!(c && c.isContextLost && c.isContextLost()), memory: r ? r.info.memory : null,
            heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null };
        }).catch((e) => 'evaluate failed: ' + e.message);
        if (!gl || typeof gl !== 'object') gl = { error: String(gl) };
        // Does the page still get animation frames, and does a GL read finish (a stuck GPU process holds both)?
        gl.raf = await page.evaluate(() => Promise.race([new Promise((r) => requestAnimationFrame(() => r('frame'))), new Promise((r) => setTimeout(() => r('no frame in 10 s'), 10000))])).catch((e) => 'failed: ' + e.message);
        gl.readMs = await Promise.race([page.evaluate(() => { const c = window.__rw.renderer.getContext(), t = performance.now(), px = new Uint8Array(4); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); return Math.round(performance.now() - t); }), new Promise((r) => setTimeout(() => r('readPixels over 20 s'), 20000))]).catch((e) => 'failed: ' + e.message);
        console.log('SEEN_SHOT_RETRY ' + name + ' ' + JSON.stringify(gl) + ' ' + first.message.split('\n')[0]);
        shotRetries++;
        try {
          await page.evaluate(() => window.__rw.draw(1, 1 / 60));
          await page.screenshot({ path: p, timeout: SHOT_WAIT });
          pics.push(p);
          return p;
        } catch (error) {
        // Diagnose a shot that never gets a frame (seen once on 2-core runners after d5's valet result):
        // what holds the page, then fail as before.
        const state = await page.evaluate(() => ({ hidden: document.hidden, fullscreen: !!document.fullscreenElement,
          dialogs: [...document.querySelectorAll('dialog[open], [role="dialog"]')].map((d) => d.className).slice(0, 5),
          loop: !!(window.__rw && window.__rw.loop.running), paused: !!(window.__rw && window.__rw.paused),
          text: document.body.innerText.slice(0, 400) }), null).catch((e) => 'evaluate failed: ' + e.message);
        console.log('SEEN_SHOT_STUCK ' + JSON.stringify(state));
        throw error;
        }
      }
      pics.push(p);
      return p;
    },
    /** Draw calls, triangles and shader programs of the view drawn now. */
    budget: () => page.evaluate(() => {
      const g = window.__rw, info = g.renderer.info, gr = g.graphics || {};
      g.draw(1, 1 / 60);
      return { calls: gr.calls || info.render.calls, triangles: gr.triangles || info.render.triangles, programs: info.programs ? info.programs.length : 0 };
    }),
    /** Median and worst fixed-step cost (ms) of the steps timed since the last call. */
    stepStats: () => page.evaluate(() => {
      const t = window.__rw.__stepMs.splice(0).sort((a, b) => a - b);
      return t.length ? { median: +t[t.length >> 1].toFixed(3), worst: +t[t.length - 1].toFixed(3), n: t.length } : { median: 0, worst: 0, n: 0 };
    }),
    /** 4 times CPU slowdown and the Low tier, as a 2022 budget phone. Returns a restore function. */
    async slowPhone() {
      const cdp = await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.evaluate(() => { window.__rw.quality = 0.75; });
      await h.steps(30, 10);
      return async () => {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        await page.evaluate(() => { window.__rw.quality = 1; });
      };
    },
    async close() {
      await browser.close();
      server.close();
    },
  };
  return h;
}

/** Runs one seen script. Returns { result, problems, ms, errors }. */
export async function runSeen(item, flags = {}) {
  const t0 = Date.now();
  // A path ending in .mjs runs a measuring script kept outside the gate's
  // folder (scripts/chase-crimes.mjs), with the same harness.
  const file = item.endsWith('.mjs') ? resolve(ROOT, item) : join(ROOT, 'scripts/seen', `${item}.mjs`);
  const mod = await import(pathToFileURL(file).href);
  const size = flags.size ? String(flags.size).split('x').map(Number) : undefined;
  const h = await openGame({ build: !flags['no-build'], size, map: flags.map, item: mod.item || item, quick: !!flags.quick, flags, fixedWork: !!mod.fixedWork, startCar: mod.startCar || '' });
  let result = null, problems;
  try {
    result = await mod.run(h);
    problems = checkResult(result);
  } catch (e) {
    problems = ['script threw: ' + (e && e.stack || e)];
  }
  const errors = h.errors.slice();
  await h.close();
  const ms = Date.now() - t0;
  const pass = !!result && problems.length === 0 && result.pass === true && errors.length === 0;
  const out = { item: mod.item || item, pass, ms, shotRetries: h.shotRetries || 0, map: h.map, size: h.size, quick: h.quick, numbers: result ? result.numbers : null, pictures: h.pics.map((p) => p.slice(ROOT.length + 1)), problems, pageErrors: errors };
  mkdirSync(join(ROOT, 'docs/seen'), { recursive: true });
  writeFileSync(join(ROOT, 'docs/seen', `${out.item}.json`), JSON.stringify(out, null, 2) + '\n');
  return out;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { item, flags } = parseArgs(process.argv.slice(2));
  if (!item) {
    console.error('usage: npm run seen -- <item> [--quick] [--no-build] [--size=780x360] [--map=<id>]');
    process.exit(2);
  }
  const out = await runSeen(item, flags);
  console.log(JSON.stringify(out.numbers, null, 1));
  for (const p of out.problems) console.log('problem:', p);
  for (const e of out.pageErrors) console.log('page error:', e);
  console.log(`${out.item}: ${out.pass ? 'PASS' : 'FAIL'} in ${(out.ms / 1000).toFixed(1)}s`);
  process.exit(out.pass ? 0 : 1);
}
