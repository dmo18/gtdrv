// Time of day and weather. `skyAt(hour)` is a pure lookup into a small
// keyframe table (plain numbers, no three.js) so it runs in node tests.
// `createDayNight(game)` advances the clock, picks the weather with a
// slow seeded random walk and drives the sky dome, clouds, stars, rain,
// glowing windows, street lamps and headlight pools. All drawing pieces
// are built once; nothing is allocated per frame.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Draw orders of the see-through layers (0.13.9 visual glitches). Glass
// (cars 1, boats and aircraft 2) does not write depth, so whatever is
// drawn after it lands on top of the window even when it is behind the
// car: the clouds (were 2) showed through windshields untinted against
// the sky, the rain streaks (were 4) and the lamp glows (3) ran over every
// window. The sky goes first; the rain, glows and wet streaks after the
// ground's own decals (0) but before any glass.
export const SKY_ORDER = { dome: -10, stars: -9, clouds: -8 };
export const BEHIND_GLASS = { streaks: 0.4, glow: 0.45, rain: 0.5 };
import { createRng, clamp, TAU } from '../core/rng.js';
import { lampLevel, neonHalos, litFronts, frontHalos, HALO_DIM, lampIsLed, LAMP_SODIUM, LAMP_LED } from '../core/nightlook.js';
import { tierFor, tierName, TIERS } from '../core/tiers.js';
import { CITY_U } from '../render/citypatch.js';
import { setHazeGlow } from '../render/hazeglow.js';
import { buildCloudField, CLOUD_FIELD_SIZE } from '../render/cloudfield.js';
import { SKY_PHOTOS, SKY_WEATHER, skyPhotoMix, skyPhotoTurn } from '../core/skyphotos.js';
import { brakeAsk } from '../core/brakelight.js';

// ---- keyframes --------------------------------------------------------------
// sky = zenith, horizon = sky just above the horizon, fog = fog color
// (close to horizon so far terrain melts into the sky). sunColor and
// sunIntensity describe the directional light (the moon at night).
const KEYS = [
  { h: 0, sky: 0x0a0b2c, horizon: 0x262a62, fog: 0x1c1e48, sunColor: 0xa6aaf4, sunIntensity: 0.6, hemiSky: 0x6466c8, hemiGround: 0x24202e, hemiIntensity: 1.1, night: 1, windowGlow: 1 },
  { h: 4.6, sky: 0x0b0d2e, horizon: 0x282c62, fog: 0x1d2046, sunColor: 0xa6aaf4, sunIntensity: 0.6, hemiSky: 0x6466c8, hemiGround: 0x24202e, hemiIntensity: 1.1, night: 1, windowGlow: 0.85 },
  { h: 5.8, sky: 0x2e3274, horizon: 0xe8907a, fog: 0x86688c, sunColor: 0xffa878, sunIntensity: 0.45, hemiSky: 0x8a8ccc, hemiGround: 0x4c4048, hemiIntensity: 1.3, night: 0.65, windowGlow: 0.75 },
  { h: 6.8, sky: 0x4a86d6, horizon: 0xffbe8a, fog: 0xd8baa8, sunColor: 0xffc48a, sunIntensity: 1.1, hemiSky: 0xb8ccf2, hemiGround: 0x7e6a58, hemiIntensity: 1.55, night: 0.12, windowGlow: 0.25 },
  // Golden morning (look pass, owner 2026-12-18): warm low light lingers.
  { h: 7.7, sky: 0x3278d8, horizon: 0xf2caa0, fog: 0xccc4bc, sunColor: 0xffd6a0, sunIntensity: 1.38, hemiSky: 0xb0c8f4, hemiGround: 0x8c7660, hemiIntensity: 1.7, night: 0, windowGlow: 0.05 },
  // (2026-12-21, D's noon samples) Daytime: a deeper blue sky and harder
  // sun over less sky fill, so light and shadow read apart.
  { h: 8.5, sky: 0x1460dc, horizon: 0x90c8f0, fog: 0xadcde6, sunColor: 0xffeccc, sunIntensity: 2.05, hemiSky: 0xa8ccff, hemiGround: 0x9a8468, hemiIntensity: 1.4, night: 0, windowGlow: 0 },
  { h: 12.5, sky: 0x0a54d0, horizon: 0x7cbcec, fog: 0xa2c8e6, sunColor: 0xfff1da, sunIntensity: 2.4, hemiSky: 0xaed0ff, hemiGround: 0x9a8468, hemiIntensity: 1.35, night: 0, windowGlow: 0 },
  { h: 16.5, sky: 0x105ad4, horizon: 0x90c2ea, fog: 0xb4cde0, sunColor: 0xffe4b8, sunIntensity: 2.2, hemiSky: 0xb0ccf8, hemiGround: 0x9a8064, hemiIntensity: 1.4, night: 0, windowGlow: 0 },
  // Golden afternoon: the sun turns honey gold well before sunset.
  // (2026-12-20, D's reference videos: the ground light stays near neutral
  // and the fog gray, so streets, lawns and sidewalks keep their own
  // colors instead of turning brown and olive; the sky keeps the glow.)
  { h: 17.5, sky: 0x2a5ac4, horizon: 0xeec49a, fog: 0xc8c6c2, sunColor: 0xffd8a4, sunIntensity: 1.72, hemiSky: 0xb8c4e8, hemiGround: 0x8e8474, hemiIntensity: 1.65, night: 0, windowGlow: 0.1 },
  { h: 18.5, sky: 0x3a4ca8, horizon: 0xff9a4c, fog: 0xd6b4a2, sunColor: 0xffb878, sunIntensity: 1.7, hemiSky: 0xc4c0dc, hemiGround: 0x80705f, hemiIntensity: 1.75, night: 0, windowGlow: 0.3 },
  { h: 19.6, sky: 0x18206a, horizon: 0xff8448, fog: 0x5c4a70, sunColor: 0xff8a50, sunIntensity: 0.55, hemiSky: 0x7a82c4, hemiGround: 0x4a3848, hemiIntensity: 1.3, night: 0.5, windowGlow: 0.85 },
  { h: 20.8, sky: 0x0c0c32, horizon: 0x2a2c66, fog: 0x1e2048, sunColor: 0xa6aaf4, sunIntensity: 0.6, hemiSky: 0x6466c8, hemiGround: 0x24202e, hemiIntensity: 1.1, night: 1, windowGlow: 1 },
];
KEYS.push({ ...KEYS[0], h: 24 });
const COLOR_KEYS = ['sky', 'horizon', 'fog', 'sunColor', 'hemiSky', 'hemiGround'];
const NUM_KEYS = ['sunIntensity', 'hemiIntensity', 'night', 'windowGlow'];

const smooth = (t) => t * t * (3 - 2 * t);
const smoothstep = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));

function lerpHex(a, b, t) {
  const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * t;
  const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * t;
  const bl = (a & 255) + ((b & 255) - (a & 255)) * t;
  return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(bl);
}

function wrapHour(hour) {
  const h = +hour;
  if (!Number.isFinite(h)) return 0;
  return ((h % 24) + 24) % 24;
}

// Segment index and eased blend factor for an hour.
let segK = 0, segT = 0;
function segment(h) {
  let k = 0;
  while (k < KEYS.length - 2 && h >= KEYS[k + 1].h) k++;
  segK = k;
  segT = smooth(clamp((h - KEYS[k].h) / (KEYS[k + 1].h - KEYS[k].h), 0, 1));
}

// How dark it is (0 day .. 1 night), without building a whole sky.
export function nightAt(hour) {
  segment(wrapHour(hour));
  const a = KEYS[segK], b = KEYS[segK + 1];
  return a.night + (b.night - a.night) * segT;
}

// How fast the clock runs at an hour, relative to a plain day hour (look
// pass, owner 2026-12-18: golden hour about a third longer, taken from
// midday). Nights run about twice as fast (1 + night); in the golden
// windows the clock runs at GOLDEN_RATE; midday runs at midRate, solved
// once so that a whole day lasts exactly as long as before.
export const GOLDEN_WINDOWS = Object.freeze([[6.6, 8.1], [17.0, 19.4]]);
export const GOLDEN_RATE = 0.75;
const MIDDAY = [10, 15.5], EDGE = 0.25;
const bump = (h, a, b) => smoothstep(a - EDGE, a + EDGE, h) * (1 - smoothstep(b - EDGE, b + EDGE, h));
function goldenAt(h) {
  return Math.max(bump(h, GOLDEN_WINDOWS[0][0], GOLDEN_WINDOWS[0][1]), bump(h, GOLDEN_WINDOWS[1][0], GOLDEN_WINDOWS[1][1]));
}
let midRate = 1;
export function clockRate(hour) {
  const h = wrapHour(hour);
  return (1 + nightAt(h)) * (1 + (GOLDEN_RATE - 1) * goldenAt(h) + (midRate - 1) * bump(h, MIDDAY[0], MIDDAY[1]));
}
// Solve midRate by bisection: the day's length in plain hours (the sum of
// dh / rate) equals the old day's (rate = 1 + night).
{
  const N = 960, dh = 24 / N;
  let want = 0;
  for (let i = 0; i < N; i++) want += dh / (1 + nightAt((i + 0.5) * dh));
  let lo = 1, hi = 3;
  for (let it = 0; it < 32; it++) {
    midRate = (lo + hi) / 2;
    let d = 0;
    for (let i = 0; i < N; i++) d += dh / clockRate((i + 0.5) * dh);
    if (d > want) lo = midRate; else hi = midRate;
  }
}

// Sky, fog and light settings for an hour (0..24). Pass `out` to reuse
// an object. sunDir* is the direction TOWARD the light (sun by day, moon
// by night, never from below); sunX/Y/Z and moonX/Y/Z are the true disc
// directions for drawing.
export function skyAt(hour, out = {}) {
  const h = wrapHour(hour);
  segment(h);
  const a = KEYS[segK], b = KEYS[segK + 1], t = segT;
  for (let i = 0; i < COLOR_KEYS.length; i++) {
    const k = COLOR_KEYS[i];
    out[k] = lerpHex(a[k], b[k], t);
  }
  for (let i = 0; i < NUM_KEYS.length; i++) {
    const k = NUM_KEYS[i];
    out[k] = a[k] + (b[k] - a[k]) * t;
  }
  // Sun on a tilted daily circle: rises about 6:25, sets about 19:25,
  // east (+x) in the morning, to the south (+z): about 66 degrees up at
  // noon (was 74), so palms, awnings and the hotels on Ocean Drive throw
  // shadows a player can see from the chase camera, as in D's Miami
  // daytime samples, and still short ones (under half the caster's height).
  const ang = ((h - 12.9) / 24) * TAU;
  let sx = -Math.sin(ang) * 0.9, sy = 0.95 * Math.cos(ang) + 0.12, sz = 0.47;
  let n = Math.hypot(sx, sy, sz);
  sx /= n; sy /= n; sz /= n;
  const mAng = ang + Math.PI + 0.35;
  let mx = -Math.sin(mAng) * 0.9, my = 0.85 * Math.cos(mAng) + 0.1, mz = -0.25;
  n = Math.hypot(mx, my, mz);
  mx /= n; my /= n; mz /= n;
  out.sunX = sx; out.sunY = sy; out.sunZ = sz;
  out.moonX = mx; out.moonY = my; out.moonZ = mz;
  // Light direction: sun by day, moon by night, blended (with a lift so
  // the blend never collapses) around sunrise and sunset.
  const w = smoothstep(-0.08, 0.14, sy);
  const lift = 0.35 * (1 - Math.abs(2 * w - 1));
  const my2 = Math.max(my, 0.25);
  let lx = sx * w + mx * (1 - w), ly = sy * w + my2 * (1 - w) + lift, lz = sz * w + mz * (1 - w);
  if (ly < 0.2) ly = 0.2;
  n = Math.hypot(lx, ly, lz);
  out.sunDirX = lx / n; out.sunDirY = ly / n; out.sunDirZ = lz / n;
  return out;
}

// ---- weather ----------------------------------------------------------------
export const WEATHERS = ['clear', 'overcast', 'rain', 'fog'];
// [overcast, rain, fog, wind m/s] per weather.
const W_TARGET = {
  clear: [0, 0, 0, 3],
  overcast: [1, 0, 0.08, 5],
  rain: [1, 1, 0.3, 8],
  fog: [0.45, 0, 1, 1.2],
};
// Next weather after a spell: rows sum to 1. Mostly clear overall.
const W_NEXT = {
  clear: [['clear', 0.55], ['overcast', 0.3], ['fog', 0.08], ['rain', 0.07]],
  overcast: [['clear', 0.45], ['overcast', 0.2], ['rain', 0.25], ['fog', 0.1]],
  // A tropical downpour mostly blows through into sunshine (the clear-up).
  rain: [['clear', 0.5], ['overcast', 0.35], ['rain', 0.15]],
  fog: [['clear', 0.65], ['overcast', 0.3], ['fog', 0.05]],
};
const TRANSITION_S = 45;
// The odds of the next weather at an hour of the day, as on this coast:
// fog only from the small hours to mid morning, downpours mostly on
// summer-like afternoons (13 to 19 h), the rest of the share to clear sky.
// Fills `out` with the four odds in WEATHERS order (they sum to 1).
export function weatherOdds(name, hour, out = [0, 0, 0, 0]) {
  const row = W_NEXT[name] || W_NEXT.clear;
  const foggy = hour >= 3 && hour < 9, stormy = hour >= 13 && hour < 19;
  let sum = 0;
  for (let i = 0; i < 4; i++) out[i] = 0;
  for (let i = 0; i < row.length; i++) {
    const k = WEATHERS.indexOf(row[i][0]);
    const w = row[i][1] * (k === 3 ? (foggy ? 1.6 : 0) : k === 2 ? (stormy ? 2.2 : 0.6) : 1);
    out[k] = w;
    sum += w;
  }
  out[0] += Math.max(0, 1 - sum);
  sum = Math.max(1, sum);
  for (let i = 0; i < 4; i++) out[i] /= sum;
  return out;
}
// How long a spell lasts, in game hours: fair weather holds for hours, a
// downpour blows through, fog burns off.
const SPELL_H = { clear: [3, 6], overcast: [1.5, 4], rain: [0.5, 1.5], fog: [1, 2.5] };

// The dome's cloud field, built once and shared.
let cloudField = null;
function cloudFieldTexture() {
  if (!cloudField) {
    const t = new THREE.DataTexture(buildCloudField(), CLOUD_FIELD_SIZE, CLOUD_FIELD_SIZE, THREE.RGBAFormat, THREE.UnsignedByteType);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    cloudField = t;
  }
  return cloudField;
}

