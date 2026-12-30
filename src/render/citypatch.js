// One shader program for the city's lit surfaces (docs/PLAN_V4.md task 13).
// The far blocks' windows, the grass patches, the facade wear, the baked
// street lamp light and the wet asphalt used to be separate shader patches,
// each with its own program key, so every combination compiled its own
// program. Here they are one patch with every feature in it, each behind a
// per-material switch uniform: materials that differ only in which features
// are on (and that have the same maps) share one program. A feature that is
// off skips its code, so the picture is the same as with its own program.
//
// Every patched material carries the full uniform set (switches, lamp and
// wet values, the lamp map sampler): a program's uniform state is shared by
// the materials drawn with it, so each one must set all of them.
import * as THREE from 'three';

// Cars whose lamps light the ground (the player's and the nearest).
export const CARS = 6;

// Shared by every patched material (nightlights.js fills the lamp values,
// the weather sets uWet).
export const CITY_U = {
  uWet: { value: 0 },
  uLampMap: { value: null },
  uLampBox: { value: new THREE.Vector4(0, 0, 1, 1) },
  uLampK: { value: 0 },
  uCarN: { value: 0 },
  uCarA: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) },
  uCarB: { value: Array.from({ length: CARS }, () => new THREE.Vector4()) },
  uSpotA: { value: new THREE.Vector4() },
  uSpotB: { value: new THREE.Vector4(0, -1, 0, 0.06) },
  // Ground detail (GROUND_COLOR): 1 on Normal and High, 0 on Low (the
  // world-space patches, cracks and second texture reads are skipped).
  uRwDetail: { value: 1 },
  // The sea's distance-to-shore window (render/water.js fills it): the
  // beach's wet band and swash foam. uRwTime is the sea's clock.
  uShore: { value: null },
  uShoreOrg: { value: new THREE.Vector2() },
  uShoreOn: { value: 0 },
  uRwTime: { value: 0 },
  // Curtain-wall glass reflection strength (GLASS_LIGHT).
  uRwGlassK: { value: 2.2 },
  // Rain (the weather, daynight.js): x falling now, y how wet the ground
  // still is, z the lightning flash. All 0 in dry weather.
  uRwRain: { value: new THREE.Vector4() },
  // Storm wind for the trees (realcity.js): x strength 0..1, yz direction.
  uRwWind: { value: new THREE.Vector4(0, 1, 0, 0) },
};
// The sea's shore window, as render/water.js lays it out (m).
export const SHORE_SPAN = 512, SHORE_NEG = 16, SHORE_RANGE = 64;
// Ground kinds (uRwGround, per material).
export const GROUND = { asphalt: 1, paving: 2, sand: 3, paint: 4, grass: 5 };

// The sharp look (test switch ?look=sharp, D 2026-12-29): photographed road
// and plaster detail (CC0, public/real/) drawn by the city's own program at
// the game's own sharpness, with no extra pass. The page decides once: a
// normal player's shader has none of this code. It adds no program and no
// draw call.
export function sharpWanted(search) {
  return /[?&]look=sharp(&|$)/.test(String(search || ''));
}
// Only the plain city program takes the photographs. The ones that already
// sample the most textures (lawn and lot ground, walls with windows) stay
// the normal game's: with two more they did not draw on D's phone (0.58.114
// lawns, 0.58.116 walls). The flicker check holds the sharp look to the
// normal game's highest texture count.
export function sharpCode(key, on) {
  return !!on && key === 'rw-city';
}
const SHARP = typeof location !== 'undefined' && sharpWanted(location.search);
export const SHARP_U = { tRwRoad: { value: null }, tRwPlaster: { value: null }, uRwSharpOn: { value: 0 } };
function loadSharp() {
  if (!SHARP || SHARP_U.tRwRoad.value || typeof document === 'undefined') return;
  let n = 0;
  const load = (url) => {
    const t = new THREE.TextureLoader().load(url, () => { if (++n === 2) SHARP_U.uRwSharpOn.value = 1; });
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    return t;
  };
  SHARP_U.tRwRoad.value = load('real/ground.jpg');
  SHARP_U.tRwPlaster.value = load('real/wall.jpg');
}

const SHARP_HEAD = `
uniform sampler2D tRwRoad;
uniform sampler2D tRwPlaster;
uniform float uRwSharpOn;
uniform float uRwSharp; // 1 road, 2 wall, 3 paving`;

// R is brightness detail (0.5 the mean), G and B the surface's slope.
const SHARP_COLOR = `
	vec3 rwPh = vec3( 0.5 );
	float rwPhK = 0.0;
	float rwDamp = 0.0;
	if ( uRwSharpOn > 0.5 && uRwSharp > 0.5 ) {
		if ( uRwSharp > 1.5 && uRwSharp < 2.5 ) {
			if ( abs( vRwN.y ) < 0.3 && vRwWp.y > 0.3 ) {
				float rwU = abs( vRwN.x ) > abs( vRwN.z ) ? vRwWp.z : vRwWp.x;
				rwPh = texture2D( tRwPlaster, vec2( rwU, vRwWp.y ) / 2.2 ).rgb;
				rwPhK = 1.0;
				diffuseColor.rgb *= mix( 1.0, rwPh.r * 2.0, 1.0 );
			}
		} else if ( abs( vRwN.y ) > 0.7 ) {
			float rwRoad = uRwSharp < 1.5 ? 1.0 : 0.0;
			if ( rwRoad > 0.5 ) rwPh = texture2D( tRwRoad, vRwWp.xz / 1.9 ).rgb;
			else rwPh = texture2D( tRwPlaster, vRwWp.xz / 1.4 ).rgb;
			rwPhK = 1.0;
			float rwBroad = texture2D( tRwRoad, vRwWp.xz / 13.0 ).r * 2.0;
			diffuseColor.rgb *= mix( 1.0, rwPh.r * 2.0, 1.0 ) * mix( 1.0, rwBroad, 0.5 );
			// A road just after a shower: broad damp patches that shine.
			if ( rwRoad > 0.5 ) rwDamp = smoothstep( 0.42, 0.62, rwgNoise( vRwWp.xz * 0.09 + 13.0 ) * 0.7 + rwgNoise( vRwWp.xz * 0.37 + 5.0 ) * 0.3 );
		}
	}`;

