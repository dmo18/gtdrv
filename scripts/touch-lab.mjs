// Multitouch interaction lab (owner P0, mobile controls redesign): the built
// game in headless Chromium at phone size, driven by real multi-finger touch
// through the DevTools protocol (Input.dispatchTouchEvent), so hit testing,
// pointer capture and the touch layer's own pointer tracking all run as on a
// phone. Each scenario presses the on-screen controls the way a thumb would
// and reads the merged input (game.input) after simulation steps:
//   gas + steer, gas + handbrake, three fingers (gas, steer, handbrake), brake
//   + steer, reverse and turn, camera while driving, exit and enter, a thumb
//   sliding off GAS onto EXIT (no accidental exit), a cancelled touch, held
//   controls across pause and resume, held controls when the app goes to the
//   background, pause menu and Back, left-handed controls, and every craft
//   (car, boat, helicopter, plane, tank, on foot): each hold control pressed
//   and released with nothing left held, and the throttle held while steering;
//   RUN on foot runs (alone, and again after running out of breath).
// It fails on stuck input (anything still held after every finger lifted or
// after pause/background), lost multitouch (a second finger dropping the
// first), accidental exits, controls under 40 px, and page errors.
// Also writes the control-accessibility matrix: per craft, every visible
// control, its size, and whether it is on screen or behind MORE.
// Writes build/touch-lab/report.json and matrix.md.
// Usage: node scripts/touch-lab.mjs [--sizes 568x320,960x432] [--only car|crafts|foot-run]
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const sizes = arg('--sizes', '568x320,640x360,740x360,844x390,915x412,960x432').split(',').map((s) => s.split('x').map(Number));
const only = arg('--only', ''); // car | crafts | foot-run: one group of scenarios (a quick re-run)
const out = 'build/touch-lab';
const MIN_TARGET = 40;
const CRAFTS = ['car', 'boat', 'heli', 'plane', 'tank', 'foot'];
// Controls a finger holds (the matrix marks the rest as taps).
const HOLD = ['rw-gas', 'rw-brake', 'rw-a-handbrake', 'rw-a-boost', 'rw-a-run'];
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { sizes: sizes.map(([w, h]) => `${w}x${h}`), checks: [], fails: [], matrix: {}, scenarios: {} };
let size = '';
const check = (ok, label, detail = '') => {
  const l = `${size} ${label}`;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${l}${detail && !ok ? ': ' + detail : ''}`);
  report.checks.push({ ok: !!ok, label: l, detail: ok ? '' : detail });
  if (!ok) report.fails.push(l + (detail ? ': ' + detail : ''));
  const s = (report.scenarios[label.split(':')[0]] ||= {});
  s[size] = s[size] === false ? false : !!ok;
  return !!ok;
};

// ----- in the page -----
const read = () => {
  const g = window.__rw, i = g.input, v = g.player.vehicle;
  return {
    throttle: i.throttle, brake: i.brake, steer: +i.steer.toFixed(3), handbrake: i.handbrake, boost: i.boost,
    moveX: +i.moveX.toFixed(3), moveY: +i.moveY.toFixed(3), pitch: +i.pitch.toFixed(3), sprint: i.sprint,
    mode: g.player.mode, vid: v ? (v.id ?? v.kind + Math.round(v.x)) : null, speed: v ? +(v.speed || 0).toFixed(2) : 0,
    paused: !!g.paused, menu: !!(g.menu && g.menu.isOpen()), down: document.querySelectorAll('.rw-touch .rw-down').length,
    cam: `${g.progress.settings.carView}|${g.progress.settings.firstPerson}`,
  };
};
// Visible boxes of the touch layer: buttons and the steering widget.
const controls = () => {
  // The steering widgets are drawings over the touch zone (pointer-events none): they count when shown.
  const vis = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && +s.opacity > 0.05 && (s.pointerEvents !== 'none' || !e.classList.contains('rw-btn')); };
  const outp = [];
  for (const e of document.querySelectorAll('.rw-touch .rw-btn, .rw-touch .rw-wheel, .rw-touch .rw-pad, .rw-touch .rw-stick')) {
    if (!vis(e)) continue;
    let p = e; let hidden = false;
    while (p && p !== document.body) { const s = getComputedStyle(p); if (s.display === 'none' || s.visibility === 'hidden') { hidden = true; break; } p = p.parentElement; }
    if (hidden) continue;
    const r = e.getBoundingClientRect();
    const cls = [...e.classList].filter((c) => c !== 'rw-btn' && c !== 'rw-gated' && !c.startsWith('rw-m-')).join(' ');
    const name = e.getAttribute('aria-label') || (/rw-wheel/.test(cls) ? 'Steering wheel' : /rw-pad/.test(cls) ? 'Steering slider' : /rw-stick/.test(cls) ? 'Stick' : cls);
    outp.push({ label: name, l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), cls, sec: e.classList.contains('rw-sec'), x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), w: Math.round(r.width), h: Math.round(r.height) });
  }
  return outp;
};

async function openLab(w, h) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(`http://127.0.0.1:${port}/?autostart`);
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 120000 });
  const cdp = await ctx.newCDPSession(page);
  if (process.env.LAB_THROTTLE) await cdp.send('Emulation.setCPUThrottlingRate', { rate: Number(process.env.LAB_THROTTLE) });
  const fingers = new Map();
  const send = (type) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: [...fingers.values()] });
  const lab = {
    page, errors, ctx,
    async down(id, x, y) { fingers.set(id, { x, y, id, radiusX: 8, radiusY: 8, force: 1 }); await send('touchStart'); },
    async move(id, x, y, n = 4) {
      const f = fingers.get(id); const x0 = f.x, y0 = f.y;
      for (let k = 1; k <= n; k++) { f.x = x0 + ((x - x0) * k) / n; f.y = y0 + ((y - y0) * k) / n; await send('touchMove'); }
    },
    // touchEnd lifts the points it lists (a probe at 740x360: listing the
    // fingers that stay down lifted those instead).
    async up(id) { const f = fingers.get(id); fingers.delete(id); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [f] }); },
    async cancel() { fingers.clear(); await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] }); },
    async upAll() { for (const id of [...fingers.keys()]) await lab.up(id); },
    // Wait for n simulation steps (the game polls input once a step).
    // CI draws in software at 2 to 5 frames a second and runs a few steps a frame: allow 1 s a step on top.
    async steps(n = 3) {
      const t0 = await page.evaluate(() => window.__rw.time);
      await page.waitForFunction((t) => window.__rw.time >= t, t0 + n / 60 - 1e-6, { timeout: 60000 + n * 1000, polling: 50 }).catch(async () => {
        throw new Error('the game stopped stepping: ' + JSON.stringify(await page.evaluate(read)));
      });
    },
    state: () => page.evaluate(read),
    controls: () => page.evaluate(controls),
    async find(re) { const c = (await lab.controls()).find((b) => re.test(b.cls) || re.test(b.label)); return c || null; },
    async tap(c, id = 9) { await lab.down(id, c.x, c.y); await lab.steps(2); await lab.up(id); await lab.steps(2); },
  };
  return lab;
}

