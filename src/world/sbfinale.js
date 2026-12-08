// The finale (docs/DESIGN_PLAY.md 2.4 chain A rows A4 and A5, 3.5, 4 package
// 14): A4 Counting Night and A5 High Tide, Marla's phone taunts, the nightly
// fireworks over Lummus Park and the last three street encounters (Stage
// Fright, Tip-Off, Raid). Plain data and pure rules only: no three.js, no
// DOM, no clock, no randomness of its own (a caller passes createRng
// streams in). src/systems/storyfinale.js registers A4 and A5 with
// game.story and runs the cars, boats and the helicopter; the encounters
// are run by src/systems/encounters.js.
//
//   A4 Counting Night  night; the Anchors' cash van leaves Club Undertow
//                      north on Collins with two escort cars ahead of it.
//                      Ram it until it smokes before 23rd Street, take the
//                      wheel and bring it to Lummus Landing with three stars
//   A5 High Tide       three acts with a checkpoint each: the car (catch
//                      Marla's violet limousine up Collins to the
//                      Grand Crescent past an Anchors roadblock, Pip's tow
//                      truck on a side street, Kip's fireworks, Nia's
//                      flashes), the helicopter (Toad's, on the beach: follow
//                      her speedboat out to sea), the boat (drop into
//                      Brine's speedboat and ram her yacht three times before
//                      it passes the last buoy). Marla goes into the sea.
//
// Every place comes from the map (street names, named fronts, the shore),
// never typed coordinates. Every scripted car and boat runs on a fixed line
// (no mission depends on the traffic or police AI driving well).
import { resolvePlace } from './storyplaces.js';
import { b4Course } from './sbpinks.js';
import { makeLine, pointAt } from './sbchainf.js';
import { shoreX, isSea } from './sbchaine.js';

export const STEP = 1 / 60;
export const ANCHOR_VIOLET = 0x6a3fa6;
export const TANGERINE = 0xff9a3c; // Oda's color
export const BRINE_GREEN = 0x3fb59a;
export const TOAD_BLUE = 0x7ec8f2;
export const TOW_YELLOW = 0xe8b923;
export const FLASH_WHITE = 0xf4f4ff;

// ---- the lines (each at most 30 characters, no dashes) ----
export const ODA4 = {
  a4: 'Cash van, two escorts. Go.',
  roll: 'They roll. Catch the van.',
  ram: 'Again! It is smoking.',
  stop: 'It pulled over. Take it!',
  take: 'Three stars. To the pier!',
  pier: 'Brine has a tarp ready.',
  done: 'Counting night. We counted.',
};
export const A5L = {
  a5: 'Marla is leaving. Not today.',
  roll: 'Oda: There goes the limo!',
  pip: 'Pip: Side street is closed.',
  kip: 'Kip: Fireworks, on cue!',
  nia: 'Nia: Smile, Marla!',
  block: 'Oda: Roadblock. Curb lane!',
  hotel: 'She runs for the beach!',
  heli: 'Toad: Copter on the sand!',
  boat: 'Toad: She took a boat. Eek.',
  yacht: 'Toad: A yacht. Of course.',
  brine: 'Brine: Boat below, dear!',
  drop: 'Toad: I will park it. Maybe.',
  ram: 'Brine: Again! Hit her again!',
  sea: 'Marla: Not over. Probably.',
  done: 'Oda: Room 6 is yours. Free.',
};
// Marla's taunts by phone: the first finish of each listed mission (the end
// of each chain, A3's first and A4).
export const TAUNTS = {
  A3: 'Marla: That car is mine, dear.',
  A4: 'Marla: Keep the cash. For now.',
  B4: 'Marla: My champion had a cold.',
  C4: 'Marla: Fireworks? How common.',
  D4: 'Marla: I will buy the paper.',
  E3: 'Marla: Boats sink, sweetie.',
  F4: 'Marla: Orange? Not my color.',
};
export const TAUNT_DELAY = 5; // s after the result card opens (it shows for 4 s)

