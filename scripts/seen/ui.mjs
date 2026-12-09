// Seen script for the menu redesign: opens every menu and panel at the phone
// sizes (915x412, 780x360 with a 40 px notch inset, 690x280, 640x360 and
// 1080x480; the map, phone, photo and replay also left-handed), saves a
// picture of each to docs/preview/ui-<tag>-<screen>-<size>.jpg and measures
// what a thumb and an eye need: touch targets of 48 px or more, text of
// 16 px or more (12 px for a small label: `.rw-ui-label`, the Preview tag),
// nothing outside the screen or under the notch, and (0.19 polish) no
// scrolling on the pages that must fit a 360 px high screen. The title screen,
// its map picker and its About panel are checked on a second page (no
// autostart): every part apart, 48 px buttons, the picker without scrolling.
// usage: node scripts/seen.mjs ui [--tag=before|after] [--no-build] [--only=a,b] [--sizes=780x360,...] [--pics=name]
// --pics=name also writes a few chosen screens as docs/preview/seen-<name>-<screen>-<size>.png.
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const item = 'ui';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SIZES = [[915, 412, 0], [780, 360, 40], [690, 280, 0], [640, 360, 0], [1080, 480, 0]];
const MIN_TARGET = 48, MIN_TEXT = 16, MIN_LABEL = 12;
// Pages that must not scroll on a screen 360 px high or more (and the narrowest width each must fit).
// Help, About, Records, Customize, the phone's Jobs list, the car list of the showroom under 740 px and
// the Daily Three under 700 px are long lists and scroll by design. 300 px high or less, a page may scroll.
export const MUST_FIT = {
  pause: 0, stores: 0, stats: 0, 'settings-controls': 0, 'settings-sound': 0, 'settings-game': 0, 'settings-display': 0,
  access: 0, newgame: 0, travel: 0, mapchoice: 0, soundtest: 700, daily: 700, 'weapons-shop': 0, 'store-clothes': 0,
  'store-cars': 740, tuning: 0, 'phone-home': 0, 'phone-radio': 0, 'phone-settings': 0, map: 0, 'map-key': 0, photo: 0, replay: 0,
  garages: 0, adventures: 0,
};
// The screens written as PNG with --pics (before and after pictures of a polish pass).
const PICS = { 'pause-780x360': 1, 'settings-controls-780x360': 1, 'stores-640x360': 1, 'travel-640x360': 1, 'soundtest-780x360': 1, 'tuning-690x280': 1, 'map-780x360': 1, 'phone-home-780x360': 1 };

// What is measured on the open panel: every visible button, link and slider, every visible text node, and the lists that scroll.
export function measure([sel, inset, minTarget, minText, minLabel]) {
  const root = document.querySelector(sel);
  const out = { targets: 0, small: [], texts: 0, tiny: [], outside: [], scrolls: 0, scroll: [] };
  if (!root) return out;
  const vis = (e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && e.getClientRects().length > 0; };
  for (const e of root.querySelectorAll('button, a, input')) {
    if (!vis(e)) continue;
    const b = e.getBoundingClientRect();
    if (b.bottom < 0 || b.top > innerHeight) continue; // scrolled out of a list
    out.targets++;
    const name = (e.getAttribute('aria-label') || e.textContent || e.type || '').trim().slice(0, 28);
    if (b.width < minTarget - 0.5 || b.height < minTarget - 0.5) out.small.push(name + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    if (b.left < inset - 0.5 || b.right > innerWidth + 0.5 || b.top < -0.5) out.outside.push(name);
  }
  const walk = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const t = n.nodeValue.trim();
    const p = n.parentElement;
    if (!t || !p || !vis(p) || p.closest('svg')) continue;
    const b = p.getBoundingClientRect();
    if (b.bottom < 0 || b.top > innerHeight || b.width === 0) continue;
    out.texts++;
    const px = parseFloat(getComputedStyle(p).fontSize);
    const label = !!p.closest('.rw-ui-label, .rw-mp-tag');
    if (px < (label ? minLabel : minText) - 0.5) out.tiny.push(t.slice(0, 22) + ' ' + px);
  }
  for (const e of [root, ...root.querySelectorAll('*')]) {
    if (!vis(e) || !/(auto|scroll)/.test(getComputedStyle(e).overflowY)) continue;
    if (e.scrollHeight > e.clientHeight + 2) { out.scrolls++; out.scroll.push(String(e.className).split(' ')[0] + ' ' + e.clientHeight + '/' + e.scrollHeight); }
  }
  return out;
}

