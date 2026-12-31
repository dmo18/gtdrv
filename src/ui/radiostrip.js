// The station strip: a small HUD label under the minimap that shows the
// radio station and the track on air while a station plays in a car or a
// boat. It is display only and never takes a touch: it lies over the top
// of the steering zone, so every touch must pass through to the wheel.
// Its width is fixed, so a long talk caption wraps downward: the photo button and the flag sit just right of it (ui/photomode.js, ui/feedback.js).
// Stations are changed with RADIO in the MORE fan or the pause menu's Car radio row.
// DOM only; systems/radio.js owns the logic and works without it.

const CSS = `
.rw-radiocap {
  position: absolute; left: calc(var(--rw-sl, 0px) + 10px); top: calc(var(--rw-st, 0px) + 8px); z-index: 22;
  width: 132px; box-sizing: border-box; padding: 4px 10px 5px 9px; border-radius: 6px;
  background: rgba(20, 14, 11, 0.78); border: 0; border-left: 3px solid var(--rw-accent, #FF8A2B);
  color: #fff; font: 600 12px/1.25 system-ui, sans-serif; text-align: left; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
  pointer-events: none; opacity: 0; transition: opacity 0.18s ease; user-select: none; -webkit-user-select: none;
}
.rw-touch.rw-lefty ~ .rw-hud .rw-radiocap { width: auto; min-width: 132px; max-width: min(46vw, 380px); }
.rw-radiocap.rw-on { opacity: 1; }
/* The grown minimap pushes the strip down onto the VIEW button: the strip steps aside, like the photo button (detail review 2026-12-30). */
.rw-hud.rw-mapbig .rw-radiocap { display: none; }
.rw-radiocap.rw-radio-off { opacity: 0.72; border-left-color: rgba(255, 255, 255, 0.45); }
.rw-radiocap b { display: block; white-space: nowrap; font-size: 9px; letter-spacing: 0.03em; text-transform: uppercase; color: var(--rw-accent, #FF8A2B); }
.rw-radiocap.rw-radio-off b { color: rgba(255, 255, 255, 0.8); }
/* Two lines at most: a four line caption reached down over the VIEW button (detail review 2026-12-30). */
.rw-radiocap span { display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow: hidden; text-overflow: ellipsis; }
@media (prefers-reduced-motion: reduce) { .rw-radiocap { transition: none; } }
html[data-rw-calm="on"] .rw-radiocap { transition: none; }
`;

// root: the game's UI root. Returns null when there is no document (node tests).
export function createRadioStrip(root) {
  if (typeof document === 'undefined' || !root) return null;
  if (!document.getElementById('rw-radio-css')) {
    const st = document.createElement('style');
    st.id = 'rw-radio-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  // under the minimap column: in landscape there is no room above it
  const tl = root.querySelector ? root.querySelector('.rw-tl') : null;
  const street = root.querySelector ? root.querySelector('.rw-street') : null;
  const el = document.createElement('div');
  el.setAttribute('role', 'status');
  el.className = 'rw-radiocap';
  const nameEl = document.createElement('b');
  const textEl = document.createElement('span');
  el.append(nameEl, textEl);
  (tl ? tl.parentNode : root).appendChild(el);
  let name = null;
  let text = null;
  let on = false;
  let off = false;
  let top = -1;
  let tick = 0;
  return {
    el,
    // Write only what changed (called every step).
    set(visible, stationName, line, isOff) {
      if (visible !== on) {
        on = visible;
        tick = 0;
        el.classList.toggle('rw-on', on);
      }
      if (!on) return;
      if (isOff !== off) {
        off = isOff;
        el.classList.toggle('rw-radio-off', off);
      }
      if (stationName !== name) {
        name = stationName;
        nameEl.textContent = name;
      }
      if (line !== text) {
        text = line;
        textEl.textContent = text;
      }
      // sit just below the minimap block and the street name under it
      // (measured once a second, not every step)
      if (tl && tick++ % 60 === 0) {
        const a = street && street.offsetHeight > 0 ? street : tl;
        const h = Math.round(a.getBoundingClientRect().bottom - el.parentNode.getBoundingClientRect().top);
        if (h !== top) {
          top = h;
          el.style.top = `${h + 6}px`;
        }
      }
    },
    dispose() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}
