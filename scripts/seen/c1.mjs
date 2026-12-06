// C1 Pedestrians with sense (docs/DESIGN_SB.md C1): the proof in the running game.
// Run: npm run seen -- c1   (South Beach is the default map)
//   - watch three signal corners at noon; every 0.1 s each active person is
//     classed by the drawn ground (city.surfaceAt, 1 is road): people standing
//     (under 0.3 m/s) on the road for more than 2 s (target 0), person-seconds
//     on the road outside a crossing, crossings started and finished, crossings
//     started on a red signal (target 0);
//   - a shot beside the crowd: share of people within 40 m that run within 0.5 s;
//   - seated people and chatting pairs on Ocean Drive at noon;
//   - a car at 30 mph down a stretch of Ocean Drive: people knocked down that
//     were on a sidewalk before it came (target 0);
//   - one picture of each behavior: waiting, crossing, sitting, chatting, fleeing.
// --quick: shorter watch.
export const item = 'c1';

const WATCH_S = 150; // s per corner (10 minutes for the three needs --watch=200)

// In the page: watch the crowd for `seconds` of game time. Returns the counters.
const WATCH = async ([seconds]) => {
  const g = window.__rw, city = g.city, slots = g.peds.slots;
  const road = (x, z) => city.surfaceAt(x, z) === 1;
  const n = 64;
  const still = new Float64Array(n), prevState = new Array(n).fill('');
  const out = { seconds, personSeconds: 0, roadSeconds: 0, longStand: 0, standers: [], maxActive: 0, started: 0, landed: 0, states: {}, roadBy: {}, cells: {}, dump: [] };
  const stood = new Uint8Array(n), roadFor = new Float64Array(n);
  for (let t = 0; t < seconds * 10; t++) {
    g.clock = 12;
    g.__tick(6, 0);
    if (t % 100 === 99) g.__tick(1, 1); // a draw now and then (the city streams on draw)
    let active = 0;
    for (let i = 0; i < slots.length && i < n; i++) {
      const p = slots[i].ped;
      if (!p.active) { still[i] = 0; stood[i] = 0; continue; }
      if (p.life && p.life !== 'ok') continue;
      active++;
      out.personSeconds += 0.1;
      out.states[p.state] = (out.states[p.state] || 0) + 0.1;
      const onRoad = road(p.x, p.z) && !(p.block && p.block.onStreet);
      if (onRoad) {
        if (p.state !== 'crossing') { out.roadSeconds += 0.1; out.roadBy[p.state] = (out.roadBy[p.state] || 0) + 0.1; const key = Math.round(p.x / 4) * 4 + ',' + Math.round(p.z / 4) * 4 + ',' + (p.block && p.block.seg ? (p.block.lot !== undefined ? 'lot' : 'st') : 'blk'); out.cells[key] = (out.cells[key] || 0) + 0.1; }
        roadFor[i] += 0.1;
        if (roadFor[i] > 6 && roadFor[i] < 6.15 && out.dump.length < 4) out.dump.push(JSON.stringify({ x: +p.x.toFixed(1), z: +p.z.toFixed(1), st: p.state, sp: +p.speed.toFixed(2), aside: +p.asideT.toFixed(1), roadT: +p.roadT.toFixed(1), at: [+p.atx.toFixed(1), +p.atz.toFixed(1)], blk: p.block && p.block.seg ? [Math.round(p.block.ax), Math.round(p.block.az), +p.block.ux.toFixed(2), +p.block.uz.toFixed(2), Math.round(p.block.len)] : 'rect', s: +p.s.toFixed(1), dir: p.dir, kind: p.kind, cool: +p.crossCool.toFixed(1) }));
        if (p.speed < 0.3) {
          still[i] += 0.1;
          if (still[i] > 2 && !stood[i]) { stood[i] = 1; out.longStand++; if (out.standers.length < 6) out.standers.push([Math.round(p.x), Math.round(p.z), p.state]); }
        } else { still[i] = 0; stood[i] = 0; }
      } else { still[i] = 0; stood[i] = 0; roadFor[i] = 0; }
      prevState[i] = p.state;
    }
    if (active > out.maxActive) out.maxActive = active;
  }
  out.top = Object.entries(out.cells).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => k + ' ' + v.toFixed(1));
  return out;
};

