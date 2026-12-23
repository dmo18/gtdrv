// The Jobs panel (formerly the in-game phone, docs/DESIGN_SB.md "D4").
// The pause menu's Jobs tile (or the P key) opens it on the jobs list:
// contacts, odd jobs and stores, GPS or START each, and PHOTOS for the
// saved pictures. Photo mode's PHOTOS opens the saved pictures straight
// away. Owner, 2026-12-18: the phone was removed; its camera, photo hunts
// included, is photo mode now, and its Map, Radio and Settings apps only
// repeated MAP, RADIO and the pause menu.
//
// The game keeps running behind the panel only on foot or in a car, boat or
// tank that stands still (core/phone.js keepsRunning). Moving or flying, it
// waits until the panel is closed. The controls are hidden either way.
//
// Nothing here opens a web address or sends anything: photos are text in the
// page's own storage, and SAVE hands the picture to the browser's own
// download through a link made on the spot.
//
// The logic runs in node tests: the panel is built only when `document`
// and a UI root exist.
import { createPhoneState, isOpen, openPhone, closePhone, openGallery, openViewer, back, titleOf, keepsRunning, clock12, jobList, jobTypeWord, JOB_GROUPS, NO_CONTACTS, contactRows, contactLine } from '../core/phone.js';
import { CONTACTS, MISSION_BY_ID } from '../world/sbstory.js';
import { createGallery } from '../core/photo.js';
import { formatDistance } from '../core/units.js';
import { storyHolds } from '../core/storyhost.js';
import { storeRows } from '../core/uikit.js';
import { ensureUiTokens, uiIcon } from '../ui/tokens.js';

