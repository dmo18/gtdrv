// The station picker: RADIO on the HUD opens it (D, 2026-12-18: "When you
// click the radio button you should get the option of picking your station
// or turning it off all together"). One tap on a station tunes it in, one
// tap on "Radio off" silences it; either closes the panel. The game keeps
// running: the panel sits at the top center, takes touches only on itself
// and leaves the pedals and the wheel free. systems/radio.js owns the
// logic (and the idle close); this file is DOM only and returns null
// without a document (node tests).

const CSS = `
.rw-radiopick {
  position: absolute; left: 50%; top: calc(var(--rw-st, 0px) + 10px); z-index: 40; transform: translateX(-50%);
  width: min(560px, 66vw); box-sizing: border-box; padding: 8px 10px 10px; border-radius: 12px;
  background: rgba(24, 16, 38, 0.92); border: 2px solid var(--rw-accent, #FF8A2B);
  color: #fff; font: 600 13px/1.2 system-ui, sans-serif; display: none; pointer-events: auto;
  touch-action: manipulation; user-select: none; -webkit-user-select: none; box-shadow: 0 6px 18px rgba(0, 0, 0, 0.45);
}
.rw-radiopick.rw-on { display: block; }
.rw-radiopick header { display: flex; align-items: center; justify-content: space-between; margin: 0 2px 6px; }
.rw-radiopick header b { font-size: 11px; letter-spacing: 0.1em; text-transform: uppercase; color: var(--rw-accent, #FF8A2B); }
.rw-radiopick .rw-rp-x { min-width: 44px; min-height: 44px; border: 0; border-radius: 8px; background: rgba(255, 255, 255, 0.12); color: #fff; font: 700 16px system-ui, sans-serif; }
.rw-radiopick .rw-rp-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.rw-radiopick button.rw-rp-st {
  min-height: 48px; padding: 5px 8px; border-radius: 9px; border: 2px solid transparent; text-align: left;
  background: rgba(255, 255, 255, 0.1); color: #fff; font: 700 13px/1.15 system-ui, sans-serif;
}
.rw-radiopick button.rw-rp-st small { display: block; font-weight: 500; font-size: 10.5px; opacity: 0.78; margin-top: 2px; }
.rw-radiopick button.rw-rp-st[aria-pressed="true"] { border-color: #2EC4B6; background: rgba(46, 196, 182, 0.28); }
.rw-radiopick button.rw-rp-off { grid-column: 1 / -1; min-height: 44px; text-align: center; background: rgba(255, 94, 91, 0.22); }
.rw-radiopick button.rw-rp-off[aria-pressed="true"] { border-color: #FF5E5B; background: rgba(255, 94, 91, 0.4); }
.rw-radiopick button:active { filter: brightness(1.3); }
`;

// stations: [{ id, name, tag }] with 'off' among them. onPick(id), onClose().
export function createRadioPicker(root, stations, onPick, onClose) {
  if (typeof document === 'undefined' || !root) return null;
  if (!document.getElementById('rw-radiopick-css')) {
    const st = document.createElement('style');
    st.id = 'rw-radiopick-css';
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const el = document.createElement('div');
  el.className = 'rw-radiopick';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Choose a radio station');
  const head = document.createElement('header');
  const title = document.createElement('b');
  title.textContent = 'Radio';
  const x = document.createElement('button');
  x.className = 'rw-rp-x';
  x.type = 'button';
  x.textContent = '×';
  x.setAttribute('aria-label', 'Close the radio');
  head.append(title, x);
  const grid = document.createElement('div');
  grid.className = 'rw-rp-grid';
  const buttons = {};
  // stations first, "Radio off" last across the full width
  const order = stations.filter((s) => s.id !== 'off').concat(stations.filter((s) => s.id === 'off'));
  for (const s of order) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'rw-rp-st' + (s.id === 'off' ? ' rw-rp-off' : '');
    b.dataset.station = s.id;
    b.textContent = s.id === 'off' ? 'Radio off' : s.name;
    if (s.id !== 'off') {
      const tag = document.createElement('small');
      tag.textContent = s.tag;
      b.appendChild(tag);
    }
    b.setAttribute('aria-pressed', 'false');
    buttons[s.id] = b;
    grid.appendChild(b);
  }
  el.append(head, grid);
  // a touch on the panel never reaches the controls under it
  const stop = (e) => e.stopPropagation();
  for (const t of ['pointerdown', 'touchstart', 'touchend', 'pointerup']) el.addEventListener(t, stop);
  el.addEventListener('click', (e) => {
    e.stopPropagation();
    const t = e.target && e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    if (t === x) onClose();
    else if (t.dataset.station) onPick(t.dataset.station);
  });
  root.appendChild(el);
  let open = false;
  let cur = null;
  return {
    el,
    // Show or hide, and mark the station on air (writes only what changed).
    set(visible, station) {
      if (visible !== open) {
        open = visible;
        el.classList.toggle('rw-on', open);
      }
      if (station !== cur) {
        if (cur && buttons[cur]) buttons[cur].setAttribute('aria-pressed', 'false');
        cur = station;
        if (buttons[cur]) buttons[cur].setAttribute('aria-pressed', 'true');
      }
    },
    dispose() {
      if (el.parentNode) el.parentNode.removeChild(el);
    },
  };
}