// Miss lines (the runner's failText).
export const A4_PASSED = 'The van passed 23rd';
export const A4_WRECK = 'Van wrecked. Back at it';
export const A5_LIMO_AWAY = 'Marla got away';
export const A5_BOAT_AWAY = 'Her boat got away';
export const A5_BUOY = 'The yacht passed the buoy';
export const OUT_LINE = 'Back in the craft';

// ---- A4 Counting Night ----
export const A4_HOUR = 22;
export const A4_CAR = 'muscle'; // Oda's car at the start
export const VAN_SPEC = 'van';
export const ESCORT_SPEC = 'sedan';
export const A4_PACE = 11; // m/s the convoy drives (about 25 mph)
export const A4_AHEAD = 70; // m along Collins from the start ring: where the van waits
export const ESCORT_GAP = 18; // m ahead of the van: each escort in turn
export const A4_RAMS = 3; // rams that make the van smoke and pull over
export const RAM_MIN = 3; // m/s of impact that counts as a ram (core/encounters.js RAM_MIN)
export const RAM_COOL = 1; // s between two rams that count
export const VAN_LEFT = 0.5; // share of its health the van keeps after the rams (half: the retry's van too)
export const PULL_S = 1.5; // s the smoking van takes to pull to the curb
export const PULL_SIDE = 2.5; // m toward the curb it ends up
export const A4_STARS = 3;
export const A4_PIER = { street: 'Ocean Drive', front: 'Lummus Landing' };
export const A4_DELIVER_R = 12; // m: the pier's ring

/** Rams the van needs with the mercy ease (1, 0.9, 0.8): 3, 3, 2. */
export const ramsNeed = (ease = 1) => Math.max(1, Math.round(A4_RAMS * (ease > 0 ? ease : 1)));
export const a4RamLine = (n, need = A4_RAMS) => 'Ram the cash van: ' + Math.min(n, need) + ' of ' + need;

/** A ram that counts: hard enough and not inside the cool down after the last one. */
export const ramCounts = (impact, sinceLast, cool = RAM_COOL) => impact >= RAM_MIN && sinceLast >= cool;

/**
 * The convoy after a miss (it passed 23rd): back where it waited. The
 * van at `s0`, the escorts ESCORT_GAP and twice that ahead. `out` gets
 * [van, escort 1, escort 2] path meters.
 */
export function convoyStart(s0, out) {
  out[0] = s0; out[1] = s0 + ESCORT_GAP; out[2] = s0 + 2 * ESCORT_GAP;
  return out;
}

export function a4Stages(P) {
  return [
    { key: 'board', kind: 'board', text: 'Get in Oda\'s car', vehicle: A4_CAR, checkpoint: true },
    { key: 'ram', kind: 'wait', text: a4RamLine(0), wait: 3600, beat: true, craft: true, checkpoint: true, failText: A4_PASSED },
    { key: 'take', kind: 'wait', text: 'Take the cash van', wait: 3600, beat: true, checkpoint: true },
    { key: 'pier', kind: 'deliver', text: 'Van to Lummus Landing', x: P.pier.x, z: P.pier.z, r: A4_DELIVER_R, stop: true, craft: true, vehicle: VAN_SPEC, keepHeat: true, failText: A4_WRECK },
  ];
}