// ---- shaders ----------------------------------------------------------------
const DOME_VS = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const DOME_FS = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uFog;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uMoonDir;
uniform float uSun;
uniform float uMoon;
uniform float uGlow;
uniform float uAway;
uniform vec3 uCity;
uniform vec4 uCloud; // x coverage, y thickness, z fog share, w night
uniform vec4 uDrift; // low layer xy, high layer zw (sky-plane offsets)
uniform float uShade; // 1: cumulus lit from the sun's side (Normal, High)
uniform vec4 uStorm; // x storm deck, y lightning flash, z rainbow (the clear-up), w unused
uniform vec3 uBoltDir; // toward the last lightning strike
uniform sampler2D uField; // render/cloudfield.js: r cumulus, g edge detail, b cirrus
// The photographed skies (core/skyphotos.js): the hour's picture, the next
// one, the overcast one and the storm one. uPh: x on, y share of the next,
// z overcast, w storm. uPhRot: turns. uPhGain: brightness.
uniform sampler2D uPhA;
uniform sampler2D uPhB;
uniform sampler2D uPhO;
uniform sampler2D uPhS;
uniform vec4 uPh;
uniform vec4 uPhRot;
uniform vec4 uPhGain;
uniform vec3 uPhTintA;
uniform vec3 uPhTintB;
varying vec3 vDir;
float rwHash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float rwNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rwHash(i), rwHash(i + vec2(1.0, 0.0)), f.x), mix(rwHash(i + vec2(0.0, 1.0)), rwHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
void main() {
  vec3 d = normalize(vDir);
  float y = d.y;
  float up = clamp(y, 0.0, 1.0);
  float s = max(dot(d, uSunDir), 0.0);
  // Low sun: the warm horizon only on the sun's side, cooler opposite.
  float face = dot(normalize(d.xz + vec2(1e-4)), normalize(uSunDir.xz + vec2(1e-4))) * 0.5 + 0.5;
  vec3 hor = mix(mix(uHorizon, uZenith * 1.3 + uFog * 0.25, uAway), uHorizon, face * face);
  // Three-stop gradient: horizon, a middle band (rose and violet while the
  // sun is low, a clean blue by day) and the deep zenith.
  float t = pow(up, 0.5);
  vec3 mid = mix(hor, uZenith, 0.68) + uAway * vec3(0.12, 0.02, 0.08) * (0.35 + 0.65 * face);
  vec3 col = mix(mix(hor, mid, smoothstep(0.0, 0.38, t)), uZenith, smoothstep(0.26, 0.85, t));
  col = mix(mix(uFog, hor, 0.35), col, smoothstep(-0.02, 0.1, y));
  // Warm glow around the sun, wider near the horizon and when it is low.
  col += uSunCol * uGlow * (pow(s, 6.0) * (0.3 + 0.1 * uAway) + pow(s, 48.0) * 0.5 + pow(s, 400.0) * 0.7) * smoothstep(-0.1, 0.05, y);
  // A low sun also lights a band along the whole horizon on its side.
  // Golden at the bottom of the band, so the sunset runs orange, pink, violet.
  col += mix(uSunCol, vec3(1.0, 0.5, 0.12), 0.55) * uGlow * uAway * pow(face, 2.0) * exp(-max(y, 0.0) * 10.0) * 0.6 * smoothstep(-0.05, 0.02, y);
  // The disc: bigger and warmer near the horizon (a postcard sunset sun).
  float disc = smoothstep(mix(0.99955, 0.9984, uAway), mix(0.9997, 0.99895, uAway), s);
  col = mix(col, mix(vec3(1.0, 0.97, 0.86) * 1.7, vec3(1.0, 0.72, 0.38) * 2.2, uAway), uSun * disc);
  // The city's own light scattered low in the night haze.
  col += uCity * (exp(-max(y, 0.0) * 9.0) + 0.25 * exp(-max(y, 0.0) * 2.5)) * smoothstep(-0.06, 0.01, y);
  // Horizon haze: the sky meets the fog color in a soft band, so the far
  // towers (which the scene fog turns the same color) sink into it.
  // Right at the horizon (and below it) the sky is the fog color itself,
  // so from the air the fogged far sea and land have no hard band (0.13.5).
  col = mix(col, uFog, exp(-max(y, 0.0) * 11.0) * 0.5 * smoothstep(-0.04, 0.0, y));
  col = mix(col, uFog, exp(-max(y, 0.0) * 30.0));
  // Clouds, all read from one small tileable field (render/cloudfield.js):
  // far banks of towering cumulus standing on the horizon, a thin high
  // veil of cirrus and a deck of fair-weather cumulus on a sky plane
  // (perspective packs it toward the horizon). The cumulus have crisp,
  // lumpy edges (the detail channel eats them), bright sunward sides and
  // blue-gray bellies; Normal and High take one more sample a step
  // toward the sun to shade the side away from it.
  if (y > 0.004 && uCloud.x > 0.01 && uPh.x < 0.5) {
    float night = uCloud.w;
    float clear = 1.0 - uCloud.z;
    float warm = clamp(uAway * (0.35 + 0.65 * face), 0.0, 1.0);
    // Day: white tops, blue-gray bellies; dusk: the sun color on the lit
    // side, violet in the shade; night: dark blue lit from below by the city.
    vec3 dayLit = mix(vec3(1.2, 1.18, 1.14), uSunCol * 1.25 + uHorizon * 0.35, warm);
    vec3 dayDark = mix(uZenith * 0.4 + vec3(0.2, 0.23, 0.31), uZenith * 0.8 + vec3(0.16, 0.06, 0.14), uAway);
    vec3 nightLit = uZenith * 1.7 + uHorizon * 0.5 + uCity * 9.0 * exp(-y * 2.6);
    float far = exp(-y * 9.0) * 0.75;
    // Horizon banks.
    if (y < 0.34) {
      float az = atan(d.z, d.x) * 0.159155;
      vec2 bu = vec2(az * 3.0 + uDrift.z * 0.02, y * 1.5 + 0.11);
      float where = textureLod(uField, vec2(az + 0.3 + uDrift.z * 0.02, 0.71), 0.0).r;
      float bs = textureLod(uField, bu, 0.0).r;
      float bd = textureLod(uField, bu * 4.0, 0.0).g;
      float body = bs * 0.5 + where * 0.7 - (1.0 - bd) * 0.1 - y * 2.6;
      float th = 0.74 - 0.22 * uCloud.x;
      float db = smoothstep(th, th + 0.035, body) * smoothstep(0.0, 0.035, y);
      float inner = smoothstep(th, th + 0.3, body);
      vec3 bc = mix(dayLit, dayDark, inner * 0.75);
      bc = mix(bc, mix(dayDark, vec3(0.62, 0.64, 0.68), 0.5), uCloud.y * 0.55);
      bc = mix(bc, nightLit, night);
      bc = mix(bc, uFog, clamp(0.3 + exp(-y * 14.0) * 0.6, 0.0, 1.0));
      col = mix(col, bc, db * clear * 0.9);
    }
    vec2 pl = d.xz / (y + 0.09);
    vec2 uv = pl * 0.36 + uDrift.xy * 0.17;
    // The big pattern and the edge detail slide past the lumps, so the
    // clouds build, change shape and thin out as they cross the sky.
    float macro = texture2D(uField, uv * 0.21 + 0.37 - uDrift.xy * 0.011).r;
    vec4 f = texture2D(uField, uv);
    float det = texture2D(uField, uv * 3.3 + 0.5 + uDrift.yx * 0.09).g;
    float low = f.r * 0.68 + macro * 0.45;
    float c0 = 0.71 - 0.3 * uCloud.x;
    float body = low - (1.0 - det) * 0.1;
    float dl = smoothstep(c0, c0 + 0.06 + 0.2 * uCloud.y, body);
    vec2 cu = vec2(pl.x * 0.8 + pl.y * 0.6, (pl.y * 0.8 - pl.x * 0.6) * 0.55) * 0.3;
    float dh = smoothstep(0.25, 0.9, texture2D(uField, cu + uDrift.zw * 0.2 + 0.2).b) * smoothstep(0.4, 0.75, texture2D(uField, pl * 0.07 + 0.6).r) * (0.22 + 0.25 * uCloud.x);
    float edge = smoothstep(0.0, 0.45, dl) * (1.0 - smoothstep(0.45, 1.0, dl));
    float thick = smoothstep(c0, c0 + 0.3, body);
    float lit = 1.0 - 0.6 * thick;
    if (uShade > 0.5 && dl > 0.0) {
      vec2 toSun = normalize(uSunDir.xz + vec2(1e-4)) * (0.03 + 0.02 * uAway);
      float ls = texture2D(uField, uv + toSun).r;
      lit = clamp(0.92 - (ls - f.r) * 8.0 - 0.42 * thick, 0.15, 1.15);
    }
    float shade = clamp((1.0 - lit) * 1.3 + 0.3 * dl * uCloud.y, 0.0, 1.0);
    vec3 cl = mix(dayLit, dayDark, shade);
    cl += uSunCol * edge * pow(s, 4.0) * 0.9 * uGlow;
    // Gray, flatter decks under overcast.
    cl = mix(cl, mix(dayDark, vec3(0.62, 0.64, 0.68), 0.5), uCloud.y * 0.55);
    cl = mix(cl, nightLit * (0.75 + 0.25 * dl), night);
    vec3 clH = mix(dayLit, nightLit, night);
    // Far clouds sink into the horizon haze.
    cl = mix(cl, uFog, far);
    clH = mix(clH, uFog, far);
    float a1 = dl * smoothstep(0.008, 0.07, y) * clear;
    float a2 = dh * smoothstep(0.06, 0.4, y) * clear;
    // Storm deck: a low, closed, rolling ceiling of dark slate cloud
    // with a gray-green cast, heavy bellies and paler seams between the
    // rolls, its seams and bellies lit from inside by the lightning.
    float st = uStorm.x;
    if (st > 0.01) {
      vec2 sp = pl * vec2(1.4, 2.6) + uDrift.xy * 1.6 + vec2(0.0, uDrift.x * 0.7);
      float roll = texture2D(uField, sp * 0.17).r;
      float band = 0.5 + 0.5 * sin(dot(pl, vec2(0.9, 2.3)) * 2.2 + roll * 5.0 + uDrift.y * 3.0);
      float belly = smoothstep(0.35, 0.75, roll * 0.7 + f.r * 0.5) * (0.6 + 0.4 * band);
      vec3 nightDeck = nightLit * vec3(0.7, 0.72, 0.9);
      vec3 seam = mix(vec3(0.21, 0.245, 0.235), nightDeck * 0.75 + vec3(0.01, 0.012, 0.02), night);
      vec3 dark = mix(vec3(0.045, 0.055, 0.055), nightDeck * 0.22, night);
      vec3 sc = mix(seam, dark, belly);
      sc += vec3(0.6, 0.66, 0.95) * uStorm.y * (0.12 + 1.1 * pow(max(dot(d, uBoltDir), 0.0), 8.0)) * (0.4 + 0.8 * (1.0 - belly));
      sc = mix(sc, uFog, far * 0.8);
      cl = mix(cl, sc, st);
      a1 = mix(a1, smoothstep(0.0, 0.05, y) * (1.0 - uCloud.z * 0.6), st);
    }
    col = mix(col, clH, a2 * (1.0 - a1));
    col = mix(col, cl, a1 * (0.92 + 0.08 * uCloud.y));
  }
  vec3 plain = col;
  // The flash lights the whole sky a moment, most toward the bolt.
  col += vec3(0.5, 0.56, 0.8) * uStorm.y * (0.06 + 0.45 * pow(max(dot(d, uBoltDir), 0.0), 4.0)) * smoothstep(-0.05, 0.05, y);
  // The clear-up's rainbow: 40 to 42 degrees from the point opposite the
  // sun (violet inside, red outside), a fainter reversed second bow at 51.
  if (uStorm.z > 0.01 && y > 0.0) {
    float ra = acos(clamp(dot(d, -uSunDir), -1.0, 1.0));
    float t1 = (ra - 0.698) / 0.035, t2 = (0.89 - ra) / 0.04;
    float h1 = (1.0 - clamp(t1, 0.0, 1.0)) * 0.75, h2 = (1.0 - clamp(t2, 0.0, 1.0)) * 0.75;
    vec3 c1 = clamp(abs(mod(h1 * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    vec3 c2 = clamp(abs(mod(h2 * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    float b1 = smoothstep(-0.25, 0.1, t1) * (1.0 - smoothstep(0.9, 1.25, t1));
    float b2 = smoothstep(-0.25, 0.1, t2) * (1.0 - smoothstep(0.9, 1.25, t2)) * 0.35;
    float fade = smoothstep(0.0, 0.06, y) * (1.0 - smoothstep(0.35, 0.75, y));
    col += (c1 * b1 + c2 * b2) * uStorm.z * fade * 0.38;
    // Brighter sky inside the bow.
    col += vec3(0.05) * uStorm.z * fade * (1.0 - smoothstep(0.6, 0.7, ra));
  }
  float m = dot(d, uMoonDir);
  // Moon: a disc with a soft halo and faint mottling.
  col += vec3(0.75, 0.8, 0.9) * uMoon * (smoothstep(0.99955, 0.9998, m) * (0.9 + 0.1 * rwNoise(d.xz * 400.0)) + pow(max(m, 0.0), 220.0) * 0.1 + pow(max(m, 0.0), 24.0) * 0.03);
  vec3 fx = col - plain;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // The photographed sky: a real picture of the sky at this hour, as it
  // was taken (no tone mapping), over everything above the horizon haze.
  // The lightning, the rainbow and the moon show on top of it.
  if (uPh.x > 0.5 && y > 0.0) {
    float el = asin(clamp(y, 0.0, 1.0)) * 0.63662;
    float az = atan(d.z, d.x) * 0.159155;
    float v = clamp(el, 0.004, 0.998);
    vec3 ph = texture2D(uPhA, vec2(az + uPhRot.x, v)).rgb * uPhTintA;
    if (uPh.y > 0.003) ph = mix(ph, texture2D(uPhB, vec2(az + uPhRot.y, v)).rgb * uPhTintB, uPh.y);
    if (uPh.z > 0.003) ph = mix(ph, texture2D(uPhO, vec2(az + uPhRot.z, v)).rgb * uPhGain.z, uPh.z);
    if (uPh.w > 0.003) ph = mix(ph, texture2D(uPhS, vec2(az + uPhRot.w, v)).rgb * uPhGain.w, uPh.w);
    ph += fx * 0.8;
    gl_FragColor.rgb = mix(gl_FragColor.rgb, ph, smoothstep(0.0, 0.045, el) * (1.0 - uCloud.z));
  }
  // Tiny dither so the gradient does not band.
  float n = fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453);
  gl_FragColor.rgb += (n - 0.5) / 255.0;
}`;

const GLOW_POINTS_VS = `
attribute float size;
uniform float uScale;
uniform float uFadeNear;
uniform float uFadeFar;
varying float vA;
varying vec3 vC;
varying float vSoft;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float d = max(-mv.z, 0.1);
  // A negative size marks a halo (SB:B4): a wide soft haze with no hot core.
  vSoft = step(size, -0.001);
  // A size past 100 marks a skyline light (a tower's crown band): it
  // carries on further into the haze, as a tall tower's lights do.
  float sky = step(100.0, abs(size));
  float ps = (abs(size) - 100.0 * sky) * uScale / d;
  vA = (1.0 - smoothstep(uFadeNear * (1.0 + sky), uFadeFar * (1.0 + 0.4 * sky), d)) * clamp(ps / 3.0, 0.0, 1.0);
  vC = color;
  gl_PointSize = clamp(ps, 3.0, 220.0);
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_POINTS_FS = `
uniform float uIntensity;
varying float vA;
varying vec3 vC;
varying float vSoft;
void main() {
  vec2 c = gl_PointCoord * 2.0 - 1.0;
  float r = dot(c, c);
  if (r > 1.0) discard;
  float a = exp(-r * 18.0) + exp(-r * 4.0) * 0.3;
  a = mix(a, exp(-r * 2.6) * (1.0 - r), vSoft);
  a *= (1.0 - r);
  gl_FragColor = vec4(vC * a * vA * uIntensity, 1.0);
  #include <colorspace_fragment>
}`;

// Soft additive pool on the ground: uv in -1..1, brightest in the middle.
const POOL_VS = `
attribute float aKind;
varying float vKind;
varying vec3 vC;
varying vec2 vUv;
varying float vD;
void main() {
  vec4 p = vec4(position, 1.0);
  #ifdef USE_INSTANCING
    p = instanceMatrix * p;
  #endif
  vec4 mv = viewMatrix * modelMatrix * p;
  vC = color;
  #ifdef USE_INSTANCING_COLOR
    vC *= instanceColor;
  #endif
  vKind = aKind;
  vUv = uv;
  vD = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;
// Lamp and tail-light pools (uHead 0) and the headlight throw (uHead 1):
// one program, the shape picked per material. The cars' head and tail
// pools share one draw: aKind 1 (per instance; 0 where the geometry has
// none) marks a tail, with the tail's own color, intensity and fade.
// Lamp pool: a broad soft pool with a brighter core right under the lamp.
// Headlight throw on the road: a cone that widens away from the car (quad
// local -x end), brightest just ahead of the lamps, two soft lobes.
const POOL_FS = `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uFadeNear;
uniform float uFadeFar;
uniform float uHead;
uniform vec3 uTailColor;
uniform float uTailIntensity;
uniform vec2 uTailFade;
varying float vKind;
varying vec3 vC;
varying vec2 vUv;
varying float vD;
void main() {
  float a;
  vec3 col = uColor;
  float inten = uIntensity, fn = uFadeNear, ff = uFadeFar;
  bool head = uHead > 0.5;
  if (vKind > 0.5) { head = false; col = uTailColor; inten = uTailIntensity; fn = uTailFade.x; ff = uTailFade.y; }
  if (head) {
    float t = vUv.x * 0.5 + 0.5;
    float w = 0.2 + 0.8 * t;
    float q = abs(vUv.y) / w;
    float across = 1.0 - smoothstep(0.55, 1.0, q);
    float lobes = 0.75 + 0.25 * cos(clamp(q, 0.0, 1.0) * 6.2832);
    float along = smoothstep(0.0, 0.1, t) * pow(1.0 - t, 1.35);
    a = across * along * mix(1.0, lobes, 1.0 - t) * inten * (1.0 - smoothstep(fn, ff, vD));
  } else {
    float d2 = dot(vUv, vUv);
    float r = clamp(1.0 - d2, 0.0, 1.0);
    a = (r * r + 1.6 * exp(-d2 * 9.0) * r) * inten * (1.0 - smoothstep(fn, ff, vD));
  }
  gl_FragColor = vec4(col * vC * a, 1.0);
}`;

// Wet-street reflections of the lamps: one long soft streak per lamp on
// the ground, running from below the lamp toward the camera (where a
// mirror image would be smeared by a damp, rough road). Turned to face
// the camera in the vertex shader, so the geometry never changes.
const STREAK_VS = `
uniform float uStretch;
attribute vec4 aLamp;
attribute vec4 aTint;
varying vec2 vUv;
varying float vD;
varying vec3 vTint;
void main() {
  vec2 c = aLamp.xz;
  vec2 to = cameraPosition.xz - c;
  float dist = max(length(to), 0.001);
  vec2 f = to / dist;
  vec2 s = vec2(-f.y, f.x);
  float len = min(aLamp.w * 2.4 * uStretch, dist * 0.7);
  vec2 p = c + s * position.x * aTint.w + f * (position.z * len + aLamp.w * 0.15);
  vec4 mv = viewMatrix * vec4(p.x, 0.2, p.y, 1.0);
  vUv = vec2(position.x, position.z);
  vD = -mv.z;
  vTint = aTint.rgb;
  gl_Position = projectionMatrix * mv;
}`;
const STREAK_FS = `
uniform vec3 uColor;
uniform float uIntensity;
uniform float uFadeNear;
uniform float uFadeFar;
varying vec2 vUv;
varying float vD;
varying vec3 vTint;
void main() {
  float across = exp(-vUv.x * vUv.x * 5.0);
  // A shimmer along the smear: the damp road breaks the mirror image into bands.
  float bands = 0.72 + 0.28 * sin(vUv.y * 31.0 + vUv.x * 2.0);
  float along = smoothstep(0.0, 0.18, vUv.y) * (1.0 - smoothstep(0.35, 1.0, vUv.y)) * bands;
  float a = across * along * uIntensity * (1.0 - smoothstep(uFadeNear, uFadeFar, vD));
  gl_FragColor = vec4(uColor * vTint * a, 1.0);
  #include <colorspace_fragment>
}`;

// Rain, its splashes and the lightning bolt: one program (one shader
// source, two materials). Every drop is a quad: aDrop.x across (-1..1),
// aDrop.y along (0 head, 1 tail), aDrop.z kind (0 a streak, 1 a ripple
// ring on the ground, 2 a drop bouncing off it), aDrop.w the layer (under
// 0.5: a box half the size, so drops crowd round the camera). Streaks
// lean with the wind and keep a width of about a pixel and a half at any
// distance (thinner ones fade instead of flickering). Each drop takes the
// color of the light it falls through: the gray day, the nearest street
// lamps and neon (uLamp, refilled as the camera moves), the player's
// headlights and the lightning. The bolt (uMode 1) is a ribbon in world
// space, its glow across it.
const RAIN_VS = `
attribute vec4 aDrop;
uniform float uTime;
uniform vec3 uBox;
uniform vec3 uVel;
uniform float uLen;
uniform float uMode;
uniform float uRings;
uniform float uPx;
uniform vec3 uAmb;
uniform vec4 uLamp[6];
uniform vec3 uLampC[6];
uniform vec4 uHead;
uniform vec2 uGlass;
varying float vA;
varying vec3 vC;
varying vec3 vUv;
vec3 rwLit(vec3 w) {
  vec3 c = uAmb;
  for (int i = 0; i < 6; i++) {
    vec3 d = w - uLamp[i].xyz;
    c += uLampC[i] * (uLamp[i].w / (1.0 + dot(d, d) * 0.06)) * (1.0 - smoothstep(9.0, 16.0, length(d)));
  }
  if (uHead.w > 0.0) {
    vec2 d = w.xz - uHead.xy;
    vec2 f = vec2(cos(uHead.z), sin(uHead.z));
    float along = dot(d, f), across = abs(f.x * d.y - f.y * d.x);
    if (along > 1.0) c += vec3(1.0, 0.95, 0.85) * uHead.w * (1.0 - smoothstep(0.4 + along * 0.3, 0.9 + along * 0.4, across)) * (1.0 - smoothstep(6.0, 30.0, along)) * (1.0 - smoothstep(0.4, 2.6, w.y));
  }
  return c;
}
void main() {
  vUv = aDrop.xyz;
  if (uMode > 0.5) {
    vC = vec3(0.82, 0.88, 1.0);
    vA = aDrop.y;
    vUv.y = 0.0;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
    return;
  }
  float kind = aDrop.z;
  vec3 box = uBox * (aDrop.w < 0.5 ? 0.5 : 1.0);
  float spd = 0.85 + 0.3 * fract(position.x * 7.13 + position.z * 3.71);
  if (kind > 2.5) {
    // Beads on the windshield (Hood and Cockpit views; uGlass.x), in
    // screen space over the glass: each lands, sits, then runs down the
    // glass (or back up it, blown by the air at speed; uGlass.y).
    if (uGlass.x < 0.01) { gl_Position = vec4(0.0, 0.0, 2.0, 1.0); vA = 0.0; vC = vec3(0.0); return; }
    float life = fract(uTime * (0.07 + 0.09 * spd) + position.y);
    vec2 sp = vec2(position.x * 2.0 - 1.0, position.z * 1.1 - 0.15);
    float run = max(0.0, life - 0.5) / 0.5;
    sp.y += mix(-1.0, 1.4, uGlass.y) * run * run * 0.7;
    sp.x += uGlass.y * run * run * (position.x - 0.5) * 0.4;
    float r = (0.008 + 0.016 * fract(position.x * 13.7 + position.y * 5.3)) * smoothstep(0.0, 0.06, life);
    float asp = projectionMatrix[1][1] / projectionMatrix[0][0];
    vec2 off = vec2(aDrop.x, (aDrop.y * 2.0 - 1.0) * (1.0 + run * 1.5 * (1.0 - uGlass.y * 0.5))) * r;
    vUv = vec3(aDrop.x, aDrop.y * 2.0 - 1.0, 3.0);
    vA = uGlass.x * (1.0 - smoothstep(0.85, 1.0, life));
    vC = rwLit(cameraPosition);
    gl_Position = vec4(sp + off * vec2(1.0, asp), -0.9999, 1.0);
    return;
  }
  vec3 dir = normalize(uVel);
  vec3 w;
  float width = 0.02;
  float fade = 1.0;
  if (kind < 0.5) {
    vec3 p = position * box + uVel * (spd * uTime);
    vec3 rel = mod(p - cameraPosition + box * 0.5, box) - box * 0.5;
    vec3 head = cameraPosition + rel;
    // Drops right at the lens would cross the whole screen as one hard line.
    fade = smoothstep(1.2, 3.2, length(rel)) * (1.0 - smoothstep(0.55, 1.0, length(rel.xz) / (box.x * 0.5))) * (1.0 - smoothstep(0.3, 0.5, abs(rel.y) / box.y));
    // Not under the ground (the sea is a little lower).
    fade *= smoothstep(-0.9, -0.2, head.y);
    w = head - dir * (uLen * spd * aDrop.y);
  } else {
    // Splashes: a fresh place each cycle, on the ground round the camera.
    float rate = kind < 1.5 ? 1.7 : 2.3;
    float cyc = uTime * rate * spd + position.y;
    float age = fract(cyc);
    vec2 at = fract(position.xz + floor(cyc) * vec2(0.618, 0.382));
    vec2 rel = mod(at * box.xz * 0.7 - cameraPosition.xz + box.xz * 0.35, box.xz * 0.7) - box.xz * 0.35;
    vec3 base = vec3(cameraPosition.x + rel.x, 0.03, cameraPosition.z + rel.y);
    fade = smoothstep(1.5, 3.0, length(rel)) * (1.0 - smoothstep(0.6, 1.0, length(rel) / (box.x * 0.35)));
    if (kind < 1.5) {
      // Where the ground's own shader rings the wet road (citypatch.js,
      // Normal and High) this second set of rings is not drawn.
      if (uRings < 0.5) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vC = vec3(0.0); return; }
      // A ring spreading on the ground: a flat quad, uv -1..1 both ways.
      float r = 0.06 + 0.34 * age;
      w = base + vec3(aDrop.x * r, 0.0, (aDrop.y * 2.0 - 1.0) * r);
      vUv.y = aDrop.y * 2.0 - 1.0;
      vA = (1.0 - age) * (1.0 - age) * fade * 0.55;
      vC = rwLit(base + vec3(0.0, 0.4, 0.0));
      gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      return;
    }
    // A drop thrown back up: a short streak rising and falling.
    float h = 4.0 * age * (1.0 - age) * 0.16;
    vec3 head = base + vec3(0.0, h + 0.02, 0.0);
    fade *= 1.0 - age;
    dir = vec3(0.0, 1.0 - 2.0 * step(0.5, age), 0.0);
    w = head - dir * (0.07 * aDrop.y);
    width = 0.012;
  }
  vec3 side = normalize(cross(dir, w - cameraPosition));
  float dist = length(w - cameraPosition);
  float need = dist * uPx * 1.4;
  float wd = max(width, need);
  w += side * (aDrop.x * wd * 0.5);
  vA = (1.0 - aDrop.y * 0.75) * fade * clamp(width / need, 0.35, 1.0);
  vC = rwLit(w);
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`;
const RAIN_FS = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uMode;
varying float vA;
varying vec3 vC;
varying vec3 vUv;
void main() {
  float a;
  if (uMode > 0.5) {
    // The bolt: a white-hot core in a violet-blue glow.
    float x = vUv.x;
    float core = exp(-x * x * 45.0);
    float glow = exp(-x * x * 5.0) * 0.6 + exp(-x * x * 1.5) * 0.15;
    gl_FragColor = vec4(mix(vC * 0.8, vec3(1.0), core) * (core * 2.4 + glow) * vA * uOpacity, 1.0);
    #include <colorspace_fragment>
    return;
  }
  if (vUv.z > 2.5) {
    // A bead: clear in the middle, a bright lower rim (the light it
    // bends) and a spark of highlight near the top.
    float r = length(vUv.xy);
    float rim = smoothstep(0.55, 0.95, r) * (1.0 - smoothstep(0.95, 1.0, r));
    float hi = exp(-dot(vUv.xy - vec2(-0.3, 0.35), vUv.xy - vec2(-0.3, 0.35)) * 30.0);
    a = (rim * (0.45 + 0.4 * max(-vUv.y, 0.0)) + hi * 0.9 + 0.12) * (1.0 - step(1.0, r));
    gl_FragColor = vec4(uColor * vC * (0.8 + hi), uOpacity * vA * a);
    #include <colorspace_fragment>
    return;
  }
  if (vUv.z > 0.5 && vUv.z < 1.5) {
    float r = length(vUv.xy);
    a = exp(-(r - 0.75) * (r - 0.75) * 40.0) * (1.0 - smoothstep(0.9, 1.0, r));
  } else {
    a = 1.0 - vUv.x * vUv.x;
  }
  gl_FragColor = vec4(uColor * vC, uOpacity * vA * a);
  #include <colorspace_fragment>
}`;

// The near puffs are only a sparse third layer under the sky-dome clouds.
const PUFFS = 8;
const SHOW_PUFFS = false;

// ---- builders ---------------------------------------------------------------
function makeCloudGeometry(rng) {
  const parts = [];
  const n = 6;
  for (let i = 0; i < n; i++) {
    const g = new THREE.IcosahedronGeometry(1, 1);
    const s = i === 0 ? 1 : rng.range(0.5, 0.85);
    const ox = i === 0 ? 0 : rng.range(-1.1, 1.1), oz = i === 0 ? 0 : rng.range(-0.7, 0.7);
    g.scale(s * rng.range(1, 1.3), s * 0.5, s);
    g.translate(ox, s * 0.12, oz);
    parts.push(g);
  }
  const geo = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  geo.computeVertexNormals();
  // Lighter tops, grayer bellies.
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const v = 0.72 + 0.28 * clamp((y + 0.3) / 0.8, 0, 1);
    col[i * 3] = v; col[i * 3 + 1] = v; col[i * 3 + 2] = v * 1.02;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// Axis-aligned unit quad on the ground (y = 0), uv -1..1.
function quadGeometry() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([-1, -1, 1, -1, 1, 1, -1, 1], 2));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  return g;
}

// Lights the ground under it: the picture below times (1 + light), so a
// warm pool takes the color of the asphalt or paving it falls on, and
// dark ground stays dark instead of turning a flat milky gray.
function poolMaterial(color, head = false) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color().setHex(color, THREE.SRGBColorSpace) },
      uIntensity: { value: 0 },
      uFadeNear: { value: 160 },
      uFadeFar: { value: 420 },
      uHead: { value: head ? 1 : 0 },
      uTailColor: { value: new THREE.Color() },
      uTailIntensity: { value: 0 },
      uTailFade: { value: new THREE.Vector2(1, 2) },
    },
    vertexShader: POOL_VS,
    fragmentShader: POOL_FS,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.DstColorFactor,
    blendDst: THREE.OneFactor,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  });
}