const idle = (s) => s.throttle === 0 && s.brake === 0 && s.steer === 0 && !s.handbrake && !s.boost && s.moveX === 0 && s.moveY === 0 && s.pitch === 0 && !s.sprint && s.down === 0;
const fmt = (s) => JSON.stringify({ t: s.throttle, b: s.brake, st: s.steer, hb: s.handbrake, bo: s.boost, mx: s.moveX, my: s.moveY, p: s.pitch, sp: s.sprint, down: s.down, mode: s.mode });
// The steering widget's centre and a thumb drag of `dx` px from it.
const steerAt = (cs) => cs.find((c) => /rw-wheel|rw-pad|rw-stick/.test(c.cls));

async function carScenarios(L, tag) {
  const cs = await L.controls();
  const gas = cs.find((c) => /rw-gas/.test(c.cls)), brake = cs.find((c) => /rw-brake/.test(c.cls));
  const hand = cs.find((c) => /rw-a-handbrake/.test(c.cls)), exit = cs.find((c) => /rw-exit/.test(c.cls));
  const wheel = steerAt(cs);
  if (!check(gas && brake && wheel, `${tag} GAS, BRAKE and steering on screen`, cs.map((c) => c.label).join(', '))) return;
  check(!!hand && !hand.sec, `${tag} HAND on screen beside the pedals (not behind MORE)`, hand ? 'in the MORE fan' : 'missing');
  const v0 = (await L.state()).vid;

  // gas + steer
  await L.down(1, gas.x, gas.y); await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x + 60, wheel.y); await L.steps(3);
  let s = await L.state();
  check(s.throttle === 1 && s.steer > 0.3, `${tag} gas + steer: both register`, fmt(s));
  await L.up(2); await L.steps(3); s = await L.state();
  check(s.throttle === 1 && s.steer === 0, `${tag} gas + steer: lifting the steering thumb keeps GAS`, fmt(s));
  // three fingers: gas, steer, handbrake
  await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x - 60, wheel.y);
  if (hand) {
    await L.down(3, hand.x, hand.y); await L.steps(3); s = await L.state();
    check(s.throttle === 1 && s.handbrake && s.steer < -0.3, `${tag} gas + steer + handbrake: three fingers register`, fmt(s));
    await L.up(3); await L.steps(3); s = await L.state();
    check(s.throttle === 1 && !s.handbrake && s.steer < -0.3, `${tag} gas + handbrake: lifting HAND keeps GAS and steering`, fmt(s));
  }
  await L.upAll(); await L.steps(3); s = await L.state();
  check(idle(s), `${tag} nothing held after every finger lifts (gas, steer, handbrake)`, fmt(s));
  if (tag === 'lefty') return;

  // brake + steer, and reverse while turning (the car starts stopped)
  await L.page.evaluate(() => { const v = window.__rw.player.vehicle; v.speed = 0; v.vx = 0; v.vz = 0; });
  await L.down(1, brake.x, brake.y); await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x - 60, wheel.y); await L.steps(3);
  s = await L.state();
  check(s.brake === 1 && s.steer < -0.3, `brake + steer: both register`, fmt(s));
  const p0 = await L.page.evaluate(() => { const v = window.__rw.player.vehicle; return { x: v.x, z: v.z, h: v.heading }; });
  await L.steps(180); s = await L.state();
  const rv = await L.page.evaluate((p) => { const v = window.__rw.player.vehicle; return { back: -((v.x - p.x) * Math.cos(p.h) + (v.z - p.z) * Math.sin(p.h)), gear: v.gear, x: v.x, z: v.z }; }, p0);
  check((s.speed < -0.3 || rv.back > 0.5) && s.brake === 1 && s.steer < -0.3, `reverse and turn: holding BRAKE from a stop reverses while steering`, `speed ${s.speed} moved back ${rv.back.toFixed(2)} m gear ${rv.gear} at ${rv.x.toFixed(0)},${rv.z.toFixed(0)} ${fmt(s)}`);
  await L.upAll(); await L.steps(3); s = await L.state();
  check(idle(s), `nothing held after reverse and turn`, fmt(s));

  // camera while driving: GAS held, VIEW through MORE (or on screen in the full HUD).
  // The fan folds 4 s (wall clock) after the last use, and a CI runner with software GL can take
  // that long between two page calls. So the fan is opened once first to learn where VIEW sits,
  // and with GAS held MORE and VIEW are then tapped back to back, as a thumb would.
  const more = await L.find(/rw-more/);
  let view = await L.find(/Change camera/);
  let tries = 0;
  while (!view && more && tries < 3) {
    tries++;
    await L.down(4, more.x, more.y); await L.up(4);
    for (let k = 0; k < 10 && !view; k++) { await L.page.waitForTimeout(150); view = await L.find(/Change camera/); }
  }
  if (more) await L.page.evaluate(() => { document.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }); // folds the fan (a touch elsewhere)
  await L.page.waitForFunction(() => !document.querySelector('.rw-touch').classList.contains('rw-fan-open'), null, { timeout: 10000 }).catch(() => {});
  if (check(!!view, `camera while driving: VIEW reachable through MORE`, `MORE tapped ${tries} times; fan ${await L.page.evaluate(() => document.querySelector('.rw-touch').className)}`)) {
    await L.down(1, gas.x, gas.y); await L.steps(2);
    const cam0 = (await L.state()).cam;
    const onScreen = !view.sec;
    if (!onScreen) {
      await L.down(4, more.x, more.y); await L.up(4);
      // In the page (no round trips): wait until a touch at VIEW's place would land on VIEW (the fan's fade-in).
      await L.page.waitForFunction(([x, y]) => { const e = document.elementFromPoint(x, y); return !!(e && e.closest && e.closest('[aria-label="Change camera"]')); }, [view.x, view.y], { polling: 'raf', timeout: 3000 }).catch(() => {});
    }
    await L.down(5, view.x, view.y); await L.up(5); await L.steps(3); s = await L.state();
    const toast = await L.page.evaluate(() => /Camera:/.test(document.querySelector('.rw-hud') ? document.querySelector('.rw-hud').textContent : ''));
    const hit = await L.page.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e ? (e.getAttribute && e.getAttribute('aria-label')) || String(e.className && e.className.baseVal !== undefined ? e.tagName : e.className) : null; }, [view.x, view.y]);
    check(s.throttle === 1 && (s.cam !== cam0 || toast), `camera while driving: the view changes and GAS stays held`, `cam ${cam0} -> ${s.cam}, toast ${toast}, at VIEW now: ${hit} ${fmt(s)}`);
  }
  await L.upAll(); await L.steps(3);
  check(idle(await L.state()), `nothing held after camera while driving`, fmt(await L.state()));

  // a thumb that slides from GAS onto EXIT and lifts there does not leave the car
  if (exit) {
    await L.down(1, gas.x, gas.y); await L.steps(2); await L.move(1, exit.x, exit.y, 6); await L.steps(2); await L.up(1); await L.steps(20);
    s = await L.state();
    check(s.mode === 'car' && s.vid === v0 && idle(s), `no accidental exit: a thumb sliding from GAS onto EXIT stays in the car`, fmt(s));
    await L.down(1, hand ? hand.x : brake.x, hand ? hand.y : brake.y); await L.steps(2); await L.move(1, exit.x, exit.y, 6); await L.up(1); await L.steps(20);
    s = await L.state();
    check(s.mode === 'car' && s.vid === v0 && idle(s), `no accidental exit: a thumb sliding from HAND onto EXIT stays in the car`, fmt(s));
  }

  // a cancelled touch (the system takes the touch away) lets go of everything
  await L.down(1, gas.x, gas.y); await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x + 60, wheel.y); await L.steps(2);
  await L.cancel(); await L.steps(3); s = await L.state();
  check(idle(s), `interrupted touch: a cancelled touch releases GAS and steering`, fmt(s));

  // held controls across pause and resume: the fingers stay down through the menu
  await L.page.evaluate(() => { const v = window.__rw.player.vehicle; v.speed = 0; v.vx = 0; v.vz = 0; });
  await L.down(1, gas.x, gas.y); await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x + 60, wheel.y); await L.steps(2);
  const pause = await L.find(/rw-pause/);
  if (check(!!pause, `pause: the pause button is on screen while driving`)) {
    await L.down(3, pause.x, pause.y); await L.up(3);
    await L.page.waitForFunction(() => window.__rw.menu.isOpen(), null, { timeout: 30000 });
    await L.page.waitForSelector('[data-role=resume]', { state: 'visible' });
    // Resume while both thumbs are still down (the menu closes as any resume path does).
    await L.page.evaluate(() => window.__rw.menu.close());
    await L.page.waitForFunction(() => !window.__rw.menu.isOpen() && !window.__rw.paused, null, { timeout: 30000 });
    await L.steps(10); s = await L.state();
    check(s.throttle === 0 && s.steer === 0, `pause and resume with fingers still down: GAS and steering are let go (no runaway car)`, fmt(s));
  }
  await L.upAll(); await L.steps(3); s = await L.state();
  check(idle(s), `nothing held after pause and resume`, fmt(s));
  // A real tap on PAUSE, then on the Resume button.
  if (pause) {
    await L.down(3, pause.x, pause.y); await L.up(3);
    const open = await L.page.waitForFunction(() => window.__rw.menu.isOpen(), null, { timeout: 30000 }).then(() => true, () => false);
    await L.page.waitForSelector('[data-role=resume]', { state: 'visible' });
    const r = await L.page.evaluate(() => { const b = document.querySelector('[data-role=resume]').getBoundingClientRect(); return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; });
    await L.down(4, r.x, r.y); await L.up(4);
    const back = await L.page.waitForFunction(() => !window.__rw.menu.isOpen() && !window.__rw.paused, null, { timeout: 30000 }).then(() => true, () => false);
    check(open && back, `pause and resume with taps: PAUSE opens the menu and Resume closes it`, `open ${open} resumed ${back}`);
    if (!back) await L.page.evaluate(() => window.__rw.menu.close());
  }

  // background: the app is hidden with GAS and the wheel held
  await L.down(1, gas.x, gas.y); await L.down(2, wheel.x, wheel.y); await L.move(2, wheel.x + 60, wheel.y); await L.steps(2);
  await L.page.evaluate(() => { Object.defineProperty(document, 'hidden', { value: true, configurable: true }); document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event('blur')); });
  await L.page.evaluate(() => { delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); });
  s = await L.state();
  check(s.paused, `background: hiding the app pauses the game`, fmt(s));
  await L.page.evaluate(() => { const g = window.__rw; if (g.menu.isOpen()) g.menu.close(); g.paused = false; });
  await L.steps(10); s = await L.state();
  check(s.throttle === 0 && s.steer === 0 && s.down === 0, `background with fingers down: nothing is held on return`, fmt(s));
  await L.upAll(); await L.steps(3);

  // pause menu and Back: a sub-screen goes back to the hub, the hub resumes on the button
  await L.page.keyboard.press('Escape');
  await L.page.waitForFunction(() => window.__rw.menu.isOpen(), null, { timeout: 30000 });
  const nav = await L.page.evaluate(() => {
    const g = window.__rw; const steps = [g.menu.screen()];
    g.menu.open('settings'); steps.push(g.menu.screen());
    window.__rwBack(); steps.push(g.menu.screen());
    return steps;
  });
  check(nav[1] !== nav[0] && nav[2] === nav[0], `menus and Back: Back from Settings returns to the pause hub`, JSON.stringify(nav));
  await L.page.evaluate(() => window.__rw.menu.close());
  await L.page.waitForFunction(() => !window.__rw.paused, null, { timeout: 30000 });

  // exit and enter with taps
  if (exit) {
    // Stopped first: a car still rolling from the scenarios above carries on without its driver and ENTER stays dim.
    await L.page.evaluate(() => { const v = window.__rw.player.vehicle; v.speed = 0; v.vx = 0; v.vz = 0; });
    await L.steps(10);
    await L.tap(exit);
    await L.page.waitForFunction(() => window.__rw.player.mode === 'foot', null, { timeout: 30000 }).catch(() => {});
    s = await L.state();
    check(s.mode === 'foot', `exit and enter: EXIT leaves the car`, fmt(s));
    // ENTER lights up once the walker stands clear of the door beside the car (it is dimmed and takes no taps until then).
    let enter = null;
    for (let k = 0; k < 8 && !enter; k++) { await L.steps(15); enter = await L.find(/rw-enter/); }
    const why = enter ? '' : JSON.stringify(await L.page.evaluate(() => {
      const g = window.__rw, p = g.player, e = document.querySelector('.rw-touch .rw-enter'); const r = e ? e.getBoundingClientRect() : null; const cs = e ? getComputedStyle(e) : null;
      let near = null, d = 1e9; for (const v of g.vehicles) { const k = Math.hypot(v.x - p.walker.x, v.z - p.walker.z); if (k < d) { d = k; near = v.kind; } }
      return { near: !!p.near, nearest: near, dist: +d.toFixed(1), cls: e ? e.className : null, rect: r ? [Math.round(r.left), Math.round(r.top), Math.round(r.width)] : null, pe: cs && cs.pointerEvents, op: cs && cs.opacity, vis: cs && cs.visibility, disp: cs && cs.display };
    }));
    if (check(!!enter, `exit and enter: ENTER shows beside the car`, why)) {
      await L.tap(enter);
      await L.page.waitForFunction(() => window.__rw.player.mode === 'car', null, { timeout: 30000 }).catch(() => {});
      s = await L.state();
      check(s.mode === 'car', `exit and enter: ENTER gets back in`, fmt(s));
    }
    if ((await L.state()).mode !== 'car') await L.page.evaluate(board, 'car'); // the next scenarios start in the car
  }
}

