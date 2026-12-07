// Seen script for the menu redesign: opens every menu and panel at the three
// phone sizes (780x360 with a 40 px notch inset, 640x360, 1080x480), saves a
// picture of each to docs/preview/ui-<tag>-<screen>-<size>.jpg and measures
// what a thumb and an eye need: touch targets of 48 px or more, text of
// 16 px or more, nothing outside the screen or under the notch.
// usage: node scripts/seen.mjs ui [--tag=before|after] [--no-build]
import { mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const item = 'ui';
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const SIZES = [[780, 360, 40], [640, 360, 0], [1080, 480, 0]];
const MIN_TARGET = 48, MIN_TEXT = 16;

// What is measured on the open panel: every visible button, link and slider, and every visible text node.
function measure([sel, inset, minTarget, minText]) {
  const root = document.querySelector(sel);
  const out = { targets: 0, small: [], texts: 0, tiny: [], outside: [], scrolls: 0 };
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
    if (px < minText - 0.5) out.tiny.push(t.slice(0, 22) + ' ' + px);
  }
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
    return { stores: !!(g.menu && g.menu.open && g.interiors && g.interiors.pins.length), phone: !!g.phone, wallet: !!(g.wallet && g.wallet.openShop), interiors: !!(g.interiors && g.interiors.places.length) };
  });
  const closeAll = () => ev(() => {
    const g = window.__rw;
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
  for (const [W, H, inset] of SIZES) {
    await page.setViewportSize({ width: W, height: H });
    await ev((l) => { document.documentElement.style.setProperty('--rw-test-sl', l + 'px'); window.dispatchEvent(new Event('resize')); window.__rw.draw(1, 1 / 60); }, inset);
    for (const [name, open] of SCREENS) {
      if (only && !only.includes(name)) continue;
      await closeAll();
      const sel = await open();
      if (!sel) { notes.push(`${name} ${W}x${H}: not in this build`); await closeAll(); continue; }
      await page.waitForTimeout(220);
      await ev(() => window.__rw.draw(1, 1 / 60));
      const m = await ev(measure, [sel, inset, MIN_TARGET, MIN_TEXT]);
      numbers.screens++;
      numbers.targets += m.targets; numbers.smallTargets += m.small.length;
      numbers.texts += m.texts; numbers.tinyTexts += m.tiny.length; numbers.outside += m.outside.length;
      if (m.small.length) notes.push(`${name} ${W}x${H} small: ${m.small.slice(0, 6).join(' | ')}`);
      if (m.tiny.length) notes.push(`${name} ${W}x${H} tiny text: ${m.tiny.slice(0, 6).join(' | ')}`);
      if (m.outside.length) notes.push(`${name} ${W}x${H} outside: ${m.outside.slice(0, 6).join(' | ')}`);
      const p = join(ROOT, `docs/preview/ui-${tag}-${name}-${W}x${H}.jpg`);
      await page.screenshot({ path: p, type: 'jpeg', quality: 78 });
      h.pics.push(p);
    }
    await closeAll();
  }
  await ev(() => document.documentElement.style.setProperty('--rw-test-sl', '0px'));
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
  const pass = tag === 'before' ? numbers.screens > 0 : numbers.screens >= (only ? 1 : 54) && numbers.smallTargets === 0 && numbers.tinyTexts === 0 && numbers.outside === 0 && !!flowsOk;
  return { numbers, pass };
}
