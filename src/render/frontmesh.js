// B3 Ocean Drive street fronts: the meshes of world/sbfronts.js. The fronts
// are merged into a few chunks along the street, four meshes a chunk near
// by (walls, night-lit windows, neon, and the neon's glow drawn only after
// dark) and three far off (walls, windows, parapet outlines). No new shader
// program: walls use the city's own plain material, windows and neon the
// same plain glow material type the city's lamps use (vertex colors only;
// the sign letters are stroke quads, not a texture).
import * as THREE from 'three';
import { MeshBuilder } from './meshbuilder.js';
import { emitFront, emitOutline } from '../world/sbfronts.js';
import { emitShopNeon } from '../world/sbkit.js';
import { tierFor, tierName } from '../core/tiers.js';
import { cityPatch, cityPatched } from './citypatch.js';

export const CHUNK = 220; // m of street a chunk
// Per tier (Low, Normal, High): full detail inside NEAR_R, the cheap face to FAR_R, nothing past it.
export const NEAR_R = [110, 170, 240];
export const FAR_R = [260, 400, 520];
const DAY_WIN = [0.15, 0.21, 0.3], NIGHT_WIN = [0.86, 0.84, 0.8];

// Day glass (2026-12-20, D's reference videos: windows read as glass, not
// flat dark panels). By day each window shows the sky it faces: the
// horizon low, the zenith high, the street's gray below, stronger at a
// glancing view, with a pane-to-pane shade so a row never reads as one
// sheet. At night the windows' own lit colors, as before. ALU only: no
// texture, no new draw.
function glassWindows(mat) {
  const G = {
    uGlassDay: { value: 1 },
    uGlassZen: { value: new THREE.Color(0.1, 0.32, 0.75) },
    uGlassHor: { value: new THREE.Color(0.55, 0.72, 0.85) },
  };
  mat.userData.glass = G;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, G);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlWp;\nvarying vec3 vGlN;')
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvGlWp = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;\nvGlN = normalize( mat3( modelMatrix ) * normal );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vGlWp;\nvarying vec3 vGlN;\nuniform float uGlassDay;\nuniform vec3 uGlassZen;\nuniform vec3 uGlassHor;')
      .replace('#include <opaque_fragment>', `if ( uGlassDay > 0.01 ) {
	vec3 glV = normalize( vGlWp - cameraPosition );
	vec3 glN = normalize( vGlN );
	vec3 glR = reflect( glV, glN );
	float glFr = 0.35 + 0.65 * pow( 1.0 - abs( dot( glV, glN ) ), 2.0 );
	vec3 glSky = mix( uGlassHor, uGlassZen, smoothstep( 0.0, 0.7, glR.y ) );
	glSky = mix( vec3( 0.16, 0.16, 0.17 ) + uGlassHor * 0.12, glSky, smoothstep( -0.12, 0.02, glR.y ) );
	float glH = fract( sin( dot( floor( vGlWp.xz * 0.7 ) + floor( vGlWp.y * 0.4 ), vec2( 12.9898, 78.233 ) ) ) * 43758.5453 );
	vec3 glBase = outgoingLight;
	// (2026-12-20, D's reference videos) Shop windows at street level show
	// the shop: a dim room, a lit ceiling, shelves of goods in a few
	// colors, each shop bay its own. Less sky in them, more at a glance.
	if ( vGlWp.y < 3.6 ) {
		vec2 glT = normalize( vec2( - glN.z, glN.x ) + 1e-4 );
		float glA = dot( vGlWp.xz, glT );
		float glBay = floor( glA * 0.25 );
		float glK = fract( sin( glBay * 91.7 + floor( vGlWp.y * 0.2 ) * 7.1 ) * 43758.5453 );
		vec3 glRoom = mix( vec3( 0.018, 0.016, 0.015 ), vec3( 0.04, 0.03, 0.022 ), glK );
		glRoom += vec3( 0.3, 0.24, 0.15 ) * smoothstep( 2.4, 3.4, vGlWp.y ) * ( 0.5 + 0.5 * glK );
		float glShelf = step( 0.72, fract( vGlWp.y * 1.45 ) ) * step( 0.5, vGlWp.y ) * step( vGlWp.y, 2.3 );
		float glItem = fract( sin( floor( glA * 3.3 ) * 12.9 + floor( vGlWp.y * 1.45 ) * 4.7 + glBay ) * 24634.6345 );
		vec3 glGood = mix( vec3( 0.75, 0.3, 0.22 ), vec3( 0.2, 0.55, 0.6 ), glItem );
		glGood = mix( glGood, vec3( 0.85, 0.75, 0.4 ), step( 0.66, glItem ) );
		float glFill = step( 0.35, fract( glItem * 7.3 ) ) * step( 0.5, vGlWp.y ) * step( vGlWp.y, 2.3 ) * ( 1.0 - glShelf ) * ( 1.0 - smoothstep( 25.0, 60.0, length( vGlWp - cameraPosition ) ) );
		glRoom = mix( glRoom, glGood * glGood * ( 0.3 + 0.2 * glK ), glFill * 0.85 );
		glRoom = mix( glRoom, vec3( 0.09, 0.08, 0.07 ), glShelf );
		glBase = mix( outgoingLight, glRoom, uGlassDay );
		glFr = 0.08 + 0.5 * pow( 1.0 - abs( dot( glV, glN ) ), 4.0 );
	}
	vec3 glC = mix( glBase, glSky * ( 0.78 + 0.3 * glH ), glFr );
	outgoingLight = mix( outgoingLight, glC, uGlassDay );
}
#include <opaque_fragment>`);
  };
  mat.customProgramCacheKey = () => 'front-glass';
}

