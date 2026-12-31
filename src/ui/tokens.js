// The one look of every menu and panel: the tokens of core/uikit.js as CSS
// custom properties, plus the few shared pieces (sheet, button, chip, list
// row) the pause menu, the buy panels, the phone and the full map are built
// from. `ensureUiTokens()` puts the sheet in the page once.
import { tokensCss } from '../core/uikit.js';
import { SKIN_CSS } from './skin.js';

const ID = 'rw-ui-tokens';
export const UI_FONT = '"Outfit", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';

const CSS = `
:root {
  --ui-font: ${UI_FONT};
  --ui-sl: max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)); --ui-sr: max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px));
  --ui-st: max(env(safe-area-inset-top, 0px), var(--rw-test-st, 0px)); --ui-sb: max(env(safe-area-inset-bottom, 0px), var(--rw-test-sb, 0px));
  --ui-shadow: 0 2px 6px rgba(0, 0, 0, 0.28), 0 18px 44px rgba(0, 0, 0, 0.42);
  --ui-shadow-card: 0 1px 2px rgba(0, 0, 0, 0.3), 0 6px 16px rgba(0, 0, 0, 0.22);
  --ui-ease: cubic-bezier(0.2, 0.8, 0.3, 1);
  --ui-glow-coral: 0 0 6px rgba(255, 143, 107, 0.55), 0 0 18px rgba(255, 110, 80, 0.35);
  --ui-glow-teal: 0 0 6px rgba(25, 195, 192, 0.55), 0 0 18px rgba(25, 195, 192, 0.3);
  /* the Art Deco rule under a sheet head: a teal line that fades out at both ends */
  --ui-deco-rule: linear-gradient(90deg, rgba(25, 195, 192, 0), var(--ui-teal-line) 12%, var(--ui-teal-line) 60%, rgba(25, 195, 192, 0));
}
/* a panel that floats over the game: dark glass, a soft edge, a deep shadow */
.rw-ui-sheet {
  box-sizing: border-box; border-radius: var(--ui-r-sheet); background: var(--ui-bg); color: var(--ui-text);
  box-shadow: inset 0 0 0 1px var(--ui-edge), var(--ui-shadow);
  font: 500 var(--ui-t-body)/1.3 var(--ui-font); -webkit-font-smoothing: antialiased;
}
.rw-ui-sheet *, .rw-ui-sheet *::before, .rw-ui-sheet *::after { box-sizing: border-box; }
.rw-ui-head { display: flex; align-items: center; gap: var(--ui-s3); min-height: var(--ui-hit); }
.rw-ui-title { flex: 1 1 auto; min-width: 0; margin: 0; font-size: var(--ui-t-title); font-weight: 700; letter-spacing: 0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-ui-chip {
  flex: 0 0 auto; padding: 4px 12px; border-radius: 999px; background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line);
  font-size: var(--ui-t-body); font-weight: 700; color: #ffc49e; font-variant-numeric: tabular-nums; white-space: nowrap;
}
.rw-ui-btn {
  position: relative; flex: 0 0 auto; min-width: var(--ui-hit); min-height: var(--ui-hit); padding: 0 var(--ui-s4); border: 0; border-radius: var(--ui-r-card);
  background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line); color: var(--ui-text);
  font: 600 var(--ui-t-body)/1.1 var(--ui-font); letter-spacing: 0.02em; cursor: pointer; /* sentence case labels (design pass 2026-12-17) */ touch-action: manipulation;
  display: inline-flex; align-items: center; justify-content: center; gap: var(--ui-s2); text-decoration: none; -webkit-tap-highlight-color: transparent;
  transition: background-color 0.14s ease, transform 0.14s var(--ui-ease);
}
.rw-ui-btn:active { background: var(--ui-raise-3); transform: scale(0.97); }
.rw-ui-btn svg { width: 20px; height: 20px; flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
/* Back: the one way out of every panel (pause menu, shops, tuning), first in the head, a chevron and a word */
.rw-ui-btn.rw-ui-back { padding: 0 var(--ui-s4) 0 var(--ui-s2); gap: var(--ui-s1); }
.rw-ui-btn.rw-ui-primary {
  background: var(--ui-accent); color: var(--ui-accent-ink); font-weight: 700;
  box-shadow: 0 4px 14px rgba(255, 138, 43, 0.22);
}
.rw-ui-btn.rw-ui-primary:active { background: var(--ui-accent-hi); }
.rw-ui-btn:disabled { opacity: 0.45; cursor: default; transform: none; }
.rw-ui-btn:focus-visible { outline: 1px solid rgba(255, 210, 181, 0.85); outline-offset: 2px; }
/* a list row: text on the left, its action on the right */
.rw-ui-row {
  display: flex; align-items: center; gap: var(--ui-s3); min-height: 64px; padding: var(--ui-s2) var(--ui-s2) var(--ui-s2) var(--ui-s3);
  border-radius: var(--ui-r-card); background: rgba(255, 255, 255, 0.05);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}
.rw-ui-row + .rw-ui-row { margin-top: var(--ui-s2); }
.rw-ui-row > div { flex: 1 1 auto; min-width: 0; }
.rw-ui-row b, .rw-ui-row small { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-ui-row b { font-size: var(--ui-t-lead); font-weight: 600; }
.rw-ui-row small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); }
.rw-ui-dot { flex: 0 0 40px; width: 40px; height: 40px; border-radius: 12px; display: flex; align-items: center; justify-content: center; background: var(--ui-teal-soft); color: var(--ui-teal); box-shadow: inset 0 0 0 1px rgba(25, 195, 192, 0.22); }
.rw-ui-dot svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-ui-note { margin: var(--ui-s2) 0; font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); }
/* a small all-caps label (a tag, a section kicker): the one place text may be 12 px */
.rw-ui-label { font-size: var(--ui-t-label); line-height: 16px; font-weight: 800; letter-spacing: 0.1em; text-transform: uppercase; }
/* open and close: opacity only, so the compositor does it without a repaint and every box keeps its
   measured place and size from the first frame (no transform: a tap or a layout check right after open
   lands where the control is). A sheet fades in just after its backdrop (pop-in holds at 0 for the first third). */
@keyframes rw-ui-pop-in { 0%, 30% { opacity: 0; } 100% { opacity: 1; } }
@keyframes rw-ui-fade-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes rw-ui-fade-out { from { opacity: 1; } to { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .rw-ui-btn { transition: none; } .rw-ui-btn:active { transform: none; } }
html[data-rw-calm="on"] .rw-ui-btn { transition: none; }
html[data-rw-calm="on"] .rw-ui-btn:active { transform: none; }
`;

