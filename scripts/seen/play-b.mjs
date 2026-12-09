// Seen: Chain B, Pink Slips (docs/DESIGN_PLAY.md 4, package 8). In the
// running game on South Beach, with A1 to A3 done, a scripted driver (the
// play-slice bot, scripts/seen/play-slice.mjs installBot) plays:
//   - B1 Shakedown Lap: into the start ring, the briefing, Pip's muscle car on
//     the grid, three rivals beside and behind; one forced loss first (the
//     leading rival is put over the line): the rematch must be back on the
//     grid within 2 s, the rivals 3 percent slower; then two laps and the
//     finish down Lincoln Road, and it must be first;
//   - B3 Midnight Mile: Ocean Drive at night, 14th to 5th, first through the
//     speed line;
//   - B4 Title Fight: 5th Street up Collins to the Grand Crescent against the
//     champion, two stars from 17th, the roadblock at 30th; it must finish
//     (a champion first is a restart at the last checkpoint, and counts as a miss).
// Every 10 steps of a race each rival on the street is measured the way
// scripts/seen/c3.mjs measures police cars (the class of caraudit): the
// ground under its middle (city.surfaceAt: sidewalk, median, off the road)
// and under its four corners 0.3 m in (curb); none may leave the roadway.
// Times are game time in fixed steps, the detail is fixed and every draw
// finishes its street tiles, so the run is the same every time. `--quick`
// runs the same; `--debug` prints the legs.
import { installBot } from './play-slice.mjs';

export const item = 'play-b';

const MAX_REMATCH_S = 2;
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, MAX_PROGRAMS = 58; // scripts/seen/_example.mjs; the street's 58 of 60

