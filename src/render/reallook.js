// Real look (test switch, D 2026-12-25: "things need to look like a real
// life video, not a game being played"). Off unless the page is opened with
// ?look=real (add &wet=1 for a street after rain). Nothing here runs, loads
// or compiles for a normal player.
//
// The scene is drawn once into a high-range picture with its depth, then a
// few full-screen passes work on that picture:
//   1. contact shade (ambient occlusion from depth, half size, blurred)
//   2. ground: photographed asphalt grain (CC0, public/real/ground.jpg) and
//      screen-space reflections on wet ground, puddles from a noise field
//   3. bloom on the bright parts (quarter size)
//   4. camera motion blur, a filmic tone curve, a muted grade, a vignette
//      and grain
// The cost follows the phone: LEVELS steps the picture size and the dearest
// effects down while frames are slow and back up when there is room.
// The pure helpers (realLookWanted, wetWanted, groundLod) run in node tests.
import * as THREE from 'three';
import { setVehicleEnvMap, carEnvIntensity } from './vehiclemats.js';

export const REAL_PARAM = 'look', REAL_VALUE = 'real', WET_PARAM = 'wet';
export const GROUND_TEX = 'real/ground.jpg', GROUND_TILE_M = 3.2, GROUND_PX = 512;
export const WALL_TEX = 'real/wall.jpg', WALL_TILE_M = 2.6;

// "?look=real" in the page address.
export function realLookWanted(search) {
  try {
    return new URLSearchParams(String(search || '')).get(REAL_PARAM) === REAL_VALUE;
  } catch {
    return false;
  }
}
// "&wet=0.7": how wet the street is in the test (0 dry .. 1 soaked); -1 when
// the address does not say (the weather decides).
export function wetWanted(search) {
  try {
    const v = new URLSearchParams(String(search || '')).get(WET_PARAM);
    if (v === null || v === '') return -1;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : -1;
  } catch {
    return -1;
  }
}
// The mip level of the ground picture for a ground point `dist` meters away
// seen at `sinDown` (0 level .. 1 straight down); pixAngle: radians a pixel.
export function groundLod(dist, sinDown, pixAngle, tile = GROUND_TILE_M, px = GROUND_PX) {
  const across = dist * pixAngle, along = across / Math.max(0.04, sinDown);
  return Math.max(0, Math.log2(Math.sqrt(across * along) * px / tile));
}

// Dearest first. scale: the passes' picture against the screen's; samples:
// edge smoothing; ssr: steps of a wet reflection; env: street reflections on
// the cars.
export const LEVELS = Object.freeze([
  { scale: 1, samples: 2, ao: true, ssr: 18, env: true },
  { scale: 0.85, samples: 2, ao: true, ssr: 14, env: true },
  { scale: 0.72, samples: 0, ao: false, ssr: 12, env: true },
  { scale: 0.62, samples: 0, ao: false, ssr: 10, env: false },
]);
export const SLOW_FPS = 48, FAST_FPS = 57, RETRY_S = 30;
// A frame this long is a load or a resume, not the look: its second is not judged.
export const STALL_MS = 100;
// Most screen pixels a CSS pixel while the look is on. The adaptive
// resolution had raised it to 2.45 on D's phone (four times the pixels of
// this), with every pass paid at that size.
export const REAL_RATIO = 1.2;
export function cappedRatio(ratio, on) {
  return on ? Math.min(ratio, REAL_RATIO) : ratio;
}

// One reading of frames a second (once a second) into the level to use.
// state: { level, slow, fast, floor }, changed in place. Two slow seconds step
// down; six fast ones step up, but back into a level that was too slow only
// after half a minute of fast ones (a loading spell must not decide for good).
export function nextLevel(state, fps) {
  state.slow = fps < SLOW_FPS ? state.slow + 1 : 0;
  state.fast = fps > FAST_FPS ? state.fast + 1 : 0;
  if (state.slow >= 2 && state.level < LEVELS.length - 1) {
    state.level++;
    state.floor = state.level;
    state.slow = state.fast = 0;
  } else if (state.fast >= RETRY_S && state.floor > 0 && state.level === state.floor) {
    state.floor--;
    state.level--;
    state.slow = state.fast = 0;
  } else if (state.fast >= 6 && state.level > state.floor) {
    state.level--;
    state.slow = state.fast = 0;
  }
  return state.level;
}

// "&level=1".."4" holds one of LEVELS (for comparing on a phone); -1: adapt.
export function levelWanted(search) {
  try {
    const n = Number(new URLSearchParams(String(search || '')).get('level'));
    return Number.isInteger(n) && n >= 1 && n <= LEVELS.length ? n - 1 : -1;
  } catch {
    return -1;
  }
}