// ---- A5 High Tide ----
export const A5_CAR = 'sports';
export const LIMO_SPEC = 'suv'; // the longest black car body there is, in her violet
export const A5_FROM = '23rd Street'; // the ring on Collins: the run to the Grand Crescent is about 2.2 km
export const A5_TOW_STREETS = ['26th Street', '25th Street', '24th Street', '27th Street', '28th Street'];
export const LIMO_PACE = 20; // m/s (about 45 mph)
export const LIMO_AHEAD = 60; // m north of the start ring: where she waits
export const LIMO_GO = 25; // m: she sets off once the player is this near ...
export const LIMO_GO_S = 3; // ... or this long after the stage starts
export const CATCH_R = 30; // m from the stopped limo: caught
export const CATCH_S = 1.5; // s that near
export const LIMO_LOSE = 200; // m ahead ...
export const LOSE_S = 8; // ... for this long: a miss
export const FLASHES = 3; // Nia's flashes along the run
export const FIRE_MARKS = 3; // Kip's fireworks along the run
export const A5_HELI = 'heli';
export const BOAT_PACE = 14; // m/s Marla's speedboat
export const BOAT_OUT = 230; // m off the shore: her run out, then south
export const BOAT_SOUTH = 320; // m south along that line before the yacht
export const FOLLOW_R = 170; // m (flat) from her boat: following
export const FOLLOW_LOSE = 420; // m: further than this for LOSE_S is a miss (her boat starts about 280 m from the copter, past the hotel)
export const DROP_R = 18; // m (flat) from Brine's boat ...
export const DROP_H = 16; // ... and at most this high over the sea: drop in
export const BRINE_SIDE = 55; // m toward the shore from the yacht: Brine's boat waits
export const YACHT_SPEC = 'yacht';
export const YACHT_PACE = 5; // m/s
export const YACHT_RUN = 900; // m south from her start: the last buoy
export const YACHT_RAMS = 3;
export const YACHT_RAM_MIN = 3; // m/s
export const YACHT_RAM_COOL = 1.2; // s
export const SPLASH_S = 2.5; // s of Marla in the sea before the card

export const yachtLine = (n, need = YACHT_RAMS) => 'Act 3: ram the yacht ' + Math.min(n, need) + ' of ' + need;
/** Yacht rams needed with the mercy ease: 3, 3, 2. */
export const yachtNeed = (ease = 1) => Math.max(1, Math.round(YACHT_RAMS * (ease > 0 ? ease : 1)));

/**
 * A run of seconds over a limit in a row: c.t grows while `far`, back to 0
 * when not. True once it reaches `limit` (longer by 1 / ease with mercy).
 */
export function loseStep(c, far, dt, limit = LOSE_S, ease = 1) {
  c.t = far ? c.t + dt : 0;
  return c.t + 1e-9 >= limit * (ease > 0 && ease < 1 ? 1 / ease : 1);
}

/** Over (in the air near) Brine's boat: flat distance and height above the sea. */
export const overBoat = (hx, hy, hz, bx, bz, sea = 0, ease = 1) => {
  const k = ease > 0 && ease < 1 ? 1 / ease : 1;
  const dx = hx - bx, dz = hz - bz;
  return dx * dx + dz * dz <= DROP_R * DROP_R * k * k && hy - sea <= DROP_H * k;
};

export function a5Stages() {
  return [
    { key: 'board', kind: 'board', text: 'Get in Oda\'s car', vehicle: A5_CAR, checkpoint: true },
    { key: 'limo', kind: 'wait', text: 'Act 1: catch Marla\'s limo', wait: 3600, beat: true, craft: true, checkpoint: true, failText: A5_LIMO_AWAY },
    { key: 'heli', kind: 'board', text: 'Act 2: Toad\'s copter', vehicle: A5_HELI, checkpoint: true },
    { key: 'follow', kind: 'wait', text: 'Follow her speedboat', wait: 3600, beat: true, craft: true, vehicle: A5_HELI, checkpoint: true, failText: A5_BOAT_AWAY },
    { key: 'drop', kind: 'wait', text: 'Drop into Brine\'s boat', wait: 3600, beat: true, craft: true, vehicle: A5_HELI },
    { key: 'yacht', kind: 'wait', text: yachtLine(0), wait: 3600, beat: true, craft: true, vehicle: 'boat', checkpoint: true, failText: A5_BUOY },
    { key: 'sea', kind: 'wait', text: 'Marla goes in the sea', wait: SPLASH_S },
  ];
}

// ---- places ----

