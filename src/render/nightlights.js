// Night lighting for the city, all of it faked cheaply (no extra lights):
// - lit windows: the facade shaders pick, per window, whether the room
//   behind is lit and what it looks like (warm room, blinds, cool office,
//   television blue, curtains...) from a seeded hash of the building,
//   the floor and the window, drawing the room from one small shared
//   atlas (makeWindowAtlas). Unlit glass goes dark at night.
// Call patchWindows(materials, atlas) once, before the first draw; then
// set the returned uniforms each frame (night level and game time).
import * as THREE from 'three';
import { CITY_U, CARS as CITY_CARS, cityExtra, cityFeature, cityHas, cityPatched } from './citypatch.js';
import { ATLAS, ATLAS_W, atlasH, paintLayouts } from '../world/facades.js';
import { lampIsLed } from '../core/nightlook.js';

// Per style: x = how many windows are lit (scale), y = 1 for offices
// (whole floors lit together, mostly cool light), 0 for homes and
// hotels (window by window, mostly warm), z = how often a television.
const STYLE = {
  glass: [1.05, 1, 0.02],
  office: [1.0, 1, 0.03],
  brick: [0.95, 0, 0.16],
  stucco: [1.0, 0, 0.14],
  havana: [0.95, 0, 0.16],
};

const HASH = `
float rwHash( vec2 p ) {
	vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
	p3 += dot( p3, p3.yzx + 33.33 );
	return fract( ( p3.x + p3.y ) * p3.z );
}`;