const VS = `
varying vec2 vUv;
void main() {
	vUv = uv;
	gl_Position = vec4( position.xy, 0.0, 1.0 );
}`;

const COMMON = `
varying vec2 vUv;
uniform sampler2D tDepth;
uniform mat4 uProjInv;
uniform mat4 uCamWorld;
uniform mat4 uViewProj;
uniform vec2 uNearFar;
float rlHash( vec2 p ) {
	return fract( 52.9829189 * fract( dot( p, vec2( 0.06711056, 0.00583715 ) ) ) );
}
vec3 rlView( vec2 uv, float d ) {
	vec4 v = uProjInv * vec4( uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0 );
	return v.xyz / v.w;
}
float rlLin( float d ) {
	return uNearFar.x * uNearFar.y / ( uNearFar.y - d * ( uNearFar.y - uNearFar.x ) );
}`;

// Contact shade: 8 taps round a spiral, turned per pixel.
const AO_FS = COMMON + `
uniform vec2 uProjScale; // uv per meter at 1 m
void main() {
	float d = texture2D( tDepth, vUv ).r;
	vec3 P = rlView( vUv, d );
	float dist = -P.z;
	if ( dist > 130.0 ) { gl_FragColor = vec4( 1.0, dist, 0.0, 1.0 ); return; }
	vec3 N = normalize( cross( dFdx( P ), dFdy( P ) ) );
	float R = 1.25 + dist * 0.014;
	vec2 rad = min( uProjScale * R / dist, vec2( 0.13 ) );
	float a0 = rlHash( gl_FragCoord.xy ) * 6.2831853;
	float occ = 0.0;
	for ( int i = 0; i < 6; i ++ ) {
		float fi = float( i );
		float a = a0 + fi * 2.39996;
		vec2 uv = vUv + vec2( cos( a ), sin( a ) ) * rad * sqrt( ( fi + 0.5 ) / 6.0 );
		vec3 S = rlView( uv, texture2D( tDepth, uv ).r );
		vec3 v = S - P;
		float vv = dot( v, v );
		occ += max( 0.0, dot( v, N ) - 0.02 * dist * 0.1 - 0.015 ) / ( vv + 0.03 ) * step( vv, R * R * 4.0 );
	}
	float ao = clamp( 1.0 - occ * 0.4, 0.12, 1.0 );
	gl_FragColor = vec4( ao, dist, 0.0, 1.0 );
}`;

// 4 x 4 box that keeps edges (taps far in depth do not count).
const AOBLUR_FS = `
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uTexel;
void main() {
	vec2 c = texture2D( tMap, vUv ).rg;
	float sum = 0.0, w = 0.0;
	for ( int y = 0; y < 4; y ++ ) for ( int x = 0; x < 4; x ++ ) {
		vec2 s = texture2D( tMap, vUv + ( vec2( float( x ), float( y ) ) - 1.5 ) * uTexel ).rg;
		float k = 1.0 - smoothstep( 0.02, 0.08, abs( s.g - c.g ) / max( c.g, 1.0 ) );
		sum += s.r * k;
		w += k;
	}
	gl_FragColor = vec4( w > 0.0 ? sum / w : c.r, c.g, 0.0, 1.0 );
}`;