// A line of b4Course (pts with path meters ps) from path meters s0 to s1 as
// a makeLine (every 10 m), so reading it allocates nothing.
function sampleLine(line, s0, s1) {
  const pts = [];
  const at = (s) => {
    const { pts: P, ps } = line;
    let i = 1;
    while (i < P.length - 1 && ps[i] < s) i++;
    const a = P[i - 1], b = P[i], span = ps[i] - ps[i - 1] || 1;
    const k = Math.max(0, Math.min(1, (s - ps[i - 1]) / span));
    return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k };
  };
  for (let s = s0; s < s1; s += 10) pts.push(at(s));
  pts.push(at(s1));
  return makeLine(pts);
}

/** Path meters along a b4Course line of the line point nearest (x, z). */
export function nearestPathS(line, x, z) {
  const { pts, ps } = line;
  let best = 0, bd = Infinity;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const ux = b.x - a.x, uz = b.z - a.z, l2 = ux * ux + uz * uz || 1;
    let t = ((x - a.x) * ux + (z - a.z) * uz) / l2;
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const px = a.x + ux * t - x, pz = a.z + uz * t - z, d = px * px + pz * pz;
    if (d < bd) { bd = d; best = ps[i - 1] + (ps[i] - ps[i - 1]) * t; }
  }
  return best;
}

function clearGround(city, x, z) {
  return (!city.isGround || city.isGround(x, z)) && !(city.inBuilding && city.inBuilding(x, z)) && !(city.onRoad && city.onRoad(x, z));
}

/**
 * A4's places: { start (the ring, at Club Undertow), car (Oda's car in the
 * lane), line (makeLine: Collins north from the club to past 23rd),
 * vanS (meters along it where the van waits), stopS (23rd Street), pier }
 * or null.
 */
export function a4Places(city) {
  const course = b4Course(city);
  if (!course || !course.player) return null;
  const club = resolvePlace(city, { street: 'Collins Avenue', front: 'Club Undertow' });
  const c23 = resolvePlace(city, { street: 'Collins Avenue', cross: '23rd Street' });
  const pier = resolvePlace(city, A4_PIER);
  if (!club || !c23 || !pier) return null;
  const L = course.player;
  const s0 = nearestPathS(L, club.x, club.z), s23 = nearestPathS(L, c23.x, c23.z);
  if (!(s23 > s0 + 400)) return null;
  const line = sampleLine(L, s0, s23 + 40);
  const car = { x: 0, z: 0, heading: 0 };
  pointAt(line, 0, car);
  const start = { x: car.x, z: car.z, heading: car.heading, street: 'Collins Avenue' };
  return { start, car, line, vanS: A4_AHEAD, stopS: s23 - s0, pier: { x: pier.x, z: pier.z, heading: pier.heading } };
}

/**
 * A5's places, or null when one is missing:
 *   start   the ring on Collins at 23rd Street (Oda's car there)
 *   limo    makeLine up Collins (the curb lane, open past the roadblock) to the Grand Crescent
 *   block   the Anchors' roadblock [{ x, z, heading }] (b4Course's, before 30th)
 *   tow     Pip's tow truck across a side street north of the start, or null
 *   heli    Toad's helicopter on the sand by the hotel { x, z, heading }
 *   boat    makeLine: Marla's speedboat from the hotel beach out to sea and south
 *   yacht   makeLine: her yacht south along the shore to the last buoy
 *   brine   where Brine's boat waits { x, z, heading }
 *   flashes, fires: meters along the limo line where Nia flashes and Kip fires
 */
