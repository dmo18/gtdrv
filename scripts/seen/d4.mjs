// D4 In-game phone (docs/DESIGN_SB.md "D4"): the proof in the running game.
// Run: npm run seen -- d4
//   - MORE then PHONE (real pointer) pulls the phone out in a stopped car:
//     the game keeps running; at 15 m/s it waits (paused) until put away;
//   - every app opens: Map (the full map), Jobs (the real activities, MARK
//     sets the destination), Radio (the stations), Settings (quality, the
//     link to the pause menu Settings), Camera (finder, zoom, shutter);
//   - every touch target of every screen is 44 px or more, inside the
//     screen and not overlapping at 780x360, 748x285 and 690x280;
//   - a photo is a JPEG of the view without the HUD, under 400 KB, not a
//     blank frame, and is in the viewer after a page reload;
//   - the roll keeps 12; no request leaves the machine.
import { PHOTO_CAP, PHOTO_KEY } from '../../src/core/photo.js';

export const item = 'd4';
const MIN_TARGET = 44, MAX_PHOTO_BYTES = 400 * 1024;
const SIZES = [[780, 360], [748, 285], [690, 280]];

const state = (page) => page.evaluate(() => {
  const g = window.__rw, ph = g.phone;
  return {
    open: ph.isOpen(), screen: ph.screen, paused: !!g.paused, pausing: ph.pausing, time: g.time, photos: ph.gallery.count, zoom: ph.zoom,
    touchHidden: document.querySelector('.rw-touch').classList.contains('rw-hidden'), station: g.radio.station, quality: g.quality,
    waypoint: g.waypoint ? 1 : 0, mapOpen: g.map.fullMap.isOpen(), menuOpen: g.menu.isOpen(), mode: g.player.mode,
  };
});

// Every visible button and link of the phone: smallest side, inside the viewport, no overlap.
const targets = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('.rw-ph button, .rw-ph a')].filter((e) => e.offsetParent && getComputedStyle(e).visibility !== 'hidden');
  const scroller = document.querySelector('.rw-ph-body');
  const sr = scroller.getBoundingClientRect();
  // Rows of a list that scrolls are reached by scrolling; only what is in view is judged.
  const bs = els.map((e) => ({ r: e.getBoundingClientRect(), inBody: scroller.contains(e) })).filter((b) => !b.inBody || (b.r.top >= sr.top - 0.5 && b.r.bottom <= sr.bottom + 0.5));
  let minW = 1e9, minH = 1e9, inside = true, overlap = false;
  for (let i = 0; i < bs.length; i++) {
    const r = bs[i].r;
    minW = Math.min(minW, r.width); minH = Math.min(minH, r.height);
    if (r.left < 0 || r.top < 0 || r.right > innerWidth || r.bottom > innerHeight) inside = false;
    for (let j = i + 1; j < bs.length; j++) {
      const q = bs[j].r;
      if (r.left < q.right - 0.5 && q.left < r.right - 0.5 && r.top < q.bottom - 0.5 && q.top < r.bottom - 0.5) overlap = true;
    }
  }
  return { n: bs.length, minW: Math.round(minW), minH: Math.round(minH), inside, overlap };
});

// A decoded photo: size, bytes, kind, and how much the pixels vary (a blank frame varies by 0).
const photoStats = (page, i) => page.evaluate(async (i) => {
  const p = window.__rw.phone.gallery.at(i);
  if (!p) return null;
  // Decoded the way the phone does it (the page's content policy has no data pictures in <img>).
  const bin = atob(p.data.slice(p.data.indexOf(',') + 1));
  const bytes = new Uint8Array(bin.length);
  for (let k = 0; k < bin.length; k++) bytes[k] = bin.charCodeAt(k);
  const img = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
  const c = document.createElement('canvas');
  c.width = 64; c.height = 32;
  const ctx = c.getContext('2d');
  ctx.drawImage(img, 0, 0, 64, 32);
  const d = ctx.getImageData(0, 0, 64, 32).data;
  let sum = 0, sq = 0;
  const n = d.length / 4;
  for (let k = 0; k < d.length; k += 4) { const l = 0.3 * d[k] + 0.6 * d[k + 1] + 0.1 * d[k + 2]; sum += l; sq += l * l; }
  const mean = sum / n;
  return {
    w: img.width, h: img.height, jpeg: p.data.startsWith('data:image/jpeg;base64,'), bytes: Math.round((p.data.length - 23) * 0.75),
    mean: Math.round(mean), spread: Math.round(Math.sqrt(Math.max(0, sq / n - mean * mean))), label: p.label,
  };
}, i);

