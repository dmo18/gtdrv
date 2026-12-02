// D3 Points as currency (docs/DESIGN_SB.md "D3", owner decision in
// docs/PLAN_SB.md): the proof in the running game. Run: npm run seen -- d3
//   - a new game shows 1,000,000,000 POINTS top right and holds the wrench;
//   - hold SWAP: the weapon wheel shows a lock on every weapon not bought;
//     lifting on a locked one opens the buy panel (picture);
//   - the panel's touch targets are 44 px or more and inside the screen at
//     780x360, 748x285 and 690x280 (scripts/ui-test.mjs sizes);
//   - BUY: the balance drops by the price, the weapon is in the hand;
//   - a banked award raises the balance;
//   - reload the page: balance and unlock are still there (picture);
//   - a version 3 save (score 5,000, no wallet) loads with the score kept,
//     the starting points on top and the weapons locked.
import { PRICES, START_POINTS } from '../../src/core/wallet.js';

export const item = 'd3';
const BUY = 'smg', MIN_TARGET = 44;
const SIZES = [[780, 360], [748, 285], [690, 280]];

const read = (page) => page.evaluate(() => {
  const g = window.__rw, w = g.player.walker;
  const el = document.querySelector('.rw-score');
  return {
    balance: g.wallet.balance, hud: el.textContent, hudPoints: el.classList.contains('rw-points'), hudLabel: getComputedStyle(el, '::before').content,
    hudFits: el.scrollWidth <= el.clientWidth + 1, total: g.progress.score.total, spent: g.progress.wallet.spent, owned: g.progress.wallet.owned.slice(),
    weapon: w && w.arms ? w.arms.weapon : '', locked: ['pistol', 'smg', 'scatter', 'lobber', 'fizz', 'sticky'].filter((id) => g.wallet.weaponLocked(id)).length,
    mode: g.player.mode, version: (JSON.parse(localStorage.getItem('rustwater.save.v1') || '{}')).version || 0,
  };
});
const num = (text) => Number(String(text).replace(/,/g, ''));

// Every button of the open panel: smallest side, all inside the viewport, none overlapping.
const targets = (page) => page.evaluate(() => {
  const bs = [...document.querySelectorAll('.rw-shop.rw-shop-open button')].map((b) => b.getBoundingClientRect());
  let minW = 1e9, minH = 1e9, inside = true, overlap = false;
  for (let i = 0; i < bs.length; i++) {
    const r = bs[i];
    minW = Math.min(minW, r.width); minH = Math.min(minH, r.height);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) inside = false;
    for (let j = i + 1; j < bs.length; j++) {
      const q = bs[j];
      if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) overlap = true;
    }
  }
  return { n: bs.length, minW: Math.round(minW), minH: Math.round(minH), inside, overlap };
});

