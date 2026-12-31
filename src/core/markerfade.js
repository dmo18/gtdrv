// A start pillar's glowing tube seen from close by (detail review
// 2026-12-30). The tube is see-through and as wide as the ring (30 ft
// radius for a job, in the lane on Ocean Drive): with the camera inside it,
// or right at its wall, the wall filled the picture and tinted the whole
// screen (green for a delivery, gold for a story mission), and from a few
// car lengths out it still covered half the picture. The tube is a beacon
// from far away: it fades out between four and one and a half ring radii,
// and the ring on the ground and the icon above it stay.
export const FADE_FROM = 4, FADE_GONE = 1.5, FADE_MIN_M = 3;

/** 0..1 strength of the tube for a camera `d` m (flat distance) from the pillar's center. */
export function tubeFade(d, radius) {
  const gone = radius * FADE_GONE, from = Math.max(radius * FADE_FROM, gone + FADE_MIN_M);
  if (!(d > gone)) return 0;
  if (d >= from) return 1;
  const t = (d - gone) / (from - gone);
  return t * t * (3 - 2 * t);
}
