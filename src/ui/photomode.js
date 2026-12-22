// Photo mode's panel (systems/photomode.js): EXIT and HIDE in the top left,
// the four looks in the top right, the height and field of view sliders in
// the bottom left, the hour nudge and SNAP in the bottom right; the middle
// stays open for the view, and a drag there turns the camera (a pinch, or
// the mouse wheel, moves it in and out). Every target 48 px or more, the
// shared tokens of src/ui/tokens.js, nothing scrolls at 360 px high (and
// at 280). Built once; returns null without a document (node).
import { ensureUiTokens, uiIcon } from './tokens.js';
import { FILTERS, ORBIT, matrixText } from '../core/photomode.js';

export const PM_FILTER_ID = 'rw-pm-filter';

const CSS = `
.rw-pm { position: fixed; inset: 0; z-index: 40; display: none; touch-action: none; user-select: none; -webkit-user-select: none; }
.rw-pm.rw-pm-on { display: block; }
.rw-pm-drag { position: absolute; inset: 0; touch-action: none; cursor: grab; }
.rw-pm-bar { position: absolute; display: flex; gap: var(--ui-s2); align-items: center; }
.rw-pm-tl { left: calc(var(--ui-sl) + 8px); top: calc(var(--ui-st) + 8px); padding: 4px; border-radius: var(--ui-r-card); }
.rw-pm-tr { right: calc(var(--ui-sr) + 8px); top: calc(var(--ui-st) + 8px); padding: 4px; border-radius: var(--ui-r-card); }
.rw-pm-bl { left: calc(var(--ui-sl) + 8px); bottom: calc(var(--ui-sb) + 8px); flex-direction: column; align-items: stretch; gap: 4px; padding: 4px 12px; width: min(300px, 40vw); }
.rw-pm-br { right: calc(var(--ui-sr) + 8px); bottom: calc(var(--ui-sb) + 8px); flex-direction: column; align-items: stretch; }
.rw-pm-row { display: flex; gap: var(--ui-s2); align-items: center; }
.rw-pm .rw-ui-btn { min-height: 48px; }
.rw-pm-seg { display: flex; gap: 2px; }
.rw-pm-seg .rw-ui-btn { padding: 0 10px; background: transparent; box-shadow: none; color: var(--ui-dim); transition: none; }
.rw-pm-seg .rw-ui-btn:active { transform: none; }
.rw-pm-seg .rw-ui-btn[aria-checked="true"] { background: var(--ui-accent); color: var(--ui-accent-ink); }
.rw-pm-sl { display: flex; align-items: center; gap: var(--ui-s2); min-height: 48px; }
.rw-pm-sl span { flex: 0 0 64px; font-size: var(--ui-t-body); font-weight: 650; }
.rw-pm-sl input { flex: 1 1 auto; min-width: 0; height: 48px; margin: 0; accent-color: var(--ui-accent); touch-action: none; }
.rw-pm-clock { flex: 1 1 auto; min-width: 84px; text-align: center; font-size: var(--ui-t-body); font-weight: 700; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rw-pm-time { padding: 0 4px; border-radius: var(--ui-r-card); }
.rw-pm-snap { min-height: 56px !important; font-size: var(--ui-t-title) !important; letter-spacing: 0.06em; }
.rw-pm-save { background: rgba(14, 8, 28, 0.78) !important; color: #FFF6E8 !important; }
@media (max-width: 640px) { .rw-pm-row .rw-pm-save, .rw-pm-row .rw-pm-share { padding: 0 10px; } }
.rw-pm-share { background: #19C3C0 !important; color: #1E0F38 !important; font-weight: 800 !important; }
.rw-pm-msg { position: absolute; left: 50%; top: calc(var(--ui-st) + 64px); transform: translateX(-50%); max-width: calc(100% - 32px); padding: 6px 16px;
  border-radius: 999px; background: rgba(13, 17, 24, 0.85); color: var(--ui-text); font: 600 var(--ui-t-body)/1.3 var(--ui-font);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis; pointer-events: none; opacity: 0; transition: opacity 0.2s linear; }
.rw-pm-msg.rw-pm-msg-on { opacity: 1; }
.rw-pm-flash { position: absolute; inset: 0; background: #fff; opacity: 0; pointer-events: none; }
/* hidden: only SHOW stays, small and dim, for a clean look at the view */
.rw-pm.rw-pm-hidden .rw-pm-tr, .rw-pm.rw-pm-hidden .rw-pm-bl, .rw-pm.rw-pm-hidden .rw-pm-br, .rw-pm.rw-pm-hidden .rw-pm-exit, .rw-pm.rw-pm-hidden .rw-pm-photos { display: none; }
.rw-pm.rw-pm-hidden .rw-pm-hide { opacity: 0.55; }
@media (max-height: 300px) {
  .rw-pm-bl { padding: 0 12px; gap: 0; }
  .rw-pm-snap { min-height: 48px !important; }
  .rw-pm-msg { top: calc(var(--ui-st) + 60px); }
}
@media (prefers-reduced-motion: reduce) { .rw-pm-msg { transition: none; } }
`;

