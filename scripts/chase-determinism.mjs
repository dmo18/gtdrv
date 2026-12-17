// The getaway chase on the same code must end the same way on any machine.
// Plays the getaway job's opening drive three times in fresh pages (normal,
// CPU slowed 6x, normal) with the same scripted inputs and draw cadence, and
// records a hash of the world every second of game time. Prints the first
// second where the runs part, and which part of the state differs.
// Run: node scripts/chase-determinism.mjs [--no-build] [--rate=6]
import { readFileSync } from 'node:fs';
import { openGame } from './seen.mjs';
import { createMiamiCity } from '../src/world/miami.js';
import { junction, drivePath, lanePoint } from '../src/world/sbjobs.js';

const city = createMiamiCity(JSON.parse(readFileSync(new URL('../src/world/data/south-beach.json', import.meta.url), 'utf8')), { region: 'south-beach' });
const J = (a, b) => junction(city, a, b);
const nearestNode = (x, z) => { let b = 0, bd = Infinity; city.nodes.forEach((n, i) => { const d = Math.hypot(n.x - x, n.z - z); if (d < bd) { bd = d; b = i; } }); return b; };
function laneRoute(path) {
  const pts = [];
  for (let i = 0; i + 1 < path.length; i++) {
    const a = city.nodes[path[i]], b = city.nodes[path[i + 1]];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    for (let d = 9; d < len - 8; d += 12) pts.push(lanePoint(city, path[i], path[i + 1], d));
    if (len <= 17) pts.push(lanePoint(city, path[i], path[i + 1], len / 2));
  }
  return pts.map((p) => ({ x: p.x, z: p.z }));
}
const nearest = (route, x, z) => { let b = 0, bd = Infinity; route.forEach((p, i) => { const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; b = i; } }); return b; };

const args = process.argv.slice(2);
const rate = +((args.find((a) => a.startsWith('--rate=')) || '--rate=6').split('=')[1]);
let build = !args.includes('--no-build');

async function play(throttle) {
  const h = await openGame({ build, item: 'chase-determinism', fixedWork: !args.includes('--real-clock') });
  build = false;
  const page = h.page;
  if (throttle > 1) {
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: throttle });
  }
  const defs = await page.evaluate(() => JSON.parse(JSON.stringify(window.__rw.jobs.defs)));
  const get = defs.find((d) => d.id === 'getaway');
  const safe = get.stages[0];
  const e8 = J('Euclid Avenue', '8th Street'), e7 = J('Euclid Avenue', '7th Street');
  const full = laneRoute(drivePath(city, nearestNode(get.start.x, get.start.z + 20), e8).concat(drivePath(city, e8, e7).slice(1)));
  const route = full.slice(Math.min(full.length - 1, nearest(full, get.start.x, get.start.z) + 1));
  const cut = route.slice(0, nearest(route, safe.x, safe.z));
  await page.evaluate(() => {
    const g = window.__rw;
    const parts = () => {
      const r = (v) => Math.round(v * 1000);
      const p = g.player, v = p.vehicle || {};
      const cops = g.vehicles.filter((o) => !o.removed && o.spec && o.spec.police).map((o) => [r(o.x), r(o.z)]);
      const veh = g.vehicles.filter((o) => !o.removed).map((o) => r(o.x) + ',' + r(o.z)).sort().join(';');
      const pk = g.parked || {};
      return {
        player: [r(v.x || p.x), r(v.z || p.z), r(v.heading || 0), r(v.speed || 0), v.health],
        heat: [g.police.heat.level, r(g.police.heat.points), r(g.police.heat.unseen || 0)],
        cops: JSON.stringify(cops),
        vehicles: g.vehicles.length + '|' + veh.length + '|' + hash(veh),
        job: g.jobs.active ? [g.jobs.active.stage, r(g.jobs.active.left)] : 'none',
        curb: pk.curbLayer ? JSON.stringify(Object.keys(pk.curbLayer).length) : '-',
        quality: g.quality,
        exact: hash(g.vehicles.map((o) => o.x + ',' + o.z + ',' + o.vx + ',' + o.vz).join(';')),
        peds: g.peds && g.peds.slots ? hash(g.peds.slots.map((q) => q.ped ? (q.ped.active === false ? '-' : q.ped.x + ',' + q.ped.z) : '.').join(';')) : '-',
        cam: [r(g.camera.position.x), r(g.camera.position.z), r(g.camera.matrixWorld.elements[8] * 1000)],
        list: g.vehicles.filter((o) => !o.removed).map((o) => [o.id, o.spec && o.spec.id, o.parked ? 'P' : o.ai ? 'A' : o === v ? 'me' : '-', r(o.x), r(o.z), r(o.speed || 0)]),
      };
    };
    function hash(s) { let x = 2166136261; for (let i = 0; i < s.length; i++) { x ^= s.charCodeAt(i); x = Math.imul(x, 16777619); } return (x >>> 0).toString(16); }
    window.__probe = { log: [], parts };
    const tick = g.__tick;
    let n = 0;
    g.__tick = (k, every, m) => {
      for (let i = 0; i < k; i++) {
        tick(1, every && i % every === 0 ? 1 : 0, m);
        if (++n % 60 === 0) window.__probe.log.push({ s: n / 60, ...parts() });
        (window.__probe.rs || (window.__probe.rs = [])).push(g.rng.state() + '/' + g.vehicles.length + '/' + (g.peds ? g.peds.count : 0));
        const P = window.__probe; P.seenIds = P.seenIds || new Set(); P.spawns = P.spawns || [];
        for (const o of g.vehicles) if (!P.seenIds.has(o.id)) { P.seenIds.add(o.id); P.spawns.push(n + ':' + o.id + ':' + (o.spec && o.spec.id) + '@' + Math.round(o.x) + ',' + Math.round(o.z)); }
      }
    };
    g.police.heat.level = 0;
  });
  // A fresh sedan at the job start, then the job started from the list.
  await page.evaluate(([x, z, hd]) => { const w = window.__rw; w.enterVehicle(w.debug.spawnCar('sedan', x, z, hd)); }, [get.start.x, get.start.z, get.start.heading]);
  await h.at(get.start.x, get.start.z, get.start.heading);
  await page.evaluate(() => window.__rw.jobs.start('getaway'));
  await h.steps(90, 6);
  for (let i = 0; i < cut.length; i += 15) {
    if (!(await page.evaluate(() => !!window.__rw.jobs.active))) break;
    await h.drive(cut.slice(i, i + 15), 36);
  }
  for (let i = 0; i < 20 && (await page.evaluate(() => !!window.__rw.jobs.active)); i++) await h.steps(120, 12);
  const out = await page.evaluate(() => ({ trace: window.__probe.spawns, rs: window.__probe.rs, log: window.__probe.log, result: window.__rw.jobs.lastResult && { ok: window.__rw.jobs.lastResult.ok, msg: window.__rw.jobs.lastResult.msg, time: window.__rw.jobs.lastResult.time } }));
  out.errors = h.errors.slice();
  await h.close();
  return out;
}

