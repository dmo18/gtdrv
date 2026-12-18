// Seen script for the flight recorder and the SEND FEEDBACK card: plays a
// few seconds, taps the MARK flag on the driving screen, opens the pause
// menu's card and checks the report text, the text size and the touch sizes.
export const item = 'feedback';

export async function run(h) {
  const { page } = h;
  await page.evaluate(() => { window.__rw.session.startFresh(); window.__rw.__tick(30, 10); });
  const route = await h.routeAhead(300);
  // Drive with a draw every step, so the recorder gets a frame a step.
  await page.evaluate(([route]) => {
    const g = window.__rw, v = g.player.vehicle;
    const src = g.input.addSource({ steer: 0, throttle: 0, brake: 0, handbrake: false });
    let i = 0;
    for (let n = 0; n < 600 && i < route.length; n++) {
      const p = route[i];
      if (Math.hypot(p.x - v.x, p.z - v.z) < 6) { i++; continue; }
      let d = Math.atan2(p.z - v.z, p.x - v.x) - v.heading;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      src.steer = Math.max(-1, Math.min(1, d * 2));
      src.throttle = 1;
      g.step(1 / 60);
      g.draw(1, 1 / 60);
    }
    src.throttle = 0;
  }, [route]);
  // The MARK flag: on screen, 48 px, the top thing at its own center, clear of the pause button.
  const mark = await page.evaluate(() => {
    const b = document.querySelector('.rw-mark'), p = document.querySelector('.rw-pause');
    const r = b.getBoundingClientRect(), pr = p.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    let overlaps = 0;
    const names = [];
    for (const o of document.querySelectorAll('.rw-touch .rw-btn')) {
      const q = o.getBoundingClientRect();
      if (q.width > 0 && getComputedStyle(o).display !== 'none' && getComputedStyle(o).pointerEvents !== 'none' && q.left < r.right && q.right > r.left && q.top < r.bottom && q.bottom > r.top && o !== b) { overlaps++; names.push(`${o.className} ${o.dataset.act || o.textContent.slice(0, 12)} ${Math.round(q.left)},${Math.round(q.top)} ${Math.round(q.width)}x${Math.round(q.height)}`); }
    }
    const before = window.__rw.flight.rec.total.marks;
    b.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7, clientX: r.left + 24, clientY: r.top + 24 }));
    window.__rw.step(1 / 60);
    window.__rw.draw(1, 1 / 60);
    return { names, rect: `${Math.round(r.left)},${Math.round(r.top)}`, w: r.width, h: r.height, onTop: top === b || b.contains(top), overlaps, gapToPause: Math.max(r.top - pr.bottom, pr.left - r.right), marked: window.__rw.flight.rec.total.marks - before };
  });
  await h.shot('hud');
  // The card.
  const card = await page.evaluate(async () => {
    const g = window.__rw;
    g.menu.open('resume');
    const tile = document.querySelector('[data-role="head-feedback"]') || document.querySelector('.rw-menu-tile[data-role="feedback"]');
    const tr = tile ? tile.getBoundingClientRect() : { height: 0 };
    if (tile) tile.click();
    const box = document.querySelector('[data-role="feedback"].rw-fb');
    const area = document.querySelector('[data-role="feedback-text"]');
    const copy = document.querySelector('[data-role="feedback-copy"]'), toggle = document.querySelector('[data-role="feedback-mark"]');
    let minFont = 99, minHit = 99;
    for (const e of box.querySelectorAll('p, button, textarea, div')) { const f = parseFloat(getComputedStyle(e).fontSize); if (e.textContent.trim() || e.value) minFont = Math.min(minFont, f); }
    for (const e of box.querySelectorAll('button')) minHit = Math.min(minHit, e.getBoundingClientRect().height, e.getBoundingClientRect().width);
    copy.click();
    await new Promise((r) => setTimeout(r, 300));
    const status = document.querySelector('[data-role="feedback-status"]').textContent;
    const body = document.querySelector('.rw-menu-body');
    return { tileH: tr.height, text: area.value, minFont, minHit, status, scrolls: body.scrollHeight - body.clientHeight, toggle: toggle.textContent };
  });
  await page.screenshot({ path: 'docs/preview/seen-feedback-card.png' });
  // The toggle hides the flag and shows it again.
  const hidden = await page.evaluate(() => {
    const click = () => document.querySelector('[data-role="feedback-mark"]').click();
    click();
    const off = document.querySelector('.rw-mark').hidden;
    click();
    const on = !document.querySelector('.rw-mark').hidden;
    window.__rw.menu.close();
    return off && on;
  });
  console.log(card.text);
  const lines = card.text.split('\n');
  const numbers = {
    markButtonPx: Math.min(mark.w, mark.h), markOnTop: mark.onTop ? 1 : 0, markOverlaps: mark.overlaps, markGapToPausePx: mark.gapToPause, markCounted: mark.marked,
    tileHeightPx: card.tileH, reportLines: lines.length, reportChars: card.text.length, minFontPx: card.minFont, minButtonPx: card.minHit, cardScrollPx: card.scrolls,
    hasVersion: /^RUSTWATER FEEDBACK v\d+\.\d+\.\d+ south-beach/.test(lines[0]) ? 1 : 0, hasFrames: /last \d+\.\d s: \d+ frames/.test(card.text) ? 1 : 0,
    hasMark: /marks \(s ago/.test(card.text) ? 1 : 0, hasSettings: /settings: /.test(card.text) ? 1 : 0, copied: /Copied|Could not copy/.test(card.status) ? 1 : 0, toggleWorks: hidden ? 1 : 0,
  };
  const pass = numbers.markButtonPx >= 48 && mark.onTop && mark.overlaps === 0 && mark.marked === 1 && card.tileH >= 48 && card.minFont >= 16 && card.minHit >= 48 &&
    numbers.hasVersion === 1 && numbers.hasFrames === 1 && numbers.hasMark === 1 && numbers.hasSettings === 1 && numbers.copied === 1 && hidden && card.text.length < 3000 && !/[–—]/.test(card.text);
  if (mark.names.length) console.log('mark overlaps: ' + mark.names.join(' | '));
  return { numbers, pass };
}
