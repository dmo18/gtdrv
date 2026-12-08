// Seen script for the on-foot pace (owner, phone play: "when walking, he
// runs, then slows, then runs"): the player on foot on the open sand of the
// Beach map, the chase camera following, the stick held through the game's
// input as the touch stick sends it (sprint ring on past 0.85 of full drag,
// off under 0.6, src/core/input.js stickSprint), steady and with a thumb's
// wobble (8 percent of the drag, 5 degrees) at 60 and 20 touch events a
// second. Counts run-slow-run changes of pace and the run's speed band.
// `--quick`: 20 s a run (the full run 40 s).
export const item = 'footpace';

// Thresholds.
const SURGES_MAX = 0; // run, slow under 2.5 m/s, run again over 4, while the stick is held
const RUN_BAND_MAX = 0.03; // share of the full run while it runs

// ---- in the page ------------------------------------------------------------
function setup() {
  const g = window.__rw, col = g.world.collision;
  for (let k = 0; k < 4 && g.player.mode !== 'foot'; k++) { g.input.press('enter'); g.__tick(20, 10); g.input.release('enter'); g.__tick(40, 10); }
  const clear = (x0, z0, x1, z1) => {
    for (let x = x0; x <= x1; x += 3) for (let z = z0; z <= z1; z += 3) if (col.resolveCircle(x, z, 1.4, 0).hit) return false;
    return true;
  };
  for (let z = -20; z >= -300; z -= 10) {
    for (const off of [18, 8, 28, -2]) {
      const x = 5124 - z * 0.0967 + off;
      if (clear(x - 6, z - 130, x + 6, z + 6) && (!g.city.isGround || g.city.isGround(x, z))) return { x, z, foot: g.player.mode === 'foot' };
    }
  }
  return { foot: g.player.mode === 'foot' };
}
function paceRun([x, z, secs, mag0, wob, hz, seed]) {
  const g = window.__rw, w = g.player.walker;
  w.x = w.px = x; w.z = w.pz = z; w.heading = w.pheading = -Math.PI / 2; w.vx = w.vz = 0; w.speed = 0;
  w.stamina = 1; w.winded = false; w.gait = 0; w.mag = 0;
  g.snapCam();
  if (!g.__foot) g.__foot = g.input.addSource({ moveX: 0, moveY: 0, sprint: false });
  const src = g.__foot;
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const every = Math.round(60 / hz), n = Math.round(secs * 60);
  let fast = false, slowed = false, surges = 0, first = -1, lo = 99, hi = 0, minAll = 99, maxAll = 0;
  src.sprint = false;
  for (let i = 0; i < n; i++) {
    if (i % every === 0) {
      const raw = mag0 * (1 + (rnd() * 2 - 1) * wob), ang = (rnd() * 2 - 1) * 0.087 * (wob > 0 ? 1 : 0);
      const m = Math.min(raw, 1);
      src.moveX = Math.sin(ang) * m;
      src.moveY = Math.cos(ang) * m;
      src.sprint = raw > (src.sprint ? 0.6 : 0.85);
    }
    g.__tick(1, i % 8 === 0 ? 1 : 0);
    const v = w.speed;
    if (v > 4) { if (slowed) surges++; fast = true; slowed = false; } else if (fast && v < 2.5) slowed = true;
    if (w.sprinting && first < 0) first = i;
    if (first >= 0 && i >= first + 90 && i < first + 360) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (i > 90) { minAll = Math.min(minAll, v); maxAll = Math.max(maxAll, v); }
  }
  src.moveX = src.moveY = 0; src.sprint = false;
  g.__tick(30, 10);
  const R = 5;
  return { surges, ran: first >= 0 ? 1 : 0, runLo: first >= 0 ? +lo.toFixed(3) : -1, runHi: first >= 0 ? +hi.toFixed(3) : -1, runBand: first >= 0 ? +((hi - lo) / R).toFixed(4) : 0, min: +minAll.toFixed(3), max: +maxAll.toFixed(3), mode: g.player.mode };
}

// ---- the run ----------------------------------------------------------------
export async function run(h) {
  const { page } = h;
  await h.steps(60, 20);
  const spot = await page.evaluate(setup);
  if (!spot.x || !spot.foot) { console.log('problem: not on foot on clear sand', JSON.stringify(spot)); return { numbers: { spotFound: spot.x ? 1 : 0, onFoot: spot.foot ? 1 : 0 }, pass: false }; }
  const secs = h.quick ? 20 : 40;
  const numbers = {};
  const problems = [];
  const runs = [['steady1', 1, 0, 60], ['wobble1at60', 1, 0.08, 60], ['wobble1at20', 1, 0.08, 20], ['wobble08at20', 0.8, 0.08, 20], ['walk05at20', 0.5, 0.08, 20]];
  for (const [name, mag, wob, hz] of runs) {
    const r = await page.evaluate(paceRun, [spot.x, spot.z, secs, mag, wob, hz, 11]);
    for (const k in r) if (typeof r[k] === 'number') numbers[name + '_' + k] = r[k];
    if (r.surges > SURGES_MAX) problems.push(`${name}: ${r.surges} run-slow-run changes of pace`);
    if (r.ran && r.runBand > RUN_BAND_MAX) problems.push(`${name}: run band ${r.runBand}`);
    if (name === 'steady1') await h.shot('foot');
  }
  const b = await h.budget();
  numbers.programs = b.programs;
  for (const p of problems) console.log('problem:', p);
  numbers.problems = problems.length;
  return { numbers, pass: problems.length === 0 };
}
