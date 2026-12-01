// Feels real: the numbers of docs/DESIGN_SB.md 2.5 (item A1). One meter of
// the game is one meter of the real map; nothing is scaled. Pure: runs in
// node tests (no DOM, no three.js), no allocation in the per-frame helpers.

export const MPH = 2.23694; // m/s to miles per hour (the HUD and the dial)
export const METERS_PER_MILE = 1609.344;
export const mphToMs = (mph) => mph / MPH;
export const msToMph = (ms) => ms * MPH;

// ---- Measured distances (2.5, read from the map data) ----
export const DISTANCES = {
  oceanDrive5to15: 1479, // m (0.92 mi)
  washington5to17: 1989, // m (1.24 mi)
  collins5to17: 2009, // m (1.25 mi)
  block5to14: 132, // m between numbered streets, on average
};

// ---- Speed limits (mph) ----
// The map's `mph` tag wins when present; else by name, then by class.
export const LIMIT_BY_NAME = [
  [/^Ocean Drive$/, 20],
  [/^(Collins|Washington) Avenue$/, 30],
  [/^5th Street$/, 35],
  [/Causeway$/, 45],
];
export const LIMIT_BY_CLASS = {
  service: 15, alley: 15, pedestrian: 15, track: 15,
  living_street: 25, residential: 25, unclassified: 25, tertiary: 25, tertiary_link: 25,
  secondary: 30, secondary_link: 30, primary: 30, primary_link: 30,
  trunk: 45, trunk_link: 45, motorway: 45, motorway_link: 45,
};
export const LIMIT_DEFAULT = 25;
export function limitMph(edge) {
  if (!edge) return LIMIT_DEFAULT;
  if (edge.mph > 0) return edge.mph;
  const name = edge.name || '';
  for (let i = 0; i < LIMIT_BY_NAME.length; i++) if (LIMIT_BY_NAME[i][0].test(name)) return LIMIT_BY_NAME[i][1];
  const c = edge.cls || edge.class || '';
  return Object.prototype.hasOwnProperty.call(LIMIT_BY_CLASS, c) ? LIMIT_BY_CLASS[c] : LIMIT_DEFAULT;
}

// ---- Traffic (C2 reads these) ----
export const TRAFFIC = {
  factor: [0.9, 1.08], // seeded driver factor times the limit
  overMax: 5, // mph over the limit, never more
  accel: [1.5, 2.5], // m/s2 pulling away
  brake: [2.5, 3.5], // m/s2
  turnMph: [9, 13],
};
// The cruise speed (m/s) of a driver with factor `f` on an edge.
export function cruiseMs(edge, f) {
  const lim = limitMph(edge);
  return mphToMs(Math.min(lim * f, lim + TRAFFIC.overMax));
}

// ---- Signals and stop signs (seconds) ----
export const SIGNAL_AVENUE = { cycle: 80, avenueGreen: 40, avenueYellow: 4, allRed1: 2, streetGreen: 28, streetYellow: 4, allRed2: 2 };
export const SIGNAL_5TH = { cycle: 100, mainGreen: 56, mainYellow: 4, allRed1: 2, minorGreen: 32, minorYellow: 4, allRed2: 2 };
// The plans by cycle: [main green, yellow, all red, minor green, yellow, all red] (s).
export const SIGNAL_PLANS = {
  80: [SIGNAL_AVENUE.avenueGreen, SIGNAL_AVENUE.avenueYellow, SIGNAL_AVENUE.allRed1, SIGNAL_AVENUE.streetGreen, SIGNAL_AVENUE.streetYellow, SIGNAL_AVENUE.allRed2],
  100: [SIGNAL_5TH.mainGreen, SIGNAL_5TH.mainYellow, SIGNAL_5TH.allRed1, SIGNAL_5TH.minorGreen, SIGNAL_5TH.minorYellow, SIGNAL_5TH.allRed2],
};
// Seconds from the main road's green to the minor road's green.
export const signalMainLen = (cycle) => { const p = SIGNAL_PLANS[cycle]; return p[0] + p[1] + p[2]; };
// The light of a plan at time t (0 to cycle) for the main road or the minor.
export function planLight(cycle, t, main) {
  const p = SIGNAL_PLANS[cycle];
  if (main) return t < p[0] ? 'green' : t < p[0] + p[1] ? 'amber' : 'red';
  const u = t - (p[0] + p[1] + p[2]);
  return u >= 0 && u < p[3] ? 'green' : u >= p[3] && u < p[3] + p[4] ? 'amber' : 'red';
}
export const STOP_HOLD = 1; // a full stop of 1 s

// ---- Player cars (2.5) ----
export const CAR_BANDS = {
  basic: { zeroTo60: [9, 11], topMph: [100, 115] },
  luxury: { zeroTo60: [6.5, 8], topMph: [130, 150] },
  sport: { zeroTo60: [3.5, 5], topMph: [160, 185] },
};
export const BRAKE_60_M = [37, 45];
export const CHASE_WIDEN_MPH = 45;

// ---- People (m/s) ----
export const PEOPLE = { walk: 1.4, brisk: 1.8, flee: 5.0 };
export const PLAYER_WALK = 1.6;
export const PLAYER_RUN = 5.0;

// ---- Reference trips (seconds) and the phone's ETA ----
export const TRIPS = {
  oceanDrive: { from: '5th Street', to: '15th Street', street: 'Ocean Drive', band: [210, 330] },
  washington: { from: '5th Street', to: '17th Street', street: 'Washington Avenue', band: [270, 420] },
  collins: { from: '17th Street', to: '5th Street', street: 'Collins Avenue', band: [270, 420] },
};
export const ETA = { share: 0.85, perSignal: 12, perStop: 4, tolerance: 0.2 };
// ETA (s) of a route: `legs` is a list of { length (m), mph } (or edges,
// whose limit is read), plus the number of signals and stop signs passed.
export function etaSeconds(legs, signals = 0, stops = 0) {
  let t = 0;
  for (let i = 0; i < legs.length; i++) {
    const l = legs[i];
    t += l.length / mphToMs(limitMph(l) * ETA.share);
  }
  return t + signals * ETA.perSignal + stops * ETA.perStop;
}
export const etaWithin = (eta, driven) => driven > 0 && Math.abs(eta - driven) / driven <= ETA.tolerance;

// ---- Day clock ----
// One game minute is 2 real seconds from 6 AM to 8 PM and 1 real second at
// night: 14 h * 60 * 2 + 10 h * 60 * 1 = 2280 s, a 38 minute day.
export const DAY_SECONDS_PER_MINUTE = 2;
export const NIGHT_SECONDS_PER_MINUTE = 1;
export const DAY_FROM = 6, DAY_TO = 20;
export const DAY_MINUTES = ((DAY_TO - DAY_FROM) * 60 * DAY_SECONDS_PER_MINUTE + (24 - DAY_TO + DAY_FROM) * 60 * NIGHT_SECONDS_PER_MINUTE) / 60;
export const FIRST_START_HOUR = 17.5;

// ---- Trip meter (miles, one decimal) ----
// t: { meters, x, z, on } (made once by the caller); step it with the car's
// position every fixed step.
export const createTrip = () => ({ meters: 0, x: 0, z: 0, on: false });
export function tripStep(t, x, z) {
  if (t.on) t.meters += Math.hypot(x - t.x, z - t.z);
  t.x = x; t.z = z; t.on = true;
  return t;
}
export const tripMiles = (t) => Math.round((t.meters / METERS_PER_MILE) * 10) / 10;
// Seconds to hold `mph` over `meters`.
export const holdSeconds = (meters, mph) => meters / mphToMs(mph);
