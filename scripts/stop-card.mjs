// The Pulled over card in the running game (finish list F6, core/heat.js
// "The stop"). Run: node scripts/seen.mjs scripts/stop-card.mjs [--no-build]
// A fresh game on South Beach at phone size: one star, a police car put
// beside the stopped player, and the card must open with three buttons a
// thumb can press (48 px and up, inside the screen). "Drive off" must leave
// two stars and a running game; the next stop, "Stay put", must clear them.
// Not a gate item: a proof to rerun when the card or the catch rule changes.
export const item = 'stop-card';
export const fixedWork = true;

function pageSetup() {
  const g = window.__rw, P = g.police;
  const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: true, moveX: 0, moveY: 0 });
  src.handbrake = true;
  // One star held until a chase car exists, then the car is put 5 m beside the player until the card opens.
  window.__stopUntilCard = () => {
    P.autoStop = '';
    const pv = g.player.vehicle;
    for (let k = 0; k < 60 * 90; k++) {
      const h = P.heat;
      if (!(h.level > 0)) { h.level = 1; h.chase = 99; }
      h.unseen = 0; h.lull = 0;
      const cop = P.cars.find((c) => c.role === 'chase' || c.role === 'out');
      if (cop) {
        cop.x = pv.x - Math.sin(pv.heading) * 5; cop.z = pv.z + Math.cos(pv.heading) * 5; cop.heading = pv.heading;
        cop.vx = cop.vz = 0; cop.speed = 0;
      }
      pv.vx = pv.vz = 0; pv.speed = 0;
      g.step(1 / 60);
      if (k % 60 === 0) g.draw(1, 1 / 60);
      if (P.stopOpen) return k / 60;
    }
    return -1;
  };
}

export async function run(h) {
  const page = h.page;
  await page.evaluate(pageSetup);
  await page.evaluate(() => {
    const g = window.__rw;
    g.session.startFresh();
    for (let i = 0; i < 60 * 62; i++) g.step(1 / 60);
    const t = g.systems.find((s) => s && s.name === 'tutorial');
    if (t && t.skip) t.skip();
  });
  const numbers = {};
  const openS = await page.evaluate(() => window.__stopUntilCard());
  numbers.cardAfterS = openS;
  const card = await page.evaluate(() => {
    const el = document.querySelector('[data-role="stop-prompt"]');
    if (!el) return null;
    const W = window.innerWidth, H = window.innerHeight;
    const bs = [...el.querySelectorAll('button')].map((b) => { const r = b.getBoundingClientRect(); return { role: b.dataset.role, text: b.textContent, w: Math.round(r.width), h: Math.round(r.height), inside: r.left >= 0 && r.top >= 0 && r.right <= W && r.bottom <= H, off: b.disabled }; });
    return { paused: window.__rw.paused, stars: window.__rw.police.heat.level, buttons: bs };
  });
  numbers.buttons = card ? card.buttons.length : 0;
  numbers.smallestButtonPx = card ? Math.min(...card.buttons.map((b) => Math.min(b.w, b.h))) : 0;
  const shown = !!card && card.paused === true && card.buttons.length === 3 && card.buttons.every((b) => b.inside && !b.off && b.w >= 48 && b.h >= 48);
  if (card) await h.shot('pulled-over-card');
  // Drive off: two stars, the game runs on.
  let ranOk = false, stayOk = false;
  if (shown) {
    await page.click('[data-role="stop-run"]');
    const a = await page.evaluate(() => ({ stars: window.__rw.police.heat.level, paused: window.__rw.paused, open: window.__rw.police.stopOpen }));
    numbers.starsAfterDriveOff = a.stars;
    ranOk = a.stars === 2 && !a.paused && !a.open;
    // The next stop (after the reprieve): stay put.
    await page.evaluate(() => { const g = window.__rw; for (let i = 0; i < 60 * 13; i++) g.step(1 / 60); });
    const again = await page.evaluate(() => window.__stopUntilCard());
    numbers.secondCardAfterS = again;
    if (again >= 0) {
      await page.click('[data-role="stop-stay"]');
      const b = await page.evaluate(() => ({ stars: window.__rw.police.heat.level, paused: window.__rw.paused, last: window.__rw.police.lastStop.choice, lull: window.__rw.police.heat.lull }));
      numbers.starsAfterStay = b.stars;
      numbers.leftAloneS = Math.round(b.lull);
      stayOk = b.stars === 0 && !b.paused && b.last === 'stay' && b.lull > 0;
    }
  }
  console.log(JSON.stringify({ card, numbers }, null, 1));
  return { pass: shown && ranOk && stayOk, numbers };
}