const SHARP_ROUGH = `
	roughnessFactor = mix( roughnessFactor, 0.16, rwDamp * 0.85 );
	diffuseColor.rgb *= 1.0 - 0.42 * rwDamp;`;

// The photographed slope tips the surface, so light catches the grain.
const SHARP_NORMAL = `
	if ( rwPhK > 0.0 ) {
		vec2 rwSl = ( rwPh.gb - 0.5 ) * ( 1.0 - 0.9 * rwDamp ) * ( 1.0 - smoothstep( 25.0, 70.0, length( vViewPosition ) ) );
		vec3 rwT = abs( vRwN.y ) > 0.7 ? vec3( rwSl.x, 0.0, - rwSl.y ) : vec3( abs( vRwN.z ) * rwSl.x, rwSl.y, abs( vRwN.x ) * rwSl.x );
		normal = normalize( normal + ( viewMatrix * vec4( rwT, 0.0 ) ).xyz * 0.9 );
	}`;

// Switches: x far blocks' windows, y grass patches, z facade wear, w lamp
// light; uRwWetOn: puddles from the roughness map (asphalt).
const FX = { far: 'x', grass: 'y', facade: 'z', lamp: 'w' };
const patched = new WeakSet();
const glslFloat = (v) => (/[.e]/.test(String(+v)) ? String(+v) : v + '.0');

const VERT_HEAD = `
attribute float aWin;
varying vec3 vRwWp;
varying vec3 vRwN;
varying float vRwWin;
uniform vec4 uRwFx;`;

const VERT_BODY = `
	vRwWp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;
	vRwN = normal;
	// Only the far blocks have the attribute; elsewhere it is not read.
	vRwWin = uRwFx.x > 0.5 ? aWin : 0.0;`;

const FRAG_HEAD = `
#define RW_CARS ${CARS}
uniform float uRwFadeFar;
varying vec3 vRwWp;
varying vec3 vRwN;
varying float vRwWin;
uniform vec4 uRwFx;
uniform float uRwWetOn;
uniform float uWet;
uniform sampler2D uLampMap;
uniform vec4 uLampBox;
uniform float uLampK;
uniform float uCarN;
uniform vec4 uCarA[ RW_CARS ];
uniform vec4 uCarB[ RW_CARS ];
uniform vec4 uSpotA;
uniform vec4 uSpotB;
uniform float uRwGround;
uniform float uRwDetail;
uniform sampler2D uShore;
uniform vec2 uShoreOrg;
uniform float uShoreOn;
uniform float uRwTime;
uniform float uRwGlassK;
uniform vec4 uRwRain;
// Hashes without sin (stable at world coordinates in the thousands).
float rwgHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}
vec2 rwgHash2( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * vec3( 0.1031, 0.103, 0.0973 ) );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.xx + p3.yz ) * p3.zy );
}
float rwgNoise( vec2 p ) {
	vec2 i = floor( p ), f = fract( p );
	vec2 u = f * f * ( 3.0 - 2.0 * f );
	return mix( mix( rwgHash( i ), rwgHash( i + vec2( 1.0, 0.0 ) ), u.x ), mix( rwgHash( i + vec2( 0.0, 1.0 ) ), rwgHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
// Rain rings on standing water: one ring a 0.6 m cell, each in its own
// phase, spreading and fading. xy the ring's slope (for the normal), z its
// brightness.
vec3 rwRipple( vec2 w, float t ) {
	vec2 c = floor( w / 0.6 );
	vec2 f = w / 0.6 - c - 0.5;
	vec2 h = rwgHash2( c + 7.0 );
	vec2 d = f - ( h - 0.5 ) * 0.36;
	float r = length( d );
	float ph = fract( t * 1.25 + h.x * 5.0 + h.y * 3.0 );
	float x = ( r - ph * 0.48 ) * 24.0;
	float ring = exp( - x * x ) * ( 1.0 - ph ) * ( 1.0 - ph );
	return vec3( d / max( r, 1e-3 ) * ring * -x, ring );
}`;

