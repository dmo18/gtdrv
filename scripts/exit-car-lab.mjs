// Exit Lab (D 2026-12-20: "when you exit your car you have to go a mile
// running trying to find another car because there's no traffic
// anywhere"). The real game at phone size in headless Chromium, South
// Beach: from SAMPLES seeded street spots the player drives about
// DRIVE_M m along the streets (the car moved along the road, as a player
// drives past the parked cars and traffic), stops, steps out, and the Lab
// measures how far the nearest car is that the player could get into:
// on the ground, not wrecked, standing still (|speed| < 4 m/s, as the
// ENTER search in entities/onfoot.js findEnterable), and one the carjack
// rules let the player take. The car just left does not count.
//   node scripts/exit-car-lab.mjs [--no-build] [--samples=12] [--quality=1] [--out=file.json]
// Fails when the median distance 3 s after the exit is over MEDIAN_MAX_M,
// or a sample has no enterable car within FAR_MAX_M.
// The game is built into EXIT_BUILD (default: a folder under the OS temp
// dir), never into dist/.
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { buildGame, serve } from './build.mjs';

export const MEDIAN_MAX_M = 40;
export const FAR_MAX_M = 120;
const DRIVE_M = 320, DRIVE_SPEED = 14; // m, m/s

let chromium;
try {
  ({ chromium } = await import('playwright'));
} catch {
  ({ chromium } = createRequire('/opt/node-tools/node_modules/')('playwright'));
}
const arg = (n, d) => {
  const a = process.argv.find((x) => x.startsWith('--' + n + '='));
  return a ? a.slice(n.length + 3) : d;
};
const SAMPLES = +arg('samples', 12);
const QUALITY = +arg('quality', 1);
const OUT = arg('out', '');
const priv = process.env.EXIT_BUILD || join(tmpdir(), 'palmjacked-exit-build');
if (!process.argv.includes('--no-build')) await buildGame({ outDir: priv });
const server = await serve(0, priv);
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const errors = [];
const page = await browser.newPage({ viewport: { width: 748, height: 360 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 });
page.setDefaultTimeout(1800000);
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`http://127.0.0.1:${server.address().port}/?autostart`);
await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 300000 });

const samples = await page.evaluate(([N, Q, DRIVE_M, SPEED]) => {
  const g = window.__rw;
  g.loop.stop();
  if (Q > 0) g.quality = Q;
  const run = (n) => { for (let i = 0; i < n; i++) g.step(1 / 60); };
  const press = (a) => { g.input.press(a); g.step(1 / 60); g.input.release(a); };
  run(60 * 65); // past the quiet first minute (core/quietstart.js)
  const city = g.city, p = g.player;
  let seed = 20261220;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const canEnter = g.carjack && g.carjack.canEnter;
  // The nearest car the player could get into, and the nearest of any kind.
  const nearest = (own) => {
    let enter = Infinity, any = Infinity;
    for (const v of g.vehicles) {
      if (v === own || v.removed || v.wrecked || v.kind !== 'car' || !(v.y < 1.5)) continue;
      const d = Math.hypot(v.x - p.x, v.z - p.z);
      if (d < any) any = d;
      if (Math.abs(v.speed || 0) < 4 && (!canEnter || canEnter(v)) && d < enter) enter = d;
    }
    return { enter: Math.round(enter), any: Math.round(any) };
  };
  const roads = (n) => city.nodes[n].edges.filter((id) => !city.edges[id].ped);
  const out = [];
  for (let k = 0; k < N; k++) {
    // A street start, and a seeded route along the streets from it.
    let e;
    do e = city.edges[Math.floor(rnd() * city.edges.length)]; while (e.ped || e.length < 30);
    const a = city.nodes[e.a];
    if (!p.vehicle) {
      // Back into a car for the next drive: the last one left, beside it.
      const v = g.__lab;
      if (v && !v.removed) {
        const w = p.walker;
        w.x = w.px = v.x + Math.sin(v.heading) * (v.spec.width / 2 + 0.6);
        w.z = w.pz = v.z - Math.cos(v.heading) * (v.spec.width / 2 + 0.6);
        run(2);
        press('enter');
        run(60);
      }
    }
    if (!p.vehicle) { out.push({ k, skipped: 'no car to drive' }); continue; }
    if (g.teleportPlayer(a.x, a.z)) { out.push({ k, skipped: 'no teleport' }); continue; }
    run(60);
    const v = p.vehicle;
    g.__lab = v;
    // The route: node to node, never straight back, until DRIVE_M.
    let from = e.a, edge = e, left = DRIVE_M, prevEdge = -1;
    const path = [];
    while (left > 0 && path.length < 40) {
      const to = edge.a === from ? edge.b : edge.a;
      path.push([from, to]);
      left -= edge.length;
      const next = roads(to).filter((id) => id !== edge.id && id !== prevEdge);
      if (!next.length) break;
      prevEdge = edge.id;
      edge = city.edges[next[Math.floor(rnd() * next.length)]];
      from = to;
    }
    // Drive it: the car is moved along the street centerline at SPEED, 3 m right of it.
    for (const [f, t] of path) {
      const A = city.nodes[f], B = city.nodes[t];
      const L = Math.hypot(B.x - A.x, B.z - A.z);
      if (L < 1) continue;
      const ux = (B.x - A.x) / L, uz = (B.z - A.z) / L, h = Math.atan2(uz, ux);
      for (let s = 0; s < L; s += SPEED / 60) {
        v.x = v.px = A.x + ux * s - uz * 3;
        v.z = v.pz = A.z + uz * s + ux * 3;
        v.heading = v.pheading = h;
        v.vx = ux * SPEED; v.vz = uz * SPEED; v.speed = SPEED; v.yawRate = 0;
        g.step(1 / 60);
      }
    }
    v.vx = v.vz = v.speed = 0;
    run(60);
    press('enter');
    if (p.vehicle) { run(30); press('enter'); }
    if (p.vehicle) { out.push({ k, skipped: 'could not step out' }); continue; }
    run(60 * 3);
    const at3 = nearest(v);
    run(60 * 7);
    const at10 = nearest(v);
    const parked = g.parkedCars ? g.parkedCars.live : -1;
    const traffic = g.traffic ? g.traffic.count : -1;
    out.push({ k, x: Math.round(p.x), z: Math.round(p.z), drove: Math.round(DRIVE_M - left), at3, at10, parked, traffic, vehicles: g.vehicles.length });
  }
  return out;
}, [SAMPLES, QUALITY, DRIVE_M, DRIVE_SPEED]);

const done = samples.filter((s) => !s.skipped);
const d3 = done.map((s) => s.at3.enter).sort((a, b) => a - b);
const median = d3.length ? d3[(d3.length - 1) >> 1] : Infinity;
const worst = d3.length ? d3[d3.length - 1] : Infinity;
const summary = { quality: QUALITY, samples: samples.length, measured: done.length, medianEnterM: median, worstEnterM: worst, medianMax: MEDIAN_MAX_M, farMax: FAR_MAX_M, errors };
for (const s of samples) console.log(JSON.stringify(s));
console.log(JSON.stringify(summary));
if (OUT) writeFileSync(OUT, JSON.stringify({ summary, samples }, null, 1));
await browser.close();
server.close();
const fail = errors.length || done.length < Math.ceil(samples.length * 0.75) || !(median <= MEDIAN_MAX_M) || !(worst <= FAR_MAX_M);
console.log(fail ? 'FAIL' : 'PASS');
process.exit(fail ? 1 : 0);
