// Opening film: a first install in headless Chromium at phone size, PLAY,
// then a simple thumb driver (GAS held, steering along the start street, then
// along the GPS line) for the first minutes. The simulation is stepped by
// hand (fixed 1/60 s steps, no wall clock), a picture is taken every few
// seconds of game time, and a timeline of what a player sees is written:
// speed, the objective line, every toast, moving cars near and ahead, stars,
// flow and points. For judging the first two minutes, not a pass/fail check.
//
// usage: node scripts/opening-film.mjs [--out dir] [--seconds 120] [--every 4] [--size 844x390] [--no-build] [--idle 0] [--cruise 31] [--trace]
//   --idle N: the driver waits N s before touching anything (a hesitant first player)
import { createRequire } from 'node:module';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (name, dflt) => {
  const i = process.argv.indexOf('--' + name);
  return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : dflt;
};
const out = resolve(arg('out', 'dist/opening-film'));
const seconds = Number(arg('seconds', '120'));
const every = Number(arg('every', '4'));
const idle = Number(arg('idle', '0'));
const [W, H] = arg('size', '844x390').split('x').map(Number);
const dist = resolve(arg('dist', join(tmpdir(), 'palmjacked-opening-film')));
await mkdir(out, { recursive: true });
if (!process.argv.includes('--no-build')) await buildGame({ minify: false, outDir: dist });
const server = await serve(0, dist);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.setDefaultTimeout(120000);
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));

const install = (cruise) => {
  const g = window.__rw;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
  const v0 = g.player.vehicle;
  const line = { x: v0.x, z: v0.z, dx: Math.cos(v0.heading), dz: Math.sin(v0.heading) };
  const toasts = [];
  const toast0 = g.hud.toast;
  g.hud.toast = (t, s, k) => { toasts.push([Math.round(g.time * 10) / 10, k || '', String(t)]); toast0(t, s, k); };
  const t0 = g.time;
  let firstMove = -1, stuck = 0, rev = 0, revSteer = 0;
  function drive() {
    const v = g.player.vehicle;
    if (!v) { src.throttle = 0; src.steer = 0; return; }
    const sp = Math.abs(v.speed);
    let pt = null;
    const tr = g.objective && g.objective.tracker;
    if (tr && tr.active && tr.route && tr.route.ok && tr.route.n >= 2) {
      const r = tr.route, want = Math.min(r.length, tr.along + Math.max(8, 5 + sp * 0.7));
      let i = Math.max(0, tr.seg);
      while (i + 2 < r.n && r.cum[i + 1] < want) i++;
      const l = r.cum[i + 1] - r.cum[i] || 1, t = Math.max(0, Math.min(1, (want - r.cum[i]) / l));
      pt = { x: r.x[i] + (r.x[i + 1] - r.x[i]) * t, z: r.z[i] + (r.z[i + 1] - r.z[i]) * t };
    }
    if (!pt) {
      const a = (v.x - line.x) * line.dx + (v.z - line.z) * line.dz + 14 + sp * 0.7;
      pt = { x: line.x + line.dx * a, z: line.z + line.dz * a };
    }
    // A car ahead in the way: round it on the side with more room (as a player weaving through traffic).
    {
      const fx = Math.cos(v.heading), fz = Math.sin(v.heading);
      let side = 0, bal = 1e9;
      for (const c of g.vehicles) {
        if (c === v || c.wrecked || (c.y || 0) > 3) continue;
        const dx = c.x - v.x, dz = c.z - v.z, al = dx * fx + dz * fz, lat = -dx * fz + dz * fx;
        const rel = sp - Math.max(0, (c.vx || 0) * fx + (c.vz || 0) * fz);
        if (al < 2 || al > 12 + rel * 2.2 || Math.abs(lat) > 2.4 || al > bal) continue;
        bal = al; side = lat >= 0 ? -3.4 : 3.4;
      }
      if (side) pt = { x: pt.x - fz * side, z: pt.z + fx * side };
    }
    let err = Math.atan2(pt.z - v.z, pt.x - v.x) - v.heading;
    err = Math.atan2(Math.sin(err), Math.cos(err));
    // A thumb driver: flat out on a straight, down to a corner's speed before a turn, hands off in the air.
    let want = cruise;
    if (tr && tr.active && tr.route && tr.route.ok) {
      const t = tr.next();
      if (t && t.kind !== 'arrive' && t.kind !== 'depart' && tr.toTurn < 16 + sp * 2.2) want = Math.min(want, 9);
    }
    want = Math.max(6, want - want * 0.6 * Math.min(1, Math.abs(err) / 0.7));
    if (v.air && v.air.on) { src.steer = 0; src.throttle = 1; src.brake = 0; return; }
    // Stuck against something for 1.5 s: back out for 1.6 s with the wheel turned, as a player would.
    stuck = sp < 1 ? stuck + 1 / 60 : 0;
    if (stuck > 1.5 && rev <= 0) { rev = 1.6; revSteer = err >= 0 ? -0.9 : 0.9; stuck = 0; }
    if (rev > 0) { rev -= 1 / 60; src.steer = revSteer; src.throttle = 0; src.brake = 1; return; }
    src.steer = Math.max(-1, Math.min(1, err * 2.2));
    src.throttle = sp < want ? 1 : 0;
    src.brake = sp > want + 3 ? 1 : 0;
  }
  function run(sec, hold) {
    const n = Math.round(sec * 60);
    for (let i = 0; i < n; i++) {
      if (hold) { src.throttle = 0; src.steer = 0; } else drive();
      g.step(1 / 60);
      const v = g.player.vehicle;
      if (firstMove < 0 && v && Math.abs(v.speed) > 2) firstMove = g.time - t0;
    }
  }
  function look() {
    const v = g.player.vehicle, p = g.player;
    const fx = v ? Math.cos(v.heading) : 1, fz = v ? Math.sin(v.heading) : 0;
    let near = 0, ahead = 0, parked = 0;
    for (const c of g.vehicles) {
      if (c === v) continue;
      const dx = c.x - p.x, dz = c.z - p.z, d = Math.hypot(dx, dz);
      if (d > 150) continue;
      if (c.driver) { near++; if (dx * fx + dz * fz > 0) ahead++; } else parked++;
    }
    const tr = g.objective && g.objective.tracker;
    const nt = tr && tr.active && tr.route && tr.route.ok ? tr.next() : null;
    let gps = nt ? `${nt.kind} ${nt.name || ''} in ${Math.round(tr.toTurn)} m` : '';
    if (nt && window.__filmTrace) { const r = tr.route; gps += ' [' + Array.from({ length: r.turnCount }, (_, i) => r.turns[i].kind + '@' + Math.round(r.turns[i].at) + ' ' + r.turns[i].name).join('; ') + `] len ${Math.round(r.length)} dest ${Math.round(r.destX)},${Math.round(r.destZ)} partial ${r.partial}`; }
    let cops = 0, copD = 1e9;
    for (const c of (g.police && g.police.cars) || []) { if (c.removed) continue; cops++; copD = Math.min(copD, Math.hypot(c.x - p.x, c.z - p.z)); }
    const f = g.flow || {};
    const q = (s) => { const e = document.querySelector(s); return e && e.offsetParent ? e.textContent.trim().replace(/\s+/g, ' ') : ''; };
    return {
      t: Math.round((g.time - t0) * 10) / 10, mph: v ? Math.round(Math.abs(v.speed) * 2.237) : -1, x: Math.round(p.x), z: Math.round(p.z),
      stage: g.story && g.story.stage ? g.story.stage.key : '', mode: p.mode || '', moving: near, ahead, parked, stars: g.police ? g.police.stars : 0, tier: f.tier || 0, run: Math.round(f.run || 0),
      score: g.score ? g.score.total : 0, cops, copD: cops ? Math.round(copD) : -1, gps, heading: v ? Math.round(v.heading * 100) / 100 : 0, story: g.story ? g.story.active || '' : '', prompt: q('.rw-prompt'), firstMove: Math.round(firstMove * 10) / 10,
    };
  }
  const draw = () => { for (let i = 0; i < 10; i++) g.draw(1, 0.1); };
  window.__film = { run, look, draw, toasts };
  return true;
};

