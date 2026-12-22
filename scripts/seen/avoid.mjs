// Traffic sense for the scripted drivers of the seen proofs (scripts/seen/d5.mjs race).
// A player racing through live traffic looks ahead, moves out a lane to pass a car that
// is slower or stopped (a red light), and brakes behind it when no lane is free. The
// blind route follower drove straight into the queue, got stars for the bumps and then
// sat pinned against a police car until it was busted (CI "Busted at 4892,-343").
//
// pickLane is pure and self-contained (no imports, no outer names): the seen script
// sends its source into the page (`pickLaneSource`) so the code that drives is the
// code the unit test checks (test/seen-avoid.test.js).
//
// s: {
//   x, z, speed       the player car (m, m/s)
//   ax, az, ux, uz    a point on the route line and its direction (unit)
//   off               the lane offset now (m, + is to the right of the direction)
//   cars              flat array, 6 numbers a car: x, z, vx, vz, half length, half width
//   onRoad(x, z)      true on a drivable road surface
//   lineClear(x0, z0, x1, z1)  optional: true when no post, palm or wall stands between
//   lanes             candidate offsets (default one and two lanes either side)
//   tight             creeping past a car that stands for good (a queue, a car pulled over for a
//                     siren): a player squeezes by at walking pace, so the room kept round other
//                     cars is small and the car moves over within 6 m, not 12
// }
// Returns { off, clear }: the offset to steer for and the free meters ahead on it
// (Infinity when the whole look-ahead is free; brake for a smaller number).
export function pickLane(s) {
  const nx = -s.uz, nz = s.ux; // right of the direction (x east, z south)
  const rx = s.x - s.ax, rz = s.z - s.az;
  const along0 = rx * s.ux + rz * s.uz, lat0 = rx * nx + rz * nz;
  const sp = Math.max(3, s.speed);
  const look = 14 + sp * 2;
  const lanes = s.lanes || [0, -3.4, 3.4, -6.8, 6.8];
  const cars = s.cars;
  const tight = !!s.tight, roomAlong = tight ? 0.9 : 2.6, roomSide = tight ? 0.45 : 1.3, reach = tight ? 6 : 12;
  const tryLane = (off) => {
    let qx = s.x, qz = s.z;
    for (let d = 2; d <= look; d += 2) {
      const lat = lat0 + (off - lat0) * Math.min(1, d / reach);
      const along = along0 + d;
      const px = s.ax + s.ux * along + nx * lat, pz = s.az + s.uz * along + nz * lat;
      // Off the road, or a post in the way, only matters when leaving the route's own line.
      if (off !== 0) {
        if (!s.onRoad(px, pz)) return d;
        // The middle and both sides of the car (about a meter out), from the last sample to this one.
        if (s.lineClear) for (let k = -1; k <= 1; k++) if (!s.lineClear(qx + nx * k, qz + nz * k, px + nx * k, pz + nz * k)) return d;
      }
      qx = px; qz = pz;
      const t = d / sp;
      for (let k = 0; k + 6 <= cars.length; k += 6) {
        const cx = cars[k] + cars[k + 2] * t - s.ax, cz = cars[k + 1] + cars[k + 3] * t - s.az;
        const ca = cx * s.ux + cz * s.uz, cl = cx * nx + cz * nz;
        if (Math.abs(ca - along) < cars[k + 4] + roomAlong && Math.abs(cl - lat) < cars[k + 5] + roomSide) return d;
      }
    }
    return Infinity;
  };
  // The route's own line when it is free, then the lane held now (no weaving), then the
  // nearest free lane, the left (passing) side first.
  const order = [0];
  if (s.off !== 0) order.push(s.off);
  for (const l of lanes) if (order.indexOf(l) < 0) order.push(l);
  let best = s.off, bestClear = -1;
  for (const off of order) {
    const c = tryLane(off);
    if (c === Infinity) return { off, clear: Infinity };
    if (c > bestClear) { bestClear = c; best = off; }
  }
  return { off: best, clear: bestClear };
}

export const pickLaneSource = pickLane.toString();
