// The in-game phone (docs/DESIGN_SB.md "D4"): PHONE in the MORE fan or the P
// key pulls it out. Apps: Map (the full map), Jobs (the activities that
// exist, mark or start one), Radio (the stations), Camera (a photo of the
// view without the HUD, the last 12 kept on this device, a viewer) and
// Settings (graphics quality, a link to the pause menu Settings).
//
// The game keeps running behind the phone only on foot or in a car, boat or
// tank that stands still (core/phone.js keepsRunning). Moving or flying, it
// waits until the phone is put away. The controls are hidden either way.
//
// Nothing here opens a web address or sends anything: photos are text in the
// page's own storage, and SAVE hands the picture to the browser's own
// download through a link made on the spot.
//
// The logic runs in node tests: the panel is built only when `document`
// and a UI root exist.
import { APPS, createPhoneState, isOpen, openPhone, closePhone, openApp, openGallery, openViewer, back, titleOf, keepsRunning, clock12, jobList, jobTypeWord, JOB_GROUPS, NO_CONTACTS, contactRows, contactLine } from '../core/phone.js';
import { CONTACTS, MISSION_BY_ID } from '../world/sbstory.js';
import { createGallery, nextZoom, zoomRect, photoSize } from '../core/photo.js';
import { formatDistance } from '../core/units.js';
import { storeRows } from '../core/uikit.js';
import { ensureUiTokens, uiIcon, STORE_ICON } from '../ui/tokens.js';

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
  padding: 8px 10px 8px 26px; border-radius: 30px; background: linear-gradient(160deg, #2b2f38, #14161b 60%);
  box-shadow: inset 0 0 0 1.5px #555b68, inset 0 0 0 4px #0a0b0e, var(--ui-shadow); }
.rw-ph-frame::before { content: ""; position: absolute; left: 11px; top: 50%; width: 5px; height: 44px; margin-top: -22px; border-radius: 3px; background: #07080a; box-shadow: 0 -34px 0 -1px #1d2430, 0 -34px 0 0 #07080a; }
.rw-ph-screen { display: flex; flex-direction: column; width: 100%; height: 100%; border-radius: 20px; overflow: hidden; background: linear-gradient(180deg, #15293b, #0e1722 70%); }
.rw-ph-bar { display: flex; align-items: center; height: 48px; flex: none; background: rgba(0, 0, 0, 0.3); box-shadow: inset 0 -1px var(--ui-line); }
.rw-ph-bar b { flex: 1; padding-left: 4px; font-size: 20px; font-weight: 750; letter-spacing: 0.01em; }
.rw-ph-bar span { padding: 0 8px; font-size: var(--ui-t-body); color: var(--ui-dim); font-variant-numeric: tabular-nums; }
.rw-ph-ib { width: 52px; height: 48px; flex: none; padding: 0; border: 0; background: transparent; color: inherit; display: flex; align-items: center; justify-content: center; touch-action: manipulation; }
.rw-ph-ib svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.4; stroke-linecap: round; stroke-linejoin: round; }
.rw-ph-ib:active, .rw-ph-btn:active, .rw-ph-app:active { background: var(--ui-raise-3); }
.rw-ph-body { flex: 1; min-height: 0; padding: var(--ui-s2) var(--ui-s3); overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; }
.rw-ph-home { display: grid; grid-template-columns: repeat(5, 1fr); gap: var(--ui-s2); align-content: center; min-height: 100%; }
.rw-ph-home .rw-ui-row { grid-column: 1 / -1; }
.rw-ph-app { min-height: 96px; padding: 4px 2px; border: 0; border-radius: var(--ui-r-card); background: transparent; color: inherit; font: inherit; font-weight: 650; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 8px; touch-action: manipulation; }
.rw-ph-app i { width: 56px; height: 56px; border-radius: 16px; display: flex; align-items: center; justify-content: center; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.25), 0 4px 10px rgba(0, 0, 0, 0.35); }
.rw-ph-app svg { width: 32px; height: 32px; fill: none; stroke: #fff; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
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
.rw-ph-finder { display: none; position: absolute; inset: 0; }
.rw-ph.rw-ph-cam { background: transparent; }
.rw-ph.rw-ph-cam .rw-ph-frame { display: none; }
.rw-ph.rw-ph-cam .rw-ph-finder { display: block; }
/* the finder shows what the photo will hold: the view, no HUD */
.rw-ph-shooting > :not(.rw-ph) { opacity: 0 !important; pointer-events: none !important; }
.rw-ph-finder em { position: absolute; width: 26px; height: 26px; border: 0 solid rgba(255, 255, 255, 0.85); }
.rw-ph-finder em:nth-child(1) { left: 12px; top: 12px; border-width: 2px 0 0 2px; }
.rw-ph-finder em:nth-child(2) { right: 12px; top: 12px; border-width: 2px 2px 0 0; }
.rw-ph-finder em:nth-child(3) { left: 12px; bottom: 12px; border-width: 0 0 2px 2px; }
.rw-ph-finder em:nth-child(4) { right: 12px; bottom: 12px; border-width: 0 2px 2px 0; }
.rw-ph-fb { position: absolute; right: calc(var(--ui-sr) + 22px); min-width: 64px; height: 48px; border-radius: 12px; border: 1.5px solid rgba(255, 255, 255, 0.6);
  background: rgba(10, 12, 16, 0.6); color: #fff; font: 700 16px/1 var(--ui-font); padding: 0 8px; white-space: nowrap; }
.rw-ph-shut { top: 50%; margin-top: -32px; height: 64px; width: 64px; right: calc(var(--ui-sr) + 22px); border-radius: 50%; border: 4px solid #fff; background: rgba(255, 255, 255, 0.35); }
.rw-ph-shut:active { background: #fff; }
.rw-ph-zoom { top: calc(50% - 96px); }
.rw-ph-gal { top: calc(50% + 48px); }
.rw-ph-fback { left: calc(var(--ui-sl) + 22px); right: auto; top: 22px; }
.rw-ph-fmsg { position: absolute; left: 50%; bottom: 20px; transform: translateX(-50%); padding: 6px 12px; border-radius: 10px; background: rgba(10, 12, 16, 0.7); font-size: var(--ui-t-body); white-space: nowrap; }
.rw-ph-fmsg:empty { display: none; }
.rw-ph-flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; transition: opacity 0.25s; }
.rw-ph-flash.rw-ph-pop { opacity: 0.85; transition: none; }
`;

const APP_ART = {
  map: ['#2f8f6b', '<path d="M4 7l5-2 6 2 5-2v12l-5 2-6-2-5 2z"/><path d="M9 5v12M15 7v12"/>'],
  jobs: ['#c7782b', '<path d="M5 4v17"/><path d="M5 5h13l-3 4 3 4H5"/>'],
  radio: ['#7d5cc4', '<rect x="4" y="9" width="16" height="10" rx="2"/><path d="M7 9l9-5"/><circle cx="9" cy="14" r="2.2"/><path d="M14 13h3M14 16h3"/>'],
  camera: ['#3b6fb8', '<rect x="3" y="7" width="18" height="12" rx="2"/><path d="M8 7l1.5-2.5h5L16 7"/><circle cx="12" cy="13" r="3.4"/>'],
  settings: ['#5d6673', '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1"/>'],
};

export function createPhone(game, uiRoot = null, storage = null) {
  const state = createPhoneState();
  const gallery = createGallery(storage);
  let pausedHere = false, zoom = 1, shownMinute = -1, dirty = true, lastMsg = '';
  const rect = {}, size = {};

  const menuOpen = () => !!(game.menu && game.menu.isOpen && game.menu.isOpen());
  const mapOpen = () => !!(game.map && game.map.fullMap && game.map.fullMap.isOpen());
  const toast = (text, s = 2.5) => { if (game.hud && game.hud.toast) game.hud.toast(text, s); };
  const settings = () => (game.progress && game.progress.settings) || {};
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

  function setZoom(z) {
    zoom = z;
    const cv = game.renderer && game.renderer.domElement;
    if (cv && cv.style) cv.style.transform = z > 1 && state.screen === 'camera' ? 'scale(' + z + ')' : '';
  }

  function open() {
    if (isOpen(state) || menuOpen() || mapOpen() || game.paused) return false;
    openPhone(state);
    // Moving or flying: the game waits behind the phone. On foot or stopped it keeps running.
    if (!running()) { game.paused = true; pausedHere = true; }
    if (game.touch && game.touch.setVisible) game.touch.setVisible(false);
    dirty = true;
    paint();
    return true;
  }
  // keepPause: the pause menu or the map takes over (they own the pause from here).
  function close(keepPause = false) {
    if (!closePhone(state)) return false;
    setZoom(1);
    if (pausedHere && !keepPause && !menuOpen()) game.paused = false;
    pausedHere = false;
    if (!keepPause && !menuOpen() && !mapOpen() && game.touch && game.touch.setVisible) game.touch.setVisible(true);
    dirty = true;
    paint();
    return true;
  }
  function goBack() {
    if (!isOpen(state)) return;
    if (state.screen === 'home') { close(); return; }
    back(state);
    setZoom(1);
    dirty = true;
    paint();
  }
  function app(id) {
    if (id === 'map') {
      // The full map as it is (systems/mapui.js): the phone goes away, the map opens and pauses.
      if (!isOpen(state) || !game.map) return false;
      close();
      game.input.press('map');
      game.input.release('map');
      return true;
    }
    if (!openApp(state, id)) return false;
    lastMsg = '';
    jobMsg = '';
    setZoom(1);
    dirty = true;
    paint();
    return true;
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
  // START on a side job (systems/sidejobs.js): in the right vehicle it starts, else the phone says why.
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
    const busy = game.jobs && game.jobs.active;
    const ok = !busy && !!(game.activities && game.activities.start(id));
    if (!ok) return markJob(id) && false; // wrong craft, on foot or busy: show the way instead
    close();
    return true;
  }

  // ---- Radio ----
  function setStation(id) {
    if (!game.radio) return;
    game.radio.setStation(id, false);
    dirty = true;
    paint();
  }

  // ---- Settings ----
  function setQuality(q) {
    const s = settings();
    s.quality = q;
    s.qualityChosen = true;
    if (game.economy && game.economy.applySettings) game.economy.applySettings();
    else game.quality = q;
    game.events.emit('progress');
    dirty = true;
    paint();
  }
  function allSettings() {
    if (!game.menu) return;
    const wasPaused = pausedHere;
    close(true);
    if (wasPaused) game.paused = false; // the menu pauses again and says so (pause event)
    game.menu.open('settings');
  }

  // ---- Camera ----
  let hintAge = 0; // calls until the finder line may be replaced by the photo hunt's hint
  function label() {
    let place = '';
    const c = game.city, p = game.player;
    if (c && c.streetAt && p) {
      const at = c.streetAt(p.x, p.z);
      const e = at && at.edge >= 0 && c.edges ? c.edges[at.edge] : null;
      if (e && e.name) place = e.name + ', ';
    }
    return place + clock12(game.clock);
  }
  // The frame as drawn now, without the HUD (the HUD is not part of the canvas).
  function capture() {
    const cv = game.renderer && game.renderer.domElement;
    if (!cv || typeof document === 'undefined' || !cv.width) return null;
    if (game.draw) game.draw(1, 0); // a fresh frame: the buffer is only readable right after a draw
    zoomRect(cv.width, cv.height, zoom, rect);
    photoSize(rect.w, rect.h, size);
    const out = document.createElement('canvas');
    out.width = size.w;
    out.height = size.h;
    const ctx = out.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(cv, rect.x, rect.y, rect.w, rect.h, 0, 0, size.w, size.h);
    return { data: out.toDataURL('image/jpeg', 0.82), w: size.w, h: size.h, label: label() };
  }
  function shoot(photo = null) {
    if (state.screen !== 'camera') return false;
    const p = photo || capture();
    if (!p || !gallery.add(p)) { lastMsg = 'No photo: the camera could not read the view'; dirty = true; paint(); return false; }
    lastMsg = 'Photo ' + gallery.count + ' of ' + gallery.cap + (gallery.saved ? ' saved on this device' : ' kept until the page closes (storage is off or full)');
    // A photo hunt (systems/jobs.js) is told what the lens saw.
    const hunt = game.jobs && game.jobs.onPhoto ? game.jobs.onPhoto(zoom) : '';
    if (hunt) lastMsg = hunt;
    if (game.story && game.story.onPhoto) game.story.onPhoto(); // a story photo stage counts it
    hintAge = 90;
    flash();
    dirty = true;
    paint();
    return true;
  }

  // ---- the panel (DOM, optional) ----
  let panel = null, body = null, titleEl = null, clockEl = null, zoomBtn = null, galBtn = null, msgEl = null, flashEl = null;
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
  function flash() {
    if (!flashEl) return;
    flashEl.classList.add('rw-ph-pop');
    setTimeout(() => flashEl.classList.remove('rw-ph-pop'), 60);
  }
  function build() {
    if (panel || !uiRoot || typeof document === 'undefined') return !!panel;
    ensureUiTokens(document);
    mk('style', '', document.head).textContent = CSS;
    panel = mk('div', 'rw-ph', uiRoot);
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', 'Phone');
    const frame = mk('div', 'rw-ph-frame', panel);
    const screen = mk('div', 'rw-ph-screen', frame);
    const bar = mk('div', 'rw-ph-bar', screen);
    btn('rw-ph-ib rw-ph-back', bar, '', 'Back', goBack).innerHTML = uiIcon('back');
    titleEl = mk('b', '', bar);
    clockEl = mk('span', '', bar);
    btn('rw-ph-ib rw-ph-x', bar, '', 'Put the phone away', () => close()).innerHTML = uiIcon('close');
    body = mk('div', 'rw-ph-body', screen);
    const finder = mk('div', 'rw-ph-finder', panel);
    for (let i = 0; i < 4; i++) mk('em', '', finder);
    btn('rw-ph-fb rw-ph-fback', finder, 'BACK', 'Back to the phone', goBack);
    zoomBtn = btn('rw-ph-fb rw-ph-zoom', finder, '1x', 'Zoom', () => { setZoom(nextZoom(zoom, game.rewards ? game.rewards.zoomMax() : undefined)); dirty = true; paint(); });
    btn('rw-ph-fb rw-ph-shut', finder, '', 'Take photo', () => shoot());
    galBtn = btn('rw-ph-fb rw-ph-gal', finder, 'PHOTOS', 'Photos', () => { if (openGallery(state)) { setZoom(1); dirty = true; paint(); } });
    msgEl = mk('div', 'rw-ph-fmsg', finder);
    flashEl = mk('div', 'rw-ph-flash', panel);
    // Touches on the phone never reach the game controls under it.
    for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
    return true;
  }
  function paintHome() {
    const g = mk('div', 'rw-ph-home', body);
    for (const a of APPS) {
      const b = btn('rw-ph-app', g, '', a.name, () => app(a.id));
      b.dataset.app = a.id;
      const i = mk('i', '', b);
      i.style.background = APP_ART[a.id][0];
      i.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + APP_ART[a.id][1] + '</svg>';
      mk('span', '', b, a.name);
    }
    // The nearest walk-in store, one tap from the GPS line.
    const rows = storeRows(game.interiors && game.interiors.pins, game.player ? game.player.x : 0, game.player ? game.player.z : 0);
    if (rows.length) storeRow(g, rows[0], 'Nearest store: ');
  }
  function storeRow(parent, row, lead) {
    const el = mk('div', 'rw-ui-row rw-ph-store', parent);
    el.dataset.shop = row.id;
    const dot = mk('i', 'rw-ui-dot', el);
    dot.innerHTML = uiIcon(STORE_ICON[row.id] || 'store');
    dot.style.color = row.color;
    const d = mk('div', '', el);
    mk('b', '', d, lead + row.name);
    mk('small', '', d, row.sells + ' \u00b7 ' + row.distance);
    btn('rw-ph-btn rw-ph-route', el, 'ROUTE', 'Route to ' + row.name + ', ' + row.distance, () => routeShop(row.id));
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
      btn('rw-ph-btn rw-ph-route', el, 'ROUTE', 'Route to ' + row.name, () => routeShop(row.id));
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
  function paintRadio() {
    const r = game.radio;
    const g = mk('div', 'rw-ph-grid2', body);
    for (const s of (r ? r.stations : [{ id: 'off', name: 'Radio off', tag: 'Off' }])) {
      const b = btn('rw-ph-btn' + (r && r.station === s.id ? ' rw-ph-on' : ''), g, '', s.name, () => setStation(s.id));
      b.dataset.station = s.id;
      mk('span', '', b, s.name);
      mk('small', '', b, s.tag);
    }
    mk('p', 'rw-ph-note', body, 'The radio plays in a car or a boat.');
  }
  function paintSettings() {
    mk('p', 'rw-ph-h', body, 'Graphics quality');
    const seg = mk('div', 'rw-ph-seg', body);
    const q = settings().quality;
    for (const [v, name] of [[0.75, 'Low'], [1, 'Normal'], [1.25, 'High']]) {
      const b = btn('rw-ph-btn' + (q === v ? ' rw-ph-on' : ''), seg, name, 'Graphics quality ' + name, () => setQuality(v));
      b.dataset.q = String(v);
    }
    mk('p', 'rw-ph-note', body, 'Steering, sound, display and the rest are in the pause menu.');
    btn('rw-ph-btn rw-ph-all', body, 'ALL SETTINGS', 'Open the pause menu Settings', allSettings);
  }
  function paintGallery() {
    if (!gallery.count) { mk('p', 'rw-ph-note', body, 'No photos yet. Go back and press the round button.'); return; }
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
    panel.classList.toggle('rw-ph-cam', s === 'camera');
    uiRoot.classList.toggle('rw-ph-shooting', s === 'camera');
    if (s === 'off') return;
    titleEl.textContent = titleOf(s);
    shownMinute = Math.floor((game.clock || 0) * 60);
    clockEl.textContent = clock12(game.clock);
    zoomBtn.textContent = zoom + 'x';
    galBtn.textContent = 'PHOTOS ' + gallery.count;
    msgEl.textContent = s === 'camera' ? lastMsg : '';
    body.textContent = '';
    body.scrollTop = 0;
    if (s === 'home') paintHome();
    else if (s === 'jobs') paintJobs();
    else if (s === 'radio') paintRadio();
    else if (s === 'settings') paintSettings();
    else if (s === 'gallery') paintGallery();
    else if (s === 'viewer') paintViewer();
  }

  return {
    name: 'phone',
    state,
    gallery,
    apps: APPS,
    open,
    close,
    back: goBack,
    app,
    shoot,
    capture,
    markJob,
    markContact,
    startSide,
    routeShop,
    startJob,
    jobs,
    contacts,
    isOpen: () => isOpen(state),
    get screen() { return state.screen; },
    get zoom() { return zoom; },
    setZoom(z) { setZoom(z); dirty = true; paint(); },
    /** True while the phone itself holds the game paused. */
    get pausing() { return pausedHere; },
    // Runs even while paused, so the phone can be put away.
    always() {
      if (game.input.consume('phone')) {
        if (isOpen(state)) close();
        else open();
      }
      if (!isOpen(state)) return;
      // The pause menu or the map came up over the phone: the phone goes away, they keep the pause.
      if (menuOpen() || mapOpen()) { close(true); return; }
      // Rolling away with the phone out (a key held, a hill, a push): now the game waits.
      if (!game.paused && !running()) { game.paused = true; pausedHere = true; }
      // A photo hunt says which wanted front the finder holds (a few times a second).
      if (state.screen === 'camera' && msgEl && game.jobs && game.jobs.viewHint && --hintAge <= 0) {
        hintAge = 15;
        const hint = game.jobs.viewHint(zoom);
        if (hint && hint !== lastMsg) { lastMsg = hint; msgEl.textContent = hint; }
      }
      const minute = Math.floor((game.clock || 0) * 60);
      if (clockEl && minute !== shownMinute) {
        shownMinute = minute;
        clockEl.textContent = clock12(game.clock);
      }
    },
  };
}