export function a5Places(city) {
  const course = b4Course(city);
  if (!course || !course.lines || !course.lines[0]) return null;
  const c0 = resolvePlace(city, { street: 'Collins Avenue', cross: A5_FROM });
  const hotel = resolvePlace(city, { street: 'Collins Avenue', front: 'Grand Crescent Hotel' });
  if (!c0 || !hotel) return null;
  const curb = course.lines[0];
  const s0 = nearestPathS(curb, c0.x, c0.z);
  const end = course.endS;
  if (!(end > s0 + 1000)) return null;
  const limo = sampleLine(curb, s0, end);
  const start = { x: 0, z: 0, heading: 0 };
  const sp = course.player ? nearestPathS(course.player, c0.x, c0.z) : 0;
  pointAt(course.player ? sampleLine(course.player, sp, sp + 20) : limo, 0, start);
  // Pip's tow truck: across the first side street north of the start where it meets Collins (a lane point of it).
  let tow = null;
  for (const name of A5_TOW_STREETS) {
    const t = resolvePlace(city, { street: name, cross: 'Collins Avenue' });
    if (t && t.how === 'cross') { tow = { x: t.x, z: t.z, heading: t.heading, street: name }; break; }
  }
  // Toad's helicopter: clear sand near the limo's last point, the sea side first.
  const last = { x: 0, z: 0, heading: 0 };
  pointAt(limo, limo.total, last);
  let heli = null;
  for (let r = 30; r <= 200 && !heli; r += 6) {
    for (let k = 0; k < 16 && !heli; k++) {
      const a = (k / 16) * Math.PI * 2;
      const x = last.x + Math.cos(a) * r, z = last.z + Math.sin(a) * r;
      if (x < last.x) continue; // the sea side (east) of Collins
      if (clearGround(city, x, z) && clearGround(city, x + 7, z) && clearGround(city, x - 7, z) && clearGround(city, x, z + 7) && clearGround(city, x, z - 7)) heli = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10, heading: -Math.PI / 2 };
    }
  }
  if (!heli) return null;
  // Marla's speedboat: from the water off the hotel, out east, then south.
  const sx = shoreX(city, hotel.z);
  if (!Number.isFinite(sx)) return null;
  const b0 = { x: sx + 30, z: hotel.z }, b1 = { x: sx + BOAT_OUT, z: hotel.z };
  const sx2 = shoreX(city, hotel.z + BOAT_SOUTH);
  const b2 = { x: (Number.isFinite(sx2) ? sx2 : sx) + BOAT_OUT, z: hotel.z + BOAT_SOUTH };
  const pts = [b0];
  for (let k = 1; k <= 8; k++) pts.push({ x: b0.x + (b1.x - b0.x) * k / 8, z: b0.z });
  for (let k = 1; k <= 8; k++) pts.push({ x: b1.x + (b2.x - b1.x) * k / 8, z: b1.z + (b2.z - b1.z) * k / 8 });
  for (const p of pts) if (!isSea(city, p.x, p.z, 3)) return null;
  const boat = makeLine(pts);
  // The yacht: from just past the boat's end, south along the shore BOAT_OUT m out.
  const ys = [];
  for (let d = 40; d <= YACHT_RUN + 40; d += 25) {
    const z = b2.z + d, x = shoreX(city, z);
    if (!Number.isFinite(x)) continue;
    const p = { x: x + BOAT_OUT, z };
    if (!isSea(city, p.x, p.z, 3)) return null;
    ys.push(p);
  }
  if (ys.length < 10) return null;
  const yacht = makeLine(ys);
  const y0 = { x: 0, z: 0, heading: 0 };
  pointAt(yacht, 0, y0);
  const brine = { x: y0.x - BRINE_SIDE, z: y0.z - 20, heading: Math.PI / 2 };
  if (!isSea(city, brine.x, brine.z, 3)) brine.x = y0.x - 25;
  const flashes = [], fires = [];
  for (let i = 0; i < FLASHES; i++) flashes.push(Math.round(limo.total * (i + 1) / (FLASHES + 1)));
  for (let i = 0; i < FIRE_MARKS; i++) fires.push(Math.round(limo.total * (i + 0.5) / FIRE_MARKS));
  return {
    start: { x: start.x, z: start.z, heading: start.heading, street: 'Collins Avenue' },
    limo, block: course.block || [], tow, heli, boat, yacht, brine, flashes, fires, hotel: { x: hotel.x, z: hotel.z },
  };
}