// Every touch target is at least 48 px, every text 16 px; the frame fits 640 x 360.
// The look is the shared token set (ui/tokens.js).
const CSS = `
.rw-ph { position: absolute; inset: 0; z-index: 61; display: none; align-items: center; justify-content: center;
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  background: rgba(4, 6, 10, 0.45); pointer-events: auto; touch-action: none;
  font: 500 var(--ui-t-body)/1.25 var(--ui-font); color: var(--ui-text); -webkit-font-smoothing: antialiased; }
.rw-ph.rw-ph-open { display: flex; }
@media (prefers-reduced-motion: no-preference) { html:not([data-rw-calm="on"]) .rw-ph.rw-ph-open > .rw-ph-frame { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); } }
.rw-ph *, .rw-ph *::before, .rw-ph *::after { box-sizing: border-box; }
.rw-ph-frame { position: relative; width: min(680px, 100%); height: min(352px, 100%);
  padding: 6px; border-radius: 26px; background: linear-gradient(160deg, #2b2f38, #14161b 60%);
  box-shadow: inset 0 0 0 1.5px #555b68, inset 0 0 0 4px #0a0b0e, var(--ui-shadow); }
.rw-ph-screen { display: flex; flex-direction: column; width: 100%; height: 100%; border-radius: 20px; overflow: hidden; background: linear-gradient(180deg, #15293b, #0e1722 70%); }
.rw-ph-bar { display: flex; align-items: center; height: 48px; flex: none; background: rgba(0, 0, 0, 0.3); box-shadow: inset 0 -1px var(--ui-line); }
.rw-ph-bar b { flex: 1; padding-left: 4px; font-size: 20px; font-weight: 750; letter-spacing: 0.01em; }
.rw-ph-bar span { padding: 0 8px; font-size: var(--ui-t-body); color: var(--ui-dim); font-variant-numeric: tabular-nums; }
.rw-ph-ib { width: 52px; height: 48px; flex: none; padding: 0; border: 0; background: transparent; color: inherit; display: flex; align-items: center; justify-content: center; touch-action: manipulation; }
.rw-ph-ib svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.rw-ph-ib:active, .rw-ph-btn:active, .rw-ph-app:active { background: var(--ui-raise-3); }
.rw-ph-body { flex: 1; min-height: 0; padding: var(--ui-s2) var(--ui-s3); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.rw-ph-quick { display: grid; grid-template-columns: 1fr 1fr; gap: var(--ui-s2); margin-bottom: var(--ui-s2); }
.rw-ph-app { min-height: 56px; padding: 4px 12px 4px 6px; border: 0; border-radius: var(--ui-r-card); background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line); color: inherit; font: inherit; font-weight: 700; display: flex; align-items: center; gap: 10px; touch-action: manipulation; }
.rw-ph-app span { flex: 1; text-align: left; }
.rw-ph-app small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); }
.rw-ph-app i { width: 44px; height: 44px; flex: none; border-radius: 12px; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 3px 8px rgba(0, 0, 0, 0.35); }
.rw-ph-app svg { width: 26px; height: 26px; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rw-ph-row { display: flex; align-items: center; gap: var(--ui-s2); min-height: 60px; padding: 6px 6px 6px var(--ui-s3); margin-bottom: 6px; border-radius: var(--ui-r-card); background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line); }
.rw-ph-row div { flex: 1; min-width: 0; }
.rw-ph-row div b, .rw-ph-row div small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-ph-row div b { font-weight: 700; }
.rw-ph-row small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); }
.rw-ph-btn { min-width: 76px; height: 48px; flex: none; padding: 0 12px; border-radius: var(--ui-r-card); border: 0; box-shadow: inset 0 0 0 1px var(--ui-line);
  background: var(--ui-raise-2); color: inherit; font: inherit; font-weight: 700; letter-spacing: 0.02em; text-decoration: none; display: inline-flex; align-items: center; justify-content: center; touch-action: manipulation; }
.rw-ph-btn.rw-ph-on { box-shadow: inset 0 0 0 2px var(--ui-good); background: rgba(143, 209, 138, 0.2); }
.rw-ph-btn.rw-ph-start, .rw-ph-btn.rw-ph-route { background: linear-gradient(180deg, var(--ui-accent-hi), var(--ui-accent)); color: var(--ui-accent-ink); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25); }
.rw-ph-grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: var(--ui-s2); }
.rw-ph-grid2 .rw-ph-btn { justify-content: flex-start; gap: 6px; text-align: left; height: 56px; min-width: 0; overflow: hidden; }
.rw-ph-grid2 .rw-ph-btn span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-ph-grid2 .rw-ph-btn small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); margin-left: auto; white-space: nowrap; }
@media (max-height: 300px) { .rw-ph-grid2 .rw-ph-btn { height: 48px; } .rw-ph-grid2 + .rw-ph-note { margin: var(--ui-s1) 2px 0; } }
.rw-ph-note { margin: var(--ui-s2) 2px; font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); line-height: 1.3; }
.rw-ph-h { margin: var(--ui-s3) 2px var(--ui-s2); font-size: var(--ui-t-body); font-weight: 750; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ui-teal); }
.rw-ph-warn { font-weight: 700; color: #ffb38a; }
.rw-ph-seg { display: flex; gap: var(--ui-s2); }
.rw-ph-seg .rw-ph-btn { flex: 1; }
.rw-ph-all { width: 100%; }
.rw-ph-thumbs { display: grid; grid-template-columns: repeat(6, 1fr); gap: 6px; }
.rw-ph-thumb { height: 52px; padding: 0; border: 0; box-shadow: inset 0 0 0 1.5px rgba(255, 255, 255, 0.3); border-radius: 8px; overflow: hidden; background: #000; }
.rw-ph-thumb canvas { width: 100%; height: 100%; object-fit: cover; display: block; }
.rw-ph-view { display: flex; gap: var(--ui-s2); height: 100%; }
.rw-ph-view figure { flex: 1; min-width: 0; margin: 0; display: flex; flex-direction: column; }
.rw-ph-view canvas { flex: 1; min-height: 0; width: 100%; object-fit: contain; background: #000; border-radius: 8px; }
.rw-ph-view figcaption { height: 22px; font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-ph-side { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; align-content: start; width: 176px; flex: none; }
.rw-ph-side .rw-ph-btn { min-width: 0; padding: 0 4px; }
`;

const APP_ART = {
  photos: ['#7d5cc4', '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="M4 18l5-5 3 3 3-3 5 5"/>'],
};