// Far blocks: vertex colors, windows (darker glass by day, some lit at
// night) from the world position. aWin: 0 no windows, 1 a tower or block
// grid (3.1 by 3.4 m), 2 small house and shop windows (4 by 3 m).
const FAR_COLOR = `
	vec3 rwFarLit = vec3( 0.0 );
	// Curtain-wall glass (GLASS_LIGHT): 1 on the facade glass (its panes
	// from the roughness), the pane mask on the far towers' glass.
	float rwGlass = uRwGround < -0.5 ? 1.0 : 0.0;
	if ( uRwFx.x > 0.5 && vRwWin > 3.5 ) {
		// A tower crown's band of light (its color in the vertex color):
		// pale by day, its color at night (against the warm emissive).
		rwFarLit = diffuseColor.rgb * vec3( 4.5, 5.5, 7.0 );
		diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.92 ), 0.55 );
	} else if ( uRwFx.x > 0.5 && vRwWin > 2.5 ) {
		// Far curtain wall: panes between thin mullions, a spandrel at
		// each 3.7 m floor; at night whole stretches of a floor lit.
		if ( abs( vRwN.y ) < 0.5 ) {
			float rwAlong = abs( vRwN.x ) > 0.5 ? vRwWp.z : vRwWp.x;
			vec2 rwC = vec2( rwAlong / 3.0, ( vRwWp.y - 0.8 ) / 3.7 );
			vec2 rwF = fract( rwC );
			float rwDist = length( vRwWp - cameraPosition );
			// Past about 5 pixels a pane the pattern gives way to its
			// average (no moire up a tall tower's side).
			vec2 rwPx = fwidth( rwC );
			float rwFade = max( smoothstep( 350.0, 900.0, rwDist ), smoothstep( 0.12, 0.3, max( rwPx.x, rwPx.y ) ) );
			float rwPane = mix( step( 0.03, rwF.x ) * step( rwF.x, 0.97 ) * ( 1.0 - step( 0.49, rwF.x ) * step( rwF.x, 0.51 ) ) * step( 0.22, rwF.y ) * step( rwF.y, 0.98 ), 0.74, rwFade );
			rwGlass = rwPane * step( 5.0, vRwWp.y );
			// Some panes a shade off (tinted, or blinds behind).
			float rwPh = rwgHash( floor( rwC ) + floor( vRwWp.xz * 0.05 ) );
			diffuseColor.rgb *= mix( 1.0, 0.86 + 0.24 * rwPh, rwPane * ( 1.0 - rwFade ) );
			diffuseColor.rgb = mix( diffuseColor.rgb * 1.18, diffuseColor.rgb * vec3( 0.78, 0.86, 0.94 ), rwPane );
			vec2 rwSeg = vec2( floor( rwAlong / 12.0 ), floor( rwC.y ) ) + floor( vRwWp.xz * 0.02 );
			// (2026-12-20, D's night reference clip) More of a tower lit at night: 58 % of the floor stretches, was 42 %.
			float rwOn = step( 0.42, rwgHash( rwSeg + vec2( 5.0, 11.0 ) ) );
			float rwT = rwgHash( rwSeg + vec2( 23.0, 7.0 ) );
			vec3 rwTint = rwT < 0.6 ? vec3( 0.8, 1.0, 1.35 ) : rwT < 0.85 ? vec3( 1.0 ) : vec3( 1.2, 0.95, 0.7 );
			rwFarLit = rwTint * mix( rwOn * rwPane, 0.22, rwFade ) * step( 5.0, vRwWp.y ) * 0.9;
		}
	} else if ( uRwFx.x > 0.5 ) {
		float rwWin = 0.0, rwLit = 0.0;
		vec3 rwTint = vec3( 1.0 );
		if ( vRwWin > 0.5 && abs( vRwN.y ) < 0.5 ) {
			float rwAlong = abs( vRwN.x ) > 0.5 ? vRwWp.z : vRwWp.x;
			bool rwSmall = vRwWin > 1.5;
			vec2 rwC = rwSmall ? vec2( rwAlong / 4.0, ( vRwWp.y - 0.2 ) / 3.0 ) : vec2( rwAlong / 3.1, ( vRwWp.y - 0.8 ) / 3.4 );
			vec2 rwF = fract( rwC );
			rwWin = rwSmall
				? step( 0.3, rwF.x ) * step( rwF.x, 0.7 ) * step( 0.32, rwF.y ) * step( rwF.y, 0.78 )
				: step( 0.18, rwF.x ) * step( rwF.x, 0.82 ) * step( 0.28, rwF.y ) * step( rwF.y, 0.86 ) * step( 1.0, rwC.y );
			float rwH = fract( sin( dot( floor( rwC ) + floor( vRwWp.xz * 0.05 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
			// Far off the pattern turns into its average (no shimmer).
			float rwFade = smoothstep( 450.0, 1100.0, length( vRwWp - cameraPosition ) );
			rwLit = mix( rwWin * step( rwSmall ? 0.7 : 0.6, rwH ), 0.16, rwFade );
			rwWin = mix( rwWin, rwSmall ? 0.2 : 0.45, rwFade );
			// What light is on in the room, relative to the warm emissive
			// (0xffd2a0): tungsten, sodium amber, cool LED white, plain
			// white, television blue, and a few rooms lit in color. Each
			// block of the city leans its own way (offices cooler).
			vec2 rwCell = floor( rwC ) + floor( vRwWp.xz * 0.05 );
			float rwBl = rwgHash( floor( vRwWp.xz * 0.05 ) + vec2( 3.0, 71.0 ) );
			float rwT = fract( rwgHash( rwCell + vec2( 17.0, 3.0 ) ) + rwBl * 0.45 );
			float rwQ = rwgHash( rwCell + vec2( 41.0, 9.0 ) );
			vec3 rwHue = 0.62 * ( rwQ < 0.3 ? vec3( 1.25, 0.32, 2.7 ) : rwQ < 0.55 ? vec3( 0.2, 1.65, 3.0 ) : rwQ < 0.8 ? vec3( 0.62, 0.5, 3.8 ) : vec3( 1.35, 0.5, 0.75 ) );
			rwTint = rwT < 0.3 ? vec3( 1.0 ) : rwT < 0.45 ? vec3( 1.15, 0.86, 0.5 ) : rwT < 0.68 ? vec3( 0.72, 1.32, 2.8 ) : rwT < 0.84 ? vec3( 0.95, 1.4, 2.3 ) : rwT < 0.92 ? vec3( 0.32, 0.9, 3.0 ) : rwHue;
			// Room light: the ceiling lamp brighter at the top, the
			// furniture darker at the sill; some rooms behind blinds.
			float rwR = mix( 0.62, 1.18, smoothstep( 0.3, 0.84, rwF.y ) );
			rwR *= rwQ > 0.82 ? 0.72 + 0.28 * step( 0.45, fract( rwF.y * 7.0 ) ) : 1.0;
			rwR *= 0.55 + 0.75 * rwgHash( rwCell + vec2( 29.0, 53.0 ) );
			rwTint = mix( rwTint * rwR, vec3( 0.95, 1.05, 1.3 ), rwFade );
			// A darker shop or lobby band at street level.
			if ( !rwSmall ) diffuseColor.rgb *= mix( 0.78, 1.0, step( 4.0, vRwWp.y ) );
		}
		diffuseColor.rgb *= 1.0 - 0.3 * rwWin;
		rwFarLit = rwLit * rwTint;
	}`;

// Grass and open land: slow patches of lusher and drier, yellower grass
// over tens of meters (the texture only varies within its 10 m repeat).
const GRASS_COLOR = `
	if ( uRwFx.y > 0.5 ) {
		vec2 rwG = vRwWp.xz;
		float rwA = sin( rwG.x * 0.043 + sin( rwG.y * 0.031 ) * 2.0 ) * sin( rwG.y * 0.037 - rwG.x * 0.011 );
		float rwB = sin( rwG.x * 0.13 + rwG.y * 0.09 ) * sin( rwG.y * 0.15 - 1.3 );
		float rwC = sin( rwG.x * 0.71 + sin( rwG.y * 0.53 ) * 1.6 ) * sin( rwG.y * 0.67 + sin( rwG.x * 0.47 ) * 1.3 );
		float rwDry = smoothstep( 0.15, 0.85, rwA * 0.7 + rwB * 0.3 );
		float rwLush = smoothstep( 0.25, 0.85, - rwA * 0.75 + rwC * 0.25 );
		diffuseColor.rgb *= ( 0.82 + 0.24 * rwB ) * ( 1.0 + 0.1 * rwC );
		diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 1.2, 1.05, 0.6 ), rwDry * 0.95 );
		diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.7, 0.85, 0.8 ), rwLush * 0.85 );
		// (0.46.2) A little less saturated: Miami turf, not a lime carpet from the air.
		// (2026-12-20, D's reference videos) Less again, a touch deeper.
		diffuseColor.rgb = mix( vec3( dot( diffuseColor.rgb, vec3( 0.3, 0.59, 0.11 ) ) ), diffuseColor.rgb, 0.8 ) * vec3( 0.62, 0.68, 0.6 );
		// Mow stripes (plan 4.2: a lawn read as one flat green field): soft light and dark
		// bands 3 m wide, slanted to the street grid, faded where the grass runs dry.
		float rwS = smoothstep( 0.3, 0.7, abs( fract( ( rwG.x * 0.92 + rwG.y * 0.39 ) / 6.0 ) * 2.0 - 1.0 ) );
		// (2026-12-20) Faint: strong bands read as a sports field, not a park.
		diffuseColor.rgb *= 1.0 + ( rwS - 0.5 ) * 0.14 * ( 1.0 - 0.6 * rwDry );
	}`;

