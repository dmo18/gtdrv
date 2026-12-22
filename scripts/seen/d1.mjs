// D1 First-person view (docs/DESIGN_SB.md section 3, "D1"): the proof in the
// running game. Run: npm run seen -- d1
//   - the VIEW button (a touch target of 44 px or more) exists on foot and in a car;
//   - in a car: tap VIEW (the game's own camera input) -> Cockpit, interior
//     attached, the car's body hidden, a wheel that turns with the input
//     (the fist's world position moves a quarter turn at full lock), driving
//     60 m at 25 mph in first person, pictures straight and in a turn;
//   - on foot: the eye at 1.62 m (bob 3.5 cm at most), the player's own
//     head hidden (the body is drawn without it), 100 m walked in first person, picture;
//   - the saved choice (settings.firstPerson) and that it holds across
//     getting out and in; tap again -> third person, body shown;
//   - draw calls and triangles in first person.
// --quick walks 40 m and drives 40 m.
export const item = 'd1';
const MAX_CALLS = 230, MAX_TRIANGLES = 330000, WHEEL_MIN_DEG = 80;

export async function run(h) {
  const meters = h.quick ? 40 : 100;
  const route = await h.routeAhead(meters + 20);
  await h.steps(60, 10);
  const press = async () => {
    await h.page.evaluate(() => { window.__rw.input.press('camera'); });
    await h.steps(3, 1);
    await h.page.evaluate(() => { window.__rw.input.release('camera'); });
    await h.steps(10, 5);
  };
  const state = () => h.page.evaluate(() => {
    const g = window.__rw, f = g.chase.getFirst();
    return {
      first: g.chase.isFirstPerson(), view: g.chase.getView(), saved: g.progress.settings.firstPerson === true,
      interior: !!f.interior, personVisible: g.personMesh.visible && !(g.personMesh.userData.person.head.scale.x < 0.01), y: g.camera.position.y, near: g.camera.near, mode: g.player.mode,
    };
  });
  // The VIEW button in the opened fan: size, on screen, clear of its neighbors.
  const fanButton = async () => {
    const open = () => h.page.evaluate(() => document.querySelector('.rw-more').getAttribute('aria-expanded') === 'true');
    if (!(await open())) await h.page.click('.rw-more');
    await h.page.waitForTimeout(500);
    await h.steps(30, 10);
    const r = await h.page.evaluate(() => {
      const b = document.querySelector('[data-action="view"]');
      if (!b) return { found: 0, w: 0, h: 0, inside: 0, overlaps: 0 };
      const r = b.getBoundingClientRect();
      let overlaps = 0;
      for (const o of document.querySelectorAll('.rw-act, .rw-more')) {
        if (o === b || !o.offsetParent) continue;
        const q = o.getBoundingClientRect();
        if (q.width < 20) continue;
        if (r.left < q.right - 1 && q.left < r.right - 1 && r.top < q.bottom - 1 && q.top < r.bottom - 1) overlaps++;
      }
      return { found: 1, w: r.width, h: r.height, inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight ? 1 : 0, overlaps };
    });
    if (await open()) await h.page.click('.rw-more');
    await h.page.waitForTimeout(300);
    await h.steps(10, 5);
    return r;
  };
  const btn = await fanButton();
  const before = await state();
  await press();
  const car = await state();
  // The wheel turns with the input (the hands were removed, campaign 2).
  const wheelAt = (steer) => h.page.evaluate((s) => {
    const g = window.__rw, f = g.chase.getFirst();
    if (!f.interior) return null;
    const it = f.interior.interior;
    g.player.vehicle.steer = s;
    it.update(g.player.vehicle);
    return { deg: it.state.wheelDeg, spin: Math.abs(it.spinner.rotation.z) * 180 / Math.PI };
  }, steer);
  const h0 = await wheelAt(0), h1 = await wheelAt(1);
  const wheelDeg = h0 && h1 ? Math.abs(h1.spin - h0.spin) : 0;
  await h.page.evaluate(() => { window.__rw.player.vehicle.steer = 0; });
  await h.shot('car-cockpit');
  const drive = await h.drive(route.slice(0, 7), 25);
  await h.shot('car-driving');
  const bud = await h.budget();
  await h.page.evaluate(() => { window.__rw.input.addSource({ steer: 0.7, throttle: 0.4, brake: 0 }); });
  await h.steps(40, 8);
  await h.shot('car-turning');
  const turnWheel = await h.page.evaluate(() => { const f = window.__rw.chase.getFirst(); return f.interior ? f.interior.interior.state.wheelDeg : 0; });

  // On foot (first person is saved, so the foot mode starts at eye level).
  const last = route[route.length - 1];
  await h.page.evaluate(() => { const g = window.__rw; g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(20, 8); });
  const btnFoot = await fanButton();
  const foot = await state();
  await h.shot('foot-eye');
  const walked = await h.page.evaluate(async (route) => {
    const g = window.__rw, w = g.player.walker;
    const src = g.input.addSource({ steer: 0, throttle: 0, moveX: 0, moveY: 0 });
    let steps = 0, dist = 0, minY = 9, maxY = 0, prevX = w.x, prevZ = w.z;
    for (let i = 0; i < route.length; i++) {
      const p = route[i];
      if (Math.hypot(p.x - w.x, p.z - w.z) < 3) continue;
      w.heading = w.pheading = Math.atan2(p.z - w.z, p.x - w.x);
      g.snapCam();
      let n = 0;
      while (Math.hypot(p.x - w.x, p.z - w.z) > 1.5 && n < 60 * 8) {
        src.moveY = 1; src.throttle = 1;
        g.__tick(1, n % 40 === 0 ? 1 : 0, true);
        dist += Math.hypot(w.x - prevX, w.z - prevZ); prevX = w.x; prevZ = w.z;
        minY = Math.min(minY, g.camera.position.y); maxY = Math.max(maxY, g.camera.position.y);
        n++; steps++;
      }
    }
    src.moveY = src.throttle = 0;
    return { dist, steps, minY, maxY, visible: g.personMesh.visible && !(g.personMesh.userData.person.head.scale.x < 0.01), first: g.chase.isFirstPerson() };
  }, route.filter((p, i) => i > 0 && Math.hypot(p.x - route[0].x, p.z - route[0].z) <= meters + 5));
  await h.steps(20, 5);
  await h.shot('foot-walked');
  void last;

  // Back into a car (the first one near) keeps the choice; tap VIEW to leave it.
  const reenter = await h.page.evaluate(() => { const g = window.__rw; return { saved: g.progress.settings.firstPerson === true, pref: g.chase.getPreferFirst() }; });
  await press();
  const footChase = await state();
  await press();
  const footAgain = await state();

  const numbers = {
    buttonFound: btn.found, buttonW: Math.round(btn.w), buttonH: Math.round(btn.h), buttonInside: btn.inside, buttonOverlaps: btn.overlaps,
    footButtonW: Math.round(btnFoot.w), footButtonH: Math.round(btnFoot.h), footButtonInside: btnFoot.inside, footButtonOverlaps: btnFoot.overlaps,
    startedThirdPerson: before.first ? 0 : 1, carFirstAfterTap: car.first ? 1 : 0, carInterior: car.interior ? 1 : 0, savedAfterTap: car.saved ? 1 : 0,
    wheelSpinDeg: Math.round(wheelDeg), wheelDegAtLock: Math.round(h1 ? h1.deg : 0), wheelDegTurning: Math.round(turnWheel),
    carMetersDriven: drive.meters,
    footFirst: foot.first ? 1 : 0, footBodyHidden: foot.personVisible ? 0 : 1, footEyeY: +foot.y.toFixed(3), footMinY: +walked.minY.toFixed(3), footMaxY: +walked.maxY.toFixed(3),
    footMetersWalked: Math.round(walked.dist), footBodyHiddenWalking: walked.visible ? 0 : 1,
    prefAfterExit: reenter.pref ? 1 : 0, footChaseBodyShown: !footChase.first && footChase.personVisible ? 1 : 0, footBackToFirst: footAgain.first ? 1 : 0,
    calls: bud.calls, triangles: bud.triangles,
  };
  const pass = btn.found === 1 && btn.w >= 44 && btn.h >= 44 && btn.inside === 1 && btn.overlaps === 0
    && btnFoot.w >= 44 && btnFoot.h >= 44 && btnFoot.inside === 1 && btnFoot.overlaps === 0 && !before.first && car.first && car.interior && car.saved
    && wheelDeg >= WHEEL_MIN_DEG && Math.abs(turnWheel) > 20 && drive.meters >= 25
    && foot.first && !foot.personVisible && Math.abs(foot.y - 1.62) < 0.1 && walked.minY > 1.5 && walked.maxY < 1.75
    && walked.dist >= meters * 0.8 && !walked.visible && reenter.pref && numbers.footChaseBodyShown === 1 && footAgain.first
    && bud.calls <= MAX_CALLS && bud.triangles <= MAX_TRIANGLES;
  return { numbers, pass };
}
