// Sun-side haze glow (look pass, owner 2026-12-18): the haze toward the
// sun is lit by it, so at golden hour the far towers on the sun's side
// melt into peach and coral light while the far side stays cool.
// Pure numbers, no three.js. graphics.js adds two uniforms to every
// built-in material that takes fog and folds the glow into the fog color
// in the shader (a dot product and a few multiplies a pixel: no extra
// pass, no draw calls, no per-frame allocation). daynight.js fills HAZE
// once a frame.
//
// HAZE.x, y, z: unit direction toward the sun (world). HAZE.r, g, b: the
// glow color (linear), already scaled by strength; 0 means none.
// A plain object on purpose: three.js shares (does not clone) a uniform
// value that is not a Color, Vector or array, so every material sees the
// same one.
export const HAZE_DIR = { x: 0, y: 1, z: 0 };
export const HAZE_COL = { x: 0, y: 0, z: 0 };

// Glow strength: a touch at midday, strongest with the sun low, none at
// night or under cloud and fog (the haze is then gray, lit from all over).
export const HAZE_DAY = 0.1;
export const HAZE_LOW = 1.05;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Fills HAZE_DIR and HAZE_COL. (sx, sy, sz): the true sun disc direction;
 * (r, g, b): the sun color (linear); night 0..1; clear 0 (overcast or fog)
 * to 1 (clear sky).
 */
export function setHazeGlow(sx, sy, sz, r, g, b, night, clear) {
  const n = Math.hypot(sx, sy, sz) || 1;
  HAZE_DIR.x = sx / n; HAZE_DIR.y = sy / n; HAZE_DIR.z = sz / n;
  const y = HAZE_DIR.y;
  const low = 1 - smooth(0.06, 0.5, y);
  const up = smooth(-0.07, 0.02, y);
  const k = (HAZE_DAY + (HAZE_LOW - HAZE_DAY) * low) * up * (1 - night) * Math.max(0, Math.min(1, clear));
  HAZE_COL.x = r * k; HAZE_COL.y = g * k; HAZE_COL.z = b * k;
}

// GLSL, folded into three.js's fog chunk (graphics.js). vFogDir is the
// camera-to-pixel direction in world axes.
export const HAZE_GLSL_PARS = 'uniform vec3 rwHazeDir;\n\tuniform vec3 rwHazeCol;\n\tvarying vec3 vFogDir;';
export const HAZE_GLSL_COLOR = `vec3 rwFogC = fogColor;
		{
			float rwS = max( dot( vFogDir, rwHazeDir ), 0.0 ) * inversesqrt( max( dot( vFogDir, vFogDir ), 1e-6 ) );
			float rwS2 = rwS * rwS;
			float rwS8 = rwS2 * rwS2; rwS8 *= rwS8;
			vec3 rwLobe = rwHazeCol * ( 0.6 * rwS2 * rwS + 1.1 * rwS8 * rwS8 );
			rwFogC += rwLobe;
			// Light scattered in the nearer air too (before the fog starts).
			gl_FragColor.rgb += rwLobe * smoothstep( 15.0, 260.0, vFogDepth ) * ( 1.0 - fogFactor ) * 1.1;
		}`;