// Put the player in the nearest craft of a kind (as scripts/burnin.mjs does), or on foot.
const board = (kind) => {
  const g = window.__rw, p = g.player;
  const v = p.vehicle;
  if (v) { v.driver = null; v.speed = v.vx = v.vz = 0; p.vehicle = null; g.setPlayerMode('foot'); }
  if (kind === 'foot') return true;
  let best = null, bd = 1e12;
  for (const o of g.vehicles) { if (o.kind !== kind || o.wrecked || o.removed || o.driver) continue; const d = Math.hypot(o.x - p.x, o.z - p.z); if (d < bd) { bd = d; best = o; } }
  if (!best) {
    // A berth far off holds no craft until the player is near (systems/fleet.js): go there and let it fill.
    const s = g.fleet.spots.filter((q) => q.kind === kind).sort((q, r) => Math.hypot(q.x - p.x, q.z - p.z) - Math.hypot(r.x - p.x, r.z - p.z))[0];
    if (!s) return false;
    p.x = s.x; p.z = s.z;
    for (let i = 0; i < 120 && !s.craft; i++) g.fleet.fixedUpdate(1 / 60);
    best = s.craft;
  }
  if (!best) return false;
  const w = p.walker; w.x = w.px = best.x; w.z = w.pz = best.z;
  g.enterVehicle(best); g.snapCam();
  return g.player.vehicle === best;
};

