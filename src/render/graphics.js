// Renderer-level look of the game: filmic tone mapping, one sun/moon
// shadow map that follows the camera, sky reflections (environment map
// rebuilt when the time of day moves on), height-aware haze, optional
// night bloom, live traffic-light lamps and the quality tiers.
// It also owns the adaptive render resolution (see adaptres.js) and the
// shader warm-up on the first draw, so no material compiles mid-play.
// Call createGraphics(game) once, after the city mesh and the day/night
// system exist.
import * as THREE from 'three';
import { signalState } from '../world/citygen.js';
import { createPacePick } from '../core/pacepick.js';
import { createAdaptiveRes, BUDGET, maxRatioFor, floorFor, sizeCapFor, pixelBudgetFor, contextLimits, watchContext, RATIO_CAPS, linesCapFor } from './adaptres.js';
import { setCarGloss, setVehicleEnvMap, tickVehicleFades, carEnvIntensity, paintIsPhysical } from './vehiclemats.js';
import { castFrom } from './boxcull.js';
import { prebuildInWorker, noteVehicleHit, standInRelease, setVehicleLod, setVehicleNearLevel, stepVehicleFade, setContactGround, FLEET_L2_M, FLEET_HIDE_M, FLEET_L0_MAX, EDGE_BAND_M, FLEET_L0_TIER_M, FLEET_L0_TIER_MAX, FLEET_L1_TIER_MAX, FLEET_L1_MIN_M, setHeroDetail } from './vehiclemesh.js';
// The nearest traffic cars that draw their Blender model, per tier (Low,
// Normal, High) and the distance they do it within (owner 2026-12-11: the
// cars around you should look like the real thing, not toys).
// Brightness (owner 2026-12-18, "feels very dark"): the daytime exposure
// and how far the tone curve lifts shade and mid tones toward sqrt.
export const DAY_EXPOSURE = 1.18, TONE_LIFT = 0.2;
const HERO_NEAR_TIER = [0, 1, 3], HERO_NEAR_M = 26;
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { SPECIALTY, parkedSpecialtyIndex } from '../entities/specialty.js';
import { BOAT_SPECS } from '../entities/boat.js';
import { AIRCRAFT_SPECS } from '../entities/aircraft.js';
import { TANK_SPECS } from '../entities/tank.js';
import { makeWindowAtlas } from './textures.js';
import { patchWindows, bakeLampLight, patchLampLight, setSpotLight, CARS } from './nightlights.js';
import { CITY_U } from './citypatch.js';
import { setBeamDaylight, BEAM_TAN } from './aircraftmesh.js';
import { SHADOW_LAYER } from './realcity.js';
import { setTierRange } from './meshbuilder.js';
import { groundFn } from '../world/ground.js';
import { groundUnder } from '../world/stunts.js';
import { createShadowFrame, shadowFrame } from './shadowframe.js';
import { updateShownOnly } from './markers.js';
import { skyAt } from '../systems/daynight.js';
import { shadowSettings } from '../core/nightlook.js';
import { tierName, TIERS } from '../core/tiers.js';
import { createEnvSlicer, envClockJump } from './envslice.js';
import { HAZE_DIR, HAZE_COL, HAZE_GLSL_PARS, HAZE_GLSL_COLOR } from './hazeglow.js';
import { CAST, CAST_MATS, setCast } from './castshade.js';
import { createRealLook, realLookWanted, cappedRatio } from './reallook.js';

