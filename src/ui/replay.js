// The replay's panel (systems/replay.js): one bar at the bottom center,
// PAUSE or PLAY, SLOW (0.25x), SHARE, SAVE and EXIT, with the shot's name
// and a thin progress line over it. SHARE and SAVE are there from the first
// frame (0.48.0): the clip records as the replay plays, a tap while it
// records waits for the file (its button shows the progress) and then goes
// on by itself. SHARE is left out where nothing can share a file. Every
// target 44 px or more, the shared tokens of src/ui/tokens.js, nothing
// scrolls. Built once; null without a document.
import { ensureUiTokens, uiIcon } from './tokens.js';

const CSS = `
.rw-rp { position: fixed; inset: 0; z-index: 40; display: none; pointer-events: none; }
.rw-rp.rw-rp-on { display: block; }
.rw-rp-bar { position: absolute; left: 50%; bottom: calc(var(--ui-sb) + 8px); transform: translateX(-50%); pointer-events: auto;
  display: flex; align-items: center; gap: var(--ui-s2); padding: 4px; border-radius: var(--ui-r-card); max-width: calc(100% - 16px); }
.rw-rp-bar .rw-ui-btn { min-height: 48px; }
.rw-rp-bar .rw-ui-btn[aria-pressed="true"] { background: var(--ui-accent-soft); color: var(--ui-accent-hi); box-shadow: inset 0 0 0 1px var(--ui-accent); }
.rw-rp-out { position: relative; overflow: hidden; }
.rw-rp-out i { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: currentColor; transform-origin: left; transform: scaleX(0); opacity: 0; }
.rw-rp-out[data-state="rec"] i { opacity: 0.45; }
.rw-rp-out[data-state="wait"] i { opacity: 0.9; height: 3px; }
.rw-rp-out[data-state="wait"] { box-shadow: inset 0 0 0 1px var(--ui-accent-hi); }
.rw-rp-share[data-state="ready"] { animation: rw-rp-ready 1.2s ease-in-out 3; }
@keyframes rw-rp-ready { 50% { box-shadow: 0 0 0 1px var(--ui-accent-hi), 0 0 18px rgba(255, 166, 92, 0.6); } }
@media (prefers-reduced-motion: reduce) { .rw-rp-share[data-state="ready"] { animation: none; } }
.rw-rp-info { min-width: 0; padding: 0 var(--ui-s2); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.rw-rp-info b { font-size: var(--ui-t-body); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-rp-track { width: 120px; height: 4px; border-radius: 2px; background: var(--ui-raise-3); overflow: hidden; }
.rw-rp-track i { display: block; height: 100%; background: var(--ui-accent); transform-origin: left; transform: scaleX(0); }
.rw-rp-tag { position: absolute; left: calc(var(--ui-sl) + 12px); top: calc(var(--ui-st) + 12px); padding: 4px 12px 4px 22px; border-radius: 6px;
  background: rgba(14, 8, 28, 0.6); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14); color: #fff; font: 600 var(--ui-t-label)/16px var(--ui-font); letter-spacing: 0.18em; }
.rw-rp-msg { position: absolute; left: 50%; top: calc(var(--ui-st) + 12px); transform: translateX(-50%); max-width: calc(100% - var(--ui-sl) - var(--ui-sr) - 260px); padding: 6px 14px; border-radius: 6px;
  background: rgba(14, 8, 28, 0.78); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.18); color: #fff; font: 600 var(--ui-t-label)/18px var(--ui-font); text-align: center; }
.rw-rp-msg[hidden] { display: none; }
@media (max-width: 640px) { .rw-rp-msg { left: auto; right: calc(var(--ui-sr) + 12px); transform: none; max-width: calc(100% - var(--ui-sl) - var(--ui-sr) - 170px); } }
.rw-rp-tag::before { content: ""; position: absolute; left: 10px; top: 50%; width: 6px; height: 6px; margin-top: -3px; border-radius: 50%; background: #FF5E5B; box-shadow: 0 0 6px #FF5E5B; }
@media (max-width: 760px) { .rw-rp-track { width: 64px; } .rw-rp-bar .rw-ui-btn { padding: 0 12px; } }
@media (max-width: 640px) { .rw-rp-bar { gap: 4px; } .rw-rp-bar .rw-ui-btn { padding: 0 10px; min-width: 44px; } .rw-rp-exit span, .rw-rp-info { display: none; } }
`;

