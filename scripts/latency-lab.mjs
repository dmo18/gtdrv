// Touch-to-action latency lab: real CDP touches on GAS and the steering
// widget while the car drives, timed in the page. Splits each touch into
//   input   event created -> our handler runs (main thread busy = queued input)
//   sim     handler -> the first simulation step that reads it (steps and ms)
//   draw    that step -> the next drawn frame (render cost)
//   car     that step -> the car itself responds (speed rises, wheels turn), in steps
// and reports frame pacing over a drive (p50/p95/max frame time, frames over
// 50 ms, simulation speed vs wall clock), so a slow feel can be pinned on
// input, simulation or rendering instead of average FPS.
// Checks (fail the run): every touch reaches the simulation on the first step
// after its handler; pressed GAS lights up with no fade-in; nothing stays
// held; no page errors. Timings are reported,
// not gated: a CI runner draws in software, so its milliseconds are not a phone's.
// Usage: node scripts/latency-lab.mjs [--size 915x412] [--cpu 1,4] [--trials 12]
// Writes build/latency-lab/report.json and summary.md.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const [W, H] = arg('--size', '915x412').split('x').map(Number);
const cpus = arg('--cpu', '1,4').split(',').map(Number);
const trials = Number(arg('--trials', '12'));
const out = 'build/latency-lab';
mkdirSync(out, { recursive: true });
await buildGame();
const server = await serve(0);
const port = server.address().port;
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const report = { size: `${W}x${H}`, runs: [], fails: [] };
const check = (ok, label, detail = '') => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail && !ok ? ': ' + detail : ''}`);
  if (!ok) report.fails.push(label + (detail ? ': ' + detail : ''));
  return !!ok;
};
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return +s[Math.min(s.length - 1, Math.floor(p * s.length))].toFixed(1); };
const stats = (a) => ({ n: a.length, p50: pct(a, 0.5), p95: pct(a, 0.95), max: a.length ? +Math.max(...a).toFixed(1) : null });

// ----- in the page -----
function install() {
  const g = window.__rw, L = (window.__lat = { arm: null, frames: [], drive: null });
  const v = () => g.player.vehicle;
  const ev = (e) => {
    const a = L.arm;
    if (!a || a.ev || e.type !== a.kind) return;
    a.ev = e.timeStamp; a.handler = performance.now();
  };
  // Capture on window runs just before the control's own listener (same task).
  window.addEventListener('pointerdown', ev, true);
  window.addEventListener('pointermove', ev, true);
  const poll = g.input.poll;
  g.input.poll = function () {
    const r = poll.apply(this, arguments);
    const a = L.arm;
    if (a && a.handler && !a.pick) {
      a.steps++;
      if (a.want === 'throttle' ? g.input.throttle > 0 : Math.abs(g.input.steer) > 0.05) { a.pick = performance.now(); a.pickT = g.time; }
    } else if (a && !a.handler) a.before = (a.before || 0) + 1;
    if (a && a.pick && a.carT == null) {
      const c = v();
      if (c && (a.want === 'throttle' ? c.speed > a.speed0 + 0.02 : Math.abs(c.steerAngle - a.steer0) > 0.01)) a.carT = g.time;
    }
    return r;
  };
  const upd = g.hud.update;
  g.hud.update = function () {
    const now = performance.now();
    const a = L.arm;
    if (a && a.pick && !a.frame) a.frame = now;
    if (L.drive) { L.frames.push(now); }
    return upd.apply(this, arguments);
  };
}
function arm([kind, want]) {
  const g = window.__rw, c = g.player.vehicle;
  window.__lat.arm = { kind, want, steps: 0, speed0: c ? c.speed : 0, steer0: c ? c.steerAngle : 0 };
}
const result = () => window.__lat.arm;

try {
  for (const cpu of cpus) {
    const ctx = await browser.newContext({ viewport: { width: W, height: H }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    page.setDefaultTimeout(120000);
    const errors = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto(`http://127.0.0.1:${port}/?autostart`);
    await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.player.vehicle, null, { timeout: 120000 });
    await page.evaluate(() => { const g = window.__rw; for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first', 'stores', 'mapkey']) g.progress.medals['hint_' + k] = 'bronze'; });
    const cdp = await ctx.newCDPSession(page);
    if (cpu > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate: cpu });
    const steps = async (n) => {
      const t0 = await page.evaluate(() => window.__rw.time);
      await page.waitForFunction((t) => window.__rw.time >= t, t0 + n / 60 - 1e-6, { timeout: 60000 + n * 1000, polling: 30 });
    };
    await steps(30);
    await page.evaluate(install);
    const box = (re) => page.evaluate((src) => {
      const e = [...document.querySelectorAll('.rw-touch .rw-btn, .rw-touch .rw-wheel, .rw-touch .rw-pad, .rw-touch .rw-stick')].find((b) => new RegExp(src).test(b.className) && b.getBoundingClientRect().width > 0);
      if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, re.source);
    const gas = await box(/rw-gas/), wheel = await box(/rw-wheel|rw-pad|rw-stick/);
    if (!check(gas && wheel, `cpu x${cpu}: GAS and steering on screen`)) { await ctx.close(); continue; }
    const fingers = new Map();
    const send = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts || [...fingers.values()] });
    const down = (id, x, y) => { fingers.set(id, { id, x, y, radiusX: 8, radiusY: 8, force: 1 }); return send('touchStart'); };
    const up = (id) => { const f = fingers.get(id); fingers.delete(id); return send('touchEnd', [f]); };
    const waitDone = () => page.waitForFunction(() => { const a = window.__lat.arm; return a && a.pick && a.frame && a.carT != null; }, null, { timeout: 30000, polling: 30 }).catch(() => null);
    const run = { cpu, gas: [], steer: [], frames: null, errors: 0 };
    const row = (a) => ({
      input: +(a.handler - a.ev).toFixed(1),
      simMs: +(a.pick - a.handler).toFixed(1), simSteps: a.steps,
      draw: a.frame ? +(a.frame - a.pick).toFixed(1) : null,
      carSteps: a.carT != null ? Math.round((a.carT - a.pickT) * 60) : null,
      total: a.frame ? +(a.frame - a.ev).toFixed(1) : null,
    });
    // GAS from a stop.
    for (let k = 0; k < trials; k++) {
      await page.evaluate(() => { const c = window.__rw.player.vehicle; c.speed = c.vx = c.vz = 0; });
      await steps(2);
      await page.evaluate(arm, ['pointerdown', 'throttle']);
      await down(1, gas.x, gas.y);
      await waitDone();
      const a = await page.evaluate(result);
      if (a && a.pick) run.gas.push(row(a)); else check(false, `cpu x${cpu}: GAS touch ${k + 1} reached the simulation`, JSON.stringify(a));
      if (k === 0) {
        // Press feedback: the pressed face must not fade in (a 0.1 s ease read as lag).
        const tr = await page.evaluate(() => { const f = document.querySelector('.rw-touch .rw-gas.rw-down .rw-face'); return f ? getComputedStyle(f).transitionDuration : 'not pressed'; });
        check(/^0s(, 0s)*$/.test(tr), `cpu x${cpu}: GAS lights up at once when pressed (no fade-in)`, tr);
      }
      await up(1); await steps(6);
    }
    // Steering while GAS is held and the car rolls.
    await down(1, gas.x, gas.y); await steps(60);
    for (let k = 0; k < trials; k++) {
      await down(2, wheel.x, wheel.y); await steps(2);
      const dir = k % 2 ? -1 : 1;
      await page.evaluate(arm, ['pointermove', 'steer']);
      fingers.get(2).x = wheel.x + dir * 40; await send('touchMove');
      await waitDone();
      const a = await page.evaluate(result);
      if (a && a.pick) run.steer.push(row(a)); else check(false, `cpu x${cpu}: steering touch ${k + 1} reached the simulation`, JSON.stringify(a));
      await up(2); await steps(8);
    }
    // Frame pacing over 6 s of driving (GAS still held).
    const t0 = await page.evaluate(() => { const L = window.__lat; L.arm = null; L.frames = []; L.drive = { wall: performance.now(), sim: window.__rw.time }; return 0; });
    await page.waitForTimeout(6000 + t0);
    const fp = await page.evaluate(() => {
      const L = window.__lat, f = L.frames, d = [];
      for (let i = 1; i < f.length; i++) d.push(f[i] - f[i - 1]);
      const wall = (performance.now() - L.drive.wall) / 1000, sim = window.__rw.time - L.drive.sim;
      L.drive = null;
      return { d, wall, sim };
    });
    run.frames = { ...stats(fp.d), over50: fp.d.filter((x) => x > 50).length, simSpeed: +(fp.sim / fp.wall).toFixed(2) };
    await up(1); await steps(3);
    const held = await page.evaluate(() => { const i = window.__rw.input; return i.throttle + i.brake + Math.abs(i.steer); });
    check(held === 0, `cpu x${cpu}: nothing held after the fingers lift`, `throttle+brake+|steer| = ${held}`);
    for (const [name, rows] of [['GAS', run.gas], ['steering', run.steer]]) {
      const late = rows.filter((r) => r.simSteps > 1);
      check(rows.length === trials && late.length === 0, `cpu x${cpu}: every ${name} touch read by the first simulation step after its handler`, late.length ? `${late.length} late: ` + JSON.stringify(late[0]) : `${rows.length}/${trials} measured`);
    }
    run.errors = errors.length;
    check(errors.length === 0, `cpu x${cpu}: no page errors`, errors.slice(0, 2).join(' | '));
    run.summary = {};
    for (const key of ['gas', 'steer']) {
      const rs = run[key];
      run.summary[key] = Object.fromEntries(['input', 'simMs', 'draw', 'carSteps', 'total'].map((f) => [f, stats(rs.map((r) => r[f]).filter((x) => x != null))]));
    }
    report.runs.push(run);
    await ctx.close();
  }
} finally {
  await browser.close();
  server.close();
}

