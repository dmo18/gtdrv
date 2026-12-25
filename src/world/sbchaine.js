// Chain E, Low Tide (docs/DESIGN_PLAY.md 2.4 chain E and 4, package 12):
// Auntie Brine's three boat missions off Lummus Landing. Plain data and pure
// helpers only, no three.js, no DOM: src/systems/storychaine.js registers
// the missions with game.story and runs the crates, the boats and the ferry.
//
// Places come from the map's own data (the Lummus Landing pier, the shore
// line found from city.shoreDist, Brine's kiosk of world/safehouses.js,
// fronts by name), never typed coordinates.
//   E1 Catch of the Day: five crates drifting on the swimmers' buoy line
//      north of the pier, the last one past a wave ramp that throws the
//      boat over a sand bar; land all five at the pier end in 2 minutes.
//   E2 Wake Up Call: an Anchors smuggling boat runs north along the shore
//      from 5th Street; ram it three times before the Palm Rock; two crew
//      boats peel off the hotel beaches to block; it beaches and its crew
//      run up the sand.
//   E3 Slow Boat: Brine's old ferry steams north for 3 minutes; three
//      waves of two Anchors boats, Brine calling the side; the last wave
//      brings the party barge. A stalled ferry restarts the wave only, at
//      half health.
import { housePlaces } from './safehouses.js';
import { resolvePlace } from './storyplaces.js';
import { makeSpot, RAMP_WAVE } from './stunts.js';

export const BRINE_GREEN = 0x3fb59a; // sea green (core/storyhost.js CONTACT_COLORS brine)
export const ANCHOR_VIOLET = 0x6a3fa6;
export const PIER = 'Lummus Landing';

// Brine's lines: one short line each (at most 30 characters, no dashes).
export const BRINE = {
  hello: 'Eat first. Then we sink it.',
  e1boat: 'My speedboat. Mind the paint.',
  e1go: 'Five crates. Two minutes.',
  e1crate: 'Got one. Keep going, dear.',
  e1home: 'Bring them to the pier end.',
  e1ramp: 'Hit the swell. Fly the bar.',
  e1landed: 'Landed. Lovely.',
  e1done: 'Lunch is on me. Forever.',
  e2boat: 'Boat is at the pier. Go.',
  e2go: 'Smugglers off 5th. After them!',
  e2ram: 'Ram it! Again!',
  e2block: 'Hotel boats! They block you!',
  e2stop: 'It is limping. Watch it.',
  e2beach: 'They beached it. Ha!',
  e2done: 'Their cargo is my cargo now.',
  e3boat: 'Guard my ferry. Go, dear.',
  e3go: 'Ferry out. Three minutes.',
  port: 'Port side, dear!',
  starboard: 'Starboard! Starboard!',
  astern: 'Behind us! The barge!',
  hurt: 'She is taking water!',
  barge: 'The barge! Sink it!',
  blast: 'Boom. That was their party.',
  e3done: 'The pier is ours. Eat.',
};

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);

// ---------------------------------------------------------------- shore ----
// The first point of land (or shallows) coming in from the open sea at
// world z: scanning west from the map's east edge. NaN when there is none.
export const SHORE_STEP = 2; // m
export function shoreX(city, z) {
  const c = city && city.crop;
  const x1 = c && isNum(c.x1) ? c.x1 - 10 : NaN;
  const x0 = c && isNum(c.x0) ? c.x0 : NaN;
  if (!isNum(x1) || typeof city.shoreDist !== 'function') return NaN;
  for (let x = x1; x > x0; x -= SHORE_STEP) {
    if ((city.isLand && city.isLand(x, z)) || city.shoreDist(x, z) > -1) return x;
  }
  return NaN;
}
/** True when (x, z) is open water at least `deep` m from any shore. */
export const isSea = (city, x, z, deep = 4) => !!city && typeof city.shoreDist === 'function' && city.shoreDist(x, z) < -deep && !(city.isLand && city.isLand(x, z));

// A line `off` m out from the shore, from world z0 to z1 every `step` m:
// [{ x, z, s }] where s is the meters along the line.
export function shoreLine(city, z0, z1, off, step = 25) {
  const out = [];
  const dir = z1 >= z0 ? 1 : -1;
  const n = Math.max(1, Math.floor(Math.abs(z1 - z0) / step));
  let s = 0;
  for (let i = 0; i <= n; i++) {
    const z = z0 + dir * i * step;
    const sx = shoreX(city, z);
    if (!isNum(sx)) continue;
    const p = { x: sx + off, z, s: 0 };
    if (out.length) s += Math.hypot(p.x - out[out.length - 1].x, p.z - out[out.length - 1].z);
    p.s = s;
    out.push(p);
  }
  return out;
}