// Line icons (24 by 24, 2 px stroke) shared by the panels; static markup only.
export const UI_ICON = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  store: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
  bag: '<path d="M5 8h14l-1 12H6zM9 8V6a3 3 0 0 1 6 0v2"/>',
  route: '<circle cx="6" cy="18" r="2.2"/><circle cx="18" cy="6" r="2.2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
  target: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.6"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  key: '<path d="M5 6h3M5 12h3M5 18h3M11 6h8M11 12h8M11 18h8"/>',
  teleport: '<path d="M13 2L5 13h6l-1 9 8-11h-6z"/>',
  travel: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  car: '<path d="M3 16.5v-3.2l2.6-1 2.2-4.1h7.6l3.1 4.1 2.5 1v3.2M9.6 16.5h4.8M8.6 12.3h9.6"/><circle cx="7.3" cy="16.7" r="2.1"/><circle cx="16.7" cy="16.7" r="2.1"/>',
  shirt: '<path d="M8 4l4 2 4-2 5 4-3 3-2-1v10H8V10l-2 1-3-3z"/>',
  gun: '<path d="M3 8h17v4h-7l-1 3H8l1-3H3zM7 15l-1 5"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="M8.2 10.8l7.6-4.1M8.2 13.2l7.6 4.1"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
};
export const uiIcon = (name) => (UI_ICON[name] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + UI_ICON[name] + '</svg>' : '');
// The icon of each walk-in store (core/shopstock.js ids).
export const STORE_ICON = { showroom: 'car', gear: 'gun', clothing: 'shirt' };

/** The shared Back button (a chevron and a word), put first in `parent`. Needs a DOM. */
export function backButton(doc, parent, label, onClick, aria) {
  const b = doc.createElement('button');
  b.type = 'button';
  b.className = 'rw-ui-btn rw-ui-back';
  b.innerHTML = uiIcon('back');
  const t = doc.createElement('span');
  t.textContent = label;
  b.appendChild(t);
  b.setAttribute('aria-label', aria || label);
  b.addEventListener('click', onClick);
  if (parent.firstChild && parent.insertBefore) parent.insertBefore(b, parent.firstChild); else parent.appendChild(b);
  return b;
}

/** Puts the token sheet in the page once. Safe without a DOM. */
export function ensureUiTokens(doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.head || doc.getElementById(ID)) return;
  const st = doc.createElement('style');
  st.id = ID;
  st.textContent = tokensCss() + CSS + SKIN_CSS;
  doc.head.appendChild(st);
}
