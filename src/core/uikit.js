// The design tokens of every menu and panel (pause menu, buy panels, phone,
// full map) and the small pure rules those screens share. No DOM here: the
// CSS text is built by `tokensCss` and put in the page by src/ui/tokens.js.
import { formatDistance } from './units.js';

/** Sizes in CSS px. The type scale never goes under `text.min`; no touch target under `hit.min`. */
export const TOKENS = {
  space: [4, 8, 12, 16, 24, 32],
  text: { min: 16, body: 16, lead: 18, title: 22, hero: 26 },
  // Small labels (a tag, the map credit) and the names drawn on the map canvas: the only text under 16 px.
  label: { min: 12, map: 14 },
  hit: { min: 48, large: 56 },
  radius: { small: 10, card: 14, sheet: 20 },
  // Soft depth: a raised card and a floating sheet; open and close in 180 / 120 ms (opacity and transform only).
  motion: { open: 180, close: 120 },
  color: {
    // Holo Pop (D 2026-12-22, look in ui/skin.js): deep violet glass, lavender for what is selected, cyan highlights.
    bg: 'rgba(26, 18, 56, 0.96)',
    raise: 'rgba(255, 255, 255, 0.07)',
    raise2: 'rgba(255, 255, 255, 0.12)',
    raise3: 'rgba(255, 255, 255, 0.18)',
    line: 'rgba(200, 180, 255, 0.16)',
    edge: 'rgba(200, 180, 255, 0.3)',
    text: '#FFFFFF',
    dim: '#CFC6EA',
    accent: '#B79BFF',
    accentHi: '#8FF7F4',
    accentInk: '#160A30',
    accentSoft: 'rgba(183, 155, 255, 0.2)',
    // The second accent: brand turquoise for structure (section heads, icons, the selected tab bar, rules).
    teal: '#19C3C0',
    tealSoft: 'rgba(25, 195, 192, 0.16)',
    tealLine: 'rgba(25, 195, 192, 0.45)',
    good: '#8fd18a',
    warn: '#ffc46b',
    bad: '#d8473a',
    route: '#3d8bff',
  },
};

const kebab = (s) => s.replace(/[A-Z0-9]/g, (c) => '-' + c.toLowerCase());

/** The tokens as CSS custom properties on :root (`--ui-s1`, `--ui-t-body`, `--ui-hit`, `--ui-accent`, ...). */
export function tokensCss(t = TOKENS) {
  const out = [];
  t.space.forEach((v, i) => out.push(`--ui-s${i + 1}: ${v}px`));
  for (const k in t.text) out.push(`--ui-t-${kebab(k)}: ${t.text[k]}px`);
  out.push(`--ui-hit: ${t.hit.min}px`, `--ui-hit-lg: ${t.hit.large}px`);
  if (t.label) out.push(`--ui-t-label: ${t.label.min}px`, `--ui-t-map: ${t.label.map}px`);
  if (t.motion) out.push(`--ui-open: ${t.motion.open}ms`, `--ui-close: ${t.motion.close}ms`);
  for (const k in t.radius) out.push(`--ui-r-${kebab(k)}: ${t.radius[k]}px`);
  for (const k in t.color) out.push(`--ui-${kebab(k)}: ${t.color[k]}`);
  return ':root { ' + out.join('; ') + '; }';
}

/** Problems with a token set (empty when it keeps the rules): readable text, thumb-sized targets, a rising spacing scale. */
export function checkTokens(t = TOKENS) {
  const bad = [];
  for (const k in t.text) if (!(t.text[k] >= 16)) bad.push(`text.${k} is under 16 px`);
  if (t.text.min !== Math.min(...Object.values(t.text))) bad.push('text.min is not the smallest size');
  if (!(t.hit.min >= 48)) bad.push('hit.min is under 48 px');
  if (t.label && !(t.label.min >= 12)) bad.push('label.min is under 12 px');
  if (t.label && !(t.label.map >= 14)) bad.push('label.map is under 14 px');
  if (t.motion && !(t.motion.open <= 240 && t.motion.close <= t.motion.open)) bad.push('open or close motion is too slow');
  if (!(t.hit.large > t.hit.min)) bad.push('hit.large is not larger than hit.min');
  for (let i = 1; i < t.space.length; i++) if (!(t.space[i] > t.space[i - 1])) bad.push(`space ${i} does not rise`);
  if (t.space.some((v) => v % 4 !== 0)) bad.push('spacing is off the 4 px grid');
  return bad;
}

// What each walk-in store sells, in plain words (the names are in core/shopstock.js).
export const STORE_SELLS = { showroom: 'Cars and paint', gear: 'Weapons', clothing: 'Outfits' };

/**
 * The store list of the pause menu, the phone and the map: one row per store pin,
 * nearest first. pins: [{ x, z, shop, label, color }]. Returns new rows
 * { id, name, sells, meters, distance, x, z, color } (built on a tap, never per frame).
 */
export function storeRows(pins, px, pz) {
  const rows = [];
  for (const p of pins || []) {
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
    const meters = Math.hypot(p.x - px, p.z - pz);
    rows.push({ id: p.shop || '', name: p.label || 'Store', sells: STORE_SELLS[p.shop] || 'Store', meters, distance: formatDistance(meters), x: p.x, z: p.z, color: p.color || '#ff6a4a' });
  }
  rows.sort((a, b) => a.meters - b.meters || (a.name < b.name ? -1 : 1));
  return rows;
}

/** The destination line at the top of the map: "Coral Motors: 0.3 mi, 2 min". */
export function destinationText(label, meters, etaText, partial = false) {
  return (label ? label + ': ' : '') + formatDistance(meters) + (etaText ? ', ' + etaText : '') + (partial ? ' (nearest road)' : '');
}

/**
 * Where to draw the "you are over there" pointer when the player is outside the
 * map view. (x, y): the player on screen; the view is w by h with `pad` px kept
 * free at the edges. Writes out.off (true when outside), out.x, out.y (the point
 * on the padded edge toward the player) and out.angle (radians, 0 = right).
 */
export function edgePointer(x, y, w, h, pad, out) {
  const cx = w / 2, cy = h / 2;
  const inside = x >= pad && x <= w - pad && y >= pad && y <= h - pad;
  out.off = !inside;
  out.x = x;
  out.y = y;
  out.angle = Math.atan2(y - cy, x - cx);
  if (inside) return out;
  const dx = x - cx, dy = y - cy;
  const kx = dx !== 0 ? (cx - pad) / Math.abs(dx) : Infinity;
  const ky = dy !== 0 ? (cy - pad) / Math.abs(dy) : Infinity;
  const k = Math.min(kx, ky);
  out.x = cx + dx * k;
  out.y = cy + dy * k;
  return out;
}

/**
 * The pin under a tap on the full map. lists: arrays of { x, z, ... } (markers,
 * fixed places, landmarks); (wx, wz) the tap in meters; reach in meters.
 * accept(item, listIndex): false skips an item. Writes out.list and out.index
 * of the nearest one (-1 when none) and returns it or null. No allocation.
 */
export function pinAt(lists, wx, wz, reach, accept, out) {
  let best = reach * reach;
  out.list = -1;
  out.index = -1;
  let hit = null;
  for (let l = 0; l < lists.length; l++) {
    const list = lists[l];
    if (!list) continue;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      const dx = m.x - wx, dz = m.z - wz;
      const d = dx * dx + dz * dz;
      if (d >= best || (accept && !accept(m, l))) continue;
      best = d;
      hit = m;
      out.list = l;
      out.index = i;
    }
  }
  return hit;
}
