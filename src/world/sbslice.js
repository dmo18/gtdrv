// The vertical slice of the story (docs/DESIGN_PLAY.md 2.4 chain A, 2.5 and
// 4 package 4): the content of A1 Check-In (the cold open), A2 Room Service
// and A3 Valet Roulette, with Oda Ferro's lines. Plain data and pure helpers
// only, no three.js, no DOM: src/systems/storyslice.js registers it with
// game.story and runs the props, the safehouse and the grants.
//
// Places are PLACEs (streets, junctions, named fronts, or the story's own
// names of src/world/storyplaces.js STORY_PLACES), resolved on the map.
import { resolvePlace, frontDoor } from './storyplaces.js';
import { clean } from './sbstory.js';

export const HOTEL = 'Tangerine Court';
export const CLUB = 'Club Undertow';
export const LIFT = 'Varga\'s Lift';

// Oda's lines: one short line each (at most 30 characters, no dashes).
export const ODA = {
  hello: 'Oda here. Your room is ready.',
  floor: 'Floor it. The season is open.',
  skim: 'Skim them. Do not kiss them.',
  ramp: 'Ramp ahead. Hit it fast.',
  star: 'Anchors called the cops. Rude.',
  hideout: 'Cops? Never saw you. Room 6.',
  bored: 'The cops got bored. Lucky.',
  lost: 'Lost them. Nicely done.',
  park: 'Gold pin. Park in my bay.',
  map: 'Tap the map twice. Top left.',
  door: 'In you come. Wipe your tires.',
  gift: 'Welcome gift: Pocket Rattler.',
  later: 'Explore. Room 6 can wait.',
  van: 'Van out front. Cake on top.',
  slice: 'Slice delivered. Next door.',
  hit: 'Easy! That cake has feelings.',
  valet: 'Nice jacket. Grab his car.',
  stars: 'Two stars. Very fashionable.',
  free: 'Lost them. Now to Pip\'s lift.',
  bay: 'Sports car is in your bay.',
};

// A1: the cold open. Every stage waits for the player (no clock, no fail);
// each line repeats after 20 s with no progress. All are checkpoints; SKIP
// (always shown) goes to the park leg, then ends the mission (bronze).
export const A1_NUDGE = 20; // s
export const FLOOR_SPEED = 13.4; // m/s (30 mph) held for half a second
export const SKIM_NEED = 2; // flow passes (traffic or parked cars)
export const SKIM_GIVE_M = 120; // m driven in the stage: the beat is given anyway (a quiet street; was 220, a slow first drive sat on it for 20 s)
export const RAMP_PAST_M = 30; // m past the ramp along its way: the beat is given (driven round it)
export const STAR_GIVE_S = 40; // s of the star stage: the cops give up (the cold open cannot be blocked)
export const MAP_GIVE_S = 8; // s of the map beat without opening it: it is given
export const HIDEOUT_R = 12; // m from the bay that hide a guest from the police
export const BAY_R = 5; // m: the park ring
export const DOOR_R = 2.5; // m: the door ring (on foot)
// The cold open never holds the sandbox: a player who drives off to explore
// (farther than A1_WANDER_M from every A1 place, the start, the ramp and the
// bay, for A1_WANDER_S) leaves A1 with no result. Jobs, street events and
// encounters open at once; A1 waits at its start ring (the gold pin).
export const A1_WANDER_M = 260; // m (the A1 places sit about 250 m apart along Ocean Drive)
export const A1_WANDER_S = 5; // s

/** True when (x, z) is farther than `r` from every place given (null places are left out; none given: false). */
export function a1Away(x, z, places, r = A1_WANDER_M) {
  let any = false;
  for (let i = 0; i < places.length; i++) {
    const q = places[i];
    if (!q || !Number.isFinite(q.x) || !Number.isFinite(q.z)) continue;
    any = true;
    if ((x - q.x) * (x - q.x) + (z - q.z) * (z - q.z) <= r * r) return false;
  }
  return any;
}

// The ramp truck on Ocean Drive, between 9th and 8th Street (the design's "ramp at 8th").
export const RAMP = { street: 'Ocean Drive', from: '9th Street', to: '8th Street', t: 0.55, slope: 6, top: 4, height: 1.5, width: 4.2 };
// The beats that point at the ramp (the arrow, the distance and a standing
// ring over its top to fly through): from the first second of play, so the
// truck ahead reads as the way to go, not a road block.
export const RAMP_AIM_KEYS = ['floor', 'skim', 'ramp'];
export const RAMP_RING = { r: 3.6, y: 4.6 }; // m: ring radius and center height over the road (the top deck is 1.5 m up)

export const A1_KEYS = ['floor', 'skim', 'ramp', 'star', 'park', 'map', 'door'];
// Pars (docs/PLAYTEST.md 9; the same as the table's rows, src/world/sbstory.js).
// A1: under two minutes and a landed jump off the ramp truck (any points).
// A2: a clean run behind traffic at about 35 mph takes close to three
// minutes; gold also wants no miss (a clean run).
// A3: the seen driver needs 157.5 s when the police arrive fast.
export const A1_PAR = { time: 120, style: 300 };
export const A2_PAR = clean(180);
export const A3_PAR = clean(185);
export const BOARD_R = 4; // m: the ring round the car to take (the van, the sports car)
export const A1_SKIP_TO = 4; // the park leg