const rows = [];
try {
  const url = `http://127.0.0.1:${server.address().port}/`;
  await page.goto(url);
  await page.evaluate(() => localStorage.clear());
  await page.goto(url);
  await page.waitForFunction(() => window.__rw && document.getElementById('play') && !document.getElementById('play').disabled, null, { timeout: 120000 });
  await page.tap('#play');
  // The opening swoop ends on GAS; the driver takes over as soon as the game runs.
  await page.waitForFunction(() => window.__rw.loop.running, null, { timeout: 30000 });
  await page.keyboard.down('ArrowUp');
  await page.waitForFunction(() => !window.__rw.introReel.active && !(window.__rw.titleCam && window.__rw.titleCam.active), null, { timeout: 30000 });
  await page.keyboard.up('ArrowUp');
  await page.waitForTimeout(300);
  if (await page.evaluate(() => window.__rw.menu.isAsking && window.__rw.menu.isAsking())) await page.tap('.rw-menu-ask [data-steering="wheel"]');
  await page.evaluate(() => window.__rw.loop.stop());
  if (process.argv.includes('--trace')) await page.evaluate(() => { window.__filmTrace = true; });
  await page.evaluate(install, Number(arg('cruise', '31')));
  const snap = async (t) => {
    await page.evaluate(() => window.__film.draw());
    await page.waitForTimeout(150);
    const name = `t${String(Math.round(t)).padStart(3, '0')}.jpg`;
    try { await page.screenshot({ path: join(out, name), type: 'jpeg', quality: 72, timeout: 120000 }); } catch (e) { console.log('no picture', name, String(e.message).split('\n')[0]); }
    return name;
  };
  for (let t = 0; t <= seconds; t += every) {
    const s = await page.evaluate(() => window.__film.look());
    s.shot = await snap(t);
    rows.push(s);
    console.log(`${String(s.t).padStart(6)} s ${String(s.mph).padStart(3)} mph  cars ${s.moving} (${s.ahead} ahead) parked ${s.parked}  stars ${s.stars} cops ${s.cops} (${s.copD} m)  x${s.tier} run ${s.run}  pts ${s.score}  ${s.story} ${s.stage} | ${s.prompt} | ${s.gps} @${s.x},${s.z} h${s.heading}`);
    if (t < seconds) await page.evaluate(([sec, hold]) => window.__film.run(sec, hold), [every, t < idle]);
  }
  const toasts = await page.evaluate(() => window.__film.toasts);
  console.log('toasts:');
  for (const x of toasts) console.log(`  ${String(x[0]).padStart(6)} ${x[1].padEnd(9)} ${x[2]}`);
  await writeFile(join(out, 'timeline.json'), JSON.stringify({ size: `${W}x${H}`, rows, toasts, errors }, null, 1));
  if (errors.length) console.log('page errors:', errors.slice(0, 5).join(' | '));
} finally {
  await browser.close();
  server.close();
}