export function createPhone(game, uiRoot = null, storage = null) {
  const state = createPhoneState();
  const gallery = createGallery(storage);
  let pausedHere = false, shownMinute = -1, dirty = true;

  const menuOpen = () => !!(game.menu && game.menu.isOpen && game.menu.isOpen());
  const mapOpen = () => !!(game.map && game.map.fullMap && game.map.fullMap.isOpen());
  const toast = (text, s = 2.5) => { if (game.hud && game.hud.toast) game.hud.toast(text, s); };
  function speed() {
    const v = game.player && game.player.vehicle;
    if (!v) return 0;
    return Math.hypot(v.vx || 0, v.vz || 0) || Math.abs(v.speed || 0);
  }
  const running = () => keepsRunning(game.player ? game.player.mode : 'car', speed());
  const courseOpen = (c) => !c.locked || !!(game.explore && game.explore.isDone && game.explore.isDone(c.locked));
  // The activities and the South Beach jobs (systems/jobs.js), one list.
  let allJobs = null;
  const jobSource = () => {
    const a = game.activities ? game.activities.courses : null, b = game.jobs ? game.jobs.list : null;
    if (!b || !b.length) return a;
    if (!allJobs || allJobs.length !== (a ? a.length : 0) + b.length) allJobs = (a || []).concat(b);
    return allJobs;
  };
  const jobs = () => jobList(jobSource(), game.player ? game.player.x : 0, game.player ? game.player.z : 0, courseOpen);
  // Contacts (package 10): the story's pins, one row per person with a mission waiting.
  const NAMES = {}, TITLES = {};
  for (const id in CONTACTS) NAMES[id] = CONTACTS[id].name;
  for (const id in MISSION_BY_ID) TITLES[id] = MISSION_BY_ID[id].title;
  const contacts = () => {
    const st = game.story;
    if (!st || !st.on || !st.pins) return [];
    void st.pin; // reading the gold pin rebuilds stale pins
    return contactRows(st.pins, NAMES, TITLES, game.player ? game.player.x : 0, game.player ? game.player.z : 0);
  };

  // photos: open straight on the saved pictures (photo mode's PHOTOS).
  function open(photos = false) {
    if (isOpen(state) || menuOpen() || mapOpen() || game.paused) return false;
    if (photos) openGallery(state);
    else openPhone(state);
    // Moving or flying: the game waits behind the panel. On foot or stopped it keeps running.
    if (!running()) { game.paused = true; pausedHere = true; }
    if (game.touch && game.touch.setVisible) game.touch.setVisible(false);
    dirty = true;
    paint();
    return true;
  }
  // keepPause: the pause menu or the map takes over (they own the pause from here).
  function close(keepPause = false) {
    if (!closePhone(state)) return false;
    if (pausedHere && !keepPause && !menuOpen()) game.paused = false;
    pausedHere = false;
    if (!keepPause && !menuOpen() && !mapOpen() && game.touch && game.touch.setVisible) game.touch.setVisible(true);
    dirty = true;
    paint();
    return true;
  }
  function goBack() {
    if (!isOpen(state)) return;
    const was = state.screen;
    if (back(state) === 'off') { state.screen = was; close(); return; }
    dirty = true;
    paint();
  }
  // ---- Jobs ----
  let jobMsg = ''; // why the last START did nothing
  function markJob(id) {
    const j = jobs().find((x) => x.id === id);
    if (!j) return false;
    const p = { x: j.x, z: j.z, label: j.name };
    if (game.map && game.map.setWaypoint) game.map.setWaypoint(p);
    else game.waypoint = { x: j.x, z: j.z };
    toast('GPS set: ' + j.name + ', ' + formatDistance(j.meters), 3);
    close();
    return true;
  }
  // GPS on a contact: the map's destination is the start of their next mission.
  function markContact(cid) {
    const c = contacts().find((r) => r.contact === cid);
    if (!c) return false;
    if (game.map && game.map.setWaypoint) game.map.setWaypoint({ x: c.x, z: c.z, label: c.name });
    else game.waypoint = { x: c.x, z: c.z };
    toast('GPS set: ' + c.name + ', ' + formatDistance(c.meters), 3);
    close();
    return true;
  }
  // REPLAY on a finished mission: its start ring is back and the GPS leads there (systems/story.js replay).
  function replayMission(id) {
    const st = game.story;
    if (storyHolds(game)) { jobMsg = 'Finish or quit the mission first'; dirty = true; paint(); return false; }
    if (!st || !st.replay || !st.replay(id)) return false;
    jobMsg = '';
    toast('Replay: ' + MISSION_BY_ID[id].title + '. Follow the GPS to its start', 3.5);
    close();
    return true;
  }
  // START on a side job (systems/sidejobs.js): in the right vehicle it starts, else the panel says why.
  function startSide(id) {
    const sj = game.sidejobs;
    if (!sj) return false;
    const r = sj.start(id);
    if (!r.ok) { jobMsg = r.msg; dirty = true; paint(); return false; }
    jobMsg = '';
    close();
    return true;
  }
  // ROUTE on a shop line: the map's destination is that shop's door (systems/interiors.js route).
  function routeShop(id) {
    const it = game.interiors;
    if (!it || !it.route || !it.route(id)) return false;
    const pin = (it.pins || []).find((x) => x.shop === id);
    toast('GPS set: ' + (pin ? pin.label : 'the store'), 3);
    close();
    return true;
  }
  function startJob(id) {
    const j = jobs().find((x) => x.id === id);
    if (j && j.job && game.jobs) {
      // A South Beach job starts from anywhere (it leads to its start first) or says why it cannot.
      const r = game.jobs.start(id);
      if (!r.ok) { jobMsg = r.msg; dirty = true; paint(); return false; }
      jobMsg = '';
      close();
      return true;
    }
    if (storyHolds(game)) { jobMsg = 'Finish or quit the mission first'; dirty = true; paint(); return false; }
    const busy = game.jobs && game.jobs.active;
    const ok = !busy && !!(game.activities && game.activities.start(id));
    if (!ok) return markJob(id) && false; // wrong craft, on foot or busy: show the way instead
    close();
    return true;
  }

  // ---- the panel (DOM, optional) ----
  let panel = null, body = null, titleEl = null, clockEl = null;
  const mk = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const btn = (cls, parent, text, label, fn) => {
    const b = mk('button', cls, parent, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    return b;
  };
  // A saved photo drawn into a canvas. The page's content policy allows pictures from its own
  // files only, so the data is decoded here (no <img>, no request). maxW 0: full size.
  function drawPhoto(cv, data, maxW) {
    if (typeof createImageBitmap !== 'function' || typeof atob !== 'function') return;
    const bin = atob(data.slice(data.indexOf(',') + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    createImageBitmap(new Blob([bytes], { type: data.startsWith('data:image/png') ? 'image/png' : 'image/jpeg' })).then((bmp) => {
      const w = maxW > 0 ? Math.min(maxW, bmp.width) : bmp.width;
      cv.width = w;
      cv.height = Math.max(1, Math.round((w * bmp.height) / bmp.width));
      cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
      bmp.close();
      cv.dataset.ready = '1';
    }).catch(() => { cv.dataset.ready = '0'; });
  }
  function build() {
    if (panel || !uiRoot || typeof document === 'undefined') return !!panel;
    ensureUiTokens(document);
    mk('style', '', document.head).textContent = CSS;
    panel = mk('div', 'rw-ph', uiRoot);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Jobs');
    const frame = mk('div', 'rw-ph-frame', panel);
    const screen = mk('div', 'rw-ph-screen', frame);
    const bar = mk('div', 'rw-ph-bar', screen);
    btn('rw-ph-ib rw-ph-back', bar, '', 'Back', goBack).innerHTML = uiIcon('back');
    titleEl = mk('b', '', bar);
    clockEl = mk('span', '', bar);
    btn('rw-ph-ib rw-ph-x', bar, '', 'Close', () => close()).innerHTML = uiIcon('close');
    body = mk('div', 'rw-ph-body', screen);
    // Touches on the panel never reach the game controls under it.
    for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
    return true;
  }
  function paintHome() {
    // PHOTOS on top, then the jobs list.
    const q = mk('div', 'rw-ph-quick', body);
    const tile = (id, name, sub, label, fn) => {
      const b = btn('rw-ph-app', q, '', label, fn);
      b.dataset.app = id;
      const i = mk('i', '', b);
      i.style.background = APP_ART[id][0];
      i.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + APP_ART[id][1] + '</svg>';
      mk('span', '', b, name);
      if (sub) mk('small', '', b, sub);
      return b;
    };
    tile('photos', 'Photos', String(gallery.count), 'Photos, ' + gallery.count, () => { if (openGallery(state)) { dirty = true; paint(); } });
    paintJobs();
  }
  function paintShops() {
    const pins = game.interiors && game.interiors.pins ? game.interiors.pins : [];
    if (!pins.length) return;
    mk('p', 'rw-ph-h', body, 'Stores');
    const px = game.player ? game.player.x : 0, pz = game.player ? game.player.z : 0;
    for (const row of storeRows(pins, px, pz)) {
      const el = mk('div', 'rw-ph-row', body);
      el.dataset.shop = row.id;
      const d = mk('div', '', el);
      mk('b', '', d, row.name);
      mk('small', '', d, row.sells + ' \u00b7 ' + row.distance);
      btn('rw-ph-btn rw-ph-route', el, 'Route', 'Route to ' + row.name, () => routeShop(row.id));
    }
  }
  function paintJobs() {
    const list = jobs();
    const act = (game.jobs && game.jobs.active) || (game.activities && game.activities.active);
    if (act) mk('p', 'rw-ph-note', body, 'Running now: ' + (act.course.name || act.id) + '. Finish or quit it before starting another.');
    if (jobMsg) mk('p', 'rw-ph-note rw-ph-warn', body, jobMsg);
    // Contacts first (the story), then the odd jobs: the side job ladders and the old jobs (DESIGN_PLAY.md 3.5).
    const people = contacts(), side = game.sidejobs && game.sidejobs.on ? game.sidejobs.rows() : [];
    if (game.story && game.story.on) {
      mk('p', 'rw-ph-h', body, JOB_GROUPS[0]);
      if (!people.length) mk('p', 'rw-ph-note', body, NO_CONTACTS);
      for (const c of people) {
        const row = mk('div', 'rw-ph-row', body);
        row.dataset.contact = c.contact;
        const d = mk('div', '', row);
        mk('b', '', d, c.name);
        mk('small', '', d, contactLine(c));
        btn('rw-ph-btn rw-ph-mark', row, 'GPS', 'Set the GPS to ' + c.name, () => markContact(c.contact));
      }
      // Finished missions below gold: played again from their start for a better medal (D 2026-12-23).
      const again = game.story.replayable ? game.story.replayable() : [];
      if (again.length) mk('p', 'rw-ph-h', body, 'Replay for a better medal');
      for (const m of again) {
        const row = mk('div', 'rw-ph-row', body);
        row.dataset.replay = m.id;
        const d = mk('div', '', row);
        mk('b', '', d, m.title);
        mk('small', '', d, 'Your medal: ' + m.medal);
        btn('rw-ph-btn rw-ph-start', row, 'REPLAY', 'Replay ' + m.title, () => replayMission(m.id));
      }
      mk('p', 'rw-ph-h', body, JOB_GROUPS[1]);
    }
    for (const r of side) {
      const row = mk('div', 'rw-ph-row', body);
      row.dataset.side = r.id;
      const d = mk('div', '', row);
      mk('b', '', d, r.name);
      mk('small', '', d, r.needs + ' \u00b7 ' + r.best);
      btn('rw-ph-btn rw-ph-start', row, 'START', 'Start ' + r.name, () => startSide(r.id));
    }
    if (!list.length) { mk('p', 'rw-ph-note', body, 'No jobs here yet.'); paintShops(); return; }
    for (const j of list) {
      const row = mk('div', 'rw-ph-row', body);
      row.dataset.job = j.id;
      const d = mk('div', '', row);
      mk('b', '', d, j.name);
      const best = j.job && game.jobs.best ? game.jobs.best(j.id) : 0;
      mk('small', '', d, jobTypeWord(j.type) + ' \u00b7 ' + formatDistance(j.meters) + (best > 0 ? ', best ' + Math.floor(best / 60) + ':' + String(Math.floor(best % 60)).padStart(2, '0') : ''));
      btn('rw-ph-btn rw-ph-mark', row, 'GPS', 'Set the GPS to ' + j.name, () => markJob(j.id));
      btn('rw-ph-btn rw-ph-start', row, 'START', 'Start ' + j.name, () => startJob(j.id));
    }
    paintShops();
    mk('p', 'rw-ph-note', body, 'GPS draws the route to a job. START works in the right kind of craft; a job leads you to its start first.');
  }
  function paintGallery() {
    if (!gallery.count) { mk('p', 'rw-ph-note', body, 'No photos yet. Tap the camera button on the screen, then SNAP.'); return; }
    const g = mk('div', 'rw-ph-thumbs', body);
    gallery.list().forEach((p, i) => {
      const b = btn('rw-ph-thumb', g, '', 'Photo ' + (i + 1), () => { if (openViewer(state, i, gallery.count)) { dirty = true; paint(); } });
      drawPhoto(mk('canvas', '', b), p.data, 164);
    });
    mk('p', 'rw-ph-note', body, gallery.count + ' of ' + gallery.cap + '. The newest is first; the oldest goes when the roll is full.');
  }
  function paintViewer() {
    const n = gallery.count;
    if (!n) { back(state); paintGallery(); return; }
    if (state.index >= n) state.index = n - 1;
    const p = gallery.at(state.index);
    const v = mk('div', 'rw-ph-view', body);
    const fig = mk('figure', '', v);
    const cv = mk('canvas', 'rw-ph-photo', fig);
    cv.setAttribute('role', 'img');
    cv.setAttribute('aria-label', 'Photo ' + (state.index + 1));
    drawPhoto(cv, p.data, 0);
    mk('figcaption', '', fig, (state.index + 1) + ' of ' + n + (p.label ? ': ' + p.label : ''));
    const side = mk('div', 'rw-ph-side', v);
    const step = (d) => () => { state.index = (state.index + d + n) % n; dirty = true; paint(); };
    btn('rw-ph-btn rw-ph-prev', side, 'PREV', 'Previous photo', step(-1));
    btn('rw-ph-btn rw-ph-next', side, 'NEXT', 'Next photo', step(1));
    // The browser's own download of the picture: a link to the data, no request leaves the device.
    const a = mk('a', 'rw-ph-btn rw-ph-save', side, 'SAVE');
    a.href = p.data;
    a.download = 'palmjacked-photo-' + (state.index + 1) + (p.data.startsWith('data:image/png') ? '.png' : '.jpg');
    a.setAttribute('aria-label', 'Save this photo as a file');
    btn('rw-ph-btn rw-ph-del', side, 'DELETE', 'Delete this photo', () => { gallery.remove(state.index); if (!gallery.count) back(state); dirty = true; paint(); });
  }
  function paint() {
    if (!dirty) return;
    if (!build()) { dirty = false; return; }
    dirty = false;
    const s = state.screen;
    panel.classList.toggle('rw-ph-open', s !== 'off');
    if (s === 'off') return;
    titleEl.textContent = titleOf(s);
    shownMinute = Math.floor((game.clock || 0) * 60);
    clockEl.textContent = clock12(game.clock);
    body.textContent = '';
    body.scrollTop = 0;
    if (s === 'home') paintHome();
    else if (s === 'gallery') paintGallery();
    else if (s === 'viewer') paintViewer();
  }

  return {
    name: 'phone',
    state,
    gallery,
    open,
    close,
    back: goBack,
    /** The pause key: one level up, then closed. True when the panel took the key. */
    pauseKey() {
      if (!isOpen(state) || menuOpen()) return false;
      goBack();
      return true;
    },
    /** Opens straight on the saved photos (photo mode's PHOTOS). */
    openPhotos: () => open(true),
    markJob,
    markContact,
    startSide,
    replayMission,
    routeShop,
    startJob,
    jobs,
    contacts,
    isOpen: () => isOpen(state),
    get screen() { return state.screen; },
    /** True while the panel itself holds the game paused. */
    get pausing() { return pausedHere; },
    // Runs even while paused, so the panel can be closed.
    always() {
      if (game.input.consume('phone')) {
        if (isOpen(state)) close();
        else open();
      }
      if (!isOpen(state)) return;
      // The pause menu or the map came up over the panel: it closes, they keep the pause.
      if (menuOpen() || mapOpen()) { close(true); return; }
      // Rolling away with the panel open (a key held, a hill, a push): now the game waits.
      if (!game.paused && !running()) { game.paused = true; pausedHere = true; }
      const minute = Math.floor((game.clock || 0) * 60);
      if (clockEl && minute !== shownMinute) {
        shownMinute = minute;
        clockEl.textContent = clock12(game.clock);
      }
    },
  };
}
