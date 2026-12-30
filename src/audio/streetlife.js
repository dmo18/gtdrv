// Who makes a noise on the street, and when (pure, no Web Audio).
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export const YELLS = ['yellA', 'yellB', 'yellC', 'scream'];

// A startled person's shout: never the same one twice running; the long
// scream only when the danger is fast (a car at speed, not a jog past).
export function pickYell(rng, last, danger = 0) {
  const n = danger > 0.6 ? 4 : 3;
  let k = Math.floor(rng.next() * n);
  if (YELLS[k] === last) k = (k + 1 + Math.floor(rng.next() * (n - 1))) % n;
  return YELLS[k];
}

// Does a driver lean on the horn? The player (on foot or in a car) stands
// in the road right ahead of a car that has had to stop for them.
//   dx, dz: from the car to the player; hx, hz: the car's heading (unit)
export function blocksCar(dx, dz, hx, hz, carSpeed) {
  if (Math.abs(carSpeed) > 2) return false;
  const ahead = dx * hx + dz * hz;
  if (ahead < 1.5 || ahead > 11) return false;
  const side = Math.abs(dx * hz - dz * hx);
  return side < 1.6;
}

// How loud the murmur of people is for `n` people within earshot, 0..1.
export function crowdLevel(n) {
  return clamp(Math.sqrt(Math.max(0, n) / 9), 0, 1);
}

// ---- people who speak, answer and cheer (0.58.116, D: "it feels like
// you're driving through a ghost town all by yourself") ----

// Every walker has a voice of their own: a playback rate from their slot
// number, 0.78 (a deep voice) to 1.3 (a high one), the same every time.
export function voiceRate(i) {
  const h = (Math.imul((i | 0) + 1, 0x9e3779b1) >>> 0) / 4294967296;
  return 0.78 + 0.52 * h;
}

// How near a walker has to be to be heard speaking, and how slow the
// player (m/s: about 27 mph) for anyone to bother.
export const TALK_R = 14;
export const TALK_SPEED = 12;

// Seconds until the next thing said near the player: about every 3 s in a
// busy spot (6 people or more in earshot), every 8 s by one person alone.
export function talkGap(rng, people) {
  const busy = clamp((people - 1) / 5, 0, 1);
  return (7 - 4.5 * busy) * (0.6 + 0.8 * rng.next());
}

// What is said: 1 to 3 short sounds in a row. Writes into `out` (reused,
// nothing allocated): out.n, then name, at (s), rate (times the voice) and
// level (0..1) per sound. The same three shouts as the startled people,
// played softly and dulled by the caller, read as a word or two.
const SAY = ['yellA', 'yellB', 'yellC'];
export function sayPlan(rng, out) {
  const n = 1 + Math.floor(rng.next() * 3);
  let t = 0;
  let last = -1;
  out.n = n;
  for (let k = 0; k < n; k++) {
    let j = Math.floor(rng.next() * SAY.length);
    if (j === last) j = (j + 1) % SAY.length;
    last = j;
    out.name[k] = SAY[j];
    out.at[k] = t;
    out.rate[k] = 0.92 + 0.2 * rng.next();
    out.level[k] = 0.6 + 0.4 * rng.next();
    t += 0.2 + 0.16 * rng.next();
  }
  return out;
}
export const newSay = () => ({ n: 0, name: ['', '', ''], at: [0, 0, 0], rate: [1, 1, 1], level: [1, 1, 1] });

// People cheer a stunt done near them: how many voices for `people` in
// earshot (0 when nobody is there to see it), at most 4.
export function cheerVoices(people, medal) {
  if (!(people > 0)) return 0;
  const want = medal === 'gold' ? 4 : medal === 'silver' ? 3 : 2;
  return Math.min(want, people, 4);
}
// Someone shouts back at a horn sounded within this many meters.
export const HORN_ANSWER_R = 22;

// ---- music from the bars and cafes (0.58.116) ----
// Heard from this far (m), and which station a venue plays: the same one
// every time for the same front, never the talk station.
export const VENUE_R = 48;
export const VENUE_STATIONS = ['latin', 'steel', 'lounge', 'riddim', 'wave'];
export function venueStation(id) {
  const h = (Math.imul((id | 0) + 7, 0x85ebca6b) >>> 0) >>> 8;
  return VENUE_STATIONS[h % VENUE_STATIONS.length];
}
// The nearest cafe, bar or hotel terrace to (x, z) within VENUE_R, by its door.
// Writes out.id (-1 for none), out.x, out.z, out.d; allocates nothing.
// A front with tables outside wins over one without at the same range
// (its distance counts 0.8 times): the terrace is where the music is.
export function nearestVenue(fronts, x, z, out) {
  out.id = -1;
  out.d = Infinity;
  let best = Infinity;
  if (!fronts) return out;
  for (let i = 0; i < fronts.length; i++) {
    const f = fronts[i];
    // a cafe or bar, or a hotel with a terrace of tables (its own bar)
    if (!f || !f.door || !(f.kind === 'cafe' || (f.tables && f.tables.length >= 2))) continue;
    const d = Math.hypot(f.door.x - x, f.door.z - z);
    if (d > VENUE_R) continue;
    const score = d * (f.tables && f.tables.length ? 0.8 : 1);
    if (score < best) {
      best = score;
      out.id = f.id;
      out.x = f.door.x;
      out.z = f.door.z;
      out.d = d;
    }
  }
  return out;
}
// How loud the venue's music is, 0..1, and how open it sounds (the
// low-pass, Hz): full at the door, gone at VENUE_R; louder at night (the
// bars), softer from inside a car, and silent under the car's own radio.
export function venueLevel(d, night, inCar, ownRadio) {
  if (ownRadio) return 0;
  const near = clamp(1 - d / VENUE_R, 0, 1);
  return near * Math.sqrt(near) * (0.65 + 0.35 * clamp(night, 0, 1)) * (inCar ? 0.45 : 1);
}
export function venueLowpass(d, inCar) {
  const near = clamp(1 - d / VENUE_R, 0, 1);
  return (inCar ? 500 : 650) + (inCar ? 900 : 3200) * near * near;
}