// Ground grain, wet reflections and the contact shade over the scene.
const COMP_FS = COMMON + `
uniform sampler2D tScene;
uniform sampler2D tAO;
uniform sampler2D tGround;
uniform vec3 uCamPos;
uniform vec3 uSky;
uniform float uWet;
uniform float uPixAngle;
uniform float uAO;
uniform float uGrain;
uniform float uFrame;
uniform float uSteps;
uniform float uGrow;
uniform sampler2D tWall;
uniform samplerCube tCube;
uniform float uHasCube;
uniform float uWall;
uniform float uDebug;
float rlNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	f = f * f * ( 3.0 - 2.0 * f );
	float a = rlHash( i * 17.0 ), b = rlHash( ( i + vec2( 1.0, 0.0 ) ) * 17.0 ), c = rlHash( ( i + vec2( 0.0, 1.0 ) ) * 17.0 ), d = rlHash( ( i + vec2( 1.0, 1.0 ) ) * 17.0 );
	return mix( mix( a, b, f.x ), mix( c, d, f.x ), f.y );
}
void main() {
	vec4 scene = texture2D( tScene, vUv );
	vec3 col = scene.rgb;
	float d = texture2D( tDepth, vUv ).r;
	vec3 Pv = rlView( vUv, d );
	float dist = length( Pv );
	if ( d > 0.99999 || dist > 1500.0 ) { gl_FragColor = vec4( col, 1.0 ); return; }
	vec3 P = ( uCamWorld * vec4( Pv, 1.0 ) ).xyz;
	vec3 Nv = normalize( cross( dFdx( Pv ), dFdy( Pv ) ) );
	vec3 N = normalize( mat3( uCamWorld ) * Nv );
	vec3 V = normalize( P - uCamPos );
	float ao = texture2D( tAO, vUv ).r;
	float ground = step( 0.9, N.y ) * step( P.y, 0.45 ) * step( -0.6, P.y );
	if ( ground > 0.5 && dist < 220.0 ) {
		float mx = max( col.r, max( col.g, col.b ) ), mn = min( col.r, min( col.g, col.b ) );
		float sat = ( mx - mn ) / max( mx, 1e-4 );
		// Paved ground is gray: grass, sand and water keep their own look.
		float paved = 1.0 - smoothstep( 0.16, 0.34, sat );
		float sinDown = max( 0.04, - V.y );
		float across = dist * uPixAngle, along = across / sinDown;
		float lod = max( 0.0, log2( sqrt( across * along ) * ${GROUND_PX}.0 / ${GROUND_TILE_M.toFixed(2)} ) );
		vec2 guv = P.xz / ${GROUND_TILE_M.toFixed(2)};
		vec3 g1 = texture2DLodEXT( tGround, guv, lod ).rgb;
		// A second, turned, larger copy breaks the repeat.
		vec2 guv2 = vec2( guv.x * 0.31 - guv.y * 0.19, guv.x * 0.19 + guv.y * 0.31 );
		vec3 g2 = texture2DLodEXT( tGround, guv2, max( 0.0, lod - 1.6 ) ).rgb;
		float near = 1.0 - smoothstep( 40.0, 160.0, dist );
		float grain = mix( 1.0, g1.r * 2.0, 0.55 * near ) * mix( 1.0, g2.r * 2.0, 0.5 );
		col *= mix( 1.0, grain, paved * uGrain );
		vec2 bump = ( ( g1.gb - 0.5 ) * near + ( g2.gb - 0.5 ) * 0.6 ) * 2.0;
		// Wet ground: a film everywhere, standing water where the noise is low.
		float pud = rlNoise( P.xz * 0.11 ) * 0.65 + rlNoise( P.xz * 0.37 + 9.0 ) * 0.35;
		float puddle = smoothstep( 0.92 - 0.5 * uWet, 0.72 - 0.5 * uWet, pud - ( g2.r - 0.5 ) * 0.25 ) * step( 0.02, uWet );
		float film = uWet * paved;
		puddle *= paved;
		col *= mix( 1.0, 0.58, max( film * 0.8, puddle ) );
		float rough = mix( mix( 0.9, 0.22, film ), 0.02, puddle );
		vec3 n = normalize( vec3( bump.x * rough * 0.5, 1.0, bump.y * rough * 0.5 ) );
		float cosT = clamp( dot( - V, n ), 0.0, 1.0 );
		float fres = 0.07 + 0.93 * pow( 1.0 - cosT, 3.4 );
		float gloss = mix( 0.07, 1.0, max( film * 0.9, puddle ) );
		float k = max( fres * gloss * ( 1.0 + 1.3 * film ), 0.2 * film );
		if ( k > 0.004 && uWet > 0.02 ) {
			vec3 Rd = reflect( V, n );
			float j = rlHash( gl_FragCoord.xy + uFrame * 7.0 );
			Rd = normalize( Rd + ( vec3( rlHash( gl_FragCoord.yx + 3.0 ), 0.0, j ) - 0.5 ) * rough * 0.12 );
			float t = 0.12 * ( 1.0 + j ), tPrev = 0.0;
			vec3 hit = uSky;
			vec2 huv = vec2( -1.0 );
			float found = 0.0;
			for ( int i = 0; i < 26; i ++ ) {
				if ( float( i ) >= uSteps ) break;
				vec4 c = uViewProj * vec4( P + Rd * t, 1.0 );
				if ( c.w <= 0.0 ) break;
				vec2 uv = c.xy / c.w * 0.5 + 0.5;
				if ( uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0 ) break;
				huv = uv;
				float sd = rlLin( texture2D( tDepth, uv ).r );
				float diff = c.w - sd;
				if ( diff > 0.02 && diff < ( t - tPrev ) * 1.6 + 0.8 ) {
					// Close in on the surface between the last two steps.
					float lo = tPrev, hi = t;
					for ( int b = 0; b < 4; b ++ ) {
						float mid = 0.5 * ( lo + hi );
						vec4 cm = uViewProj * vec4( P + Rd * mid, 1.0 );
						vec2 um = cm.xy / cm.w * 0.5 + 0.5;
						if ( cm.w - rlLin( texture2D( tDepth, um ).r ) > 0.0 ) hi = mid; else lo = mid;
					}
					vec4 ch = uViewProj * vec4( P + Rd * hi, 1.0 );
					huv = ch.xy / ch.w * 0.5 + 0.5;
					found = 1.0;
					break;
				}
				tPrev = t;
				t *= uGrow;
			}
			if ( found > 0.5 ) {
				hit = texture2D( tScene, huv ).rgb;
			} else if ( huv.x >= 0.0 && texture2D( tDepth, huv ).r > 0.99999 ) {
				hit = texture2D( tScene, huv ).rgb; // the ray left into open sky
			}
			vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.06 ), huv ) * smoothstep( vec2( 0.0 ), vec2( 0.06 ), 1.0 - huv );
			hit = mix( uSky, hit, huv.x < 0.0 ? 0.0 : e.x * e.y );
			col = mix( col, min( hit, vec3( 6.0 ) ), clamp( k, 0.0, 0.92 ) * ( 1.0 - smoothstep( 150.0, 220.0, dist ) ) );
		}
	}
	// Walls above head height: photographed plaster, rain streaks and stains,
	// and dark blue panes that mirror the street.
	if ( abs( N.y ) < 0.25 && P.y > 2.2 && dist < 220.0 ) {
		float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
		vec2 tg = normalize( vec2( - N.z, N.x ) + 1e-5 );
		float u = dot( P.xz, tg );
		if ( col.b > col.r * 1.75 && col.b > col.g * 1.08 && l < 0.45 ) {
			if ( uHasCube > 0.5 ) {
				vec2 pane = floor( vec2( u * 0.7, P.y * 0.6 ) );
				vec3 wob = vec3( rlHash( pane * 13.0 ), rlHash( pane * 29.0 + 5.0 ), rlHash( pane * 7.0 + 11.0 ) ) - 0.5;
				vec3 R = normalize( reflect( V, normalize( N + wob * 0.025 ) ) );
				float fres = 0.16 + 0.84 * pow( 1.0 - clamp( dot( - V, N ), 0.0, 1.0 ), 4.0 );
				col = mix( col, min( textureCube( tCube, R ).rgb, vec3( 4.0 ) ), fres * ( 1.0 - smoothstep( 90.0, 180.0, dist ) ) );
			}
		} else {
			float across = dist * uPixAngle;
			float lod = max( 0.0, log2( across * ${GROUND_PX}.0 / ${WALL_TILE_M.toFixed(2)} ) );
			vec3 w1 = texture2DLodEXT( tWall, vec2( u, P.y ) / ${WALL_TILE_M.toFixed(2)}, lod ).rgb;
			float grain = mix( 1.0, w1.r * 2.0, 0.8 ) * ( 1.0 + ( w1.g - 0.5 ) * 0.25 + ( w1.b - 0.5 ) * 0.35 );
			float streak = rlNoise( vec2( u * 2.3, P.y * 0.22 ) );
			float stain = rlNoise( vec2( u * 0.23, P.y * 0.31 ) + 3.0 );
			float dirt = 1.0 - 0.11 * smoothstep( 0.55, 0.95, streak ) - 0.08 * smoothstep( 0.5, 0.9, stain );
			col *= mix( 1.0, grain * dirt, uWall * ( 1.0 - smoothstep( 120.0, 220.0, dist ) ) );
		}
	}
	col *= mix( 1.0, ao, uAO );
	if ( uDebug > 0.5 ) col = vec3( ao * 0.5 );
	gl_FragColor = vec4( col, 1.0 );
}`;

