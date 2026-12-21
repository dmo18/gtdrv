// Building shadows on the Low tier (look pass, owner 2026-12-18). Low
// draws no shadow map, so streets looked flat; here each building's
// contact-shadow frame (meshbuilder.js aoSkirt, in the city's 'aoCast'
// mesh a tile, apart from the props' contact discs in 'ao') is turned by
// the vertex shader into the building's footprint swept along the sun:
// the shadow it casts on the ground. No extra triangles, no per-frame
// JavaScript beyond filling four numbers. The frame's four sides sweep into four
// parallelograms that overlap a little at the corners; a stencil test
// (graphics.js turns it on with the mode) darkens each pixel once, so the
// overlaps and neighbors' shadows never stack.
// Pure numbers, no three.js.

// x, z: ground offset per meter of height (away from the sun); y: 1 when
// the mode is on; w: how much the shadow darkens (0 none).
// A plain object: three.js shares it uncloned with every AO material.
export const CAST = { x: 0, y: 0, z: 0, w: 0 };
// Every AO material made (citymesh.js); graphics.js switches their
// stencil with the mode.
export const CAST_MATS = new Set();

// Longest shadow, in building heights (a lower sun is clamped to this).
export const CAST_MAX_RATIO = 2.6;
// How dark the shade is under a full clear sun (the street keeps its sky light).
export const CAST_DARK = 0.5;
// Below this strength (dawn, dusk, overcast, night) the mode is off and
// the soft contact frames come back.
export const CAST_MIN = 0.08;
// How far a tile's shadows can reach past its own buildings (m): the
// tile meshes' bounds grow by this, so a shadow is not culled with its tile.
export const CAST_REACH = 70;

/**
 * Fills CAST. (lx, ly, lz): direction toward the sun (any length); k 0..1
 * the sun's shadow strength (daynight.js sky.shadow); on: the Low tier
 * outdoors.
 */
export function setCast(lx, ly, lz, k, on) {
  const n = Math.hypot(lx, ly, lz);
  const strength = on && n > 0 ? Math.max(0, Math.min(1, k)) : 0;
  if (!(strength > CAST_MIN)) { CAST.x = 0; CAST.y = 0; CAST.z = 0; CAST.w = 0; return CAST; }
  const y = Math.max(ly / n, 1 / Math.hypot(1, CAST_MAX_RATIO));
  const hx = -lx / n, hz = -lz / n, hl = Math.hypot(hx, hz);
  const r = hl > 1e-6 ? Math.min(CAST_MAX_RATIO, Math.sqrt(Math.max(0, 1 - y * y)) / y) / hl : 0;
  CAST.x = hx * r; CAST.y = 1; CAST.z = hz * r;
  CAST.w = CAST_DARK * strength;
  return CAST;
}

// The AO material's vertex part (citymesh.js makeAoMaterial). A frame
// vertex (normal.y >= 2) goes back to its corner (the outer ring was
// pushed out by w along its side code) and on along the sun by its height.
export const CAST_GLSL_VERT = `
      uniform vec4 uCast;
      varying float vCast;
      vec3 castPos(vec3 p) {
        vCast = 0.0;
        if (uCast.y > 0.5 && normal.y > 1.5) {
          float code = normal.y - 2.0;
          vec2 side = vec2(mod(code, 2.0) > 0.5 ? 1.0 : -1.0, code > 1.5 ? 1.0 : -1.0);
          float outer = normal.x > 0.0 ? 1.0 : 0.0;
          p.xz -= side * normal.z * outer;
          p.xz += vec2(uCast.x, uCast.z) * normal.x;
          vCast = 1.0;
        }
        return p;
      }`;