const MAX_CARS = 10;
// Rain quads at most (High; Normal draws 65 %, Low 25 %) and bolt segments.
const RAIN_DROPS = 5200;
const RAIN_SHARE = { Low: 0.25, Normal: 0.65, High: 1 };
const BOLT_SEGS = 40;
// Wet-road reflections of car lamps: two heads and two tails a car.
const CAR_STREAKS = (MAX_CARS + 1) * 4;

// Seconds the clock takes from the dusk title back to the start time.
export const TITLE_GLIDE_S = 1.4;

export function createDayNight(game, { dayMinutes = 14, seed = 90731 } = {}) {
  const rng = createRng(seed);
  if (!Number.isFinite(game.clock)) game.clock = 9;
  // A time the player chose in Settings survives a restart.
  const savedTime = game.progress && game.progress.settings;
  if (savedTime && savedTime.liveTime === false && Number.isFinite(savedTime.timeOfDay)) {
    game.clock = savedTime.timeOfDay;
    game.timeLocked = true;
  }

  // Day speed: nights pass about twice as fast, golden hours a third
  // slower, midday a little faster (clockRate), and a whole day takes
  // `dayMinutes` real minutes.
  let slow = 0;
  for (let h = 0; h < 24; h += 0.05) slow += 0.05 / clockRate(h + 0.025);
  const baseRate = slow / (Math.max(0.1, dayMinutes) * 60); // hours per second at full day

  // ---- weather state ----
  // Looks only (no effect on driving): wet, how wet the streets still are
  // (dries a few minutes after the rain); flash, the lightning now (0..1);
  // after, the clear-up after a downpour (wet streets in sunshine, a bow).
  // cover, how much fair-weather cloud is up (0.15 a nearly bare sky ..
  // 0.6 well scattered): it wanders slowly, so no two hours look alike.
  const W = (game.weather = { name: 'clear', rain: 0, fog: 0, wind: 3, windDir: 0.6, overcast: 0, wet: 0, flash: 0, after: 0, cover: 0.4 });
  // The cloud cover's own seeded stream, so the weather's walk is unchanged.
  const crng = createRng(seed + 1543);
  let coverTarget = 0.4;
  const ODDS = [0, 0, 0, 0];
  const PHOTO = { map: new Map(), pending: 0, on: false, frame: 0, mix: { a: 0, b: 0, t: 0 }, tB: 0, tO: 0, tS: 0, sky: {}, wt: [1, 1, 1] };
  // Lightning: its own seeded stream, so the weather's walk is unchanged.
  const lrng = createRng(seed + 977);
  const BOLT = { t: 99, next: 4, az: 0, dist: 500, seed: 0, n: 0, shaped: -1 };
  const wFrom = [0, 0, 0, 3], wTo = [0, 0, 0, 3];
  let wT = 1; // transition progress 0..1
  let spellLeft = rng.range(3, 6); // game hours until the next change
  let windDirTarget = W.windDir;

  function startWeather(name, instant) {
    if (!W_TARGET[name]) return;
    wFrom[0] = W.overcast; wFrom[1] = W.rain; wFrom[2] = W.fog; wFrom[3] = W.wind;
    const t = W_TARGET[name];
    for (let i = 0; i < 4; i++) wTo[i] = t[i];
    wT = instant ? 1 : 0;
    if (instant) {
      applyWeatherBlend(1);
      // Soaked at once; a sudden clear-up leaves the streets to dry.
      W.wet = Math.max(W.wet, W.rain);
      if (W.rain > 0.5) W.after = 1;
    }
    windDirTarget = rng.range(0, TAU);
    if (name !== W.name) {
      W.name = name;
      if (game.events && game.events.emit) game.events.emit('weather', name);
    }
  }
  function applyWeatherBlend(e) {
    W.overcast = wFrom[0] + (wTo[0] - wFrom[0]) * e;
    W.rain = wFrom[1] + (wTo[1] - wFrom[1]) * e;
    W.fog = wFrom[2] + (wTo[2] - wFrom[2]) * e;
    W.wind = wFrom[3] + (wTo[3] - wFrom[3]) * e;
  }
  // Wet streets, the clear-up and the lightning, in fixed steps.
  function stormStep(dt) {
    const rn = W.rain;
    // Soaked within seconds of a downpour; dry about four minutes after.
    W.wet = rn > W.wet ? Math.min(rn, W.wet + dt / 6) : Math.max(rn, W.wet - dt / 240);
    // The clear-up: high once the rain has fallen, fades over three minutes.
    W.after = rn > 0.5 ? Math.max(W.after, rn) : Math.max(0, W.after - dt / 180);
    // A strike every 5 to 14 s in a full downpour.
    if (rn > 0.75 && W.name === 'rain') {
      BOLT.next -= dt;
      if (BOLT.next <= 0) strikeNow();
    }
    BOLT.t += dt;
    W.flash = flashAt(BOLT.t);
  }
  function strikeNow() {
    BOLT.next = lrng.range(5, 14);
    BOLT.t = 0;
    BOLT.az = lrng.range(-0.32, 0.32);
    BOLT.dist = lrng.range(650, 1150);
    BOLT.seed = lrng.int(1, 1e6);
    BOLT.n++;
    if (game.events && game.events.emit) game.events.emit('lightning', BOLT.dist);
  }
  // The flash: a first stroke, a weaker restrike and a long one after.
  function flashAt(t) {
    if (t > 1.2) return 0;
    let f = Math.exp(-t / 0.05);
    if (t > 0.11) f += 0.55 * Math.exp(-(t - 0.11) / 0.04);
    if (t > 0.26) f += 0.85 * Math.exp(-(t - 0.26) / 0.13);
    return Math.min(1, f);
  }
  function pickNext() {
    weatherOdds(W.name, Number.isFinite(game.clock) ? game.clock : 12, ODDS);
    let r = rng.next();
    for (let i = 0; i < 4; i++) {
      r -= ODDS[i];
      if (r <= 0) return WEATHERS[i];
    }
    return 'clear';
  }

  // ---- drawing (only with a scene) ----
  const scene = game.scene || null;
  const V = scene ? buildVisuals() : null;
  const S = {}; // reused skyAt output
  let lastKey = -1, lastKey2 = -1;
  let hpxNow = 720;
  let rainTime = 0;
  let cloudDrift = 0;
  let forceApply = true;

  function buildVisuals() {
    const vis = {};
    // Sky dome: inverted sphere following the camera, drawn first.
    const domeMat = new THREE.ShaderMaterial({
      uniforms: {
        uZenith: { value: new THREE.Color() },
        uHorizon: { value: new THREE.Color() },
        uFog: { value: new THREE.Color() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) },
        uSunCol: { value: new THREE.Color() },
        uMoonDir: { value: new THREE.Vector3(0, 1, 0) },
        uSun: { value: 1 },
        uMoon: { value: 0 },
        uGlow: { value: 1 },
        uAway: { value: 0 },
        uCity: { value: new THREE.Color(0, 0, 0) },
        uCloud: { value: new THREE.Vector4(0.4, 0.3, 0, 0) },
        uDrift: { value: new THREE.Vector4() },
        uShade: { value: 1 },
        uField: { value: cloudFieldTexture() },
        uPhA: { value: null }, uPhB: { value: null }, uPhO: { value: null }, uPhS: { value: null },
        uPh: { value: new THREE.Vector4() },
        uPhRot: { value: new THREE.Vector4() },
        uPhGain: { value: new THREE.Vector4(1, 1, 1, 1) },
        uPhTintA: { value: new THREE.Vector3(1, 1, 1) },
        uPhTintB: { value: new THREE.Vector3(1, 1, 1) },
        uStorm: { value: new THREE.Vector4() },
        uBoltDir: { value: new THREE.Vector3(1, 0.2, 0) },
      },
      vertexShader: DOME_VS,
      fragmentShader: DOME_FS,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(1400, 32, 16), domeMat);
    dome.name = 'sky-dome';
    dome.renderOrder = SKY_ORDER.dome;
    dome.frustumCulled = false;
    scene.add(dome);
    vis.dome = dome;
    vis.domeU = domeMat.uniforms;

    // Stars: a few hundred points on the upper sky.
    const NS = 420;
    const sp = new Float32Array(NS * 3), sc = new Float32Array(NS * 3);
    for (let i = 0; i < NS; i++) {
      const th = rng.range(0, TAU), y = Math.pow(rng.next(), 0.7) * 0.95 + 0.04;
      const r = Math.sqrt(1 - y * y) * 1300;
      sp[i * 3] = Math.cos(th) * r; sp[i * 3 + 1] = y * 1300; sp[i * 3 + 2] = Math.sin(th) * r;
      const b = rng.range(0.35, 1);
      sc[i * 3] = b * 0.9; sc[i * 3 + 1] = b * 0.93; sc[i * 3 + 2] = b;
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('color', new THREE.BufferAttribute(sc, 3));
    const starMat = new THREE.PointsMaterial({ size: 2, sizeAttenuation: false, vertexColors: true, transparent: true, opacity: 0, depthWrite: false, fog: false });
    const stars = new THREE.Points(sg, starMat);
    stars.name = 'stars';
    stars.renderOrder = SKY_ORDER.stars;
    stars.frustumCulled = false;
    stars.visible = false;
    scene.add(stars);
    vis.stars = stars;

    // Clouds: one instanced mesh of merged puffs, drifting.
    const NC = PUFFS;
    const cloudMat = new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.85, depthWrite: false, fog: false, emissive: new THREE.Color(0x000000) });
    const clouds = new THREE.InstancedMesh(makeCloudGeometry(rng), cloudMat, NC);
    clouds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    clouds.frustumCulled = false;
    clouds.name = 'clouds';
    clouds.renderOrder = SKY_ORDER.clouds;
    scene.add(clouds);
    vis.clouds = clouds;
    vis.cloudX = new Float32Array(NC); vis.cloudY = new Float32Array(NC); vis.cloudZ = new Float32Array(NC);
    vis.cloudS = new Float32Array(NC); vis.cloudR = new Float32Array(NC);
    for (let i = 0; i < NC; i++) {
      vis.cloudX[i] = rng.range(-1150, 1150);
      vis.cloudZ[i] = rng.range(-1150, 1150);
      vis.cloudY[i] = rng.range(250, 400);
      vis.cloudS[i] = rng.range(45, 95);
      vis.cloudR[i] = rng.range(0, TAU);
    }

    // Windows and signs: the city mesh brings its own lit-window maps
    // (one per facade style); we only turn them up at dusk.
    const ud = (game.cityMesh && game.cityMesh.userData) || {};
    const mats = ud.materials || {};
    vis.ud = ud;
    vis.glowMats = ud.glowMats || [];
    vis.wet = ud.wet || null;
    vis.mats = mats;
    vis.dimMats = [mats.plainMat, mats.sidewalkMat, mats.grassMat, mats.landMat].filter(Boolean);
    vis.dimBase = vis.dimMats.map((m) => m.color.clone());

    // Street lamps, other fixed lights (beacons, runway edge lights) and
    // car headlamp bulbs: one additive points cloud.
    const lamps = ud.lamps || [];
    const extra = ud.glows || [];
    const NL = lamps.length + extra.length, NB = (MAX_CARS + 1) * 4;
    // SB:B4 neon halos: soft glow points at the lit signs of the street
    // fronts, after the car bulbs in the same cloud (no new draw, no new
    // program). Room for the High tier's signs; a tier fills what it lights.
    const fronts = (game.city && game.city.fronts) || [];
    const NHALO = neonHalos(fronts, TIERS.High.litNeonSigns).length;
    const NP = NL + NB + NHALO;
    const lp = new Float32Array(NP * 3), lc = new Float32Array(NP * 3), ls = new Float32Array(NP);
    const pool = [], poolCol = [], poolUv = [], poolIdx = [];
    for (let i = 0; i < extra.length; i++) {
      const e = extra[i], k = lamps.length + i;
      lp[k * 3] = e.x; lp[k * 3 + 1] = e.y; lp[k * 3 + 2] = e.z;
      lc[k * 3] = e.r; lc[k * 3 + 1] = e.g; lc[k * 3 + 2] = e.b;
      ls[k] = e.sky ? e.size + 100 : e.size;
    }
    for (let i = 0; i < lamps.length; i++) {
      const l = lamps[i];
      // (arm: a street kit post lamp, world/sbkit.js, has its lamp on top.)
      const rot = l.rot || 0, h = l.h || 7, arm = l.arm ?? 1.75;
      const x = l.x + Math.cos(rot) * arm, z = l.z + Math.sin(rot) * arm;
      lp[i * 3] = x; lp[i * 3 + 1] = h * 0.975 - 0.12; lp[i * 3 + 2] = z;
      const tone = lampIsLed(x, z) ? LAMP_LED : LAMP_SODIUM;
      lc[i * 3] = tone[0]; lc[i * 3 + 1] = tone[1]; lc[i * 3 + 2] = tone[2];
      ls[i] = 2.2;
      // Light pool on the ground below the head.
      const R = 7.5, y = 0.19, n = i * 4;
      pool.push(x - R, y, z - R, x + R, y, z - R, x + R, y, z + R, x - R, y, z + R);
      poolUv.push(-1, -1, 1, -1, 1, 1, -1, 1);
      poolCol.push(1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1);
      poolIdx.push(n, n + 2, n + 1, n, n + 3, n + 2);
    }
    // Car lamps in fours: two headlamps, then two red tail lamps.
    for (let i = NL; i < NL + NB; i++) {
      const tail = (i - NL) % 4 > 1;
      lc[i * 3] = 1; lc[i * 3 + 1] = tail ? 0.08 : 0.96; lc[i * 3 + 2] = tail ? 0.04 : 0.88;
      ls[i] = 0;
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage));
    lg.setAttribute('color', new THREE.BufferAttribute(lc, 3));
    lg.setAttribute('size', new THREE.BufferAttribute(ls, 1).setUsage(THREE.DynamicDrawUsage));
    const lampMat = new THREE.ShaderMaterial({
      uniforms: { uScale: { value: 600 }, uFadeNear: { value: 300 }, uFadeFar: { value: 900 }, uIntensity: { value: 0 } },
      vertexShader: GLOW_POINTS_VS,
      fragmentShader: GLOW_POINTS_FS,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lampPts = new THREE.Points(lg, lampMat);
    lampPts.name = 'lamp-glow';
    lampPts.frustumCulled = false;
    lampPts.visible = false;
    lampPts.renderOrder = BEHIND_GLASS.glow;
    scene.add(lampPts);
    vis.lampPts = lampPts;
    vis.lampU = lampMat.uniforms;
    vis.NL = NL;
    vis.NB = NB;
    vis.NH = NHALO;
    vis.fronts = fronts;
    vis.haloTier = '';
    vis.bulbCol = lg.attributes.color;
    vis.bulbPos = lg.attributes.position;
    vis.bulbSize = lg.attributes.size;

    if (lamps.length) {
      const pg = new THREE.BufferGeometry();
      pg.setAttribute('position', new THREE.Float32BufferAttribute(pool, 3));
      pg.setAttribute('uv', new THREE.Float32BufferAttribute(poolUv, 2));
      pg.setAttribute('color', new THREE.Float32BufferAttribute(poolCol, 3));
      pg.setIndex(poolIdx);
      pg.computeBoundingSphere();
      const poolMat = poolMaterial(0xffc98a);
      // One instance (identity, white): the program of the car pools.
      const pools = new THREE.InstancedMesh(pg, poolMat, 1);
      pools.setMatrixAt(0, new THREE.Matrix4());
      pools.setColorAt(0, new THREE.Color(1, 1, 1));
      pools.name = 'lamp-pools';
      pools.visible = false;
      pools.renderOrder = 1;
      scene.add(pools);
      vis.pools = pools;
      vis.poolU = poolMat.uniforms;

      // Reflection streaks (see STREAK_VS): x across -1..1, z along 0..1.
      // One per lamp (warm), then one per neon halo of the lit fronts
      // (their tube color, wider and fainter): neon smeared on the damp
      // road. A neon streak keeps the rank of its front, so a tier that
      // lights fewer signs draws fewer (updateStreaks).
      const NLm = lamps.length;
      const neon = [];
      const lit = litFronts(fronts, TIERS.High.litNeonSigns);
      for (let r = 0; r < lit.length; r++) {
        const hs = frontHalos(lit[r]);
        for (let j = 0; j < hs.length; j++) { hs[j].rank = r; neon.push(hs[j]); }
      }
      // After them, CAR_STREAKS slots for the head and tail lamps of the
      // nearest cars (placeBulbs writes them each frame; size 0 when unused).
      const NF = NLm + neon.length, NS = NF + CAR_STREAKS;
      const sp = new Float32Array(NS * 12), sl = new Float32Array(NS * 16), st = new Float32Array(NS * 16), si = [];
      // Light of each fixed one for the rain drops (color, height).
      vis.lightCol = new Float32Array(NF * 3);
      vis.lightY = new Float32Array(NF);
      const warm = new THREE.Color(0xffc27a).convertSRGBToLinear();
      const lampTint = [1, 1, 1, 0.9], ledTint = [0.8, 1.55, 4.2, 0.8];
      const nTint = [0, 0, 0, 1.15];
      const carTint = [0, 0, 0, 0];
      for (let i = 0; i < NS; i++) {
        let cx, cz, h, tint;
        if (i >= NF) {
          cx = 0; cz = 0; h = 0; tint = carTint;
        } else if (i < NLm) {
          cx = pool[i * 12] + 7.5; cz = pool[i * 12 + 2] + 7.5; h = lamps[i].h || 7;
          const led = lampIsLed(cx, cz);
          tint = led ? ledTint : lampTint;
          const tone = led ? LAMP_LED : LAMP_SODIUM;
          vis.lightCol.set(tone, i * 3);
          vis.lightY[i] = h * 0.95;
        } else {
          const e = neon[i - NLm];
          cx = e.x; cz = e.z; h = Math.max(4, e.y + 1.5);
          // Back to the tube color (the halo is dimmed), over the lamp color.
          const k = 1.9 / HALO_DIM;
          nTint[0] = e.r * k / warm.r; nTint[1] = e.g * k / warm.g; nTint[2] = e.b * k / warm.b;
          tint = nTint;
          vis.lightCol[i * 3] = e.r / HALO_DIM; vis.lightCol[i * 3 + 1] = e.g / HALO_DIM; vis.lightCol[i * 3 + 2] = e.b / HALO_DIM;
          vis.lightY[i] = e.y;
        }
        sp.set([-1, 0, 0, 1, 0, 0, 1, 0, 1, -1, 0, 1], i * 12);
        for (let k = 0; k < 4; k++) { sl.set([cx, 0, cz, h], i * 16 + k * 4); st.set(tint, i * 16 + k * 4); }
        const n = i * 4;
        si.push(n, n + 2, n + 1, n, n + 3, n + 2);
      }
      const sg = new THREE.BufferGeometry();
      sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
      sg.setAttribute('aLamp', new THREE.BufferAttribute(sl, 4).setUsage(THREE.DynamicDrawUsage));
      sg.setAttribute('aTint', new THREE.BufferAttribute(st, 4).setUsage(THREE.DynamicDrawUsage));
      vis.streakNF = NF;
      vis.carStreakOn = false;
      // Drawn: only the lamps near the camera (updateStreaks; they fade
      // out by uFadeFar anyway), the index refilled as the camera moves.
      const sIdx = new THREE.BufferAttribute(NS * 4 > 65535 ? new Uint32Array(si) : new Uint16Array(si), 1);
      sIdx.setUsage(THREE.DynamicDrawUsage);
      sg.setIndex(sIdx);
      sg.setDrawRange(0, 0);
      vis.streakLamps = new Float32Array(NS * 2);
      for (let i = 0; i < NS; i++) { vis.streakLamps[i * 2] = sl[i * 16]; vis.streakLamps[i * 2 + 1] = sl[i * 16 + 2]; }
      vis.streakNL = NLm;
      vis.streakRank = Int16Array.from(neon, (e) => e.rank);
      vis.streakCap = -1;
      vis.streakAt = [Infinity, Infinity];
      const streakMat = new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: warm },
          uIntensity: { value: 0 }, uFadeNear: { value: 60 }, uFadeFar: { value: 220 },
          uStretch: { value: 1 },
        },
        vertexShader: STREAK_VS,
        fragmentShader: STREAK_FS,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
      });
      const streaks = new THREE.Mesh(sg, streakMat);
      streaks.name = 'lamp-reflections';
      streaks.frustumCulled = false;
      streaks.visible = false;
      streaks.renderOrder = BEHIND_GLASS.streaks;
      scene.add(streaks);
      vis.streaks = streaks;
      vis.streakU = streakMat.uniforms;
    }

    // Headlight pools in front of lit vehicles and the red glow on the road
    // behind the same cars (brighter when braking): one instanced draw,
    // car k's head at instance 2k and its tail at 2k + 1 (aKind).
    const hq = quadGeometry();
    hq.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1], 3));
    const NH = MAX_CARS + 1;
    const kinds = new Float32Array(NH * 2);
    for (let i = 1; i < kinds.length; i += 2) kinds[i] = 1;
    hq.setAttribute('aKind', new THREE.InstancedBufferAttribute(kinds, 1));
    const poolMat = poolMaterial(0xfff0d8, true);
    poolMat.uniforms.uFadeNear.value = 80;
    poolMat.uniforms.uFadeFar.value = 200;
    poolMat.uniforms.uTailColor.value.setHex(0xff2a14, THREE.SRGBColorSpace);
    poolMat.uniforms.uTailFade.value.set(50, 140);
    const pools = new THREE.InstancedMesh(hq, poolMat, NH * 2);
    pools.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    pools.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(NH * 2 * 3), 3);
    pools.instanceColor.setUsage(THREE.DynamicDrawUsage);
    pools.frustumCulled = false;
    pools.visible = false;
    pools.count = 0;
    pools.renderOrder = 1;
    pools.name = 'car-light-pools';
    scene.add(pools);
    vis.carPools = pools;
    vis.carPoolU = poolMat.uniforms;

    // Rain: pooled quads wrapped in a box around the camera on the GPU
    // (RAIN_VS): streaks, ripple rings and bounced drops mixed through
    // the list, so any drawn share of it (a tier draws fewer) keeps the mix.
    const NR = RAIN_DROPS;
    const drng = createRng(seed + 4111);
    const rp = new Float32Array(NR * 12), rd = new Float32Array(NR * 16), ri = new Uint16Array(NR * 6);
    for (let i = 0; i < NR; i++) {
      const x = drng.next(), y = drng.next(), z = drng.next();
      const m = i % 13, kind = i % 40 === 39 ? 3 : m < 9 ? 0 : m < 11 ? 1 : 2;
      const layer = kind === 0 && drng.next() < 0.42 ? 0 : 1;
      for (let k = 0; k < 4; k++) {
        rp.set([x, y, z], i * 12 + k * 3);
        rd.set([k === 0 || k === 3 ? -1 : 1, k < 2 ? 0 : 1, kind, layer], i * 16 + k * 4);
      }
      const n = i * 4;
      ri.set([n, n + 1, n + 2, n, n + 2, n + 3], i * 6);
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(rp, 3));
    rg.setAttribute('aDrop', new THREE.BufferAttribute(rd, 4));
    rg.setIndex(new THREE.BufferAttribute(ri, 1));
    const rainUniforms = () => ({
      uTime: { value: 0 },
      // A small box: the same drops sit closer to the eye, so they read
      // as rain at phone size instead of a few faint hairs (0.13.5).
      uBox: { value: new THREE.Vector3(44, 26, 44) },
      uVel: { value: new THREE.Vector3(2, -24, 1) },
      uLen: { value: 1.5 },
      uMode: { value: 0 },
      uRings: { value: 1 },
      uPx: { value: 0.003 },
      uAmb: { value: new THREE.Color(0.7, 0.72, 0.76) },
      uLamp: { value: Array.from({ length: 6 }, () => new THREE.Vector4(0, -500, 0, 0)) },
      uLampC: { value: Array.from({ length: 6 }, () => new THREE.Color(0, 0, 0)) },
      uHead: { value: new THREE.Vector4() },
      uGlass: { value: new THREE.Vector2() },
      uColor: { value: new THREE.Color(0xc8d4e4) },
      uOpacity: { value: 0 },
    });
    const rainMat = new THREE.ShaderMaterial({
      uniforms: rainUniforms(),
      vertexShader: RAIN_VS,
      fragmentShader: RAIN_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const rain = new THREE.Mesh(rg, rainMat);
    rain.frustumCulled = false;
    rain.visible = false;
    rain.renderOrder = BEHIND_GLASS.rain;
    rain.name = 'rain';
    scene.add(rain);
    vis.rain = rain;
    vis.rainU = rainMat.uniforms;
    vis.NR = NR;
    vis.rainLamps = -1;
    vis.rainAt = [Infinity, Infinity];

    // Lightning: a forked ribbon in world space, the rain's program with
    // the bolt switch on (no program of its own). Its points are written
    // at each strike (strikeShape).
    const bp = new Float32Array(BOLT_SEGS * 12), bd = new Float32Array(BOLT_SEGS * 16), bi = new Uint16Array(BOLT_SEGS * 6);
    for (let i = 0; i < BOLT_SEGS; i++) {
      for (let k = 0; k < 4; k++) bd.set([k === 0 || k === 3 ? -1 : 1, 0, 0, 1], i * 16 + k * 4);
      const n = i * 4;
      bi.set([n, n + 1, n + 2, n, n + 2, n + 3], i * 6);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(bp, 3).setUsage(THREE.DynamicDrawUsage));
    bg.setAttribute('aDrop', new THREE.BufferAttribute(bd, 4).setUsage(THREE.DynamicDrawUsage));
    bg.setIndex(new THREE.BufferAttribute(bi, 1));
    const boltMat = new THREE.ShaderMaterial({
      uniforms: rainUniforms(),
      vertexShader: RAIN_VS,
      fragmentShader: RAIN_FS,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    });
    boltMat.uniforms.uMode.value = 1;
    const bolt = new THREE.Mesh(bg, boltMat);
    bolt.frustumCulled = false;
    bolt.visible = false;
    bolt.renderOrder = BEHIND_GLASS.rain;
    bolt.name = 'lightning';
    scene.add(bolt);
    vis.bolt = bolt;
    vis.boltU = boltMat.uniforms;
    vis.boltX = new Float32Array(2 * 23);
    vis.rainBest = new Int32Array(6);
    vis.rainBestD = new Float64Array(6);
    vis.streakCapNow = 0;

    vis.c1 = new THREE.Color();
    vis.c2 = new THREE.Color();
    vis.m4 = new THREE.Matrix4();
    vis.q = new THREE.Quaternion();
    vis.p = new THREE.Vector3();
    vis.s = new THREE.Vector3();
    vis.up = new THREE.Vector3(0, 1, 0);
    vis.bg = new THREE.Color();
    vis.near = new Int32Array(MAX_CARS);
    vis.nearD = new Float32Array(MAX_CARS);
    vis.lit = 0;
    vis.night = 0;
    vis.nightObjs = [stars, lampPts, vis.pools || null, vis.streaks || null];
    vis.nightWant = new Uint8Array(4);
    return vis;
  }

  // Night switch spread over frames (docs/PLAN_V2.md 1.4, hitch 6): the
  // night-only layers (stars, lamp glow, pools, reflections) turn off at
  // once but come on one a frame (revealNext), so dusk is never one long
  // frame. Their shaders and buffers are made ready at start (graphics.js
  // warm-up).
  function want(i, on) {
    const o = V.nightObjs[i];
    if (!o) return;
    V.nightWant[i] = on ? 1 : 0;
    if (!on) o.visible = false;
  }
  function revealNext() {
    for (let i = 0; i < V.nightObjs.length; i++) {
      const o = V.nightObjs[i];
      if (o && V.nightWant[i] === 1 && !o.visible) {
        o.visible = true;
        return;
      }
    }
  }

  // Desaturate and darken a color toward gray by k.
  function grayed(c, k, dark) {
    const l = (0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) * dark;
    c.r += (l - c.r) * k;
    c.g += (l - c.g) * k;
    c.b += (l - c.b) * k;
    return c;
  }
  function setLin(c, hex) {
    return c.setHex(hex, THREE.SRGBColorSpace);
  }

  // ---- photographed skies ----
  // Pictures load on demand (same origin, cached by the service worker)
  // and decode off the main thread; until the hour's picture is in, the
  // drawn sky shows. Low keeps them at 2048 px. Two hour pictures and the
  // weather pictures in use stay loaded; the rest are released.
  function loadPhoto(name) {
    const e = { tex: null, name };
    PHOTO.map.set(name, e);
    if (typeof Image === 'undefined' || typeof document === 'undefined' || game.skyPhotos === false) return e;
    PHOTO.pending++;
    const img = new Image();
    img.decoding = 'async';
    img.src = 'sky/' + name + '.jpg';
    const done = () => {
      PHOTO.pending--;
      if (PHOTO.map.get(name) !== e || !img.width) return;
      let src = img;
      const low = game.quality !== undefined && +game.quality < 1;
      if (low && img.width > 2048) {
        src = document.createElement('canvas');
        src.width = 2048; src.height = Math.round((img.height * 2048) / img.width);
        src.getContext('2d').drawImage(img, 0, 0, src.width, src.height);
      }
      const t = new THREE.Texture(src);
      t.wrapS = THREE.RepeatWrapping;
      t.wrapT = THREE.ClampToEdgeWrapping;
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.generateMipmaps = false;
      t.needsUpdate = true;
      e.tex = t;
    };
    (img.decode ? img.decode() : Promise.reject()).then(done, () => {
      img.onload = done;
      img.onerror = () => { PHOTO.pending--; };
      if (img.complete) done();
    });
    return e;
  }
  function photoTex(name) {
    const e = PHOTO.map.get(name) || loadPhoto(name);
    e.used = PHOTO.frame;
    return e.tex;
  }
  // Every frame: which pictures show, their shares, turns and brightness.
  function updatePhotos() {
    const U = V.domeU, P = PHOTO;
    P.frame++;
    const hour = Number.isFinite(game.clock) ? game.clock : 12;
    skyPhotoMix(hour, P.mix);
    const A = SKY_PHOTOS[P.mix.a], B = SKY_PHOTOS[P.mix.b];
    const ta = photoTex(A.name), tb = photoTex(B.name);
    const ov = W.overcast * (1 - 0.9 * W.rain), rn = smoothstep(0.05, 0.8, W.rain);
    const to = ov > 0.003 || P.map.has(SKY_WEATHER.overcast.name) ? photoTex(SKY_WEATHER.overcast.name) : null;
    const ts = rn > 0.003 || P.map.has(SKY_WEATHER.rain.name) ? photoTex(SKY_WEATHER.rain.name) : null;
    const on = !!ta;
    if (on !== P.on) { P.on = on; forceApply = true; }
    U.uPhA.value = ta; U.uPhB.value = tb || ta; U.uPhO.value = to || ta; U.uPhS.value = ts || ta;
    P.tB = tb ? P.mix.t : 0; P.tO = to ? ov : 0; P.tS = ts ? rn : 0;
    U.uPh.value.set(on ? 1 : 0, P.tB, P.tO, P.tS);
    skyAt(hour, P.sky);
    const az = Math.atan2(P.sky.sunZ, P.sky.sunX);
    const drift = hour * 14 / 360;
    U.uPhRot.value.set(skyPhotoTurn(P.mix.a, hour, az), skyPhotoTurn(P.mix.b, hour, az), drift, drift * 0.7 + 0.3);
    const wg = 1 - 0.86 * P.sky.night;
    U.uPhGain.value.set(1, 1, wg, wg * SKY_WEATHER.rain.gain);
    U.uPhTintA.value.set(A.tint[0], A.tint[1], A.tint[2]);
    U.uPhTintB.value.set(B.tint[0], B.tint[1], B.tint[2]);
    // Release pictures not asked for in the last few seconds.
    if (P.frame % 240 === 0) {
      for (const e of P.map.values()) {
        if (P.frame - e.used > 600 && e.tex) { e.tex.dispose(); P.map.delete(e.name); }
      }
    }
  }
  // The shown sky's color just above the horizon (linear), into `c`.
  function photoHorizon(c) {
    const P = PHOTO, A = SKY_PHOTOS[P.mix.a], B = SKY_PHOTOS[P.mix.b];
    const wg = 1 - 0.86 * (P.sky.night || 0);
    let r = 0, g = 0, b = 0;
    const add = (h, t, w) => { r += (h[0] / 255) * t[0] * w; g += (h[1] / 255) * t[1] * w; b += (h[2] / 255) * t[2] * w; };
    const rest = (1 - P.tO) * (1 - P.tS);
    add(A.horizon, A.tint, (1 - P.tB) * rest);
    add(B.horizon, B.tint, P.tB * rest);
    P.wt[0] = P.wt[1] = P.wt[2] = wg;
    add(SKY_WEATHER.overcast.horizon, P.wt, P.tO * (1 - P.tS));
    P.wt[0] = P.wt[1] = P.wt[2] = wg * SKY_WEATHER.rain.gain;
    add(SKY_WEATHER.rain.horizon, P.wt, P.tS);
    return c.setRGB(r, g, b, THREE.SRGBColorSpace);
  }

  // Sky, fog, lights and material tints: only when something moved.
  function applySky() {
    const ov = W.overcast, rn = W.rain, fg = W.fog, fl = W.flash;
    const key = Math.round(game.clock * 150) * 1e6 + Math.round(ov * 60) * 1e4 + Math.round(rn * 60) * 100 + Math.round(fg * 60);
    const key2 = Math.round(W.cover * 200) * 1e6 + Math.round(fl * 40) * 1e4 + Math.round(W.wet * 30) * 100 + Math.round(W.after * 30);
    if (key === lastKey && key2 === lastKey2 && !forceApply) return;
    lastKey = key;
    lastKey2 = key2;
    forceApply = false;
    skyAt(game.clock, S);
    const gray = clamp(ov * 0.8 + fg * 0.4, 0, 0.9);
    const dark = 1 - 0.18 * ov - 0.24 * rn;
    const U = V.domeU;
    grayed(setLin(U.uZenith.value, S.sky), gray, 1.05).multiplyScalar(dark);
    grayed(setLin(U.uHorizon.value, S.horizon), gray, 1).multiplyScalar(dark);
    const fogC = grayed(setLin(U.uFog.value, S.fog), gray * 0.9, 1).multiplyScalar(dark);
    // Storm light: a low gray-green cast under the deck by day (the
    // tropical squall look), slate blue-gray by night.
    if (rn > 0.01) {
      const day = 1 - S.night;
      const l = (0.2126 * fogC.r + 0.7152 * fogC.g + 0.0722 * fogC.b);
      V.c2.setRGB(l * 0.86, l * 1.02, l * 0.94);
      fogC.lerp(V.c2, rn * 0.8 * day);
      U.uZenith.value.lerp(V.c2.multiplyScalar(0.55), rn * 0.7 * day);
      U.uHorizon.value.lerp(fogC, rn * 0.5);
    }
    // Thick fog: the whole sky turns to fog color.
    const haze = fg * 0.85;
    U.uZenith.value.lerp(fogC, haze);
    U.uHorizon.value.lerp(fogC, Math.min(1, haze * 1.15));
    U.uSunDir.value.set(S.sunX, S.sunY, S.sunZ);
    U.uMoonDir.value.set(S.moonX, S.moonY, S.moonZ);
    setLin(U.uSunCol.value, S.sunColor);
    const clearSky = 1 - clamp(ov * 0.9 + fg * 0.9, 0, 1);
    U.uSun.value = clearSky * smoothstep(-0.04, 0.02, S.sunY);
    U.uGlow.value = (0.35 + 0.65 * clearSky) * smoothstep(-0.15, 0.05, S.sunY);
    U.uAway.value = 0.75 * (1 - smoothstep(0.08, 0.45, S.sunY)) * (1 - S.night) * (1 - 0.7 * gray);
    U.uMoon.value = clearSky * S.night * smoothstep(-0.02, 0.05, S.moonY);
    // Storm deck, flash and the clear-up's bow (sun up, low enough to throw one).
    const bow = W.after * (1 - rn) * clearSky * smoothstep(0.02, 0.12, S.sunY) * (1 - S.night);
    U.uStorm.value.set(smoothstep(0.35, 0.95, rn), fl, bow, 0);
    // City glow on the night horizon (stronger under cloud, which bounces
    // it back), and the same glow in the haze so the far city sinks into
    // a lit night sky rather than into gray.
    const cityK = smoothstep(0.3, 1, S.night) * (1 + 0.6 * ov - 0.5 * fg) * dark;
    U.uCity.value.setRGB(0.05, 0.03, 0.026).multiplyScalar(cityK);
    fogC.r += U.uCity.value.r * 0.7;
    fogC.g += U.uCity.value.g * 0.7;
    fogC.b += U.uCity.value.b * 0.7;
    // Under a photographed sky the haze takes the picture's own horizon
    // color, so the far city and sea sink into the sky that is shown.
    if (PHOTO.on) {
      photoHorizon(V.c1);
      fogC.lerp(V.c1, 0.75 * (1 - fg));
      U.uFog.value.copy(fogC);
    }

    if (scene.fog) {
      scene.fog.color.copy(fogC);
      scene.fog.near = Math.max(60, 220 + (60 - 220) * fg - 40 * rn);
      scene.fog.far = Math.max(350, (1050 + (350 - 1050) * fg) * (1 - 0.25 * rn));
    }
    // The haze toward the sun takes its light (hazeglow.js; the shader is graphics.js's).
    const sc = U.uSunCol.value;
    setHazeGlow(S.sunX, S.sunY, S.sunZ, sc.r, sc.g, sc.b, S.night, clearSky);
    if (scene.background && scene.background.isColor) scene.background.copy(fogC);
    else if (!scene.background) scene.background = V.bg.copy(fogC);

    // The graphics module (tone mapping, shadows, sky reflections) asks
    // for a stronger sun and less flat fill light through game.lightScale,
    // so shadows read; without it the plain look is kept.
    const LS = game.lightScale || null;
    const sunK = LS ? LS.sun * (1 - S.night) + LS.moon * S.night : 1;
    const hemiK = LS ? LS.hemi * (1 - S.night) + LS.hemiNight * S.night : 1;
    const L = game.lights;
    if (L && L.sun) {
      setLin(L.sun.color, S.sunColor);
      if (S.night > 0.5) grayed(L.sun.color, ov * 0.5, 1);
      L.sun.intensity = S.sunIntensity * sunK * Math.max(0.04, 1 - 0.68 * ov - 0.22 * rn - 0.2 * fg);
      L.sun.position.set(S.sunDirX * 100, S.sunDirY * 100, S.sunDirZ * 100);
    }
    if (L && L.hemi) {
      grayed(setLin(L.hemi.color, S.hemiSky), ov * 0.6, 1);
      setLin(L.hemi.groundColor, S.hemiGround);
      L.hemi.intensity = S.hemiIntensity * hemiK * (1 + 0.1 * ov - 0.12 * rn);
      if (rn > 0.01) L.hemi.color.lerp(V.c1.setRGB(0.6, 0.72, 0.66), 0.45 * rn * (1 - S.night));
      // The lightning lights the whole street a moment, blue-white.
      if (fl > 0.003) {
        L.hemi.color.lerp(V.c1.setRGB(0.8, 0.86, 1), Math.min(1, fl * 1.5));
        L.hemi.intensity += fl * (1.3 + 2.2 * S.night) * hemiK;
      }
    }

    const night = S.night;
    V.night = night;
    // Lamps, headlights and halos switch on by the clock (nightlook.js: on
    // from 18:36, while the low sun still casts long shadows), and earlier
    // in rain or fog.
    V.lit = clamp(Math.max(smoothstep(0.15, 0.6, night), lampLevel(game.clock), rn * 0.6, fg * 0.5), 0, 1);
    const glow = S.windowGlow * (LS ? LS.glow : 0.95);
    // Signs glow harder than rooms; shop windows a little softer.
    const signK = 1 + 0.9 * night, shopK = 1 - 0.3 * night;
    for (let i = 0; i < V.glowMats.length; i++) {
      const m = V.glowMats[i];
      m.emissiveIntensity = glow * (m === V.mats.detailMat ? signK : m === V.mats.shopfront ? shopK : 1);
    }
    // Rain: everything darkens a little, roads and sidewalks go glossy.
    const wt = W.wet;
    for (let i = 0; i < V.dimMats.length; i++) V.dimMats[i].color.copy(V.dimBase[i]).multiplyScalar((1 - 0.16 * wt) * (1 - 0.2 * night));
    // Night dew: streets keep a damp sheen after dark, so lamps and the
    // glowing sky show in them (rain makes them fully wet, and they stay
    // wet for a while after it).
    if (V.wet) V.wet.value = Math.max(wt, 0.5 * smoothstep(0.3, 0.9, night));
    CITY_U.uRwRain.value.set(rn, wt, fl, 0);
    if (V.mats.sidewalkMat) V.mats.sidewalkMat.roughness = 0.88 - 0.42 * wt;
    if (V.mats.asphaltMat) V.mats.asphaltMat.roughness = 0.93;

    // Shared sky state for the graphics module (reflections, shadows).
    const K = sys.sky;
    K.zenith.copy(U.uZenith.value);
    K.horizon.copy(U.uHorizon.value);
    K.fog.copy(fogC);
    K.sunColor.copy(U.uSunCol.value);
    K.sunDir.set(S.sunX, S.sunY, S.sunZ);
    K.lightDir.set(S.sunDirX, S.sunDirY, S.sunDirZ);
    K.sunDisc = U.uSun.value;
    K.glow = U.uGlow.value;
    K.night = night;
    K.lit = V.lit;
    K.overcast = ov;
    K.rain = rn;
    K.fogAmount = fg;
    K.flash = fl;
    K.wet = wt;
    // How crisp cast shadows should be: full in clear daylight, soft by
    // moonlight, gone while the light swings from sun to moon and back.
    const sunUp = smoothstep(-0.08, 0.14, S.sunY);
    K.shadow = Math.abs(2 * sunUp - 1) * (sunUp > 0.5 ? 1 : 0.55) * (1 - 0.8 * ov) * (1 - 0.7 * fg);
    K.version++;

    // Stars only once the sky is dark: none in a pink dusk sky (0.13.5).
    // The night picture has its own stars.
    const starA = PHOTO.on ? 0 : smoothstep(0.45, 0.95, night) * clearSky;
    V.stars.material.opacity = starA;
    want(0, starA > 0.02);

    // Clouds: lit by the scene lights; a little self-glow so nights are
    // not black blobs, grayer and denser when overcast.
    const cm = V.clouds.material;
    cm.opacity = (0.5 + 0.3 * ov) * (1 - 0.85 * fg);
    U.uCloud.value.set(clamp(W.cover + 0.6 * ov + 0.15 * rn, 0, 1), clamp(0.25 + 0.75 * ov, 0, 1), clamp(fg * 0.8, 0, 0.9), night);
    setLin(cm.emissive, S.sky).multiplyScalar(0.2 + 0.25 * night);
    cm.emissive.add(setLin(V.c1, S.horizon).multiplyScalar(0.18 * (1 - night)));
    cm.color.setScalar(1 - 0.35 * ov - 0.15 * rn);
    // The sky-dome layers replace the old puffs; the mesh stays (and the
    // update code) only as an option for a nearer layer.
    V.clouds.visible = SHOW_PUFFS && cm.opacity > 0.02;

    V.lampU.uIntensity.value = V.lit;
    want(1, V.lit > 0.01);
    if (V.pools) {
      V.poolU.uIntensity.value = V.lit * (0.9 + 1.5 * night);
      want(2, V.poolU.uIntensity.value > 0.01 && !V.ud.lampLightBaked);
    }
    if (V.streaks) {
      const wet = V.wet ? V.wet.value : rn;
      // A soaked road is a mirror: brighter and longer smears. Only in the
      // dark: under a daylight sky (lamps come on early in rain) a lamp's
      // or a headlight's mirror image is lost in the sky's (D 2026-12-28).
      V.streakU.uIntensity.value = V.lit * wet * smoothstep(0.1, 0.6, night) * (0.9 + 0.7 * wt);
      V.streakU.uStretch.value = 1 + 0.9 * wt;
      want(3, V.streakU.uIntensity.value > 0.01);
    }
    V.carPoolU.uIntensity.value = V.lit * (3 + 4 * night);
    V.carPoolU.uTailIntensity.value = V.lit * (0.8 + 0.8 * night);
    // Additive glows fade out with the fog instead of shining through it.
    const fn = scene.fog ? scene.fog.near : 220, ff = scene.fog ? scene.fog.far : 1050;
    V.lampU.uFadeNear.value = Math.min(300, fn);
    V.lampU.uFadeFar.value = Math.min(900, ff * 0.85);
    if (V.poolU) {
      V.poolU.uFadeNear.value = Math.min(160, fn);
      V.poolU.uFadeFar.value = Math.min(420, ff * 0.7);
    }
  }

  // Refills the streaks' index with the lamps within STREAK_R of the
  // camera, when it has moved STREAK_STEP since the last fill.
  const STREAK_R = 260, STREAK_STEP = 30;
  function updateStreaks(cam) {
    const S = V.streaks;
    if (!S || !cam || !S.visible) return;
    const x = cam.position.x, z = cam.position.z, at = V.streakAt;
    const tier = tierFor(Number.isFinite(game.quality) ? game.quality : 1);
    const cap = tier.neonGlow ? tier.litNeonSigns : 0;
    V.streakCapNow = cap;
    if (cap === V.streakCap && (x - at[0]) * (x - at[0]) + (z - at[1]) * (z - at[1]) < STREAK_STEP * STREAK_STEP) return;
    V.streakCap = cap;
    at[0] = x;
    at[1] = z;
    const L = V.streakLamps, idx = S.geometry.index, a = idx.array, r2 = (STREAK_R + STREAK_STEP) ** 2;
    let k = 0;
    for (let i = 0, n = L.length / 2; i < n; i++) {
      if (i >= V.streakNF) {
        const v = i * 4;
        a[k] = v; a[k + 1] = v + 2; a[k + 2] = v + 1; a[k + 3] = v; a[k + 4] = v + 3; a[k + 5] = v + 2;
        k += 6;
        continue;
      }
      const dx = L[i * 2] - x, dz = L[i * 2 + 1] - z;
      if (dx * dx + dz * dz > r2) continue;
      if (i >= V.streakNL && V.streakRank[i - V.streakNL] >= cap) continue;
      const v = i * 4;
      a[k] = v; a[k + 1] = v + 2; a[k + 2] = v + 1; a[k + 3] = v; a[k + 4] = v + 3; a[k + 5] = v + 2;
      k += 6;
    }
    S.geometry.setDrawRange(0, k);
    idx.clearUpdateRanges();
    idx.addUpdateRange(0, Math.max(6, k));
    idx.needsUpdate = true;
  }

  function updateClouds(cam) {
    if (!SHOW_PUFFS) return;
    const C = V.clouds, n = C.count;
    const cx = cam ? cam.position.x : 0, cz = cam ? cam.position.z : 0;
    const B = 1150, wx = Math.cos(W.windDir), wz = Math.sin(W.windDir);
    for (let i = 0; i < n; i++) {
      let dx = V.cloudX[i] + wx * cloudDrift - cx, dz = V.cloudZ[i] + wz * cloudDrift - cz;
      dx = ((((dx + B) % (2 * B)) + 2 * B) % (2 * B)) - B;
      dz = ((((dz + B) % (2 * B)) + 2 * B) % (2 * B)) - B;
      const fade = 1 - smoothstep(820, 1120, Math.max(Math.abs(dx), Math.abs(dz)));
      const s = V.cloudS[i] * (0.15 + 0.85 * fade);
      V.p.set(cx + dx, V.cloudY[i], cz + dz);
      V.q.setFromAxisAngle(V.up, V.cloudR[i]);
      V.s.set(s, s * 0.9, s * 0.8);
      V.m4.compose(V.p, V.q, V.s);
      C.setMatrixAt(i, V.m4);
    }
    C.instanceMatrix.needsUpdate = true;
  }

  // Up to MAX_CARS nearest moving cars plus the player's craft.
  function updateHeadlights(cam, alpha) {
    const H = V.carPools;
    // Car lamp streaks only on a wet road, and only where reflections are drawn.
    const S = V.streaks;
    V.carStreakOn = !!(S && S.visible && S.parent && V.streakU.uIntensity.value > 0.01 && W.wet > 0.05);
    if (V.carStreakOn) V.carStreakWritten = true;
    else clearCarStreaks();
    if (!(V.lit > 0.01) || !cam) {
      H.visible = false;
      CL.n = 0;
      if (V.NB && V.bulbSize.array[V.NL] !== 0) clearBulbs();
      return;
    }
    const vs = game.vehicles || [];
    const pv = game.player && game.player.vehicle;
    const near = V.near, nearD = V.nearD;
    let cnt = 0;
    const cx = cam.position.x, cz = cam.position.z;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v === pv || v.kind !== 'car' || v.asleep || !(Math.abs(v.speed) > 0.5 || v.driver || v.controls)) continue;
      const d = (v.x - cx) * (v.x - cx) + (v.z - cz) * (v.z - cz);
      if (d > 180 * 180) continue;
      let j = cnt < MAX_CARS ? cnt++ : MAX_CARS;
      if (j === MAX_CARS) {
        if (d >= nearD[MAX_CARS - 1]) continue;
        j = MAX_CARS - 1;
      }
      while (j > 0 && nearD[j - 1] > d) {
        near[j] = near[j - 1];
        nearD[j] = nearD[j - 1];
        j--;
      }
      near[j] = i;
      nearD[j] = d;
    }
    let k = 0;
    CL.n = 0;
    const bp = V.bulbPos.array, bs = V.bulbSize.array;
    let b = V.NL;
    if (pv) {
      if (placeHead(pv, k, alpha, 1)) {
        k++;
        b = placeBulbs(pv, b, alpha);
      }
    }
    for (let i = 0; i < cnt; i++) {
      const v = vs[near[i]];
      if (placeHead(v, k, alpha, 0.8)) {
        k++;
        b = placeBulbs(v, b, alpha);
      }
    }
    for (; b < V.NL + V.NB; b++) {
      bs[b] = 0;
      bp[b * 3 + 1] = -100;
      if (V.carStreakOn) carStreak(b - V.NL, 0, 0, 0, 0, 0, 0, 0, 0);
    }
    if (V.carStreakOn) markCarStreaks();
    H.count = 2 * k;
    H.visible = k > 0;
    H.instanceMatrix.needsUpdate = true;
    H.instanceColor.needsUpdate = true;
    markBulbs();
  }
  // SB:B4 the halo points of the tier's lit signs (the rest sized 0). Runs
  // at start and when the quality tier changes, never per frame.
  function fillHalos() {
    const name = tierName(Number.isFinite(game.quality) ? game.quality : 1);
    if (name === V.haloTier) return;
    V.haloTier = name;
    if (!V.NH) return;
    const tier = tierFor(Number.isFinite(game.quality) ? game.quality : 1);
    const list = tier.neonGlow ? neonHalos(V.fronts, tier.litNeonSigns) : [];
    const bp = V.bulbPos.array, bs = V.bulbSize.array, bc = V.bulbCol.array, k0 = V.NL + V.NB;
    for (let i = 0; i < V.NH; i++) {
      const e = list[i], k = k0 + i;
      bs[k] = e ? -e.size : 0; // negative: the soft halo kernel (GLOW_POINTS_VS)
      if (!e) continue;
      bp[k * 3] = e.x; bp[k * 3 + 1] = e.y; bp[k * 3 + 2] = e.z;
      bc[k * 3] = e.r; bc[k * 3 + 1] = e.g; bc[k * 3 + 2] = e.b;
    }
    for (const attr of [V.bulbPos, V.bulbSize, V.bulbCol]) {
      attr.clearUpdateRanges();
      attr.needsUpdate = true;
    }
    // The car bulbs send only their own range each frame (markAttr), which
    // took the place of this whole-array send when it came first: with the
    // buffer already on the GPU (a warm-up picture drawn before the first
    // frame) the halos then never arrived and no sign glowed. Until this
    // send has gone out, the car range carries the halos as well.
    V.haloOwed = true;
    V.bulbSize.onUpload(() => { V.haloOwed = false; });
    sys.halos = list.length;
  }
  function clearBulbs() {
    const bs = V.bulbSize.array;
    for (let b = V.NL; b < V.NL + V.NB; b++) bs[b] = 0;
    markBulbs();
    clearCarStreaks();
  }
  function clearCarStreaks() {
    if (!V.streaks || !V.carStreakWritten) return;
    V.carStreakWritten = false;
    for (let i = 0; i < CAR_STREAKS; i++) carStreak(i, 0, 0, 0, 0, 0, 0, 0, 0);
    markCarStreaks();
  }
  function markBulbs() {
    markAttr(V.bulbPos);
    markAttr(V.bulbSize);
  }
  function markAttr(attr) {
    attr.clearUpdateRanges();
    attr.addUpdateRange(V.NL * attr.itemSize, (V.NB + (V.haloOwed ? V.NH : 0)) * attr.itemSize);
    attr.needsUpdate = true;
  }
  function interp(v, alpha) {
    const a = alpha == null ? 1 : alpha;
    const px = Number.isFinite(v.px) ? v.px : v.x, pz = Number.isFinite(v.pz) ? v.pz : v.z;
    V.p.set(px + (v.x - px) * a, 0, pz + (v.z - pz) * a);
  }
  function placeHead(v, k, alpha, strength) {
    if (!Number.isFinite(v.x) || !Number.isFinite(v.heading)) return false;
    const air = v.kind === 'plane' || v.kind === 'heli';
    const y = +v.y || 0;
    let f = strength;
    if (air) f *= 1 - smoothstep(10, 45, y);
    if (!(f > 0.02)) return false;
    interp(v, alpha);
    const L = (v.spec && v.spec.length) || 4.5;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const len = air ? 26 : 24;
    const gy = v.kind === 'boat' ? (v.mesh ? v.mesh.position.y : -0.6) + 0.25 : 0.06;
    const ax = V.p.x, az = V.p.z;
    // Cars on a city whose ground shaders light themselves (graphics):
    // hand the lamps over instead of drawing pools.
    let skip = false;
    if (v.kind === 'car' && V.ud.lampLightBaked && CL.n < CL.max) {
      const o = CL.n * 8, d = CL.data;
      d[o] = ax; d[o + 1] = az; d[o + 2] = ch; d[o + 3] = sh;
      d[o + 4] = f; d[o + 5] = f * (brakeAsk(v) > 0.1 ? 2.6 : 0.9); d[o + 6] = L / 2;
      CL.n++;
      skip = true;
    }
    // The cone starts at the nose (from the air: below and ahead).
    const start = air ? L / 2 + y * 0.6 : L / 2 - 0.6;
    V.p.x = ax + ch * (start + len / 2);
    V.p.z = az + sh * (start + len / 2);
    V.p.y = air ? 0.06 : gy;
    V.q.setFromAxisAngle(V.up, -v.heading);
    V.s.set(skip ? 0.001 : len, 1, skip ? 0.001 : air ? 14 : 10);
    V.m4.compose(V.p, V.q, V.s);
    V.carPools.setMatrixAt(2 * k, V.m4);
    V.carPools.instanceColor.setXYZ(2 * k, f, f, f);
    // Tail glow: cars only (none on the water or in the air).
    const tf = v.kind === 'car' && !skip ? f * (brakeAsk(v) > 0.1 ? 1.9 : 0.7) : 0;
    V.p.x = ax - ch * (L / 2 + 1.2);
    V.p.z = az - sh * (L / 2 + 1.2);
    V.p.y = gy;
    V.s.set(tf > 0 ? 3.4 : 0.001, 1, tf > 0 ? 3.6 : 0.001);
    V.m4.compose(V.p, V.q, V.s);
    V.carPools.setMatrixAt(2 * k + 1, V.m4);
    V.carPools.instanceColor.setXYZ(2 * k + 1, tf, tf, tf);
    return true;
  }
  function placeBulbs(v, b, alpha) {
    if (v.kind !== 'car' || b + 4 > V.NL + V.NB) return b;
    interp(v, alpha);
    const L = (v.spec && v.spec.length) || 4.5, Wd = (v.spec && v.spec.width) || 1.8;
    const ch = Math.cos(v.heading), sh = Math.sin(v.heading);
    const fx = V.p.x + ch * (L / 2 + 0.05), fz = V.p.z + sh * (L / 2 + 0.05);
    const bp = V.bulbPos.array, bs = V.bulbSize.array;
    for (let s = -1; s <= 1; s += 2) {
      const o = Wd * 0.36 * s;
      bp[b * 3] = fx - sh * o;
      bp[b * 3 + 1] = 0.68;
      bp[b * 3 + 2] = fz + ch * o;
      bs[b] = 0.9;
      b++;
    }
    const rx = V.p.x - ch * (L / 2 + 0.05), rz = V.p.z - sh * (L / 2 + 0.05);
    const brake = brakeAsk(v) > 0.1;
    const tk = brake ? 0.75 : 0.45;
    for (let s = -1; s <= 1; s += 2) {
      const o = Wd * 0.38 * s;
      bp[b * 3] = rx - sh * o;
      bp[b * 3 + 1] = 0.8;
      bp[b * 3 + 2] = rz + ch * o;
      bs[b] = tk;
      b++;
    }
    // Their smears on a wet road: white under the heads, red under the tails.
    if (V.carStreakOn) {
      for (let j = 4; j >= 1; j--) {
        const k = b - j, tail = j <= 2;
        const g = tail ? (brake ? 1.7 : 0.95) : 0.75;
        carStreak(k - V.NL, bp[k * 3], bp[k * 3 + 2], tail ? 2.6 : 3.4, tail ? 1 : 1, tail ? 0.11 : 1.75, tail ? 0.16 : 4.4, g, tail ? 0.5 : 0.6);
      }
    }
    return b;
  }
  // One car lamp's wet-road streak (STREAK_VS): slot 0..CAR_STREAKS-1.
  function carStreak(slot, x, z, len, r, g, b, k, wd) {
    const i = V.streakNF + slot, A = V.streaks.geometry.attributes, la = A.aLamp.array, ta = A.aTint.array;
    for (let q = 0; q < 4; q++) {
      const o = i * 16 + q * 4;
      la[o] = x; la[o + 2] = z; la[o + 3] = len;
      ta[o] = r * k; ta[o + 1] = g * k; ta[o + 2] = b * k; ta[o + 3] = wd;
    }
  }
  function markCarStreaks() {
    if (!V.streaks) return;
    const A = V.streaks.geometry.attributes;
    for (const attr of [A.aLamp, A.aTint]) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(V.streakNF * 16, CAR_STREAKS * 16);
      attr.needsUpdate = true;
    }
  }

  function updateRain(cam, dt) {
    const R = V.rain;
    const rn = W.rain;
    R.visible = rn > 0.01 && !!cam;
    if (!R.visible) return;
    rainTime += dt;
    if (rainTime > 5000) rainTime = 0;
    const U = V.rainU;
    U.uTime.value = rainTime;
    U.uRings.value = V.ud.lampLightBaked && CITY_U.uRwDetail.value > 0.5 ? 0 : 1;
    // Driven at a slant by the squall's wind, in gusts.
    const gust = 1 + 0.25 * Math.sin(rainTime * 0.7) + 0.12 * Math.sin(rainTime * 1.9 + 1);
    const wl = W.wind * (0.6 + 0.9 * rn) * gust;
    U.uVel.value.set(Math.cos(W.windDir) * wl, -24, Math.sin(W.windDir) * wl);
    // Light streaks; softer at night, where the lamps and the neon light
    // the drops falling through them instead.
    U.uOpacity.value = 0.62 * rn * (1 - 0.4 * V.night);
    const n = V.night, f = W.flash;
    U.uAmb.value.setRGB(0.74 - 0.6 * n + 2 * f, 0.78 - 0.62 * n + 2.1 * f, 0.82 - 0.6 * n + 2.4 * f);
    U.uPx.value = 2 * Math.tan(((cam.fov || 60) * Math.PI) / 360) / Math.max(200, hpxNow);
    // The player's headlights pick the rain out ahead of the car.
    const pv = game.player && game.player.vehicle;
    const hd = U.uHead.value;
    if (pv && pv.kind === 'car' && V.lit > 0.05 && Number.isFinite(pv.x)) hd.set(pv.x, pv.z, pv.heading, 1.4 * V.lit * (0.4 + 0.6 * n));
    else hd.w = 0;
    rainLamps(cam);
    // Beads on the windshield in the Hood and Cockpit views.
    const view = game.chase && game.chase.getView ? game.chase.getView() : '';
    const glassOn = pv && pv.kind === 'car' && (view === 'Hood' || view === 'Cockpit');
    const gl = U.uGlass.value;
    gl.x = glassOn ? Math.min(1, gl.x + dt * 0.5) * 1 : 0;
    gl.y = glassOn ? smoothstep(12, 30, Math.abs(pv.speed || 0)) : 0;
    const tier = tierName(Number.isFinite(game.quality) ? game.quality : 1);
    const share = RAIN_SHARE[tier] || 0.7;
    R.geometry.setDrawRange(0, Math.round(V.NR * share * (0.35 + 0.65 * rn)) * 6);
  }
  // The six lights nearest the camera (lamps and neon) light the drops;
  // refilled after the camera has moved 4 m, or when the lamps come on.
  function rainLamps(cam) {
    const U = V.rainU, at = V.rainAt;
    const x = cam.position.x, y = cam.position.y, z = cam.position.z;
    const lit = V.lit > 0.05 ? 1 : 0;
    if (lit === V.rainLamps && (x - at[0]) ** 2 + (z - at[1]) ** 2 < 16) {
      if (lit) for (let j = 0; j < 6; j++) U.uLamp.value[j].w = U.uLampC.value[j].userK * V.lit;
      return;
    }
    V.rainLamps = lit;
    at[0] = x; at[1] = z;
    const L = V.streakLamps, C = V.lightCol, Y = V.lightY;
    const best = V.rainBest, bestD = V.rainBestD;
    bestD.fill(1e9);
    best.fill(-1);
    if (lit && L && C) {
      const nf = V.streakNF;
      for (let i = 0; i < nf; i++) {
        const dx = L[i * 2] - x, dz = L[i * 2 + 1] - z, dy = Y[i] - y;
        const d = dx * dx + dz * dz + dy * dy * 0.25;
        if (d > 900 || d >= bestD[5]) continue;
        if (i >= V.streakNL && V.streakRank[i - V.streakNL] >= V.streakCapNow) continue;
        let j = 5;
        while (j > 0 && bestD[j - 1] > d) { bestD[j] = bestD[j - 1]; best[j] = best[j - 1]; j--; }
        bestD[j] = d; best[j] = i;
      }
    }
    for (let j = 0; j < 6; j++) {
      const i = best[j], l = U.uLamp.value[j], c = U.uLampC.value[j];
      if (i < 0) { l.set(0, -500, 0, 0); c.userK = 0; continue; }
      const neon = i >= V.streakNL;
      l.set(L[i * 2], Y[i], L[i * 2 + 1], 0);
      c.setRGB(C[i * 3], C[i * 3 + 1], C[i * 3 + 2]);
      c.userK = neon ? 1.6 : 2.2;
      l.w = c.userK * V.lit;
    }
  }

  // The bolt's ribbon for the latest strike: a main channel stepping down
  // from the cloud base with side forks, in a plane facing the camera,
  // somewhere ahead of it. Seeded by the strike, written once.
  function shapeBolt(cam) {
    BOLT.shaped = BOLT.n;
    const br = createRng(BOLT.seed);
    const az = camYaw(cam) + BOLT.az;
    const cx = cam.position.x + Math.cos(az) * BOLT.dist, cz = cam.position.z + Math.sin(az) * BOLT.dist;
    const sx = -Math.sin(az), sz = Math.cos(az); // across the view
    const P = V.bolt.geometry.attributes.position.array, D = V.bolt.geometry.attributes.aDrop.array;
    let seg = 0;
    // From the cloud base just above the top of the view down to the ground.
    const e = cam.matrixWorld.elements;
    const pitch = Math.asin(clamp(-e[9], -1, 1));
    const topEl = clamp(pitch + ((cam.fov || 60) * Math.PI) / 360, 0.08, 1.2);
    const top = clamp(BOLT.dist * Math.tan(topEl) * (1.02 + br.next() * 0.1), 140, 420);
    const put = (x0, y0, z0, x1, y1, z1, w, k) => {
      if (seg >= BOLT_SEGS) return;
      const o = seg * 12, d = seg * 16;
      P[o] = x0 - sx * w; P[o + 1] = y0; P[o + 2] = z0 - sz * w;
      P[o + 3] = x0 + sx * w; P[o + 4] = y0; P[o + 5] = z0 + sz * w;
      P[o + 6] = x1 + sx * w; P[o + 7] = y1; P[o + 8] = z1 + sz * w;
      P[o + 9] = x1 - sx * w; P[o + 10] = y1; P[o + 11] = z1 - sz * w;
      for (let q = 0; q < 4; q++) D[d + q * 4 + 1] = k;
      seg++;
    };
    // Main channel: 22 steps down to the ground.
    const N = 22;
    let px = 0, py = top;
    const fork = [5 + Math.floor(br.next() * 3), 9 + Math.floor(br.next() * 4), 14 + Math.floor(br.next() * 3)];
    const mainX = V.boltX;
    for (let i = 1; i <= N; i++) {
      const y = top * (1 - i / N) + (i < N ? (br.next() - 0.5) * 8 : 0);
      const x = px + (br.next() - 0.5) * 46 + (i < 4 ? 5 : 0);
      mainX[i * 2] = x; mainX[i * 2 + 1] = y;
      put(cx + sx * px, py, cz + sz * px, cx + sx * x, y, cz + sz * x, 24, 1);
      px = x; py = y;
    }
    // Forks: thinner, dimmer, angling out and down, ending in the air.
    for (let f = 0; f < fork.length; f++) {
      const i0 = fork[f];
      let fx = mainX[i0 * 2], fy = mainX[i0 * 2 + 1];
      const dir = br.next() < 0.5 ? -1 : 1;
      const steps = 4 + Math.floor(br.next() * 3);
      for (let j = 0; j < steps; j++) {
        const x = fx + dir * (12 + br.next() * 26), y = fy - (14 + br.next() * 22);
        put(cx + sx * fx, fy, cz + sz * fx, cx + sx * x, y, cz + sz * x, 17 - j * 1.6, 0.7 - j * 0.09);
        fx = x; fy = y;
      }
    }
    while (seg < BOLT_SEGS) put(0, -999, 0, 0, -999, 0, 0, 0);
    V.bolt.geometry.attributes.position.needsUpdate = true;
    V.bolt.geometry.attributes.aDrop.needsUpdate = true;
    // The sky lights up toward it.
    const dl = Math.hypot(Math.cos(az), 0.35, Math.sin(az));
    V.domeU.uBoltDir.value.set(Math.cos(az) / dl, 0.35 / dl, Math.sin(az) / dl);
  }
  function camYaw(cam) {
    const e = cam.matrixWorld.elements;
    // The camera looks down its -z axis.
    return Math.atan2(-e[10], -e[8]);
  }
  function updateBolt(cam) {
    const B = V.bolt;
    const on = !!cam && BOLT.t < 0.45 && BOLT.n > 0;
    B.visible = on;
    if (!on) return;
    if (BOLT.shaped !== BOLT.n) shapeBolt(cam);
    V.boltU.uOpacity.value = (BOLT.t < 0.32 ? 0.7 : 0) + W.flash * 1.6;
  }

  // Lamps of the nearest cars for shaders that light the ground with them
  // (graphics.js): per car x, z, cos and sin of heading, headlight, tail
  // glow, half length, spare.
  const CL = { n: 0, max: 6, data: new Float32Array(6 * 8) };
  let title = null; // clock and weather held back while the title shows
  // After Start from a dusk title: the clock glides to the start time while
  // the camera blends down to the car (fixed steps, no wall clock).
  const glide = { on: false, t: 0, from: 0, to: 0 };
  // Hooks on the clock (DESIGN_PLAY.md package 14: the nightly fireworks at 9):
  // fn(hour) runs in the step the running clock passes `hour` (never while the
  // time is locked or jumped with setHour).
  const hourHooks = [];
  function runHooks(h0, h1) {
    for (let i = 0; i < hourHooks.length; i++) {
      const k = hourHooks[i];
      const hit = h1 >= h0 ? h0 < k.hour && k.hour <= h1 : k.hour > h0 || k.hour <= h1;
      if (!hit) continue;
      k.fn(k.hour);
    }
  }
  const sys = {
    name: 'daynight',
    carLamps: CL,
    fixedUpdate(dt) {
      if (!(dt > 0)) return;
      // Wet streets and lightning run on whatever the clock does.
      stormStep(dt);
      // The wind carries the clouds whatever the clock does (a locked time
      // of day still has a moving sky).
      W.windDir += clamp(((windDirTarget - W.windDir + Math.PI * 3) % TAU) - Math.PI, -1, 1) * dt * 0.01;
      const drift = dt * (W.wind * 1.2 + 1.5);
      cloudDrift += drift;
      if (V) {
        const reduced = !!(game.progress && game.progress.settings && game.progress.settings.reduceMotion);
        const k = (reduced ? 0.15 : 1) * 0.006;
        const dr = V.domeU.uDrift.value, wx = Math.cos(W.windDir), wz = Math.sin(W.windDir);
        dr.x += wx * drift * k; dr.y += wz * drift * k;
        dr.z += wx * drift * k * 0.45; dr.w += wz * drift * k * 0.45;
        if (Math.abs(dr.x) + Math.abs(dr.y) > 500) dr.set(0, 0, 0, 0);
      }
      if (cloudDrift > 1e6) cloudDrift = 0;
      if (glide.on) {
        glide.t += dt;
        const k = glide.t >= TITLE_GLIDE_S ? 1 : glide.t / TITLE_GLIDE_S;
        game.clock = wrapHour(glide.from + (glide.to - glide.from) * k * k * (3 - 2 * k));
        if (k >= 1) glide.on = false;
        return;
      }
      // The player set the time in Settings: the clock stays put.
      if (game.timeLocked) return;
      const h0 = Number.isFinite(game.clock) ? game.clock : 9;
      const dh = dt * baseRate * clockRate(h0);
      game.clock = (h0 + dh) % 24;
      if (hourHooks.length) runHooks(h0, game.clock);
      // Weather spells in game hours, transitions in seconds.
      spellLeft -= dh;
      // Morning fog burns off once the sun is well up.
      if (W.name === 'fog' && game.clock > 9.5 && game.clock < 20) spellLeft = 0;
      if (spellLeft <= 0) {
        const next = pickNext();
        const span = SPELL_H[next] || SPELL_H.clear;
        spellLeft = rng.range(span[0], span[1]);
        coverTarget = crng.range(0.15, 0.6);
        if (next !== W.name) startWeather(next, false);
      }
      // Fair-weather cloud builds and thins over about ten minutes.
      W.cover += clamp(coverTarget - W.cover, -dt / 1200, dt / 1200);
      if (wT < 1) {
        wT = Math.min(1, wT + dt / TRANSITION_S);
        applyWeatherBlend(smooth(wT));
      }
    },
    render(alpha, dt) {
      if (!V) return;
      const cam = game.camera || null;
      updatePhotos();
      applySky();
      // The Low tier keeps the cheaper flat-lit cumulus (one noise field less).
      V.domeU.uShade.value = game.quality === undefined || +game.quality >= 1 ? 1 : 0;
      revealNext();
      fillHalos();
      if (cam) {
        V.dome.position.copy(cam.position);
        V.stars.position.copy(cam.position);
        const el = game.renderer && game.renderer.domElement;
        const hpx = el && el.height ? el.height : 720;
        hpxNow = hpx;
        V.lampU.uScale.value = hpx / (2 * Math.tan(((cam.fov || 60) * Math.PI) / 360));
      }
      updateClouds(cam);
      updateStreaks(cam);
      updateHeadlights(cam, alpha);
      updateRain(cam, Number.isFinite(dt) ? Math.min(dt, 0.1) : 1 / 60);
      updateBolt(cam);
      // Storm wind for the palms (realcity.js): strength, then direction.
      const ws = clamp(W.rain * 0.75 + (W.wind - 5) / 10, 0, 1);
      CITY_U.uRwWind.value.set(ws, Math.cos(W.windDir), Math.sin(W.windDir), 0);
    },
    // Lightning now (previews and tests); the storm makes its own.
    strike() {
      strikeNow();
      return BOLT.n;
    },
    setHour(h) {
      glide.on = false;
      game.clock = wrapHour(h);
      forceApply = true;
    },
    /** fn(hour) when the running clock passes `hour` (0 to 24). Returns a function that removes it. */
    onHour(hour, fn) {
      if (!Number.isFinite(hour) || typeof fn !== 'function') return () => {};
      const k = { hour: wrapHour(hour), fn };
      hourHooks.push(k);
      return () => { const i = hourHooks.indexOf(k); if (i >= 0) hourHooks.splice(i, 1); };
    },
    // The designed first view (docs/REVAMP.md 6.8): the clock is held at
    // `sv.time` (17:30) under a clear sky while the title shows, whatever
    // the player's Live day and night setting. The time before is kept.
    enterTitle(sv) {
      if (!sv || !Number.isFinite(sv.time) || title) return false;
      title = { clock: game.clock, locked: !!game.timeLocked, weather: W.name, start: wrapHour(sv.time) };
      glide.on = false;
      game.clock = wrapHour(Number.isFinite(sv.titleTime) ? sv.titleTime : sv.time);
      game.timeLocked = true;
      this.setWeather(sv.weather || 'clear', true);
      return true;
    },
    // Play begins. 'start' (a new start): 17:30 clear stays as the clock
    // unless the player fixed a time in Settings, which applies instead.
    // 'continue': the time before the title comes back.
    leaveTitle(how) {
      if (!title) return false;
      const t = title;
      title = null;
      const st = game.progress && game.progress.settings;
      const fixed = !!(st && st.liveTime === false && Number.isFinite(st.timeOfDay));
      if (how === 'continue' || fixed) {
        game.clock = fixed ? wrapHour(st.timeOfDay) : t.clock;
        this.setWeather(t.weather, true);
        game.timeLocked = fixed ? true : t.locked;
      } else {
        game.timeLocked = t.locked;
        // A dusk title: back to the start time over the camera blend.
        if (Math.abs(game.clock - t.start) > 1e-6) {
          glide.on = true;
          glide.t = 0;
          glide.from = game.clock;
          glide.to = t.start;
        }
      }
      forceApply = true;
      return true;
    },
    // Force a weather; `instant` skips the 20 s blend (previews, tests).
    setWeather(name, instant = false) {
      if (!W_TARGET[name]) return false;
      startWeather(name, instant);
      spellLeft = rng.range(3, 6);
      forceApply = true;
      return true;
    },
    get weather() {
      return W.name;
    },
    // Sky pictures still loading (captures wait for 0).
    skyPending() {
      return PHOTO.pending;
    },
    // Current sky colors and light state, refreshed whenever they change
    // (version counts the changes). Colors are linear.
    sky: {
      zenith: new THREE.Color(), horizon: new THREE.Color(), fog: new THREE.Color(), sunColor: new THREE.Color(),
      sunDir: new THREE.Vector3(0, 1, 0), lightDir: new THREE.Vector3(0, 1, 0),
      sunDisc: 1, glow: 1, night: 0, lit: 0, overcast: 0, rain: 0, fogAmount: 0, shadow: 1, version: 0, flash: 0, wet: 0,
    },
    // Re-apply sky and lights on the next frame (after a settings change).
    refresh() {
      forceApply = true;
    },
  };
  return sys;
}