export async function run(h) {
  const page = h.page;
  const outside = [];
  page.on('request', (r) => { if (!/^(http:\/\/127\.0\.0\.1|data:|blob:)/.test(r.url())) outside.push(r.url()); });
  const tick = (n = 6) => h.steps(n, 2);
  const tap = async (sel) => { await page.click(sel); await tick(); };
  const key = async (code) => { await page.keyboard.press(code); await tick(); };
  const worst = { minW: 1e9, minH: 1e9, inside: 1, overlap: 0, screens: 0 };
  // The screen now showing, judged at the three phone sizes.
  const judge = async (name, shotAtSmall = false) => {
    for (const [w, hh] of SIZES) {
      await page.setViewportSize({ width: w, height: hh });
      await page.waitForTimeout(120);
      await tick(4);
      const t = await targets(page);
      worst.minW = Math.min(worst.minW, t.minW); worst.minH = Math.min(worst.minH, t.minH);
      if (!t.inside) { worst.inside = 0; console.log(`targets outside: ${name} at ${w}x${hh}`); }
      if (t.overlap) { worst.overlap = 1; console.log(`targets overlap: ${name} at ${w}x${hh}`); }
      if (t.minW < MIN_TARGET || t.minH < MIN_TARGET) console.log(`small target: ${name} at ${w}x${hh}: ${t.minW}x${t.minH}`);
      worst.screens++;
      if (shotAtSmall && hh === 280) await h.shot(name + '-690x280');
    }
    await page.setViewportSize({ width: h.size[0], height: h.size[1] });
    await page.waitForTimeout(120);
    await tick(4);
  };

  await h.steps(60, 10);
  await page.evaluate((k) => localStorage.removeItem(k), PHOTO_KEY);
  await page.evaluate(() => window.__rw.phone.gallery.load());

  // 1. MORE, then PHONE, with a real pointer. The car stands still: the game keeps running.
  const center = (label) => page.evaluate((label) => {
    const b = [...document.querySelectorAll('.rw-touch .rw-btn')].find((e) => e.getAttribute('aria-label') === label);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: Math.round(r.width), h: Math.round(r.height), shown: r.width > 0 && getComputedStyle(b).visibility !== 'hidden' && getComputedStyle(b).opacity !== '0' };
  }, label);
  const more = await center('More controls');
  await page.mouse.click(more.x, more.y);
  await page.waitForTimeout(350);
  await tick(10);
  const phoneBtn = await center('Phone');
  await h.shot('fan');
  await page.mouse.click(phoneBtn.x, phoneBtn.y);
  await tick(10);
  const home = await state(page);
  const t0 = home.time;
  await h.steps(60, 10);
  const ranBehind = (await state(page)).time - t0;
  await h.shot('home');
  await judge('home', true);

  // 2. Jobs: the real activities; MARK sets the destination and puts the phone away.
  // (The list also carries the store rows, data-shop, which scripts/seen/d5.mjs counts; only the job rows are counted here.)
  // Package 10 groups it as Contacts (data-contact rows, story maps) and Odd jobs (the two side jobs,
  // data-side, then the job rows): the side rows are pinned here, the job rows' count is unchanged.
  await tap('.rw-ph-app[data-app="jobs"]');
  const jobsInfo = await page.evaluate(() => ({ rows: document.querySelectorAll('.rw-ph-row[data-job]').length, courses: window.__rw.activities.courses.length + (window.__rw.jobs ? window.__rw.jobs.list.length : 0), first: (document.querySelector('.rw-ph-row[data-job] b') || {}).textContent || '', side: document.querySelectorAll('.rw-ph-row[data-side]').length, contacts: document.querySelectorAll('.rw-ph-row[data-contact]').length, story: !!(window.__rw.sidejobs && window.__rw.sidejobs.on) }));
  await h.shot('jobs');
  await judge('jobs', true);
  await tap('.rw-ph-row[data-job] .rw-ph-mark');
  const marked = await state(page);
  await h.shot('jobs-marked');
  // START from the driver's seat starts the nearest street activity (if there is one for a car).
  await key('KeyP');
  await tap('.rw-ph-app[data-app="jobs"]');
  const startId = await page.evaluate(() => { const g = window.__rw; const j = g.phone.jobs().find((x) => x.type === 'street' || x.type === 'delivery'); return j ? j.id : ''; });
  let started = 0;
  if (startId) {
    await tap(`.rw-ph-row[data-job="${startId}"] .rw-ph-start`);
    started = await page.evaluate(() => (window.__rw.activities.active || (window.__rw.jobs && window.__rw.jobs.active) ? 1 : 0)); // an activity or a South Beach job (D5)
    await h.steps(30, 10);
    await h.shot('jobs-started');
    await page.evaluate(() => { const g = window.__rw; g.activities.abort(); if (g.jobs) { g.jobs.abort(); g.jobs.dismissResult(); } });
    await tick();
  }
  if ((await state(page)).open) await key('KeyP');

  // 3. Radio: the P key opens the phone; a tap picks a station.
  await key('KeyP');
  const byKey = (await state(page)).open;
  await tap('.rw-ph-app[data-app="radio"]');
  const stations = await page.evaluate(() => document.querySelectorAll('.rw-ph-btn[data-station]').length);
  await tap('.rw-ph-btn[data-station="wave"]');
  const radio = await state(page);
  await h.shot('radio');
  await judge('radio');
  await tap('.rw-ph-btn[data-station="off"]');
  await tap('.rw-ph-back');

  // 4. Settings: quality Low and back; ALL SETTINGS opens the pause menu Settings.
  await tap('.rw-ph-app[data-app="settings"]');
  await tap('.rw-ph-btn[data-q="0.75"]');
  const low = await state(page);
  await tap('.rw-ph-btn[data-q="1"]');
  const normal = await state(page);
  await h.shot('settings');
  await judge('settings');
  await tap('.rw-ph-all');
  const viaLink = await state(page);
  const menuTitle = await page.evaluate(() => (document.querySelector('.rw-menu-open [aria-selected="true"], .rw-menu-open .rw-menu-on') || {}).textContent || '');
  await h.shot('settings-menu');
  await page.evaluate(() => window.__rw.menu.close());
  await tick();
  const afterMenu = await state(page);

  // 5. Map app: the existing full map.
  await key('KeyP');
  await tap('.rw-ph-app[data-app="map"]');
  await tick(10);
  const mapSt = await state(page);
  await h.shot('map');
  await key('KeyM');
  const afterMap = await state(page);

  // 6. Camera: finder, zoom, shutter; then the roll and the viewer.
  await key('KeyP');
  await tap('.rw-ph-app[data-app="camera"]');
  await h.shot('camera');
  await judge('camera', true);
  await tap('.rw-ph-shut');
  const shot1 = await photoStats(page, 0);
  await tap('.rw-ph-zoom');
  const zoomed = await state(page);
  await h.shot('camera-zoom2');
  await tap('.rw-ph-shut');
  const shot2 = await photoStats(page, 0);
  await tap('.rw-ph-zoom');
  await tap('.rw-ph-zoom');
  const canvasReset = await page.evaluate(() => window.__rw.renderer.domElement.style.transform === '');
  await tap('.rw-ph-gal');
  const thumbsReady = () => page.waitForFunction(() => [...document.querySelectorAll('.rw-ph-thumb canvas')].every((c) => c.dataset.ready === '1'));
  const photoReady = () => page.waitForFunction(() => (document.querySelector('.rw-ph-photo') || { dataset: {} }).dataset.ready === '1');
  await thumbsReady();
  await h.shot('gallery');
  await judge('gallery');
  await tap('.rw-ph-thumb');
  await photoReady();
  const viewer = await page.evaluate(() => { const i = document.querySelector('.rw-ph-photo'); const a = document.querySelector('.rw-ph-save'); return { w: i ? i.width : 0, shownW: i ? Math.round(i.getBoundingClientRect().width) : 0, download: a ? a.getAttribute('download') : '', href: a ? a.href.slice(0, 22) : '' }; });
  await h.shot('viewer');
  await judge('viewer', true);
  await key('KeyP');
  const closed = await state(page);

  // 7. Moving at 15 m/s: the game waits behind the phone, and goes on when it is put away.
  await page.evaluate(() => { const v = window.__rw.player.vehicle; v.vx = Math.cos(v.heading) * 15; v.vz = Math.sin(v.heading) * 15; v.speed = 15; });
  await key('KeyP');
  const moving = await state(page);
  await h.steps(30, 10);
  const waited = (await state(page)).time - moving.time;
  await h.shot('moving-paused');
  await key('KeyP');
  const resumed = await state(page);
  await page.evaluate(() => { const v = window.__rw.player.vehicle; v.vx = v.vz = 0; v.speed = 0; });
  await h.steps(60, 10);

  // 8. Cost of the open phone: step and draw, closed against open (home screen, stopped car).
  const cost = () => page.evaluate(() => {
    const g = window.__rw, t = [];
    for (let i = 0; i < 90; i++) { const a = performance.now(); g.step(1 / 60); g.draw(1, 1 / 60); t.push(performance.now() - a); }
    t.sort((a, b) => a - b);
    return +t[t.length >> 1].toFixed(2);
  });
  await cost();
  const frameClosed = await cost();
  await key('KeyP');
  const frameOpen = await cost();
  await key('KeyP');

  // 9. Reload the page: the photos are still there and show in the viewer.
  await page.reload();
  await page.waitForFunction(() => window.__rw && window.__rw.loop.running && window.__rw.phone, null, { timeout: 150000 });
  await page.evaluate(() => {
    const g = window.__rw;
    g.loop.stop();
    g.daynight.setHour(13);
    g.__stepMs = [];
    g.__tick = (n, drawEvery) => { for (let i = 0; i < n; i++) { g.step(1 / 60); if (drawEvery && i % drawEvery === 0) g.draw(1, 1 / 60); } };
  });
  await h.steps(60, 10);
  const afterReload = await state(page);
  if (afterReload.paused) { await page.evaluate(() => window.__rw.menu.close()); await tick(); }
  await key('KeyP');
  await tap('.rw-ph-app[data-app="camera"]');
  await tap('.rw-ph-gal');
  await tap('.rw-ph-thumb');
  await photoReady();
  const reloadView = await page.evaluate(() => { const i = document.querySelector('.rw-ph-photo'); return { w: i ? i.width : 0 }; });
  const reloadPhoto = await photoStats(page, 0);
  await h.shot('viewer-reload');

  // 10. The roll keeps 12: thirteen more photos, the oldest are gone.
  await tap('.rw-ph-back');
  await tap('.rw-ph-back');
  for (let i = 0; i < 13; i++) { await page.click('.rw-ph-shut'); }
  await tick();
  const full = await state(page);
  const stored = await page.evaluate((k) => { const raw = localStorage.getItem(k) || ''; return { chars: raw.length, n: (JSON.parse(raw || '{"photos":[]}').photos || []).length }; }, PHOTO_KEY);
  await tap('.rw-ph-gal');
  await thumbsReady();
  await h.shot('gallery-full');
  await judge('gallery-full', true);
  await key('KeyP');
  const b = await h.budget();

  const numbers = {
    fanPhoneButtonW: phoneBtn ? phoneBtn.w : 0, fanPhoneButtonH: phoneBtn ? phoneBtn.h : 0,
    openedByTouch: home.open && home.screen === 'home' ? 1 : 0, openedByKey: byKey ? 1 : 0, controlsHidden: home.touchHidden ? 1 : 0,
    stoppedCarPaused: home.paused ? 1 : 0, secondsRunBehindPhone: +ranBehind.toFixed(2),
    movingCarPaused: moving.paused && moving.pausing ? 1 : 0, secondsRunWhileMoving: +waited.toFixed(2), resumedAfterClose: !resumed.paused && !resumed.open ? 1 : 0,
    apps: 5, jobsRows: jobsInfo.rows, sideRows: jobsInfo.side, contactRows: jobsInfo.contacts, activities: jobsInfo.courses, jobMarked: marked.waypoint && !marked.open ? 1 : 0, jobStarted: started,
    radioStations: stations, radioPicked: radio.station === 'wave' ? 1 : 0,
    qualityLow: low.quality, qualityBack: normal.quality, settingsLinkOpensMenu: viaLink.menuOpen && !viaLink.open && viaLink.paused ? 1 : 0, unpausedAfterMenu: afterMenu.paused ? 0 : 1,
    mapAppOpensFullMap: mapSt.mapOpen && !mapSt.open ? 1 : 0, unpausedAfterMap: afterMap.paused || afterMap.mapOpen ? 0 : 1,
    photoW: shot1 ? shot1.w : 0, photoH: shot1 ? shot1.h : 0, photoJpeg: shot1 && shot1.jpeg ? 1 : 0, photoBytes: shot1 ? shot1.bytes : 0, photoSpread: shot1 ? shot1.spread : 0, photoMean: shot1 ? shot1.mean : 0,
    zoomShown: zoomed.zoom, zoomPhotoW: shot2 ? shot2.w : 0, zoomPhotoBytes: shot2 ? shot2.bytes : 0, zoomPhotoSpread: shot2 ? shot2.spread : 0, canvasResetAfterZoom: canvasReset ? 1 : 0,
    viewerPhotoW: viewer.w, viewerShownW: viewer.shownW, saveLinkIsData: viewer.href.startsWith('data:image/jpeg') && /\.jpg$/.test(viewer.download) ? 1 : 0,
    photosBeforeReload: closed.photos, photosAfterReload: afterReload.photos, reloadViewerPhotoW: reloadView.w, reloadPhotoSpread: reloadPhoto ? reloadPhoto.spread : 0,
    photosAfter13More: full.photos, photosInStorage: stored.n, storageChars: stored.chars,
    targetsMinW: worst.minW, targetsMinH: worst.minH, targetsInside: worst.inside, targetsOverlap: worst.overlap, screensJudged: worst.screens,
    frameMsClosed: frameClosed, frameMsOpen: frameOpen, programs: b.programs, requestsOffMachine: outside.length,
  };
  const n = numbers;
  const pass = n.openedByTouch === 1 && n.openedByKey === 1 && n.controlsHidden === 1 && n.stoppedCarPaused === 0 && n.secondsRunBehindPhone > 0.9
    && n.movingCarPaused === 1 && n.secondsRunWhileMoving === 0 && n.resumedAfterClose === 1
    && n.jobsRows >= 1 && n.jobsRows <= n.activities && n.sideRows === (jobsInfo.story ? 2 : 0) && n.jobMarked === 1 && (startId ? n.jobStarted === 1 : true)
    && n.radioStations >= 1 && n.radioPicked === 1 && n.qualityLow === 0.75 && n.qualityBack === 1 && n.settingsLinkOpensMenu === 1 && n.unpausedAfterMenu === 1
    && n.mapAppOpensFullMap === 1 && n.unpausedAfterMap === 1
    && n.photoJpeg === 1 && n.photoW >= 600 && n.photoBytes > 5000 && n.photoBytes < MAX_PHOTO_BYTES && n.photoSpread >= 8 && n.zoomShown === 2 && n.zoomPhotoSpread >= 4 && n.zoomPhotoBytes < MAX_PHOTO_BYTES && n.canvasResetAfterZoom === 1
    && n.viewerPhotoW === n.zoomPhotoW && n.saveLinkIsData === 1 && n.photosBeforeReload === 2 && n.photosAfterReload === 2 && n.reloadViewerPhotoW === n.zoomPhotoW && n.reloadPhotoSpread >= 4
    && n.photosAfter13More === PHOTO_CAP && n.photosInStorage === PHOTO_CAP
    && n.targetsMinW >= MIN_TARGET && n.targetsMinH >= MIN_TARGET && n.targetsInside === 1 && n.targetsOverlap === 0
    && n.frameMsOpen <= n.frameMsClosed + 3 && n.requestsOffMachine === 0;
  if (menuTitle) console.log('menu section after ALL SETTINGS:', menuTitle);
  return { numbers, pass };
}