export async function run(h) {
  const T0 = Date.now();
  const log = (m) => console.log(`[c1 ${((Date.now() - T0) / 1000).toFixed(0)}s] ${m}`);
  const numbers = {}, fails = [];
  const check = (ok, what) => { if (!ok) fails.push(what); };
  const page = h.page;

  // Three signal corners on Washington Avenue and Collins Avenue near the start.
  const corners = await page.evaluate(() => {
    const g = window.__rw, c = g.city, s = c.spawn;
    const list = c.nodes.filter((n) => n.signal && Math.hypot(n.x - s.x, n.z - s.z) < 700).sort((a, b) => a.x * 0.2 + a.z - (b.x * 0.2 + b.z));
    const pick = [list[0], list[Math.floor(list.length / 2)], list[list.length - 1]].filter(Boolean);
    return pick.map((n) => ({ x: Math.round(n.x), z: Math.round(n.z) }));
  });
  numbers.corners = corners.length;
  check(corners.length === 3, 'three signal corners');

  // Quick: 100 s a corner, one whole signal plan (80 to 100 s; the 40 s of
  // 0.18.0 could end before a waiting person's first walk phase).
  const seconds = h.quick ? 100 : Number(h.flags.watch) || WATCH_S;
  let personSeconds = 0, roadSeconds = 0, longStand = 0, maxActive = 0;
  const standers = [], roadBy = {};
  await page.evaluate(() => { for (const k of Object.keys(window.__rw.peds.stats)) window.__rw.peds.stats[k] = 0; });
  for (const c of corners) {
    log(`corner ${c.x},${c.z}`);
    await h.at(c.x + 14, c.z + 14, 0);
    await h.steps(120, 30);
    log('arrived');
    const r = await page.evaluate(WATCH, [seconds]);
    personSeconds += r.personSeconds; roadSeconds += r.roadSeconds; longStand += r.longStand;
    maxActive = Math.max(maxActive, r.maxActive);
    for (const s of r.standers) standers.push(s);
    for (const d of r.dump) log('on road 6 s: ' + d);
    log('top road cells ' + r.top.join(' | '));
    for (const k of Object.keys(r.roadBy)) roadBy[k] = (roadBy[k] || 0) + r.roadBy[k];
  }
  const st = await page.evaluate(() => ({ ...window.__rw.peds.stats }));
  const { started, landed, onRed } = st;
  numbers.reachedCorner = st.atEnd; numbers.noRoadAhead = st.noRoad; numbers.noLandingLine = st.noLine; numbers.waitedTooLong = st.gaveUp;
  numbers.watchSeconds = seconds * corners.length;
  numbers.personSeconds = Math.round(personSeconds);
  numbers.roadSecondsOutsideCrossing = +roadSeconds.toFixed(1);
  numbers.roadSharePercent = personSeconds ? +((roadSeconds / personSeconds) * 100).toFixed(2) : 0;
  numbers.standingInLaneOver2s = longStand;
  numbers.crossingsStarted = started;
  numbers.crossingsLanded = landed;
  numbers.crossingsOnRed = onRed;
  numbers.maxPeopleActive = maxActive;
  for (const k of Object.keys(roadBy)) numbers['roadSeconds_' + k] = +roadBy[k].toFixed(1);
  if (standers.length) numbers.firstStander = standers[0][0] * 10000 + Math.abs(standers[0][1]);
  check(longStand === 0, `people standing in a lane over 2 s: ${longStand} ${JSON.stringify(standers)}`);
  check(numbers.roadSharePercent < 1, `road share ${numbers.roadSharePercent}`);
  check(onRed === 0, 'crossings on red');
  check(landed >= 1, 'at least one crossing used');

  log('watch done');
  // ---- Pictures: find each behavior, stand near it, look at it ----
  const find = (kind) => page.evaluate((kind) => {
    const g = window.__rw, px = g.player.x, pz = g.player.z;
    let best = null, bd = 1e9;
    for (const s of g.peds.slots) {
      const p = s.ped;
      if (!p.active || (p.life && p.life !== 'ok')) continue;
      if (p.state !== kind) continue;
      const d = Math.hypot(p.x - px, p.z - pz);
      if (d < bd) { bd = d; best = { x: p.x, z: p.z, h: p.heading }; }
    }
    return best;
  }, kind);
  const look = async (kind, name, wait) => {
    let hit = null;
    // Looked for every second for up to `wait` x 5 s (a person waits at a
    // corner without a signal only until the gap, often under 5 s).
    for (let k = 0; k < (wait || 12) * 5 && !hit; k++) {
      hit = await find(kind);
      if (!hit) await h.steps(60, 0);
    }
    if (!hit) return false;
    // Stand 9 m from it on the street side, facing it.
    const a = hit.h + Math.PI * 0.75;
    await h.at(hit.x + Math.cos(a) * 9, hit.z + Math.sin(a) * 9, Math.atan2(-Math.sin(a), -Math.cos(a)));
    const again = await find(kind);
    if (!again) return false;
    await h.steps(20, 5);
    await h.shot(name);
    return true;
  };
  const shots = {};
  shots.wait = await look('waiting', 'wait', 30);
  shots.cross = await look('crossing', 'cross', 30);

  log('pictures wait/cross done');
  // Ocean Drive at noon: seated people and chatting pairs.
  const od = await page.evaluate(() => { const s = window.__rw.city.spawn; return { x: s.x, z: s.z, h: s.heading || 0 }; });
  await h.at(od.x, od.z, 0);
  await page.evaluate(() => { window.__rw.clock = 12; });
  let maxSeated = 0, maxPairs = 0;
  const spots = [[0, 0], [0, -300], [0, 300], [-60, -150]];
  for (const [dx, dz] of spots) {
    await h.at(od.x + dx, od.z + dz, 0);
    // Drawn as in play for the first 4 s (the lots' benches are dressed one
    // job a drawn frame, game.later), then a draw every 30 steps.
    await h.steps(240, 2);
    await h.steps(1260, 30);
    const c = await page.evaluate(() => {
      const g = window.__rw, px = g.player.x, pz = g.player.z;
      let seated = 0, chatting = 0, pairs = 0;
      const list = g.peds.slots.map((s) => s.ped).filter((p) => p.active && Math.hypot(p.x - px, p.z - pz) < 90);
      for (const p of list) {
        if (p.state === 'sitting') seated++;
        if (p.state === 'chatting') {
          chatting++;
          for (const q of list) if (q !== p && q.state === 'chatting' && Math.hypot(q.x - p.x, q.z - p.z) < 1.4) { pairs += 0.5; break; }
        }
      }
      return { seated, chatting, pairs: Math.round(pairs) };
    });
    maxSeated = Math.max(maxSeated, c.seated);
    maxPairs = Math.max(maxPairs, c.pairs);
  }
  numbers.seatedInView = maxSeated;
  numbers.chattingPairsInView = maxPairs;
  check(maxSeated >= 4, `seated ${maxSeated} (need 4)`);
  check(maxPairs >= 2, `pairs ${maxPairs} (need 2)`);
  shots.sit = await look('sitting', 'sit', 30);
  shots.chat = await look('chatting', 'chat', 30);

  log('bench count done');
  // ---- A shot: everyone within 40 m runs within 0.5 s ----
  // Beside the crowd: next to the person with the most others within 40 m
  // around Ocean Drive (a fixed spot could be empty after the bench count).
  await h.at(od.x, od.z, 0);
  await h.steps(600, 0);
  const crowdAt = await page.evaluate(() => {
    const g = window.__rw, list = g.peds.slots.map((s) => s.ped).filter((p) => p.active && (!p.life || p.life === 'ok') && p.state !== 'fleeing');
    let best = null, bn = -1;
    for (const p of list) {
      let n = 0;
      for (const q of list) if (Math.hypot(q.x - p.x, q.z - p.z) < 40) n++;
      if (n > bn) { bn = n; best = { x: p.x, z: p.z }; }
    }
    return best;
  });
  if (crowdAt) {
    await h.at(crowdAt.x + 3, crowdAt.z, 0);
    await h.steps(60, 0);
  }
  const shot = await page.evaluate(() => {
    const g = window.__rw, px = g.player.x, pz = g.player.z;
    const set = g.peds.slots.map((s) => s.ped).filter((p) => p.active && (!p.life || p.life === 'ok') && Math.hypot(p.x - px, p.z - pz) < 40);
    g.events.emit('shot', { x: px, z: pz });
    g.__tick(30, 30);
    const ran = set.filter((p) => p.active && (p.act === 'run' || p.act === 'flee')).length;
    g.__tick(2, 2);
    return { before: set.length, ran };
  });
  numbers.shotPeopleNear = shot.before;
  numbers.shotRanWithinHalfSecond = shot.ran;
  check(shot.before === 0 || shot.ran >= shot.before - 1, `shot reaction ${shot.ran} of ${shot.before}`);
  if (shot.before > 0) {
    await h.shot('flee');
    shots.flee = true;
  }

  log('shot done');
  // ---- A car at 30 mph down Ocean Drive: nobody on a sidewalk is hit ----
  await h.steps(900, 0); // calm down
  // The drive starts on Ocean Drive facing along it (heading 0 faced across it).
  await h.at(od.x, od.z, od.h);
  await h.steps(60, 0);
  const route = await h.routeAhead(h.quick ? 250 : 500);
  await page.evaluate(() => {
    const g = window.__rw;
    window.__hit0 = g.peds.slots.filter((s) => s.ped.active && s.ped.life && s.ped.life !== 'ok').length;
    window.__downIds = new Set();
    window.__roadAtStart = null;
  });
  // People knocked down during the drive that stood off the road one second earlier.
  await page.evaluate(() => {
    const g = window.__rw, city = g.city, slots = g.peds.slots;
    window.__sidewalkHit = 0;
    window.__prevOff = new Array(slots.length).fill(false);
    const orig = g.step.bind(g);
    window.__stepOrig = orig;
    let k = 0;
    g.step = (dt) => {
      orig(dt);
      if (++k % 6 !== 0) return;
      for (let i = 0; i < slots.length; i++) {
        const p = slots[i].ped;
        if (!p.active) { window.__prevOff[i] = false; continue; }
        const down = p.life && p.life !== 'ok';
        if (down && window.__prevOff[i] && !window.__downIds.has(i)) { window.__downIds.add(i); window.__sidewalkHit++; }
        window.__prevOff[i] = !down && city.surfaceAt(p.x, p.z) !== 1;
      }
    };
  });
  // The drive: h.drive draws every 8th step, too slow for the sim proof; this one draws every 90th.
  const d = await page.evaluate(([route, mph]) => {
    const g = window.__rw, v = g.player.vehicle;
    const target = mph * 0.44704;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let i = 0, steps = 0, dist = 0, px = v.x, pz = v.z;
    while (i < route.length && steps < 60 * 90) {
      const p = route[i];
      if (Math.hypot(p.x - v.x, p.z - v.z) < 6) { i++; continue; }
      let a = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
      while (a > Math.PI) a -= 2 * Math.PI;
      while (a < -Math.PI) a += 2 * Math.PI;
      src.steer = Math.max(-1, Math.min(1, a * 2));
      const sp = Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
      src.throttle = sp < target ? 1 : 0;
      src.brake = sp > target * 1.15 ? 1 : 0;
      g.__tick(1, steps % 90 === 0 ? 1 : 0, false);
      dist += Math.hypot(v.x - px, v.z - pz); px = v.x; pz = v.z;
      steps++;
    }
    src.steer = src.throttle = src.brake = 0;
    return { meters: Math.round(dist) };
  }, [route, 30]);
  const hit = await page.evaluate(() => { const g = window.__rw; g.step = window.__stepOrig; return window.__sidewalkHit; });
  numbers.carDriveMeters = d.meters;
  numbers.sidewalkPeopleHitByCar = hit;
  check(d.meters >= (h.quick ? 150 : 400), `drive ${d.meters} m`);
  check(hit === 0, `people on a sidewalk hit by the car: ${hit}`);

  numbers.pictures = Object.values(shots).filter(Boolean).length;
  for (const k of ['wait', 'cross', 'sit', 'chat', 'flee']) if (!shots[k]) fails.push(`no picture of ${k}`);
  if (fails.length) console.log('c1 failures:', fails.join(' | '));
  return { numbers, pass: fails.length === 0 };
}
