// Seen: a chase that catches the player ends (docs/PLAYTEST.md 2).
// Free roam with Room 6 granted, three stars, the player stopped in the car
// on a street about 400 m from home. The police drive up, park and step
// out; with two units within 20 m for 4 s the player is Busted: the card
// shows, 180 points are taken (60 a star), the stars clear, and the car
// stands at the hotel's car start with the player at the wheel, free to
// drive off; every police car leaves. Before that the same at two stars:
// the old warning (no fine, no card, nobody moved). Game time only (fixed 1/60 s steps), so
// the run is the same every time. `--quick` runs the same (it is short).
export const item = 'play-bust';

const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_BUST_S = 60; // from the stars to the card, the police coming from 150 to 300 m
const MAX_CORNER_S = 6; // from two units within 20 m to the card
const MAX_HOME_M = 15; // the car start by the bays
const HOME_NEAR = 250, MIN_LET_GO_M = 30; // core/respawn.js HOME_NEAR; let go off the scene

// Wanted at `level` and standing still: steps until the stars are gone (at most maxS).
const STAND = ([level, maxS]) => {
  const g = window.__rw, heat = g.police.heat, p = g.player;
  const out = { t: -1, corner: -1, minUnits: 0, level0: level, fineToast: 0 };
  if (g.story.closeResult) g.story.closeResult();
  heat.level = level; heat.points = 0; heat.grace = 0; heat.unseen = 0;
  const bal0 = g.wallet.balance, x0 = p.x, z0 = p.z;
  let cornerAt = -1;
  for (let k = 1; k <= maxS * 60; k++) {
    g.__tick(1, k % 20 === 0 ? 1 : 0);
    let units = 0;
    for (const c of g.police.cars) if (c.role !== 'leave' && c.role !== 'dead' && Math.hypot(c.x - x0, c.z - z0) < 20) units++;
    for (const o of g.police.officers) if (o.active && o.life === 'ok' && Math.hypot(o.x - x0, o.z - z0) < 20) units++;
    if (units >= 2 && cornerAt < 0) cornerAt = k;
    if (units < 2 && heat.level > 0) cornerAt = -1;
    if (heat.level === 0) { out.t = k / 60; out.corner = cornerAt < 0 ? -1 : (k - cornerAt) / 60; out.minUnits = units; break; }
  }
  const card = document.querySelector('[data-role=story-result]');
  const v = p.vehicle;
  out.cardOn = !!card && !card.classList.contains('rw-story-off');
  out.cardText = out.cardOn ? card.textContent : '';
  out.paid = bal0 - g.wallet.balance;
  out.moved = Math.hypot(p.x - x0, p.z - z0);
  out.inCar = !!v && v.driver === 'player';
  out.speed = v ? Math.abs(v.speed) : -1;
  out.onRoad = g.city.onRoad(p.x, p.z);
  out.last = { ...g.police.lastBust };
  out.wanted = p.wanted;
  return out;
};

