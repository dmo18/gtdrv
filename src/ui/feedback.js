// SEND FEEDBACK: the pause menu's card that turns the flight recorder
// (core/flightrec.js, fed by core/flightprobe.js) into a text report the
// player copies and pastes into a chat, and the small MARK button on the
// driving screen that tags a glitch the moment it is seen. Nothing leaves
// the phone from here: no network, the report is only put on the clipboard.
import { ensureUiTokens } from './tokens.js';

const STYLE_ID = 'rw-feedback-style';
const CSS = `
.rw-fb { display: flex; flex-direction: column; gap: var(--ui-s2); padding-top: var(--ui-s2); font-size: var(--ui-t-body); }
.rw-fb p { margin: 0; font-size: var(--ui-t-body); line-height: 1.35; color: var(--ui-dim); }
.rw-fb-row { display: flex; align-items: center; gap: var(--ui-s2); flex-wrap: wrap; }
.rw-fb-row .rw-ui-btn { flex: 1 1 0; min-height: var(--ui-hit); white-space: nowrap; }
.rw-fb-status { min-height: 22px; font-size: var(--ui-t-body); font-weight: 700; color: var(--ui-good); }
.rw-fb-status[data-bad="true"] { color: var(--ui-warn); }
.rw-fb-text {
  display: block; width: 100%; height: 132px; margin: 0; padding: var(--ui-s2) var(--ui-s3); border: 0; border-radius: var(--ui-r-small); resize: none;
  background: rgba(0, 0, 0, 0.35); box-shadow: inset 0 0 0 1px var(--ui-line); color: var(--ui-text);
  font: 500 16px/1.3 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow: auto;
  -webkit-user-select: text; user-select: text; touch-action: pan-x pan-y;
}
.rw-mark {
  position: absolute; left: calc(var(--rw-sl) + 96px); top: calc(var(--rw-st) + 56px); width: 48px; height: 48px; padding: 0; border: 0;
  background: transparent; color: var(--rw-text); pointer-events: auto; cursor: pointer; display: flex; align-items: center; justify-content: center;
}
.rw-mark i {
  display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%;
  background: var(--rw-panel); box-shadow: inset 0 0 0 1px var(--rw-panel-edge); opacity: 0.6; transition: opacity 0.2s, background-color 0.2s;
}
.rw-mark svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.rw-mark[data-hit="true"] i { opacity: 1; background: rgba(255, 138, 43, 0.9); }
.rw-mark[hidden] { display: none; }
.rw-touch.rw-lefty .rw-mark { top: calc(var(--rw-st) + 88px); }
`;
const FLAG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/></svg>';
const OFF_KEY = 'hint_markoff'; // a flag kept with the other first-run flags (progress.medals)

function styles(doc) {
  ensureUiTokens(doc);
  if (doc.getElementById(STYLE_ID)) return;
  const st = doc.createElement('style');
  st.id = STYLE_ID;
  st.textContent = CSS;
  doc.head.appendChild(st);
}
const el = (doc, tag, cls, text) => {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};

export const markShown = (game) => !(game.progress && game.progress.medals && game.progress.medals[OFF_KEY] === 'bronze');

/** What only the page knows, for the report's first lines. */
export function pageEnv(version) {
  const w = typeof window !== 'undefined' ? window : null;
  return {
    version: String(version || '').replace(/^v/, '') || 'dev',
    width: w ? w.innerWidth : 0,
    height: w ? w.innerHeight : 0,
    dpr: w ? Math.round((w.devicePixelRatio || 1) * 100) / 100 : 1,
    ua: typeof navigator !== 'undefined' ? String(navigator.userAgent || '').slice(0, 160) : '',
  };
}