/** A1's stages with places filled: bay { x, z }, door { x, z }. */
export function a1Stages(bay, door) {
  return [
    { key: 'floor', kind: 'hold', text: 'Hold GAS. Floor it!', hold: 0.5, nudge: A1_NUDGE, checkpoint: true },
    { key: 'skim', kind: 'hold', text: 'Skim past two cars', hold: 1 / 60, nudge: A1_NUDGE, checkpoint: true },
    { key: 'ramp', kind: 'hold', text: 'Jump the ramp ahead', hold: 1 / 60, nudge: A1_NUDGE, checkpoint: true },
    { key: 'star', kind: 'hold', text: 'Cops! Hide at the hotel bay', hold: 1 / 60, nudge: A1_NUDGE, checkpoint: true },
    { key: 'park', kind: 'park', text: 'Gold pin: park in the bay', x: bay.x, z: bay.z, r: BAY_R, nudge: A1_NUDGE, checkpoint: true },
    { key: 'map', kind: 'hold', text: 'Tap the mini-map twice', hold: 1 / 60, nudge: A1_NUDGE, checkpoint: true },
    { key: 'door', kind: 'go', text: 'Walk in the front door', x: door.x, z: door.z, r: DOOR_R, mode: 'foot', nudge: A1_NUDGE, checkpoint: true },
  ];
}

// A2: three slices to three hotels, the cake on the van's roof. Five hard
// hits and it slides off: back to the last door reached.
export const CAKE_HITS = 5;
export const CAKE_HIT_SPEED = 4; // m/s of impact that counts (core/jobs.js HIT_SPEED)
export const CAKE_HIT_GAP = 1; // s between two counted hits
export const VAN_AHEAD = 16; // m ahead of the start in the lane: where the van waits
export const A2_DROPS = [
  { key: 'd1', text: 'Cake to Collins and 7th', lost: 'Cake lost before 7th Street', at: { street: 'Collins Avenue', cross: '7th Street' }, limit: 75 },
  { key: 'd2', text: 'Cake to Collins and 11th', lost: 'Cake lost before 11th Street', at: { street: 'Collins Avenue', cross: '11th Street' }, limit: 65 },
  { key: 'd3', text: 'Cake to Casa Coral', lost: 'Cake lost before Casa Coral', at: { street: 'Ocean Drive', front: 'CASA CORAL' }, limit: 55 },
];
export function a2Stages(resolve) {
  const out = [{ key: 'van', kind: 'board', text: 'Take the hotel van', vehicle: 'van', checkpoint: true }];
  for (const d of A2_DROPS) {
    const p = resolve(d.at);
    if (!p) return null;
    out.push({ key: d.key, kind: 'deliver', text: d.text, x: p.x, z: p.z, r: 8, stop: true, limit: d.limit, craft: true, vehicle: 'van', checkpoint: true });
  }
  return out;
}

// A3: take the bookkeeper's sports car at the club, lose two stars, park it at Pip's.
export const SPORTS_AHEAD = 14; // m ahead of the start in the lane
export const A3_STARS = 2;
export const ESCAPE_FAR_M = 350; // m from the club ...
export const ESCAPE_CLEAR_M = 60; // ... with no chasing police car this near: they have lost you
// The far rule waits for a chase (docs/PLAYTEST.md 10: the two stars were
// shaken in 26 s without one police car in view): while a police car is on
// the way, it counts only once one has come this near, or after this long.
export const ESCAPE_MET_M = 100;
export const ESCAPE_GIVE_S = 30;
export const A3_LIMIT = 180; // s: "3 minutes gone"
export const WRECK_LINE = 'Car wrecked. Back at the club';
export function a3Stages(resolve) {
  const lift = resolve({ street: 'Washington Avenue', front: LIFT });
  if (!lift) return null;
  return [
    { key: 'board', kind: 'board', text: 'Take the sports car', vehicle: 'sports', checkpoint: true },
    { key: 'escape', kind: 'hold', text: 'Lose two stars', hold: 1, limit: A3_LIMIT, craft: true, vehicle: 'sports', checkpoint: true },
    { key: 'lift', kind: 'park', text: 'Park inside Varga\'s Lift', x: lift.x, z: lift.z, r: 8, craft: true, vehicle: 'sports', checkpoint: true },
  ];
}

/** Every line of the slice (for the length test). */
export function sliceLines() {
  const out = Object.values(ODA);
  for (const s of a1Stages({ x: 0, z: 0 }, { x: 0, z: 0 })) out.push(s.text);
  for (const d of A2_DROPS) out.push(d.text, d.lost);
  out.push('Take the hotel van', 'Take the sports car', 'Lose two stars', 'Park inside Varga\'s Lift', WRECK_LINE);
  return out;
}

/** The ramp spot's place: { x, z, heading } in Ocean Drive's lane, or null. */
export function rampPlace(city) {
  const a = resolvePlace(city, { street: RAMP.street, cross: RAMP.from });
  const b = resolvePlace(city, { street: RAMP.street, cross: RAMP.to });
  if (!a || !b) return null;
  return { x: a.x + (b.x - a.x) * RAMP.t, z: a.z + (b.z - a.z) * RAMP.t, heading: Math.atan2(b.z - a.z, b.x - a.x) };
}

/**
 * Safehouse 1 (Room 6 at the Tangerine Court): the bay (the curb parking
 * spot nearest the hotel's door, else the lane beside it) and the door.
 * { bay: { x, z, heading }, door: { x, z } } or null.
 */
export function homePlace(city) {
  const door = frontDoor(city, HOTEL);
  const lane = resolvePlace(city, { street: 'Ocean Drive', front: HOTEL });
  if (!door || !lane) return null;
  let bay = null, bd = 30 * 30;
  for (const s of city.parkingSpots || []) {
    if (!s || s.lot) continue;
    const d = (s.x - door.x) * (s.x - door.x) + (s.z - door.z) * (s.z - door.z);
    if (d < bd) { bd = d; bay = s; }
  }
  return { bay: bay ? { x: bay.x, z: bay.z, heading: lane.heading } : { x: lane.x, z: lane.z, heading: lane.heading }, door: { x: door.x, z: door.z } };
}