/**
 * h: { exit(), hide(on), filter(id), height(v), fov(v), hour(d), snap(), drag(dx, dy), pinch(ratio), photos() }.
 * Returns the panel's handle, or null without a document.
 */
export function createPhotoUi(doc, h) {
  if (!doc || !doc.body || !doc.createElement) return null;
  ensureUiTokens(doc);
  if (!doc.getElementById('rw-pm-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-pm-style';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const mk = (tag, cls, parent, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const button = (cls, parent, text, label, fn, role) => {
    const b = mk('button', 'rw-ui-btn' + (cls ? ' ' + cls : ''), parent, text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    if (role) b.dataset.role = role;
    b.addEventListener('click', fn);
    return b;
  };
  const root = mk('div', 'rw-pm', doc.body);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Photo mode');
  root.dataset.role = 'photo-mode';

  // The view under the panels: drag to turn, pinch (or the wheel) to move in and out.
  const drag = mk('div', 'rw-pm-drag', root);
  drag.dataset.role = 'pm-drag';
  const pts = new Map();
  let spread = 0;
  const gap = () => {
    if (pts.size < 2) return 0;
    const it = pts.values();
    const a = it.next().value, b = it.next().value;
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  drag.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { drag.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    spread = gap();
  });
  drag.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    if (pts.size >= 2) {
      p.x = e.clientX;
      p.y = e.clientY;
      const g = gap();
      if (spread > 10 && g > 10) h.pinch(g / spread);
      spread = g;
      return;
    }
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    h.drag(dx, dy);
  });
  const up = (e) => { pts.delete(e.pointerId); spread = gap(); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) drag.addEventListener(t, up);
  drag.addEventListener('wheel', (e) => { e.preventDefault(); h.pinch(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });

  const tl = mk('div', 'rw-pm-bar rw-pm-tl rw-ui-sheet', root);
  const exit = button('rw-pm-exit', tl, '', 'Leave photo mode', () => h.exit(), 'pm-exit');
  exit.innerHTML = uiIcon('close');
  exit.appendChild(mk('span', '', null, 'EXIT'));
  const hide = button('rw-pm-hide', tl, 'HIDE', 'Hide the photo controls', () => h.hide(!hidden), 'pm-hide');
  hide.setAttribute('aria-pressed', 'false');
  let hidden = false;
  // PHOTOS: the saved pictures (the Jobs panel's gallery, systems/phone.js). It leaves photo mode.
  if (h.photos) button('rw-pm-photos', tl, 'PHOTOS', 'Saved photos', () => h.photos(), 'pm-photos');

  const tr = mk('div', 'rw-pm-bar rw-pm-tr rw-ui-sheet', root);
  const seg = mk('div', 'rw-pm-seg', tr);
  seg.setAttribute('role', 'radiogroup');
  seg.setAttribute('aria-label', 'Look');
  const segBtns = [];
  for (const f of FILTERS) {
    const b = button('', seg, f.name, 'Look: ' + f.name, () => h.filter(f.id), 'pm-filter-' + f.id);
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(f.id === 'none'));
    b.dataset.filter = f.id;
    // The highlight moves on the press itself (QA 0.48.4: rapid taps showed the
    // new look before the highlight caught up); the click repeats it for keys.
    b.addEventListener('pointerdown', () => h.filter(f.id));
    segBtns.push(b);
  }

  const bl = mk('div', 'rw-pm-bar rw-pm-bl rw-ui-sheet', root);
  const slider = (name, role, min, max, step, fn) => {
    const row = mk('label', 'rw-pm-sl', bl);
    mk('span', '', row, name);
    const inp = mk('input', '', row);
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.dataset.role = role;
    inp.setAttribute('aria-label', name);
    inp.addEventListener('input', () => fn(+inp.value));
    return inp;
  };
  const heightIn = slider('Height', 'pm-height', ORBIT.heightMin, ORBIT.heightMax, 0.1, (v) => h.height(v));
  const fovIn = slider('FOV', 'pm-fov', ORBIT.fovMin, ORBIT.fovMax, 1, (v) => h.fov(v));
  fovIn.setAttribute('aria-label', 'Field of view');

  const br = mk('div', 'rw-pm-bar rw-pm-br', root);
  const time = mk('div', 'rw-pm-row rw-pm-time rw-ui-sheet', br);
  const minus = button('', time, '', 'One hour earlier', () => h.hour(-1), 'pm-earlier');
  minus.innerHTML = uiIcon('minus');
  const clock = mk('span', 'rw-pm-clock', time, '');
  clock.dataset.role = 'pm-clock';
  const plus = button('', time, '', 'One hour later', () => h.hour(1), 'pm-later');
  plus.innerHTML = uiIcon('plus');
  const row = mk('div', 'rw-pm-row', br);
  // SAVE (the gallery in the app, downloads in a browser) and SHARE (the share sheet) side by side, from the first frame:
  // either one takes the photo first when there is none yet (0.48.0). Files made here; the player picks where they go.
  const save = button('rw-pm-save', row, '', 'Save the photo', () => { if (h.save) h.save(); }, 'pm-save');
  save.innerHTML = uiIcon('download');
  save.appendChild(mk('span', '', null, 'SAVE'));
  const share = button('rw-pm-share', row, '', 'Share the photo', () => { if (h.share) h.share(); }, 'pm-share');
  share.innerHTML = uiIcon('share');
  share.appendChild(mk('span', '', null, 'SHARE'));
  if (h.canShare === false) share.style.display = 'none';
  const snap = button('rw-ui-primary rw-pm-snap', row, 'SNAP', 'Take the photo and save it as a PNG file', () => h.snap(), 'pm-snap');
  snap.style.flex = '1 1 auto';

  const msg = mk('div', 'rw-pm-msg', root);
  msg.setAttribute('aria-live', 'polite');
  msg.dataset.role = 'pm-msg';
  const flashEl = mk('div', 'rw-pm-flash', root);

  // The live look: an SVG color matrix the game canvas is drawn through (no request, inline).
  let svg = doc.getElementById(PM_FILTER_ID + '-svg');
  if (!svg) {
    svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.id = PM_FILTER_ID + '-svg';
    svg.setAttribute('width', '0');
    svg.setAttribute('height', '0');
    svg.setAttribute('aria-hidden', 'true');
    svg.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden';
    svg.innerHTML = '<filter id="' + PM_FILTER_ID + '" color-interpolation-filters="sRGB"><feColorMatrix type="matrix" values=""/></filter>';
    doc.body.appendChild(svg);
  }
  const fcm = svg.querySelector('feColorMatrix');
  let msgTimer = 0, shownClock = '';

  return {
    root,
    show(on) {
      root.classList.toggle('rw-pm-on', !!on);
      if (!on) { pts.clear(); this.setHidden(false); }
    },
    setHidden(on) {
      hidden = !!on;
      root.classList.toggle('rw-pm-hidden', hidden);
      hide.textContent = hidden ? 'SHOW' : 'HIDE';
      hide.setAttribute('aria-pressed', String(hidden));
      hide.setAttribute('aria-label', hidden ? 'Show the photo controls' : 'Hide the photo controls');
    },
    setFilter(id, matrix) {
      for (const b of segBtns) b.setAttribute('aria-checked', String(b.dataset.filter === id));
      if (fcm && matrix) fcm.setAttribute('values', matrixText(matrix));
    },
    filterCss: () => 'url(#' + PM_FILTER_ID + ')',
    // The narrowest field of view the FOV slider reaches (the zoom reward lowers it).
    setFovMin(min) { fovIn.min = String(min); },
    setSliders(height, fov) {
      heightIn.value = String(height);
      fovIn.value = String(fov);
    },
    setClock(text) {
      if (text === shownClock) return;
      shownClock = text;
      clock.textContent = text;
    },
    say(text, seconds = 3) {
      msg.textContent = text;
      msg.classList.add('rw-pm-msg-on');
      clearTimeout(msgTimer);
      msgTimer = setTimeout(() => msg.classList.remove('rw-pm-msg-on'), seconds * 1000);
    },
    flash() {
      if (flashEl.animate) flashEl.animate([{ opacity: 0.7 }, { opacity: 0 }], { duration: 180, easing: 'ease-out' });
    },
  };
}

// The small camera on the minimal HUD: a 48 px target with a 36 px dim circle
// (the look of the MARK flag, ui/feedback.js), under MARK in the top left.
// The station strip (ui/radiostrip.js) sits left of it, on the same row.
// It lives in the HUD root, after the touch layer, so it hides with the
// controls, in Full (the fan stays open there), while the fan is open and
// while the minimap is grown. Short screens (300 px high or less) put it in
// the top row between the speed readout and the top center stack.
const CAM_CSS = `
.rw-snapcam {
  position: absolute; left: calc(var(--rw-sl, 0px) + 150px); top: calc(var(--rw-st, 0px) + 120px); width: 48px; height: 48px; padding: 0; border: 0;
  background: transparent; color: #f4f6f9; pointer-events: auto; cursor: pointer; display: flex; align-items: center; justify-content: center;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.rw-snapcam i {
  display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%;
  background: rgba(13, 17, 24, 0.72); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22); opacity: 0.75;
}
.rw-snapcam:active i { opacity: 1; background: rgba(255, 138, 43, 0.9); }
.rw-snapcam svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.rw-touch.rw-lefty ~ .rw-hud .rw-snapcam { left: calc(var(--rw-sl, 0px) + 96px); top: calc(var(--rw-st, 0px) + 144px); }
.rw-touch.rw-hidden ~ .rw-hud .rw-snapcam, .rw-touch.rw-full ~ .rw-hud .rw-snapcam, .rw-touch.rw-fan-open ~ .rw-hud .rw-snapcam,
.rw-hud.rw-mapbig .rw-snapcam, .rw-snapcam[hidden] { display: none; }
@media (max-height: 300px) {
  .rw-snapcam, .rw-touch.rw-lefty ~ .rw-hud .rw-snapcam { left: calc(var(--rw-sl, 0px) + 176px); top: calc(var(--rw-st, 0px) + 8px); }
}
`;
const CAM_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>';

/** The HUD camera button in `hud` (the .rw-hud element); onTap opens photo mode. Null without one. */
export function createPhotoButton(doc, hud, onTap) {
  if (!doc || !hud || !doc.createElement) return null;
  if (!doc.getElementById('rw-snapcam-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-snapcam-style';
    st.textContent = CAM_CSS;
    doc.head.appendChild(st);
  }
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'rw-snapcam';
  b.tabIndex = -1;
  b.dataset.role = 'photo-hud';
  b.setAttribute('aria-label', 'Photo mode');
  b.innerHTML = '<i>' + CAM_ICON + '</i>';
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
  b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
  hud.appendChild(b);
  return b;
}
