// One local report per run. Sharing and downloads require a player action.
import { reportZip } from '../core/reportzip.js';
import { createFlagShots } from './flagshots.js';
import { createFileOut } from './fileout.js';
import { ensureUiTokens } from './tokens.js';

const STYLE_ID = 'rw-feedback-style';
const CSS = `
.rw-fb { display: flex; flex-direction: column; gap: var(--ui-s2); padding-top: var(--ui-s2); font-size: var(--ui-t-body); }
.rw-fb p { margin: 0; font-size: var(--ui-t-body); line-height: 1.35; color: var(--ui-dim); }
.rw-fb-row { display: flex; align-items: center; gap: var(--ui-s2); flex-wrap: wrap; }
.rw-fb-row .rw-ui-btn { flex: 1 1 0; min-height: var(--ui-hit); white-space: nowrap; }
.rw-fb details { margin-bottom: var(--ui-s2); }
.rw-fb summary { cursor: pointer; color: var(--ui-good); padding: 6px 0; }
.rw-fb img { display: block; max-width: 100%; max-height: 52vh; border-radius: 8px; }
.rw-fb-note { display: grid; gap: 4px; color: var(--ui-text); }
.rw-fb-note input { font: inherit; font-size: 16px; min-width: 0; padding: 8px; color: var(--ui-text); background: rgba(0,0,0,.4); border: 1px solid var(--ui-line); border-radius: 8px; user-select: text; -webkit-user-select: text; }
.rw-fb-status { min-height: 22px; font-size: var(--ui-t-body); font-weight: 700; color: var(--ui-good); }
.rw-fb-status[data-bad="true"] { color: var(--ui-warn); }
.rw-fb-text {
  display: block; width: 100%; height: 132px; margin: 0; padding: var(--ui-s2) var(--ui-s3); border: 0; border-radius: var(--ui-r-small); resize: none;
  background: rgba(0, 0, 0, 0.35); box-shadow: inset 0 0 0 1px var(--ui-line); color: var(--ui-text);
  font: 500 16px/1.3 ui-monospace, Menlo, Consolas, monospace; white-space: pre; overflow: auto;
  -webkit-user-select: text; user-select: text; touch-action: pan-x pan-y;
}
.rw-mark {
  position: absolute; left: calc(var(--rw-sl) + 212px); top: calc(var(--rw-st) + 114px); width: 48px; height: 48px; padding: 0; border: 0;
  background: transparent; color: var(--rw-text); pointer-events: auto; cursor: pointer; display: flex; align-items: center; justify-content: center;
}
/* Beside the photo button, on its row: the column right of the minimap holds the speed, health, boost bar
   and clock, which grow with the HUD mode and Hard (hud-sweep: the flag sat on the boost bar, the clock and
   the health meter there), and under the minimap sit the street name and, left-handed, BOOST. */
.rw-mark i {
  display: flex; align-items: center; justify-content: center; width: 36px; height: 36px; border-radius: 50%;
  background: var(--rw-panel); box-shadow: inset 0 0 0 1px var(--rw-panel-edge); opacity: 0.6; transition: opacity 0.2s, background-color 0.2s;
}
.rw-mark svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.rw-mark[data-hit="true"] i { opacity: 1; background: rgba(255, 138, 43, 0.9); }
.rw-mark[hidden] { display: none; }
.rw-touch.rw-lefty .rw-mark { left: calc(var(--rw-sl) + 158px); top: calc(var(--rw-st) + 144px); }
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
    cpu: cpuNote(),
  };
}

/**
 * How fast this browser runs plain JavaScript, for the report: a fixed piece
 * of arithmetic, best of five. About 1 to 2 ms where the browser compiles
 * the game's code; ten times that where it only interprets it (a browser
 * security mode that switches the compiler off: owner reports 0.58.108, own
 * work of a frame matched a lab browser run with the compiler off). Not used
 * by any game logic.
 */
export function speedTestMs(now = () => performance.now()) {
  const a = new Float64Array(4096);
  let best = Infinity, s = 0;
  for (let r = 0; r < 5; r++) {
    const t = now();
    for (let k = 0; k < 60; k++) for (let i = 0; i < 4096; i++) { a[i] = a[i] * 0.5 + Math.sqrt(i + k) + s * 1e-9; s += a[i]; }
    best = Math.min(best, now() - t);
  }
  return best;
}
export const SLOW_CODE_MS = 8;

// The same loop as speedTestMs in WebAssembly (135 bytes, written by hand:
// one function, one page of memory, the result equal to the JavaScript
// loop's to the last bit). WebAssembly is compiled even where a browser's
// security mode runs JavaScript uncompiled, so the pair tells the two cases
// apart on any phone: a slow processor is slow in both, uncompiled
// JavaScript is many times slower than its WebAssembly twin (lab, Chromium
// with the optimizer off: 18.6 ms against 0.9; with it on 1.3 against 0.9).
const SPEED_WASM = [0,97,115,109,1,0,0,0,1,5,1,96,0,1,124,3,2,1,0,5,3,1,0,1,7,5,1,1,114,0,0,10,102,1,100,2,3,127,2,124,3,64,65,0,33,1,3,64,32,1,65,3,116,33,2,32,2,32,2,43,3,0,68,0,0,0,0,0,0,224,63,162,32,1,32,0,106,184,159,160,32,3,68,149,214,38,232,11,46,17,62,162,160,34,4,57,3,0,32,3,32,4,160,33,3,32,1,65,1,106,34,1,65,128,32,73,13,0,11,32,0,65,1,106,34,0,65,60,73,13,0,11,32,3,11];
/** Best of five runs of the WebAssembly twin (ms); -1 when it cannot be compiled here (no WebAssembly, or blocked). */
export function wasmSpeedTestMs(now = () => performance.now()) {
  try {
    const run = new WebAssembly.Instance(new WebAssembly.Module(new Uint8Array(SPEED_WASM))).exports.r;
    let best = Infinity;
    for (let r = 0; r < 5; r++) {
      const t = now();
      run();
      best = Math.min(best, now() - t);
    }
    return best;
  } catch {
    return -1;
  }
}

function cpuNote() {
  if (typeof navigator === 'undefined' || typeof performance === 'undefined') return '';
  const ms = speedTestMs();
  const parts = [`speed test ${ms.toFixed(1)} ms`];
  if (navigator.hardwareConcurrency) parts.push(`${navigator.hardwareConcurrency} cores`);
  if (navigator.deviceMemory) parts.push(`${navigator.deviceMemory} GB`);
  if (typeof WebAssembly === 'undefined') parts.push('no WebAssembly');
  else {
    const w = wasmSpeedTestMs();
    parts.push(w < 0 ? 'WebAssembly blocked' : `in WebAssembly ${w.toFixed(1)} ms`);
  }
  if (ms > SLOW_CODE_MS) parts.push('SLOW CODE: the browser is not compiling JavaScript (a security mode, or a very slow device)');
  return parts.join(', ');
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
  const shots = createFlagShots(game, doc);
  let timer = 0;
  b.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    const flag = game.flight?.mark();
    if (!flag) return;
    shots.request(flag);
    b.dataset.hit = 'true';
    clearTimeout(timer);
    timer = setTimeout(() => { b.dataset.hit = 'false'; }, 700);
    if (game.hud && game.hud.toast) game.hud.toast('Flag ' + flag.id + ' saved. Pause > Report', 1.4, 'info');
  });
  layer.appendChild(b);
  const api = {
    el: b, shots,
    refresh() {
      b.hidden = !markShown(game);
    },
  };
  api.refresh();
  return api;
}

/**
 * The status line after Save ZIP: [text, bad]. `r` is fileout's save() result,
 * `app` whether the tap was made in the Android app. In the app 'downloads'
 * means the file was written (the plugin said so); in a browser it means only
 * that the download was started, so the line does not say "saved".
 */
export function saveLine(r, app, filename, canShare = false) {
  if (r === 'downloads') return app ? ['Saved to Downloads/Palmjacked: ' + filename, false] : ['Download started: ' + filename, false];
  if (r === 'gallery') return ['Saved on this phone: ' + filename, false];
  if (r === 'opened') return ['Pick where to save or send the ZIP.', false];
  return ['Could not save the ZIP. Use ' + (canShare ? 'Share ZIP or ' : '') + 'Copy text.', true];
}

/** The status line after Share ZIP: [text, bad]. A share sheet that opened is never called a share. */
export function shareLine(r) {
  if (r === 'shared') return ['Report shared.', false];
  if (r === 'opened') return ['Pick an app to send the ZIP.', false];
  if (r === 'closed' || r === 'busy') return ['', false];
  if (r === 'needtap') return ['Tap Share ZIP once more.', false];
  return ['Sharing unavailable. Use Save ZIP.', true];
}

/** Pause > Report. Reopening, copying and exporting never clear the flags. */
export function renderFeedback(body, game, o = {}) {
  const doc = body.ownerDocument || document;
  styles(doc);
  const box = el(doc, 'div', 'rw-fb');
  box.dataset.role = 'feedback';
  const flags = game.flight?.flags || [];
  const shots = o.mark?.shots;
  const pictures = shots?.pictures || new Map();
  const env = pageEnv(o.version);
  const summary = el(doc, 'p', '', 'Preparing report...');
  box.append(summary, el(doc, 'p', '', 'Includes game images, map positions, browser details and performance. Attach the ZIP to chat before quitting or switching maps. Nothing is sent automatically.'));
  const row = el(doc, 'div', 'rw-fb-row');
  function action(label, role, primary = false) {
    const button = el(doc, 'button', 'rw-ui-btn' + (primary ? ' rw-ui-primary' : ''), label);
    button.type = 'button';
    button.dataset.role = 'feedback-' + role;
    return button;
  }
  const save = action('Save ZIP', 'save', true);
  const share = action('Share ZIP', 'share');
  const copy = action('Copy text', 'copy');
  const status = el(doc, 'div', 'rw-fb-status');
  status.setAttribute('role', 'status');
  status.dataset.role = 'feedback-status';
  const area = el(doc, 'textarea', 'rw-fb-text');
  area.readOnly = true;
  area.setAttribute('aria-label', 'The report text');
  area.dataset.role = 'feedback-text';
  const update = () => { area.value = game.flight?.report(env) || 'No frame data.'; };
  const message = (value, bad = false) => {
    status.dataset.bad = String(bad);
    status.textContent = value;
  };
  // A plain name: the app's file plugin takes letters, digits, dot, dash and underscore only.
  const filename = ('Palmjacked-' + env.version + '-' + Date.now()).replace(/[^A-Za-z0-9._-]/g, '-') + '.zip';
  const files = game.fileOut || (game.fileOut = createFileOut(typeof window !== 'undefined' ? window : null));
  const archive = () => new File([reportZip(area.value, flags, pictures)], filename, { type: 'application/zip' });
  // Where the ZIP goes is ui/fileout.js: the Android app cannot download from a
  // link (the tap did nothing and the old line still said "Check Downloads"), so
  // there the app's own file plugin writes Download/Palmjacked or opens the share
  // sheet. Each line below says only what is known to have happened.
  let busy = false;
  const once = async (work) => {
    if (busy) return;
    busy = true;
    try { await work(); } catch { message('Could not make the ZIP. Use Copy text.', true); } finally { busy = false; }
  };
  save.addEventListener('click', () => once(async () => {
    const app = files.isApp;
    if (app) message('Saving...');
    message(...saveLine(await files.save(archive()), app, filename, files.canShare));
  }));
  share.addEventListener('click', () => once(async () => {
    message(...shareLine(await files.share(archive(), { title: 'Palmjacked report', text: '' })));
  }));
  copy.addEventListener('click', async () => {
    const ok = await copyText(area.value, area);
    message(ok ? 'Text copied without pictures.' : 'Select and copy the report text below.', !ok);
  });
  row.appendChild(save);
  if (files.canShare && typeof File !== 'undefined') row.appendChild(share);
  row.appendChild(copy);
  box.append(row, status);
  const shown = markShown(game);
  const toggle = action(shown ? 'Flag button: On' : 'Flag button: Off', 'mark');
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
  const notes = el(doc, 'div', 'rw-fb');
  box.append(notes, toggle, area);
  body.appendChild(box);
  const ready = () => {
    update();
    summary.textContent = flags.length + (flags.length === 1 ? ' flag' : ' flags') + ' • ' +
      pictures.size + (pictures.size === 1 ? ' screenshot' : ' screenshots') + ' • ' +
      Math.round((game.flight?.rec?.total?.ms || 0) / 1000) + 's played';
    if (pictures.size < flags.length) message('Some flags have data only. See details below.', true);
    if (!flags.length) notes.appendChild(el(doc, 'p', '', 'Tap the flag while driving to include a screenshot and details from that moment.'));
    for (const f of flags) {
      const label = el(doc, 'label', 'rw-fb-note', '#' + f.id + ' • ' + (f.playedMs / 1000).toFixed(1) + 's • ' + f.mph + ' mph • ' + f.image);
      const input = el(doc, 'input');
      input.maxLength = 180;
      input.placeholder = 'What went wrong? (optional)';
      input.value = f.note;
      input.addEventListener('input', () => { f.note = input.value; update(); });
      label.appendChild(input);
      notes.appendChild(label);
      if (pictures.has(f.id)) {
        const preview = el(doc, 'details');
        preview.appendChild(el(doc, 'summary', '', 'View screenshot #' + f.id));
        preview.addEventListener('toggle', () => {
          if (!preview.open) { preview.querySelector('img')?.remove(); return; }
          const img = el(doc, 'img');
          img.alt = 'Game at flag ' + f.id;
          const url = URL.createObjectURL(new Blob([pictures.get(f.id)], { type: 'image/jpeg' }));
          img.onload = img.onerror = () => URL.revokeObjectURL(url);
          img.src = url;
          preview.appendChild(img);
        });
        notes.appendChild(preview);
      }
    }
    save.disabled = share.disabled = copy.disabled = false;
  };
  save.disabled = share.disabled = copy.disabled = true;
  if (shots) shots.ready().then(ready);
  else ready();
}