/** The point `s` m along a line of shoreLine (clamped to its ends): writes out { x, z, heading }. */
export function along(line, s, out) {
  const n = line.length;
  if (s <= 0 || n < 2) {
    const a = line[0], b = line[Math.min(1, n - 1)];
    out.x = a.x; out.z = a.z; out.heading = n > 1 ? Math.atan2(b.z - a.z, b.x - a.x) : 0;
    return out;
  }
  let i = 1;
  while (i < n - 1 && line[i].s < s) i++;
  const a = line[i - 1], b = line[i];
  const seg = b.s - a.s || 1;
  const t = Math.min(1, (s - a.s) / seg);
  out.x = a.x + (b.x - a.x) * t;
  out.z = a.z + (b.z - a.z) * t;
  out.heading = Math.atan2(b.z - a.z, b.x - a.x);
  return out;
}
/** The meters along `line` of the line point nearest (x, z) (a coarse search, no allocation). */
export function nearestS(line, x, z) {
  let best = 0, bd = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1];
    const ux = b.x - a.x, uz = b.z - a.z, l2 = ux * ux + uz * uz || 1;
    let t = ((x - a.x) * ux + (z - a.z) * uz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + ux * t, pz = a.z + uz * t, d = (px - x) * (px - x) + (pz - z) * (pz - z);
    if (d < bd) { bd = d; best = a.s + (b.s - a.s) * t; }
  }
  return best;
}

function pierOf(city) {
  const piers = (city && city.piers) || [];
  const p = piers.find((q) => q && q.label === PIER) || null;
  return p && isNum(p.x0) && isNum(p.x1) ? p : null;
}

/** Where every chain E mission starts: Brine's kiosk (world/safehouses.js), a point in front of it. */
export function kioskStart(city) {
  let k;
  try { k = housePlaces(city).kiosk; } catch { k = null; }
  if (!k) return null;
  return { x: k.start.x, z: k.start.z, heading: k.start.heading, street: 'Ocean Drive' };
}
/** Brine's speedboat at the pier: on the pier's north side (the crates' side; the kiosk's slip is on the south side). */
export const BERTH_BACK = 16; // m from the pier's far end
export function berthOf(city) {
  const p = pierOf(city);
  if (!p) return null;
  return { x: p.x1 - BERTH_BACK, z: p.z0 - 3, heading: 0 };
}

// ---------------------------------------------------------------- E1 ----
export const E1_LIMIT = 120; // s: two minutes
export const E1_NEED = 5;
export const BUOY_OFF = 60; // m out from the shore: the swimmers' buoy line
export const E1_CRATE_Z = [-110, -190, -270, -350]; // m north of the pier's middle (world z offsets): crates 1 to 4
export const E1_RAMP_Z = -440; // m: the wave ramp, heading north along the buoy line
export const E1_BAR = { gap: 3, depth: 14, inshore: -8, out: 70, height: 0.5 }; // m: past the ramp's end; along the jump; from the shore line; past the buoy line; above the sea
export const E1_LAST_PAST = 26; // m past the bar's far edge: crate 5
export const CRATE_DRIFT = { amp: 4, period: 14 }; // m along the buoy line, s for a swing
export const CRATE_R = 4.5; // m: a crate this near the boat's middle comes aboard
export const DROP_R = 12; // m: the drop ring at the pier end
export const E1_MERCY_BOOST = [1, 1.07, 1.14]; // the wave ramp's launch speed share by mercy tier

/**
 * E1's layout: { pier, berth, drop { x, z, heading }, crates: [{ x, z, ux, uz, phase }],
 * ramp: spot (world/stunts.js makeSpot, water), bar { x0, x1, z0, z1, x, z, shape },
 * line (the buoy line) } or null without the pier or the shore.
 */
