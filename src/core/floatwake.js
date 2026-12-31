// A seaplane taxiing on its floats leaves a wake like a boat (detail review
// 2026-12-31: at 48 mph on the bay the Ottermere left a few bubbles and no
// wake, next to a jet ski with a full one). Strength 0..1 for the wake trail
// (render/water.js), from the craft's speed over the water in m/s.

export const FLOAT_WAKE_FROM = 2; // m/s: drifting at the pier leaves none
export const FLOAT_WAKE_FULL = 20; // m/s: about lift-off speed

export function floatWake(speed) {
  const s = speed < 0 ? -speed : speed;
  if (!(s > FLOAT_WAKE_FROM)) return 0;
  const k = (s - FLOAT_WAKE_FROM) / (FLOAT_WAKE_FULL - FLOAT_WAKE_FROM);
  return 0.2 + 0.8 * (k > 1 ? 1 : k);
}
