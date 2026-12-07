// Chain C, Saturday Smash (docs/DESIGN_PLAY.md 2.4 chain C and 4, package
// 9): Kip Dufresne's four stunt and wreck missions on Lummus Park, the
// beach, Collins Avenue and the Lummus Landing pier. Plain data and pure
// helpers only, no three.js, no DOM: src/systems/storychainc.js registers
// the missions with game.story and runs the ramps, props and crafts.
//
// Places come from the map's own data (the beach strip of world/sbbeach.js,
// the pier of the map, junctions by street name), never typed coordinates.
//   C1 Opening Act: three ramps along the promenade (the park kicker, the
//      ramp truck, the bus jump over four parked buses), 3,000 style in 90 s.
//   C2 Wrecking Hour: a crew cab, a row of twelve violet cabanas on the sand
//      (dominoes from either end), flags and signboards, three Anchors cars
//      nose to tail; 25 props and 3 cars in 60 s.
//   C3 Wrong Way Derby: south down Collins Avenue in the oncoming lane at
//      sunset, 10 head-on misses in 60 s; a hard crash costs 2 of the count.
//   C4 The Big Splash: a ramp at the end of the pier, Brine's boat crossing
//      under the arc, a marked sand bar to land on; short is a splash.
import { resolvePlace } from './storyplaces.js';

export const KIP_COLOR = 0xf2cf3a; // show yellow (core/storyhost.js CONTACT_COLORS kip)
export const ANCHOR_VIOLET = 0x6a3fa6;
export const BRINE_GREEN = 0x3fb59a;

// Kip's lines: one short line each (at most 30 characters, no dashes).
export const KIP = {
  hello: 'Kip here. Showtime, superstar.',
  car: 'My stunt car. Do not scratch.',
  runup: 'Run up on the promenade.',
  c1go: 'Three ramps. Make them gasp.',
  kicker: 'Kicker done. Keep it rolling.',
  truck: 'The truck! Now the buses.',
  c1gold: 'Gold! The whole lawn screamed.',
  c1silver: 'Silver. They clapped. Mostly.',
  c1bronze: 'Bronze. My nan jumps higher.',
  cab: 'Crew cab. Anchors on my sand.',
  beach: 'Onto the sand. Sixty seconds.',
  domino: 'Dominoes! Gorgeous.',
  cars: 'Their cars too. Light them up.',
  c2done: 'The beach is ours again.',
  c3car: 'Sunset on Collins. Wrong way.',
  c3go: 'Ten head on misses. Go!',
  crash: 'Ouch. Minus two.',
  c3done: 'Ten! You are a menace.',
  pier: 'Pier ramp. Brine is the boat.',
  c4go: 'Full speed. Do not look down.',
  land: 'You stuck it! Fireworks!',
  splash: 'Splash! Back to the run up.',
  clip: 'Replay saved: The Big Splash',
};
// Medal lines for C1 (Kip's line changes with the medal).
export const C1_MEDAL_LINE = { gold: KIP.c1gold, silver: KIP.c1silver, bronze: KIP.c1bronze };

const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const lineOf = (x, z, heading) => ({ x, z, heading });

// ---------------------------------------------------------------- C1 ----
// A straight line along the promenade and the sand just east of it (the
// strip's distance D from Ocean Drive's park side), heading south.
export const C1_D = 48; // m east of the strip's reference line (the promenade's sand side; clear of the palm rows)
export const C1_Z0 = -60, C1_Z1 = 400; // world z of the line's two ends (south of the beach patrol house)
export const C1_LIMIT = 90; // s: three jumps
export const C1_NEED = 3000; // style points (core/stunt.js scores each jump)
export const C1_RUNUP_R = 7; // m: the run-up ring
// The three ramps: s is meters along the line from its start (the run-up).
export const C1_RAMPS = [
  { key: 'kicker', name: 'Park kicker', s: 90, shape: { slope: 5, top: 3, height: 1.3, width: 5 } },
  { key: 'truck', name: 'Ramp truck', s: 200, shape: { slope: 6, top: 4, height: 2.0, width: 4.2 } },
  { key: 'buses', name: 'Bus jump', s: 310, shape: { slope: 7, top: 3, height: 2.6, width: 6 } },
];
export const BUS_SPEC = 'citybus';
export const BUS_N = 4;
export const BUS_GAP = 0.5; // m between two buses
export const BUS_AFTER = 4; // m from the bus ramp's far end to the first bus
export const BUS_R = 1.35; // m: a bus's collision circles (BUS_ROW_CIRCLES along its length)
export const BUS_H = 3.2; // m: a jump lower than this hits the buses
export const TRUCK_SIDE = 5.2; // m beside the ramp truck's ramp: the truck it came off

