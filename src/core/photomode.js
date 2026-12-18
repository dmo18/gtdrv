// Photo mode (owner, feel interview: "photo mode and replay clips"): the
// world holds still and a free camera orbits the player. The rules here are
// pure (no three.js, no DOM) and run in node tests: the orbit (drag, pinch,
// height and field of view sliders), the four looks as color matrices (the
// live view and the saved picture use the same numbers), the hour nudge and
// the thumbnail size kept in the phone's gallery (core/photo.js).
import { PHOTO_MAX_CHARS } from './photo.js';

export const ORBIT = {
  distMin: 2.5, distMax: 40, dist: 7, // m from the point it circles
  pitchMin: -0.12, pitchMax: 1.45, pitch: 0.22, // rad above the level
  heightMin: 0, heightMax: 20, height: 1.2, // m: the point it circles, above the player's feet
  fovMin: 20, fovMax: 90, fov: 55, // degrees, vertical
  drag: 0.006, // rad a CSS pixel of drag
  minY: 0.3, // m: the camera stays over the street
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

/** A new orbit behind a player facing `heading` (rad). */
export function createOrbit(heading = 0) {
  return { yaw: (Number.isFinite(heading) ? heading : 0) + Math.PI, pitch: ORBIT.pitch, dist: ORBIT.dist, height: ORBIT.height, fov: ORBIT.fov };
}

/** A finger drag of (dx, dy) CSS px: sideways turns round, up and down tilts. */
export function dragOrbit(o, dx, dy) {
  if (Number.isFinite(dx)) o.yaw = (o.yaw + dx * ORBIT.drag) % (Math.PI * 2);
  if (Number.isFinite(dy)) o.pitch = clamp(o.pitch + dy * ORBIT.drag, ORBIT.pitchMin, ORBIT.pitchMax);
  return o;
}

/** A pinch: `ratio` is the new finger spread over the old (over 1 spreads, closer in). */
export function pinchOrbit(o, ratio) {
  if (Number.isFinite(ratio) && ratio > 0) o.dist = clamp(o.dist / ratio, ORBIT.distMin, ORBIT.distMax);
  return o;
}

export function setHeight(o, h) {
  if (Number.isFinite(h)) o.height = clamp(h, ORBIT.heightMin, ORBIT.heightMax);
  return o;
}

/**
 * The narrowest field of view for a camera zoom reward: the old phone camera
 * reached 3x, or 5x with the D1 reward (core/story.js cameraZoom); photo mode
 * keeps its own 20 degrees up to 3x and goes narrower in step above it.
 */
export function fovMinFor(zoom) {
  return Number.isFinite(zoom) && zoom > 3 ? Math.round((ORBIT.fovMin * 3) / zoom) : ORBIT.fovMin;
}

export function setFov(o, f, min = ORBIT.fovMin) {
  if (Number.isFinite(f)) o.fov = clamp(f, Math.min(min, ORBIT.fovMin), ORBIT.fovMax);
  return o;
}

/**
 * The camera of orbit `o` round the point (tx, ty, tz) (the player's feet):
 * writes out { x, y, z, lx, ly, lz, fov }; returns out. No allocation.
 */
export function orbitPose(o, tx, ty, tz, out) {
  const cy = (Number.isFinite(ty) ? ty : 0) + o.height;
  const cp = Math.cos(o.pitch);
  out.lx = tx;
  out.ly = cy;
  out.lz = tz;
  out.x = tx + Math.cos(o.yaw) * cp * o.dist;
  out.z = tz + Math.sin(o.yaw) * cp * o.dist;
  out.y = Math.max(ORBIT.minY, cy + Math.sin(o.pitch) * o.dist);
  out.fov = o.fov;
  return out;
}

// ---- the looks ----
// Each a 4 by 5 color matrix on sRGB values 0..1 (the rows of an SVG
// feColorMatrix): out = M * [r, g, b, a, 1]. The live view draws it with an
// SVG filter on the game canvas, the saved picture with applyMatrix below.
const LUM = [0.2126, 0.7152, 0.0722];
function saturation(s) {
  const m = [];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) m.push((1 - s) * LUM[c] + (r === c ? s : 0));
    m.push(0, 0);
  }
  m.push(0, 0, 0, 1, 0);
  return m;
}
const IDENTITY = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];
// Warm sunset: reds and greens up, blue down, a touch of gold in the shadows.
const SUNSET = [1.12, 0.08, 0, 0, 0.03, 0.02, 0.98, -0.02, 0, 0.012, -0.05, 0.02, 0.76, 0, -0.01, 0, 0, 0, 1, 0];
// Neon night: rich color, darker, blue and magenta pushed, greens held back.
function neon() {
  const s = saturation(1.65);
  const tint = [1.02, 0.86, 1.14];
  const lift = [0.01, -0.02, 0.04];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) s[r * 5 + c] *= tint[r] * 0.92;
    s[r * 5 + 4] = lift[r];
  }
  return s;
}
// Mono: the light of the color, with a little more contrast (1.12 about the middle).
function mono() {
  const k = 1.12, off = (1 - k) / 2;
  const m = [];
  for (let r = 0; r < 3; r++) m.push(LUM[0] * k, LUM[1] * k, LUM[2] * k, 0, off);
  m.push(0, 0, 0, 1, 0);
  return m;
}
export const FILTERS = [
  { id: 'none', name: 'None', matrix: IDENTITY },
  { id: 'sunset', name: 'Warm sunset', matrix: SUNSET },
  { id: 'neon', name: 'Neon night', matrix: neon() },
  { id: 'mono', name: 'Mono', matrix: mono() },
];
export const filterById = (id) => FILTERS.find((f) => f.id === id) || FILTERS[0];
/** The matrix as an SVG feColorMatrix `values` text. */
export const matrixText = (m) => m.map((v) => +v.toFixed(4)).join(' ');

