// Is a point behind the camera? Pure math for the draw hooks that pose or
// move things nobody can see (A1 speed work: on the owner's phones posing a
// person is about 0.03 ms, and a chase camera has a third of them behind it).

/**
 * How far the point (x, y, z) is in front of the camera along its view
 * direction, m (negative: behind it). pos: the camera's position; q: its
 * quaternion (x, y, z, w). A three.js camera looks down its own -z.
 */
export function aheadOf(pos, q, x, y, z) {
  // (0, 0, -1) turned by q.
  const fx = -2 * (q.x * q.z + q.w * q.y), fy = -2 * (q.y * q.z - q.w * q.x), fz = -(1 - 2 * (q.x * q.x + q.y * q.y));
  return (x - pos.x) * fx + (y - pos.y) * fy + (z - pos.z) * fz;
}