// ---- the nightly fireworks over Lummus Park (2.4 C4 and A5 rewards) ----
export const FIRE_HOUR = 21; // 9 at night
export const FIRE_SHOW = 60; // s of game time the show lasts
export const FIRE_GAP = [0.8, 1.8]; // s between two bursts (from the caller's rng)
export const FIRE_UP = [38, 62]; // m above the sand
export const FIRE_SPREAD = 70; // m along the beach either way
export const FIRE_COLORS = [0xff9a3c, 0xf2cf3a, 0x7ec8f2, 0xe0474c, 0x3fb59a, 0xf4f4ff, 0xc98cff];
export const FIRE_PLACE = { street: 'Ocean Drive', front: 'Lummus Park lawn' };
export const FIRE_OUT = 90; // m east of the lawn's lane point: over the sand

/** The nightly show is on once C4 or A5 is done (2.4: "Nightly fireworks start here if A5 is not done"). */
export const fireworksEarned = (st) => !!(st && st.done && (Object.hasOwn(st.done, 'C4') || Object.hasOwn(st.done, 'A5')));

/** True when the clock passed `hour` going from h0 to h1 (one step; across midnight too). */
export function crossedHour(h0, h1, hour) {
  if (!Number.isFinite(h0) || !Number.isFinite(h1) || h0 === h1) return false;
  if (h1 >= h0) return h0 < hour && hour <= h1;
  return hour > h0 || hour <= h1; // wrapped past 24
}

/** A show's state: seconds left, seconds to the next burst, bursts so far. */
export const createShow = () => ({ left: 0, next: 0, bursts: 0 });
export function startShow(sh, seconds = FIRE_SHOW) {
  sh.left = seconds; sh.next = 0;
  return sh;
}
/**
 * One step of a show. `rng` is the caller's createRng stream. Returns true
 * when a burst is due now; `out` gets { x, y, z (offsets from the place),
 * color }.
 */
export function showStep(sh, dt, rng, out) {
  if (!(sh.left > 0)) return false;
  sh.left -= dt;
  sh.next -= dt;
  if (sh.next > 0) return false;
  sh.next = rng.range(FIRE_GAP[0], FIRE_GAP[1]);
  out.x = rng.range(-20, 20);
  out.z = rng.range(-FIRE_SPREAD, FIRE_SPREAD);
  out.y = rng.range(FIRE_UP[0], FIRE_UP[1]);
  out.color = FIRE_COLORS[Math.floor(rng.next() * FIRE_COLORS.length) % FIRE_COLORS.length];
  sh.bursts++;
  return true;
}

// ---- the last three street encounters (3.5) ----
// Offered by the director of systems/encounters.js once unlocked, in place
// of one of the first four (a share of due offers, from their own stream).
export const LATE_KINDS = ['stagefright', 'tipoff', 'raid'];
export const LATE_SEED = 61616;
export const LATE_SHARE = 0.4; // of due offers, once at least one late kind is unlocked
export const LATE_LIMIT = { stagefright: 40, tipoff: 30, raid: 60 };
export const LATE_ENGAGE = { stagefright: 60, tipoff: 60, raid: 70 };
export const LATE_PAY = { stagefright: 350, tipoff: 300, raid: 600 };
export const LATE_COLOR = { stagefright: 0xf2cf3a, tipoff: 0xe0474c, raid: 0x6a3fa6 };
export const LATE_LINE = {
  stagefright: 'Stage Fright: jump the ramp',
  tipoff: 'Tip-Off: photo of the Anchor',
  raid: 'Raid: see the Anchors off',
};
export const LATE_PRAISE = {
  stagefright: ['Kip: The back rows saw that!', 'Kip: Clean landing. Bigger!'],
  tipoff: ['Nia: In focus. It happened.', 'Nia: Front page, that one.'],
  raid: ['The flag stays down. Yours.', 'Raid seen off. Nice.'],
};
export const LATE_IGNORE = 20; // s without going for it: gone
export const LATE_GONE = 260; // m from the player: gone
export const TIP_R = 30; // m: the photo must be this near
export const TIP_CONE = 0.6; // rad either side of the camera's heading
export const RAID_CREW = 3;
export const STAGE_RAMP = { slope: 6, top: 3, height: 1.6, width: 4.2 }; // Kip's ramp truck's ramp