export function e1Layout(city) {
  const p = pierOf(city);
  const berth = berthOf(city);
  if (!p || !berth) return null;
  const zc = (p.z0 + p.z1) / 2;
  const line = shoreLine(city, zc - 40, zc + E1_RAMP_Z - 120, BUOY_OFF, 10);
  if (line.length < 4) return null;
  const at = (dz) => {
    const z = zc + dz, sx = shoreX(city, z);
    return isNum(sx) ? { x: sx + BUOY_OFF, z } : null;
  };
  const crates = [];
  for (let i = 0; i < E1_CRATE_Z.length; i++) {
    const q = at(E1_CRATE_Z[i]);
    if (!q) return null;
    crates.push({ x: q.x, z: q.z, ux: 0, uz: -1, phase: i * 1.7 });
  }
  const rq = at(E1_RAMP_Z);
  if (!rq) return null;
  const ramp = makeSpot('story_e1_wave', 'Wave ramp', rq.x, rq.z, -Math.PI / 2, RAMP_WAVE, true);
  const half = RAMP_WAVE.slope + RAMP_WAVE.top / 2;
  const bz1 = rq.z - half - E1_BAR.gap, bz0 = bz1 - E1_BAR.depth; // north is -z
  const sxBar = shoreX(city, (bz0 + bz1) / 2);
  if (!isNum(sxBar)) return null;
  const bx0 = sxBar + E1_BAR.inshore, bx1 = sxBar + BUOY_OFF + E1_BAR.out;
  const bar = {
    x0: bx0, x1: bx1, z0: bz0, z1: bz1, x: (bx0 + bx1) / 2, z: (bz0 + bz1) / 2,
    shape: { height: E1_BAR.height },
  };
  const last = at(bz0 - E1_LAST_PAST - zc);
  if (!last) return null;
  crates.push({ x: last.x, z: last.z, ux: 0, uz: -1, phase: 4 * 1.7, still: true });
  return {
    pier: { x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 },
    berth,
    drop: { x: p.x1 + 6, z: zc, heading: Math.PI },
    crates, ramp, bar, line,
    // The way round the bar's sea end (a boat that does not jump).
    round: { x: bx1 + 25, z: bar.z },
  };
}

/** Crate i at time t (s): writes out { x, z } (a slow drift along the buoy line; the last one sits still behind the bar). */
export function crateAt(L, i, t, out) {
  const c = L.crates[i];
  const k = c.still ? 0 : CRATE_DRIFT.amp * Math.sin((2 * Math.PI * t) / CRATE_DRIFT.period + c.phase);
  out.x = c.x + c.ux * k;
  out.z = c.z + c.uz * k;
  return out;
}
/** True when (x, z) is over the sand bar. */
export const onBar = (L, x, z) => !!L && x >= L.bar.x0 && x <= L.bar.x1 && z >= L.bar.z0 && z <= L.bar.z1;

export function e1Stages(L) {
  return [
    { key: 'boat', kind: 'board', text: 'Take Brine\'s speedboat', vehicle: 'speedboat', checkpoint: true },
    {
      key: 'crates', kind: 'hold', text: 'Crates landed 0 of 5', hold: 1 / 60, limit: E1_LIMIT, need: E1_NEED, craft: true, vehicle: 'speedboat',
      pose: { x: L.drop.x, z: L.drop.z, heading: L.drop.heading, vehicle: 'speedboat' }, checkpoint: true,
    },
  ];
}
/** E1's objective line: "Crates landed 2 of 5, 1 aboard". */
export const e1Line = (landed, need, aboard) => 'Crates landed ' + landed + ' of ' + need + (aboard > 0 ? ', ' + aboard + ' aboard' : '');

// ---------------------------------------------------------------- E2 ----
export const E2_FROM = { street: 'Ocean Drive', cross: '5th Street' };
export const E2_EDEN = { street: 'Collins Avenue', front: 'Palm Rock' };
export const E2_HOTEL = { street: 'Collins Avenue', front: 'Grand Crescent Hotel' };
export const E2_OFF = 70; // m out from the shore: the smuggler's line
export const E2_PAST = 50; // m north of the Palm Rock: "past 46th"
export const E2_LEAD = 70; // m: the smuggler's start ahead of the player's
export const E2_RAMS = 3;
export const E2_LOSE = 200; // m ahead ...
export const E2_LOSE_S = 8; // ... for this long: a miss
export const E2_PACE = 0.72; // the smuggler's throttle (speedboat top 30 m/s: about 21.6)
export const E2_RAM_MIN = 4; // m/s of closing speed that counts as a ram
export const E2_RAM_COOL = 1.2; // s between two rams that count
export const E2_STOP_HEALTH = 0.3; // shot below this share of its health: stopped too
export const E2_BLOCK_AHEAD = 180; // m ahead of the smuggler on its line: where a hotel boat peels off
export const E2_BEACH_S = 2; // s the crew take up the sand: then done
export const E2_THIRDS = 3;

/**
 * E2's layout: { line (the smuggler's line from 5th Street north), start (the
 * player's goto at 5th), past (world z: past 46th), eden, hotel (front points),
 * thirds: [s0, s1, s2] (meters along the line where each third starts) } or null.
 */
