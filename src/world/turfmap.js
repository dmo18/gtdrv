// Turf on the map and in the street (docs/DESIGN_PLAY.md 3.2, package 5):
// the turf district of every cell of the map (for the map tint, the
// district numbers and the ambient crew), and where the Velvet Anchors'
// flags and cabanas stand. Pure: no three.js, no DOM. The district of a
// point is world/storyplaces.js turfDistrictFn (over world/sbstyle.js).
import { TURF_DISTRICTS } from './sbstory.js';
import { createRng } from '../core/rng.js';

export const TURF_CELL = 16; // m: one cell of the district grid (one texel of the map tint)
export const PROP_SEED = 5150;
// Per district: flags along the streets and cabanas on wider ground.
export const PROP_COUNT = { flag: 6, cabana: 2 };
export const PROP_SPACING = 28; // m between two props
const TRIES = 240; // random cells tried per district
const NEAR_ROAD = { flag: 9, cabana: 22 }; // m: a prop stands within this of a road...
const ROAD_CLEAR = { flag: 1.6, cabana: 2.6 }; // ...but this far off it
const HOUSE_CLEAR = { flag: 1.2, cabana: 2.6 }; // m from any building
const START_CLEAR = 120; // m round the first drive's start: the opening view stays South Beach's own
const ITEM_CLEAR = 2.2; // m from street furniture and props
const DIRS = 8;

/**
 * The district grid of a map: `districtOf(x, z)` (world/storyplaces.js)
 * read once at every cell middle over the map's crop (or bounds). Land
 * cells only, and the pier's own deck. Returns { x0, z0, x1, z1, cell,
 * cols, rows, ids (Uint8Array: index in TURF_DISTRICTS plus 1, 0 for
 * none), count (cells per district), label (a point per district, its
 * cell nearest the middle of its cells, or null) }.
 */
export function buildTurfGrid(city, districtOf, cell = TURF_CELL) {
  const box = (city && (city.crop || city.bounds)) || null;
  const nd = TURF_DISTRICTS.length;
  const count = new Int32Array(nd), label = new Array(nd).fill(null);
  if (!box || !Number.isFinite(box.x0) || typeof districtOf !== 'function') {
    return { x0: 0, z0: 0, x1: 0, z1: 0, cell, cols: 0, rows: 0, ids: new Uint8Array(0), count, label };
  }
  const cols = Math.max(1, Math.ceil((box.x1 - box.x0) / cell)), rows = Math.max(1, Math.ceil((box.z1 - box.z0) / cell));
  const ids = new Uint8Array(cols * rows);
  const sx = new Float64Array(nd), sz = new Float64Array(nd);
  const piers = city.piers || [];
  const onPier = (x, z) => {
    for (let i = 0; i < piers.length; i++) {
      const p = piers[i];
      if (x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1) return true;
    }
    return false;
  };
  for (let r = 0; r < rows; r++) {
    const z = box.z0 + (r + 0.5) * cell;
    for (let c = 0; c < cols; c++) {
      const x = box.x0 + (c + 0.5) * cell;
      const d = districtOf(x, z);
      if (!d) continue;
      if (city.isLand && !city.isLand(x, z) && !(d === 'pier' && onPier(x, z))) continue;
      const k = TURF_DISTRICTS.indexOf(d);
      if (k < 0) continue;
      ids[r * cols + c] = k + 1;
      count[k]++;
      sx[k] += x; sz[k] += z;
    }
  }
  // A label point inside each district: its cell nearest the mean of its cells.
  const best = new Float64Array(nd).fill(Infinity);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const k = ids[r * cols + c] - 1;
      if (k < 0) continue;
      const x = box.x0 + (c + 0.5) * cell, z = box.z0 + (r + 0.5) * cell;
      const d2 = (x - sx[k] / count[k]) ** 2 + (z - sz[k] / count[k]) ** 2;
      if (d2 < best[k]) { best[k] = d2; label[k] = { x, z }; }
    }
  }
  return { x0: box.x0, z0: box.z0, x1: box.x0 + cols * cell, z1: box.z0 + rows * cell, cell, cols, rows, ids, count, label };
}

/** The district id of a point from the grid ('' off the grid or outside the six). No allocation. */
export function gridDistrict(grid, x, z) {
  const c = Math.floor((x - grid.x0) / grid.cell), r = Math.floor((z - grid.z0) / grid.cell);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return '';
  const k = grid.ids[r * grid.cols + c];
  return k ? TURF_DISTRICTS[k - 1] : '';
}

// Is anything of the street (a furniture item, a prop) within `r` of x, z?
function itemNear(list, x, z, r) {
  if (!Array.isArray(list)) return false;
  for (let i = 0; i < list.length; i++) {
    const o = list[i];
    if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
    const dx = o.x - x, dz = o.z - z;
    if (dx > r || dx < -r || dz > r || dz < -r) continue;
    if (dx * dx + dz * dz < r * r) return true;
  }
  return false;
}