// Replaces the emissive map step of a facade shader. The facade UVs
// count 4 bays and 4 floors per unit; whole-number offsets carry the
// building (v / 64) and the wall (u / 16), see buildings.js.
const WINDOW_FRAG = `
#ifdef USE_EMISSIVEMAP
{
	float rwMask = texture2D( emissiveMap, vEmissiveMapUv ).r;
	vec2 rwG = vEmissiveMapUv * 4.0;
	vec2 rwCell = floor( rwG );
	vec2 rwLoc = rwG - rwCell;
	float rwBld = floor( vEmissiveMapUv.y / 64.0 );
	float rwB = rwHash( vec2( rwBld, 7.7 ) );
	float rwB2 = rwHash( vec2( rwBld, 19.3 ) );
	float rwF = rwHash( vec2( rwCell.y, 3.1 ) );
	float rwW = rwHash( rwCell );
	float rwW2 = rwHash( rwCell + vec2( 0.5, 91.0 ) );
	// Offices light most of a floor or almost none of it; homes window by window.
	// (2026-12-20, D's night reference clip) Busier buildings: 30 to 75 % (was 18 to 62).
	float rwOcc = mix( 0.3, 0.75, rwB ) * uWinStyle.x;
	float rwOn = uWinStyle.y > 0.5
		? ( rwF < rwOcc * 1.25 ? step( rwW, 0.86 ) : step( rwW, 0.05 ) )
		: step( rwW, rwOcc * ( 0.55 + 0.9 * rwF ) );
	// Which room: offices mostly cool (a few warm-lit companies), homes warm.
	float rwV;
	if ( uWinStyle.y > 0.5 ) {
		float warmCo = step( rwB2, 0.3 );
		rwV = rwW2 < 0.55 ? mix( 2.0, 6.0, warmCo ) : rwW2 < 0.8 ? mix( 5.0, 1.0, warmCo ) : rwW2 < 0.92 ? 6.0 : 7.0;
	} else {
		rwV = rwW2 < uWinStyle.z ? 3.0 : rwW2 < 0.36 ? 0.0 : rwW2 < 0.54 ? 1.0 : rwW2 < 0.7 ? 4.0 : rwW2 < 0.8 ? 6.0 : rwW2 < 0.9 ? 7.0 : 5.0;
	}
	vec2 rwTile = vec2( mod( rwV, 4.0 ), floor( rwV / 4.0 ) );
	vec2 rwA = ( rwTile + 0.04 + rwLoc * 0.92 ) / vec2( 4.0, 2.0 );
	vec2 rwDx = dFdx( rwG ) * 0.23, rwDy = dFdy( rwG ) * 0.46;
	vec3 rwRoom = textureGrad( uWinAtlas, rwA, rwDx * vec2( 1.0, 0.5 ), rwDy * vec2( 1.0, 0.5 ) ).rgb;
	float rwK = 0.45 + 0.85 * rwHash( rwCell + vec2( 37.0, 5.0 ) );
	// The light itself: warm tungsten, sodium amber, cool LED white, and a
	// few rooms lit in color (party lights, a fish tank, a gaming room).
	// Homes run warm, offices cool; each building leans its own way.
	float rwT = fract( rwHash( rwCell + vec2( 61.0, 13.0 ) ) + rwB2 * 0.35 );
	float rwC = rwHash( rwCell + vec2( 5.0, 29.0 ) );
	vec3 rwHue = rwC < 0.3 ? vec3( 1.25, 0.32, 0.95 ) : rwC < 0.55 ? vec3( 0.22, 1.05, 1.0 ) : rwC < 0.8 ? vec3( 0.62, 0.38, 1.35 ) : vec3( 1.3, 0.5, 0.36 );
	vec3 rwTint = uWinStyle.y > 0.5
		? ( rwT < 0.07 ? rwHue : rwT < 0.55 ? vec3( 0.8, 0.93, 1.15 ) : rwT < 0.8 ? vec3( 1.0 ) : vec3( 1.12, 0.9, 0.66 ) )
		: ( rwT < 0.38 ? vec3( 1.12, 0.8, 0.5 ) : rwT < 0.58 ? vec3( 1.2, 0.66, 0.3 ) : rwT < 0.76 ? vec3( 1.0, 0.94, 0.86 ) : rwT < 0.9 ? vec3( 0.76, 0.9, 1.18 ) : rwHue );
	rwRoom *= rwTint;
	// A television flickers.
	if ( rwV == 3.0 ) rwK *= 0.75 + 0.35 * sin( uWinTime * 6.3 + rwW * 40.0 ) * sin( uWinTime * 2.9 + rwW2 * 23.0 );
	float rwLit = rwMask * rwOn;
	totalEmissiveRadiance *= rwRoom * rwK * rwLit * 1.1;
	// Unlit glass at night: dark, showing only the sky in it.
	diffuseColor.rgb *= 1.0 - uWinNight * rwMask * mix( 0.72, 0.9, rwOn );
}
#endif`;

