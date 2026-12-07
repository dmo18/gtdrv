// Seen: rewards and safehouses (docs/DESIGN_PLAY.md 4, package 7).
// After the grants (Room 6, the hotel van, the sports car, the Varga
// Special, and the Buzzbox that grows Room 6 to three bays) three cars stand
// in the bays after a page reload; a reward car driven off and wrecked far
// away is back in its bay on return; arriving at the bay with 2 stars and
// no police unit in sight clears them. The view at the bays keeps the
// _example caps and adds no shader program. `--quick` runs the same (it is
// short).
export const item = 'play-home';

const MAX_CALLS = 230; // scripts/seen/_example.mjs
const MAX_TRIANGLES = 330000; // scripts/seen/_example.mjs
const MAX_PROGRAMS = 58; // the street's count (docs/STATUS.md, budget 60)
const GRANTS = ['safehouse-1', 'car-van', 'car-sports', 'car-varga', 'weapon-buzzbox'];

// The harness's page setup (scripts/seen.mjs openGame), again after a reload.
async function setup(page) {
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    for (const k of ['car', 'foot', 'boat', 'plane', 'heli', 'first']) g.progress.medals['hint_' + k] = 'bronze';
    g.daynight.setHour(13);
    const times = (g.__stepMs = []);
    g.__tick = (n, drawEvery, measure) => {
      for (let i = 0; i < n; i++) {
        const t = performance.now();
        g.step(1 / 60);
        if (measure) times.push(performance.now() - t);
        if (drawEvery && i % drawEvery === 0) g.draw(1, 1 / 60);
      }
    };
  });
}

// The cars standing in Room 6's bays now (spec ids, '' for an empty bay).
const BAYS = () => {
  const g = window.__rw, H = g.safehouses, out = [];
  if (!H || !H.places.room6) return out;
  H.places.room6.bays.forEach((b, i) => {
    const c = H.craftAt('room6', i);
    out.push(c && !c.wrecked && Math.hypot(c.x - b.x, c.z - b.z) < 0.5 ? c.spec.id : '');
  });
  return out;
};

