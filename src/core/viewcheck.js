// Is a spot in the player's view? (Owner report 2026-12-10: "as you're
// driving down the street, you see cars appear and disappear, just
// glitching in and out of frame.") Traffic and parked cars are only made
// or taken away where nobody can see it happen: out of the camera's
// picture, behind a building, or past the distance cars are drawn to.
//
// The view is the game camera's (its position and forward, read from its
// world matrix, and its field of view across the screen), with a margin so
// a car just off the edge of the picture still counts (the camera swings
// with the car). Without a camera (node tests, tools) the view looks from
// the player along the player's heading, VIEW_HALF_DEG either side.
// Pure: no three.js, no DOM, no allocation.

export const VIEW_HALF_DEG = 80; // fallback half angle (the phone's landscape picture is about 62 deg each side)
export const VIEW_MARGIN_DEG = 14; // added to the camera's own half angle
export const VIEW_NEAR_M = 30; // this near counts as seen whatever the angle (the camera turns round fast)
// Past this a car is not drawn (render/vehiclemesh.js FLEET_HIDE_M 170 m,
// the last EDGE_BAND_M dissolving), so it may come and go in the picture.
export const VIEW_FAR_M = 180;

const V = { x: 0, z: 0, fx: 1, fz: 0, cos: 0 };

// The view of this moment into V (camera when it has a world matrix, else the player).
function readView(game) {
  const cam = game && game.camera;
  if (cam && cam.matrixWorld && cam.matrixWorld.elements && cam.position) {
    const e = cam.matrixWorld.elements;
    let fx = -e[8], fz = -e[10];
    const l = Math.hypot(fx, fz);
    if (l > 1e-6) {
      fx /= l; fz /= l;
      V.x = cam.position.x; V.z = cam.position.z; V.fx = fx; V.fz = fz;
      // Half angle across the screen from the vertical field of view and the aspect.
      const fov = cam.fov > 0 ? cam.fov : 60, aspect = cam.aspect > 0 ? cam.aspect : 2;
      const half = Math.atan(Math.tan((fov * Math.PI) / 360) * aspect) + (VIEW_MARGIN_DEG * Math.PI) / 180;
      V.cos = Math.cos(Math.min(half, Math.PI));
      return V;
    }
  }
  const p = (game && game.player) || { x: 0, z: 0, heading: 0 };
  const h = p.heading || 0;
  V.x = p.x || 0; V.z = p.z || 0; V.fx = Math.cos(h); V.fz = Math.sin(h);
  V.cos = Math.cos((VIEW_HALF_DEG * Math.PI) / 180);
  return V;
}

/**
 * Is (x, z) inside the picture (with margin) and nearer than VIEW_FAR_M?
 * `r` (m) widens the cone for a body of that half size. Lines of sight are
 * not tested here (see seenClear).
 */
export function inView(game, x, z, r = 3) {
  const v = readView(game);
  const dx = x - v.x, dz = z - v.z;
  const d2 = dx * dx + dz * dz;
  if (d2 < VIEW_NEAR_M * VIEW_NEAR_M) return true;
  if (d2 > VIEW_FAR_M * VIEW_FAR_M) return false;
  const d = Math.sqrt(d2);
  const along = (dx * v.fx + dz * v.fz) / d;
  // the body's own size widens the angle a little (sin a ~ r / d)
  const widen = r / d;
  return along + widen >= v.cos;
}

/**
 * Seen: in view (inView) and the line from the view point to it clear of
 * buildings. `lineClear(x0, z0, x1, z1)` returns true when clear; without
 * one every spot in view is seen.
 */
export function seenClear(game, x, z, lineClear, r = 3) {
  if (!inView(game, x, z, r)) return false;
  if (!lineClear) return true;
  const dx = x - V.x, dz = z - V.z;
  if (dx * dx + dz * dz < VIEW_NEAR_M * VIEW_NEAR_M) return true;
  return lineClear(V.x, V.z, x, z);
}

/** The view point used by the last inView or seenClear call (read only). */
export function lastView() {
  return V;
}