/** Puts text on the clipboard. Resolves true when it worked (the fallback selects a text box and copies it). */
export function copyText(text, box) {
  const fallback = () => {
    try {
      if (!box) return false;
      box.focus();
      box.select();
      box.setSelectionRange(0, box.value.length);
      return typeof document.execCommand === 'function' && document.execCommand('copy') === true;
    } catch {
      return false;
    }
  };
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(() => true, fallback);
    }
  } catch {
    /* fall through to the text box */
  }
  return Promise.resolve(fallback());
}

/** The MARK button on the driving screen (inside the touch layer, so it hides with the controls). */
export function createMarkButton(root, game) {
  const doc = root.ownerDocument || document;
  styles(doc);
  const layer = root.querySelector('.rw-touch') || root;
  const b = el(doc, 'button', 'rw-mark');
  b.type = 'button';
  b.tabIndex = -1;
  b.setAttribute('aria-label', 'Mark a glitch now');
  b.innerHTML = '<i>' + FLAG + '</i>';
  let timer = 0;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (game.flight) game.flight.mark();
    b.dataset.hit = 'true';
    clearTimeout(timer);
    timer = setTimeout(() => { b.dataset.hit = 'false'; }, 700);
    if (game.hud && game.hud.toast) game.hud.toast('Glitch marked. Pause, then Send feedback.', 2, 'info');
  });
  layer.appendChild(b);
  const api = {
    el: b,
    refresh() {
      b.hidden = !markShown(game);
    },
  };
  api.refresh();
  return api;
}

/** Fills the pause menu's Send feedback page. o: { version, mark (the button's api), rerender() }. */
export function renderFeedback(body, game, o = {}) {
  const doc = body.ownerDocument || document;
  styles(doc);
  const box = el(doc, 'div', 'rw-fb');
  box.dataset.role = 'feedback';
  box.appendChild(el(doc, 'p', '', 'This is a log of the last 20 seconds you played: frame times, where the car was, jumps and slow frames. Tap Copy report, then paste it into the chat. Nothing is sent anywhere.'));
  const text = game.flight ? game.flight.report(pageEnv(o.version)) : 'The recorder is not running.';
  const row = el(doc, 'div', 'rw-fb-row');
  const copy = el(doc, 'button', 'rw-ui-btn rw-ui-primary', 'Copy report');
  copy.type = 'button';
  copy.dataset.role = 'feedback-copy';
  const status = el(doc, 'div', 'rw-fb-status');
  status.setAttribute('role', 'status');
  status.dataset.role = 'feedback-status';
  const area = el(doc, 'textarea', 'rw-fb-text');
  area.readOnly = true;
  area.value = text;
  area.setAttribute('aria-label', 'The report text');
  area.dataset.role = 'feedback-text';
  copy.addEventListener('click', () => {
    Promise.resolve(copyText(text, area)).then((ok) => {
      status.dataset.bad = String(!ok);
      status.textContent = ok ? 'Copied. Paste it into the chat.' : 'Could not copy. Press and hold the text below, Select all, Copy.';
    });
  });
  const shown = markShown(game);
  const toggle = el(doc, 'button', 'rw-ui-btn', shown ? 'Mark button: On' : 'Mark button: Off');
  toggle.type = 'button';
  toggle.dataset.role = 'feedback-mark';
  toggle.setAttribute('role', 'switch');
  toggle.setAttribute('aria-checked', String(shown));
  toggle.setAttribute('aria-label', 'Mark button while driving');
  toggle.addEventListener('click', () => {
    const m = game.progress.medals;
    if (shown) m[OFF_KEY] = 'bronze';
    else delete m[OFF_KEY];
    if (o.mark) o.mark.refresh();
    if (game.events) game.events.emit('progress');
    else if (o.rerender) o.rerender();
  });
  row.append(copy, toggle);
  box.append(row, status);
  box.appendChild(el(doc, 'p', '', 'While you play, tap the small flag under the speed readout the moment something glitches. The report then shows what happened just before each flag.'));
  box.appendChild(area);
  body.appendChild(box);
}