const md = [`# Touch-to-action latency (${report.size})`, '', 'Milliseconds are p50 / p95 / max on this runner (software rendering), not a phone. Steps are 1/60 s simulation steps.', ''];
md.push('| CPU | control | input wait in frames (p50) | input (event to handler) | sim (handler to step) | draw (step to frame) | car responds (steps) | total (event to frame) |', '|---|---|---|---|---|---|---|---|');
const f3 = (s) => (s && s.n ? `${s.p50} / ${s.p95} / ${s.max}` : '-');
for (const r of report.runs) for (const key of ['gas', 'steer']) {
  const s = r.summary[key];
  md.push(`| x${r.cpu} | ${key === 'gas' ? 'GAS' : 'steering'} | ${s.input.n && r.frames.p50 ? (s.input.p50 / r.frames.p50).toFixed(1) : '-'} | ${f3(s.input)} | ${f3(s.simMs)} | ${f3(s.draw)} | ${f3(s.carSteps)} | ${f3(s.total)} |`);
}
md.push('', '| CPU | frame ms p50 / p95 / max | frames over 50 ms | simulation speed (1 = real time) |', '|---|---|---|---|');
for (const r of report.runs) md.push(`| x${r.cpu} | ${r.frames.p50} / ${r.frames.p95} / ${r.frames.max} | ${r.frames.over50} of ${r.frames.n} | ${r.frames.simSpeed} |`);
md.push('', report.fails.length ? `**${report.fails.length} check(s) failed.**` : 'All checks passed.');
writeFileSync(`${out}/summary.md`, md.join('\n') + '\n');
writeFileSync(`${out}/report.json`, JSON.stringify(report, null, 1));
console.log(md.join('\n'));
process.exit(report.fails.length ? 1 : 0);
