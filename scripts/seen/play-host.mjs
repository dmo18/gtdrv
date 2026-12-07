// Seen: the story host (docs/DESIGN_PLAY.md 4, package 3). A two-stage test
// mission is laid over A1 near the start (game.story.register, the way the
// chain packages add their content): the gold pin shows it, the car stops
// in its ring, the briefing card shows and START starts it; the first stage
// is missed on purpose (the car rolls on and waits out the clock), the run
// is back at its checkpoint in under 2 s (the car where the mission began,
// pointed its way, no moving traffic 80 m ahead); both stages are driven,
// the result card shows, and the gold pin moves on to A2. Pictures at
// 780x360 and 690x280. `--quick` runs the same (it is short).
export const item = 'play-host';

const SMALL = [690, 280];
const MAX_RETRY_S = 2;
const MAX_BACK_M = 1.5;

export async function run(h) {
  const page = h.page;
  const nums = {};
  await h.steps(60, 10);
  const route = await h.routeAhead(430);
  const setup = await page.evaluate((route) => {
    const g = window.__rw, s = g.story;
    if (g.streetEvents && g.streetEvents.active) g.streetEvents.cancel('Seen');
    const pick = (m) => route[Math.min(route.length - 1, Math.round(m / 10))];
    const a = pick(40), b = pick(220), c = pick(400), a2 = pick(60);
    const heading = Math.atan2(a2.z - a.z, a2.x - a.x);
    const why = s.register('A1', {
      start: { x: a.x, z: a.z, heading },
      stages: [
        { kind: 'go', text: 'Drive to the first ring', x: b.x, z: b.z, r: 12, limit: 25 },
        { kind: 'park', text: 'Stop in the last ring', x: c.x, z: c.z, r: 12, checkpoint: true, limit: 90 },
      ],
      par: { time: 60 },
    });
    g.__seenStory = { miss: -1, retry: -1, retrySeconds: -1, done: null };
    g.events.on('storyMiss', () => { g.__seenStory.miss = g.time; });
    g.events.on('storyRetry', (e) => { g.__seenStory.retry = g.time; g.__seenStory.retrySeconds = e.seconds; });
    g.events.on('storyDone', (e) => { g.__seenStory.done = e; });
    g.__tick(2, 1);
    const pin = s.pin;
    return { why, a, b, c, pin0: pin ? { id: pin.id, x: pin.x, z: pin.z } : null, pins: s.pins.length };
  }, route);
  nums.registered = setup.why === '' ? 1 : 0;
  nums.goldPinIsTest = setup.pin0 && setup.pin0.id === 'A1' && Math.hypot(setup.pin0.x - setup.a.x, setup.pin0.z - setup.a.z) < 1 ? 1 : 0;
  await h.shot('pin-minimap');

  // Brake to a stop (a source of input like the harness's drive).
  const stop = () => page.evaluate(() => {
    const g = window.__rw, v = g.player.vehicle;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 1, handbrake: false });
    let n = 0;
    while (Math.abs(v.speed) > 0.3 && n < 600) { g.__tick(1, n % 8 === 0 ? 1 : 0); n++; }
    src.brake = 0;
    g.__tick(2, 1);
    return n;
  });

  // To the ring and stop: the briefing card.
  await h.drive([setup.a], 15);
  await stop();
  await h.steps(6, 2);
  const offer = await page.evaluate(() => {
    const g = window.__rw, el = document.querySelector('[data-role="story-brief"]');
    return { offered: g.story.offered, card: !!el && el.offsetParent !== null };
  });
  nums.briefShown = offer.offered === 'A1' && offer.card ? 1 : 0;
  await h.shot('brief');
  await page.setViewportSize({ width: SMALL[0], height: SMALL[1] });
  await page.waitForTimeout(120);
  await h.steps(2, 1);
  await h.shot('brief-690x280');
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(120);
  await page.click('[data-role="story-start"]');
  await h.steps(2, 1);
  const began = await page.evaluate(() => {
    const g = window.__rw, v = g.player.vehicle;
    return { active: g.story.active, x: v.x, z: v.z, heading: v.heading };
  });
  nums.started = began.active === 'A1' ? 1 : 0;

  // Miss on purpose: roll on 70 m, stop short of the ring and wait out the 25 s clock.
  await h.drive(route.slice(5, 11), 15);
  await stop();
  const missed = await page.evaluate(() => {
    const g = window.__rw;
    let n = 0;
    while (g.__seenStory.miss < 0 && n < 60 * 40) { g.__tick(1, n % 8 === 0 ? 1 : 0); n++; }
    return { missed: g.__seenStory.miss >= 0, line: document.querySelector('.rw-prompt, [class*="prompt"]') ? '' : '' };
  });
  nums.missed = missed.missed ? 1 : 0;
  await h.shot('miss');
  const back = await page.evaluate(([bx, bz, bh]) => {
    const g = window.__rw;
    let n = 0;
    while (g.__seenStory.retry < 0 && n < 60 * 5) { g.__tick(1, n % 8 === 0 ? 1 : 0); n++; }
    const v = g.player.vehicle, fx = Math.cos(v.heading), fz = Math.sin(v.heading);
    let ahead = 0;
    for (const o of g.traffic.cars) {
      if (o.removed) continue;
      const dx = o.x - v.x, dz = o.z - v.z, al = dx * fx + dz * fz;
      if (al > 0 && al < 80 && Math.abs(-dx * fz + dz * fx) < 6) ahead++;
    }
    let dh = v.heading - bh;
    while (dh > Math.PI) dh -= 2 * Math.PI;
    while (dh < -Math.PI) dh += 2 * Math.PI;
    return { seconds: g.__seenStory.retrySeconds, dist: Math.hypot(v.x - bx, v.z - bz), dh: Math.abs(dh), ahead, stage: g.story.run ? g.story.run.stage : -1 };
  }, [began.x, began.z, began.heading]);
  nums.retrySeconds = Math.round(back.seconds * 100) / 100;
  nums.backMeters = Math.round(back.dist * 100) / 100;
  nums.backHeadingRad = Math.round(back.dh * 1000) / 1000;
  nums.trafficAhead80m = back.ahead;
  await h.shot('retry');

  // Play it through: both rings, stop in the last.
  await h.drive(route.slice(4, 23), 25);
  await h.drive(route.slice(23), 18);
  await stop();
  await h.steps(4, 2);
  const done = await page.evaluate((pin0) => {
    const g = window.__rw, s = g.story, el = document.querySelector('[data-role="story-result"]');
    const pin = s.pin;
    return {
      done: g.__seenStory.done, card: !!el && el.offsetParent !== null, text: el ? el.textContent : '',
      pin: pin ? { id: pin.id, x: pin.x, z: pin.z } : null, moved: !!pin && !!pin0 && Math.hypot(pin.x - pin0.x, pin.z - pin0.z) > 5,
      saved: g.progress.story.done.A1 || '',
    };
  }, setup.pin0);
  nums.finished = done.done && done.done.id === 'A1' ? 1 : 0;
  nums.resultShown = done.card ? 1 : 0;
  nums.medal = { gold: 3, silver: 2, bronze: 1 }[done.saved] || 0;
  nums.goldPinMovedToA2 = done.pin && done.pin.id === 'A2' && done.moved ? 1 : 0;
  await h.shot('result');
  await page.setViewportSize({ width: SMALL[0], height: SMALL[1] });
  await page.waitForTimeout(120);
  await h.steps(2, 1);
  await h.shot('result-690x280');
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(120);
  // The card closes by itself; the Next line names the new gold pin.
  await h.steps(60 * 5, 8);
  const after = await page.evaluate(() => {
    const el = document.querySelector('[data-role="story-result"]');
    return { closed: !el || el.offsetParent === null };
  });
  nums.resultClosed = after.closed ? 1 : 0;
  await page.evaluate(() => window.__rw.map.fullMap.open(Object.assign({}, { x: window.__rw.player.x, z: window.__rw.player.z, heading: 0, zoomMeters: 190, blips: [], blipCount: 0, waypoint: null, markers: window.__rw.map.allMarkers, route: null, routeSeg: 0, northUp: false, legend: false })));
  await page.waitForTimeout(200);
  await h.shot('map');
  await page.evaluate(() => window.__rw.map.fullMap.close());
  const b = await h.budget();
  nums.calls = b.calls; nums.triangles = b.triangles; nums.programs = b.programs;

  const pass = nums.registered === 1 && nums.goldPinIsTest === 1 && nums.briefShown === 1 && nums.started === 1 && nums.missed === 1
    && back.seconds >= 0 && back.seconds < MAX_RETRY_S && back.dist < MAX_BACK_M && back.dh < 0.05 && back.ahead === 0
    && nums.finished === 1 && nums.resultShown === 1 && nums.goldPinMovedToA2 === 1 && nums.resultClosed === 1;
  if (!pass) console.log('play-host:', JSON.stringify({ setup, offer, began, back, done }));
  return { numbers: nums, pass };
}
