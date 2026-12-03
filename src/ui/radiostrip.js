// The station strip: a small HUD chip under the minimap that shows the
// radio station and the track on air while the player is in a car or a
// boat. A tap tunes to the next station (the last step is Radio off).
// DOM only; systems/radio.js owns the logic and works without it.

const CSS = `
.rw-radiocap {
  position: absolute; left: calc(var(--rw-sl, 0px) + 10px); top: calc(var(--rw-st, 0px) + 8px); z-index: 22;
  max-width: min(46vw, 380px); min-width: 132px; min-height: 40px; box-sizing: border-box; padding: 4px 10px 5px 9px; border-radius: 6px;
  background: rgba(20, 14, 11, 0.78); border: 0; border-left: 3px solid var(--rw-accent, #e2733a);
  color: #fff; font: 600 12px/1.25 system-ui, sans-serif; text-align: left; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.8);
  pointer-events: none; opacity: 0; transition: opacity 0.18s ease;
  touch-action: manipulation; -webkit-tap-highlight-color: transparent; user-select: none; -webkit-user-select: none;
}
.rw-radiocap.rw-on { opacity: 1; pointer-events: auto; cursor: pointer; }
.rw-radiocap.rw-radio-off { opacity: 0.72; border-left-color: rgba(255, 255, 255, 0.45); }
.rw-radiocap b { display: block; font-size: 9px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--rw-accent, #e2733a); }
.rw-radiocap.rw-radio-off b { color: rgba(255, 255, 255, 0.8); }
.rw-radiocap span { display: block; overflow: hidden; text-overflow: ellipsis; }
.rw-radiocap:active { background: rgba(48, 34, 26, 0.9); }
@media (prefers-reduced-motion: reduce) { .rw-radiocap { transition: none; } }
html[data-rw-calm="on"] .rw-radiocap { transition: none; }
`;

// root: the game's UI root. onTap: called when the strip is tapped.
// Returns null when there is no document (node tests).
export function createRadioStrip(root, onTap) {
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
  const el = document.createElement('button');
  el.type = 'button';
  el.className = 'rw-radiocap';
  const nameEl = document.createElement('b');
  const textEl = document.createElement('span');
  el.append(nameEl, textEl);
  (tl ? tl.parentNode : root).appendChild(el);
  const stop = (e) => e.stopPropagation();
  // keep the touch from reaching the camera drag or the steering under it
  for (const t of ['pointerdown', 'pointerup', 'touchstart', 'touchend', 'mousedown']) el.addEventListener(t, stop);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    if (onTap) onTap();
  });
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
        el.tabIndex = on ? 0 : -1;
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
        el.setAttribute('aria-label', `Radio: ${name}. ${text}. Tap for the next station.`);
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
