// Beach life (visual round 6): the dressing of the open sand of the beach
// strip (world/sbbeach.js) that is not a lot feature. The wide sand east
// of the promenade is mostly 'verge' land (no lot, never dressed), so its
// life is laid out here by rule, from the strip's own lines: the dune
// line behind the promenade (a low coral wall, dune grass, sea oats and a
// timber walk over it every CROSS_EVERY m), rows of umbrellas and lounge
// chairs (concession blocks), volleyball courts, towels and coolers,
// surfboards stuck in the sand, kites over the water's edge, and the swim
// zone buoys and ropes in front of each lifeguard tower.
// Nothing here has a collision shape (all of it is driven and walked
// through, as the umbrellas and lounge chairs of the lots are): the free
// lines of test/sbbeach.test.js stay free.
// Pure: no three.js, no DOM. Randomness: createRng, seeded by the item's
// place on the strip (not by the map), so every build that holds the
// strip lays out the same beach.
import { createRng } from '../core/rng.js';
import { COVER, coverAt } from './cover.js';
import { PROM_BAND, TOWER_EVERY, CROSS_EVERY } from './sbbeach.js';

// The promenade winds: its middle line is PROM_WIGGLE m off the straight
// band, a slow wave of PROM_WAVE m along the strip.
export const PROM_WIGGLE = 1.5;
export const PROM_WAVE = 180;
const K = (2 * Math.PI) / PROM_WAVE;
export const promOffset = (z) => PROM_WIGGLE * Math.sin(z * K);
export const promSlope = (z) => PROM_WIGGLE * K * Math.cos(z * K);
// d (m east of the strip's reference line) of the promenade's middle line.
export const promD = (lawn, z) => lawn + PROM_BAND / 2 + promOffset(z);

export const SLICE = 10; // m of strip per piece of the layout
export const WALL_OFF = 3.35; // m from the promenade's middle to the wall
const DUNE_STEP = 2.4; // m between tufts on the real dunes
export const DUNE_W = 8; // m of dune grass east of the wall
export const SET_GAP = 4.5; // m between two umbrellas of a row
export const ACCESS_HALF = 2.2; // m: half the width of a walk over the dune

// Item kinds (the `k` of an item; render/beachmesh.js draws them).
export const BK = {
  wall: 1, pillar: 2, tuft: 3, oats: 4, walk: 5, umbrella: 6, lounger: 7, towel: 8, cooler: 9,
  volley: 10, surf: 11, kite: 12, buoy: 13, rope: 14,
};

const cache = new WeakMap();

/**
 * The items of the strip of `city` (an empty list without one): { k, x, z,
 * y, h, l, v, ax, az } each; h the heading, l a length, v a variant,
 * (ax, az) the anchor on land that picks the tile that draws it.
 */