export async function run(h) {
  const page = h.page;
  const nums = {};
  const log = {};
  await h.steps(60, 10);
  // The view of the bays from the lane behind them (the Play start's lane).
  const lookAtBays = async (name) => {
    const start = await page.evaluate(() => {
      const g = window.__rw, tr = g.traffic, b = g.safehouses.places.room6.bays[0], s = g.safehouses.places.room6.start;
      if (tr && tr.clearNear) tr.clearNear(b.x, b.z, 60);
      return s;
    });
    await h.at(start.x - Math.cos(start.heading) * 22, start.z - Math.sin(start.heading) * 22, start.heading);
    await h.steps(10, 2);
    await h.shot(name);
    return h.budget();
  };

  // Grants, then away from the hotel so the valet can park them, then saved.
  log.grant = await page.evaluate((ids) => {
    const g = window.__rw, s = g.story, H = g.safehouses;
    if (!s || !s.on || !H || !H.places.room6) return { ok: false };
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    const b0 = g.wallet ? g.wallet.balance : -1;
    for (const id of ids) s.grant(id);
    const w = g.progress.wallet;
    return { ok: true, open: H.open(), owned: w.owned.slice(), hand: g.player.walker && g.player.walker.arms ? g.player.walker.arms.weapon : '', charged: g.wallet ? b0 - g.wallet.balance : 0 };
  }, GRANTS);
  if (!log.grant.ok) { console.log('play-home: no story or no Room 6 on this map'); return { numbers: nums, pass: false }; }
  nums.charged = log.grant.charged;
  const door = await page.evaluate(() => window.__rw.safehouses.places.room6.door);
  const bay0 = await page.evaluate(() => window.__rw.safehouses.places.room6.bays[0]);
  await h.at(door.x + 300, door.z, 0);
  await h.steps(40, 10);
  log.before = await page.evaluate(BAYS);
  nums.carsInBaysBefore = log.before.filter(Boolean).length;
  // The budget at the bays, three reward cars in view (one in the Varga paint code).
  const b = await lookAtBays('bays');
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;
  await page.evaluate(() => { window.__rw.events.emit('progress'); });

  // The reload: the same save, a new page; the bays are filled on the first look, wherever the player is.
  await page.reload();
  await setup(page);
  await h.steps(2, 1);
  log.reload = await page.evaluate(BAYS);
  nums.carsInBaysAfterReload = log.reload.filter(Boolean).length;
  log.afterReload = await page.evaluate(() => {
    const g = window.__rw;
    return { granted: g.progress.story.granted.slice(), pins: g.safehouses.pins.length, home: !!(g.homeSpot && g.homeSpot({})) };
  });
  nums.programsAfterReload = (await lookAtBays('bays-reload')).programs;

  // A reward car driven off and wrecked 400 m away, then back home: it is in its bay again.
  log.wreck = await page.evaluate(([bx, bz]) => {
    const g = window.__rw, H = g.safehouses, p = g.player;
    const v = H.craftAt('room6', 0);
    if (!v) return { ok: false };
    if (p.vehicle) g.exitVehicle();
    g.enterVehicle(v);
    v.x = v.px = bx + 400; v.z = v.pz = bz; v.speed = 0;
    p.x = v.x; p.z = v.z;
    g.__tick(30, 10);
    v.health = 0; v.wrecked = true;
    if (p.vehicle === v) g.exitVehicle();
    g.__tick(60, 10);
    return { ok: true, spec: v.spec.id, wreckGone: H.craftAt('room6', 0) !== v };
  }, [bay0.x, bay0.z]);
  // Walking home: still away (no car pops up in view), then at the door.
  await h.at(door.x + 70, door.z, Math.PI);
  await h.steps(40, 10);
  log.back = await page.evaluate(([spec]) => {
    const g = window.__rw, c = g.safehouses.craftAt('room6', 0), b = g.safehouses.places.room6.bays[0];
    return { spec: c ? c.spec.id : '', fresh: !!c && !c.wrecked && c.health > 0, inBay: !!c && Math.hypot(c.x - b.x, c.z - b.z) < 0.5, same: !!c && c.spec.id === spec };
  }, [log.wreck.spec || '']);
  nums.wreckedCarBack = log.wreck.ok && log.back.fresh && log.back.inBay && log.back.same ? 1 : 0;

  // The hideout: a car 300 m off, two stars, nobody in sight, into the bay lane slow: the stars clear.
  log.hide = await page.evaluate(([dx, dz]) => {
    const g = window.__rw, p = g.player, pol = g.police, H = g.safehouses;
    const s = H.places.room6.start;
    if (!p.vehicle) {
      const c = H.craftAt('room6', 1) || H.craftAt('room6', 2);
      if (c) g.enterVehicle(c);
    }
    const v = p.vehicle;
    if (!v) return { ok: false };
    v.x = v.px = dx + 300; v.z = v.pz = dz; p.x = v.x; p.z = v.z;
    g.__tick(10, 0);
    if (pol.clearPatrols) pol.clearPatrols();
    const h = pol.heat;
    h.level = 2; h.points = 0; h.calm = 0; h.grace = 0;
    g.__tick(10, 0);
    const before = h.level;
    // Arrive: in the lane by the bays, stopped.
    v.x = v.px = s.x; v.z = v.pz = s.z; v.heading = v.pheading = s.heading; v.vx = v.vz = 0; v.speed = 0;
    p.x = v.x; p.z = v.z;
    let cleared = -1, sight = 0;
    for (let i = 0; i < 60 && cleared < 0; i++) {
      g.__tick(1, 0);
      for (const c of pol.cars) if (c.role !== 'leave' && c.role !== 'dead' && Math.hypot(c.x - p.x, c.z - p.z) < 220) sight++;
      if (h.level === 0) cleared = i + 1;
    }
    return { ok: true, before, after: h.level, cleared, unitsNear: sight, wanted: p.wanted };
  }, [door.x, door.z]);
  nums.starsBefore = log.hide.before;
  nums.starsAfter = log.hide.after;
  nums.hideoutSteps = log.hide.cleared;
  nums.unitsNearAtArrival = log.hide.unitsNear;
  await h.steps(20, 4);
  await h.shot('hideout');
  nums.pageErrors = h.errors.length;

  const pass = nums.charged === 0 && nums.carsInBaysBefore === 3 && nums.carsInBaysAfterReload === 3
    && nums.wreckedCarBack === 1 && log.hide.ok && nums.starsBefore === 2 && nums.starsAfter === 0 && nums.hideoutSteps > 0
    && nums.calls <= MAX_CALLS && nums.triangles <= MAX_TRIANGLES && nums.programs <= MAX_PROGRAMS && nums.programsAfterReload <= MAX_PROGRAMS && h.errors.length === 0;
  if (!pass || h.flags.debug) console.log('play-home:', JSON.stringify({ log, errors: h.errors.slice(0, 5) }));
  return { numbers: nums, pass };
}