const SKY_VS = `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
// A small copy of the sky dome for reflections, with dark ground below.
const SKY_FS = `
uniform vec3 uZenith;
uniform vec3 uHorizon;
uniform vec3 uGround;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform float uGlow;
uniform float uCity;
uniform float uGlowWin;
varying vec3 vDir;
float rwHash(float n) { return fract(sin(n * 12.9898) * 43758.5453); }
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uHorizon, uZenith, pow(up, 0.55));
  float s = max(dot(d, uSunDir), 0.0);
  col += uSunCol * uGlow * (pow(s, 8.0) * 0.5 + pow(s, 96.0) * 3.0) * smoothstep(-0.1, 0.05, d.y);
  // Ground: a darker street tone, with a crisp horizon so clear coat and
  // chrome show the line between land and sky (the main cue that reads
  // as real paint).
  col = mix(uGround, col, smoothstep(-0.035, 0.0, d.y));
  // City skyline around the horizon (only ever seen in reflections: this
  // scene feeds the environment map). Low hotel blocks all round except
  // over the sea (east, +x), towers to the west. Pastel facades in the
  // horizon light, darker below; lit windows at night.
  float az = atan(d.z, d.x);
  float c1 = floor(az * 9.55), c2 = floor(az * 22.3);
  float h1 = rwHash(c1 + 3.0);
  float h2 = rwHash(c2 + 41.0);
  float west = smoothstep(0.45, -0.1, d.x);
  float tower = step(0.35, h1) * smoothstep(0.1, -0.35, d.x) * (0.12 + 0.34 * h1 * h1);
  float low = step(0.18, h2) * west * (0.06 + 0.1 * h2);
  float top = max(tower, low);
  if (d.y > -0.04 && d.y < top) {
    float k = tower >= low ? h1 : h2;
    vec3 pastel = mix(vec3(0.96, 0.74, 0.66), vec3(0.62, 0.86, 0.84), step(0.5, fract(k * 7.3)));
    float lum = dot(uHorizon, vec3(0.2126, 0.7152, 0.0722));
    vec3 face = pastel * lum * mix(0.55, 0.85, clamp(d.y / max(top, 0.001), 0.0, 1.0));
    // Window rows: a fine band pattern up the face.
    float row = step(0.5, fract(d.y * 160.0));
    face *= 1.0 - 0.18 * row;
    face += vec3(1.0, 0.78, 0.45) * uGlowWin * row * step(0.55, rwHash(floor(az * 180.0) + floor(d.y * 160.0) * 7.0));
    col = mix(col, face, uCity);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

const QUAD_VS = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;
const BRIGHT_FS = `
uniform sampler2D tMap;
uniform float uThreshold;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(uThreshold, 1.0, l), 1.0);
}`;
const BLUR_FS = `
uniform sampler2D tMap;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb * 0.294;
  c += texture2D(tMap, vUv + uStep * 1.333).rgb * 0.353;
  c += texture2D(tMap, vUv - uStep * 1.333).rgb * 0.353;
  gl_FragColor = vec4(c, 1.0);
}`;
const ADD_FS = `
uniform sampler2D tMap;
uniform float uStrength;
varying vec2 vUv;
void main() {
  gl_FragColor = vec4(texture2D(tMap, vUv).rgb * uStrength, 1.0);
}`;

let patched = false;
// Applies to every lit material in the game: haze thins with height and
// cast shadows fade out toward the edge of the shadow map.
function patchShaderChunks() {
  if (patched) return;
  patched = true;
  const SC = THREE.ShaderChunk;
  SC.fog_pars_vertex = SC.fog_pars_vertex.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying float vFogH;');
  SC.fog_vertex = SC.fog_vertex.replace('vFogDepth = - mvPosition.z;',
    'vFogDepth = - mvPosition.z;\n\tvFogH = cameraPosition.y + 0.5 * dot( viewMatrix[ 1 ].xyz, mvPosition.xyz );\n\tvFogDir = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;');
  SC.fog_pars_vertex = SC.fog_pars_vertex.replace('varying float vFogH;', 'varying float vFogH;\n\tvarying vec3 vFogDir;');
  SC.fog_pars_fragment = SC.fog_pars_fragment.replace('varying float vFogDepth;', 'varying float vFogDepth;\n\tvarying float vFogH;\n\t' + HAZE_GLSL_PARS);
  SC.fog_fragment = SC.fog_fragment.replace('float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );',
    'float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );\n\t\tfogFactor *= mix( exp( - max( vFogH, 0.0 ) * 0.006 ), 1.0, fogFactor * fogFactor );');
  // Sun-side haze glow (hazeglow.js): the haze toward the sun takes its light.
  SC.fog_fragment = SC.fog_fragment.replace('gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
    HAZE_GLSL_COLOR + '\n\tgl_FragColor.rgb = mix( gl_FragColor.rgb, rwFogC, fogFactor );');
  // Its two uniforms on every built-in material that takes fog (shared
  // plain objects: three.js passes them through uncloned), and on the fog
  // uniforms that custom shader materials merge in.
  const hz = (u) => { if (u && u.fogColor && !u.rwHazeDir) { u.rwHazeDir = { value: HAZE_DIR }; u.rwHazeCol = { value: HAZE_COL }; } };
  hz(THREE.UniformsLib.fog);
  for (const k of Object.keys(THREE.ShaderLib)) hz(THREE.ShaderLib[k].uniforms);
  SC.shadowmap_pars_fragment = SC.shadowmap_pars_fragment.replace('return mix( 1.0, shadow, shadowIntensity );',
    'vec2 rwEdge = abs( shadowCoord.xy - 0.5 ) * 2.0;\n\t\t\treturn mix( 1.0, shadow, shadowIntensity * ( 1.0 - smoothstep( 0.75, 0.98, max( rwEdge.x, rwEdge.y ) ) ) );');
  // Color grade folded into the tone curve (no extra pass): ACES filmic,
  // more saturation, a gentle S-curve for contrast, teal-cool shadows and
  // warm highlights (the sun-drenched postcard look).
  SC.tonemapping_pars_fragment = SC.tonemapping_pars_fragment.replace('vec3 CustomToneMapping( vec3 color ) { return color; }', `#define RW_LIFT ${TONE_LIFT.toFixed(3)}
vec3 CustomToneMapping( vec3 color ) {
	vec3 c = ACESFilmicToneMapping( color * 1.04 );
	float l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c = clamp( mix( vec3( l ), c, 1.18 ), 0.0, 1.0 );
	c = mix( c, c * c * ( 3.0 - 2.0 * c ), 0.22 );
	// Shadow lift (owner 2026-12-18: the street read too dark on a phone):
	// opens the shade and mid tones, leaves whites where they were. On the
	// brightness alone, hue and saturation kept (owner 2026-12-20: a lift
	// per channel washed the blue starter car out to near white): a color
	// pushed past 1 is scaled back as a whole, so it keeps its hue.
	float l0 = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	c *= mix( l0, sqrt( l0 ), RW_LIFT ) / max( l0, 1e-5 );
	c /= max( 1.0, max( c.r, max( c.g, c.b ) ) );
	l = dot( c, vec3( 0.2126, 0.7152, 0.0722 ) );
	vec3 tint = mix( vec3( 0.92, 0.99, 1.06 ), vec3( 1.0 ), smoothstep( 0.0, 0.18, l ) );
	c *= mix( tint, vec3( 1.06, 1.01, 0.91 ), smoothstep( 0.1, 0.65, l ) );
	return clamp( c, 0.0, 1.0 );
}`);
}

// The adaptive resolution's good level, per device: "scale@cap" under
// its own key (a per-device convenience, never part of the save).
// (res2: levels kept under the first key were found while the title's
// 30 pictures a second were still judged as load, see START_GRACE_S; they
// are not read again.)
const RES_KEY = 'rustwater.res2';
const START_GRACE_S = 4;
const START_SHARE = 0.6;
function loadRes(max) {
  try {
    const m = /^(\d(?:\.\d+)?)@(\d(?:\.\d+)?)$/.exec(window.localStorage.getItem(RES_KEY) || '');
    if (!m || Math.abs(Number(m[2]) - max) > 1e-6) return 0;
    const v = Number(m[1]);
    return v >= 1 && v <= max ? v : 0;
  } catch {
    return 0;
  }
}
function saveRes(v, max) {
  try {
    window.localStorage.setItem(RES_KEY, `${v}@${max}`);
  } catch {
    /* private window or blocked storage: start at full resolution */
  }
}

export function createGraphics(game) {
  if (game.graphics) return game.graphics;
  const { renderer, scene, camera } = game;
  // World matrices of shown objects only (markers.js): three.js walks every
  // node every frame, hidden or not, and most of the scene's nodes are kept
  // hidden (pooled people with their bones, parked aircraft and boats out of
  // view, marker slots). 0.58.24 phone check drive, CPU profile: 11 % of the
  // main thread. A hidden subtree is brought up to date the frame it shows.
  if (scene) scene.updateMatrixWorld = updateShownOnly;
  const ud = (game.cityMesh && game.cityMesh.userData) || {};
  const sun = game.lights.sun;
  const t0 = performance.now();

  patchShaderChunks();
  // The surface under an airborne car for its contact shadow (0.13.7,
  // vehiclemesh.js contactClearance): the ground or a stunt ramp's deck.
  setContactGround((x, z, v) => {
    const gf = game.city ? groundFn(game.city) : null;
    let g = gf ? gf(x, z) : 0;
    const st = game.stunts;
    if (st && st.spots) {
      const r = groundUnder(st.spots, x, z, v.kind === 'boat');
      if (r > g) g = r;
    }
    return g;
  });
  renderer.toneMapping = THREE.CustomToneMapping;
  renderer.toneMappingExposure = 1.0;
  // A stronger sun against weaker fill light, so shade reads as shade.
  // At night the fill drops further, so lamps, windows and headlights
  // carry the picture and shade is a deep blue, not a flat gray.
  game.lightScale = { sun: 2.9, moon: 1.3, hemi: 0.26, hemiNight: 0.36, glow: 1.0 };

  // ---- shadows ----
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  sun.castShadow = true;
  sun.shadow.radius = 2.4;
  const SHADOW_MAX = 0.82;
  // High's deeper light (0.44.2): darker shade under a clear sun, less flat
  // sky fill by day, so form and shadow read. Normal and Low keep the old
  // balance (Low folds the fill into one light: lowEnvFrame).
  const DEPTH = { shadow: 0.93, hemi: 0.17, env: 0.72 };
  let deep = false;
  scene.add(sun.target);
  const sc = sun.shadow.camera;
  // The street tiles' shadow proxies live on their own layer (realcity.js).
  sc.layers.enable(SHADOW_LAYER);
  let extent = 72, mapSize = 0;
  const dir = new THREE.Vector3(), focus = new THREE.Vector3(), view = new THREE.Vector3();

  let castStencil = false;
  function updateShadow(sky) {
    const inten = sky ? sky.shadow : 1;
    // castShadow stays on: switching it would recompile every lit
    // material (a long hitch at each sunrise and sunset). While the light
    // swings over, the map is simply not redrawn and fades to nothing.
    // Never fully black: the sky still lights the shade (softer shadows,
    // docs/PLAN_V1.md W2b).
    // SB:B4 the Low tier draws no shadow map at all (nightlook.js
    // shadowSettings: cars and people keep their contact blobs); the light
    // keeps castShadow, so no material is compiled again.
    // SB:D2 nor inside a walk-in room: nothing in it takes the street's shadows.
    const inside = !!(game.interiors && game.interiors.inside);
    const on = inten > 0.03 && mapSize > 0 && !inside;
    // No shadow map (the Low tier, or shed): buildings cast their shadows
    // from the city's contact frames instead (castshade.js).
    const sd = sky && sky.sunDir;
    setCast(sd ? sd.x : 0, sd ? sd.y : 1, sd ? sd.z : 0, inten * (1 - (sky ? sky.night : 0)), mapSize === 0 && !inside && !!sd);
    const castOn = CAST.y > 0.5;
    if (castOn !== castStencil) {
      castStencil = castOn;
      for (const m of CAST_MATS) m.stencilWrite = castOn;
    }
    sun.shadow.intensity = on ? Math.min(deep ? DEPTH.shadow : SHADOW_MAX, inten) : 0;
    // Shedding its last step, the shadow map is redrawn every other frame.
    renderer.shadowMap.autoUpdate = on && !(shedApplied >= 2 && (frame & 1));
    if (!on) {
      // The light back on daynight.js's own footing (position = sun
      // direction * 100, target at the origin): left on the last shadow
      // focus, kilometers out, the shading came from near the horizon and
      // the ground went dark once the shadow map was shed (Low tier).
      const t = sun.target.position;
      if (t.x !== 0 || t.y !== 0 || t.z !== 0) {
        sun.position.sub(t).normalize().multiplyScalar(100);
        t.set(0, 0, 0);
      }
      return;
    }
    // The light at this frame's clock (the sky's own copy moves in 0.1
    // degree steps; a smooth sun moves the shadows smoothly).
    if (sky && Number.isFinite(game.clock)) {
      skyAt(game.clock, SKY_NOW);
      dir.set(SKY_NOW.sunDirX, SKY_NOW.sunDirY, SKY_NOW.sunDirZ);
    } else if (sky) dir.copy(sky.lightDir);
    else dir.copy(sun.position).normalize();
    // Cover the ground ahead of the camera; wider from the air.
    const h = Math.max(0, camera.position.y);
    const want = h > 190 ? 280 : h > 110 ? 200 : h > 55 ? 130 : h > 26 ? 96 : 72;
    if (want > extent || want < extent * 0.6 || h < 20) extent = h < 20 ? 72 : want;
    camera.getWorldDirection(view);
    let t = extent * 0.62;
    if (view.y < -0.05) t = Math.min(t + h, h / -view.y);
    focus.copy(camera.position).addScaledVector(view, t);
    // The frame (shadowframe.js): the ground seen along the sun, its texel
    // grid fixed on the ground in world axes, the middle on whole texels
    // (the old frame turned with every 0.1 degree step of the sun and drew
    // every shadow edge again on other texels).
    const texel = (2 * extent) / mapSize;
    const ly = Math.max(0.15, dir.y);
    const slope = Math.sqrt(Math.max(0, 1 - dir.y * dir.y)) / ly;
    const D = Math.min(900, 170 / ly + 60);
    shadowFrame(SF, dir.x, dir.y, dir.z, focus.x, focus.z, texel, D);
    // The light itself (shading) keeps the true sun.
    focus.set(SF.tx, 0, SF.tz);
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(dir, D);
    castFrom(dir, sun.shadow.getFrustum());
    const far = D + extent * (slope + 1) + 30;
    if (sc.right !== extent || Math.abs(sc.far - far) > 1) {
      sc.left = -extent; sc.right = extent; sc.top = extent; sc.bottom = -extent;
      sc.near = 1; sc.far = far;
      sc.updateProjectionMatrix();
      sun.shadow.bias = -0.06 / (far - 1);
      sun.shadow.normalBias = texel * 0.9;
    }
    shadowOn = true;
  }
  // The shadow camera from the frame (in place of LightShadow.updateMatrices,
  // which stood it on the light looking at the target): at the frame's
  // middle with no rotation, the projection the ortho box times the frame's
  // ground-along-the-sun matrix.
  const SF = createShadowFrame(), SKY_NOW = {};
  const frameM = new THREE.Matrix4();
  let shadowOn = false;
  const baseUpdate = sun.shadow.updateMatrices;
  sun.shadow.updateMatrices = function (light) {
    if (!shadowOn || typeof this._updateMatrix !== 'function') return baseUpdate.call(this, light);
    const cam = this.camera;
    cam.position.set(SF.tx, 0, SF.tz);
    cam.quaternion.identity();
    cam.updateMatrixWorld();
    cam.updateProjectionMatrix();
    frameM.set(
      1, -SF.sx, 0, 0,
      0, SF.sz, -1, 0,
      SF.lx, SF.ly, SF.lz, -SF.d,
      0, 0, 0, 1,
    );
    cam.projectionMatrix.multiply(frameM);
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    this._updateMatrix(cam, this.matrix, this._frustum);
  };
  function setShadowSize(size, radius = size >= 2048 ? 3.4 : 2.4) {
    if (size === mapSize) return;
    mapSize = size;
    if (!size) return; // no shadow map on this tier: updateShadow stops drawing it
    sun.shadow.mapSize.set(size, size);
    // Softer edges near the camera: the PCF taps spread over a few texels
    // (2048 over 144 m: about 24 cm of blur; 1024: about 28 cm).
    sun.shadow.radius = radius;
    if (sun.shadow.map) {
      sun.shadow.map.dispose();
      sun.shadow.map = null;
    }
    sc.right = 0; // force a refresh of the bias
  }
  // Vehicles cast shadows only near the camera (CAST_R, with a few
  // meters of hysteresis): a car is the dearest thing in the shadow map
  // pass, and past that distance its shadow is a few pixels (the contact
  // shadow under it stays).
  // By quality tier (Low, Normal, High): the Normal tier keeps to its
  // draw budget (docs/PLAN_V2.md section 4: 200 calls, 250k triangles).
  const CAST_RS = [30, 34, 48];
  let CAST_R = CAST_RS[1];
  // A car (vehiclemesh.js) casts through its one-call far body, drawn on
  // the shadow layer only (a tenth of the near body's triangles; the
  // shadow is the same shape).
  const shadowMat = new THREE.MeshBasicMaterial();
  shadowMat.name = 'car-shadow';
  function carShadow(m) {
    const ud = m.userData, far = ud.far;
    if (!far || !far.isMesh || !ud.bodyLod || !far.parent) return null;
    const p = new THREE.Mesh(far.geometry, shadowMat);
    p.name = 'car-shadow';
    p.position.copy(far.position);
    p.quaternion.copy(far.quaternion);
    p.scale.copy(far.scale);
    p.layers.set(SHADOW_LAYER);
    p.castShadow = false;
    far.parent.add(p);
    m.traverse((o) => { if (o.isMesh && o !== p) o.castShadow = false; });
    return p;
  }
  function markCasters() {
    const vs = game.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const m = vs[i].mesh;
      if (!m || m.userData.rwCasters) continue;
      // vehiclemesh.js marks its own casters (rwShadow true); anything
      // else casts from every solid part.
      const preset = m.userData.rwShadow === true;
      const list = (m.userData.rwCasters = []);
      const proxy = preset ? carShadow(m) : null;
      if (proxy) list.push(proxy);
      else m.traverse((o) => {
        if (o.isMesh && o.material && !o.material.transparent && (!preset || o.castShadow)) list.push(o);
      });
      m.userData.rwShadow = true;
      m.userData.rwCast = -1;
    }
  }
  // Cars past FAR_RS (m, by tier) are drawn as the one-call far body
  // (game.js does the same past 75 m for every tier); the player's own
  // car never. (Low 32 to 24 in round 7: the street-parked cars of the
  // Downtown street view, a call each as shells.)
  const FAR_RS = [24, 36, 75];
  let farR = FAR_RS[1];
  // Fleet bodies (docs/FLEET.md) have three levels: L0 for at most
  // FLEET_L0_MAX cars within FLEET_L0_M (the nearest; the player's own car
  // always), L1 to FLEET_L2_M, the L2 shell beyond (fogCull hides them past
  // FLEET_HIDE_M). L0 candidates: index and squared distance, no allocation.
  const L0_CAP = Math.max(FLEET_L0_MAX, FLEET_L0_TIER_MAX[1], FLEET_L0_TIER_MAX[2]);
  const l0Car = new Int32Array(L0_CAP), l0D = new Float64Array(L0_CAP);
  // Low (A2): the tier table's count of full-detail cars, and the far shell
  // from the Low car distance on (Normal and High keep the fleet's own).
  let l0Max = FLEET_L0_TIER_MAX[1], l0R = FLEET_L0_TIER_M[1], fleetFar = FLEET_L2_M;
  // Normal and High: the nearest traffic cars (at most HERO_NEAR_TIER,
  // inside HERO_NEAR_M) also draw their Blender model, like the player's own car.
  let heroNearMax = 0;
  // The distance fleet cars are hidden at this frame (fogCull: the fog's
  // limit when that is nearer than FLEET_HIDE_M).
  let carHideR = FLEET_HIDE_M;
  // Adaptive medium level: at most FLEET_L1_TIER_MAX[tier] fleet cars
  // (plus the L0 ones) draw more than the one-draw L2 shell. With a crowd in
  // view the far radius drops to the last car inside that count (from the
  // next frame on, never nearer than FLEET_L1_MIN_M; lodDist's 4 m gives the
  // hysteresis), so 40 parked cars stay inside the tier's triangle budget.
  let l1Max = FLEET_L1_TIER_MAX[1], l1Min = FLEET_L1_MIN_M[1], l1Lim = Infinity;
  const l1D = new Float64Array(64);
  // A car beside the camera is never drawn at L1 (owner playtest 0.58:
  // "skins peel", "internal frames visible"). On Low the full body went to
  // the player's car alone, so a car alongside, 2 or 3 m from the lens,
  // showed its 1,300-triangle one-draw reduction with the wheels melted
  // into it. The two nearest others within CLOSE_L0_M (3 m of hysteresis)
  // take L0 as well: 3 more draws each, only while a car is that close.
  // Low keeps its budget (TIERS.Low: 120k triangles at boot): one close car,
  // and only when it is truly beside the lens (CLOSE_L0_LOW_M).
  const CLOSE_L0_M = 9, CLOSE_L0_LOW_M = 4.5, closeCar = new Int32Array(2), closeD = new Float64Array(2);
  let closeR = CLOSE_L0_M, closeMax = 2;
  function updateCarLod(dt) {
    const vs = game.vehicles, cx = camera.position.x, cz = camera.position.z;
    const own = game.player && game.player.vehicle;
    let nL0 = 0, nL1 = 0;
    const k1 = Math.min(l1D.length, l1Max + l0Max);
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], m = v.mesh;
      if (v.kind !== 'car' || !m || !m.userData.head || !m.userData.wheels) continue;
      const ud = m.userData;
      const dx = v.x - cx, dz = v.z - cz;
      let d2 = dx * dx + dz * dz;
      // A trailing chase camera can be almost 20 m from a collision.
      // Keep traffic near the player in the same detail budget as traffic near the lens.
      if (ud.fleet && own && own.kind === 'car' && !game.titleCam?.active) {
        const px = v.x - own.x, pz = v.z - own.z;
        d2 = Math.min(d2, px * px + pz * pz);
      }
      const fr = ud.fleet ? Math.min(Math.max(farR, fleetFar), l1Lim) : farR;
      if (ud.fleet && v !== own) {
        if (nL1 < k1) l1D[nL1++] = d2;
        else {
          let worst = 0;
          for (let k = 1; k < k1; k++) if (l1D[k] > l1D[worst]) worst = k;
          if (d2 < l1D[worst]) l1D[worst] = d2;
        }
      }
      const r = ud.lodDist ? fr - 4 : fr;
      const far = v !== own && d2 > r * r;
      if (far !== (ud.lodDist === true)) ud.lodDist = far;
      const want = far || (!ud.fleet && !!v.lodFar && v !== own);
      if (want !== ud.lodFar) setVehicleLod(m, want);
      if (!ud.fleet) continue;
      // L0 candidates: the nearest FLEET_L0_MAX inside the radius (a little
      // hysteresis for a car already at L0); the player's own car first.
      const r0 = ud.nearLevel === 0 ? l0R + 3 : l0R;
      const key = v === own ? -1 : d2;
      if (want || key > r0 * r0) continue;
      if (nL0 < l0Max) {
        l0Car[nL0] = i; l0D[nL0] = key; nL0++;
      } else {
        let worst = 0;
        for (let k = 1; k < nL0; k++) if (l0D[k] > l0D[worst]) worst = k;
        if (key < l0D[worst]) { l0Car[worst] = i; l0D[worst] = key; }
      }
    }
    if (nL1 < k1) l1Lim = Infinity;
    else {
      let kth = 0;
      for (let k = 0; k < k1; k++) if (l1D[k] > kth) kth = l1D[k];
      l1Lim = Math.max(l1Min, Math.sqrt(kth) + 0.5);
    }
    const featured = heroNearMax ? parkedSpecialtyIndex(vs, l0Car, l0D, nL0) : -1;
    // The two nearest other cars inside CLOSE_L0_M of the lens.
    closeCar[0] = closeCar[1] = -1; closeD[0] = closeD[1] = Infinity;
    const ownCar = !!(own && own.kind === 'car' && !game.titleCam?.active);
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], m = v.mesh;
      if (v === own || !m || !m.userData.fleet || m.userData.lodDist === true) continue;
      let sel = false;
      for (let k = 0; k < nL0; k++) if (l0Car[k] === i) sel = true;
      if (sel) continue;
      // Driving, from the player's car; otherwise from the lens. A chase
      // camera trails the car by several meters and looks down the street:
      // a car parked right beside the driver was not "close" to the lens
      // and drew its one-draw L1 (owner screenshot: a black jagged patch on
      // the yellow car beside the starter, Low), while a car tailgating the
      // player, under the lens and out of the picture, took Low's one slot.
      let dx = v.x - cx, dz = v.z - cz;
      if (ownCar) { dx = v.x - own.x; dz = v.z - own.z; }
      const d2 = dx * dx + dz * dz;
      const r = m.userData.nearLevel === 0 ? closeR + 3 : closeR;
      if (d2 >= r * r) continue;
      if (d2 < closeD[0]) { closeD[1] = closeD[0]; closeCar[1] = closeCar[0]; closeD[0] = d2; closeCar[0] = i; }
      else if (d2 < closeD[1]) { closeD[1] = d2; closeCar[1] = i; }
    }
    if (closeMax < 2) closeCar[1] = -1;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], m = v.mesh;
      if (!m || !m.userData.fleet) continue;
      let lvl = 1, rank = 0, key = -1;
      for (let k = 0; k < nL0; k++) if (l0Car[k] === i) { lvl = 0; key = l0D[k]; }
      if (lvl === 0 && key >= 0) for (let k = 0; k < nL0; k++) if (l0D[k] >= 0 && l0D[k] < key) rank++;
      // (a little hysteresis, so two cars at about the same distance do not swap models back and forth)
      const was = m.userData.heroNear === true, hr = was ? HERO_NEAR_M + 3 : HERO_NEAR_M;
      // Close to the lens: full body (CLOSE_L0_M above).
      if (lvl === 1 && (closeCar[0] === i || closeCar[1] === i)) lvl = 0;
      const hn = heroNearMax > 0 && lvl === 0 && key >= 0 && rank < heroNearMax + (was ? 1 : 0) && key < hr * hr &&
        (!v.parked || !SPECIALTY[v.spec?.id] || i === featured);
      // A parked (asleep) car skips its mesh update: mark it so the swap runs.
      if (hn !== was) v.meshDirty = true;
      m.userData.heroNear = hn;
      setVehicleNearLevel(m, lvl);
      // Cross-fades between the levels, and the dissolve at the hide
      // distance (vehiclemesh.js: a car is never drawn in part).
      const dx = v.x - cx, dz = v.z - cz;
      // A stand-in body gives way to the car's own model out of the picture or far off.
      if (m.userData.fallbackShown && standInRelease(m.userData, dx * dx + dz * dz > FLEET_L2_M * FLEET_L2_M)) v.meshDirty = true;
      const e = (carHideR - Math.sqrt(dx * dx + dz * dz)) / EDGE_BAND_M;
      stepVehicleFade(m, dt, e < 0 ? 0 : e > 1 ? 1 : e, m.visible);
    }
    tickVehicleFades(dt);
  }
  // Vehicles deep in the fog are not drawn (the fleet keeps boats and
  // aircraft out to 1.2 km): past the fog's far end by view depth (all
  // haze), and boats and cars also past 65 % of the way from its near to
  // its far end by distance (75 % haze or more, a few pixels). Aircraft
  // only by depth (bigger, and seen against the sky).
  // Only the root's visibility is ours (rwFogHid); nothing else switches
  // a vehicle's root.
  const fwd = new THREE.Vector3();
  const FLEET_HIDE2 = FLEET_HIDE_M * FLEET_HIDE_M;
  function fogCull() {
    const fog = scene.fog, vs = game.vehicles;
    if (!vs) return;
    const far = fog && fog.far > 0 ? fog.far + 25 : Infinity;
    const lim = fog && fog.far > 0 ? fog.near + (fog.far - fog.near) * 0.65 : Infinity, lim2 = lim * lim;
    carHideR = Math.min(lim, FLEET_HIDE_M);
    camera.getWorldDirection(fwd);
    const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
    const own = game.player && game.player.vehicle;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], m = v.mesh;
      if (!m) continue;
      const air = v.kind === 'plane' || v.kind === 'heli';
      const dx = v.x - cx, dz = v.z - cz;
      // Fleet bodies are not drawn past FLEET_HIDE_M (their L2 range).
      const l2 = m.userData.fleet ? Math.min(lim2, FLEET_HIDE2) : lim2;
      const hide = v !== own && (dx * fwd.x + ((v.y || 0) - cy) * fwd.y + dz * fwd.z > far || (!air && dx * dx + dz * dz > l2));
      if (hide) {
        if (m.userData.fallbackShown) {
          m.userData.fallbackShown = false;
          v.meshDirty = true;
        }
        if (m.visible) { m.visible = false; m.userData.rwFogHid = true; }
      } else if (m.userData.rwFogHid) {
        m.visible = true;
        m.userData.rwFogHid = false;
      }
    }
  }
  function updateCasters() {
    const vs = game.vehicles, cx = camera.position.x, cz = camera.position.z;
    const own = game.player && game.player.vehicle;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i], m = v.mesh;
      if (!m || !m.userData.rwCasters) continue;
      const dx = v.x - cx, dz = v.z - cz, d2 = dx * dx + dz * dz;
      const r = m.userData.rwCast === 1 ? CAST_R + 6 : CAST_R;
      const on = v === own || d2 < r * r ? 1 : 0;
      if (on === m.userData.rwCast) continue;
      m.userData.rwCast = on;
      const list = m.userData.rwCasters;
      for (let k = 0; k < list.length; k++) list[k].castShadow = on === 1;
    }
  }

  // ---- sky reflections ----
  // The Low setting (A2, 48 shader programs) keeps one neutral sky map for
  // the whole session: baked once, then the generator and the sky shader
  // are freed (three programs less) and only the strength follows the
  // time of day (envGain). Normal and High redraw the map as the sky moves.
  let pmrem = null;
  let lowEnv = false, envFrozen = false, envRef = 1;
  const ENV_ZENITH = new THREE.Color(0.3, 0.43, 0.66), ENV_HORIZON = new THREE.Color(0.72, 0.76, 0.8);
  const skyLum = (zen, hor) => 0.4 * (0.2126 * zen.r + 0.7152 * zen.g + 0.0722 * zen.b) + 0.6 * (0.2126 * hor.r + 0.7152 * hor.g + 0.0722 * hor.b);
  // How bright the sky is now against the frozen map (1 while the map is live).
  function envGain(sky) {
    if (!envFrozen) return 1;
    return Math.min(1.6, (skyLum(sky.zenith, sky.horizon) + 0.04 * sky.lit) / envRef);
  }
  const skyU = {
    uZenith: { value: new THREE.Color() }, uHorizon: { value: new THREE.Color() }, uGround: { value: new THREE.Color() },
    uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uGlow: { value: 1 },
    uCity: { value: 1 }, uGlowWin: { value: 0 },
  };
  const skyScene = new THREE.Scene();
  const skyMat = new THREE.ShaderMaterial({ uniforms: skyU, vertexShader: SKY_VS, fragmentShader: SKY_FS, side: THREE.BackSide, depthWrite: false });
  skyScene.add(new THREE.Mesh(new THREE.SphereGeometry(5, 24, 12), skyMat));
  let envRT = null, envClock = -99, envKey = -1;
  // The showroom's studio (systems/interiors.js setStudio): the same sky shader baked as a photo studio,
  // a dark glossy floor under a plum wall rising to a white ceiling with a softbox overhead, so paint,
  // chrome and glass reflect a stage, not the street sky. No new program; the street map is baked
  // again on the way out. Not on the Low tier (its sky shader is freed).
  let studio = false;
  const STUDIO_EI = 0.6;
  function bakeStudio() {
    skyU.uZenith.value.setRGB(0.9, 0.86, 0.84);
    skyU.uHorizon.value.setRGB(0.26, 0.13, 0.3);
    skyU.uGround.value.setRGB(0.012, 0.008, 0.02);
    skyU.uSunDir.value.set(0.25, 0.94, -0.22).normalize();
    skyU.uSunCol.value.setRGB(1.0, 0.95, 0.9);
    skyU.uGlow.value = 1.6;
    skyU.uCity.value = 0;
    skyU.uGlowWin.value = 0;
    bake();
    scene.environmentIntensity = STUDIO_EI;
  }
  // Redraws as the sky moves go a slice a frame (render/envslice.js); a
  // forced redraw (start, studio, lost context, the Low map) stays whole.
  let slicer = null;
  function bake() {
    if (slicer) slicer.cancel();
    const tm = renderer.toneMapping;
    renderer.toneMapping = THREE.NoToneMapping;
    if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
    const rt = pmrem.fromScene(skyScene, 0, 0.1, 20);
    renderer.toneMapping = tm;
    scene.environment = lowIbl ? null : rt.texture;
    game.envMap = rt.texture;
    // The sea takes the sky map as its own, so its reflection strength
    // can differ from the rest of the scene (see seaTone).
    for (let i = 0; i < seaMats.length; i++) seaMats[i].envMap = rt.texture;
    if (envRT) envRT.dispose();
    envRT = rt;
  }
  function updateEnv(sky, force) {
    if (studio) {
      if (force) bakeStudio();
      return;
    }
    skyU.uCity.value = 1;
    const key = Math.round(sky.overcast * 6) * 100 + Math.round(sky.fogAmount * 6) * 10 + Math.round(sky.rain * 4);
    let dc = Math.abs(game.clock - envClock);
    if (dc > 12) dc = 24 - dc;
    // Dawn and dusk move fast; the middle of the day barely changes.
    const stepH = sky.night > 0.02 && sky.night < 0.98 ? 0.12 : 0.6;
    if (!force && (envFrozen || (key === envKey && dc < stepH))) return;
    envKey = key;
    envClock = game.clock;
    if (lowEnv) {
      skyU.uZenith.value.copy(ENV_ZENITH);
      skyU.uHorizon.value.copy(ENV_HORIZON);
      skyU.uGround.value.copy(ENV_HORIZON).multiplyScalar(0.3);
      skyU.uGlow.value = 0;
      envRef = skyLum(ENV_ZENITH, ENV_HORIZON);
    } else {
      skyU.uZenith.value.copy(sky.zenith);
      skyU.uHorizon.value.copy(sky.horizon);
      // City glow low in the night sky: what wet streets and glass pick up.
      skyU.uHorizon.value.r += 0.09 * sky.lit;
      skyU.uHorizon.value.g += 0.06 * sky.lit;
      skyU.uHorizon.value.b += 0.045 * sky.lit;
      // The ground as the sky sees it: lit streets by day, lamp glow by night.
      skyU.uGround.value.copy(sky.horizon).multiplyScalar(0.3).addScalar(0.012 * sky.lit);
      skyU.uSunDir.value.copy(sky.sunDir);
      skyU.uSunCol.value.copy(sky.sunColor);
      skyU.uGlow.value = sky.glow;
    }
    // Lit windows in the reflected skyline after dark (frozen Low map: none).
    skyU.uGlowWin.value = lowEnv ? 0 : 0.35 * sky.night;
    // A jump in the clock is redrawn whole (envClockJump: the sea seam).
    if (!force && !lowEnv && pmrem && envRT && !envClockJump(dc, stepH)) {
      if (!slicer) slicer = createEnvSlicer(renderer, pmrem, skyScene);
      if (slicer.ready(envRT)) {
        slicer.start(envRT);
        return;
      }
    }
    bake();
    envFrozen = lowEnv;
    if (lowEnv) {
      pmrem.dispose();
      pmrem = null;
      slicer = null;
      skyMat.dispose();
    }
  }
  scene.environmentIntensity = 0.5;

  // ---- sea tone (docs/PLAN_V1.md W2b) ----
  // Under a high sun the bright, pale sky mirrored at a glancing angle
  // turned the whole bay milky. By day the sea reflects less of the sky
  // and its own color is a deeper, clearer blue-green; toward dusk and at
  // night both return to the water's own settings (sunset glints stay).
  const seaMats = [];
  for (const name of ['sea-near', 'sea-far']) {
    const o = scene.getObjectByName(name);
    if (o && o.material && o.material.color) seaMats.push(o.material);
  }
  const seaBase = seaMats.map((m) => m.color.clone());
  // The Low tier draws the near sea patch from coarser cells (water.js).
  const seaNear = scene.getObjectByName('sea-near');
  const SEA_DAY = new THREE.Color().setRGB(0.32, 0.6, 0.78);
  function seaTone(sky) {
    // Part of the day tone stays through dusk: with the full sunset sky
    // mirrored the bay read as flat pink-brown mud, not water (0.13.5).
    const day = sky ? Math.max(0, 1 - sky.night) * Math.max(0.6, Math.min(1, Math.max(0, (sky.sunDir ? sky.sunDir.y : 1) * 2.2))) : 1;
    for (let i = 0; i < seaMats.length; i++) {
      const m = seaMats[i], b = seaBase[i];
      m.color.setRGB(b.r * (1 + (SEA_DAY.r - 1) * day), b.g * (1 + (SEA_DAY.g - 1) * day), b.b * (1 + (SEA_DAY.b - 1) * day));
      m.envMapIntensity = scene.environmentIntensity * (1 - 0.45 * day);
    }
  }

  // ---- bloom: lamps, lit windows and the sun bleed a little ----
  const bloom = { on: false, ok: true, fb: null, a: null, b: null, c: null };
  // Only built when the page asks for it: a normal player gets a stub.
  const realLook = realLookWanted(typeof location !== 'undefined' ? location.search : '') ? createRealLook(game) : { on: false, begin: () => false, end() {} };
  game.realLook = realLook;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  quad.frustumCulled = false;
  const quadCam = new THREE.Camera();
  const pass = (fs, uniforms, extra = {}) => new THREE.ShaderMaterial({ uniforms, vertexShader: QUAD_VS, fragmentShader: fs, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const brightMat = pass(BRIGHT_FS, { tMap: { value: null }, uThreshold: { value: 0.8 } });
  const blurMat = pass(BLUR_FS, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });
  const addMat = pass(ADD_FS, { tMap: { value: null }, uStrength: { value: 0.5 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const size = new THREE.Vector2();
  function sizeBloom() {
    renderer.getDrawingBufferSize(size);
    const w = Math.max(8, size.x | 0), h = Math.max(8, size.y | 0);
    for (const k of ['fb', 'a', 'b', 'c']) if (bloom[k]) bloom[k].dispose();
    bloom.fb = new THREE.FramebufferTexture(w, h);
    bloom.fb.minFilter = bloom.fb.magFilter = THREE.LinearFilter;
    const rt = (d) => new THREE.WebGLRenderTarget(Math.max(4, (w / d) | 0), Math.max(4, (h / d) | 0), { depthBuffer: false });
    bloom.a = rt(2);
    bloom.b = rt(4);
    bloom.c = rt(4);
  }
  function drawPass(mat, target) {
    quad.material = mat;
    renderer.setRenderTarget(target);
    renderer.render(quad, quadCam);
  }
  // The frame's own JavaScript time (seconds), for the adaptive
  // resolution: from the frame's first step (game.frameStartMs, set by the
  // loop in game.js) to just before the draw is issued, so the steps and
  // the systems' updates count and the draw calls do not. A GPU-bound
  // phone waits inside the draw calls (the bloom copy most of all); that
  // wait is the pixels' fault and must lower the resolution (0.13.7
  // render safety: the time ran to the end of the draw). -1: not known.
  let lastWork = -1;
  function noteWork() {
    const t0 = game.frameStartMs;
    lastWork = typeof t0 === 'number' && t0 >= 0 ? Math.max(0, performance.now() - t0) / 1000 : -1;
  }
  // ---- where a draw's time goes (the feedback report) ----
  // The shadow pass is timed inside three.js's render by wrapping the shadow
  // map's own render (two clock reads, only on a timed frame). The GPU's
  // time comes from a timer query where the browser has one: asked without
  // waiting (the answer is read some frames later), never read back with a stall.
  const split = { on: false, shadow: 0, t0: 0, t1: 0 };
  {
    const sm = renderer.shadowMap, smRender = sm && sm.render;
    if (typeof smRender === 'function') {
      sm.render = function (lights, sc, cam) {
        if (!split.on) return smRender.call(this, lights, sc, cam);
        const t = performance.now();
        smRender.call(this, lights, sc, cam);
        split.shadow += performance.now() - t;
      };
    }
  }
  const gpuT = { ext: undefined, q: null, open: false, wait: null };
  function gpuBegin(fl) {
    const gl = renderer.getContext();
    if (gpuT.ext === undefined) {
      gpuT.ext = gl.createQuery ? gl.getExtension('EXT_disjoint_timer_query_webgl2') : null;
      fl.gpuTime(gpuT.ext ? 'timer' : 'unknown', -1);
    }
    const ext = gpuT.ext;
    if (!ext || gpuT.open) return;
    if (gpuT.wait) {
      // The last one's answer, if it is there (never waited for).
      if (!gl.getQueryParameter(gpuT.wait, gl.QUERY_RESULT_AVAILABLE)) return;
      const bad = gl.getParameter(ext.GPU_DISJOINT_EXT);
      if (!bad) fl.gpuTime('timer', gl.getQueryParameter(gpuT.wait, gl.QUERY_RESULT) / 1e6);
      gl.deleteQuery(gpuT.wait);
      gpuT.wait = null;
    }
    gpuT.q = gl.createQuery();
    if (!gpuT.q) return;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, gpuT.q);
    gpuT.open = true;
  }
  function splitEnd(fl) {
    const t2 = performance.now();
    if (gpuT.open) {
      renderer.getContext().endQuery(gpuT.ext.TIME_ELAPSED_EXT);
      gpuT.open = false;
      gpuT.wait = gpuT.q;
      gpuT.q = null;
    }
    fl.drawSplit(split.shadow, Math.max(0, split.t1 - split.t0 - split.shadow), t2 - split.t1);
  }
  function renderFrame() {
    noteWork();
    if (ctx.lost) return;
    // The real-look test switch (reallook.js, ?look=real) takes the frame
    // into its own passes; the bloom below is then its own.
    const real = realLook.begin();
    // (One drawn frame in four, core/flightprobe.js: where this draw's
    // JavaScript time goes, and the GPU's own time where the browser can say.)
    const fl = game.flight, timed = !!fl && fl.sampling === true && !!fl.drawSplit;
    if (timed) {
      split.shadow = 0;
      split.on = true;
      gpuBegin(fl);
      split.t0 = performance.now();
    }
    renderer.render(scene, camera);
    if (timed) {
      split.on = false;
      split.t1 = performance.now();
    }
    sys.calls = renderer.info.render.calls;
    sys.triangles = renderer.info.render.triangles;
    if (real) {
      realLook.end();
      if (timed) splitEnd(fl);
      return;
    }
    if (!bloom.on) {
      if (timed) splitEnd(fl);
      return;
    }
    const sky = game.daynight && game.daynight.sky;
    const lit = sky ? sky.lit : 0;
    renderer.copyFramebufferToTexture(bloom.fb);
    const sm = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    brightMat.uniforms.tMap.value = bloom.fb;
    brightMat.uniforms.uThreshold.value = 0.92 - 0.22 * lit;
    drawPass(brightMat, bloom.a);
    blurMat.uniforms.tMap.value = bloom.a.texture;
    blurMat.uniforms.uStep.value.set(1 / bloom.b.width, 0);
    drawPass(blurMat, bloom.b);
    blurMat.uniforms.tMap.value = bloom.b.texture;
    blurMat.uniforms.uStep.value.set(0, 1 / bloom.c.height);
    drawPass(blurMat, bloom.c);
    addMat.uniforms.tMap.value = bloom.c.texture;
    addMat.uniforms.uStrength.value = 0.22 + 0.33 * lit;
    const ac = renderer.autoClear;
    renderer.autoClear = false;
    drawPass(addMat, null);
    renderer.autoClear = ac;
    renderer.shadowMap.autoUpdate = sm;
    if (timed) splitEnd(fl);
  }
  game.resizeHooks.push(() => {
    if (bloom.on) sizeBloom();
  });

  // ---- trees: the batch needs multi-draw (one draw for every tree);
  // without it the street tiles stamp their trees again (realcity.js) ----
  if (ud.stream && ud.stream.setTreeBatch && renderer.extensions && !renderer.extensions.has('WEBGL_multi_draw')) ud.stream.setTreeBatch(false);

  // ---- lit windows: per-window rooms from one shared atlas ----
  const win = ud.materials ? patchWindows(ud.materials, makeWindowAtlas(game.city ? game.city.seed + 31 : 31)) : null;

  // ---- street lamp pools, baked into one light map ----
  const baked = ud.materials && ud.lamps ? bakeLampLight(ud.lamps, ud.glows || []) : null;
  let lampU = null;
  if (baked) {
    const M = ud.materials;
    lampU = patchLampLight([M.asphaltMat, M.sidewalkMat, M.grassMat, M.landMat, M.sandMat, ...(M.lotSandMat ? [M.lotSandMat] : []), M.groundMat, M.paintMat, M.decalMat, M.plainMat, M.woodMat, M.shopfront], baked);
    ud.lampLightBaked = true; // the day/night system drops its pool decals
  }

  // ---- traffic-light lamps ----
  const sig = ud.signals && ud.signals.mesh ? ud.signals : null;
  // A streamed map refills the bulb list as tiles come and go (sig.cap
  // slots, sig.version counts the refills).
  const sigState = sig ? new Uint8Array(sig.cap || sig.bulbs.length).fill(2) : null;
  let sigVersion = sig ? sig.version : 0;
  const ON = [new THREE.Color(1, 0.1, 0.06), new THREE.Color(1, 0.6, 0.04), new THREE.Color(0.1, 1, 0.42)];
  const OFF = [new THREE.Color(0.07, 0.015, 0.012), new THREE.Color(0.07, 0.045, 0.01), new THREE.Color(0.012, 0.06, 0.03)];
  const LAMP = { red: 0, amber: 1, green: 2 };
  function updateSignals() {
    if (!sig) return;
    if (sig.version !== sigVersion) {
      sigVersion = sig.version;
      sigState.fill(2);
    }
    const bulbs = sig.bulbs, nodes = game.city.nodes;
    let dirty = false;
    for (let i = 0; i < bulbs.length; i++) {
      const b = bulbs[i];
      const on = LAMP[signalState(nodes[b.node], b.horizontal, game.time)] === b.lamp ? 1 : 0;
      if (on === sigState[i]) continue;
      sigState[i] = on;
      sig.mesh.setColorAt(i, on ? ON[b.lamp] : OFF[b.lamp]);
      dirty = true;
    }
    if (dirty) sig.mesh.instanceColor.needsUpdate = true;
  }

  // ---- the Low setting's plainer materials (A2: 48 shader programs) ----
  // Only for the setting itself (like the shadow map above), never for a
  // shed step, which must not recompile in play. Everything is put back
  // when the setting leaves Low.
  // 1. The ground (asphalt, sidewalk, sand, wood) is drawn without its
  //    normal and roughness maps: it shares the plain textured program,
  //    and two texture reads a pixel less (citypatch.js wets the road
  //    evenly when there is no puddle map).
  //    The ground's world-space detail (patches, cracks, second grain
  //    reads: citypatch.js GROUND_COLOR) is switched off by a uniform.
  // 2. The lamp reflections on wet streets are left out.
  // 3. Two-sided see-through unlit sheets that write no depth draw in one
  //    pass (three.js would draw back then front, with a program each).
  const groundMaps = new Map();
  let streaks = null, streaksAt = null, lowOn = null;
  function onePass(o) {
    const m = o.material;
    if (!m || !m.isMeshBasicMaterial || !m.transparent || m.depthWrite || m.side !== THREE.DoubleSide) return;
    if (lowOn && !m.forceSinglePass) {
      m.forceSinglePass = true;
      m.userData.rwTwoPass = true;
    } else if (!lowOn && m.userData.rwTwoPass) {
      m.forceSinglePass = false;
      m.userData.rwTwoPass = false;
    }
  }
  // 4. (0.34.3) No image-based light on the city: on Low the sky map is a
  //    frozen two-color gradient, whose light on the city's surfaces a
  //    hemisphere light gives for a fraction of the cost (each lit pixel
  //    read the map twice, several texels each: about a ninth of the
  //    frame on the software GPU, more of a weak phone's). The map's light
  //    is folded into the scene's hemisphere light each frame. The cars
  //    keep the map as their own (render/effects.js, and envFirst before
  //    the first compile), as does the sea; so do the windows' looks in
  //    side by side shots (within 1 to 3 levels of 255 by day and night).
  const LOW_ENV_SKY = new THREE.Color().copy(ENV_HORIZON).lerp(ENV_ZENITH, 0.5);
  const LOW_ENV_GROUND = new THREE.Color().copy(ENV_HORIZON).multiplyScalar(0.3);
  // (Folded into the scene's own hemisphere light, after the day/night
  // system set it: a second light would change every lit program.)
  const hemiLight = game.lights && game.lights.hemi ? game.lights.hemi : null;
  const hemiC = new THREE.Color(), hemiSetC = new THREE.Color();
  const hemiBase = { i: 0, c: new THREE.Color(), g: new THREE.Color() };
  let hemiSet = -1;
  const LOW_ENV_K = Math.PI;
  let lowIbl = false;
  function lowEnvLight(low) {
    if (low === lowIbl) return;
    lowIbl = low;
    scene.environment = low ? null : envRT ? envRT.texture : game.envMap || null;
    if (!low && hemiLight && hemiSet >= 0 && hemiLight.intensity === hemiSet) {
      hemiLight.intensity = hemiBase.i;
      hemiLight.color.copy(hemiBase.c);
      hemiLight.groundColor.copy(hemiBase.g);
    }
    hemiSet = -1;
    scene.traverse((o) => { if (o.material && o.material.isMeshStandardMaterial) o.material.needsUpdate = true; });
  }
  function lowEnvFrame() {
    if (!lowIbl) return;
    const ei = scene.environmentIntensity;
    if (hemiLight) {
      // sky and ground: (own color x own strength + map light) / sum. The
      // day/night system sets the light afresh when the sky changes; when
      // it did not, the light still holds this mix: start from its own.
      if (hemiLight.intensity !== hemiSet || !hemiLight.color.equals(hemiSetC)) {
        hemiBase.i = hemiLight.intensity;
        hemiBase.c.copy(hemiLight.color);
        hemiBase.g.copy(hemiLight.groundColor);
      }
      const hi = hemiBase.i, add = LOW_ENV_K * ei, sum = hi + add;
      if (sum > 0) {
        hemiLight.color.copy(hemiBase.c).multiplyScalar(hi).add(hemiC.copy(LOW_ENV_SKY).multiplyScalar(add)).multiplyScalar(1 / sum);
        hemiLight.groundColor.copy(hemiBase.g).multiplyScalar(hi).add(hemiC.copy(LOW_ENV_GROUND).multiplyScalar(add)).multiplyScalar(1 / sum);
        hemiLight.intensity = sum;
        hemiSet = sum;
        hemiSetC.copy(hemiLight.color);
      }
    }
  }
  // The Low setting at boot: before anything is compiled, so no program is
  // made with the map first (and kept by a material seen only then).
  if (+game.quality < 1) lowEnvLight(true);
  function lowLook(low) {
    lowEnvLight(low);
    if (low === lowOn) return;
    lowOn = low;
    CITY_U.uRwDetail.value = low ? 0 : 1;
    const M = ud.materials;
    if (M) {
      for (const k in M) {
        const m = M[k];
        if (!m || !m.isMeshStandardMaterial) continue;
        if (low && m.normalMap && !m.emissiveMap && !groundMaps.has(m)) {
          groundMaps.set(m, [m.normalMap, m.roughnessMap]);
          m.normalMap = m.roughnessMap = null;
          m.needsUpdate = true;
        } else if (!low && groundMaps.has(m)) {
          const maps = groundMaps.get(m);
          groundMaps.delete(m);
          m.normalMap = maps[0];
          m.roughnessMap = maps[1];
          m.needsUpdate = true;
        }
      }
    }
    if (!streaks) streaks = scene.getObjectByName('lamp-reflections') || null;
    if (streaks) {
      if (low && streaks.parent) {
        streaksAt = streaks.parent;
        streaksAt.remove(streaks);
      } else if (!low && streaksAt && !streaks.parent) streaksAt.add(streaks);
    }
    scene.traverse(onePass);
    if (low !== lowEnv) {
      lowEnv = low;
      envFrozen = false;
      envKey = -1;
      skyVersion = -1; // the sky map is drawn again for this setting
    }
  }

  // ---- quality tiers ----
  let res = null;
  let quality = -1, shedApplied = 0, safeLow = false;
  function applyQuality(q0) {
    quality = q0;
    // The adaptive controller sheds detail when the pixel ratio
    // floor cannot hold the frame rate: one step drops to the Low tier's
    // shadow map and draw ranges.
    shedApplied = res ? res.shed : 0;
    // After a lost WebGL context the rest of the session draws at Low.
    // (High sheds its first step to the Normal tier, 0.58.86: on the owner's
    // phone High could not hold 60 and the only step down was Low's look.)
    const q = safeLow || shedApplied >= 2 || (shedApplied === 1 && q0 <= 1) ? Math.min(q0, 0.75) : shedApplied === 1 ? 1 : q0;
    const tier = q < 1 ? 0 : q > 1 ? 2 : 1;
    const d = tier === 2;
    if (d !== deep) {
      deep = d;
      if (game.lightScale) game.lightScale.hemi = deep ? DEPTH.hemi : 0.26;
      skyVersion = -1; // the sky reflection strength again
    }
    ud.tier = tier; // for tiles a streamed map builds later
    game.steppedLow = tier === 0 && q0 >= 1; // reallook.js: the test look goes off
    // Smaller lot caches on Low by choice (or after a lost context), not
    // when shedding for frame rate: a passing shed would empty them.
    if (ud.stream && ud.stream.setCacheLimits) {
      const row = q0 < 1 || safeLow ? TIERS.Low : q0 > 1 ? TIERS.High : TIERS.Normal;
      const cur = ud.stream.cacheLimits();
      if (cur.dress !== row.lotDress || cur.shapes !== row.lotShapes) ud.stream.setCacheLimits({ dress: row.lotDress, shapes: row.lotShapes });
    }
    CAST_R = CAST_RS[tier];
    farR = FAR_RS[tier];
    l0Max = tier === 0 ? Math.min(FLEET_L0_TIER_MAX[0], TIERS.Low.carsLod0) : FLEET_L0_TIER_MAX[tier];
    l0R = FLEET_L0_TIER_M[tier];
    closeR = tier === 0 ? CLOSE_L0_LOW_M : CLOSE_L0_M;
    closeMax = tier === 0 ? 1 : 2;
    fleetFar = tier === 0 ? FAR_RS[0] : FLEET_L2_M;
    l1Max = FLEET_L1_TIER_MAX[tier];
    l1Min = FLEET_L1_MIN_M[tier];
    setCarGloss(tier);
    setHeroDetail(tier > 0);
    heroNearMax = HERO_NEAR_TIER[tier];
    if (seaNear && seaNear.userData.setCoarse) seaNear.userData.setCoarse(tier === 0);
    for (const m of ud.tiered || []) setTierRange(m, tier);
    const sh = shadowSettings(tierName(q));
    setShadowSize(sh.map, sh.radius);
    // The Low setting itself (not a shed step, which must not recompile
    // in play) draws no shadow map at all: cars keep their contact
    // shadow. Lit materials compile once more when the setting changes.
    const mapOn = !(q0 < 1 || safeLow);
    if (sun.castShadow !== mapOn) sun.castShadow = mapOn;
    lowLook(!mapOn);
    bloom.on = bloom.ok && sys.bloomEnabled && q >= 1;
    if (bloom.on && !bloom.fb) sizeBloom();
  }

  // ---- adaptive resolution ----
  // The loop's real frame time moves the pixel ratio between the screen's
  // floor (floorFor: 1.0, up to 1.25 on a dense phone screen) and the
  // device cap (maxRatioFor: 2.5 High, 2.25 Normal, 1.5 Low, never over
  // the device's own ratio). Frames the main thread made late (lastWork)
  // do not count against the pixels.
  // It starts at full resolution, or at the level that held last time
  // on this device (kept with the cap it was found under), so a phone
  // that holds 60 is never probed down and one that cannot starts where
  // it settled. A level below the cap waits a little before probing up
  // (0.13.7: 10 s, was 30; a level lost to one busy spell came back late).
  // The cap also keeps the drawing buffer within the GPU's renderbuffer,
  // viewport and texture sizes and a pixel budget (adaptres.js sizeCapFor:
  // 2.6 million pixels, 3.2 million at High), so a tablet or a large
  // window does not ask for a 10 million pixel buffer (0.13.7 render
  // safety). The limits are read once; a lost context leaves them as read.
  const gpuLimits = contextLimits(renderer.getContext ? renderer.getContext() : null);
  function capFor(dpr, w, h) {
    let m = Math.min(maxRatioFor(dpr, game.quality), sizeCapFor(w, h, gpuLimits, pixelBudgetFor(game.quality)));
    // Low: at most 720 drawn lines, but never under the screen's floor.
    m = Math.min(m, Math.max(floorFor(dpr), linesCapFor(w, h, safeLow ? 0.75 : game.quality)));
    if (safeLow) m = Math.min(m, RATIO_CAPS.low);
    return m;
  }
  const dpr0 = window.devicePixelRatio || 1;
  const resMax = capFor(dpr0, window.innerWidth, window.innerHeight);
  // (A session starts no lower than START_SHARE of the way from the floor
  // to the cap, 1.75 for 1.05 to 2.25: what was kept may come from a warm
  // phone or one heavy minute, and a new session's phone is cool. Until
  // 0.58.105 it began where the last one ended, at the floor if need be.)
  const kept = loadRes(resMax), floor0 = floorFor(dpr0);
  const saved = kept ? Math.min(resMax, Math.max(kept, Math.round((floor0 + (resMax - floor0) * START_SHARE) * 20) / 20)) : 0;
  res = createAdaptiveRes({ max: resMax, min: floor0, start: saved || resMax, firstWait: saved && saved < resMax ? 10 : 0 });
  let resApplied = res.scale, resSaved = saved, resSavedMax = resMax;
  let playT = 0; // seconds of play since the title (START_GRACE_S)
  let graceSlow = 0; // frames at the loop's cap in a row during that grace
  let heldRatio = 0; // the replay's ratio while it plays (holdRatio), 0: none

  // ---- lost WebGL context ----
  // A phone short of GPU memory may take the context away. It is claimed
  // (preventDefault) so the browser can give it back; three.js then makes
  // its buffers, textures and programs again as they are drawn. Here the
  // rest of the session drops to Low (tier and the 1.5 cap: less memory),
  // the sky reflection is drawn again and the canvas resized. A notice
  // shows while it is gone; a tap on it reloads (the session is saved).
  let lostNote = null;
  function showLost(on) {
    if (typeof document === 'undefined' || !document.body) return;
    if (!lostNote && on) {
      lostNote = document.createElement('div');
      lostNote.textContent = 'The browser reset the graphics. Restoring at Low quality; tap here to reload.';
      lostNote.style.cssText = 'position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;max-width:80vw;padding:10px 16px;border-radius:8px;background:rgba(0,0,0,0.8);color:#fff;font:14px sans-serif;text-align:center;pointer-events:auto';
      lostNote.addEventListener('click', () => {
        try { window.location.reload(); } catch { /* nothing more to do */ }
      });
      document.body.appendChild(lostNote);
    }
    if (lostNote) lostNote.style.display = on ? 'block' : 'none';
  }
  const ctx = watchContext(renderer.domElement, {
    onLost() {
      safeLow = true;
      quality = -1;
      showLost(true);
    },
    onRestored() {
      quality = -1;
      bloom.fb = null; // remade at the new size if bloom comes back
      const sky = game.daynight && game.daynight.sky;
      try {
        if (sky) updateEnv(sky, true);
        if (game.resize) game.resize();
      } catch (e) {
        if (game.errors) game.errors.report('graphics.restore', e);
      }
      showLost(false);
    },
  });

  // ---- shader warm-up ----
  // Every shader program the game can need is compiled behind the title
  // screen, never mid-play (docs/PLAN_V2.md 1.4, hitch 3):
  // 1. one representative of each craft shader family and a
  //    damaged car join the scene, hidden, in a warm group;
  // 2. compileAsync builds every material in the scene, hidden ones too
  //    (night lamps, rain, effect pools), in parallel where the driver can;
  // 3. once ready, one draw of a single pixel shows only what is hidden
  //    (a camera layer of its own) with every hidden thing forced on and
  //    unculled: that compiles the shadow-pass programs, which compile
  //    does not, and uploads their buffers, so the first blast, boat or
  //    night costs no upload either.
  // Queued just after start-up so the page shows its title first; the
  // first frame of play starts it if it has not happened.
  let warmed = false;
  const warmGroup = new THREE.Group();
  warmGroup.name = 'warm-up';
  warmGroup.visible = false;
  if (typeof setTimeout === 'function') setTimeout(() => { if (!warmed) warmUp(); }, 0);
  function fillWarmGroup() {
    const K = game.kinds || {};
    const add = (kind, spec) => {
      const k = K[kind];
      if (!k || !k.createMesh) return;
      try {
        // Hull geometry is cached by model AND color. Reuse the actual
        // berth color instead of building a second hull just to warm it.
        const berth = game.fleet?.spots?.find(s => s.spec === spec.id);
        const m = k.createMesh(spec, berth?.color);
        if (m) warmGroup.add(m);
      } catch {
        /* drawn on first use instead */
      }
    };
    // Every street material, whether the start tiles use it or not (a
    // brick or siding street first met in play would compile then).
    const M = ud.materials;
    if (M) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([0, 0, 0, 0.01, 0, 0, 0, 0, 0.01]), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3));
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(6), 2));
      g.setAttribute('aWin', new THREE.BufferAttribute(new Float32Array(3), 1));
      const seen = new Set();
      for (const k in M) {
        const m = M[k];
        if (!m || !m.isMaterial || seen.has(m)) continue;
        seen.add(m);
        const o = new THREE.Mesh(g, m);
        // Road paint lies on the ground and never casts: its cut-out
        // depth program would be compiled for nothing.
        o.castShadow = !m.transparent && m !== M.paintMat;
        warmGroup.add(o);
      }
    }
    // Boat, inflatable, prop, jet and rotor materials. The patrol helicopter
    // includes the rotor disc, beacons and spotlight. Fleet warms the rest.
    add('boat', BOAT_SPECS.speedboat);
    add('boat', BOAT_SPECS.dinghy);
    add('plane', AIRCRAFT_SPECS.prop);
    add('plane', AIRCRAFT_SPECS.fighter);
    add('heli', AIRCRAFT_SPECS.patrolheli);
    for (const id in TANK_SPECS) add('tank', TANK_SPECS[id]);
    // Factory finishes are paint programs of their own, one per model:
    // the first such car met in traffic would compile it in play.
    // Low paints them like any other car (no such program): nothing to build.
    for (const id in VEHICLE_SPECS) {
      if (!paintIsPhysical()) break;
      const v = VEHICLE_SPECS[id];
      if (v && v.factoryFinish && v.colors) {
        const k = K.car;
        if (!k || !k.createMesh) break;
        try {
          const m = k.createMesh(v, v.colors[0]);
          if (m) warmGroup.add(m);
        } catch {
          /* drawn on first use instead */
        }
      }
    }
    // A damaged, braking police car: its own paint, cracked glass and lamp
    // states (the first crash or chase would otherwise compile them).
    const pol = VEHICLE_SPECS.police;
    if (pol && K.car && K.car.updateMesh) {
      try {
        const m = K.car.createMesh(pol);
        noteVehicleHit(m, 1, 0, 0, 20);
        K.car.updateMesh(m, { spec: pol, x: 0, z: 0, px: 0, pz: 0, heading: 0, pheading: 0, health: pol.health * 0.3, brake: 1, speed: -1, driver: 'player' }, 1, 0);
        warmGroup.add(m);
        // The parked lot cars' real bodies are instanced (parked.js): that
        // paint program too, so the first lot met in play compiles nothing.
        const mid = m.userData && m.userData.bodyMid;
        if (mid && mid.isMesh && typeof THREE.InstancedMesh === 'function') {
          const im = new THREE.InstancedMesh(mid.geometry, mid.material, 1);
          im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(3).fill(1), 3);
          im.castShadow = true;
          warmGroup.add(im);
        }
      } catch {
        /* best effort */
      }
    }
  }
  const WARM_LAYER = 31;
  const vp = new THREE.Vector4(), sci = new THREE.Vector4();
  function warmDraw() {
    const tagged = [], shown = [], unculled = [];
    const walk = (o, hidden) => {
      const h = hidden || !o.visible;
      // Hidden things, and pools that are on but empty (effects, debris).
      const idle = h || (o.isInstancedMesh && o.count === 0) || (o.geometry && o.geometry.drawRange && o.geometry.drawRange.count === 0);
      if (o.isLight || (idle && (o.isMesh || o.isPoints || o.isLine || o.isSprite))) {
        if (!o.layers.isEnabled(WARM_LAYER)) { o.layers.enable(WARM_LAYER); tagged.push(o); }
      }
      if (idle && o.frustumCulled) { o.frustumCulled = false; unculled.push(o); }
      if (!o.visible) { o.visible = true; shown.push(o); }
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) walk(ch[i], h);
    };
    const mask = camera.layers.mask, auto = renderer.shadowMap.autoUpdate, sct = renderer.getScissorTest();
    renderer.getViewport(vp);
    renderer.getScissor(sci);
    try {
      walk(scene, false);
      camera.layers.set(WARM_LAYER);
      renderer.setViewport(0, 0, 1, 1);
      renderer.setScissor(0, 0, 1, 1);
      renderer.setScissorTest(true);
      renderer.shadowMap.autoUpdate = true;
      renderer.render(scene, camera);
    } finally {
      for (let i = shown.length - 1; i >= 0; i--) shown[i].visible = false;
      for (let i = 0; i < unculled.length; i++) unculled[i].frustumCulled = true;
      for (let i = 0; i < tagged.length; i++) tagged[i].layers.disable(WARM_LAYER);
      camera.layers.mask = mask;
      renderer.setScissorTest(sct);
      renderer.setScissor(sci);
      renderer.setViewport(vp);
      renderer.shadowMap.autoUpdate = auto;
      renderer.shadowMap.needsUpdate = true;
    }
  }
  function warmDone(t) {
    try {
      warmDraw();
    } catch {
      /* best effort */
    }
    scene.remove(warmGroup);
    sys.warmMs += performance.now() - t;
    sys.warmAt = performance.now(); // page time every program was ready (the feedback report)
    sys.warmPrograms = renderer.info.programs ? renderer.info.programs.length : 0;
    sys.warmDone = true;
  }
  // Meshes drawn only on the shadow layer (the street tiles' shadow
  // proxies, the cars' shadow bodies) never draw in the view: compile
  // would build a view program for them all the same (an unused program).
  // Their depth programs come from the warm draw's shadow pass. Their
  // materials are held back while compile walks the scene.
  const heldMeshes = [], heldMats = [];
  function holdShadowOnly() {
    heldMeshes.length = heldMats.length = 0;
    scene.traverse((o) => {
      if (o.material && (o.isMesh || o.isPoints || o.isLine || o.isSprite) && !o.layers.test(camera.layers) && !o.layers.isEnabled(WARM_LAYER)) {
        heldMeshes.push(o);
        heldMats.push(o.material);
        o.material = null;
      }
    });
    return heldMeshes.length;
  }
  function giveBack() {
    for (let i = 0; i < heldMeshes.length; i++) heldMeshes[i].material = heldMats[i];
    heldMeshes.length = heldMats.length = 0;
  }
  function compileSeen() {
    holdShadowOnly();
    try {
      renderer.compile(scene, camera);
    } finally {
      giveBack();
    }
  }
  // The sky reflection map must exist before anything compiles: a
  // material compiled without it is compiled again (an envMap variant)
  // at the first draw, and both programs are kept (about half of them
  // were such stale copies before 0.9.0).
  function envFirst() {
    const sky = game.daynight && game.daynight.sky;
    if (sky && !envRT) updateEnv(sky, true);
    // On Low (no scene map, point 4) the cars take the map as their own
    // now, as render/effects.js would at its next look: compiled once.
    if (lowIbl && game.envMap) setVehicleEnvMap(game.envMap, carEnvIntensity(scene));
    // Sheets made since the setting was applied (lowLook, point 3).
    if (lowOn) scene.traverse(onePass);
  }
  function warmUp() {
    warmed = true;
    let t = performance.now();
    try {
      envFirst();
      fillWarmGroup();
      scene.add(warmGroup);
      // The async form lets the driver compile in parallel where it can
      // (KHR_parallel_shader_compile) instead of stalling this frame.
      if (renderer.compileAsync) {
        const held = holdShadowOnly();
        let p;
        try {
          p = renderer.compileAsync(scene, camera);
        } finally {
          giveBack(held);
        }
        p.then(() => warmDone(performance.now())).catch(() => warmDone(performance.now()));
      } else {
        compileSeen();
        warmDone(t);
        t = performance.now();
      }
    } catch {
      /* best effort */
    }
    sys.warmMs = performance.now() - t;
    sys.warmPrograms = renderer.info.programs ? renderer.info.programs.length : 0;
  }
  // For tests and tools: run the whole warm-up now.
  function warmNow() {
    if (!warmed) {
      warmed = true;
      envFirst();
      fillWarmGroup();
      scene.add(warmGroup);
      compileSeen();
      warmDone(performance.now());
    } else if (!sys.warmDone) warmDone(performance.now());
  }

  // ---- car shapes ahead of time ----
  // Lofting a car body takes tens of milliseconds the first time each
  // model is seen (the police car at the first wanted star, say). Every
  // model not built yet is built in a worker while the title shows
  // (vehiclemesh.js prebuildInWorker): built here, one body was a 75 to
  // 90 ms task at 4x CPU on GitHub's runner, a whole car up to 335 ms
  // (glitch-lab title).
  if (typeof window !== 'undefined') {
    prebuildInWorker(Object.keys(VEHICLE_SPECS).sort((a, b) => (a === 'police' ? -1 : b === 'police' ? 1 : 0)).map((id) => VEHICLE_SPECS[id]));
  }

  const HEAD_K = 0.5, TAIL_K = 0.75;
  const HOLD_UP_MPS = 12; // about 27 mph: faster than this, no probe up (res.holdUp)
  let frame = 0, skyVersion = -1;
  const pick = createPacePick();
  let paceApplied = 0;
  const streamStats = ud.stream ? ud.stream.stats : null;
  const sys = {
    name: 'graphics',
    // Measured at about 300 ms a frame on the software-rendered test
    // machine, far over budget, so bloom stays off unless switched on.
    bloomEnabled: false,
    render(alpha, dt) {
      const sky = game.daynight && game.daynight.sky;
      const pressureChanged = (res.shed >= 2) !== (shedApplied >= 2);
      if (game.quality !== quality || res.shed !== shedApplied) applyQuality(game.quality);
      if (ctx.lost) return; // nothing is drawn; frame times mean nothing
      if (!warmed) warmUp();
      // Probes up wait while driving fast (a resize can hitch the GPU for
      // 70 to 120 ms on a phone; adaptres.js hitchAt): at a stop, on foot
      // or slow, they go ahead. Steps down never wait.
      const drv = game.player && game.player.vehicle;
      res.holdUp(!!drv && Math.abs(drv.speed || 0) > HOLD_UP_MPS);
      // The title draws 30 pictures a second on purpose (game.js TITLE_FPS),
      // and the start of play uploads textures and meets shaders for the
      // first time: neither says anything about the pixels. Until 0.58.78
      // those 33 ms title frames were judged as a phone that cannot hold 60:
      // in the 26 s a player needs to read the title the pixel ratio walked
      // from 2.25 down to the floor and then the detail was shed to the Low
      // tier, so the owner's Galaxy S24 Ultra began every game soft and on
      // Low. Now nothing is judged behind the title or in the first
      // START_GRACE_S seconds of play.
      const tc = game.titleCam;
      if (tc && tc.state === 'title') playT = graceSlow = 0;
      // (The loop caps a frame at 0.25 s: on a device that crawls every
      // frame is the cap, so capped frames count too. Until 0.58.87 they
      // did not, and at 4 pictures a second the grace never ended.)
      else if (playT < START_GRACE_S) {
        playT += dt > 0 ? Math.min(dt, 0.25) : 0;
        // Three capped frames in a row are no upload hitch: the grace ends,
        // so the crawl rule (adaptres.js crawlAt) can act.
        graceSlow = dt >= 0.25 ? graceSlow + 1 : 0;
        if (graceSlow >= 3) playT = START_GRACE_S;
      }
      const judged = playT >= START_GRACE_S || !tc;
      // The picture rate this device can hold evenly (core/pacepick.js): own
      // work of the whole frame, steps, updates and the last draw's calls.
      // Only in play (0.58.113 candidate, Android Play Lab: the title camera
      // is 'off' while the game loads, so loading frames were judged too.
      // Their work fills a frame on purpose, shader warm-up and tile building
      // in slices per frame; paced to 30 a second those took 40 to 70 %
      // longer on the emulators and the tiles fell behind).
      const inPlay = game.playTapMs >= 0 && playT >= START_GRACE_S && sys.warmDone && !!tc && tc.state === 'off';
      if (!inPlay && paceApplied !== 0) {
        pick.reset();
        paceApplied = 0;
        res.setBudget(BUDGET);
      }
      if (sys.adaptive && inPlay && !(heldRatio > 0)) {
        const own = lastWork >= 0 ? lastWork + (game.lastDrawMs > 0 ? game.lastDrawMs / 1000 : 0) : -1;
        paceApplied = pick.update(dt, own, game.loop ? game.loop.vsync : 0);
        // (The slower pace is the budget only while pictures arrive at it.)
        res.setBudget(paceApplied > BUDGET && pick.holding ? paceApplied : BUDGET);
      }
      if (sys.adaptive && judged && !(heldRatio > 0) && (res.update(dt, lastWork, game.lastDrawMs > 0 ? game.lastDrawMs / 1000 : 0) !== resApplied || pressureChanged) && game.resize) {
        resApplied = res.scale;
        game.resize();
      }
      if ((frame & 63) === 0 && res.good && (res.good !== resSaved || resSavedMax !== res.max)) {
        resSaved = res.good;
        resSavedMax = res.max;
        saveRes(resSaved, resSavedMax);
      }
      // The tile streamer holds new street tiles back in fast flight.
      if (streamStats) {
        const pv = game.player && game.player.vehicle;
        streamStats.busy = shedApplied >= 2;
        streamStats.groundDrive = !!pv && (pv.kind === 'car' || pv.kind === 'tank');
        streamStats.speed = pv ? Math.max(Math.abs(pv.speed || 0), Math.hypot(pv.vx || 0, pv.vz || 0)) : 0;
      }
      if ((frame & 3) === 0) markCasters();
      if ((frame & 3) === 0) updateCasters();
      updateCarLod(dt > 0 && dt < 0.1 ? dt : dt > 0 ? 0.1 : 1 / 60);
      fogCull();
      // The street tiles leave the far blocks wholly inside the fog out.
      ud.fogFar = scene.fog && scene.fog.far > 0 ? scene.fog.far : 0;
      if ((frame & 7) === 0) updateSignals();
      frame++;
      if (sky && sky.version !== skyVersion) {
        skyVersion = sky.version;
        updateEnv(sky, false);
        // Brighter eyes at night, as a camera would open up.
        // A rain day reads as dull and dark, not as a sunny one under a gray
        // sky (0.13.5); wet streets mirror more of the sky.
        renderer.toneMappingExposure = DAY_EXPOSURE + 0.05 * sky.night - (0.1 * sky.overcast + 0.06 * sky.rain) * (1 - sky.night) + 0.3 * (sky.flash || 0);
        scene.environmentIntensity = studio ? STUDIO_EI : (0.42 + 0.48 * sky.night + 0.18 * sky.rain * (1 - sky.night)) * envGain(sky) * (deep ? 1 - (1 - DEPTH.env) * (1 - sky.night) : 1);
        seaTone(sky);
      }
      if (slicer && slicer.busy && !studio) slicer.step();
      updateShadow(sky);
      lowEnvFrame();
      if (lampU) {
        lampU.uLampK.value = sky ? 4.6 * sky.lit * (0.4 + 0.6 * sky.night) : 0;
        const cl = game.daynight && game.daynight.carLamps;
        const n = cl ? Math.min(cl.n, CARS) : 0;
        // Like the street lamps: by day (lamps on early in rain or fog) a
        // headlight barely shows on a road the sky already lights.
        const k = sky ? sky.lit * (0.4 + 0.6 * sky.night) : 0;
        // The headlight throw at half: at full strength it burned the road
        // white for 30 m and its soft sides clipped into hard edges; the red
        // tail glow at 0.75 (it flooded a wet road) (0.13.5).
        const hk = k * HEAD_K, tk = k * TAIL_K;
        for (let i = 0; i < n; i++) {
          const d = cl.data, o = i * 8;
          lampU.uCarA.value[i].set(d[o], d[o + 1], d[o + 2], d[o + 3]);
          lampU.uCarB.value[i].set(d[o + 4] * hk, d[o + 5] * tk, d[o + 6], 0);
        }
        lampU.uCarN.value = n;
        setSpotLight(lampU, game.vehicles, sky ? 1 - sky.night : 0, BEAM_TAN);
      }
      setBeamDaylight(sky ? 1 - sky.night : 0);
      if (win) {
        win.uniforms.uWinNight.value = sky ? sky.night : 0;
        win.uniforms.uWinTime.value = (game.time || 0) % 1000;
      }
      const w = game.weather;
      if (ud.windsock && w) {
        ud.windsock.rotation.y = -w.windDir + Math.sin(game.time * 2.3) * 0.12;
        ud.windsock.rotation.z = -Math.max(0, 1 - w.wind / 7) * 1.1 + Math.sin(game.time * 3.1) * 0.05;
        // The city group is static (left out of the scene's matrix walk).
        ud.windsock.updateMatrixWorld();
      }
    },
    setBloom(on) {
      sys.bloomEnabled = !!on;
      quality = -1;
    },
    /** The showroom's studio reflections on (true) or the street sky back (false). False when this tier cannot. */
    setStudio(on) {
      on = !!on;
      if (on === studio) return true;
      if (on && (lowEnv || envFrozen)) return false;
      studio = on;
      const sky = game.daynight && game.daynight.sky;
      if (on) bakeStudio();
      else if (sky) {
        envKey = -1;
        updateEnv(sky, true);
        scene.environmentIntensity = (0.42 + 0.48 * sky.night + 0.18 * sky.rain * (1 - sky.night)) * envGain(sky) * (deep ? 1 - (1 - DEPTH.env) * (1 - sky.night) : 1);
        seaTone(sky);
      }
      return true;
    },
    get studio() { return studio; },
    refreshEnvironment() {
      const sky = game.daynight && game.daynight.sky;
      if (sky) updateEnv(sky, true);
    },
    // Pixel ratio to draw at, for game.resize(): the adaptive scale,
    // bounded by the device, the quality setting and the size of the
    // drawing buffer for a w x h CSS px canvas (sizeCapFor).
    resolution(dpr, w, h) {
      const real = !!game.realLook?.active?.();
      const max = capFor(dpr, w > 0 ? w : window.innerWidth, h > 0 ? h : window.innerHeight);
      res.setMax(max);
      resApplied = res.scale;
      if (heldRatio > 0) return cappedRatio(Math.max(res.scale, Math.min(max, heldRatio)), real); // the replay's sharper picture
      // At sustained maximum pressure draw one pixel per CSS pixel.
      // Preserve the controller's normal floor for recovery and replay.
      // (Not when the controller found the pixels were not the cause: a
      // softer picture would buy nothing, adaptres.js noGain.)
      if (sys.adaptive && shedApplied >= 2 && !(res.noGain > 0)) return Math.min(1, res.scale);
      return cappedRatio(sys.adaptive ? res.scale : max, real);
    },
    // The replay holds a pixel ratio while it plays (0 lets go); the
    // adaptive controller does not judge those frames.
    holdRatio(r) { heldRatio = r > 0 ? r : 0; },
    maxRatio() { return capFor(window.devicePixelRatio || 1, window.innerWidth, window.innerHeight); },
    adaptive: true,
    res,
    context: ctx, // { lost, losses, restores }: the WebGL context's state
    get safeLow() { return safeLow; },
    // What the Settings graphics row shows: the tier drawn now (shed steps
    // drop it to Low), the pixel ratio and whether detail is being shed.
    /** The rate picker's own numbers (the feedback report only: a new object). */
    pickNow: () => pick.describe(),
    tierNow() {
      const names = ['Low', 'Normal', 'High'];
      return { name: names[ud.tier == null ? 1 : ud.tier], ratio: renderer.getPixelRatio(), max: res.max, shed: shedApplied, fps: pick.fps, shadowMap: sun.castShadow === true };
    },
    /** Seconds between pictures the rate picker asks of the loop (0: the loop's own). */
    get pace() { return sys.adaptive ? paceApplied : 0; },
    warmMs: 0,
    warmPrograms: 0,
    warmDone: false,
    warmNow,
    setupMs: 0,
    calls: 0, // draw calls and triangles of the last scene draw
    triangles: 0,
  };
  game.graphics = sys;
  game.renderFrame = renderFrame;
  if (game.daynight && game.daynight.refresh) game.daynight.refresh();
  // Anything compiled before this point needs the new lighting set-up.
  scene.traverse((o) => {
    const m = o.material;
    if (Array.isArray(m)) m.forEach((x) => { x.needsUpdate = true; });
    else if (m) m.needsUpdate = true;
  });
  applyQuality(game.quality);
  sys.setupMs = performance.now() - t0;
  return sys;
}