/**
 * C1's layout: { start, heading, line(s) -> {x, z}, ramps: [{ key, name,
 * x, z, heading, shape }], buses: [{ x, z, heading }], busCircles: [{ x, z }],
 * truck: { x, z, heading }, end: { x, z } } or null without the beach strip.
 */
export function c1Layout(city) {
  const st = city && city.beachStrip;
  if (!st || typeof st.refX !== 'function') return null;
  const ax = st.refX(C1_Z0) + C1_D, az = C1_Z0, bx = st.refX(C1_Z1) + C1_D, bz = C1_Z1;
  if (!isNum(ax) || !isNum(bx)) return null;
  const h = Math.atan2(bz - az, bx - ax), ux = Math.cos(h), uz = Math.sin(h);
  const at = (s, side = 0) => ({ x: ax + ux * s - uz * side, z: az + uz * s + ux * side });
  const ramps = C1_RAMPS.map((r) => {
    const p = at(r.s);
    return { key: r.key, name: r.name, x: p.x, z: p.z, heading: h, shape: r.shape };
  });
  const bus = C1_RAMPS[2];
  const half = bus.shape.slope + bus.shape.top / 2;
  const buses = [];
  const busCircles = [];
  const bw = 2.59, bl = 12.2; // citybus width and length (entities/vehicle.js)
  for (let i = 0; i < BUS_N; i++) {
    const s = bus.s + half + BUS_AFTER + bw / 2 + i * (bw + BUS_GAP);
    const p = at(s);
    buses.push({ x: p.x, z: p.z, heading: h + Math.PI / 2 }); // broadside to the jump
    for (let k = -2; k <= 2; k++) {
      const q = at(s, k * (bl - 2 * BUS_R) / 4);
      busCircles.push({ x: q.x, z: q.z });
    }
  }
  const tr = C1_RAMPS[1];
  const tp = at(tr.s + 3, TRUCK_SIDE);
  return {
    start: lineOf(ax, az, h), heading: h, ramps, buses, busCircles,
    truck: { x: tp.x, z: tp.z, heading: h },
    end: at(Math.hypot(bx - ax, bz - az)),
    at,
  };
}

/** C1's runner stages (places filled). The car is Kip's, waiting in the lane by the start. */
export function c1Stages(L) {
  return [
    { key: 'car', kind: 'board', text: 'Take Kip\'s stunt car', vehicle: 'sports', checkpoint: true },
    { key: 'runup', kind: 'goto', text: 'Run up on the promenade', x: L.start.x, z: L.start.z, r: C1_RUNUP_R, stop: true, craft: true, vehicle: 'sports', checkpoint: true },
    {
      key: 'jumps', kind: 'hold', text: 'Three jumps: 3,000 points', hold: 1 / 60, limit: C1_LIMIT, craft: true, vehicle: 'sports',
      pose: { x: L.start.x, z: L.start.z, heading: L.start.heading, vehicle: 'sports' }, checkpoint: true,
    },
  ];
}

/** The C1 objective line with the count so far: "Jumps 2 of 3: 1,850" (at most 30 characters). */
export function c1Line(jumps, total) {
  return 'Jumps ' + jumps + ' of 3: ' + num(total) + ' points';
}
/** The miss line of a short total: "Short: 2,400 of 3,000". */
export const c1Short = (total, need) => 'Short: ' + num(total) + ' of ' + num(need);
export const num = (n) => {
  const v = Math.max(0, Math.round(n));
  const s = String(v);
  return s.length > 3 ? s.slice(0, s.length - 3) + ',' + s.slice(s.length - 3) : s;
};

// ---------------------------------------------------------------- C2 ----
export const C2_LIMIT = 60;
export const C2_PROPS = 25;
export const C2_CARS = 3;
export const C2_CABANAS = 12;
export const CABANA_STEP = 3.6; // m between two cabanas of the row
export const DOMINO_S = 0.12; // s between two cabanas falling in the row
export const C2_Z0 = -350; // world z where the row starts (south of 13th Street's beach)
export const C2_D = { row: 74, flags: 57, signs: 65, cars: 88, beach: 62 }; // m east of the strip's line
export const C2_KNOCK = { cabana: 2.6, flag: 1.5, sign: 1.6 }; // m from a prop's foot that knock it down (turf's reach)
export const C2_KNOCK_SPEED = 3; // m/s: slower than this knocks nothing
export const C2_CAR_HEALTH = 0.3; // share of full health the Anchors' parked cars stand with (one good ram, then the chain)
export const C2_BEACH_R = 12;
export const C2_CAR_SPEC = 'sedan';

/**
 * C2's layout: { props: [{ kind, x, z, heading, row }], cars: [{ x, z, heading }], beach: { x, z } }
 * (row: the cabana's index in the domino row, else -1), or null without the strip.
 */