const BRIGHT_FS = `
varying vec2 vUv;
uniform sampler2D tMap;
uniform float uThreshold;
void main() {
	vec3 c = min( texture2D( tMap, vUv ).rgb, vec3( 12.0 ) );
	float l = max( c.r, max( c.g, c.b ) );
	gl_FragColor = vec4( c * max( 0.0, l - uThreshold ) / max( l, 1e-4 ), 1.0 );
}`;

const BLUR_FS = `
varying vec2 vUv;
uniform sampler2D tMap;
uniform vec2 uStep;
void main() {
	vec3 c = texture2D( tMap, vUv ).rgb * 0.227;
	c += ( texture2D( tMap, vUv + uStep * 1.385 ).rgb + texture2D( tMap, vUv - uStep * 1.385 ).rgb ) * 0.316;
	c += ( texture2D( tMap, vUv + uStep * 3.231 ).rgb + texture2D( tMap, vUv - uStep * 3.231 ).rgb ) * 0.0703;
	gl_FragColor = vec4( c, 1.0 );
}`;

// Motion blur from the camera's own move, bloom, tone curve, grade, grain.
const FINAL_FS = COMMON + `
uniform sampler2D tComp;
uniform sampler2D tBloom;
uniform mat4 uPrevViewProj;
uniform vec4 uCar; // the player's car on screen: uv, radius (uv, height), aspect
uniform float uBlur;
uniform float uBloom;
uniform float uExposure;
uniform float uFrame;
uniform float uSat;
vec3 rlTone( vec3 x ) {
	return clamp( ( x * ( 2.51 * x + 0.03 ) ) / ( x * ( 2.43 * x + 0.59 ) + 0.14 ), 0.0, 1.0 );
}
void main() {
	float d = texture2D( tDepth, vUv ).r;
	vec3 P = ( uCamWorld * vec4( rlView( vUv, min( d, 0.99999 ) ), 1.0 ) ).xyz;
	vec4 pc = uPrevViewProj * vec4( P, 1.0 );
	vec2 vel = ( vUv - ( pc.xy / pc.w * 0.5 + 0.5 ) ) * uBlur * step( 0.0, pc.w );
	vec2 dc = ( vUv - uCar.xy ) * vec2( uCar.w, 1.0 );
	vel *= smoothstep( uCar.z * 0.75, uCar.z * 1.6, length( dc ) );
	float vl = length( vel );
	if ( vl > 0.03 ) vel *= 0.03 / vl;
	vec3 col;
	if ( vl > 0.0012 ) {
		float j = rlHash( gl_FragCoord.xy + uFrame * 3.0 ) - 0.5;
		col = vec3( 0.0 );
		for ( int i = 0; i < 5; i ++ ) col += texture2D( tComp, vUv - vel * ( ( float( i ) + j ) / 4.0 - 0.5 ) ).rgb;
		col /= 5.0;
	} else {
		col = texture2D( tComp, vUv ).rgb;
	}
	col += texture2D( tBloom, vUv ).rgb * uBloom;
	col = rlTone( col * uExposure );
	float l = dot( col, vec3( 0.2126, 0.7152, 0.0722 ) );
	col = mix( vec3( l ), col, uSat );
	// A camera's toe and shoulder: slightly lifted blacks, cool shade, warm light.
	col = mix( col, col * col * ( 3.0 - 2.0 * col ), 0.18 );
	col *= mix( vec3( 0.95, 0.99, 1.05 ), vec3( 1.03, 1.0, 0.95 ), smoothstep( 0.05, 0.7, l ) );
	col = col * 0.985 + 0.012;
	vec2 q = vUv - 0.5;
	col *= 1.0 - 0.38 * dot( q, q );
	col = mix( col * 12.92, 1.055 * pow( max( col, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, col ) );
	// White noise: the gradient noise above shows as stripes on dark paint.
	col += ( fract( sin( dot( gl_FragCoord.xy + mod( uFrame, 61.0 ) * 1.37, vec2( 12.9898, 78.233 ) ) ) * 43758.5453 ) - 0.5 ) * 0.018 * ( 1.0 - 0.6 * l );
	gl_FragColor = vec4( col, 1.0 );
}`;