async function craftScenarios(L) {
  const anchors = {};
  for (const kind of CRAFTS) {
    const ok = await L.page.evaluate(board, kind);
    if (!check(ok, `${kind}: board`, 'no craft of this kind on the map')) continue;
    await L.steps(20);
    const cs = await L.controls();
    report.matrix[size] ||= {};
    // What MORE holds: open the fan, list it, let it fold again.
    const more = cs.find((c) => /rw-more/.test(c.cls));
    let fan = [];
    if (more) {
      await L.down(7, more.x, more.y); await L.up(7); await L.steps(3);
      fan = (await L.controls()).filter((c) => c.sec);
      await L.down(7, more.x, more.y); await L.up(7); await L.steps(3);
    }
    // Anchors (right and bottom edges: controls are placed from that corner) for the same-place check.
    for (const [key, re] of [['Pause', /rw-pause/], ['MORE', /rw-more/], ['EXIT or ENTER', /rw-exit|rw-enter/], ['GAS', /rw-gas/], ['BRAKE', /rw-brake/]]) {
      const c = cs.find((b) => re.test(b.cls) && !b.sec);
      if (c) (anchors[key] ||= []).push({ kind, r: c.r, b: c.b });
    }
    report.matrix[size][kind] = cs.filter((c) => !c.sec).concat(fan).map((c) => ({ label: c.label, w: c.w, h: c.h, more: c.sec }));
    // EXIT keeps 12 px clear of the pedals and HAND, so a slipping thumb does not land on it.
    const exitB = cs.find((c) => /rw-exit/.test(c.cls) && !c.sec);
    if (exitB) {
      const near = cs.filter((c) => /rw-gas|rw-brake|rw-a-handbrake/.test(c.cls) && !c.sec).map((c) => ({ c, gap: Math.max(c.l - exitB.r, exitB.l - c.r, c.t - exitB.b, exitB.t - c.b) }));
      const tight = near.filter((n) => n.gap < 12);
      check(tight.length === 0, `${kind}: EXIT at least 12 px from the pedals and HAND`, tight.map((n) => `${n.c.label} ${n.gap} px`).join(', '));
    }
    const small = cs.filter((c) => !c.sec && Math.min(c.w, c.h) < MIN_TARGET);
    check(small.length === 0, `${kind}: every on-screen control at least ${MIN_TARGET} px`, small.map((c) => `${c.label} ${c.w}x${c.h}`).join(', '));
    // each hold control pressed and released alone
    for (const c of cs.filter((b) => !b.sec && HOLD.some((k) => b.cls.includes(k)))) {
      if (process.env.LAB_DEBUG) console.log('press', kind, c.label, c.cls);
      await L.down(1, c.x, c.y); await L.steps(3);
      const held = await L.state();
      await L.up(1); await L.steps(3);
      const s = await L.state();
      check(idle(s), `${kind}: ${c.label} lets go on release`, `held ${fmt(held)} after ${fmt(s)}`);
    }
    // On foot VIEW stays behind MORE: two taps, the second as soon as VIEW is under the finger (one page call
    // between them: the fan folds on a 4 s wall clock that a slow CI runner could otherwise outrun).
    if (kind === 'foot') {
      const mb = cs.find((c) => /rw-more/.test(c.cls));
      if (check(!!mb, `foot: MORE on screen`)) {
        await L.down(4, mb.x, mb.y); await L.up(4);
        const at = await L.page.waitForFunction(() => {
          const b = document.querySelector('.rw-touch .rw-sec[aria-label="Change camera"]'); if (!b) return null;
          const r = b.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + r.height / 2;
          const e = document.elementFromPoint(x, y); return e && e.closest && e.closest('[aria-label="Change camera"]') === b ? { x, y } : null;
        }, null, { polling: 'raf', timeout: 3000 }).then((h) => h.jsonValue(), () => null);
        let why = '';
        if (!at) {
          // Evidence for the CI-only miss: the fan state, what is on top at MORE, and a picture.
          why = JSON.stringify(await L.page.evaluate((m) => { const e = document.elementFromPoint(m.x, m.y); const b = document.querySelector('.rw-touch .rw-sec[aria-label="Change camera"]'); const r = b && b.getBoundingClientRect(); const cs = b && getComputedStyle(b); return { fan: document.querySelector('.rw-touch').className, atMore: e ? String(e.getAttribute && e.getAttribute('aria-label') || e.className) : null, view: b ? { r: [Math.round(r.left), Math.round(r.top), Math.round(r.width)], vis: cs.visibility, op: cs.opacity, pe: cs.pointerEvents } : null, paused: !!window.__rw.paused }; }, mb));
          await L.page.screenshot({ path: `${out}/fail-${size}-foot-more.jpg`, type: 'jpeg', quality: 70 }).catch(() => {});
        }
        if (check(!!at, `foot: VIEW reachable through MORE`, why)) {
          await L.down(5, at.x, at.y); await L.up(5); await L.steps(3);
          const toast = await L.page.evaluate(() => /Camera:/.test(document.querySelector('.rw-hud') ? document.querySelector('.rw-hud').textContent : ''));
          check(toast, `foot: VIEW through MORE changes the camera`);
        }
      }
    }
    // the throttle (or foot stick) held while steering
    const gas = cs.find((c) => /rw-gas/.test(c.cls));
    const st = steerAt(cs);
    if (st) {
      if (gas) await L.down(1, gas.x, gas.y);
      await L.down(2, st.x, st.y); await L.move(2, st.x + 40, st.y - (kind === 'foot' ? 40 : 0)); await L.steps(4);
      const s = await L.state();
      const steering = s.steer !== 0 || s.moveX !== 0 || s.moveY !== 0;
      check((!gas || s.throttle > 0) && steering, `${kind}: throttle and steering together`, fmt(s));
      await L.upAll(); await L.steps(3);
      check(idle(await L.state()), `${kind}: nothing held after both fingers lift`, fmt(await L.state()));
    } else check(false, `${kind}: a steering or stick widget on screen`, cs.map((c) => c.label).join(', '));
  }
  // Pause, MORE, EXIT, GAS and BRAKE sit in the same place in every craft that has them, so a thumb finds them blind.
  for (const [key, list] of Object.entries(anchors)) {
    const off = list.filter((a) => Math.abs(a.r - list[0].r) > 4 || Math.abs(a.b - list[0].b) > 4);
    check(off.length === 0, `same place in every craft: ${key}`, `${list[0].kind} ${list[0].r},${list[0].b} vs ` + off.map((a) => `${a.kind} ${a.r},${a.b}`).join(', '));
  }
  await L.page.evaluate(board, 'car');
}