export function c2Layout(city) {
  const st = city && city.beachStrip;
  if (!st || typeof st.refX !== 'function') return null;
  const props = [];
  const pt = (z, d) => ({ x: st.refX(z) + d, z });
  for (let i = 0; i < C2_CABANAS; i++) {
    const p = pt(C2_Z0 + i * CABANA_STEP, C2_D.row);
    props.push({ kind: 'cabana', x: p.x, z: p.z, heading: Math.PI, row: i });
  }
  for (let i = 0; i < 7; i++) {
    const p = pt(C2_Z0 - 6 + i * 9, C2_D.flags);
    props.push({ kind: 'flag', x: p.x, z: p.z, heading: Math.PI, row: -1 });
  }
  for (let i = 0; i < 7; i++) {
    const p = pt(C2_Z0 - 2 + i * 8, C2_D.signs);
    props.push({ kind: 'sign', x: p.x, z: p.z, heading: Math.PI, row: -1 });
  }
  const cars = [];
  for (let i = 0; i < C2_CARS; i++) {
    const p = pt(C2_Z0 + 8 + i * 5.5, C2_D.cars);
    cars.push({ x: p.x, z: p.z, heading: Math.PI / 2 });
  }
  const b = pt(C2_Z0 + 20, C2_D.beach);
  return { props, cars, beach: { x: b.x, z: b.z } };
}

/** C2's runner stages. */
export function c2Stages(L) {
  return [
    { key: 'cab', kind: 'board', text: 'Take the crew cab', vehicle: 'crewcab', checkpoint: true },
    { key: 'beach', kind: 'goto', text: 'Onto the sand', x: L.beach.x, z: L.beach.z, r: C2_BEACH_R, craft: true, vehicle: 'crewcab', checkpoint: true },
    {
      key: 'smash', kind: 'hold', text: 'Smash 25 props, wreck 3 cars', hold: 1 / 60, limit: C2_LIMIT, need: C2_PROPS, craft: true, vehicle: 'crewcab',
      pose: { x: L.beach.x, z: L.beach.z, heading: 0, vehicle: 'crewcab' }, checkpoint: true,
    },
  ];
}
export const c2Line = (props, need, cars, carNeed) => 'Props ' + props + '/' + need + ', cars ' + cars + '/' + carNeed;

// ---------------------------------------------------------------- C3 ----
export const C3_LIMIT = 60;
export const C3_NEED = 10;
export const C3_CRASH_COST = 2;
export const C3_TOP = { street: 'Collins Avenue', cross: '15th Street' };
export const C3_AHEAD = 14; // m down the wrong way from the start: Kip's car
export const C3_SPEC = 'muscle';
export const C3_HOUR = 18.9; // sunset

/** C3's place: the top of Collins in the oncoming lane, pointed south (against the traffic). { x, z, heading } or null. */
export function c3Place(city) {
  const p = resolvePlace(city, C3_TOP);
  if (!p) return null;
  const h = p.heading + Math.PI;
  return { x: p.x + Math.cos(h) * C3_AHEAD, z: p.z + Math.sin(h) * C3_AHEAD, heading: h };
}
export function c3Stages(P) {
  return [
    { key: 'car', kind: 'board', text: 'Take Kip\'s muscle car', vehicle: C3_SPEC, checkpoint: true },
    {
      key: 'derby', kind: 'hold', text: '10 head on misses', hold: 1 / 60, limit: C3_LIMIT, need: C3_NEED, craft: true, vehicle: C3_SPEC,
      pose: { x: P.x, z: P.z, heading: P.heading, vehicle: C3_SPEC }, checkpoint: true,
    },
  ];
}
export const c3Line = (n, need) => 'Head on misses: ' + n + ' of ' + need;

// ---------------------------------------------------------------- C4 ----
export const PIER = 'Lummus Landing';
export const C4_RAMP = { slope: 6, top: 3, height: 2.2, width: 4 };
export const C4_END_GAP = 0.5; // m from the pier's far end to the ramp's end
export const C4_RUNUP = 110; // m from the pier's land end back up the beach
export const C4_BAR = { from: 30, to: 180, width: 16, height: 0.4 }; // m past the pier's end; the sand bar (a full send off the ramp flies about 135 m)
export const C4_BOAT = { past: 15, reach: 42, speed: 8, spec: 'fisher' }; // m past the pier's end; m each way of the pier's line; m/s
export const C4_RUNUP_R = 7;
// The pier's deck as a flat mission pad: the city's ground under a pier is
// the sea floor (a car driven out on it bogs down), so while C4 runs the
// deck holds the car up to the ramp. Its end slopes are gentle enough that
// no speed throws the car (climb rate under stunts.js LAUNCH_VY at 55 m/s).
export const C4_DECK = { slope: 4, height: 0.1, inset: 0.4 };
export const C4_LAND_HOLD = 2; // s on the sand bar: the fireworks, then done
export const C4_SINK = 1.1; // m under the sea a splashed car sits until the retry
export const C4_MERCY_BOOST = [1, 1.07, 1.14]; // launch speed share by mercy tier (the speed needed drops)
export const C4_APEX_HOLD = 3; // frames held at the top of the arc

