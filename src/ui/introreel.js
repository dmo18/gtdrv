// The guided start's small panel (core/introreel.js): one prompt line low
// and centered, and a SKIP button (56 px at least, the finger's size) in the
// top right. Built once, only text and classes change; no network, no clock.
export const SKIP_MIN_PX = 56;

const CSS = `
.rw-reel { position: fixed; inset: 0; z-index: 30; pointer-events: none; visibility: hidden; font-family: inherit; }
.rw-reel.rw-reel-on { visibility: visible; }
.rw-reel-skip { position: absolute; pointer-events: auto; touch-action: manipulation; min-width: ${SKIP_MIN_PX}px; min-height: ${SKIP_MIN_PX}px; padding: 0 22px;
  top: calc(12px + env(safe-area-inset-top, 0px)); right: calc(16px + max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px))); border: 0; border-radius: 999px; font: inherit; font-size: 16px; font-weight: 700;
  letter-spacing: 0.08em; color: #f3f5f8; background: rgba(15,19,26,0.72); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.28); cursor: pointer; }
.rw-reel-skip:active { background: rgba(60,70,86,0.9); }
.rw-reel-skip:focus-visible { outline: 2px solid #ffd2b5; outline-offset: 2px; }
.rw-reel-line { position: absolute; left: 50%; bottom: calc(26px + env(safe-area-inset-bottom, 0px)); transform: translateX(-50%); max-width: calc(100% - 48px); padding: 10px 22px;
  border-radius: 999px; background: rgba(15,19,26,0.66); color: #fff; font-size: 20px; font-weight: 600; text-align: center; white-space: nowrap;
  opacity: 0; transition: opacity 0.25s linear; }
.rw-reel-line.rw-reel-line-on { opacity: 1; }
@media (prefers-reduced-motion: reduce) { .rw-reel-line { transition: none; } }
`;

/** Returns null when there is no document (node). `onSkip` runs on a tap of SKIP. */
export function createReelUi(doc, onSkip) {
  if (!doc || !doc.body) return null;
  if (!doc.getElementById('rw-reel-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-reel-style';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const root = doc.createElement('div');
  root.className = 'rw-reel';
  root.dataset.role = 'intro-reel';
  const line = doc.createElement('div');
  line.className = 'rw-reel-line';
  line.dataset.role = 'reel-line';
  line.setAttribute('aria-live', 'polite');
  const skip = doc.createElement('button');
  skip.type = 'button';
  skip.className = 'rw-reel-skip';
  skip.dataset.role = 'reel-skip';
  skip.textContent = 'SKIP';
  skip.setAttribute('aria-label', 'Skip the intro');
  skip.addEventListener('click', () => { if (onSkip) onSkip(); });
  root.append(line, skip);
  doc.body.appendChild(root);
  let shown = '';
  return {
    root,
    skip,
    show(on) {
      root.classList.toggle('rw-reel-on', !!on);
      if (!on) this.setLine('');
    },
    // A line changes the text only when it differs (no per-frame work).
    setLine(text) {
      if (text === shown) return;
      shown = text;
      if (text) line.textContent = text;
      line.classList.toggle('rw-reel-line-on', !!text);
    },
    hideSkip(on) {
      skip.style.display = on ? 'none' : '';
    },
    destroy() {
      root.remove();
    },
  };
}