// Ground detail (uRwGround, per material; docs in makeMaterials): world
// space variation over the tiled pictures, so a street or a beach never
// shows its 5 to 10 m repeat. Asphalt: slow tone drift, a second rotated
// read of its grain, repair patches with dark seams and fields of
// (The cell cracks of worn fields went on 2026-12-28: they read as cobblestone.)
// Paving: every slab its own tone, some stained. Sand: drift, a second
// grain, low dune swells, a darker wet band, glossy swash and a foam line
// at the water's edge. Paint: grime and wear in world space. Grass: a
// second rotated read so the 10 m repeat does not show.
const GROUND_COLOR = `
	float rwSandWet = 0.0;
	if ( uRwGround > 0.5 ) {
		vec2 rwW = vRwWp.xz;
		float rwDist = length( vRwWp - cameraPosition );
		float rwNear = 1.0 - smoothstep( 35.0, 90.0, rwDist );
		float rwDet = uRwDetail;
		#ifdef USE_MAP
		// A second read of the picture, rotated and scaled, against the
		// picture's mean (its last mip level).
		float rwGrain = 1.0;
		if ( rwDet > 0.5 && ( uRwGround < 1.5 || ( uRwGround > 2.5 && uRwGround < 3.5 ) || uRwGround > 4.5 ) ) {
			vec2 rwUv2 = mat2( 0.8, -0.6, 0.6, 0.8 ) * vMapUv * 0.37 + vec2( 0.31, 0.17 );
			float rwL2 = dot( texture2D( map, rwUv2 ).rgb, vec3( 0.333 ) );
			float rwLm = dot( texture2D( map, vMapUv, 12.0 ).rgb, vec3( 0.333 ) );
			rwGrain = mix( 1.0, rwL2 / max( rwLm, 0.05 ), 0.55 );
		}
		#else
		float rwGrain = 1.0;
		#endif
		if ( uRwGround < 1.5 ) {
			// Asphalt.
			float rwM = ( rwgNoise( rwW * 0.035 ) - 0.5 ) * 0.2 + ( rwgNoise( rwW * 0.17 + 7.3 ) - 0.5 ) * 0.1;
			diffuseColor.rgb *= ( 1.0 + rwM ) * vec3( 1.0 + rwM * 0.12, 1.0, 1.0 - rwM * 0.12 ) * rwGrain;
			// (2026-12-21, D's noon samples) Sealed cracks: meandering tar
			// lines (one noise's contour), on every tier, near by.
			if ( rwDist < 80.0 ) {
				float rwTn = rwgNoise( rwW * 0.065 + 11.0 );
				float rwTw = max( fwidth( rwTn ), 1e-4 );
				float rwTar = 1.0 - smoothstep( rwTw * 0.6, rwTw * 1.8, abs( rwTn - 0.5 ) );
				rwTar *= smoothstep( 0.34, 0.5, rwgNoise( rwW * 0.021 + 5.0 ) ) * ( 1.0 - smoothstep( 45.0, 80.0, rwDist ) );
				diffuseColor.rgb *= 1.0 - 0.6 * rwTar;
			}
			if ( rwDist < 140.0 ) {
				float rwFade = 1.0 - smoothstep( 70.0, 140.0, rwDist );
				// Repair patches: one cell in five, a rectangle of fresher or older
				// asphalt (every tier since 2026-12-21: cheap, and seen from the chase camera).
				vec2 rwC = floor( rwW / 11.0 );
				vec2 rwH = rwgHash2( rwC + 17.0 );
				if ( rwH.x > 0.78 ) {
					vec2 rwHs = vec2( 1.0 + 2.6 * rwH.y, 0.9 + 1.8 * fract( rwH.y * 7.3 ) );
					vec2 rwCtr = ( rwC + 0.5 ) * 11.0 + ( rwgHash2( rwC + 3.0 ) - 0.5 ) * ( 11.0 - 2.0 * rwHs - 0.5 );
					vec2 rwQ = abs( rwW - rwCtr ) - rwHs;
					float rwSd = max( rwQ.x, rwQ.y );
					float rwAa = max( fwidth( rwSd ), 0.004 );
					float rwIn = 1.0 - smoothstep( -rwAa, rwAa, rwSd );
					float rwTone = rwH.x > 0.9 ? 0.8 : 1.1;
					diffuseColor.rgb *= mix( 1.0, rwTone * ( 0.96 + 0.08 * rwgNoise( rwW * 2.3 ) ), rwIn * rwFade );
					float rwSeam = 1.0 - smoothstep( 0.02, 0.02 + rwAa * 1.5, abs( rwSd ) );
					diffuseColor.rgb *= 1.0 - 0.35 * rwSeam * rwFade;
				}
			}
		} else if ( uRwGround < 2.5 ) {
			// Paving: a tone per slab (the picture's 4 by 4 slabs), a few stained.
			#ifdef USE_MAP
			vec2 rwS = floor( vMapUv * 4.0 + 0.002 );
			vec2 rwH = rwgHash2( rwS + 5.0 );
			float rwK = 0.9 + 0.16 * rwH.x;
			diffuseColor.rgb *= rwK * mix( vec3( 1.035, 1.0, 0.955 ), vec3( 0.97, 1.0, 1.035 ), rwH.y );
			if ( rwH.y > 0.86 && rwDet > 0.5 ) diffuseColor.rgb *= 1.0 - 0.16 * smoothstep( 0.4, 0.8, rwgNoise( rwW * 1.7 + rwS ) );
			#endif
			diffuseColor.rgb *= 1.0 + ( rwgNoise( rwW * 0.09 ) - 0.5 ) * 0.14;
			// Rain-soaked paving goes darker (more in the joints' dips).
			diffuseColor.rgb *= 1.0 - uRwRain.y * ( 0.3 + 0.12 * rwgNoise( rwW * 0.7 ) );
		} else if ( uRwGround < 3.5 ) {
			// Sand.
			float rwM = ( rwgNoise( rwW * 0.04 ) - 0.5 ) * 0.12 + ( rwgNoise( rwW * 0.21 + 3.1 ) - 0.5 ) * 0.06;
			float rwSwell = sin( dot( rwW, vec2( 0.42, 0.91 ) ) * 1.6 + rwgNoise( rwW * 0.15 ) * 5.0 );
			diffuseColor.rgb *= ( 1.0 + rwM + 0.035 * rwSwell * rwNear ) * vec3( 1.0 + rwM * 0.25, 1.0, 1.0 - rwM * 0.3 ) * rwGrain;
			// The water's edge: wet sand from the shore window, and on the
			// slope into the sea (below the land at -0.06) from the height.
			float rwShoreWet = 0.0;
			float rwSdist = -99.0;
			if ( uShoreOn > 0.5 ) {
				vec2 rwSu = ( rwW - uShoreOrg ) / ${glslFloat(SHORE_SPAN)};
				vec2 rwE = min( rwSu, 1.0 - rwSu );
				float rwIn = smoothstep( 0.01, 0.1, min( rwE.x, rwE.y ) );
				rwSdist = texture2D( uShore, rwSu ).r * ${glslFloat(SHORE_RANGE)} - ${glslFloat(SHORE_NEG)};
				// The drawn beach ends about 2.5 m inside the shore line; the
				// wet band runs 3 to 5 m up from there, damp sand beyond.
				float rwEdge = -6.0 + 2.4 * ( rwgNoise( rwW * 0.11 ) - 0.5 ) + 0.6 * ( rwgNoise( rwW * 0.6 ) - 0.5 );
				rwShoreWet = ( smoothstep( rwEdge - 0.35, rwEdge + 0.35, rwSdist ) * 0.85 + smoothstep( rwEdge - 5.0, rwEdge, rwSdist ) * 0.15 ) * rwIn;
			}
			float rwY = vRwWp.y;
			float rwSlope = 1.0 - smoothstep( -0.16, -0.08, rwY );
			// The swash: the last of each wave runs up the slope and back.
			float rwPh = uRwTime * 0.55 + rwW.x * 0.045 + rwW.y * 0.06 + rwgNoise( rwW * 0.08 ) * 3.0;
			float rwRun = -0.4 + 0.1 * sin( rwPh ) + 0.04 * sin( rwPh * 2.3 + 1.7 );
			float rwFoam = ( 1.0 - smoothstep( 0.01, 0.07, abs( rwY - rwRun ) ) ) * rwSlope;
			float rwSheet = smoothstep( 0.02, -0.03, rwY - rwRun ) * rwSlope;
			float rwFn = rwgNoise( rwW * vec2( 1.9, 1.6 ) + uRwTime * 0.3 );
			rwFoam *= 0.15 + 0.85 * rwFn * rwFn;
			rwSandWet = max( max( rwShoreWet, rwSlope ), rwSheet );
			// Rain darkens the whole beach, in blotches as it soaks in.
			rwSandWet = max( rwSandWet, uRwRain.y * ( 0.55 + 0.25 * rwgNoise( rwW * 0.3 ) ) );
			diffuseColor.rgb *= mix( vec3( 1.0 ), vec3( 0.6, 0.55, 0.47 ), rwSandWet );
			diffuseColor.rgb = mix( diffuseColor.rgb, diffuseColor.rgb * vec3( 0.86, 0.95, 0.98 ), rwSheet * 0.6 );
			diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.9, 0.93, 0.92 ), clamp( rwFoam, 0.0, 0.9 ) );
		} else if ( uRwGround < 4.5 ) {
			// Road paint: grime, and wear where tires run.
			float rwG = rwgNoise( rwW * 0.6 ) * 0.6 + rwgNoise( rwW * 3.1 ) * 0.4;
			diffuseColor.rgb *= 0.8 + 0.2 * smoothstep( 0.2, 0.75, rwG ) * ( 0.9 + 0.1 * rwgNoise( rwW * 0.05 ) );
			diffuseColor.rgb *= 1.0 - 0.25 * uRwRain.y;
		} else {
			// Grass: the second read only (the patches are GRASS_COLOR's).
			diffuseColor.rgb *= rwGrain * ( 1.0 - 0.18 * uRwRain.y );
		}
	}`;