/**
 * C4's layout: { pier, ramp { x, z, heading, shape }, deck (same), runup { x, z, heading },
 * bar { x0, x1, z0, z1, x, z, shape }, boat { x, z0, z1, speed } } or null.
 */
export function c4Layout(city) {
  const piers = (city && city.piers) || [];
  const p = piers.find((q) => q && q.label === PIER) || null;
  if (!p || !isNum(p.x0) || !isNum(p.x1)) return null;
  const zc = (p.z0 + p.z1) / 2;
  const half = C4_RAMP.slope + C4_RAMP.top / 2;
  const ramp = { x: p.x1 - C4_END_GAP - half, z: zc, heading: 0, shape: C4_RAMP };
  const bx0 = p.x1 + C4_BAR.from, bx1 = p.x1 + C4_BAR.to;
  const bar = {
    x0: bx0, x1: bx1, z0: zc - C4_BAR.width / 2, z1: zc + C4_BAR.width / 2, x: (bx0 + bx1) / 2, z: zc,
    shape: { slope: 1, top: bx1 - bx0 - 2, height: C4_BAR.height, width: C4_BAR.width },
  };
  // From the pier's land end to the ramp's middle (the ramp is higher there).
  const deck = {
    x: (p.x0 + ramp.x) / 2, z: zc, heading: 0,
    shape: { slope: C4_DECK.slope, top: ramp.x - p.x0, height: C4_DECK.height, width: p.z1 - p.z0 - C4_DECK.inset },
  };
  return {
    pier: { x0: p.x0, x1: p.x1, z0: p.z0, z1: p.z1 },
    ramp,
    deck,
    runup: { x: p.x0 - C4_RUNUP, z: zc, heading: 0 },
    bar,
    boat: { x: p.x1 + C4_BOAT.past, z0: zc - C4_BOAT.reach, z1: zc + C4_BOAT.reach, speed: C4_BOAT.speed },
  };
}
export const onBar = (L, x, z) => !!L && x >= L.bar.x0 && x <= L.bar.x1 && z >= L.bar.z0 && z <= L.bar.z1;

/** Brine's boat at time t (s): writes out { x, z, heading, speed } (a back and forth across the pier's line). */
export function boatAt(L, t, out) {
  const b = L.boat, span = b.z1 - b.z0, leg = span / b.speed;
  const k = ((t % (2 * leg)) + 2 * leg) % (2 * leg);
  const fwd = k < leg;
  out.x = b.x;
  out.z = fwd ? b.z0 + k * b.speed : b.z1 - (k - leg) * b.speed;
  out.heading = fwd ? Math.PI / 2 : -Math.PI / 2;
  out.speed = b.speed;
  return out;
}

export function c4Stages(L) {
  return [
    { key: 'car', kind: 'board', text: 'Take Kip\'s stunt car', vehicle: 'sports', checkpoint: true },
    { key: 'runup', kind: 'goto', text: 'Run up on the beach', x: L.runup.x, z: L.runup.z, r: C4_RUNUP_R, stop: true, craft: true, vehicle: 'sports', checkpoint: true },
    {
      key: 'jump', kind: 'goto', text: 'Jump to the sand bar', x: L.bar.x, z: L.bar.z, r: 10, craft: true, vehicle: 'sports',
      pose: { x: L.runup.x, z: L.runup.z, heading: L.runup.heading, vehicle: 'sports' }, checkpoint: true,
    },
    { key: 'land', kind: 'hold', text: 'Stuck it!', hold: C4_LAND_HOLD, vehicle: 'sports' },
  ];
}
export const C4_SPLASH = 'Splash! Short of the sand bar';
export const C4_BAD = 'Bad landing on the sand bar';

/** Every line chain C shows (for the length test). */
export function chainCLines() {
  const out = Object.values(KIP);
  const L1 = { start: { x: 0, z: 0, heading: 0 } }, L2 = { beach: { x: 0, z: 0 } }, L4 = { runup: { x: 0, z: 0, heading: 0 }, bar: { x: 0, z: 0 } };
  for (const s of [...c1Stages(L1), ...c2Stages(L2), ...c3Stages({ x: 0, z: 0, heading: 0 }), ...c4Stages(L4)]) out.push(s.text);
  out.push(c1Line(3, 99999), c1Short(29999, 3000), c2Line(25, 25, 3, 3), c3Line(10, 10), C4_SPLASH, C4_BAD);
  return out;
}