/** Applies a 4 by 5 color matrix to RGBA bytes in place (canvas ImageData data). */
export function applyMatrix(px, m) {
  if (m === IDENTITY) return px;
  const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4] * 255;
  const m5 = m[5], m6 = m[6], m7 = m[7], m9 = m[9] * 255;
  const m10 = m[10], m11 = m[11], m12 = m[12], m14 = m[14] * 255;
  for (let i = 0; i < px.length; i += 4) {
    const r = px[i], g = px[i + 1], b = px[i + 2];
    const nr = m0 * r + m1 * g + m2 * b + m4;
    const ng = m5 * r + m6 * g + m7 * b + m9;
    const nb = m10 * r + m11 * g + m12 * b + m14;
    px[i] = nr < 0 ? 0 : nr > 255 ? 255 : nr;
    px[i + 1] = ng < 0 ? 0 : ng > 255 ? 255 : ng;
    px[i + 2] = nb < 0 ? 0 : nb > 255 ? 255 : nb;
  }
  return px;
}

// ---- the hour ----
export const NUDGE_H = 1; // hours a tap of the time buttons moves the clock

/** The clock `h` moved by `d` hours, wrapped to 0..24. */
export function nudgeHour(h, d) {
  const v = (Number.isFinite(h) ? h : 9) + (Number.isFinite(d) ? d : 0);
  return ((v % 24) + 24) % 24;
}

// ---- what is saved ----
// The full picture goes to the device as a PNG file; the phone's gallery
// (core/photo.js) keeps a small JPEG of it, far inside its limits.
export const THUMB_W = 320;
export const THUMB_QUALITY = 0.8;
export const THUMB_MAX_CHARS = Math.floor(PHOTO_MAX_CHARS / 8); // a thumbnail never needs more

/** Thumbnail size: the picture's shape, THUMB_W wide at most. */
export function thumbSize(w, h, out = {}) {
  const ww = Math.max(1, Math.min(THUMB_W, Math.round(w)));
  out.w = ww;
  out.h = Math.max(1, Math.round((ww * h) / Math.max(1, w)));
  return out;
}

/** The PNG file's name: palmjacked-photo-<n>.png (n counts the snaps of this visit). */
export const pngName = (n) => 'palmjacked-photo-' + Math.max(1, n | 0) + '.png';