// The title screen: its parts never overlap, every button 48 px, text 16 px (the credit and version are 12 px labels).
function measureTitle() {
  const boot = document.getElementById('boot');
  const vis = (e) => { const s = getComputedStyle(e); return s.display !== 'none' && s.visibility !== 'hidden' && e.getClientRects().length > 0; };
  const out = { small: [], tiny: [], outside: [], overlap: [], scroll: 0 };
  const cont = document.getElementById('continue');
  const was = cont.hidden;
  cont.hidden = false; // Continue's place is checked even on a fresh profile
  const parts = [];
  for (const id of ['boot h1', 'bootmsg', 'mapbtn', 'aboutbtn', 'play', 'continue', 'bootcredit', 'bootver']) {
    const e = id === 'boot h1' ? boot.querySelector('h1') : document.getElementById(id);
    if (!e || !vis(e)) continue;
    const b = e.getBoundingClientRect();
    parts.push([id, b]);
    if (e.tagName === 'BUTTON' && (b.width < 47.5 || b.height < 47.5)) out.small.push(id);
    if (b.left < -0.5 || b.top < -0.5 || b.right > innerWidth + 0.5 || b.bottom > innerHeight + 0.5) out.outside.push(id);
    const px = parseFloat(getComputedStyle(e).fontSize);
    if (px < (/bootcredit|bootver/.test(id) ? 12 : 16) - 0.5) out.tiny.push(id + ' ' + px);
  }
  for (let i = 0; i < parts.length; i++) for (let j = i + 1; j < parts.length; j++) {
    const [a, A] = parts[i], [c, C] = parts[j];
    if (A.left < C.right - 0.5 && C.left < A.right - 0.5 && A.top < C.bottom - 0.5 && C.top < A.bottom - 0.5) out.overlap.push(a + '/' + c);
  }
  cont.hidden = was;
  return out;
}
// An open title panel (About or the map picker): 48 px buttons, 16 px text (12 px labels), inside the screen, scrolling or not.
function measurePanel() {
  const box = document.querySelector('#boot .rw-aboutbox');
  const out = { small: [], tiny: [], outside: [], scroll: 0, cards: 0 };
  if (!box) { out.outside.push('no panel'); return out; }
  for (const e of box.querySelectorAll('button, a')) {
    const b = e.getBoundingClientRect();
    if (b.top > innerHeight || b.bottom < 0) continue;
    if (b.width < 47.5 || b.height < 47.5) out.small.push((e.textContent || '').trim().slice(0, 20) + ' ' + Math.round(b.width) + 'x' + Math.round(b.height));
    if (e.tagName === 'BUTTON' && (b.left < -0.5 || b.right > innerWidth + 0.5 || b.top < -0.5)) out.outside.push((e.textContent || '').trim().slice(0, 20));
  }
  const walk = document.createTreeWalker(box, NodeFilter.SHOW_TEXT);
  for (let n = walk.nextNode(); n; n = walk.nextNode()) {
    const p = n.parentElement;
    if (!n.nodeValue.trim() || !p) continue;
    const px = parseFloat(getComputedStyle(p).fontSize);
    const label = !!p.closest('.rw-mp-tag, .rw-about-h');
    if (px < (label ? 12 : 16) - 0.5) out.tiny.push(n.nodeValue.trim().slice(0, 20) + ' ' + px);
  }
  const body = box.querySelector('.rw-aboutbody');
  out.scroll = body ? Math.max(0, body.scrollHeight - body.clientHeight) : 0;
  out.cards = box.querySelectorAll('.rw-mp-card').length;
  return out;
}