// The page side: the rival roadway sampler and the race driver.
function installRaces() {
  const g = window.__rw;
  const P = g.storyPinks, city = g.city, sf = city.surfaceAt;
  const M = (g.__pb = { samples: 0, sidewalk: 0, median: 0, off: 0, curb: 0, worst: [], n: 0, misses: [], retries: [], done: {}, starts: {} });
  const ground = (v) => {
    const s = sf(v.x, v.z);
    if (s === 2) return 'sidewalk';
    if (s === 3) return 'median';
    if (s !== 1) return 'off';
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading), hl = v.spec.length / 2 - 0.3, hw = v.spec.width / 2 - 0.3;
    for (let c = 0; c < 4; c++) {
      const al = c & 1 ? hl : -hl, la = c & 2 ? hw : -hw;
      if (sf(v.x + ch * al - sh * la, v.z + sh * al + ch * la) !== 1) return 'curb';
    }
    return '';
  };
  const step0 = g.step;
  g.step = (dt) => {
    step0(dt);
    if (++M.n % 10 !== 0 || !P.mine || !g.story.run || g.story.run.phase !== 'run') return;
    for (const r of P.rivals) {
      if (!r.on || !r.car) continue;
      M.samples++;
      const k = ground(r.car);
      if (k) { M[k]++; if (M.worst.length < 5) M.worst.push([P.mine, r.k, k, Math.round(r.car.x), Math.round(r.car.z), +r.sim.side.toFixed(2)]); }
    }
  };
  g.events.on('storyMiss', (e) => M.misses.push([e.id, e.index, e.reason, +g.time.toFixed(2)]));
  g.events.on('storyRetry', (e) => M.retries.push([e.id, e.index, +e.seconds.toFixed(3), +g.time.toFixed(2)]));
  g.events.on('storyDone', (e) => { M.done[e.id] = { t: +(g.time - (M.starts[e.id] || 0)).toFixed(2), medal: e.medal }; });
  g.events.on('storyStart', (e) => { M.starts[e.id] = g.time; });
  // Drive the running race: the bot along the course's points from the next gate on, in chunks.
  g.__race = (id, mph, maxS, lineK) => {
    const CHUNK_S = 5; // s the bot drives before it looks again where it is on the course (runs in the page)
    const CLEAR_M = 70; // m round the bot swept of traffic before each chunk (the race is the proof, not the traffic)
    const s = g.story, b = g.__bot, c = P.courses[id];
    const line = lineK >= 0 ? c.lines[lineK] : c.player;
    const legs = [];
    let t = 0;
    while (s.active === id && t < maxS) {
      const gs = P.gate < c.gates.length ? c.gates[Math.max(0, P.gate - 1)].s : c.endS;
      const pts = [];
      for (let i = 0; i < line.pts.length; i++) if (line.ps[i] >= gs - 25) pts.push(line.pts[i]);
      const v = g.player.vehicle;
      if (v && g.traffic && g.traffic.clearNear) g.traffic.clearNear(v.x + Math.cos(v.heading) * 40, v.z + Math.sin(v.heading) * 40, CLEAR_M);
      const r = b.go({ pts, mph, maxS: CHUNK_S, police: false, trace: false });
      t += r.steps / 60;
      legs.push([r.why, Math.round(r.x), Math.round(r.z), P.gate, s.run ? s.run.stage : -1, s.run ? s.run.phase : '']);
    }
    return legs;
  };
}

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    // A1 to A3 done: Pip's chain is open. A copy of the story state, as a
    // loaded save is: the host binds it again and rebuilds its rings (the
    // idle arrow reads the pins every step, so they are built already).
    const story = JSON.parse(JSON.stringify(g.progress.story));
    for (const id of ['A1', 'A2', 'A3']) story.done[id] = 'gold';
    g.progress.story = story;
  });
  await page.evaluate(installBot);
  await page.evaluate(installRaces);
  await h.steps(30, 10);

  // Into a start ring by car, stop: the briefing, then the mission starts by itself.
  const startAt = (id) => page.evaluate((id) => {
    const g = window.__rw, s = g.story, p = s.placeOf(id);
    const v = g.player.vehicle;
    if (!v) return { ok: false, why: 'no car' };
    const back = 6;
    v.x = v.px = p.x - Math.cos(p.heading) * back; v.z = v.pz = p.z - Math.sin(p.heading) * back;
    v.heading = v.pheading = p.heading; v.vx = v.vz = 0; v.speed = 0; v.wrecked = false;
    if (v.spec && v.spec.health > 0) v.health = v.spec.health;
    g.player.x = v.x; g.player.z = v.z;
    if (g.traffic && g.traffic.clearNear) g.traffic.clearNear(p.x, p.z, 30);
    g.snapCam();
    let n = 0;
    while (s.active !== id && n < 60 * 12) { g.__tick(1, n % 30 === 0 ? 1 : 0); n++; }
    return { ok: s.active === id, waited: +(n / 60).toFixed(2), offered: s.offered, why: s.why(id) };
  }, id);

  // ---- B1 ----
  const b1start = await startAt('B1');
  const b1board = await page.evaluate(() => {
    const g = window.__rw, b = g.__bot, P = g.storyPinks;
    b.out();
    const ok = b.board(P.muscle, 30);
    let n = 0;
    while (g.story.run && g.story.run.stage < 1 && n < 120) { g.__tick(1, 0); n++; }
    return { ok, stage: g.story.run ? g.story.run.stage : -1, rivals: P.rivals.filter((r) => r.on).length };
  });
  await h.steps(20, 4);
  await h.shot('b1-grid');
  // The forced loss: after the countdown the leading rival is put over the line.
  const forced = await page.evaluate(() => {
    const g = window.__rw, s = g.story, P = g.storyPinks, c = P.courses.B1, v = g.player.vehicle;
    const brake = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: false });
    g.__tick(60 * 3 + 5, 10);
    const t0 = P.rivals.map((r) => +r.time.toFixed(2));
    const lead = P.rivals[0];
    lead.sim.d = lead.line.total;
    let n = 0;
    while (s.run.phase !== 'retry' && n < 30) { g.__tick(1, 0); n++; }
    const missT = g.time;
    n = 0;
    while (s.run.phase === 'retry' && n < 600) { g.__tick(1, 0); n++; }
    const back = g.time - missT;
    brake.brake = 0;
    const onGrid = Math.hypot(v.x - c.grid.x, v.z - c.grid.z);
    const pv = g.player.vehicle;
    return {
      back: +back.toFixed(3), onGrid: +Math.hypot(pv.x - c.grid.x, pv.z - c.grid.z).toFixed(2), was: +onGrid.toFixed(2), stage: s.run.stage, misses: s.run.misses,
      pace: P.pace, t0, t1: P.rivals.map((r) => +r.time.toFixed(2)), rivalsBack: P.rivals.every((r) => r.on && !r.done && r.sim.t === 0), spec: pv.spec.id,
    };
  });
  log.forced = forced;
  nums.rematchSeconds = forced.back;
  nums.rematchOnGrid = forced.onGrid < 0.5 && forced.rivalsBack && forced.stage === 1 && forced.spec === 'muscle' ? 1 : 0;
  nums.rematchPace = +forced.pace.toFixed(3);
  await h.shot('b1-rematch');
  log.b1 = await page.evaluate(() => window.__rw.__race('B1', 42, 400, -1));
  const b1 = await page.evaluate(() => window.__rw.__pb.done.B1 || null);
  nums.b1Won = b1 ? 1 : 0;
  nums.b1Seconds = b1 ? b1.t : -1;
  await h.shot('b1-done');

  // ---- B3 ----
  // B2 counts as done here (it is proven by test/storypinks.test.js): B3 opens after B2.
  // A copy of the story state, as a loaded save is: the host binds it again and rebuilds its rings.
  await page.evaluate(() => {
    const g = window.__rw, st = JSON.parse(JSON.stringify(g.progress.story));
    st.done.B2 = 'bronze';
    g.progress.story = st;
  });
  const b3start = await startAt('B3');
  await h.steps(40, 4);
  await h.shot('b3-grid');
  log.b3 = await page.evaluate(() => window.__rw.__race('B3', 62, 200, -1));
  const b3 = await page.evaluate(() => window.__rw.__pb.done.B3 || null);
  nums.b3Won = b3 ? 1 : 0;
  nums.b3Seconds = b3 ? b3.t : -1;
  await h.shot('b3-done');
  await page.evaluate(() => window.__rw.daynight.setHour(13));

  // ---- B4 ----
  const b4start = await startAt('B4');
  log.b4 = await page.evaluate(() => window.__rw.__race('B4', 68, 700, 0));
  const b4 = await page.evaluate(() => window.__rw.__pb.done.B4 || null);
  nums.b4Done = b4 ? 1 : 0;
  nums.b4Seconds = b4 ? b4.t : -1;
  await h.shot('b4-done');

  const M = await page.evaluate(() => window.__rw.__pb);
  log.M = M;
  nums.rivalSamples = M.samples;
  nums.rivalSidewalk = M.sidewalk; nums.rivalMedian = M.median; nums.rivalOffRoad = M.off; nums.rivalCurb = M.curb;
  nums.misses = M.misses.length;
  nums.b4Misses = M.misses.filter((m) => m[0] === 'B4').length;
  nums.worstRetrySeconds = M.retries.reduce((a, r) => Math.max(a, r[2]), 0);
  const b = await h.budget();
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;
  nums.pageErrors = h.errors.length;
  log.starts = { b1start, b1board, b3start, b4start };
  if (h.flags.debug) console.log(JSON.stringify(log));

  const off = M.sidewalk + M.median + M.off + M.curb;
  const pass = b1start.ok && b1board.ok && b1board.rivals === 3
    && nums.rematchSeconds > 0 && nums.rematchSeconds < MAX_REMATCH_S && nums.rematchOnGrid === 1 && Math.abs(nums.rematchPace - 0.97) < 1e-9
    && nums.b1Won === 1 && b3start.ok && nums.b3Won === 1 && b4start.ok && nums.b4Done === 1
    && M.misses.filter((m) => m[0] !== 'B4').length === 1 && nums.worstRetrySeconds < MAX_REMATCH_S
    && M.samples > 1000 && off === 0
    && b.calls <= MAX_CALLS && b.triangles <= MAX_TRIANGLES && b.programs <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass) console.log('play-b:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }).slice(0, 6000));
  return { numbers: nums, pass };
}
