// The map picker (docs/PLAN_V2.md 3.1 and 5.3 R3): the Miami regions
// and the classic island as big cards, one tap each. A tap stores the
// choice (localStorage `rustwater.map`), covers the screen with a loading
// veil and reloads, because the region's data loads with the page. Used by
// the title screen and the pause menu. All text goes through textContent;
// nothing is fetched; no wall-clock time reaches the game logic.
import { MAP_CHOICE_KEY } from '../world/maps.js';
import { PICKER, mapName, pickerCurrent, ISLAND } from '../core/travel.js';
import { regionFor } from '../world/regions.js';

// A1 (docs/DESIGN_SB.md 2.4): South Beach is the finished map; the five
// older regions show a Preview tag and the line "Not finished". The
// finished maps come first.
export const PREVIEW_TAG = 'Preview', PREVIEW_LINE = 'Not finished';
export const isPreview = (id) => { const r = regionFor(id); return !!(r && r.preview); };
export function pickerOrder() {
  return PICKER.filter((m) => m.id !== ISLAND && !isPreview(m.id)).concat(PICKER.filter((m) => isPreview(m.id)), PICKER.filter((m) => m.id === ISLAND));
}

const SUB = {
  'south-beach': 'Ocean Drive, Collins and Washington, 5th to 17th Street',
  'miami-downtown': 'The start: towers, the bay and the airfield',
  'miami-beach': 'The causeways, the beach and the keys',
  'miami-north': 'Wynwood, warehouses and the north roads',
  'miami-west': 'Little Havana, the river and the civic center',
  'miami-south': 'The long roads and the south shore',
  [ISLAND]: 'The original island, no garages or adventures',
};

const CSS = `
.rw-mp-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 0; padding: 0; }
.rw-mp-card { position: relative; box-sizing: border-box; min-height: 60px; padding: 6px 36px 6px 14px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; gap: 2px;
  text-align: left; font: inherit; color: #f3f5f8; background: rgba(255,255,255,0.06); border: 0; box-shadow: inset 0 0 0 1px rgba(255,255,255,0.1);
  border-radius: 14px; cursor: pointer; touch-action: manipulation; transition: background-color 0.14s ease; }
.rw-mp-card::after { content: ""; position: absolute; right: 16px; top: 50%; width: 8px; height: 8px; margin-top: -5px; border: solid rgba(214,222,233,0.6); border-width: 2px 2px 0 0; transform: rotate(45deg); }
.rw-mp-card:active { background: rgba(255,255,255,0.14); }
.rw-mp-card b { font-size: 16px; line-height: 20px; font-weight: 700; }
.rw-mp-card span { font-size: 12px; line-height: 15px; color: rgba(214,222,233,0.74); }
.rw-mp-card[data-current="true"] { background: rgba(226,115,58,0.18); box-shadow: inset 0 0 0 2px #e2733a; cursor: default; }
.rw-mp-card[data-current="true"]::after { width: 10px; height: 10px; margin-top: -5px; border: 0; border-radius: 50%; transform: none; background: #e2733a; box-shadow: 0 0 0 3px rgba(226,115,58,0.3); }
.rw-mp-card[data-current="true"] span { color: #ffc49e; font-weight: 600; }
.rw-mp-tag { position: absolute; top: 6px; right: 30px; padding: 1px 6px; border-radius: 6px; font-size: 10px; line-height: 14px; font-weight: 700; letter-spacing: 0.04em; text-transform: uppercase; color: #1a1d22; background: #e8c25a; }
.rw-mp-card:focus-visible { outline: 2px solid #ffd2b5; outline-offset: 2px; }
.rw-mp-veil { position: fixed; inset: 0; z-index: 90; display: flex; align-items: center; justify-content: center; background: radial-gradient(circle at 50% 45%, #1a212c, #07090d 70%); color: #f3f5f8; font-family: system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; font-size: 20px; font-weight: 700; letter-spacing: 0.02em; text-align: center; padding: 24px; }
@media (prefers-reduced-motion: reduce) { .rw-mp-card { transition: none; } }
`;

function injectCss(doc) {
  if (!doc || !doc.head || doc.getElementById('rw-mappicker-style')) return;
  const st = doc.createElement('style');
  st.id = 'rw-mappicker-style';
  st.textContent = CSS;
  doc.head.appendChild(st);
}

// A full-screen veil with one line of text; returns { remove }.
export function showVeil(doc, text) {
  injectCss(doc);
  const el = doc.createElement('div');
  el.className = 'rw-mp-veil';
  el.setAttribute('role', 'status');
  el.dataset.role = 'map-veil';
  el.textContent = text;
  (doc.body || doc.documentElement).appendChild(el);
  return { el, remove() { el.remove(); } };
}

// Store the choice, show the veil, reload. `reload` and `storage` can be
// replaced by tests. Returns true when the choice was stored.
export function switchMap(doc, id, opts = {}) {
  if (!PICKER.some((p) => p.id === id)) return false;
  let stored = true;
  try {
    (opts.storage || localStorage).setItem(MAP_CHOICE_KEY, id);
  } catch {
    stored = false; // storage blocked: the choice lasts this visit only
  }
  if (opts.before) opts.before();
  showVeil(doc, 'Loading ' + mapName(id) + '...');
  const reload = opts.reload || (() => { if (typeof location !== 'undefined' && location.reload) location.reload(); });
  setTimeout(reload, 80);
  return stored;
}

// Fills `parent` with one card per map. current: the id playing now.
// regionsOnly leaves the classic island out (the Travel list); hint
// replaces each card's sub line (for example "Tap to travel").
// onPick(id) runs for a tap on a card that is not the current one.
export function fillMapPicker(doc, parent, { current, onPick, regionsOnly = false, hint = null }) {
  injectCss(doc);
  const cur = pickerCurrent(current);
  const list = doc.createElement('div');
  list.className = 'rw-mp-list';
  list.setAttribute('role', 'group');
  list.setAttribute('aria-label', 'Choose a map');
  list.dataset.role = 'map-picker';
  for (const m of pickerOrder()) {
    if (regionsOnly && m.id === ISLAND) continue;
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'rw-mp-card';
    b.dataset.map = m.id;
    b.dataset.role = 'map-' + m.id;
    b.dataset.current = String(m.id === cur);
    const name = doc.createElement('b');
    name.textContent = m.name;
    const sub = doc.createElement('span');
    const pv = isPreview(m.id);
    sub.textContent = m.id === cur ? 'You are here' : pv ? PREVIEW_LINE : hint || SUB[m.id] || '';
    b.append(name, sub);
    if (pv) {
      const tag = doc.createElement('i');
      tag.className = 'rw-mp-tag';
      tag.dataset.role = 'map-preview-tag';
      tag.textContent = PREVIEW_TAG;
      b.appendChild(tag);
    }
    b.setAttribute('aria-label', m.name + (pv ? ', ' + PREVIEW_TAG.toLowerCase() + ', ' + PREVIEW_LINE.toLowerCase() : '') + (m.id === cur ? ', you are here' : ''));
    b.addEventListener('click', () => { if (m.id !== cur && onPick) onPick(m.id); });
    list.appendChild(b);
  }
  parent.appendChild(list);
  return list;
}