// Facade wear: darker where walls meet the ground, a faint lift toward the
// top of tall buildings, a dirtier band near the sidewalk, rain streaks
// from each floor line in a few columns (fading out with distance) and a
// slow patchy tone change over the wall.
const FACADE_COLOR = `
	if ( uRwFx.z > 0.5 ) {
		float rwY = vRwWp.y;
		diffuseColor.rgb *= mix( 0.58, 1.0, smoothstep( 0.0, 1.8, rwY ) ) * mix( 0.93, 1.05, smoothstep( 3.0, 60.0, rwY ) );
		float rwAlong = vRwWp.x + vRwWp.z;
		float rwCol = fract( sin( floor( rwAlong * 1.35 ) * 91.17 ) * 4375.85 );
		float rwRun = 1.0 - fract( rwY / 3.4 + rwCol * 0.5 );
		float rwFar = 1.0 - smoothstep( 60.0, 150.0, length( vRwWp - cameraPosition ) );
		float rwStreak = step( 0.6, rwCol ) * rwRun * rwRun * 0.2 * rwFar;
		float rwPatch = sin( rwAlong * 0.21 + rwY * 0.13 ) * sin( rwAlong * 0.067 - rwY * 0.05 + 1.7 );
		diffuseColor.rgb *= ( 1.0 - rwStreak ) * ( 1.0 + 0.06 * rwPatch ) * mix( 0.84, 1.0, smoothstep( 0.4, 3.2, rwY ) );
		#ifndef USE_MAP
		// Untextured walls (the street fronts): a stucco grain near by.
		float rwGr = rwgNoise( vec2( rwAlong, rwY ) * 2.3 ) * 0.6 + rwgNoise( vec2( rwAlong, rwY ) * 7.9 + 3.1 ) * 0.4;
		diffuseColor.rgb *= 1.0 + ( rwGr - 0.5 ) * 0.12 * rwFar;
		#endif
	}`;