/** The street fronts of `city` (city.fronts) as a group with update(camera, night, quality). */
export function createFrontMesh(city, cityMesh, quality = 1) {
  const fronts = city.fronts || [];
  const shopFaces = city.shopNeon || [];
  const group = new THREE.Group();
  group.name = 'street-fronts';
  const M = cityMesh && cityMesh.userData && cityMesh.userData.materials;
  // The walls: the city's plain material, cloned with the facade wear on
  // (citypatch.js FACADE_COLOR: grime at the foot, streaks under the
  // ledges, sun-faded patches; 2026-12-20, D's reference videos: walls
  // that read as stucco, not flat paint). The clone keeps the plain
  // one's other switches (lamps, wet) each frame, and the same program.
  const plain = M && M.plainMat;
  const bodyMat = plain ? cityPatch(plain.clone(), { facade: true, sharp: 2 }) : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  if (plain) bodyMat.name = 'front-walls';
  const winMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const neonMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  // The tubes' glow bands: the neon material's own program (a second
  // instance for its own brightness), drawn only after dark.
  const glowMat = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  glowMat.name = 'front-neon-glow';
  winMat.name = 'front-windows';
  glassWindows(winMat);
  neonMat.name = 'front-neon';
  const chunks = [];
  const stats = { fronts: fronts.length, chunks: 0, triangles: 0, neonSigns: 0, shopNeon: 0, buildMs: 0, tier: '' };
  let built = '';

  function clear() {
    for (const c of chunks) {
      for (const m of c.meshes) { group.remove(m); m.geometry.dispose(); }
    }
    chunks.length = 0;
  }

  function build(q) {
    const t0 = typeof performance !== 'undefined' ? performance.now() : 0;
    clear();
    built = tierName(q);
    const detail = q < 1 ? 0 : q > 1 ? 2 : 1;
    // The tier's count of lit signs: map names first, then along the street.
    const cap = tierFor(q).litNeonSigns;
    const order = fronts.slice().sort((a, b) => (b.real ? 1 : 0) - (a.real ? 1 : 0) || a.id - b.id);
    const lit = new Set(order.slice(0, cap));
    const by = new Map();
    for (const f of fronts) {
      const k = Math.floor(f.oz / CHUNK);
      if (!by.has(k)) by.set(k, []);
      by.get(k).push(f);
    }
    const near = { body: new MeshBuilder(), win: new MeshBuilder(), neon: new MeshBuilder(), glow: new MeshBuilder() };
    const far = { body: new MeshBuilder(), win: new MeshBuilder(), neon: new MeshBuilder() };
    let tris = 0;
    for (const list of by.values()) {
      for (const b of [near.body, near.win, near.neon, near.glow, far.body, far.win, far.neon]) b.reset();
      let cx = 0, cz = 0;
      for (const f of list) {
        emitFront(f, near, detail, { neon: lit.has(f) });
        emitFront(f, far, detail, { far: true, neon: false });
        // Past the near radius the strip keeps its parapet outlines (Normal and High).
        if (detail > 0) emitOutline(f, far.neon);
        cx += f.ox; cz += f.oz;
      }
      const c = { x: cx / list.length, z: cz / list.length, meshes: [], near: [], far: [], glow: [] };
      const add = (b, mat, set, receive) => {
        const m = b.build(mat);
        if (!m) return;
        m.receiveShadow = receive;
        m.name = 'street-front';
        m.visible = false;
        group.add(m);
        c.meshes.push(m);
        set.push(m);
        tris += b.ni / 3;
      };
      add(near.body, bodyMat, c.near, true);
      add(near.win, winMat, c.near, false);
      add(near.neon, neonMat, c.near, false);
      add(near.glow, glowMat, c.glow, false);
      add(far.body, bodyMat, c.far, true);
      add(far.win, winMat, c.far, false);
      add(far.neon, neonMat, c.far, false);
      chunks.push(c);
    }
    // Lincoln Road's shop neon (world/sbkit.js shopNeon): one mesh in the
    // neon material, shown near by like a chunk.
    const shops = city.shopNeon || [];
    if (shops.length) {
      near.neon.reset();
      let cx = 0, cz = 0, r = 0;
      for (const f of shops) {
        emitShopNeon(f, (ax, ay, az, bx, by, bz, qx, qy, qz, dx, dy, dz, color) => near.neon.quad(ax, ay, az, bx, by, bz, qx, qy, qz, dx, dy, dz, color, f.nx, 0, f.nz));
        cx += f.ox; cz += f.oz;
      }
      cx /= shops.length; cz /= shops.length;
      for (const f of shops) r = Math.max(r, Math.hypot(f.ox - cx, f.oz - cz));
      const c = { x: cx, z: cz, reach: r, meshes: [], near: [], far: [], glow: [] };
      const m = near.neon.build(neonMat);
      if (m) {
        m.name = 'shop-neon';
        m.visible = false;
        group.add(m);
        c.meshes.push(m);
        c.near.push(m);
        tris += near.neon.ni / 3;
        chunks.push(c);
        stats.shopNeon = shops.length;
      }
    }
    for (const b of [near.body, near.win, near.neon, near.glow, far.body, far.win, far.neon]) b.release();
    stats.chunks = chunks.length;
    stats.triangles = tris;
    stats.neonSigns = lit.size;
    stats.tier = built;
    stats.buildMs = (typeof performance !== 'undefined' ? performance.now() : 0) - t0;
  }

  /**
   * Each frame: which chunks show at which detail, and how bright the windows and neon are.
   * drawn: the quality drawn now; after a step down the ranges follow it, nothing is built again.
   */
  function update(camera, night, q, sky, drawn = q) {
    if (!fronts.length && !shopFaces.length) return;
    if (tierName(q) !== built) build(q);
    const ti = drawn < 1 ? 0 : drawn > 1 ? 2 : 1;
    const nr = NEAR_R[ti] + CHUNK / 2, fr = FAR_R[ti] + CHUNK / 2;
    const n = Math.max(0, Math.min(1, night));
    const glowOn = n > 0.05;
    const px = camera.position.x, pz = camera.position.z;
    for (let i = 0; i < chunks.length; i++) {
      const c = chunks[i];
      // (A long chunk, the shop neon of a whole street, counts from its reach.)
      const d = Math.hypot(c.x - px, c.z - pz) - (c.reach || 0);
      const isNear = d < nr, isFar = !isNear && d < fr;
      for (let k = 0; k < c.near.length; k++) c.near[k].visible = isNear;
      for (let k = 0; k < c.far.length; k++) c.far[k].visible = isFar;
      for (let k = 0; k < c.glow.length; k++) c.glow[k].visible = isNear && glowOn;
    }
    winMat.color.setRGB(DAY_WIN[0] + (NIGHT_WIN[0] - DAY_WIN[0]) * n, DAY_WIN[1] + (NIGHT_WIN[1] - DAY_WIN[1]) * n, DAY_WIN[2] + (NIGHT_WIN[2] - DAY_WIN[2]) * n);
    if (plain && cityPatched(plain)) {
      const a = plain.userData, b = bodyMat.userData;
      b.rwFx.value.copy(a.rwFx.value);
      b.rwFx.value.z = 1;
      b.rwWetOn.value = a.rwWetOn.value;
    }
    const G = winMat.userData.glass;
    if (G) {
      G.uGlassDay.value = 1 - n;
      if (sky && sky.zenith) { G.uGlassZen.value.copy(sky.zenith); G.uGlassHor.value.copy(sky.horizon); }
    }
    neonMat.color.setScalar(0.72 + 0.58 * n);
    glowMat.color.setScalar(n);
  }

  if (fronts.length || shopFaces.length) build(quality);
  return { group, update, stats, fronts };
}