export function createRealLook(game, opts = {}) {
  const { renderer, scene, camera } = game;
  const search = opts.search !== undefined ? opts.search : typeof location !== 'undefined' ? location.search : '';
  const api = { on: false, ok: true, wet: wetWanted(search), fps: 0, begin, end, set, setWet, dispose, describe, level: 0 };
  if (!renderer || !scene || !camera || !renderer.capabilities || !renderer.capabilities.isWebGL2) {
    api.ok = false;
    return api;
  }
  const ext = renderer.extensions;
  if (!(ext.has('EXT_color_buffer_half_float') || ext.has('EXT_color_buffer_float'))) {
    api.ok = false; // no high-range picture on this phone: the normal look stays
    return api;
  }
  let rtScene = null, rtAO = null, rtAOb = null, rtComp = null, rtA = null, rtB = null, rtC = null;
  let w = 0, h = 0, frame = 0, ground = null, wall = null, chip = null;
  const size = new THREE.Vector2();
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), null);
  quad.frustumCulled = false;
  const U = {
    tDepth: { value: null }, uProjInv: { value: new THREE.Matrix4() }, uCamWorld: { value: new THREE.Matrix4() },
    uViewProj: { value: new THREE.Matrix4() }, uNearFar: { value: new THREE.Vector2(0.5, 1800) },
  };
  const mat = (fs, uniforms, extra) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms: { ...U, ...uniforms }, depthTest: false, depthWrite: false, toneMapped: false, fog: false, ...extra });
  const aoMat = mat(AO_FS, { uProjScale: { value: new THREE.Vector2() } });
  const aoBlurMat = mat(AOBLUR_FS, { tMap: { value: null }, uTexel: { value: new THREE.Vector2() } });
  const compMat = mat(COMP_FS, {
    tScene: { value: null }, tAO: { value: null }, tGround: { value: null }, uCamPos: { value: new THREE.Vector3() },
    uSky: { value: new THREE.Color(0.6, 0.7, 0.8) }, uWet: { value: 0 }, uPixAngle: { value: 0.001 }, uAO: { value: 0.9 },
    uGrain: { value: 0 }, uFrame: { value: 0 }, uSteps: { value: 18 }, uGrow: { value: 1.51 }, uDebug: { value: /rldebug/.test(search) ? 1 : 0 },
    tWall: { value: null }, tCube: { value: null }, uHasCube: { value: 0 }, uWall: { value: 0 },
  }, { extensions: { shaderTextureLOD: true } });
  const brightMat = mat(BRIGHT_FS, { tMap: { value: null }, uThreshold: { value: 1.0 } });
  const blurMat = mat(BLUR_FS, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } });
  const finalMat = mat(FINAL_FS, {
    tComp: { value: null }, tBloom: { value: null }, uPrevViewProj: { value: new THREE.Matrix4() }, uCar: { value: new THREE.Vector4(0.5, 0.5, 0, 1) },
    uBlur: { value: 0.6 }, uBloom: { value: 0.35 }, uExposure: { value: 1 }, uFrame: { value: 0 }, uSat: { value: 0.9 },
  });
  const mats = [aoMat, aoBlurMat, compMat, brightMat, blurMat, finalMat];
  const tmp = new THREE.Vector4();
  let prevValid = false;
  // The first phone report on this look was choppy: start one step down.
  const pinned = levelWanted(search);
  const adapt = { level: pinned >= 0 ? pinned : 1, slow: 0, fast: 0, floor: 0 };
  let seconds = 0;
  api.level = adapt.level;
  const cur = () => LEVELS[adapt.level];
  function applyLevel() {
    const L = cur();
    api.level = adapt.level;
    compMat.uniforms.uSteps.value = L.ssr;
    compMat.uniforms.uGrow.value = Math.exp(7.4 / L.ssr); // 0.12 m out to about 200 m
    compMat.uniforms.uAO.value = L.ao ? 0.9 : 0;
    if (!L.env) dropEnv();
    w = h = 0; // the pictures are made again at the new size
  }
  // For the feedback report.
  function describe() {
    return api.on ? `on, level ${adapt.level + 1} of ${LEVELS.length}, ${w}x${h}, ${api.fps.toFixed(0)} fps` : 'off';
  }

  function target(tw, th, o) {
    return new THREE.WebGLRenderTarget(Math.max(4, tw | 0), Math.max(4, th | 0), { type: THREE.HalfFloatType, depthBuffer: false, ...o });
  }
  function resize() {
    renderer.getDrawingBufferSize(size);
    const nw = Math.max(8, (size.x * cur().scale) | 0), nh = Math.max(8, (size.y * cur().scale) | 0);
    if (nw === w && nh === h && rtScene) return;
    release();
    w = nw;
    h = nh;
    const depth = new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type);
    depth.format = THREE.DepthStencilFormat;
    depth.minFilter = depth.magFilter = THREE.NearestFilter;
    rtScene = target(w, h, { depthBuffer: true, stencilBuffer: true, depthTexture: depth, samples: opts.samples == null ? cur().samples : opts.samples });
    rtAO = target(w / 2, h / 2);
    rtAOb = target(w / 2, h / 2);
    rtComp = target(w, h);
    rtA = target(w / 2, h / 2);
    rtB = target(w / 4, h / 4);
    rtC = target(w / 4, h / 4);
    prevValid = false;
  }
  function release() {
    for (const t of [rtScene, rtAO, rtAOb, rtComp, rtA, rtB, rtC]) if (t) t.dispose();
    if (rtScene && rtScene.depthTexture) rtScene.depthTexture.dispose();
    rtScene = rtAO = rtAOb = rtComp = rtA = rtB = rtC = null;
  }
  function pass(m, t) {
    quad.material = m;
    renderer.setRenderTarget(t);
    renderer.render(quad, quadCam);
  }
  // The cars' reflections: the street round the player, drawn into a small
  // cube one face a frame, so paint and glass mirror the real buildings and
  // palms instead of a painted sky.
  let cube = null, cubeRT = null, pmrem = null, envRT = null, face = -1, envAge = 0;
  const envAt = new THREE.Vector3(1e9, 0, 1e9);
  function streetEnv() {
    const v = game.player && game.player.vehicle;
    const at = v || game.player;
    if (!at) return;
    envAge++;
    if (face < 0) {
      const moved = Math.hypot(at.x - envAt.x, at.z - envAt.z);
      if (!(envAge > 180 && (moved > 30 || envAge > 900)) && envRT) {
        // The day and night system sets its own map now and then: take it back.
        if (envAge % 20 === 0) setVehicleEnvMap(envRT.texture, carEnvIntensity(scene) * 1.5);
        return;
      }
      envAt.set(at.x, 1.3, at.z);
      face = 0;
    }
    if (!cube) {
      cubeRT = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType });
      // near 2.6 m: the player's own car is clipped away from its own mirror.
      cube = new THREE.CubeCamera(2.6, 220, cubeRT);
      cube.coordinateSystem = renderer.coordinateSystem;
      cube.updateCoordinateSystem();
      pmrem = new THREE.PMREMGenerator(renderer);
    }
    // The first capture does all six faces at once, later ones one face
    // every third frame.
    if (envRT && envAge % 3 !== 0) return;
    const n = envRT ? 1 : 6;
    const sm = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    cube.position.copy(envAt);
    cube.updateMatrixWorld(true);
    for (let i = 0; i < n; i++, face++) {
      renderer.setRenderTarget(cubeRT, face);
      renderer.render(scene, cube.children[face]);
    }
    if (face >= 6) {
      envRT = pmrem.fromCubemap(cubeRT.texture, envRT);
      setVehicleEnvMap(envRT.texture, carEnvIntensity(scene) * 1.5);
      face = -1;
      envAge = 0;
    }
    renderer.shadowMap.autoUpdate = sm;
  }
  function loadGround() {
    if (ground || typeof document === 'undefined') return;
    ground = new THREE.TextureLoader().load(GROUND_TEX, () => { compMat.uniforms.uGrain.value = 1; });
    ground.wrapS = ground.wrapT = THREE.RepeatWrapping;
    ground.colorSpace = THREE.NoColorSpace;
    ground.minFilter = THREE.LinearMipmapLinearFilter;
    compMat.uniforms.tGround.value = ground;
    wall = new THREE.TextureLoader().load(WALL_TEX, () => { compMat.uniforms.uWall.value = 1; });
    wall.wrapS = wall.wrapT = THREE.RepeatWrapping;
    wall.colorSpace = THREE.NoColorSpace;
    wall.minFilter = THREE.LinearMipmapLinearFilter;
    compMat.uniforms.tWall.value = wall;
  }
  // A small chip (test only): frames a second and a tap to compare.
  let fpsT = 0, fpsN = 0, lastT = 0, frameMs = 1000 / 60, stalled = false;
  function mountChip() {
    if (chip || typeof document === 'undefined' || opts.chip === false) return;
    chip = document.createElement('button');
    chip.id = 'rw-real-chip';
    chip.style.cssText = 'position:fixed;left:50%;bottom:6px;transform:translateX(-50%);z-index:60;font:600 11px/1 system-ui,sans-serif;color:#fff;background:rgba(10,14,24,.72);border:1px solid rgba(255,255,255,.25);border-radius:10px;padding:6px 10px;pointer-events:auto';
    chip.addEventListener('click', (e) => {
      e.stopPropagation();
      set(!api.on);
    });
    document.body.appendChild(chip);
    label();
  }
  function label() {
    if (chip) chip.textContent = `Real look ${api.on ? 'ON' : 'OFF'} · ${api.fps ? api.fps.toFixed(0) : '--'} fps · tap to compare`;
  }
  // Frames a second for the chip (the display only: never read by game logic).
  function tick() {
    const now = performance.now();
    if (lastT) frameMs = Math.min(100, now - lastT);
    if (lastT && now - lastT > STALL_MS) stalled = true;
    lastT = now;
    fpsN++;
    if (!fpsT) fpsT = now;
    if (now - fpsT >= 1000) {
      api.fps = fpsN * 1000 / (now - fpsT);
      fpsN = 0;
      fpsT = now;
      // The first seconds load the map and compile: not a fair reading.
      const judge = !stalled;
      stalled = false;
      if (api.on && pinned < 0 && ++seconds > 3 && judge) {
        const before = adapt.level;
        if (nextLevel(adapt, api.fps) !== before) applyLevel();
      }
      label();
    }
  }
  function set(on) {
    api.on = !!on && api.ok;
    if (api.on) {
      loadGround();
      applyLevel();
      seconds = 0;
      prevValid = false;
    } else {
      release();
      w = h = 0;
      dropEnv();
    }
    fpsT = 0;
    fpsN = 0;
    mountChip();
    label();
    if (game.resize) game.resize(); // the screen's own size follows (cappedRatio)
    return api.on;
  }
  function setWet(v) {
    api.wet = v;
  }
  // Before the scene is drawn: aim the draw at the high-range picture.
  function begin() {
    tick();
    if (!api.on) return false;
    if (game.resize && renderer.getPixelRatio() > REAL_RATIO + 0.01) game.resize();
    resize();
    if (opts.streetEnv !== false && cur().env) streetEnv();
    renderer.setRenderTarget(rtScene);
    return true;
  }
  // After the scene is drawn: the passes, last one to the screen.
  function end() {
    if (!api.on || !rtScene) return;
    const sm = renderer.shadowMap.autoUpdate, ac = renderer.autoClear;
    renderer.shadowMap.autoUpdate = false;
    frame = (frame + 1) % 1024;
    const sky = game.daynight && game.daynight.sky;
    U.tDepth.value = rtScene.depthTexture;
    U.uProjInv.value.copy(camera.projectionMatrixInverse);
    U.uCamWorld.value.copy(camera.matrixWorld);
    U.uViewProj.value.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    U.uNearFar.value.set(camera.near, camera.far);
    const pe = camera.projectionMatrix.elements;
    aoMat.uniforms.uProjScale.value.set(pe[0] * 0.5, pe[5] * 0.5);
    if (cur().ao) {
      pass(aoMat, rtAO);
      aoBlurMat.uniforms.tMap.value = rtAO.texture;
      aoBlurMat.uniforms.uTexel.value.set(1 / rtAO.width, 1 / rtAO.height);
      pass(aoBlurMat, rtAOb);
    }

    const cu = compMat.uniforms;
    cu.tScene.value = rtScene.texture;
    cu.tAO.value = rtAOb.texture;
    cu.tCube.value = envRT ? cubeRT.texture : null;
    cu.uHasCube.value = envRT ? 1 : 0;
    cu.uCamPos.value.setFromMatrixPosition(camera.matrixWorld);
    if (scene.fog) cu.uSky.value.copy(scene.fog.color);
    const rain = sky ? Math.max(sky.rain || 0, sky.wet || 0) : 0;
    cu.uWet.value = api.wet >= 0 ? api.wet : rain;
    cu.uPixAngle.value = 2 / (pe[5] * h);
    cu.uFrame.value = frame;
    pass(compMat, rtComp);

    brightMat.uniforms.tMap.value = rtComp.texture;
    pass(brightMat, rtA);
    blurMat.uniforms.tMap.value = rtA.texture;
    blurMat.uniforms.uStep.value.set(1 / rtB.width, 0);
    pass(blurMat, rtB);
    blurMat.uniforms.tMap.value = rtB.texture;
    blurMat.uniforms.uStep.value.set(0, 1 / rtC.height);
    pass(blurMat, rtC);

    const fu = finalMat.uniforms;
    fu.tComp.value = rtComp.texture;
    fu.tBloom.value = rtC.texture;
    if (!prevValid) fu.uPrevViewProj.value.copy(U.uViewProj.value);
    fu.uExposure.value = renderer.toneMappingExposure * (opts.gain || 1.12);
    fu.uBloom.value = 0.3 + 0.35 * (sky ? sky.lit || 0 : 0);
    fu.uFrame.value = frame;
    // A short shutter whatever the frame rate: a slow phone must not smear more.
    fu.uBlur.value = 0.55 * Math.min(1, (1000 / 60) / Math.max(1000 / 120, frameMs));
    const v = game.player && game.player.vehicle;
    if (v && !opts.noCarMask) {
      tmp.set(v.x, 0.7, v.z, 1).applyMatrix4(U.uViewProj.value);
      if (tmp.w > 0.5) fu.uCar.value.set(tmp.x / tmp.w * 0.5 + 0.5, tmp.y / tmp.w * 0.5 + 0.5, 3.2 * pe[5] * 0.5 / tmp.w, w / h);
      else fu.uCar.value.set(0.5, 0.5, 0, w / h);
    } else {
      fu.uCar.value.set(0.5, 0.5, 0, w / h);
    }
    renderer.autoClear = false;
    pass(finalMat, null);
    renderer.autoClear = ac;
    fu.uPrevViewProj.value.copy(U.uViewProj.value);
    prevValid = true;
    renderer.shadowMap.autoUpdate = sm;
  }
  // Back to the normal sky map on the cars.
  function dropEnv() {
    if (envRT && game.envMap) setVehicleEnvMap(game.envMap, carEnvIntensity(scene));
    releaseEnv();
  }
  function releaseEnv() {
    if (cubeRT) cubeRT.dispose();
    if (envRT) envRT.dispose();
    if (pmrem) pmrem.dispose();
    cube = cubeRT = envRT = pmrem = null;
    face = -1;
    envAt.set(1e9, 0, 1e9);
  }
  function dispose() {
    release();
    releaseEnv();
    for (const m of mats) m.dispose();
    quad.geometry.dispose();
    if (ground) ground.dispose();
    if (wall) wall.dispose();
    if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
    chip = null;
  }
  if (realLookWanted(search)) set(true);
  return api;
}