export async function run(h) {
  const page = h.page;
  await h.steps(60, 10);
  // Out of the car: weapons are swapped on foot.
  await page.evaluate(() => { const g = window.__rw; g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(30, 8); });
  const start = await read(page);
  await h.shot('start');

  // Hold SWAP for the wheel (a real pointer, the wheel opens after 250 ms).
  const swap = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.rw-btn')].find((e) => /Swap weapon/.test(e.getAttribute('aria-label') || '') && e.offsetParent);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  let wheelLocks = -1, wheelOpened = false;
  if (swap) {
    await page.mouse.move(swap.x, swap.y);
    await page.mouse.down();
    await page.waitForTimeout(500);
    const sl = await page.evaluate((id) => {
      const open = document.querySelector('.rw-ww').classList.contains('rw-ww-open');
      const e = document.querySelector(`.rw-ww-slice[data-weapon="${id}"]`), r = e.getBoundingClientRect();
      return { open, locks: document.querySelectorAll('.rw-ww-slice.rw-lock').length, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    }, BUY);
    wheelOpened = sl.open;
    wheelLocks = sl.locks;
    await page.mouse.move(sl.x, sl.y, { steps: 4 });
    await page.waitForTimeout(100);
    await h.shot('wheel-locks');
    await page.mouse.up();
  }
  let viaWheel = await page.evaluate(() => window.__rw.wallet.open);
  if (!viaWheel) await page.evaluate((id) => window.__rw.combat.pickWeapon(id), BUY); // the same call the wheel makes
  await h.steps(10, 5);
  const shopOpen = await page.evaluate(() => window.__rw.wallet.open);
  const sizes = {};
  for (const [w, hh] of SIZES) {
    await page.setViewportSize({ width: w, height: hh });
    await page.waitForTimeout(150);
    await h.steps(4, 2);
    sizes[`${w}x${hh}`] = await targets(page);
    if (hh === 280) await h.shot('shop-690x280');
  }
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(150);
  await h.steps(4, 2);
  await h.shot('shop');

  // Buy it.
  await page.click(`.rw-shop-item[data-weapon="${BUY}"]`);
  await page.click('.rw-shop-buy');
  await h.steps(10, 5);
  const bought = await read(page);
  await h.shot('bought-panel');
  await page.click('.rw-shop-buy', { force: true }).catch(() => {}); // a second tap must not charge again
  await page.click('.rw-shop-close');
  await h.steps(20, 5);
  const after = await read(page);
  await h.shot('bought');

  // A banked award (the call races, jobs and missions use) raises the balance.
  await page.evaluate(() => { window.__rw.score.add(3000, 'Proof award', 0, 0, true); });
  await h.steps(10, 5);
  const earned = await read(page);

  // Reload the page: the save is read back.
  await page.reload();
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.wallet, null, { timeout: 150000 });
  await page.waitForFunction(() => document.querySelector('.rw-score').textContent.length > 1, null, { timeout: 60000 }); // the HUD has drawn the balance
  await page.waitForTimeout(1000);
  const again = await read(page);
  const p = `docs/preview/seen-${h.item}-reload.png`;
  await page.screenshot({ path: p });
  h.pics.push(new URL('../../' + p, import.meta.url).pathname);

  // An old save (version 3, no wallet) in a new browser profile.
  const ctx = await page.context().browser().newContext({ viewport: { width: h.size[0], height: h.size[1] }, deviceScaleFactor: 1 });
  await ctx.addInitScript(() => {
    if (!localStorage.getItem('rustwater.save.v1')) localStorage.setItem('rustwater.save.v1', JSON.stringify({ version: 3, score: { total: 5000 }, medals: { race_x: 'gold' } }));
  });
  const old = await ctx.newPage();
  const oldErrors = [];
  old.on('pageerror', (e) => oldErrors.push(String(e)));
  await old.goto(page.url());
  await old.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.wallet, null, { timeout: 150000 });
  await old.waitForTimeout(1500);
  const migrated = await read(old);
  const medalKept = await old.evaluate(() => window.__rw.progress.medals.race_x === 'gold');
  await ctx.close();

  const price = PRICES['weapon-' + BUY];
  const numbers = {
    startBalance: start.balance, startHud: num(start.hud), hudWordPoints: /POINTS/.test(start.hudLabel) ? 1 : 0, hudFits: start.hudFits ? 1 : 0, startHoldsWrench: start.weapon === 'wrench' ? 1 : 0, startLocked: start.locked,
    wheelOpened: wheelOpened ? 1 : 0, wheelLocks, shopOpenedByWheel: viaWheel ? 1 : 0, shopOpen: shopOpen ? 1 : 0,
    price, boughtBalance: bought.balance, afterBalance: after.balance, afterHud: num(after.hud), boughtWeaponInHand: after.weapon === BUY ? 1 : 0, afterLocked: after.locked, spent: after.spent,
    earnedBalance: earned.balance, reloadBalance: again.balance, reloadHud: num(again.hud), reloadOwnsWeapon: again.owned.includes('weapon-' + BUY) ? 1 : 0, reloadLocked: again.locked, saveVersion: again.version,
    oldSaveTotal: migrated.total, oldSaveBalance: migrated.balance, oldSaveLocked: migrated.locked, oldSaveMedalKept: medalKept ? 1 : 0, oldSaveErrors: oldErrors.length,
  };
  let sizesOk = true;
  for (const k of Object.keys(sizes)) {
    const s = sizes[k];
    numbers[`panel${k}Buttons`] = s.n; numbers[`panel${k}MinW`] = s.minW; numbers[`panel${k}MinH`] = s.minH;
    numbers[`panel${k}Inside`] = s.inside ? 1 : 0; numbers[`panel${k}Overlap`] = s.overlap ? 1 : 0;
    if (!(s.n === 9 && s.minW >= MIN_TARGET && s.minH >= MIN_TARGET && s.inside && !s.overlap)) sizesOk = false;
  }
  const pass = start.balance === START_POINTS && num(start.hud) === START_POINTS && start.hudPoints && start.weapon === 'wrench' && start.locked === 6
    && wheelOpened && wheelLocks === 6 && viaWheel && shopOpen && sizesOk
    && bought.balance === START_POINTS - price && after.balance === START_POINTS - price && num(after.hud) === after.balance && after.weapon === BUY && after.locked === 5
    && earned.balance === after.balance + 3000
    && again.balance === earned.balance && num(again.hud) === again.balance && again.owned.includes('weapon-' + BUY) && again.locked === 5 && again.version === 4
    && migrated.total === 5000 && migrated.balance === START_POINTS + 5000 && migrated.locked === 6 && medalKept && oldErrors.length === 0;
  return { numbers, pass };
}