const runs = [];
for (const t of args.includes('--pair') ? [1, 1] : [1, rate, 1]) {
  const r = await play(t);
  console.log(`run (cpu x${t}): ${r.log.length} s, result ${JSON.stringify(r.result)}${r.errors.length ? ' errors ' + r.errors.join(' | ') : ''}`);
  runs.push({ t, ...r });

}
let same = true;
{
  const a = runs[0].rs || [], b = runs[1].rs || [];
  const i = a.findIndex((x, k) => x !== b[k]);
  console.log(i < 0 ? 'rng: same' : 'rng parts at step ' + (i + 1) + ': ' + a.slice(Math.max(0, i - 2), i + 2).join(' ') + '  vs  ' + b.slice(Math.max(0, i - 2), i + 2).join(' '));
}
{
  const a = runs[0].trace || [], b = runs[1].trace || [];
  const i = a.findIndex((x, k) => x !== b[k]);
  console.log(i < 0 ? 'spawns: same (' + a.length + ')' : 'spawns part at #' + i + ': ' + a.slice(Math.max(0, i - 2), i + 3).join(' ') + '  vs  ' + b.slice(Math.max(0, i - 2), i + 3).join(' '));
}
for (let k = 1; k < runs.length; k++) {
  const a = runs[0].log, b = runs[k].log;
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const diff = Object.keys(a[i]).filter((key) => key !== 'list' && JSON.stringify(a[i][key]) !== JSON.stringify(b[i][key]));
    if (diff.length) {
      same = false;
      console.log(`run 1 vs run ${k + 1} (cpu x${runs[k].t}) part at ${a[i].s} s: ${diff.join(', ')}`);
      for (const key of diff) console.log(`  ${key}: ${JSON.stringify(a[i][key]).slice(0, 160)}  vs  ${JSON.stringify(b[i][key]).slice(0, 160)}`);
      if (i > 0) console.log(`  one second before: identical (${a[i - 1].s} s)`);
      const la = a[i].list.map((x) => JSON.stringify(x)), lb = b[i].list.map((x) => JSON.stringify(x));
      console.log('  only in run 1: ' + la.filter((x) => !lb.includes(x)).join(' '));
      console.log('  only in run ' + (k + 1) + ': ' + lb.filter((x) => !la.includes(x)).join(' '));
      break;
    }
  }
  if (a.length !== b.length) { same = false; console.log(`run 1 vs run ${k + 1}: ${a.length} s vs ${b.length} s`); }
}
console.log(same ? 'CHASE_DETERMINISM_OK' : 'CHASE_DETERMINISM_DIFF');
process.exit(same ? 0 : 1);