export function e2Layout(city) {
  const from = resolvePlace(city, E2_FROM);
  const eden = resolvePlace(city, E2_EDEN);
  const hotel = resolvePlace(city, E2_HOTEL);
  if (!from || !eden || !hotel) return null;
  const past = eden.z - E2_PAST;
  const line = shoreLine(city, from.z, past - 60, E2_OFF, 25);
  if (line.length < 10) return null;
  const total = line[line.length - 1].s;
  const thirds = [];
  for (let i = 0; i < E2_THIRDS; i++) thirds.push(Math.round((total * i) / E2_THIRDS));
  const st = { x: 0, z: 0, heading: 0 };
  along(line, 0, st);
  return {
    line, total, thirds, past,
    eden: { x: eden.x, z: eden.z }, hotel: { x: hotel.x, z: hotel.z },
    start: { x: st.x - Math.cos(st.heading) * E2_LEAD, z: st.z - Math.sin(st.heading) * E2_LEAD, heading: st.heading },
  };
}
/** Where the player restarts a third: E2_LEAD m behind the smuggler's start of that third. */
export function e2Pose(L, third) {
  const p = along(L.line, L.thirds[third], { x: 0, z: 0, heading: 0 });
  return { x: p.x - Math.cos(p.heading) * E2_LEAD, z: p.z - Math.sin(p.heading) * E2_LEAD, heading: p.heading, vehicle: 'speedboat' };
}
export function e2Stages(L) {
  const out = [
    { key: 'boat', kind: 'board', text: 'Take Brine\'s speedboat', vehicle: 'boat', checkpoint: true },
    { key: 'out', kind: 'goto', text: 'Out to 5th Street', x: L.start.x, z: L.start.z, r: 30, mode: 'boat', craft: true, vehicle: 'boat', checkpoint: true },
  ];
  for (let i = 0; i < E2_THIRDS; i++) {
    out.push({
      key: 'third' + i, kind: 'hold', text: 'Ram the smuggler: 0 of 3', hold: 1 / 60, need: E2_RAMS, craft: true, vehicle: 'boat',
      pose: e2Pose(L, i), checkpoint: true,
    });
  }
  out.push({ key: 'beach', kind: 'hold', text: 'They beached it', hold: E2_BEACH_S, vehicle: 'boat' });
  return out;
}
export const e2Line = (rams, need) => 'Ram the smuggler: ' + rams + ' of ' + need;
export const E2_AWAY = 'It got 650 ft ahead';
export const E2_GONE = 'It got past 46th';

// ---------------------------------------------------------------- E3 ----
export const FERRY_SPEC = 'fisher'; // Brine's old ferry: the slow work boat body, in her green
export const FERRY_SPEED = 5; // m/s
export const FERRY_OFF = 110; // m out from the shore: the ferry's line north
export const FERRY_HEALTH = 100;
export const FERRY_FLOOR = 0.5; // share of full health a stalled ferry restarts its wave with
export const FERRY_HIT_R = 20; // m: an Anchors boat this near the ferry hurts it
export const FERRY_DPS = 1.25; // health per second per Anchors boat that near (times the mercy ease)
export const WAVE_S = 60; // s a wave lasts: three of them, the 3 minutes
export const WAVE_DIST = 120; // m from the ferry a wave starts
export const BOAT_HITS = { speedboat: 2, jetski: 1, yacht: 4 }; // rams that sink an Anchors boat
export const BLAST_LAYERS = 10; // the party barge goes down in this many blasts
export const BLAST_GAP = 0.1; // s between two
export const SINK_S = 3; // s a sunk boat takes to go under

// The three waves: when (s from the ferry's start), the side Brine calls, the boats (at most 2: DESIGN_PLAY 5.1).
export const WAVES = [
  { at: 0, side: 'port', boats: ['speedboat', 'jetski'] },
  { at: WAVE_S, side: 'starboard', boats: ['speedboat', 'speedboat'] },
  { at: 2 * WAVE_S, side: 'astern', boats: ['yacht', 'jetski'], barge: 0 },
];
export const WAVE_COUNT = WAVES.length;
export const SIDE_LINE = { port: BRINE.port, starboard: BRINE.starboard, astern: BRINE.astern };