// Wet roads: in the rain the asphalt goes dark and glossy, with standing
// water where the puddle mask (the roughness map's green) says so. Other
// materials read their roughness map as three.js does.
const WET_ROUGHNESS = `
	float roughnessFactor = roughness * ( 1.0 - 0.4 * rwSandWet );
	float rwPuddle = 0.0;
	float rwPool = 0.0;
	#ifdef USE_ROUGHNESSMAP
	if ( uRwWetOn > 0.5 ) {
		rwPuddle = texture2D( roughnessMap, vRoughnessMapUv ).g;
		// After rain: standing water in the road's dips, broad shallow
		// pools in world space over the picture's small puddles.
		if ( uRwRain.y > 0.01 ) {
			float rwPn = rwgNoise( vRwWp.xz * 0.11 + 13.0 ) * 0.7 + rwgNoise( vRwWp.xz * 0.43 + 5.0 ) * 0.3;
			rwPool = smoothstep( 0.6, 0.66, rwPn ) * smoothstep( 0.05, 0.6, uRwRain.y );
			rwPuddle = min( rwPuddle, 1.0 - rwPool );
		}
		roughnessFactor *= mix( 1.0, mix( 0.62, 0.1, 1.0 - rwPuddle ), uWet );
		roughnessFactor *= 1.0 - 0.7 * rwPool;
		diffuseColor.rgb *= mix( 1.0, mix( 0.62, 0.4, 1.0 - rwPuddle ), uWet ) * ( 1.0 - 0.35 * rwPool );
	} else {
		vec4 texelRoughness = texture2D( roughnessMap, vRoughnessMapUv );
		roughnessFactor *= texelRoughness.g;
		// Rain-soaked paving and sand: glossy (the white map: roughness 1).
		if ( uRwGround > 1.5 && uRwGround < 3.5 ) roughnessFactor *= 1.0 - 0.55 * uRwRain.y;
	}
	#else
	// No puddle map (the Low setting draws the ground without it): the
	// road goes evenly dark and glossy.
	if ( uRwWetOn > 0.5 ) {
		roughnessFactor *= mix( 1.0, 0.4, uWet );
		diffuseColor.rgb *= mix( 1.0, 0.52, uWet );
	}
	#endif`;

const WET_NORMAL = `
	#include <normal_fragment_maps>
	#ifdef USE_ROUGHNESSMAP
	if ( uRwWetOn > 0.5 ) normal = normalize( mix( normal, nonPerturbedNormal, uWet * ( 1.0 - rwPuddle ) * 0.9 ) );
	// Falling rain rings the wet ground near the camera (Normal and High).
	if ( uRwRain.x > 0.05 && uRwGround > 0.5 && uRwGround < 2.5 && uRwDetail > 0.5 ) {
		float rwRd = length( vRwWp - cameraPosition );
		if ( rwRd < 32.0 ) {
			float rwRk = uRwRain.x * ( 1.0 - smoothstep( 14.0, 32.0, rwRd ) ) * ( 0.35 + 0.65 * ( 1.0 - rwPuddle ) );
			vec3 rwR = rwRipple( vRwWp.xz, uRwTime ) + rwRipple( vRwWp.xz * 1.37 + 3.1, uRwTime * 1.1 + 0.5 );
			normal = normalize( normal + ( viewMatrix * vec4( rwR.x, 0.0, rwR.y, 0.0 ) ).xyz * ( 0.45 * rwRk ) );
			diffuseColor.rgb += vec3( 0.05, 0.055, 0.06 ) * rwR.z * rwRk;
		}
	}
	#endif`;

// Curtain-wall glass (rwGlass, FAR_COLOR): the sky and the skyline in
// the reflection map seen sharp in the panes (the flat wall's own
// normal, a little of the pane normals so each pane bends it), stronger
// at a glancing view and up high where more open sky is seen, tinted by
// the glass; the panes' own color dims under it. A pane is where the
// facade picture is smooth (roughness under 0.2: not mullions or
// spandrels). One more environment read, glass only.
const GLASS_LIGHT = `
#ifdef USE_ENVMAP
if ( rwGlass > 0.0 ) {
	float rwPane = uRwGround < -0.5 ? 1.0 - smoothstep( 0.1, 0.3, roughnessFactor ) : rwGlass;
	if ( rwPane > 0.001 ) {
	float rwNdv = saturate( dot( nonPerturbedNormal, geometryViewDir ) );
	float rwFr = ( 0.3 + 0.7 * pow( 1.0 - rwNdv, 3.0 ) ) * mix( 0.8, 1.2, smoothstep( 10.0, 170.0, vRwWp.y ) );
	vec3 rwRef = getIBLRadiance( geometryViewDir, normalize( mix( nonPerturbedNormal, normal, 0.3 ) ), 0.03 );
	vec3 rwG = diffuseColor.rgb / max( max( diffuseColor.r, diffuseColor.g ), max( diffuseColor.b, 0.04 ) );
	reflectedLight.indirectSpecular += rwRef * mix( vec3( 1.0 ), rwG, 0.5 ) * ( rwFr * rwPane * uRwGlassK );
	float rwDim = 1.0 - 0.45 * rwPane;
	reflectedLight.directDiffuse *= rwDim;
	reflectedLight.indirectDiffuse *= rwDim;
	}
}
#endif
`;

