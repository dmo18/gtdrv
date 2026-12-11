// The highlight chip (core/highlights.js): a slim dark glass pill beside the
// HUD camera: REPLAY and what happened ("Big air") plays the kept clip;
// SHARE and SAVE open it too and send its video out as soon as it is made
// (0.48.0). It lives in the HUD root like the camera, so
// it hides with the controls. Not a .rw-btn (the Minimal HUD's button caps
// stay as pinned). Null without a document or HUD.

const CSS = `
.rw-hl {
  position: absolute; left: calc(var(--rw-sl, 0px) + 150px); top: calc(var(--rw-st, 0px) + 124px); height: 44px;
  display: none; align-items: stretch; pointer-events: auto; border-radius: 22px; overflow: hidden;
  background: rgba(14, 8, 28, 0.62); box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.16), 0 4px 14px rgba(0, 0, 0, 0.25);
  color: #FFF6E8; font: 600 12px/1 var(--ui-font, system-ui, sans-serif); letter-spacing: 0.16em; text-transform: uppercase;
}
.rw-hl.rw-hl-on { display: flex; animation: rw-hl-in 0.25s ease-out; }
.rw-hl button {
  display: flex; align-items: center; gap: 8px; min-width: 44px; height: 44px; margin: 0; border: 0; padding: 0 14px 0 12px;
  background: transparent; color: inherit; font: inherit; letter-spacing: inherit; text-transform: inherit; cursor: pointer;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent;
}
.rw-hl svg { width: 16px; height: 16px; flex: 0 0 auto; pointer-events: none; }
.rw-hl .rw-hl-play svg { fill: #FFD23F; }
.rw-hl .rw-hl-share svg, .rw-hl .rw-hl-save svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rw-hl span { font-weight: 500; letter-spacing: 0.04em; text-transform: none; font-size: 14px; color: #FFD9B8; white-space: nowrap; }
.rw-hl .rw-hl-share { padding: 0 14px; background: rgba(255, 138, 43, 0.9); color: #1E0F38; font-weight: 700; }
.rw-hl button:active { background: rgba(255, 255, 255, 0.14); }
.rw-hl .rw-hl-share:active { background: #FFA65C; }
.rw-hl .rw-hl-save { padding: 0 14px 0 12px; box-shadow: inset 1px 0 0 rgba(255, 255, 255, 0.16); }
@keyframes rw-hl-in { from { opacity: 0; } to { opacity: 1; } }
@media (prefers-reduced-motion: reduce) { .rw-hl.rw-hl-on { animation: none; } }
.rw-touch.rw-lefty ~ .rw-hud .rw-hl { top: calc(var(--rw-st, 0px) + 148px); }
.rw-touch.rw-hidden ~ .rw-hud .rw-hl, .rw-touch.rw-full ~ .rw-hud .rw-hl, .rw-touch.rw-fan-open ~ .rw-hud .rw-hl, .rw-hud.rw-mapbig .rw-hl { display: none; }
@media (max-height: 300px) {
  .rw-hl, .rw-touch.rw-lefty ~ .rw-hud .rw-hl { left: 50%; transform: translateX(-50%); top: calc(var(--rw-st, 0px) + 60px); }
}
@media (max-width: 640px) { .rw-hl span { display: none; } .rw-hl button { padding: 0 10px; gap: 6px; } }
`;
const PLAY = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2.5v11l9-5.5z"/></svg>';
const SAVE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>';
const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/></svg>';

/** onTap plays the clip; onShare and onSave (optional) play it and send its video once made. */
export function createHighlightChip(doc, hud, onTap, onShare, onSave) {
  if (!doc || !hud || !doc.createElement) return null;
  if (!doc.getElementById('rw-hl-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-hl-style';
    st.textContent = CSS;
    doc.head.appendChild(st);
  }
  const box = doc.createElement('div');
  box.className = 'rw-hl';
  const tap = (cls, html, fn) => {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = cls;
    b.tabIndex = -1;
    b.innerHTML = html;
    b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); });
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); });
    box.appendChild(b);
    return b;
  };
  const play = tap('rw-hl-play', PLAY + 'REPLAY', onTap);
  play.dataset.role = 'highlight';
  const what = doc.createElement('span');
  play.appendChild(what);
  const share = onShare ? tap('rw-hl-share', SHARE + 'SHARE', onShare) : null;
  if (share) share.dataset.role = 'highlight-share';
  const save = onSave ? tap('rw-hl-save', SAVE + 'SAVE', onSave) : null;
  if (save) save.dataset.role = 'highlight-save';
  hud.appendChild(box);
  let shown = '';
  return {
    el: box,
    share,
    save,
    /** The label to show, '' to hide. Writes only on a change. */
    set(label) {
      if (label === shown) return;
      shown = label;
      if (label) {
        what.textContent = label;
        play.setAttribute('aria-label', 'Watch the replay: ' + label);
        if (share) share.setAttribute('aria-label', 'Share a video of this: ' + label);
        if (save) save.setAttribute('aria-label', 'Save a video of this: ' + label);
      }
      box.classList.toggle('rw-hl-on', !!label);
    },
  };
}