/** The wave running at ferry time t (s): 0, 1 or 2 (the last one after its start). */
export function waveAt(t) {
  let w = 0;
  for (let i = 0; i < WAVES.length; i++) if (t + 1e-9 >= WAVES[i].at) w = i;
  return w;
}
/** The ferry time a wave (re)starts at. */
export const waveStart = (w) => WAVES[Math.max(0, Math.min(WAVES.length - 1, w | 0))].at;
/** The ferry's health after a miss in its wave: at least FERRY_FLOOR of full (a stall restarts at half). */
export const ferryRestartHealth = (h, max = FERRY_HEALTH) => Math.max(isNum(h) ? Math.min(h, max) : 0, max * FERRY_FLOOR);
/** The ferry's health after dt s with `near` Anchors boats at it (never below 0). */
export const ferryDamage = (h, near, dt, ease = 1) => Math.max(0, h - FERRY_DPS * near * ease * dt);

/** E3's layout: { line (the ferry's route), start { x, z, heading } } or null. */
export function e3Layout(city) {
  const p = pierOf(city);
  if (!p) return null;
  const zc = (p.z0 + p.z1) / 2;
  const route = shoreLine(city, zc - 60, zc - 60 - (FERRY_SPEED * WAVE_S * WAVES.length + 200), FERRY_OFF, 25);
  if (route.length < 10) return null;
  // From the pier's end out to the line.
  const first = { x: p.x1 + 25, z: zc, s: 0 };
  const line = [first];
  for (const q of route) {
    const last = line[line.length - 1];
    line.push({ x: q.x, z: q.z, s: last.s + Math.hypot(q.x - last.x, q.z - last.z) });
  }
  return { line, start: { x: first.x, z: first.z, heading: Math.atan2(line[1].z - first.z, line[1].x - first.x) }, total: line[line.length - 1].s };
}
/** The ferry at ferry time t (s): writes out { x, z, heading }. */
export const ferryAt = (L, t, out) => along(L.line, Math.max(0, t) * FERRY_SPEED, out);

/**
 * Where Anchors boat k of wave w starts, beside the ferry at (fx, fz, fh):
 * port (left), starboard (right) or astern, WAVE_DIST out, the two boats 30 m
 * apart; walked out to sea when that is ashore. Writes out { x, z, heading }.
 */
export function waveSpawn(city, w, k, fx, fz, fh, out) {
  const side = WAVES[w].side;
  const fwx = Math.cos(fh), fwz = Math.sin(fh), rx = -fwz, rz = fwx;
  let dx, dz;
  if (side === 'port') { dx = -rx; dz = -rz; } else if (side === 'starboard') { dx = rx; dz = rz; } else { dx = -fwx; dz = -fwz; }
  const sep = (k === 0 ? -15 : 15);
  let x = fx + dx * WAVE_DIST + (side === 'astern' ? rx : fwx) * sep;
  let z = fz + dz * WAVE_DIST + (side === 'astern' ? rz : fwz) * sep;
  for (let i = 0; i < 40 && !isSea(city, x, z, 12); i++) { x += 5; } // east is the open sea
  out.x = x; out.z = z; out.heading = Math.atan2(fz - z, fx - x);
  return out;
}

export function e3Stages(L) {
  const out = [
    { key: 'boat', kind: 'board', text: 'Take Brine\'s speedboat', vehicle: 'boat', checkpoint: true },
    { key: 'meet', kind: 'goto', text: 'Meet the ferry', x: L.start.x, z: L.start.z, r: 35, mode: 'boat', craft: true, vehicle: 'boat', checkpoint: true },
  ];
  for (let w = 0; w < WAVES.length; w++) {
    out.push({ key: 'wave' + w, kind: 'hold', text: 'Wave ' + (w + 1) + ' of 3: guard her', hold: WAVE_S, craft: true, vehicle: 'boat', checkpoint: true, wave: w });
  }
  return out;
}
export const E3_STALL = 'The ferry stalled';
export const e3Line = (w, health, left) => 'Wave ' + (w + 1) + '/3: ferry ' + Math.max(0, Math.round(health)) + '%' + (left > 0 ? ', ' + left + ' left' : '');

/** Every line chain E shows (for the length test). */
export function chainELines() {
  const out = Object.values(BRINE);
  const L1 = { drop: { x: 0, z: 0, heading: 0 } };
  const L2 = { start: { x: 0, z: 0 }, line: [{ x: 0, z: 0, s: 0 }, { x: 0, z: -100, s: 100 }], thirds: [0, 30, 60] };
  const L3 = { start: { x: 0, z: 0 } };
  for (const s of [...e1Stages(L1), ...e2Stages(L2), ...e3Stages(L3)]) out.push(s.text);
  out.push(e1Line(5, 5, 4), e2Line(3, 3), e3Line(2, 100, 2), E2_AWAY, E2_GONE, E3_STALL);
  return out;
}