/** h: { pause(), slow(), exit(), share(), save() }. opts.canShare: show SHARE (the app, or a share sheet for files). */
export function createReplayUi(doc, h, opts = {}) {
  if (!doc || !doc.body || !doc.createElement) return null;
  ensureUiTokens(doc);
  if (!doc.getElementById('rw-rp-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-rp-style';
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
  const button = (parent, text, label, fn, role) => {
    const b = mk('button', 'rw-ui-btn', parent, text);
    b.type = 'button';
    b.setAttribute('aria-label', label);
    b.dataset.role = role;
    b.addEventListener('click', fn);
    return b;
  };
  const root = mk('div', 'rw-rp', doc.body);
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Replay');
  root.dataset.role = 'replay-panel';
  const tag = mk('div', 'rw-rp-tag', root, 'REPLAY');
  tag.dataset.role = 'rp-tag';
  // The replay hides the game's HUD, its toasts too: the clip's word (making,
  // saved, could not) shows here (outside QA 0.48.6: SAVE gave no word).
  const msg = mk('div', 'rw-rp-msg', root, '');
  msg.dataset.role = 'rp-msg';
  msg.setAttribute('role', 'status');
  msg.setAttribute('aria-live', 'polite');
  msg.hidden = true;
  let msgTimer = 0;
  const bar = mk('div', 'rw-rp-bar rw-ui-sheet', root);
  const pause = button(bar, 'PAUSE', 'Pause the replay', () => h.pause(), 'rp-pause');
  const slow = button(bar, '0.25x', 'Slow motion, a quarter speed', () => h.slow(), 'rp-slow');
  slow.setAttribute('aria-pressed', 'false');
  const info = mk('div', 'rw-rp-info', bar);
  const shot = mk('b', '', info, '');
  shot.dataset.role = 'rp-shot';
  const fill = mk('i', '', mk('div', 'rw-rp-track', info));
  // SHARE (the phone's share sheet) and SAVE (gallery or downloads) side by side, each with a progress line while the clip records.
  const outBtn = (word, icon, label, fn, role, primary) => {
    const b = button(bar, '', label, fn, role);
    b.classList.add('rw-rp-out');
    if (primary) b.classList.add('rw-ui-primary', 'rw-rp-share');
    b.innerHTML = uiIcon(icon);
    b.appendChild(mk('span', '', null, word));
    b.dataset.state = 'idle';
    return { b, fill: mk('i', '', b), label };
  };
  const outs = [];
  const share = opts.canShare !== false ? outBtn('SHARE', 'share', 'Share this replay as a video', () => { if (h.share) h.share(); }, 'rp-share', true) : null;
  if (share) { share.act = 'share'; outs.push(share); }
  const save = outBtn('SAVE', 'download', 'Save this replay as a video', () => { if (h.save) h.save(); }, 'rp-save', !share);
  save.act = 'save';
  outs.push(save);
  const exit = button(bar, '', 'Leave the replay', () => h.exit(), 'rp-exit');
  exit.classList.add('rw-rp-exit');
  exit.innerHTML = uiIcon('close');
  exit.appendChild(mk('span', '', null, 'EXIT'));
  const TAG = { idle: 'REPLAY', rec: 'REPLAY · REC', ready: 'CLIP READY' };
  let clipState = 'idle', clipPending = '', clipK = 0;
  let shown = '', paused = null, slowOn = null, lastK = -1;
  return {
    root,
    show(on) { root.classList.toggle('rw-rp-on', !!on); },
    /**
     * The clip: 'idle', 'rec' (`k` 0 to 1 done; -1 keeps the last) or 'ready'.
     * `waiting` ('share' or 'save') marks the button whose tap waits for the file.
     */
    setClip(state, k = 0, waiting = '') {
      if (state !== clipState || waiting !== clipPending) {
        clipState = state;
        clipPending = waiting;
        tag.textContent = TAG[state] || TAG.idle;
        for (const o of outs) {
          const s = state === 'rec' && waiting === o.act ? 'wait' : state;
          o.b.dataset.state = s;
          o.b.setAttribute('aria-label', s === 'wait' ? 'Making the video, it goes out when ready' : o.label);
        }
      }
      if (k < 0) return;
      const q = state === 'rec' ? Math.round(Math.min(1, Math.max(0, k)) * 50) / 50 : 0;
      if (q !== clipK) {
        clipK = q;
        for (const o of outs) o.fill.style.transform = 'scaleX(' + q + ')';
      }
    },
    /** A line of news over the replay for `seconds` (0 or less: until the next). */
    say(text, seconds = 3) {
      msg.textContent = text || '';
      msg.hidden = !text;
      if (msgTimer) clearTimeout(msgTimer);
      msgTimer = 0;
      if (text && seconds > 0) msgTimer = setTimeout(() => { msg.hidden = true; msgTimer = 0; }, seconds * 1000);
    },
    get message() { return msg.hidden ? '' : msg.textContent; },
    /** The words on the clip buttons, in order (tests and shots). */
    get clipWords() { return outs.map((o) => o.b.textContent); },
    // Only what changed is written (no per-frame work otherwise).
    set(shotName, k, isPaused, isSlow) {
      if (shotName !== shown) { shown = shotName; shot.textContent = shotName; }
      if (isPaused !== paused) {
        paused = isPaused;
        pause.textContent = isPaused ? 'PLAY' : 'PAUSE';
        pause.setAttribute('aria-label', isPaused ? 'Play the replay' : 'Pause the replay');
      }
      if (isSlow !== slowOn) { slowOn = isSlow; slow.setAttribute('aria-pressed', String(isSlow)); }
      const q = Math.round(k * 200) / 200;
      if (q !== lastK) { lastK = q; fill.style.transform = 'scaleX(' + q + ')'; }
    },
  };
}
