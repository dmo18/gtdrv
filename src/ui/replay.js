// The replay's panel (systems/replay.js): one bar at the bottom center,
// PAUSE or PLAY, SLOW (0.25x), SHARE and EXIT, with the shot's name and a
// thin progress line over it. SHARE always reads SHARE (SAVE where the phone
// has no share sheet): the first tap records the clip, the second sends it. Every target 48 px or more, the shared tokens of
// src/ui/tokens.js, nothing scrolls. Built once; null without a document.
import { ensureUiTokens, uiIcon } from './tokens.js';
import { hasShareSheet } from '../core/share.js';

const CSS = `
.rw-rp { position: fixed; inset: 0; z-index: 40; display: none; pointer-events: none; }
.rw-rp.rw-rp-on { display: block; }
.rw-rp-bar { position: absolute; left: 50%; bottom: calc(var(--ui-sb) + 8px); transform: translateX(-50%); pointer-events: auto;
  display: flex; align-items: center; gap: var(--ui-s2); padding: 4px; border-radius: var(--ui-r-card); max-width: calc(100% - 16px); }
.rw-rp-bar .rw-ui-btn { min-height: 48px; }
.rw-rp-bar .rw-ui-btn[aria-pressed="true"] { background: var(--ui-accent-soft); color: var(--ui-accent-hi); box-shadow: inset 0 0 0 1px var(--ui-accent); }
.rw-rp-share { position: relative; overflow: hidden; }
.rw-rp-share[data-state="rec"] { opacity: 1 !important; }
.rw-rp-share i { position: absolute; left: 0; bottom: 0; height: 2px; width: 100%; background: var(--ui-accent-ink); transform-origin: left; transform: scaleX(0); opacity: 0; }
.rw-rp-share[data-state="rec"] i { opacity: 0.7; }
.rw-rp-share[data-state="ready"] { animation: rw-rp-ready 1.2s ease-in-out infinite; }
@keyframes rw-rp-ready { 50% { box-shadow: 0 0 0 1px var(--ui-accent-hi), 0 0 18px rgba(255, 166, 92, 0.6); } }
@media (prefers-reduced-motion: reduce) { .rw-rp-share[data-state="ready"] { animation: none; } }
.rw-rp-info { min-width: 0; padding: 0 var(--ui-s2); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.rw-rp-info b { font-size: var(--ui-t-body); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-rp-track { width: 120px; height: 4px; border-radius: 2px; background: var(--ui-raise-3); overflow: hidden; }
.rw-rp-track i { display: block; height: 100%; background: var(--ui-accent); transform-origin: left; transform: scaleX(0); }
.rw-rp-tag { position: absolute; left: calc(var(--ui-sl) + 12px); top: calc(var(--ui-st) + 12px); padding: 4px 12px 4px 22px; border-radius: 6px;
  background: rgba(14, 8, 28, 0.6); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.14); color: #fff; font: 600 var(--ui-t-label)/16px var(--ui-font); letter-spacing: 0.18em; }
.rw-rp-tag::before { content: ""; position: absolute; left: 10px; top: 50%; width: 6px; height: 6px; margin-top: -3px; border-radius: 50%; background: #FF5E5B; box-shadow: 0 0 6px #FF5E5B; }
@media (max-width: 640px) { .rw-rp-track { width: 64px; } .rw-rp-bar .rw-ui-btn { padding: 0 12px; } }
`;

/** h: { pause(), slow(), exit(), clip() }. `nav` decides SHARE or SAVE (tests pass a fake). */
export function createReplayUi(doc, h, nav = typeof navigator !== 'undefined' ? navigator : null) {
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
  mk('div', 'rw-rp-tag', root, 'REPLAY');
  const bar = mk('div', 'rw-rp-bar rw-ui-sheet', root);
  const pause = button(bar, 'PAUSE', 'Pause the replay', () => h.pause(), 'rp-pause');
  const slow = button(bar, '0.25x', 'Slow motion, a quarter speed', () => h.slow(), 'rp-slow');
  slow.setAttribute('aria-pressed', 'false');
  const info = mk('div', 'rw-rp-info', bar);
  const shot = mk('b', '', info, '');
  shot.dataset.role = 'rp-shot';
  const fill = mk('i', '', mk('div', 'rw-rp-track', info));
  // SHARE: the first tap records the clip once (REC with a progress line), the second sends the video file
  // (the share sheet wants a fresh tap). Without a share sheet it reads SAVE and downloads the file.
  const sheet = hasShareSheet(nav);
  const WORD = sheet ? 'SHARE' : 'SAVE';
  const ICON = uiIcon(sheet ? 'share' : 'download');
  const LABEL = { idle: sheet ? 'Share this replay as a video' : 'Save this replay as a video', rec: 'Recording the clip', ready: sheet ? 'Share the clip now' : 'Save the clip now' };
  const clip = button(bar, '', LABEL.idle, () => { if (h.clip) h.clip(); }, 'rp-clip');
  clip.classList.add('rw-ui-primary', 'rw-rp-share');
  const clipWord = mk('span', '', null, WORD);
  clip.innerHTML = ICON;
  clip.appendChild(clipWord);
  const clipFill = mk('i', '', clip);
  clip.dataset.state = 'idle';
  const exit = button(bar, '', 'Leave the replay', () => h.exit(), 'rp-exit');
  exit.innerHTML = uiIcon('close');
  exit.appendChild(mk('span', '', null, 'EXIT'));
  let shown = '', paused = null, slowOn = null, lastK = -1, clipK = 0;
  return {
    root,
    show(on) { root.classList.toggle('rw-rp-on', !!on); },
    /** 'idle' (SHARE: records), 'rec' (REC, disabled, `k` 0 to 1 done) or 'ready' (SHARE: sends). */
    setClip(state, k = 0) {
      if (clip.dataset.state !== state) {
        clip.disabled = state === 'rec';
        clipWord.textContent = state === 'rec' ? 'REC' : WORD;
        clip.setAttribute('aria-label', LABEL[state] || LABEL.idle);
        clip.dataset.state = state;
      }
      const q = state === 'rec' ? Math.round(Math.min(1, Math.max(0, k)) * 50) / 50 : 0;
      if (q !== clipK) { clipK = q; clipFill.style.transform = 'scaleX(' + q + ')'; }
    },
    get clipWord() { return clipWord.textContent; },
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
