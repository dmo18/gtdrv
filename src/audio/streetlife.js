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