// RUN on foot (owner 2026-12-20, "the run button doesn't do anything"; failed on 0.58.46):
// RUN alone runs straight ahead, and after a long run with the stick still held at its
// ring (winded, walking) a fresh press of RUN runs again. Real touches on the stick and RUN.
const walkerState = () => { const w = window.__rw.player.walker; return { speed: +w.speed.toFixed(2), sprinting: w.sprinting, winded: w.winded, stamina: +w.stamina.toFixed(2) }; };
async function footRunScenarios(L) {
  if (!check(await L.page.evaluate(board, 'foot'), 'foot run: on foot')) return;
  await L.page.evaluate(() => { const w = window.__rw.player.walker; w.stamina = 1; w.winded = false; w.letGo = true; if (w.arms) w.arms.weapon = 'pistol'; });
  await L.steps(20);
  const cs = await L.controls();
  const runB = cs.find((c) => /rw-a-run/.test(c.cls) && !c.sec), st = cs.find((c) => /rw-stick/.test(c.cls));
  if (!check(runB && st, 'foot run: RUN and the stick on screen', cs.map((c) => c.label).join(', '))) return;
  // RUN alone, no stick.
  const p0 = await L.page.evaluate(() => { const w = window.__rw.player.walker; return [w.x, w.z]; });
  await L.down(3, runB.x, runB.y); await L.steps(60);
  let w = await L.page.evaluate(walkerState);
  const moved = await L.page.evaluate((p) => { const w = window.__rw.player.walker; return +Math.hypot(w.x - p[0], w.z - p[1]).toFixed(2); }, p0);
  check(w.sprinting && moved > 2.5, 'foot run: RUN alone runs', JSON.stringify({ ...w, moved }));
  await L.up(3); await L.steps(30);
  // Out of breath with the stick held at full (its ring asks for the sprint all along).
  await L.down(2, st.x, st.y); await L.move(2, st.x, st.y - 70); await L.steps(10);
  await L.page.evaluate(() => { window.__rw.player.walker.stamina = 0.02; }); // skip most of the 20 s run
  await L.steps(150);
  w = await L.page.evaluate(walkerState);
  check(w.winded && !w.sprinting && w.stamina >= 0.25, 'foot run: winded, walking, breath back (setup)', JSON.stringify(w));
  await L.down(3, runB.x, runB.y); await L.steps(40);
  w = await L.page.evaluate(walkerState);
  check(w.sprinting && w.speed > 4.5, 'foot run: a RUN press runs again while the stick holds its ring', JSON.stringify(w));
  await L.upAll(); await L.steps(5);
  check(idle(await L.state()), 'foot run: nothing held after both fingers lift', fmt(await L.state()));
  await L.page.evaluate(board, 'car');
}

