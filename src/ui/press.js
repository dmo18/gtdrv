// Press feedback for menus: a short vibration and a quiet tick on every tap
// of a menu, store, Tuning, phone, map or prompt button (D 2026-12-22: the
// interface should feel interactive). The driving controls are not touched:
// they already buzz on press (ui/touch.js) and stay silent. The tick is
// played by the audio system (systems/audio.js uiTap) at the player's own
// volume settings; Mute all silences it. One listener on the page, on
// `click`, so a scroll that starts on a button stays quiet.

/** Where a tap gets feedback. */
export const PRESS_AREAS = '.rw-menu, .rw-menu-ask, .rw-store, .rw-shop, .rw-tune, .rw-ph, .rw-map-root, .rw-radiopick, .rw-tp, .rw-bp, .rw-rp-bar';
const MAIN = /(^|\s)(rw-ui-primary|rw-menu-primary|rw-tune-act|rw-store-buy|rw-ph-start|rw-ph-route|rw-tp-yes|rw-bp-pay)(\s|$)/;

/** What a tap on a control gives: -1 nothing (disabled), 1 the main action (a fuller tick), 0 any other button. */
export function pressKind(className, disabled) {
  if (disabled) return -1;
  return MAIN.test(className || '') ? 1 : 0;
}
/** Vibration in ms for a press kind (0 for none). */
export function pressBuzz(kind) {
  return kind === 1 ? 12 : kind === 0 ? 6 : 0;
}

const installed = new WeakMap();

/** Listens for menu taps. Returns a function that stops it. Safe without a DOM. */
export function installPress(game, doc = typeof document !== 'undefined' ? document : null) {
  if (!doc || !doc.addEventListener) return () => {};
  // One listener per page: a second game (New game) only takes over the sound.
  const had = installed.get(doc);
  if (had) { had.game = game; return had.stop; }
  const state = { game, stop: null };
  const nav = typeof navigator !== 'undefined' ? navigator : null;
  const onClick = (e) => {
    const t = e.target;
    if (!t || !t.closest) return;
    const b = t.closest('button, a.rw-ui-btn, [role="button"], [role="switch"], [role="radio"]');
    if (!b || !b.closest(PRESS_AREAS)) return;
    const kind = pressKind(typeof b.className === 'string' ? b.className : '', b.disabled === true || b.getAttribute('aria-disabled') === 'true');
    if (kind < 0) return;
    try {
      if (nav && nav.vibrate) nav.vibrate(pressBuzz(kind));
      const g = state.game;
      if (g && g.audio && g.audio.uiTap) g.audio.uiTap(kind);
    } catch {
      /* feedback never breaks a tap */
    }
  };
  doc.addEventListener('click', onClick, { capture: true, passive: true });
  state.stop = () => { doc.removeEventListener('click', onClick, { capture: true }); installed.delete(doc); };
  installed.set(doc, state);
  return state.stop;
}
