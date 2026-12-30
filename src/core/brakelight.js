// What the brake lights show (detail review 2026-12-30). The BRAKE button is
// also the reverse pedal (entities/vehicle.js: gear 0 drives on `brake`), so
// the raw pedal lit the brake lights and laid braking marks all the way
// through a reverse. This mirrors the physics' own brake request: the pedal
// in a forward gear (also held at rest), or the gas against a car rolling
// backwards. The handbrake is not counted here; callers add it.

/** The share of the brakes asked for, 0..1, for a vehicle with brake, throttle, speed and gear. */
export function brakeAsk(v) {
  const brake = +v.brake || 0, throttle = +v.throttle || 0;
  let ask = 0;
  if (v.gear !== 0 && brake > 0.02) ask = brake;
  if (throttle > 0.02 && (+v.speed || 0) < -0.5 && throttle > ask) ask = throttle;
  return ask;
}

/** True when the brake lights are lit: the brakes asked for, or the handbrake. */
export function brakeLit(v) {
  return brakeAsk(v) > 0.1 || !!v.handbrake;
}