/** Is a late kind unlocked? st: the story state; turfHere: the turf of the player's district. */
export function lateUnlocked(kind, st, turfHere = 0) {
  const done = st && st.done ? st.done : {};
  if (kind === 'stagefright') return Object.hasOwn(done, 'C1');
  if (kind === 'tipoff') return Object.hasOwn(done, 'D1');
  if (kind === 'raid') return turfHere >= 100;
  return false;
}

/** The late encounter state (one, reused). */
export const createLate = () => ({ kind: '', t: 0, limit: 0, engaged: false, result: '' });
export function startLate(e, kind) {
  e.kind = kind; e.t = 0; e.limit = LATE_LIMIT[kind] || 30; e.engaged = false; e.result = '';
  return e;
}
/** Facts for stepLate (one, reused by the system). */
export const createLateFacts = () => ({ dist: 0, lost: false, jumped: false, bad: false, shot: false, out: 0 });

/**
 * One step of a late encounter: '' while it runs, 'won' or 'gone'.
 *   stagefright  won on a clean landing off Kip's ramp; a bad one: gone
 *   tipoff       won on a photo of the Anchor inside TIP_R, in view
 *   raid         won when the raiders are all out
 */
export function stepLate(e, dt, f) {
  if (e.result) return e.result;
  e.t += dt;
  if (f.lost) return (e.result = 'gone');
  if (!e.engaged && f.dist <= LATE_ENGAGE[e.kind]) e.engaged = true;
  if (e.kind === 'stagefright') {
    if (f.jumped) return (e.result = 'won');
    if (f.bad) return (e.result = 'gone');
  } else if (e.kind === 'tipoff') {
    if (f.shot) return (e.result = 'won');
  } else if (e.kind === 'raid') {
    if (f.out >= RAID_CREW) return (e.result = 'won');
  }
  if (!e.engaged && e.t >= LATE_IGNORE) return (e.result = 'gone');
  if (f.dist > LATE_GONE) return (e.result = 'gone');
  if (e.t >= e.limit) return (e.result = 'gone');
  return '';
}

/** In the photo: near enough and inside the cone of the camera's heading. */
export function inShot(px, pz, camHeading, tx, tz) {
  const dx = tx - px, dz = tz - pz, d2 = dx * dx + dz * dz;
  if (d2 > TIP_R * TIP_R) return false;
  if (d2 < 1) return true;
  let a = Math.atan2(dz, dx) - camHeading;
  while (a > Math.PI) a -= 2 * Math.PI;
  while (a < -Math.PI) a += 2 * Math.PI;
  return Math.abs(a) <= TIP_CONE;
}

const lateClock = (s) => {
  const t = Math.max(0, Math.ceil(s));
  const m = Math.floor(t / 60), r = t % 60;
  return m + ':' + (r < 10 ? '0' : '') + r;
};
/** The prompt strip's line with its clock. */
export const lateLine = (e) => (LATE_LINE[e.kind] || '') + ' · ' + lateClock(e.limit - e.t);

/** Every line of the finale (for the length and dash test). */
export function finaleLines() {
  const out = [...Object.values(ODA4), ...Object.values(A5L), ...Object.values(TAUNTS)];
  out.push(A4_PASSED, A4_WRECK, A5_LIMO_AWAY, A5_BOAT_AWAY, A5_BUOY, OUT_LINE);
  for (const s of [...a4Stages({ pier: { x: 0, z: 0 } }), ...a5Stages()]) { out.push(s.text); if (s.failText) out.push(s.failText); }
  for (let i = 0; i <= A4_RAMS; i++) out.push(a4RamLine(i));
  for (let i = 0; i <= YACHT_RAMS; i++) out.push(yachtLine(i));
  for (const k of LATE_KINDS) { out.push(LATE_LINE[k]); out.push(...LATE_PRAISE[k]); }
  return out;
}