// The real window layouts (world/facades.js), painted on one sheet.
function layoutTexture() {
  let h = 4;
  while (h < atlasH()) h *= 2;
  const t = new THREE.DataTexture(paintLayouts(h), ATLAS_W, h, THREE.RGFormat);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

// The wall picture of a facade: plain, or (u from 1024 up, buildings.js
// facadeWalls) glass and wall of the same picture set where the real
// building has them, edges smoothed, an even tone far away. rwSel: where
// the other maps (roughness, normal, lit windows) are read.
const LAYOUT_HEAD = `
vec2 rwSel;
#define vRoughnessMapUv rwSel
#define vMetalnessMapUv rwSel
#define vNormalMapUv rwSel
#define vEmissiveMapUv rwSel
`;
const LAYOUT_MAP = `
#ifdef USE_MAP
	rwSel = vMapUv;
	{
		vec4 rwTex;
		vec2 rwQ = vec2( vMapUv.x - 1024.0, vMapUv.y );
		vec2 rwQx = dFdx( vMapUv ) * 8.0, rwQy = dFdy( vMapUv ) * 8.0;
		if ( rwQ.x > -0.01 && rwQ.x < 1025.0 ) {
			// Meters on the wall; the sheet has ATLAS texels in each.
			vec2 rwM = rwQ * 8.0, rwT = rwM * ${ATLAS.toFixed(1)}, rwSz = vec2( textureSize( uRwLay, 0 ) );
			vec2 rwTx = rwQx * ${ATLAS.toFixed(1)}, rwTy = rwQy * ${ATLAS.toFixed(1)};
			float rwPx = max( length( vec2( rwTx.x, rwTy.x ) ), length( vec2( rwTx.y, rwTy.y ) ) );
			vec2 rwC = textureGrad( uRwLay, rwT / rwSz, rwTx / rwSz, rwTy / rwSz ).rg;
			vec2 rwIn = clamp( ( rwC - 0.5 ) / clamp( rwPx, 0.1, 1.0 ) + 0.5, 0.0, 1.0 );
			float rwCov = mix( rwIn.x * rwIn.y, rwC.x * rwC.y, smoothstep( 0.7, 1.6, rwPx ) );
			vec2 rwPane = rwM / vec2( 1.4, 1.5 );
			// (The clear window of the picture; the whole numbers tell the panes apart at night.)
			vec2 rwGl = ( uRwPane + 4.0 * vec2( floor( rwPane.x ), - floor( rwPane.y ) ) + vec2( 0.21 + 0.58 * fract( rwPane.x ), 0.78 - 0.6 * fract( rwPane.y ) ) ) * 0.25;
			// (Between its windows and floor lines.)
			vec2 rwWl = ( floor( rwM / 3.0 ) + vec2( 0.02 + 0.09 * fract( rwM.x / 3.0 ), 0.14 + 0.7 * fract( - rwM.y / 3.0 ) ) ) * 0.25;
			vec4 rwGlass = textureGrad( map, rwGl, rwQx * vec2( 0.107, 0.1 ), rwQy * vec2( 0.107, 0.1 ) );
			vec4 rwWall = textureGrad( map, rwWl, rwQx * 0.03, rwQy * 0.03 );
			// A light frame round each window.
			float rwEdge = rwCov * ( 1.0 - rwCov ) * 4.0 * ( 1.0 - smoothstep( 0.1, 0.5, rwPx ) );
			rwTex = mix( rwWall, rwGlass, rwCov ) * ( 1.0 + 0.25 * rwEdge );
			rwSel = rwCov > 0.5 ? rwGl : rwWl;
		} else rwTex = texture2D( map, vMapUv );
		diffuseColor *= rwTex;
	}
#endif`;

export function patchWindows(mats, atlas) {
  const lay = { value: layoutTexture() };
  const pane = { value: new THREE.Vector2().fromArray((mats.stucco && mats.stucco.map && mats.stucco.map.userData.clearPane) || [0, 0]) };
  const shared = {
    uWinAtlas: { value: atlas },
    uWinNight: { value: 0 },
    uWinTime: { value: 0 },
  };
  const done = [];
  for (const name of Object.keys(STYLE)) {
    const m = mats[name];
    if (!m || !m.emissiveMap || m.userData.rwWindows) continue;
    m.userData.rwWindows = true;
    const style = { value: new THREE.Vector3().fromArray(STYLE[name]) };
    const win = (shader) => {
      shader.uniforms.uWinAtlas = shared.uWinAtlas;
      shader.uniforms.uWinNight = shared.uWinNight;
      shader.uniforms.uWinTime = shared.uWinTime;
      shader.uniforms.uWinStyle = style;
      shader.uniforms.uRwLay = lay;
      shader.uniforms.uRwPane = pane;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uWinAtlas;\nuniform float uWinNight;\nuniform float uWinTime;\nuniform vec3 uWinStyle;\nuniform highp sampler2D uRwLay;\nuniform vec2 uRwPane;' + HASH)
        .replace('#include <uv_pars_fragment>', '#include <uv_pars_fragment>' + LAYOUT_HEAD)
        .replace('#include <map_fragment>', LAYOUT_MAP)
        .replace('#include <emissivemap_fragment>', WINDOW_FRAG);
    };
    if (cityHas(m, 'facade')) {
      // On top of the city patch (citypatch.js): one program for all five.
      cityExtra(m, 'win', win);
    } else {
      const prev = m.onBeforeCompile;
      m.onBeforeCompile = (shader, renderer) => {
        if (prev) prev.call(m, shader, renderer);
        win(shader);
      };
      // Its own program (the plain facades share 'rw-facade').
      m.customProgramCacheKey = () => 'rw-facade-win';
      m.needsUpdate = true;
    }
    done.push(m);
  }
  return { uniforms: shared, materials: done };
}

// ---- street lamp light, baked ---------------------------------------------
// Every street lamp (and the big floodlights) painted once, seen from
// above, into one light map over the whole city. The ground, curb,
// sidewalk and shopfront shaders read it by world position and add it
// as light on their own color, so each lamp leaves a warm pool that
// takes the color of the asphalt or paving under it, and walls next to
// a lamp catch it near the ground. One texture read per pixel; no
// lights, no extra draws.
export function bakeLampLight(lamps, glows = []) {
  if (typeof document === 'undefined' || !lamps.length) return null;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  const spots = [];
  for (const l of lamps) {
    // (arm: how far the lamp hangs out from its post; a street kit post
    // lamp, world/sbkit.js, has none.)
    const rot = l.rot || 0, h = l.h || 7, arm = l.arm ?? 1.75;
    // (5th: 1 for a cool LED head, 0 sodium; nightlook.js lampIsLed.)
    const x = l.x + Math.cos(rot) * arm, z = l.z + Math.sin(rot) * arm;
    spots.push(x, z, 6 + h * 0.85, 1, lampIsLed(x, z) ? 1 : 0);
  }
  for (const e of glows) if (e.size >= 5 && e.y > 3) spots.push(e.x, e.z, 10 + e.size, 0.8, 0);
  for (let i = 0; i < spots.length; i += 5) {
    x0 = Math.min(x0, spots[i]); x1 = Math.max(x1, spots[i]);
    z0 = Math.min(z0, spots[i + 1]); z1 = Math.max(z1, spots[i + 1]);
  }
  x0 -= 40; z0 -= 40; x1 += 40; z1 += 40;
  // A real map spans km: a finer map keeps the pools round there.
  const S = Math.max(x1 - x0, z1 - z0) > 4000 ? 2048 : 1024, sx = S / (x1 - x0), sz = S / (z1 - z0);
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < spots.length; i += 5) {
    const px = (spots[i] - x0) * sx, pz = (spots[i + 1] - z0) * sz, r = spots[i + 2] * sx, k = spots[i + 3];
    const gr = g.createRadialGradient(px, pz, 0, px, pz, r);
    // Sodium: a hot amber core fading to orange; LED: a whiter, cooler
    // pool with a crisper edge.
    if (spots[i + 4]) {
      gr.addColorStop(0, `rgba(236,244,255,${k})`);
      gr.addColorStop(0.22, `rgba(214,228,250,${0.82 * k})`);
      gr.addColorStop(0.5, `rgba(176,196,232,${0.36 * k})`);
    } else {
      gr.addColorStop(0, `rgba(255,214,160,${k})`);
      gr.addColorStop(0.18, `rgba(255,196,130,${0.8 * k})`);
      gr.addColorStop(0.5, `rgba(240,160,96,${0.38 * k})`);
    }
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.fillRect(px - r, pz - r, 2 * r, 2 * r);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.flipY = false; // canvas row = +z
  tex.generateMipmaps = false;
  tex.minFilter = THREE.LinearFilter;
  return { texture: tex, box: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
}

const LAMP_FRAG = `
#include <lights_fragment_end>
{
	vec2 rwLu = ( vRwLampW.xz - uLampBox.xy ) * uLampBox.zw;
	vec3 rwLl = texture2D( uLampMap, rwLu ).rgb;
	rwLl *= rwLl;
	// Strongest on the ground, fading up a wall.
	float rwHk = exp( - max( vRwLampW.y, 0.0 ) * 0.3 );
	vec3 rwL = rwLl * ( uLampK * rwHk );
	// Car lamps: a widening cone ahead of each car, red glow behind.
	vec3 rwCarL = vec3( 0.0 );
	for ( int i = 0; i < RW_CARS; i ++ ) {
		if ( float( i ) >= uCarN ) break;
		vec4 a = uCarA[ i ], b = uCarB[ i ];
		vec2 d = vRwLampW.xz - a.xy;
		float along = dot( d, a.zw ) - b.z;
		float across = abs( a.z * d.y - a.w * d.x );
		float up = max( vRwLampW.y - 0.6, 0.0 );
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
	// tangent uSpotB.w). A bright core with a soft rim, on the ground and
	// on any wall or roof inside the cone.
	if ( uSpotA.w > 0.0 ) {
		vec3 sd = vRwLampW - uSpotA.xyz;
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
}`;

// Cars whose lamps light the ground (the player's and the nearest).
export const CARS = CITY_CARS;

// Police searchlight pool: the first lit beam among the craft (aircraft
// meshes keep their world cone in userData.spotW). `day` 0..1 dims it in
// sunlight. No allocation.
export function setSpotLight(U, crafts, day, tan) {
  const A = U.uSpotA.value, B = U.uSpotB.value;
  A.w = 0;
  for (let i = 0; i < crafts.length; i++) {
    const v = crafts[i];
    const sw = v.mesh && v.mesh.userData && v.mesh.userData.spotW;
    if (!sw || !sw.on || !v.mesh.visible) continue;
    A.set(sw.x, sw.y, sw.z, sw.k * (6.5 - 5.2 * day));
    B.set(sw.dx, sw.dy, sw.dz, tan);
    return true;
  }
  return false;
}

// Adds the baked lamp light and the car lamps to the given materials.
// Returns the shared uniforms: set uLampK (0 by day) every frame, the
// searchlight uSpotA / uSpotB (setSpotLight), and per car uCarA = (x, z,
// cos heading, sin heading), uCarB = (headlight, tail glow, half length,
// 0) for the first uCarN entries.
const LAMP_KEYS = ['uLampMap', 'uLampBox', 'uLampK', 'uCarN', 'uCarA', 'uCarB', 'uSpotA', 'uSpotB'];
export function patchLampLight(mats, baked) {
  // The uniforms are the city patch's (citypatch.js): its materials only
  // switch the lamp feature on; any other material gets the old patch.
  const U = CITY_U;
  U.uLampMap.value = baked.texture;
  U.uLampBox.value.copy(baked.box);
  for (const m of mats) {
    if (!m || m.userData.rwLamp) continue;
    if (cityPatched(m)) {
      cityFeature(m, 'lamp');
      continue;
    }
    m.userData.rwLamp = true;
    const prev = m.onBeforeCompile;
    const prevKey = m.customProgramCacheKey.call(m);
    m.onBeforeCompile = (shader, renderer) => {
      if (prev) prev.call(m, shader, renderer);
      for (let i = 0; i < LAMP_KEYS.length; i++) shader.uniforms[LAMP_KEYS[i]] = U[LAMP_KEYS[i]];
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vRwLampW;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n\tvRwLampW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n#define RW_CARS ${CARS}\nvarying vec3 vRwLampW;\nuniform sampler2D uLampMap;\nuniform vec4 uLampBox;\nuniform float uLampK;\nuniform float uCarN;\nuniform vec4 uCarA[ RW_CARS ];\nuniform vec4 uCarB[ RW_CARS ];\nuniform vec4 uSpotA;\nuniform vec4 uSpotB;`)
        .replace('#include <lights_fragment_end>', LAMP_FRAG);
    };
    m.customProgramCacheKey = () => prevKey + '|rw-lamp';
    m.needsUpdate = true;
  }
  return U;
}