// Street lamp light, baked into one map over the city (nightlights.js),
// car lamps and the police searchlight.
const LAMP_LIGHT = `
#include <lights_fragment_end>
if ( uRwFx.w > 0.5 ) {
	vec2 rwLu = ( vRwWp.xz - uLampBox.xy ) * uLampBox.zw;
	vec3 rwLl = texture2D( uLampMap, rwLu ).rgb;
	rwLl *= rwLl;
	// Strongest on the ground, fading up a wall.
	float rwHk = exp( - max( vRwWp.y, 0.0 ) * 0.3 );
	vec3 rwL = rwLl * ( uLampK * rwHk );
	// Car lamps: a widening cone ahead of each car, red glow behind.
	vec3 rwCarL = vec3( 0.0 );
	for ( int i = 0; i < RW_CARS; i ++ ) {
		if ( float( i ) >= uCarN ) break;
		vec4 a = uCarA[ i ], b = uCarB[ i ];
		vec2 d = vRwWp.xz - a.xy;
		float along = dot( d, a.zw ) - b.z;
		float across = abs( a.z * d.y - a.w * d.x );
		float up = max( vRwWp.y - 0.6, 0.0 );
		if ( along > 0.0 ) {
			float w = 0.7 + along * 0.36;
			float c = 1.0 - smoothstep( w * 0.55, w, across );
			float t = clamp( along / 46.0, 0.0, 1.0 );
			// A hot spot where the low beams meet the road, then a long throw.
			float hot = 1.0 + 0.6 * exp( - ( along - 9.0 ) * ( along - 9.0 ) * 0.025 );
			c *= smoothstep( 0.0, 1.5, along ) * ( 1.0 - t ) * ( 1.0 - t ) * 6.5 * hot / ( 1.0 + along * 0.1 );
			rwCarL += vec3( 1.0, 0.95, 0.86 ) * ( c * b.x * exp( - up * 0.35 ) );
		} else {
			float r = length( vec2( along + 2.0 * b.z + 0.9, across * 0.8 ) );
			rwCarL += vec3( 1.0, 0.06, 0.03 ) * ( b.y * exp( - r * r * 0.4 ) * exp( - up * 1.5 ) );
		}
	}
	// A queue of cars does not stack its beams into daylight.
	rwL += min( rwCarL, vec3( 3.5 ) ) + max( rwCarL - 3.5, 0.0 ) * 0.3;
	// Police searchlight: a narrow cone from the heli's lamp (apex
	// uSpotA.xyz, strength uSpotA.w; unit direction uSpotB.xyz, half-angle
	// tangent uSpotB.w). A bright core with a soft rim.
	if ( uSpotA.w > 0.0 ) {
		vec3 sd = vRwWp - uSpotA.xyz;
		float s = dot( sd, uSpotB.xyz );
		if ( s > 1.0 ) {
			float rr = length( sd - uSpotB.xyz * s );
			float R = 0.25 + s * uSpotB.w;
			float q = rr / R;
			// The cone widens with distance: the same light over more ground.
			float c = exp( - q * q * 3.0 ) * ( 1.0 - smoothstep( 0.8, 1.2, q ) ) / ( 1.0 + s * s / 4000.0 );
			rwL += vec3( 1.0, 0.95, 0.86 ) * ( c * uSpotA.w );
		}
	}
	// Dark asphalt still shows a pool (its sheen scatters some light back).
	reflectedLight.indirectDiffuse += max( material.diffuseColor, vec3( 0.07, 0.065, 0.06 ) ) * rwL;
	// No second lamp reflection here (D 2026-12-28): a mirrored copy of the
	// lamp map used to be added on asphalt, on top of the wet-road smears
	// that daynight.js already draws for every lamp ('lamp-reflections'),
	// and showed as glowing blobs down the road, by day too. One reflection
	// of a lamp: the smear.
}`;

// Crosswalk strips (world/junctions.js paint kind 2, citymesh.js): u is
// CW_UV plus the distance across the road (m); bars 0.6 m wide every
// 1.2 m, antialiased (the paint has alpha to coverage). No other surface
// has a u that large (the map is at most about 3.3k uv units across).
export const CW_UV = 8192;
const CROSSWALK_BARS = `
	#ifdef USE_MAP
	if ( vMapUv.x > ${CW_UV - 100}.0 ) {
		float rwCw = vMapUv.x - ${CW_UV}.0;
		float rwS = mod( rwCw, 1.2 );
		float rwE = max( fwidth( rwCw ), 1e-4 );
		diffuseColor.a *= smoothstep( 0.0, rwE, rwS ) * ( 1.0 - smoothstep( 0.6 - rwE, 0.6, rwS ) );
	}
	#endif
`;

// Road paint and decals fade out with distance (cityFade): gone by
// uRwFadeFar m from the camera, from 70 % of it on. 0: no fade.
const DETAIL_FADE = `
	if ( uRwFadeFar > 0.0 ) diffuseColor.a *= 1.0 - smoothstep( uRwFadeFar * 0.7, uRwFadeFar, length( vViewPosition ) );
` + CROSSWALK_BARS;

// The patch itself; `extra(shader)` (optional) runs after it.
function compileCity(mat, shader) {
  const ud = mat.userData;
  Object.assign(shader.uniforms, CITY_U);
  const sharp = sharpCode(ud.rwCityKey, SHARP);
  shader.uniforms.uRwFx = ud.rwFx;
  shader.uniforms.uRwWetOn = ud.rwWetOn;
  shader.uniforms.uRwGround = ud.rwGround;
  shader.uniforms.uRwFadeFar = ud.rwFadeFar;
  if (sharp) {
    Object.assign(shader.uniforms, SHARP_U);
    shader.uniforms.uRwSharp = ud.rwSharp;
  }
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>' + VERT_HEAD)
    .replace('#include <project_vertex>', '#include <project_vertex>' + VERT_BODY);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>' + FRAG_HEAD + (sharp ? SHARP_HEAD : ''))
    .replace('#include <color_fragment>', '#include <color_fragment>' + FAR_COLOR + GRASS_COLOR + FACADE_COLOR + GROUND_COLOR + (sharp ? SHARP_COLOR : ''))
    .replace('#include <alphatest_fragment>', DETAIL_FADE + '#include <alphatest_fragment>')
    .replace('#include <roughnessmap_fragment>', WET_ROUGHNESS + (sharp ? SHARP_ROUGH : ''))
    .replace('#include <normal_fragment_maps>', WET_NORMAL + (sharp ? SHARP_NORMAL : ''))
    .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n\tif ( uRwFx.x > 0.5 ) totalEmissiveRadiance *= rwFarLit;')
    .replace('#include <lights_fragment_end>', LAMP_LIGHT + GLASS_LIGHT);
  if (ud.rwCityExtra) ud.rwCityExtra(shader);
}