try {
  for (const [w, h] of sizes) {
    size = `${w}x${h}`;
    const L = await openLab(w, h);
    // First-time hint cards pause the game: mark them seen (as scripts/burnin.mjs does).
    await L.page.evaluate(() => { const g = window.__rw; for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first', 'stores', 'mapkey']) g.progress.medals['hint_' + k] = 'bronze'; });
    await L.steps(30);
    if (!only || only === 'car') {
      await carScenarios(L, 'car');
      await L.page.evaluate(() => window.__rw.touch.setLeftHanded(true)); await L.steps(5);
      await carScenarios(L, 'lefty');
      await L.page.evaluate(() => window.__rw.touch.setLeftHanded(false)); await L.steps(5);
    }
    if (!only || only === 'crafts') await craftScenarios(L);
    if (!only || only === 'foot-run') await footRunScenarios(L);
    check(L.errors.length === 0, `no page errors`, L.errors.slice(0, 2).join(' | '));
    await L.ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

// The control-accessibility matrix: per craft, the controls on screen and behind MORE (smallest size first).
const md = ['# Control accessibility matrix (touch lab)', '', 'On screen = one tap. MORE = two taps (behind the MORE button). Size is the smallest box over the sizes tested.', ''];
for (const kind of CRAFTS) {
  const by = new Map();
  for (const sz of Object.keys(report.matrix)) for (const c of report.matrix[sz][kind] || []) {
    const e = by.get(c.label) || { more: c.more, min: 1e9, sizes: 0 };
    e.min = Math.min(e.min, c.w, c.h); e.sizes++; e.more = e.more && c.more;
    by.set(c.label, e);
  }
  if (!by.size) continue;
  md.push(`## ${kind}`, '', '| control | where | smallest px | sizes |', '|---|---|---|---|');
  for (const [label, e] of by) md.push(`| ${label} | ${e.more ? 'MORE' : 'on screen'} | ${e.min} | ${e.sizes}/${sizes.length} |`);
  md.push('');
}
md.push('## Scenarios', '', '| scenario | ' + report.sizes.join(' | ') + ' |', '|---|' + report.sizes.map(() => '---|').join(''));
for (const [name, r] of Object.entries(report.scenarios)) md.push(`| ${name} | ` + report.sizes.map((s) => (r[s] === undefined ? '' : r[s] ? 'pass' : 'FAIL')).join(' | ') + ' |');
writeFileSync(`${out}/matrix.md`, md.join('\n') + '\n');
report.summary = { checks: report.checks.length, failed: report.fails.length };
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(`${report.summary.checks} checks, ${report.summary.failed} failed`);
process.exit(report.fails.length ? 1 : 0);
