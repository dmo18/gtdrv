// The replay's panel (systems/replay.js): one bar at the bottom center,
// PAUSE or PLAY, SLOW (0.25x) and EXIT, with the shot's name and a thin
// progress line over it. Every target 48 px or more, the shared tokens of
// src/ui/tokens.js, nothing scrolls. Built once; null without a document.
import { ensureUiTokens, uiIcon } from './tokens.js';

const CSS = `
.rw-rp { position: fixed; inset: 0; z-index: 40; display: none; pointer-events: none; }
.rw-rp.rw-rp-on { display: block; }
.rw-rp-bar { position: absolute; left: 50%; bottom: calc(var(--ui-sb) + 8px); transform: translateX(-50%); pointer-events: auto;
  display: flex; align-items: center; gap: var(--ui-s2); padding: 4px; border-radius: var(--ui-r-card); max-width: calc(100% - 16px); }
.rw-rp-bar .rw-ui-btn { min-height: 48px; }
.rw-rp-bar .rw-ui-btn[aria-pressed="true"] { background: var(--ui-accent); color: var(--ui-accent-ink); }
.rw-rp-info { min-width: 0; padding: 0 var(--ui-s2); display: flex; flex-direction: column; justify-content: center; gap: 4px; }
.rw-rp-info b { font-size: var(--ui-t-body); font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-rp-track { width: 120px; height: 4px; border-radius: 2px; background: var(--ui-raise-3); overflow: hidden; }
.rw-rp-track i { display: block; height: 100%; background: var(--ui-accent); transform-origin: left; transform: scaleX(0); }
.rw-rp-tag { position: absolute; left: calc(var(--ui-sl) + 12px); top: calc(var(--ui-st) + 12px); padding: 4px 12px; border-radius: 999px;
  background: rgba(216, 71, 58, 0.9); color: #fff; font: 800 var(--ui-t-body)/1.3 var(--ui-font); letter-spacing: 0.1em; }
@media (max-width: 560px) { .rw-rp-track { width: 72px; } }
`;

/** h: { pause(), slow(), exit(), clip() }. */
export function createReplayUi(doc, h) {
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
  // SHARE CLIP: records the clip once (REC), then SHARE sends the video file.
  const clip = button(bar, 'CLIP', 'Record this replay as a video to share', () => { if (h.clip) h.clip(); }, 'rp-clip');
  clip.classList.add('rw-ui-primary');
  const exit = button(bar, '', 'Leave the replay', () => h.exit(), 'rp-exit');
  exit.innerHTML = uiIcon('close');
  exit.appendChild(mk('span', '', null, 'EXIT'));
  let shown = '', paused = null, slowOn = null, lastK = -1;
  return {
    root,
    show(on) { root.classList.toggle('rw-rp-on', !!on); },
    /** 'idle' (CLIP), 'rec' (recording, disabled) or 'ready' (SHARE). */
    setClip(state) {
      clip.disabled = state === 'rec';
      clip.textContent = state === 'rec' ? 'REC' : state === 'ready' ? 'SHARE' : 'CLIP';
      clip.setAttribute('aria-label', state === 'rec' ? 'Recording the clip' : state === 'ready' ? 'Share the clip' : 'Record this replay as a video to share');
      clip.dataset.state = state;
    },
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