// Gives a MeshStandardMaterial the city patch (idempotent) and turns on the
// named features: { far, grass, facade, lamp, wet }. `key` adds to the
// program key for a material whose extra patch (cityExtra) changes the code.
export function cityPatch(mat, features = {}) {
  const ud = mat.userData;
  if (!patched.has(mat)) {
    // A clone copies userData as JSON (plain objects) but not the patch:
    // keep its switches, patch it again.
    patched.add(mat);
    const fx = ud.rwFx && ud.rwFx.value;
    ud.rwFx = { value: new THREE.Vector4(fx ? fx.x : 0, fx ? fx.y : 0, fx ? fx.z : 0, fx ? fx.w : 0) };
    ud.rwWetOn = { value: ud.rwWetOn ? ud.rwWetOn.value : 0 };
    ud.rwGround = { value: ud.rwGround ? ud.rwGround.value : 0 };
    ud.rwFadeFar = { value: ud.rwFadeFar ? ud.rwFadeFar.value : 0 };
    ud.rwCityKey = ud.rwCityKey || 'rw-city';
    ud.rwSharp = { value: ud.rwSharp ? ud.rwSharp.value : 0 };
    mat.onBeforeCompile = (shader) => compileCity(mat, shader);
    mat.customProgramCacheKey = () => ud.rwCityKey;
  }
  for (const k in features) cityFeature(mat, k, features[k]);
  return mat;
}

// Turns one feature on or off: a uniform, no recompile.
export function cityFeature(mat, name, on = true) {
  const ud = mat.userData;
  if (!patched.has(mat)) cityPatch(mat);
  if (name === 'wet') ud.rwWetOn.value = on ? 1 : 0;
  else if (name === 'ground') ud.rwGround.value = on ? +on : 0;
  else if (name === 'sharp') ud.rwSharp.value = +on || 0;
  else if (FX[name]) ud.rwFx.value[FX[name]] = on ? 1 : 0;
}

// The distance (m) by which a patched material's pixels have faded out
// (DETAIL_FADE; 0 turns it off). A uniform: no recompile.
export function cityFade(mat, far) {
  if (!patched.has(mat)) cityPatch(mat);
  mat.userData.rwFadeFar.value = far > 0 ? far : 0;
}

export function cityPatched(mat) {
  return patched.has(mat);
}

export function cityHas(mat, name) {
  const ud = mat.userData;
  if (!patched.has(mat)) return false;
  if (name === 'ground') return ud.rwGround.value > 0.5;
  return name === 'wet' ? ud.rwWetOn.value > 0.5 : ud.rwFx.value[FX[name]] > 0.5;
}

// An extra patch run after the city patch (lit windows): its own program
// key, `key` appended to the city's.
export function cityExtra(mat, key, fn) {
  cityPatch(mat);
  const ud = mat.userData;
  // A function in userData: kept out of JSON copies.
  Object.defineProperty(ud, 'rwCityExtra', { value: fn, configurable: true, writable: true, enumerable: false });
  ud.rwCityKey = 'rw-city|' + key;
  mat.needsUpdate = true;
}

// A white 1x1 roughness map: a material with it reads roughness * 1, as
// without one, but has the same maps as the asphalt (one program).
let white = null;
function whiteMap() {
  if (!white) {
    white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.wrapS = white.wrapT = THREE.RepeatWrapping;
    white.needsUpdate = true;
  }
  return white;
}

// The street tiles' materials (citymesh.js makeMaterials, after the lot
// sand clone): the city patch on every lit one, with its features.
export function patchCityMaterials(M) {
  // The shared uniform object stays the same (materials hold it); the
  // weather's own object forwards its value to it.
  if (M.wet && M.wet !== CITY_U.uWet) {
    const shared = CITY_U.uWet;
    shared.value = M.wet.value;
    Object.defineProperty(M.wet, 'value', { get: () => shared.value, set: (v) => { shared.value = v; }, configurable: true, enumerable: true });
  }
  for (const k in M) {
    const m = M[k];
    if (m && m.isMeshStandardMaterial && m !== M.detailMat) cityPatch(m);
  }
  // The see-through detail panels (picket and chain-link fences, sign
  // cut-outs) are alpha-tested: at 20 to 80 m the mipmapped alpha sat round
  // the 0.5 cut and the pales sparkled on and off from frame to frame
  // (0.13.9, scripts/glitch-seq.mjs). Alpha to coverage turns the cut into
  // the MSAA samples' share (the same program count: the material's one
  // program changes, it is shared with no other).
  if (M.detailMat && M.detailMat.alphaTest > 0) M.detailMat.alphaToCoverage = true;
  if (M.asphaltMat) cityFeature(M.asphaltMat, 'wet');
  for (const k of ['grassMat', 'landMat', 'landRimMat']) if (M[k]) cityFeature(M[k], 'grass');
  // Ground detail (GROUND_COLOR): which picture each ground shows.
  const kinds = { asphaltMat: GROUND.asphalt, sidewalkMat: GROUND.paving, groundMat: GROUND.paving, coverMat: GROUND.paving, sandMat: GROUND.sand, lotSandMat: GROUND.sand, paintMat: GROUND.paint, grassMat: GROUND.grass, landMat: GROUND.grass, landRimMat: GROUND.grass };
  for (const k in kinds) if (M[k]) cityFeature(M[k], 'ground', kinds[k]);
  for (const k of ['glass', 'brick', 'office', 'stucco', 'havana', 'siding', 'corrugated', 'roofing', 'shopfront']) if (M[k]) cityFeature(M[k], 'facade');
  // The facade glass is curtain-wall glass (GLASS_LIGHT): ground kind -1.
  // So are the painted facades' window panes (textures.js paneCanvas):
  // their roughness map marks the panes, the walls stay matte.
  for (const k of ['glass', 'brick', 'stucco', 'havana']) if (M[k]) cityFeature(M[k], 'ground', -1);
  // The sharp look: which photograph each surface takes.
  loadSharp();
  const sharp = { asphaltMat: 1, brick: 2, stucco: 2, havana: 2, siding: 2, sidewalkMat: 3, groundMat: 3 };
  for (const k in sharp) if (M[k]) cityFeature(M[k], 'sharp', sharp[k]);
  // Normal-mapped ground: the asphalt's maps.
  for (const k of ['sidewalkMat', 'woodMat', 'groundMat', 'coverMat', 'sandMat', 'lotSandMat']) {
    const m = M[k];
    if (m && m.normalMap && !m.roughnessMap && M.asphaltMat && M.asphaltMat.roughnessMap) m.roughnessMap = whiteMap();
  }
  return M;
}
