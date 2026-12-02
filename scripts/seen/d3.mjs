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
//   - owner report on 0.15.3: the pause menu header and Stats show the same
//     balance as the HUD; a Shop tile on the pause menu opens the buy panel
//     (paused); two bought weapons show in the wheel on foot and in a car
//     (not drive-by ones marked ON FOOT ONLY), the drive-by gun fires, a
//     locked slice opens the panel with the game paused, and the weapon in
//     hand and the drive-by gun are the same after a reload.
import { PRICES, START_POINTS } from '../../src/core/wallet.js';

export const item = 'd3';
const BUY = 'smg', BUY2 = 'scatter', MIN_TARGET = 44;
const SIZES = [[780, 360], [748, 285], [690, 280]];

const read = (page) => page.evaluate(() => {
  const g = window.__rw, w = g.player.walker;
  const el = document.querySelector('.rw-score');
  return {
    balance: g.wallet.balance, hud: el.textContent, hudPoints: el.classList.contains('rw-points'), hudLabel: getComputedStyle(el, '::before').content,
    hudFits: el.scrollWidth <= el.clientWidth + 1, total: g.progress.score.total, spent: g.progress.wallet.spent, owned: g.progress.wallet.owned.slice(),
    weapon: w && w.arms ? w.arms.weapon : '', gun: w && w.arms ? w.arms.lastGun : '', paused: !!g.paused, locked: ['pistol', 'smg', 'scatter', 'lobber', 'fizz', 'sticky'].filter((id) => g.wallet.weaponLocked(id)).length,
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

// Hold SWAP (on foot or in a car) until the wheel is open; the pointer stays down.
async function holdSwap(page) {
  const swap = await page.evaluate(() => {
    const b = [...document.querySelectorAll('.rw-btn')].find((e) => /^Swap/.test(e.getAttribute('aria-label') || '') && e.offsetParent);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  });
  if (!swap) return null;
  await page.mouse.move(swap.x, swap.y);
  await page.mouse.down();
  await page.waitForTimeout(500);
  return page.evaluate(() => {
    const vis = [...document.querySelectorAll('.rw-ww-slice')].filter((e) => e.style.display !== 'none');
    const at = {};
    for (const e of vis) { const r = e.getBoundingClientRect(); at[e.dataset.weapon] = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }
    const d = document.querySelector('.rw-ww-disc').getBoundingClientRect();
    return {
      open: document.querySelector('.rw-ww').classList.contains('rw-ww-open'), slices: vis.length,
      locks: vis.filter((e) => e.classList.contains('rw-lock')).length, footOnly: vis.filter((e) => e.classList.contains('rw-foot')).length,
      cur: (vis.find((e) => e.classList.contains('rw-cur')) || { dataset: {} }).dataset.weapon || '', at, cx: d.left + d.width / 2, cy: d.top + d.height / 2,
    };
  });
}
const wheelLabel = (page) => page.evaluate(() => document.querySelector('.rw-ww-label').textContent);
// One element: size, inside the viewport.
const rectOf = (page, sel) => page.evaluate((q) => {
  const e = document.querySelector(q);
  if (!e) return null;
  const r = e.getBoundingClientRect();
  return { w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight && r.width > 0 };
}, sel);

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
  const pausedByWheelShop = (await read(page)).paused;
  await page.click(`.rw-shop-item[data-weapon="${BUY}"]`);
  const bought = await read(page);
  await h.shot('bought-panel');
  await page.click(`.rw-shop-item[data-weapon="${BUY}"]`); // a second tap must not charge again
  await page.click('.rw-shop-close');
  await h.steps(20, 5);
  const after = await read(page);
  await h.shot('bought');

  // A banked award (the call races, jobs and missions use) raises the balance.
  await page.evaluate(() => { window.__rw.score.add(3000, 'Proof award', 0, 0, true); });
  await h.steps(10, 5);
  const earned = await read(page);

  // ---- owner report on 0.15.3 ----
  // 1. One balance: pause menu header, Stats, HUD.
  await page.evaluate(() => window.__rw.menu.open());
  await page.waitForTimeout(200);
  const menuTxt = () => page.evaluate(() => document.querySelector('.rw-menu-points').textContent);
  const menuChip = await menuTxt();
  const tile = {};
  for (const [w, hh] of SIZES) {
    await page.setViewportSize({ width: w, height: hh });
    await page.waitForTimeout(150);
    tile[`${w}x${hh}`] = await rectOf(page, '.rw-menu-tile[data-role="shop"]');
  }
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(150);
  await h.shot('menu');
  // 3. The Shop tile opens the panel over the paused menu; buy a second weapon there.
  await page.click('.rw-menu-tile[data-role="shop"]');
  await page.waitForTimeout(150);
  const tileShop = await page.evaluate(() => ({ open: window.__rw.wallet.open, paused: !!window.__rw.paused, owned: document.querySelectorAll('.rw-shop-item:not(.rw-locked)').length, buyTags: document.querySelectorAll('.rw-shop-item.rw-locked u').length }));
  const tileSizes = {};
  for (const [w, hh] of SIZES) {
    await page.setViewportSize({ width: w, height: hh });
    await page.waitForTimeout(150);
    tileSizes[`${w}x${hh}`] = await targets(page);
  }
  await page.setViewportSize({ width: h.size[0], height: h.size[1] });
  await page.waitForTimeout(150);
  await h.shot('menu-shop');
  await page.click(`.rw-shop-item[data-weapon="${BUY2}"]`);
  await page.waitForTimeout(100);
  await h.shot('menu-shop-bought');
  await page.click('.rw-shop-close');
  await page.waitForTimeout(100);
  const backInMenu = await page.evaluate(() => ({ menu: window.__rw.menu.isOpen(), paused: !!window.__rw.paused, shop: window.__rw.wallet.open }));
  const menuChip2 = await menuTxt();
  await page.evaluate(() => window.__rw.menu.open('stats'));
  await page.waitForTimeout(150);
  const stats = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('.rw-menu-stat')].map((e) => [e.querySelector('span').textContent, e.querySelector('b').textContent])));
  await h.shot('stats');
  await page.evaluate(() => window.__rw.menu.close());
  await h.steps(20, 5);
  const two = await read(page);

  // 2. The wheel on foot: both bought weapons, no lock on them, the last bought in hand.
  const footWheel = await holdSwap(page) || {};
  await h.shot('wheel-foot');
  if (footWheel.open) { await page.mouse.move(footWheel.cx, footWheel.cy, { steps: 3 }); }
  await page.mouse.up();
  await h.steps(10, 5);
  // Into the car (the one the player stepped out of).
  await page.evaluate(() => { const g = window.__rw; g.input.press('enter'); g.__tick(90, 8); g.input.release('enter'); g.__tick(60, 8); });
  const inCar = await page.evaluate(() => { const v = window.__rw.player.vehicle; return !!v && v.kind === 'car'; });
  const carWheel = await holdSwap(page) || {};
  let carFootLabel = '', carGunAfterPick = '', carShop = { open: false, paused: false }, carShopClosedPaused = true;
  if (carWheel.open) {
    await page.mouse.move(carWheel.at[BUY2].x, carWheel.at[BUY2].y, { steps: 4 });
    await page.waitForTimeout(100);
    carFootLabel = await wheelLabel(page);
    await h.shot('wheel-car');
    await page.mouse.move(carWheel.at[BUY].x, carWheel.at[BUY].y, { steps: 4 });
    await page.mouse.up();
    await h.steps(5, 5);
    carGunAfterPick = (await read(page)).gun;
    // A locked slice in the car opens the buy panel, and the game waits.
    const w2 = await holdSwap(page) || {};
    if (w2.open) await page.mouse.move(w2.at.pistol.x, w2.at.pistol.y, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(100);
    carShop = await page.evaluate(() => ({ open: window.__rw.wallet.open, paused: !!window.__rw.paused }));
    await h.shot('car-shop');
    await page.click('.rw-shop-close').catch(() => {});
    carShopClosedPaused = (await read(page)).paused;
  } else await page.mouse.up();
  // The drive-by gun fires: rounds leave the magazine.
  const fired = await page.evaluate(() => {
    const g = window.__rw, a = g.player.walker.arms, before = a.mag[a.lastGun];
    g.input.press('fire'); g.__tick(40, 8); g.input.release('fire'); g.__tick(5, 5);
    return { gun: a.lastGun, shots: before - a.mag[a.lastGun] };
  });
  await h.shot('car-fire');
  // Out again: the on-foot weapon is still the second one bought.
  await page.evaluate(() => { const g = window.__rw; g.input.press('enter'); g.__tick(60, 8); g.input.release('enter'); g.__tick(40, 8); });
  const beforeReload = await read(page);
  const saved = await page.evaluate(() => { const w = JSON.parse(localStorage.getItem('rustwater.save.v1')).wallet; return { hand: w.hand, gun: w.gun }; });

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

  const price = PRICES['weapon-' + BUY], price2 = PRICES['weapon-' + BUY2];
  const numbers = {
    startBalance: start.balance, startHud: num(start.hud), hudWordPoints: /POINTS/.test(start.hudLabel) ? 1 : 0, hudFits: start.hudFits ? 1 : 0, startHoldsWrench: start.weapon === 'wrench' ? 1 : 0, startLocked: start.locked,
    wheelOpened: wheelOpened ? 1 : 0, wheelLocks, shopOpenedByWheel: viaWheel ? 1 : 0, shopOpen: shopOpen ? 1 : 0,
    price, boughtBalance: bought.balance, afterBalance: after.balance, afterHud: num(after.hud), boughtWeaponInHand: after.weapon === BUY ? 1 : 0, afterLocked: after.locked, spent: after.spent,
    earnedBalance: earned.balance, reloadBalance: again.balance, reloadHud: num(again.hud), reloadOwnsWeapon: again.owned.includes('weapon-' + BUY) ? 1 : 0, reloadLocked: again.locked, saveVersion: again.version,
    pausedByWheelShop: pausedByWheelShop ? 1 : 0,
    menuChip: num(menuChip.replace(/[^0-9,]/g, '')), menuChipHud: earned.balance, menuChipAfterBuy: num(menuChip2.replace(/[^0-9,]/g, '')), balanceAfterSecond: two.balance,
    statsPoints: num(stats.Points || '-1'), statsScoreEarned: num(stats['Score earned'] || '-1'), lifetimeScore: two.total,
    shopTileOpens: tileShop.open ? 1 : 0, shopTilePaused: tileShop.paused ? 1 : 0, shopOwnedLines: tileShop.owned, shopBuyTags: tileShop.buyTags,
    backInMenu: backInMenu.menu && backInMenu.paused && !backInMenu.shop ? 1 : 0, price2,
    footWheelSlices: footWheel.slices ?? -1, footWheelLocks: footWheel.locks ?? -1, footInHandSecond: two.weapon === BUY2 && footWheel.cur === BUY2 ? 1 : 0,
    inCar: inCar ? 1 : 0, carWheelSlices: carWheel.slices ?? -1, carWheelLocks: carWheel.locks ?? -1, carWheelFootOnly: carWheel.footOnly ?? -1,
    carFootOnlyLabel: /ON FOOT ONLY/.test(carFootLabel) ? 1 : 0, carGunPicked: carGunAfterPick === BUY ? 1 : 0, driveByShots: fired.gun === BUY ? fired.shots : 0,
    carLockedSliceOpensShop: carShop.open ? 1 : 0, carShopPaused: carShop.paused ? 1 : 0, carShopClosedResumes: carShopClosedPaused ? 0 : 1,
    savedHand: saved.hand === BUY2 ? 1 : 0, savedGun: saved.gun === BUY ? 1 : 0,
    reloadWeaponInHand: again.weapon === beforeReload.weapon && again.weapon === BUY2 ? 1 : 0, reloadDriveByGun: again.gun === BUY ? 1 : 0,
    oldSaveTotal: migrated.total, oldSaveBalance: migrated.balance, oldSaveLocked: migrated.locked, oldSaveMedalKept: medalKept ? 1 : 0, oldSaveErrors: oldErrors.length,
  };
  let sizesOk = true, tileOk = true;
  for (const k of Object.keys(tile)) {
    const t = tile[k] || { w: 0, h: 0, inside: false }, s = tileSizes[k];
    numbers[`shopTile${k}W`] = t.w; numbers[`shopTile${k}H`] = t.h; numbers[`shopTile${k}Inside`] = t.inside ? 1 : 0;
    numbers[`menuShop${k}MinH`] = s.minH; numbers[`menuShop${k}Inside`] = s.inside ? 1 : 0;
    if (!(t.w >= MIN_TARGET && t.h >= MIN_TARGET && t.inside && s.n === 8 && s.minW >= MIN_TARGET && s.minH >= MIN_TARGET && s.inside && !s.overlap)) tileOk = false;
  }
  const n = numbers;
  const report = tileOk && pausedByWheelShop && n.menuChip === earned.balance && n.menuChipAfterBuy === earned.balance - price2 && two.balance === earned.balance - price2
    && n.statsPoints === two.balance && n.statsScoreEarned === two.total && tileShop.open && tileShop.paused && tileShop.owned === 2 && tileShop.buyTags === 5 && n.backInMenu === 1
    && footWheel.slices === 7 && footWheel.locks === 4 && n.footInHandSecond === 1
    && inCar && carWheel.slices === 7 && carWheel.locks === 4 && carWheel.footOnly === 5 && n.carFootOnlyLabel === 1 && n.carGunPicked === 1 && n.driveByShots > 0
    && carShop.open && carShop.paused && !carShopClosedPaused && n.savedHand === 1 && n.savedGun === 1 && n.reloadWeaponInHand === 1 && n.reloadDriveByGun === 1;
  for (const k of Object.keys(sizes)) {
    const s = sizes[k];
    numbers[`panel${k}Buttons`] = s.n; numbers[`panel${k}MinW`] = s.minW; numbers[`panel${k}MinH`] = s.minH;
    numbers[`panel${k}Inside`] = s.inside ? 1 : 0; numbers[`panel${k}Overlap`] = s.overlap ? 1 : 0;
    if (!(s.n === 8 && s.minW >= MIN_TARGET && s.minH >= MIN_TARGET && s.inside && !s.overlap)) sizesOk = false;
  }
  const pass = start.balance === START_POINTS && num(start.hud) === START_POINTS && start.hudPoints && start.weapon === 'wrench' && start.locked === 6
    && wheelOpened && wheelLocks === 6 && viaWheel && shopOpen && sizesOk
    && bought.balance === START_POINTS - price && after.balance === START_POINTS - price && num(after.hud) === after.balance && after.weapon === BUY && after.locked === 5
    && earned.balance === after.balance + 3000
    && report
    && again.balance === two.balance && num(again.hud) === again.balance && again.owned.includes('weapon-' + BUY) && again.owned.includes('weapon-' + BUY2) && again.locked === 4 && again.version === 4
    && migrated.total === 5000 && migrated.balance === START_POINTS + 5000 && migrated.locked === 6 && medalKept && oldErrors.length === 0;
  return { numbers, pass };
}