export async function run(h) {
  const { page } = h;
  const tag = typeof h.flags.tag === 'string' ? h.flags.tag : 'after';
  mkdirSync(join(ROOT, 'docs/preview'), { recursive: true });
  const numbers = { screens: 0, targets: 0, smallTargets: 0, texts: 0, tinyTexts: 0, outside: 0 };
  const notes = [];
  const ev = (f, a) => page.evaluate(f, a);
  const has = await ev(() => {
    const g = window.__rw;
    for (const k of ['stores', 'mapkey']) g.progress.medals['hint_' + k] = 'bronze';
    g.__tick(90, 0); // a few seconds for the replay buffer
    return { stores: !!(g.menu && g.menu.open && g.interiors && g.interiors.pins.length), phone: !!g.phone, wallet: !!(g.wallet && g.wallet.openShop), interiors: !!(g.interiors && g.interiors.places.length) };
  });
  const closeAll = () => ev(() => {
    const g = window.__rw;
    if (g.photoMode && g.photoMode.active) g.photoMode.close();
    if (g.replay && g.replay.active) g.replay.close();
    if (g.tuning && g.tuning.isOpen) g.tuning.close();
    if (g.wallet && g.wallet.open) g.wallet.closeShop();
    if (g.interiors && g.interiors.panelOpen) g.interiors.closePanel();
    if (g.interiors && g.interiors.inside) g.interiors.leave();
    if (g.phone && g.phone.isOpen()) g.phone.close();
    if (g.map.fullMap.isOpen()) g.map.fullMap.close();
    if (g.menu.isOpen()) g.menu.close();
    g.paused = false;
  });
  const menu = (id, group) => async () => {
    await ev(([id, group]) => {
      const g = window.__rw;
      g.menu.open(id);
      if (group) { const b = [...document.querySelectorAll('.rw-menu-groups button')].find((x) => x.dataset.group === group); if (b) b.click(); }
    }, [id, group || '']);
    return '.rw-menu';
  };
  const openMap = () => ev(() => { const g = window.__rw; g.input.press('map'); g.input.release('map'); g.__tick(2, 1); });
  const phoneApp = (id) => async () => {
    if (!has.phone) return null;
    const ok = await ev((id) => { const g = window.__rw; g.phone.open(); if (id) g.phone.app(id); return g.phone.isOpen(); }, id);
    return ok ? '.rw-ph' : null;
  };
  const SCREENS = [
    ['pause', menu('resume')],
    ['stores', async () => (await ev(() => { const g = window.__rw; g.menu.open('stores'); return g.menu.screen() === 'stores'; })) ? '.rw-menu' : null],
    ['stats', menu('stats')],
    ['settings-controls', menu('settings', 'controls')],
    ['settings-sound', menu('settings', 'sound')],
    ['settings-game', menu('settings', 'game')],
    ['settings-display', menu('settings', 'display')],
    ['help', menu('help')],
    ['access', menu('access')],
    ['about', menu('about')],
    ['soundtest', menu('soundtest')],
    ['newgame', menu('newgame')],
    ['travel', async () => (await ev(() => { const g = window.__rw; g.menu.open('travel'); return g.menu.screen() === 'travel'; })) ? '.rw-menu' : null],
    ['mapchoice', menu('mapchoice')],
    ['records', menu('records')],
    ['daily', async () => (await ev(() => { const g = window.__rw; g.menu.open('daily'); return g.menu.screen() === 'daily'; })) ? '.rw-menu' : null],
    ['tuning', async () => (await ev(() => { const g = window.__rw; return !!(g.tuning && g.tuning.open('menu')); })) ? '.rw-tune' : null],
    ['photo', async () => (await ev(() => { const g = window.__rw; if (!g.photoMode) return false; g.photoMode.open(); g.draw(1, 1 / 60); return g.photoMode.active; })) ? '.rw-pm' : null],
    ['replay', async () => (await ev(() => { const g = window.__rw; if (!g.replay) return false; g.replay.open(); g.__tick(20, 1); return g.replay.active; })) ? '.rw-rp' : null],
    // The Garage screen opens at a garage (systems/garages.js); these three exist on maps with garages (run with --map=<a region that has them>).
    ['garage', async () => (await ev(() => { const g = window.__rw; if (!g.garages || !g.explore || !g.explore.active) return false; for (let i = 0; i < g.explore.garages.length; i++) if (g.garages.open(i)) break; return g.menu.screen() === 'garage'; })) ? '.rw-menu' : null],
    ['garages', async () => (await ev(() => { const g = window.__rw; g.menu.open('garages'); return g.menu.screen() === 'garages'; })) ? '.rw-menu' : null],
    ['adventures', async () => (await ev(() => { const g = window.__rw; g.menu.open('adventures'); return g.menu.screen() === 'adventures'; })) ? '.rw-menu' : null],
    ['weapons-shop', async () => (has.wallet && await ev(() => { const g = window.__rw; g.wallet.openShop(); return !!g.wallet.open; })) ? '.rw-shop' : null],
    ['store-cars', async () => (has.interiors && await ev(() => { const g = window.__rw; if (g.player.mode !== 'foot') { g.input.press('enter'); g.__tick(60, 0); g.input.release('enter'); } return g.interiors.enter('showroom') && g.interiors.openPanel(); })) ? '.rw-store' : null],
    ['store-clothes', async () => (has.interiors && await ev(() => { const g = window.__rw; return g.interiors.enter('clothing') && g.interiors.openPanel(); })) ? '.rw-store' : null],
    ['phone-home', phoneApp('')],
    ['phone-jobs', phoneApp('jobs')],
    ['phone-radio', phoneApp('radio')],
    ['phone-settings', phoneApp('settings')],
    ['map', async () => { await openMap(); return '.rw-map-root'; }],
    ['map-route', async () => {
      await ev(() => { const g = window.__rw, pin = g.interiors && g.interiors.pins[0]; if (pin) g.map.setWaypoint({ x: pin.x, z: pin.z, label: pin.label }); });
      await openMap();
      return '.rw-map-root';
    }],
    ['map-pin', async () => {
      await ev(() => { const g = window.__rw; g.map.clearWaypoint(); });
      await openMap();
      // a tap on the nearest shop pin
      const at = await ev(() => {
        const g = window.__rw, f = g.map.fullMap, pin = g.interiors && g.interiors.pins[0];
        if (!pin) return null;
        f.centerOn(pin.x, pin.z); f.setZoom(6); f.renderNow();
        const v = f.getView();
        return [v.width / 2 + (pin.x - v.cx) * v.ppm, v.height / 2 + (pin.z - v.cz) * v.ppm];
      });
      if (at) { await page.mouse.click(at[0], at[1]); await page.waitForTimeout(120); await ev(() => window.__rw.map.fullMap.renderNow()); }
      return '.rw-map-root';
    }],
    ['map-key', async () => {
      await ev(() => { const g = window.__rw; g.map.clearWaypoint(); });
      await openMap();
      const ok = await ev(() => { const b = document.querySelector('[data-role="map-key"]'); if (b && b.getAttribute('aria-pressed') !== 'true') b.click(); return !!b; });
      return ok ? '.rw-map-root' : null;
    }],
    ['map-stores', async () => {
      await ev(() => { const g = window.__rw; g.map.clearWaypoint(); });
      await openMap();
      const ok = await ev(() => { const k = document.querySelector('[data-role="map-key"]'); if (k && k.getAttribute('aria-pressed') === 'true') k.click(); const b = document.querySelector('[data-role="map-stores"]'); if (b) b.click(); return !!b; });
      return ok ? '.rw-map-root' : null;
    }],
  ];
  const only = typeof h.flags.only === 'string' ? h.flags.only.split(',') : null;
  const sizes = typeof h.flags.sizes === 'string' ? h.flags.sizes.split(',').map((s) => { const [w, hh] = s.split('x').map(Number); return [w, hh, w === 780 ? 40 : 0]; }) : SIZES;
  const picsName = typeof h.flags.pics === 'string' ? h.flags.pics : '';
  numbers.mustFitScrolls = 0;
  numbers.pagesThatScroll = 0;
  const scrolling = [];
  // (Left-handed: the screens drawn beside the thumb controls, at 780x360.)
  const LEFT = { map: 1, 'phone-home': 1, photo: 1, replay: 1 };
  const runs = [];
  for (const s of sizes) {
    runs.push([...s, false]);
    if (s[0] === 780 && s[1] === 360) runs.push([...s, true]);
  }
  for (const [W, H, inset, left] of runs) {
    await page.setViewportSize({ width: W, height: H });
    await ev(([l, lh]) => {
      const g = window.__rw;
      document.documentElement.style.setProperty('--rw-test-sl', l + 'px');
      g.progress.settings.leftHanded = lh;
      if (g.touch && g.touch.setLeftHanded) g.touch.setLeftHanded(lh);
      window.dispatchEvent(new Event('resize')); g.draw(1, 1 / 60);
    }, [inset, left]);
    for (const [name, open] of SCREENS) {
      if (only && !only.includes(name)) continue;
      if (left && !LEFT[name]) continue;
      await closeAll();
      const sel = await open();
      const size = `${W}x${H}${left ? '-left' : ''}`;
      if (!sel) { notes.push(`${name} ${size}: not in this build`); await closeAll(); continue; }
      await page.waitForTimeout(220);
      await ev(() => window.__rw.draw(1, 1 / 60));
      const m = await ev(measure, [sel, inset, MIN_TARGET, MIN_TEXT, MIN_LABEL]);
      numbers.screens++;
      numbers.targets += m.targets; numbers.smallTargets += m.small.length;
      numbers.texts += m.texts; numbers.tinyTexts += m.tiny.length; numbers.outside += m.outside.length;
      if (m.small.length) notes.push(`${name} ${size} small: ${m.small.slice(0, 6).join(' | ')}`);
      if (m.tiny.length) notes.push(`${name} ${size} tiny text: ${m.tiny.slice(0, 6).join(' | ')}`);
      if (m.outside.length) notes.push(`${name} ${size} outside: ${m.outside.slice(0, 6).join(' | ')}`);
      if (m.scrolls) {
        numbers.pagesThatScroll++;
        scrolling.push(`${name} ${size}`);
        if (H >= 360 && name in MUST_FIT && W >= MUST_FIT[name]) { numbers.mustFitScrolls++; notes.push(`${name} ${size} scrolls: ${m.scroll.join(' | ')}`); }
      }
      const p = join(ROOT, `docs/preview/ui-${tag}-${name}-${size}.jpg`);
      await page.screenshot({ path: p, type: 'jpeg', quality: 78 });
      h.pics.push(p);
      if (picsName && PICS[`${name}-${size}`]) {
        const q = join(ROOT, `docs/preview/seen-${picsName}-${name}-${size}.png`);
        await page.screenshot({ path: q });
        h.pics.push(q);
      }
    }
    await closeAll();
  }
  await ev(() => { const g = window.__rw; document.documentElement.style.setProperty('--rw-test-sl', '0px'); g.progress.settings.leftHanded = false; if (g.touch && g.touch.setLeftHanded) g.touch.setLeftHanded(false); });
  if (scrolling.length) console.log('  pages that scroll: ' + scrolling.join(', '));
  // ---- the title screen, its map picker and About, on a second page without autostart ----
  numbers.titleSizes = 0; numbers.titleProblems = 0; numbers.pickerScrolls = 0;
  if (!only || only.includes('title')) {
    const tctx = await page.context().browser().newContext({ viewport: { width: 915, height: 412 }, deviceScaleFactor: 1 });
    const tp = await tctx.newPage();
    tp.setDefaultTimeout(300000);
    const errs = [];
    tp.on('pageerror', (e) => errs.push(String(e)));
    await tp.goto(page.url().replace('autostart&', '').replace('?autostart', '?'));
    await tp.waitForFunction(() => { const b = document.getElementById('play'); return b && !b.disabled; }, null, { timeout: 240000 });
    await tp.waitForTimeout(1300); // the neon name has lit
    // (The street keeps moving behind the title; one frame is drawn for each picture.)
    await tp.evaluate(() => { const g = window.__rw; if (g && g.loop) g.loop.stop(); });
    for (const [W, H] of sizes) {
      await tp.setViewportSize({ width: W, height: H });
      await tp.evaluate(() => { const g = window.__rw; if (g) g.draw(1, 0); });
      const t = await tp.evaluate(measureTitle);
      numbers.titleSizes++;
      const probs = [...t.small.map((x) => 'small ' + x), ...t.tiny.map((x) => 'tiny ' + x), ...t.outside.map((x) => 'outside ' + x), ...t.overlap.map((x) => 'overlap ' + x)];
      const shot = async (name) => {
        const p = join(ROOT, `docs/preview/ui-${tag}-${name}-${W}x${H}.jpg`);
        await tp.screenshot({ path: p, type: 'jpeg', quality: 80 });
        h.pics.push(p);
        if (picsName && ((name === 'title' && W === 915) || (name === 'title' && W === 690) || (name === 'title-maps' && W === 915))) {
          const q = join(ROOT, `docs/preview/seen-${picsName}-${name}-${W}x${H}.png`);
          await tp.screenshot({ path: q });
          h.pics.push(q);
        }
      };
      await shot('title');
      for (const [btn, name] of [['mapbtn', 'title-maps'], ['aboutbtn', 'title-about']]) {
        await tp.evaluate((id) => document.getElementById(id).click(), btn);
        await tp.waitForTimeout(260);
        await tp.evaluate(() => { const g = window.__rw; if (g) g.draw(1, 0); });
        const m = await tp.evaluate(measurePanel);
        probs.push(...m.small.map((x) => name + ' small ' + x), ...m.tiny.map((x) => name + ' tiny ' + x), ...m.outside.map((x) => name + ' outside ' + x));
        if (name === 'title-maps') {
          if (m.cards !== 7) probs.push('map picker cards ' + m.cards);
          if (m.scroll > 1) { numbers.pickerScrolls++; if (H >= 360) probs.push(`map picker scrolls ${m.scroll} px`); }
        }
        await shot(name);
        await tp.evaluate(() => { const c = document.querySelector('#boot .rw-aboutclose'); if (c) c.click(); });
      }
      numbers.titleProblems += probs.length;
      for (const p of probs) notes.push(`title ${W}x${H}: ${p}`);
    }
    numbers.titleErrors = errs.length;
    for (const e of errs) notes.push('title page error: ' + e.slice(0, 160));
    await tctx.close();
  }
  // ---- the flows, played with real taps at 780x360 ----
  if (!only && has.stores && tag !== 'before') {
    await page.setViewportSize({ width: 780, height: 360 });
    await closeAll();
    const tapSel = async (sel) => { const b = await page.locator(sel).first().boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await page.waitForTimeout(120); };
    // Pause, Stores, ROUTE: the GPS leads to a store door and the menu is gone.
    // (The intro's own gate is a goal too; it is switched off so the GPS line is the player's alone.)
    await ev(() => { const g = window.__rw; if (g.tutorial && g.tutorial.introOn) g.tutorial.skip(); g.__tick(30, 0); g.map.clearWaypoint(); g.menu.open(); });
    await tapSel('.rw-menu-tile[data-role="stores"]');
    numbers.storeCards = await ev(() => document.querySelectorAll('.rw-menu-stores [data-store]').length);
    // (the farthest store: the nearest may be the door the player stands at, which arrives at once)
    const far = await page.locator('.rw-menu-stores [data-role="store-route"]').nth(2).boundingBox();
    await page.mouse.click(far.x + far.width / 2, far.y + far.height / 2);
    await page.waitForTimeout(120);
    const st = await ev(() => { const g = window.__rw; g.__tick(4, 1); const pin = g.interiors.pins.find((p) => g.waypoint && Math.hypot(p.x - g.waypoint.x, p.z - g.waypoint.z) < 1); return { door: pin ? 1 : 0, routing: g.objective && g.objective.routing ? 1 : 0, open: g.menu.isOpen() ? 1 : 0 }; });
    numbers.menuRouteAtDoor = st.door; numbers.menuRouteDrawn = st.routing; numbers.menuClosedAfterRoute = st.open ? 0 : 1;
    // Map: a tap on a store pin shows its card and sets nothing; SET GPS sets the door; CLEAR GPS clears it.
    await ev(() => { window.__rw.map.clearWaypoint(); });
    await openMap();
    const at = await ev(() => {
      const g = window.__rw, f = g.map.fullMap, pin = g.interiors.pins[0];
      f.centerOn(pin.x, pin.z); f.setZoom(6); f.renderNow();
      const v = f.getView();
      return [v.width / 2 + (pin.x - v.cx) * v.ppm, v.height / 2 + (pin.z - v.cz) * v.ppm, pin.label];
    });
    await page.mouse.click(at[0], at[1]);
    await page.waitForTimeout(120);
    const c1 = await ev(() => ({ name: document.querySelector('.rw-map-card b').textContent, shown: !document.querySelector('.rw-map-card').hidden, wp: !!window.__rw.waypoint, sub: document.querySelector('.rw-map-card small').textContent }));
    numbers.pinCardNamed = c1.shown && c1.name === at[2] && / (ft|mi)$/.test(c1.sub) ? 1 : 0;
    numbers.pinTapSetsNothing = c1.wp ? 0 : 1;
    await tapSel('[data-role="map-setgps"]');
    const c2 = await ev(() => { const g = window.__rw; g.map.fullMap.renderNow(); const pill = document.querySelector('[data-role="map-route"]'); return { wp: !!g.waypoint, pill: pill.hidden ? '' : pill.textContent, pts: g.map.fullMap.getStats().routePts }; });
    numbers.setGpsSetsDoor = c2.wp ? 1 : 0;
    numbers.gpsLineNamesStore = c2.pill.startsWith(at[2] + ': ') && / (ft|mi), \d+ min/.test(c2.pill) ? 1 : 0;
    numbers.gpsRoutePoints = c2.pts;
    if (!numbers.gpsLineNamesStore) notes.push('gps line: ' + c2.pill);
    // Scroll away: the pointer case (the player is outside the view), then the center button brings them back.
    const off = await ev(() => { const g = window.__rw, f = g.map.fullMap; const v0 = f.getView(); f.centerOn(g.player.x + 1.2 * (v0.width / v0.ppm), g.player.z); f.renderNow(); const v = f.getView(); return Math.abs(v.cx - g.player.x) * v.ppm > v.width / 2 ? 1 : 0; });
    numbers.scrolledAway = off;
    const pOff = join(ROOT, `docs/preview/ui-${tag}-map-away-780x360.jpg`);
    await page.screenshot({ path: pOff, type: 'jpeg', quality: 78 });
    h.pics.push(pOff);
    await tapSel('[data-role="map-center"]');
    numbers.centerFindsYou = await ev(() => { const g = window.__rw, v = g.map.fullMap.getView(); return Math.hypot(v.cx - g.player.x, v.cz - g.player.z) < 1 ? 1 : 0; });
    await tapSel('[data-role="map-cleargps"]');
    numbers.clearGpsClears = await ev(() => (!window.__rw.waypoint && document.querySelector('.rw-map-card').hidden && document.querySelector('[data-role="map-route"]').hidden ? 1 : 0));
    // The Stores list on the map routes too.
    await tapSel('[data-role="map-stores"]');
    await tapSel('.rw-map-travel [data-role="store-route"]');
    numbers.mapStoresRoute = await ev(() => { const g = window.__rw; return g.waypoint && g.interiors.pins.some((p) => Math.hypot(p.x - g.waypoint.x, p.z - g.waypoint.z) < 1) ? 1 : 0; });
    await closeAll();
    // The one-time hint: 45 s of play, then the line, once.
    const hint = await ev(() => {
      const g = window.__rw;
      g.map.clearWaypoint();
      delete g.progress.medals.hint_stores;
      const seen = [];
      const toast = g.hud.toast;
      g.hud.toast = (t, s, k) => { seen.push(t); return toast(t, s, k); };
      g.__tick(60 * 60, 0);
      g.hud.toast = toast;
      return { n: seen.filter((t) => /^Stores: /.test(t)).length, flag: g.progress.medals.hint_stores === 'bronze' ? 1 : 0 };
    });
    numbers.storeHintShown = hint.n; numbers.storeHintFlagged = hint.flag;
  }
  // The "before" run only records; the "after" run must have no small target, no tiny text and nothing off screen.
  for (const n of notes) console.log('  ' + n);
  const flowsOk = only || !has.stores || (numbers.storeCards === 3 && numbers.menuRouteAtDoor === 1 && numbers.menuRouteDrawn === 1 && numbers.menuClosedAfterRoute === 1
    && numbers.pinCardNamed === 1 && numbers.pinTapSetsNothing === 1 && numbers.setGpsSetsDoor === 1 && numbers.gpsLineNamesStore === 1 && numbers.gpsRoutePoints > 1
    && numbers.scrolledAway === 1 && numbers.centerFindsYou === 1 && numbers.clearGpsClears === 1 && numbers.mapStoresRoute === 1 && numbers.storeHintShown === 1 && numbers.storeHintFlagged === 1);
  const pass = tag === 'before' ? numbers.screens > 0 : numbers.screens >= (only ? 1 : 54) && numbers.smallTargets === 0 && numbers.tinyTexts === 0 && numbers.outside === 0 && !!flowsOk
    && numbers.mustFitScrolls === 0 && numbers.titleProblems === 0 && !numbers.titleErrors && (!!only || numbers.titleSizes >= 4);
  return { numbers, pass };
}