/**
 * Where the Anchors' flags and cabanas stand: per district PROP_COUNT
 * flags near a street (off the road, the walk or lawn beside it) and
 * cabanas on wider ground, each PROP_SPACING m from the others, off
 * buildings, furniture and props, seeded. Tiers alternate: tier 0 leaves
 * at 50 turf, tier 1 at 100 (core/story.js PROP_LEAVE). Returns a list of
 * { district, kind: 'flag' | 'cabana', x, z, heading (toward the road), tier }.
 */
export function placeAnchorProps(city, grid, seed = PROP_SEED) {
  const out = [];
  if (!grid || !grid.cols || !city) return out;
  const onRoad = typeof city.onRoad === 'function' ? city.onRoad : () => false;
  const inBuilding = typeof city.inBuilding === 'function' ? city.inBuilding : () => false;
  const start = city.start || city.spawn || null;
  // The street furniture and props on the grid, bucketed by cell.
  const head = new Int32Array(grid.cols * grid.rows).fill(-1);
  const items = [];
  for (const list of [city.furniture, city.props]) {
    if (!Array.isArray(list)) continue;
    for (const o of list) {
      if (!o || !Number.isFinite(o.x) || !Number.isFinite(o.z)) continue;
      const c = Math.floor((o.x - grid.x0) / grid.cell), r = Math.floor((o.z - grid.z0) / grid.cell);
      if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) continue;
      items.push(o.x, o.z, head[r * grid.cols + c]);
      head[r * grid.cols + c] = items.length / 3 - 1;
    }
  }
  const streetItemNear = (x, z, rad) => {
    const c0 = Math.floor((x - grid.x0) / grid.cell), r0 = Math.floor((z - grid.z0) / grid.cell);
    for (let r = r0 - 1; r <= r0 + 1; r++) {
      if (r < 0 || r >= grid.rows) continue;
      for (let c = c0 - 1; c <= c0 + 1; c++) {
        if (c < 0 || c >= grid.cols) continue;
        for (let i = head[r * grid.cols + c]; i >= 0; i = items[i * 3 + 2]) {
          const dx = items[i * 3] - x, dz = items[i * 3 + 1] - z;
          if (dx * dx + dz * dz < rad * rad) return true;
        }
      }
    }
    return false;
  };
  const cells = [];
  for (let k = 0; k < TURF_DISTRICTS.length; k++) {
    const d = TURF_DISTRICTS[k];
    cells.length = 0;
    for (let i = 0; i < grid.ids.length; i++) if (grid.ids[i] === k + 1) cells.push(i);
    if (!cells.length) continue;
    for (const kind of ['flag', 'cabana']) {
      let placed = 0;
      // The second half of the tries takes any open ground (the beach, the pier deck).
      for (let t = 0; t < TRIES && placed < PROP_COUNT[kind]; t++) {
        const anyGround = t >= TRIES / 2;
        // Every try draws from its own seed: a spot newly taken (a street light, a wider road)
        // moves that one prop, not every prop after it.
        const rng = createRng((seed + k * 1000003 + (kind === 'flag' ? 0 : 500009) + t * 7919) | 0);
        const ci = cells[Math.floor(rng.next() * cells.length)];
        // Rounded to 0.1 m before the checks, as it is stored (a point a few
        // cm inside its cell could round into the next one).
        const x = Math.round((grid.x0 + ((ci % grid.cols) + rng.next()) * grid.cell) * 10) / 10;
        const z = Math.round((grid.z0 + (Math.floor(ci / grid.cols) + rng.next()) * grid.cell) * 10) / 10;
        if (gridDistrict(grid, x, z) !== d || itemNear(out, x, z, PROP_SPACING)) continue;
        if (start && Math.hypot(x - start.x, z - start.z) < START_CLEAR) continue;
        const clear = ROAD_CLEAR[kind];
        if (onRoad(x, z) || onRoad(x + clear, z) || onRoad(x - clear, z) || onRoad(x, z + clear) || onRoad(x, z - clear)) continue;
        if (inBuilding(x, z, HOUSE_CLEAR[kind])) continue;
        if (city.isGround && !city.isGround(x, z)) continue;
        if (streetItemNear(x, z, kind === 'cabana' ? ITEM_CLEAR + 1 : ITEM_CLEAR)) continue;
        // The nearest road within reach, in eight directions: the prop faces it.
        let heading = NaN;
        for (let s = 2; s <= NEAR_ROAD[kind] && Number.isNaN(heading); s += 2.5) {
          for (let j = 0; j < DIRS; j++) {
            const a = (j / DIRS) * Math.PI * 2;
            if (onRoad(x + Math.cos(a) * s, z + Math.sin(a) * s)) { heading = a; break; }
          }
        }
        if (Number.isNaN(heading)) {
          if (!anyGround) continue;
          heading = Math.floor(rng.next() * DIRS) / DIRS * Math.PI * 2;
        }
        out.push({ district: d, kind, x, z, heading: Math.round(heading * 1000) / 1000, tier: placed % 2 });
        placed++;
      }
    }
  }
  return out;
}