export async function run(h) {
  const page = h.page;
  const nums = {};
  // Fixed detail and every draw finishing its street tiles (as play-slice),
  // so traffic and the police do not hang on the machine's speed.
  await page.evaluate(() => {
    const g = window.__rw;
    if (g.graphics && 'adaptive' in g.graphics) { g.graphics.adaptive = false; g.resize(); }
    const st = g.cityMesh && g.cityMesh.userData.stream;
    if (st && !g.__drawFlush) {
      const draw = g.draw;
      g.__drawFlush = true;
      g.draw = (a, dt) => { draw(a, dt); st.flush(g.camera); };
    }
  });
  await h.steps(60, 10);
  // Room 6 granted (as after A1), any running event off, a street spot 350 to 450 m from the hotel.
  const setup = await page.evaluate(() => {
    const g = window.__rw, s = g.story, H = g.safehouses;
    if (!s || !s.on || !H || !H.places.room6) return { ok: false };
    if (s.active && s.quit) s.quit();
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    s.grant('safehouse-1');
    if (s.closeResult) s.closeResult();
    const st = H.places.room6.start, N = g.city.nodes, E = g.city.edges;
    let spot = null;
    for (let i = 0; i < E.length && !spot; i++) {
      const e = E[i], a = N[e.a], b = N[e.b];
      if (e.causeway || e.bridge || e.ped || !(e.length > 60)) continue;
      const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, d = Math.hypot(x - st.x, z - st.z);
      if (d > 350 && d < 450 && g.city.onRoad(x, z)) spot = { x, z, heading: Math.atan2(b.z - a.z, b.x - a.x), d };
    }
    return { ok: !!spot, spot, start: st, open: H.open(), veh: g.player.vehicle ? g.player.vehicle.spec.id : '' };
  });
  if (!setup.ok) { console.log('play-bust: no story, no Room 6 or no street spot on this map'); return { numbers: nums, pass: false }; }
  await h.at(setup.spot.x, setup.spot.z, setup.spot.heading);
  await h.steps(30, 10);
  await h.shot('before');

  // ---- two stars, standing still: the old warning ----
  const w = await page.evaluate(STAND, [2, MAX_BUST_S + 30]);
  nums.warnSeconds = +w.t.toFixed(2);
  nums.warnFine = w.paid;
  nums.warnMoved = Math.round(w.moved);
  nums.warnCard = w.cardOn ? 1 : 0;
  // The police leave; 10 s later the same spot again with three stars.
  await h.steps(60 * 10, 20);
  await h.at(setup.spot.x, setup.spot.z, setup.spot.heading);

  // ---- three stars, standing still ----
  const a = await page.evaluate(STAND, [3, MAX_BUST_S + 10]);
  await h.shot('card');
  const b = await h.budget();
  nums.bustSeconds = +a.t.toFixed(2);
  nums.cornerSeconds = +a.corner.toFixed(2);
  nums.cardShown = a.cardOn && /Busted!/.test(a.cardText) && /Fine: 180 points/.test(a.cardText) && /Dropped off (at home|down the road)/.test(a.cardText) ? 1 : 0;
  nums.starsAfter = a.wanted;
  nums.fine = a.paid;
  nums.movedMeters = Math.round(a.moved);
  const home = await page.evaluate((st) => { const p = window.__rw.player; return Math.hypot(p.x - st.x, p.z - st.z); }, setup.start);
  nums.homeMeters = +home.toFixed(1);
  nums.atTheWheel = a.inCar && a.speed === 0 && a.onRoad ? 1 : 0;
  nums.calls = b.calls;
  nums.programs = b.programs;
  // The card closes by itself; the police are gone from the hotel; the player drives off.
  await h.steps(60 * 5, 20);
  const after = await page.evaluate(() => {
    const g = window.__rw, p = g.player, card = document.querySelector('[data-role=story-result]');
    let near = 0;
    for (const c of g.police.cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 100) near++;
    return { cardOn: !!card && !card.classList.contains('rw-story-off'), stars: g.police.heat.level, near, chasing: g.police.cars.filter((c) => c.role !== 'leave').length };
  });
  nums.cardClosed = after.cardOn ? 0 : 1;
  nums.starsStayGone = after.stars === 0 ? 1 : 0;
  nums.policeNearAfter = after.near;
  nums.policeStillChasing = after.chasing;
  const route = await h.routeAhead(60);
  const d = await h.drive(route, 25);
  nums.droveOffMeters = d.meters;
  nums.droveOffReached = d.reached ? 1 : 0;
  await h.shot('free');

  const pageErrors = h.errors.length;
  nums.pageErrors = pageErrors;

  const pass = a.t > 0 && a.t <= MAX_BUST_S && a.corner >= 0 && a.corner <= MAX_CORNER_S
    && nums.cardShown === 1 && nums.starsAfter === 0 && nums.fine === 180
    && a.last.level === 3 && a.last.moved && a.last.card
    // (0.23.1, owner: a bust must not send you back to the start: let go at home only
    // within HOME_NEAR, else down the road, off the scene; the leaving units may still be in sight.)
    && (a.last.home ? home <= MAX_HOME_M : nums.movedMeters >= MIN_LET_GO_M && nums.movedMeters <= HOME_NEAR + 50) && nums.atTheWheel === 1
    && nums.cardClosed === 1 && nums.starsStayGone === 1 && nums.policeStillChasing === 0
    // (Free to drive off: 40 m, or to the end of a street that ends sooner.)
    && (nums.droveOffMeters >= 40 || (nums.droveOffReached === 1 && nums.droveOffMeters >= 15))
    && w.t > 0 && nums.warnFine === 0 && nums.warnMoved === 0 && nums.warnCard === 0
    && nums.calls <= MAX_CALLS && nums.programs <= MAX_PROGRAMS && pageErrors === 0;
  return { numbers: nums, pass };
}
