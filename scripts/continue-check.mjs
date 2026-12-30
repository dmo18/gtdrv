// Continue after a real page reload (D 2026-12-30: a reload during the
// opening offered no Continue, because the opening is driven in a loaned car
// and no place was saved). Used by scripts/smoke.mjs on the built game:
// title, Start, drive, reload, Continue, the loan's end, reload, Continue.
// `page` is a Playwright page, `url` the game's address, `check(ok, label)`.
export async function continueCheck(page, url, check) {
  const ready = () => page.waitForFunction(() => {
    const b = document.getElementById('play');
    return window.__rw && b && !b.hidden && !b.disabled;
  }, null, { timeout: 120000 });
  const running = () => page.waitForFunction(() => window.__rw && window.__rw.loop.running, null, { timeout: 120000 });
  const shown = (id) => page.evaluate((i) => { const e = document.getElementById(i); return !!e && !e.hidden; }, id);
  const state = () => page.evaluate(() => {
    const g = window.__rw, p = g.player, v = p.vehicle;
    let own = Infinity;
    for (const c of g.vehicles) if (!c.loan && !c.removed && !c.wrecked && c.kind === 'car' && !c.driver && c.garageEntry) own = Math.min(own, Math.hypot(c.x - p.x, c.z - p.z));
    return {
      x: p.x, z: p.z, inCar: !!v, loan: !!(v && v.loan), loans: g.vehicles.filter((c) => c.loan && !c.removed).length,
      left: g.loaner ? g.loaner.left : -1, opened: !!(g.progress.testdrive && g.progress.testdrive.opened), own,
      garage: g.garage.length, saved: g.garage.some((e) => e.vehicle && e.vehicle.loan),
    };
  });
  const steps = (n) => page.evaluate((k) => { for (let i = 0; i < k; i++) window.__rw.step(1 / 60); }, n);

  // A new player: the title, Start, the opening in the loaned car.
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.goto(url, { waitUntil: 'commit', timeout: 120000 });
  await ready();
  check(!(await shown('continue')) && (await shown('play')), 'a new player sees Start and no Continue');
  await page.click('#play');
  await running();
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(200);
  await steps(420);
  await page.keyboard.up('ArrowUp');
  const drove = await state();
  check(drove.loan, 'the opening is driven in the loaned car');

  // Reload in the middle of the opening.
  await page.reload({ waitUntil: 'commit', timeout: 120000 });
  await ready();
  check(await shown('continue'), 'after a reload during the opening, Continue is offered');
  await page.click('#continue');
  await running();
  await steps(2);
  const back = await state();
  const moved = Math.hypot(back.x - drove.x, back.z - drove.z);
  check(back.loan && back.loans === 1 && moved < 8, `Continue puts the player back in the loaned car where they left off (${moved.toFixed(1)} m away, ${back.loans} loaned car)`);
  check(back.left > 0 && back.left <= 60 && !back.saved, `the loaned car is on its last minute and in no garage list (${Math.round(back.left)} s)`);

  // The loan runs out at a standstill: the player's own car is there, the loan is not lent twice.
  await steps(60 * 100);
  const over = await state();
  check(!over.loan && over.opened && over.own < 30, `the loan ends: own car ${over.own.toFixed(0)} m away, lent once`);

  // Reload after the opening.
  await page.reload({ waitUntil: 'commit', timeout: 120000 });
  await ready();
  check(await shown('continue'), 'after a reload once the loan is over, Continue is offered');
  await page.click('#continue');
  await running();
  await steps(2);
  const later = await state();
  check(!later.loan && later.loans === 0 && Math.hypot(later.x - over.x, later.z - over.z) < 8 && later.garage >= 1, `Continue after the opening: no loaned car, the player's place and car kept (${later.garage} in the garage)`);
}
