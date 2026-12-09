// The highlight chip (core/highlights.js): a small yellow pill beside the
// HUD camera, "REPLAY" and what happened ("Big air"). A tap plays the kept
// clip. It lives in the HUD root like the camera, so it hides with the
// controls. Not a .rw-btn (the Minimal HUD's button caps stay as pinned).
// Null without a document or HUD.

const CSS = `
.rw-hl {
  position: absolute; left: calc(var(--rw-sl, 0px) + 150px); top: calc(var(--rw-st, 0px) + 124px); min-height: 44px; padding: 0 16px 0 12px;
  display: none; align-items: center; gap: 8px; border: 0; border-radius: 999px; pointer-events: auto; cursor: pointer;
  background: #FFD23F; color: #1E0F38; font: 800 15px/1 var(--ui-font, system-ui, sans-serif); letter-spacing: 0.04em;
  box-shadow: 0 0 0 2px #2B1550, 3px 3px 0 2px #FF5E5B; touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.rw-hl.rw-hl-on { display: flex; animation: rw-hl-in 0.25s ease-out; }
.rw-hl svg { width: 16px; height: 16px; fill: currentColor; pointer-events: none; }
.rw-hl span { font-weight: 600; letter-spacing: 0; }
.rw-hl:active { background: #FF8A2B; }
@keyframes rw-hl-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .rw-hl.rw-hl-on { animation: none; } }
.rw-touch.rw-lefty ~ .rw-hud .rw-hl { top: calc(var(--rw-st, 0px) + 148px); }
.rw-touch.rw-hidden ~ .rw-hud .rw-hl, .rw-touch.rw-full ~ .rw-hud .rw-hl, .rw-touch.rw-fan-open ~ .rw-hud .rw-hl, .rw-hud.rw-mapbig .rw-hl { display: none; }
@media (max-height: 300px) {
  .rw-hl, .rw-touch.rw-lefty ~ .rw-hud .rw-hl { left: 50%; transform: translateX(-50%); top: calc(var(--rw-st, 0px) + 60px); }
}
`;
const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';

export function createHighlightChip(doc, hud, onTap) {
  if (!doc || !hud || !doc.createElement) return null;
  if (!doc.getElementById('rw-hl-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-hl-style';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'rw-hl';
  b.tabIndex = -1;
  b.dataset.role = 'highlight';
  b.innerHTML = PLAY + 'REPLAY';
  const what = doc.createElement('span');
  b.appendChild(what);
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
  b.addEventListener('click', (e) => { e.stopPropagation(); onTap(); });
  hud.appendChild(b);
  let shown = '';
  return {
    el: b,
    /** The label to show, '' to hide. Writes only on a change. */
    set(label) {
      if (label === shown) return;
      shown = label;
      if (label) {
        what.textContent = label;
        b.setAttribute('aria-label', 'Watch the replay: ' + label);
      }
      b.classList.toggle('rw-hl-on', !!label);
    },
  };
}
