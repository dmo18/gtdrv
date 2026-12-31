// The spin a wheel is drawn with. The simulation turns a wheel by the road
// it covers (vehicle.js wheelSpin), and a picture is drawn 60 times a second:
// at 28 mph a ten-spoke rim turns exactly one spoke per picture and stands
// still on screen, a little slower and it runs backward, while the two
// lettering arcs on the tire (two per turn, not ten) still show the true
// spin. So the rim seemed not to turn with its tire (D 2026-12-30). The drawn
// wheel turns by no more than SPOKE_SHARE of a spoke gap per picture: under
// that the eye joins each spoke to itself, always forward. Rim and tire are
// one mesh and take the same drawn angle. Pure numbers; test/wheelspin.test.js.
const TAU = Math.PI * 2;
export const SPOKE_SHARE = 0.4;
export const SPOKES_UNKNOWN = 10; // a model whose rim is not the builder's: the finest rim in the game
const FASTEST_PICTURE = 1 / 120; // s, the shortest time between two pictures (a 120 Hz screen)

/** The most a wheel with this many spokes may turn between two pictures, radians. */
export function spinCap(spokes) {
  const n = spokes >= 3 ? spokes : SPOKES_UNKNOWN;
  return SPOKE_SHARE * TAU / n;
}

/**
 * The drawn turn for one picture. d: the simulation's turn since the last
 * picture, wrapped to (-pi, pi]; speed: the car's forward speed, m/s; wr: the
 * wheel radius, m. Past the cap the direction comes from the speed, because
 * the wrapped turn of a fast wheel on a slow picture points either way.
 */
export function drawnSpinStep(d, speed, wr, cap) {
  if (Math.abs(speed) * FASTEST_PICTURE >= cap * wr) return speed > 0 ? cap : -cap;
  return d > cap ? cap : d < -cap ? -cap : d;
}