export function beachLife(city) {
  let out = cache.get(city);
  if (out) return out;
  out = [];
  cache.set(city, out);
  const S = city && city.beachStrip;
  if (!S) return out;
  const shore = city.mainShore || (() => 10);
  const crop = city.crop || { x0: -Infinity, x1: Infinity, z0: -Infinity, z1: Infinity };
  const za = Math.max(S.z0, crop.z0 + 5), zb = Math.min(S.z1, crop.z1 - 5);
  // Places kept clear: pads, landings, the region's pier.
  const keep = [];
  for (const p of city.helipads || []) keep.push(p.x, p.z, 24);
  for (const p of city.pois || []) keep.push(p.x, p.z, 22);
  for (const p of city.boatSpots || []) keep.push(p.x, p.z, 18);
  for (const p of city.aircraftSpots || []) keep.push(p.x, p.z, 26);
  const rp = city.regionPier && city.regionPier.pier;
  if (rp) keep.push((rp.x0 + rp.x1) / 2, (rp.z0 + rp.z1) / 2, Math.max(rp.x1 - rp.x0, rp.z1 - rp.z0) / 2 + 24);
  const kept = (x, z, m = 0) => {
    for (let i = 0; i < keep.length; i += 3) {
      const dx = x - keep[i], dz = z - keep[i + 1], r = keep[i + 2] + m;
      if (dx * dx + dz * dz < r * r) return true;
    }
    return false;
  };
  const inB = city.inBuilding || (() => false);
  const onRoad = city.onRoad || (() => false);
  // Open sand: land of the strip's sand zone, no road, no building, not kept.
  const sand = (x, z, m = 1) => S.zone(x, z) === 1 && shore(x, z) > m && !onRoad(x, z) && !inB(x, z, 1) && !kept(x, z);
  // Where the real ground is known (world/cover.js): plants and boardwalks on sand or green, not on paving.
  const soil = (x, z) => {
    const k = city.cover ? coverAt(x, z) : COVER.sand;
    return k === COVER.sand || k === COVER.lawn || k === COVER.planting;
  };
  const add = (k, x, z, y, h, l, v, ax = x, az = z) => { out.push({ k, x, z, y, h, l, v, ax, az }); };
  const towerNear = (z, r) => Math.abs(z - Math.round(z / TOWER_EVERY) * TOWER_EVERY) < r;
  // A walk over the dune where a free line runs from the sidewalk to the water (z = 5 mod CROSS_EVERY).
  const crossNear = (z, r) => { const q = ((z - 5) % CROSS_EVERY + CROSS_EVERY) % CROSS_EVERY; return q < r || CROSS_EVERY - q < r; };

  const s0 = Math.ceil(za / SLICE), s1 = Math.floor(zb / SLICE);
  for (let s = s0; s < s1; s++) {
    const z = s * SLICE;
    const rng = createRng((0x5eaf00d ^ Math.imul(s + 7919, 2654435761)) >>> 0);
    const rx = S.refX(z), lw = S.lawn(z), sl = S.slope(z);
    const sx = S.shoreX(z);
    const width = sx - rx;
    if (!(width > 60)) continue;
    // ---- The dune line: a low coral wall at the promenade's sand edge,
    // in 5 m pieces with a pillar every 10 m; a gap and a timber walk
    // where a free line crosses. ----
    for (let half = 0; half < 2; half++) {
      const zc = z + half * 5 + 2.5;
      if (crossNear(zc, 3.2)) continue;
      const pd = promD(S.lawn(zc), zc) + WALL_OFF, x = S.refX(zc) + pd;
      if (!(shore(x, zc) > 3) || inB(x, zc, 0.5) || onRoad(x, zc) || kept(x, zc)) continue;
      const hd = Math.atan2(1, S.slope(zc) + promSlope(zc));
      add(BK.wall, x, zc, 0, hd, 5.1 * Math.hypot(1, S.slope(zc) + promSlope(zc)), 0);
      if (!half) add(BK.pillar, x, zc - 2.5, 0, hd, 0, s & 1);
    }
    // Dune grass and sea oats (not on the walks).
    const d0 = promD(lw, z) + WALL_OFF + 0.8;
    for (let n = 0; n < 34; n++) {
      const zz = z + rng.next() * SLICE, dd = d0 + rng.next() * DUNE_W * (0.6 + 0.4 * rng.next());
      const oats = rng.next() < 0.22, v = rng.int(0, 7), h = rng.next() * 6.283;
      if (crossNear(zz, ACCESS_HALF + 0.4)) continue;
      const x = S.refX(zz) + dd;
      if (!sand(x, zz, 2) || !soil(x, zz)) continue;
      add(oats ? BK.oats : BK.tuft, x, zz, 0, h, 0.7 + rng.next() * 0.6, v);
    }
    // The real dunes further out (planting in world/cover.js): beach grass over them, Normal and High only (v % 3).
    if (city.cover) {
      const drng = createRng((0x0d43e5 ^ Math.imul(s + 7919, 2654435761)) >>> 0);
      for (let x = rx + d0 + DUNE_W + drng.next() * DUNE_STEP; x < sx - 8; x += DUNE_STEP) {
        for (let q = 0; q < SLICE; q += DUNE_STEP) {
          const px = x + (drng.next() - 0.5) * DUNE_STEP, pz = z + q + drng.next() * DUNE_STEP, v = drng.int(0, 1) * 3 + 1, h = drng.next() * 6.283, l = 0.9 + drng.next() * 0.8;
          if (coverAt(px, pz) === COVER.planting && sand(px, pz, 2)) add(drng.next() < 0.12 ? BK.oats : BK.tuft, px, pz, 0, h, l, v);
        }
      }
    }
    if (crossNear(z + 5, 0.5)) {
      // The walk over the dune at z + 5: from the wall to past the grass.
      const zc = z + 5, x = S.refX(zc) + promD(S.lawn(zc), zc) + WALL_OFF + DUNE_W / 2 + 0.5;
      if (sand(x, zc, 2) && soil(x, zc)) add(BK.walk, x, zc, 0, Math.atan2(S.slope(zc), 1), DUNE_W + 2.5, 0);
    }
    // ---- Concession blocks: rows of umbrellas with two lounge chairs
    // each, a block about 40 m long every 90 m, three rows deep, past the
    // dune (near the hotels where the lawn is narrow). One color a block. ----
    for (let band = 0; band < 3; band++) {
      const pitch = band === 1 ? 110 : band ? 150 : 80, len = band === 1 ? 50 : 40, off = 4000 + band * 45;
      const blk = Math.floor((z + off) / pitch), inBlk = (z + off) - blk * pitch;
      if (inBlk >= len) continue;
      const brng = createRng((0xb10c ^ Math.imul(blk + 101 + band * 7777, 2246822519)) >>> 0);
      const col = brng.int(0, 6);
      // Band 0 past the dune (by the hotels), band 1 by the water.
      // (Band 2 mid beach, where it is wide.)
      const mid = (sx - S.refX(z) + promD(lw, z)) / 2;
      if (band === 2 && sx - S.refX(z) - mid < 75) continue;
      const base = band === 1 ? sx - S.refX(z) - 46 - brng.next() * 10 : band ? mid - 8 + brng.next() * 6 : promD(lw, z) + WALL_OFF + DUNE_W + 6 + brng.next() * 8;
      const rows = band === 1 ? 2 : 3;
      for (let row = 0; row < rows; row++) {
        for (let q = 0; q < 2; q++) {
          const zz = z + q * 5 + 2.5 + (row & 1) * 1.2;
          if (crossNear(zz, 2.6) || towerNear(zz, 10)) continue;
          const x = S.refX(zz) + base + row * 7;
          if (!sand(x, zz, 24) || !sand(x + 1.6, zz, 24)) continue;
          add(BK.umbrella, x, zz, 0, 0, band, col);
          add(BK.lounger, x + 1.1, zz - 0.85, 0, 0, 1.9, col * 2);
          add(BK.lounger, x + 1.1, zz + 0.85, 0, 0, 1.9, col * 2 + (row & 1 ? 0 : 1));
          if (brng.next() < 0.3) add(BK.towel, x + 2.9, zz + (brng.next() - 0.5), 0, (brng.next() - 0.5) * 0.4, 1.8, brng.int(0, 7));
        }
      }
    }
    // ---- Volleyball: a court every 360 m, mid beach. ----
    if (((z % 360) + 360) % 360 === 180 && !towerNear(z, 30)) {
      const x = S.refX(z) + promD(lw, z) + WALL_OFF + DUNE_W + 52;
      if (sand(x - 6, z, 40) && sand(x + 6, z, 40) && sand(x, z - 9, 40) && sand(x, z + 9, 40) && x < sx - 45) add(BK.volley, x, z, 0, Math.atan2(sl, 1), 16, s & 1);
    }
    // ---- Towels and coolers, people's spots between the rows and the
    // water (and not on the lot sets near it: 30 to 70 m from the water). ----
    for (let n = 0; n < 5; n++) {
      const zz = z + rng.next() * SLICE, back = 24 + rng.next() * 90, pick = rng.next();
      const h = (rng.next() - 0.5) * 0.7, v = rng.int(0, 7), dz2 = rng.next();
      if (pick > 0.4 || towerNear(zz, 8)) continue;
      const x = sx - back;
      if (!sand(x, zz, 20)) continue;
      add(BK.towel, x, zz, 0, h, 1.8, v);
      if (dz2 < 0.5) add(BK.towel, x + Math.sin(h) * 0.2, zz + 1.15, 0, h + (dz2 - 0.25) * 0.3, 1.8, v + 3);
      if (dz2 > 0.3) add(BK.cooler, x - 1.3, zz + (dz2 - 0.5) * 2, 0, h, 0, v);
    }
    // ---- Surfboards: a rack of rescue boards beside each tower, and a
    // few stuck in the sand by the water. ----
    if (towerNear(z, 0.5) && !kept(sx, z)) {
      const tz = Math.round(z / TOWER_EVERY) * TOWER_EVERY;
      const tx = S.backX(tz, 22);
      for (let q = 0; q < 2; q++) {
        const x = tx + 1.5 + q * 0.9, zz = tz + 5.2 + q * 0.5;
        if (sand(x, zz, 4)) add(BK.surf, x, zz, 0, 0.3 + q * 0.25, 2.3, q === 0 ? 6 : 7);
      }
    }
    if (rng.next() < 0.11 && !towerNear(z, 12)) {
      const zz = z + 2 + rng.next() * 6, x = sx - 12 - rng.next() * 18, v = rng.int(0, 5), n2 = rng.int(1, 3), lean = rng.next();
      for (let q = 0; q < n2; q++) {
        const xq = x + q * 0.7, zq = zz + q * 0.45;
        if (sand(xq, zq, 6)) add(BK.surf, xq, zq, 0, lean * 6.283 + q * 0.4, 2.0 + 0.25 * ((v + q) % 3), (v + q) % 6);
      }
    }
    // ---- Kites over the water's edge, every 150 m or so. ----
    if (rng.next() < 0.1) {
      const x = sx - 6 - rng.next() * 20, zz = z + rng.next() * SLICE, y = 16 + rng.next() * 14;
      if (!kept(x, zz, 20)) add(BK.kite, x + 8, zz - 6, y, -0.5 + rng.next(), 1.4 + rng.next() * 0.5, rng.int(0, 5), x - 4, zz);
    }
  }
  // ---- Swim zones: in front of each tower, a line of buoys 40 m out,
  // 110 m long, and two lines of buoys from the shore out to it. ----
  for (let tz = Math.ceil(za / TOWER_EVERY) * TOWER_EVERY; tz <= zb - 60; tz += TOWER_EVERY) {
    if (tz - 60 < za) continue;
    const sx = S.shoreX(tz);
    if (!(sx - S.refX(tz) > 60) || kept(sx + 30, tz, 50)) continue;
    let ok = true;
    for (let dz = -55; dz <= 55; dz += 55) if (kept(S.shoreX(tz + dz) + 20, tz + dz, 30)) ok = false;
    if (!ok) continue;
    const out0 = 40, ax = S.backX(tz, 22);
    let px = 0, pz = 0, first = true;
    // The far line, then each side line from the far corner in to the shore.
    for (let dz = -55, i = 0; dz <= 55; dz += 5.5, i++) {
      const zz = tz + dz, x = S.shoreX(zz) + out0;
      add(BK.buoy, x, zz, 0, 0, 0, i % 4 === 0 ? 1 : 0, ax, tz);
      if (!first) add(BK.rope, (x + px) / 2, (zz + pz) / 2, 0, Math.atan2(zz - pz, x - px), Math.hypot(x - px, zz - pz), 0, ax, tz);
      px = x; pz = zz; first = false;
    }
    for (const dz of [-55, 55]) {
      const zz = tz + dz, x0 = S.shoreX(zz) + out0;
      let qx = x0;
      for (let o = out0 - 6; o >= 6; o -= 6) {
        const x = S.shoreX(zz) + o;
        add(BK.buoy, x, zz, 0, 0, 0, 2, ax, tz);
        add(BK.rope, (x + qx) / 2, zz, 0, 0, qx - x, 0, ax, tz);
        qx = x;
      }
    }
  }
  return out;
}

/** The horizon pieces off the strip (sailboats, a cruise ship): { k: 'sail' | 'ship', x, z, h, s, v }. */
export function horizonLife(city) {
  const S = city && city.beachStrip;
  if (!S) return [];
  const rng = createRng(0x5a11b0a7);
  const out = [];
  const zm = (S.z0 + S.z1) / 2, span = S.z1 - S.z0;
  // A cruise ship far out, heading north; a second one farther, south.
  out.push({ k: 'ship', x: S.shoreX(zm) + 760, z: zm - 120, h: -Math.PI / 2 - 0.08, s: 1, v: 0 });
  out.push({ k: 'ship', x: S.shoreX(S.z0 + span * 0.15) + 940, z: S.z0 + span * 0.1, h: Math.PI / 2 + 0.05, s: 0.85, v: 1 });
  for (let i = 0; i < 9; i++) {
    const z = S.z0 + span * (0.05 + 0.9 * rng.next()), x = S.shoreX(Math.max(S.z0, Math.min(S.z1, z))) + 180 + rng.next() * 520;
    out.push({ k: 'sail', x, z, h: rng.next() * 6.283, s: 0.8 + rng.next() * 0.6, v: rng.int(0, 5) });
  }
  return out;
}
