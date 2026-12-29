// Animated sea. A moderately tessellated patch follows the camera in
// snapped steps and is displaced in the vertex shader by the same wave
// table the boat physics uses, so boats sit on the visible waves. A big
// flat far plane sits just below the lowest trough and covers the rest
// of the sea; if the shader path fails it alone still reads as water.
// Also a pooled foam trail for boat wakes.
import * as THREE from 'three';
import { WAVES, waveHeight } from '../entities/boat.js';
import { CellMesh, sortCells } from './boxcull.js';
import { CITY_U, SHORE_SPAN, SHORE_NEG, SHORE_RANGE } from './citypatch.js';

const NEAR_SIZE = 400;
const NEAR_CELLS = 64;
const WAVE_UP = 2; // m: room for the waves over and under the patch's flat cells
const CELL = NEAR_SIZE / NEAR_CELLS;
// The shore map (SHORE_SPAN m a side, citypatch.js) holds distances from
// -SHORE_NEG m (land) to SHORE_RANGE - SHORE_NEG m (sea).
const SHORE_N = 128; // texels per side of the shore map
const SHORE_CELL = SHORE_SPAN / SHORE_N; // meters per texel
// Second channel of the shore map: distance off the shore, 0..OFF_RANGE m
// (water color by depth).
const OFF_RANGE = 320;
const FAR_Y = -0.3; // just under the deepest trough (waves are +-0.24)
// The far plane stands FAR_DROP under the near patch's rim (0.13.9): the
// rim fades down to FAR_Y, and with the far plane at FAR_Y too the last
// meters of the patch, 200 m out, lay on it and fought for depth (a
// flickering square round the camera from a boat or the air).
export const FAR_DROP = 0.1;
export const FAR_PLANE_Y = FAR_Y - FAR_DROP, NEAR_RIM_Y = FAR_Y;

function glslFloat(v) {
  const s = String(+v);
  return /[.e]/.test(s) ? s : s + '.0';
}

// GLSL for the wave height and its gradient, generated from WAVES.
function waveGlsl() {
  let h = '';
  let gx = '';
  let gz = '';
  for (const w of WAVES) {
    const ph = `(${glslFloat(w.kx)} * p.x + ${glslFloat(w.kz)} * p.y + ${glslFloat(w.w)} * t)`;
    h += ` + ${glslFloat(w.a)} * sin${ph}`;
    gx += ` + ${glslFloat(w.a * w.kx)} * cos${ph}`;
    gz += ` + ${glslFloat(w.a * w.kz)} * cos${ph}`;
  }
  return `
uniform float uTime;
uniform vec2 uCenter;
varying float vRwH;
varying vec2 vRwP;
float rwWave(vec2 p, float t) { return 0.0${h}; }
vec2 rwGrad(vec2 p, float t) { return vec2(0.0${gx}, 0.0${gz}); }
// 1 in the middle of the patch, 0 at its rim, so the edge meets the
// flat far plane without a step.
float rwFade(vec2 p) {
  vec2 d = abs(p - uCenter) / ${glslFloat(NEAR_SIZE / 2)};
  float m = max(d.x, d.y);
  return 1.0 - smoothstep(0.65, 0.98, m);
}
`;
}

// Sea color with depth and light: looking steeply down you see into
// the water (deeper, greener); toward a glancing view it turns paler and
// bluer before the sky reflection (the environment map) takes over;
// slow large patches of lighter and darker water. Runs after the normal
// is known; vRwP is the world position on the sea.
const SEA_TONE = `
          {
            vec3 rwV = normalize(vViewPosition);
            float rwNdv = clamp(dot(normal, rwV), 0.0, 1.0);
            vec3 rwDeep = diffuseColor.rgb * vec3(0.72, 0.86, 0.9);
            vec3 rwPale = diffuseColor.rgb * vec3(1.02, 1.08, 1.1);
            diffuseColor.rgb = mix(rwPale, rwDeep, smoothstep(0.15, 0.85, rwNdv));
            float rwBig = sin(vRwP.x * 0.0041 + 1.3) * sin(vRwP.y * 0.0053 - 0.7) + 0.5 * sin((vRwP.x + vRwP.y) * 0.0097);
            diffuseColor.rgb *= 1.0 + 0.08 * rwBig;
          }`;

// Water body color by distance off the shore (the shore map's second
// channel, 0..OFF_RANGE m): clear, sandy turquoise in the shallows, brand
// turquoise over the bar, then ocean blue and deep navy offshore. Outside
// the map's window (far from the camera) it is the offshore blue.
const DEPTH_TONE = `
          {
            vec2 rwDu = (vRwP - uShoreOrg) / ${glslFloat(SHORE_SPAN)};
            vec2 rwDe = min(rwDu, 1.0 - rwDu);
            float rwDin = smoothstep(0.0, 0.12, min(rwDe.x, rwDe.y)) * uShoreOn;
            float rwOff = mix(${glslFloat(OFF_RANGE * 0.62)}, texture2D(uShore, rwDu).g * ${glslFloat(OFF_RANGE)}, rwDin);
            vec3 rwC = mix(vec3(0.06, 0.34, 0.3), vec3(0.008, 0.2, 0.23), smoothstep(1.0, 14.0, rwOff));
            rwC = mix(rwC, vec3(0.004, 0.085, 0.2), smoothstep(32.0, 105.0, rwOff));
            rwC = mix(rwC, vec3(0.002, 0.04, 0.13), smoothstep(130.0, 240.0, rwOff));
            diffuseColor.rgb = rwC;
          }`;

// Shore: a small scrolling distance map (see createShoreMap) gives the
// distance from the shoreline to every point of the sea near the camera.
// Shallow water turns lighter and greener, a bright lapping foam line
// runs along the seawall and the beach.
const SHORE_TONE = `
          {
            vec2 rwSu = (vRwP - uShoreOrg) / ${glslFloat(SHORE_SPAN)};
            // Fades out over the last tenth of the window: a hard cut drew a
            // straight seam across the shallows and the foam far out.
            vec2 rwE = min(rwSu, 1.0 - rwSu);
            float rwIn = smoothstep(0.01, 0.1, min(rwE.x, rwE.y)) * uShoreOn;
            float rwSd = texture2D(uShore, rwSu).r * ${glslFloat(SHORE_RANGE)} - ${glslFloat(SHORE_NEG)};
            float rwN = 0.5 + 0.5 * sin(vRwP.x * 0.8 + uTime * 0.5) * sin(vRwP.y * 1.1 - uTime * 0.3);
            float rwLap = 0.5 + 0.5 * sin(rwSd * 1.5 - uTime * 1.4 + rwN * 2.0);
            float rwFoamL = smoothstep(5.0, 0.0, rwSd) * (0.4 + 0.7 * rwLap) * (0.6 + 0.6 * rwN)
              + smoothstep(1.4, 0.1, rwSd) * 0.8;
            // (Up to the drawn beach, half a land cell inside the shore line:
            // the land hides the rest.)
            rwFoamL *= rwIn * smoothstep(-3.4, -2.6, rwSd);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.97, 0.97), clamp(rwFoamL, 0.0, 0.9));
          }`;

// The near patch (waves, ripples, shore) and the far plane (the same tone,
// no waves) are one program: uRwNear (per material) switches the near
// parts on, so the far plane runs its old code and nothing else.
function makeSeaMaterial(params, uniforms, nearOn) {
  const mat = new THREE.MeshStandardMaterial(params);
  const uNear = { value: nearOn ? 1 : 0 };
  mat.onBeforeCompile = (shader) => {
    try {
      const vs = shader.vertexShader;
      const fs = shader.fragmentShader;
      if (!vs.includes('#include <beginnormal_vertex>') || !vs.includes('#include <begin_vertex>') ||
          !fs.includes('#include <color_fragment>') || !fs.includes('#include <normal_fragment_maps>')) return;
      shader.uniforms.uTime = uniforms.uTime;
      shader.uniforms.uCenter = uniforms.uCenter;
      shader.uniforms.uShore = uniforms.uShore;
      shader.uniforms.uShoreOrg = uniforms.uShoreOrg;
      shader.uniforms.uShoreOn = uniforms.uShoreOn;
      shader.uniforms.uRwNear = uNear;
      shader.uniforms.uRwRain = uniforms.uRwRain || CITY_U.uRwRain;
      shader.vertexShader = 'uniform float uRwNear;\n' + waveGlsl() + vs
        .replace('#include <beginnormal_vertex>', `
          vec2 rwXZ = vec2(0.0);
          float rwF = 0.0;
          vec3 objectNormal;
          if (uRwNear > 0.5) {
            rwXZ = (modelMatrix * vec4(position, 1.0)).xz;
            rwF = rwFade(rwXZ);
            vec2 rwG = rwGrad(rwXZ, uTime) * rwF;
            objectNormal = normalize(vec3(-rwG.x, 1.0, -rwG.y));
          } else {
            objectNormal = vec3(normal);
          }
          #ifdef USE_TANGENT
            vec3 objectTangent = vec3(tangent.xyz);
          #endif`)
        .replace('#include <begin_vertex>', `
          vec3 transformed = vec3(position);
          vRwH = 0.0;
          if (uRwNear > 0.5) {
            float rwRaw = rwWave(rwXZ, uTime);
            vRwH = rwRaw;
            vRwP = rwXZ;
            transformed.y += mix(${glslFloat(FAR_Y)}, rwRaw, rwF);
          }`)
        .replace('#include <project_vertex>', '#include <project_vertex>\n  if (uRwNear < 0.5) vRwP = (modelMatrix * vec4(transformed, 1.0)).xz;');
      shader.fragmentShader = `
uniform float uTime;
uniform sampler2D uShore;
uniform vec2 uShoreOrg;
uniform float uShoreOn;
uniform float uRwNear;
uniform vec4 uRwRain;
varying float vRwH;
varying vec2 vRwP;
float rwVh(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rwVn(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rwVh(i), rwVh(i + vec2(1.0, 0.0)), f.x), mix(rwVh(i + vec2(0.0, 1.0)), rwVh(i + 1.0), f.x), f.y);
}
` + fs.replace('#include <color_fragment>', `
          #include <color_fragment>
          ${DEPTH_TONE}
          if (uRwNear > 0.5) {
            // Darker troughs, lighter crests with a hint of foam, and
            // broad slow patches so the sea is not one flat color.
            float rwT = clamp(vRwH / 0.24 * 0.5 + 0.5, 0.0, 1.0);
            diffuseColor.rgb *= mix(0.8, 1.12, rwT);
            float rwPatch = sin(vRwP.x * 0.013 + sin(vRwP.y * 0.011) * 1.7) * sin(vRwP.y * 0.017 - vRwP.x * 0.004);
            diffuseColor.rgb *= 1.0 + 0.06 * rwPatch;
            float rwFoam = smoothstep(0.19 - 0.05 * uRwRain.x, 0.24 - 0.04 * uRwRain.x, vRwH);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.93, 0.95), rwFoam * (0.35 + 0.3 * uRwRain.x));
          }
          // Under a storm the bright turquoise goes a dull gray-green.
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(0.66, 0.82, 0.76), uRwRain.x * 0.7);`).replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          vec3 rwGlN = normal;
          if (uRwNear > 0.5) {
            // Ripple normals at eight scales (12 m down to 0.6 m) in
            // irregular directions over a slowly warped domain, so no
            // pattern repeats. Each scale fades once it shrinks under about
            // two pixels (fwidth), which stops the far rings from aliasing.
            float rwPx = length(fwidth(vRwP)) + 1e-4;
            // The fine ripples (1 to 3 m) are also gone by 75 m: under a
            // pixel at phone size they alias into rings (0.13.5).
            float rwD = length(vViewPosition);
            float rwK = 1.0 - smoothstep(18.0, 75.0, rwD);
            float t = uTime;
            vec2 q = vRwP + 2.2 * vec2(sin(vRwP.y * 0.047 + t * 0.11), sin(vRwP.x * 0.041 - t * 0.09));
            vec2 g = vec2(0.0);
            vec2 rwDd; float rwF;
            rwDd = vec2(0.94, 0.34); rwF = 0.52; g += rwDd * cos(dot(q, rwDd) * rwF + t * 0.9) * 0.05 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx));
            rwDd = vec2(-0.42, 0.91); rwF = 0.83; g += rwDd * cos(dot(q, rwDd) * rwF + t * 1.15) * 0.04 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx));
            rwDd = vec2(0.6, -0.8); rwF = 1.37; g += rwDd * cos(dot(q, rwDd) * rwF + t * 1.6) * 0.045 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx));
            rwDd = vec2(0.99, 0.12); rwF = 2.11; g += rwDd * cos(dot(q, rwDd) * rwF + t * 2.0) * 0.04 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx)) * rwK;
            rwDd = vec2(-0.85, -0.53); rwF = 3.07; g += rwDd * cos(dot(q, rwDd) * rwF + t * 2.6) * 0.035 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx)) * rwK;
            rwDd = vec2(0.28, 0.96); rwF = 4.63; g += rwDd * cos(dot(q, rwDd) * rwF + t * 3.1) * 0.03 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx)) * rwK;
            rwDd = vec2(0.77, 0.64); rwF = 6.9; g += rwDd * cos(dot(q, rwDd) * rwF + t * 3.9) * 0.025 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx)) * rwK;
            rwDd = vec2(-0.66, 0.75); rwF = 10.3; g += rwDd * cos(dot(q, rwDd) * rwF + t * 4.7) * 0.02 * (1.0 - smoothstep(0.35, 0.8, rwF * rwPx)) * rwK;
            // A squall roughens the sea (steeper chop) and the rain rings
            // it near the camera.
            g *= 1.0 + 0.9 * uRwRain.x;
            if (uRwRain.x > 0.05 && rwD < 40.0) {
              float rwRk = uRwRain.x * (1.0 - smoothstep(16.0, 40.0, rwD));
              for (int k = 0; k < 2; k++) {
                vec2 rwW = vRwP * (k == 0 ? 1.0 : 1.43) + float(k) * 3.7;
                vec2 rwC = floor(rwW / 0.7);
                vec2 rwF = rwW / 0.7 - rwC - 0.5;
                vec2 rwH2 = vec2(rwVh(rwC + 3.0), rwVh(rwC + 19.0));
                vec2 rwDv = rwF - (rwH2 - 0.5) * 0.36;
                float rwR = length(rwDv);
                float rwPh = fract(t * 1.3 + rwH2.x * 5.0 + rwH2.y * 3.0 + float(k) * 0.5);
                float rwX = (rwR - rwPh * 0.48) * 22.0;
                float rwRing = exp(-rwX * rwX) * (1.0 - rwPh) * (1.0 - rwPh);
                g -= rwDv / max(rwR, 1e-3) * rwRing * rwX * 0.35 * rwRk;
              }
            }
            vec3 rwOff = (viewMatrix * vec4(-g.x * 1.35, 0.0, -g.y * 1.35, 0.0)).xyz;
            normal = normalize(normal + rwOff);
            // Sun glitter normal: the ripples plus a smooth, fast-moving
            // value-noise tilt that does not fade with distance (the far
            // sun path breaks into sparkles).
            vec2 rwQ = vRwP * 1.9 + vec2(t * 0.6, -t * 0.45);
            vec2 rwJ = vec2(rwVn(rwQ), rwVn(rwQ + 17.3)) - 0.5;
            rwGlN = normalize(normal + (viewMatrix * vec4(rwJ.x * 0.22, 0.0, rwJ.y * 0.22, 0.0)).xyz);
          }
          ${SEA_TONE}
          if (uRwNear > 0.5) ${SHORE_TONE}`).replace('#include <opaque_fragment>', `
          #if NUM_DIR_LIGHTS > 0
          if (uRwNear > 0.5) {
            // Sun glitter: a sharp twinkling highlight on the jittered
            // ripple normal, in the sun's own color (gold at sunset).
            vec3 rwVd = normalize(vViewPosition);
            float rwS = max(dot(reflect(-rwVd, rwGlN), directionalLights[0].direction), 0.0);
            float rwS2 = max(dot(reflect(-rwVd, normal), directionalLights[0].direction), 0.0);
            float rwSp = pow(rwS, 600.0) * 12.0 + pow(rwS2, 60.0) * 0.25;
            outgoingLight += directionalLights[0].color * rwSp;
          }
          #endif
          #include <opaque_fragment>`);
    } catch {
      // Leave the stock shader: a flat colored plane.
    }
  };
  mat.customProgramCacheKey = () => 'rustwater-sea-v6';
  return mat;
}

// PBR so the sea mirrors the sky (scene.environment) with a Fresnel edge
// and a sun glint; a few small ripples perturb the normal near the camera.
function makeNearMaterial(color, uniforms) {
  return makeSeaMaterial({ color, roughness: 0.16, metalness: 0, envMapIntensity: 1.15 }, uniforms, true);
}

// The far sea: a plain plane with the same tone (no waves).
function makeFarMaterial(color, uniforms) {
  return makeSeaMaterial({ color, roughness: 0.2, metalness: 0, envMapIntensity: 1.1 }, uniforms, false);
}

// A scrolling window (SHORE_SPAN meters) of distance-to-shore round the
// camera, in two textures: one is shown while the other is filled a few
// rows a frame, then they swap. Nothing is allocated after creation.
function createShoreMap(uniforms) {
  const tex = [0, 1].map(() => {
    const t = new THREE.DataTexture(new Uint8Array(SHORE_N * SHORE_N * 2), SHORE_N, SHORE_N, THREE.RGFormat, THREE.UnsignedByteType);
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearFilter;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    t.generateMipmaps = false;
    t.needsUpdate = true;
    return t;
  });
  let shown = 0;
  let fn = null;
  let ox = 0, oz = 0; // origin of the shown map
  let tx = 0, tz = 0, row = -1; // target origin and next row (-1 = idle)
  let have = false;
  uniforms.uShore.value = tex[0];
  function begin(x, z) {
    tx = Math.round((x - SHORE_SPAN / 2) / 16) * 16;
    tz = Math.round((z - SHORE_SPAN / 2) / 16) * 16;
    row = 0;
  }
  function update(camX, camZ, shoreDist) {
    if (shoreDist !== fn) {
      fn = shoreDist;
      have = false;
      uniforms.uShoreOn.value = 0;
      row = -1;
    }
    if (!fn) return;
    if (row < 0 && (!have || Math.abs(camX - (ox + SHORE_SPAN / 2)) > 90 || Math.abs(camZ - (oz + SHORE_SPAN / 2)) > 90)) begin(camX, camZ);
    if (row < 0) return;
    const back = tex[1 - shown];
    const data = back.image.data;
    const end = Math.min(SHORE_N, row + (have ? 16 : 64));
    for (; row < end; row++) {
      const z = tz + (row + 0.5) * SHORE_CELL;
      for (let i = 0; i < SHORE_N; i++) {
        const d = -fn(tx + (i + 0.5) * SHORE_CELL, z);
        const v = (d + SHORE_NEG) / SHORE_RANGE;
        const o = d / OFF_RANGE;
        const at = (row * SHORE_N + i) * 2;
        data[at] = (v < 0 ? 0 : v > 1 ? 255 : v * 255) | 0;
        data[at + 1] = (o < 0 ? 0 : o > 1 ? 255 : o * 255) | 0;
      }
    }
    if (row >= SHORE_N) {
      back.needsUpdate = true;
      shown = 1 - shown;
      ox = tx; oz = tz; have = true; row = -1;
      uniforms.uShore.value = back;
      uniforms.uShoreOrg.value.set(ox, oz);
      uniforms.uShoreOn.value = 1;
    }
  }
  return { update };
}

export function createWater({ size = 9000, color = 0x1f8aa0, shoreDist = null } = {}) {
  const col = new THREE.Color().setHex(color, THREE.SRGBColorSpace);
  const group = new THREE.Group();
  group.name = 'sea';

  const farGeo = new THREE.PlaneGeometry(size, size, 1, 1);
  farGeo.rotateX(-Math.PI / 2);
  // Slightly darker than the near patch average so the hand-off is soft.
  const farCol = col.clone().multiplyScalar(0.92);
  // The shore window is the city's own uniforms (citypatch.js CITY_U): the
  // beach reads it for its wet band and swash (and the sea's clock).
  const uniforms = {
    uTime: { value: 0 }, uCenter: { value: new THREE.Vector2() },
    uShore: CITY_U.uShore, uShoreOrg: CITY_U.uShoreOrg, uShoreOn: CITY_U.uShoreOn,
    uRwRain: CITY_U.uRwRain,
  };
  const far = new THREE.Mesh(farGeo, makeFarMaterial(farCol, uniforms));
  far.position.y = FAR_PLANE_Y;
  far.name = 'sea-far';
  far.renderOrder = -2;
  group.add(far);

  const shore = createShoreMap(uniforms);
  const nearGeo = new THREE.PlaneGeometry(NEAR_SIZE, NEAR_SIZE, NEAR_CELLS, NEAR_CELLS);
  nearGeo.rotateX(-Math.PI / 2);
  if (nearGeo.attributes.uv) nearGeo.deleteAttribute('uv');
  // Generous bounds: the patch moves with the camera and is displaced.
  nearGeo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), NEAR_SIZE * 0.75);
  // Drawn from the first to the last of its 4 by 4 cells in the picture.
  const cellsOf = (index) => {
    const n = index.count, h = NEAR_SIZE / 2, out = new Uint16Array(n);
    const job = sortCells(nearGeo.attributes.position.array, index.array, out, [n], [-h, 0, -h, h, 0, h], () => false);
    const runs = job.next().value;
    index.array.set(out);
    return runs;
  };
  const fineRuns = cellsOf(nearGeo.index);
  let coarseRuns = null;
  const near = new CellMesh(nearGeo, makeNearMaterial(col, uniforms), fineRuns);
  near.moves = true;
  near.grow(1, WAVE_UP);
  near.name = 'sea-near';
  near.renderOrder = -1;
  group.add(near);
  // The Low tier (graphics.js, 120k triangles) draws the patch from every
  // other row and column of points (2,048 triangles in place of 8,192),
  // snapped to the coarse cells so the waves do not swim.
  const fineIndex = nearGeo.index;
  let coarseIndex = null, snap = CELL;
  near.userData.setCoarse = (on) => {
    if (on && !coarseIndex) {
      const n = NEAR_CELLS / 2, row = NEAR_CELLS + 1, idx = new Uint16Array(n * n * 6);
      let k = 0;
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          const a = j * 2 * row + i * 2, b = a + row * 2, c = b + 2, d = a + 2;
          idx[k++] = a; idx[k++] = b; idx[k++] = d;
          idx[k++] = b; idx[k++] = c; idx[k++] = d;
        }
      }
      coarseIndex = new THREE.BufferAttribute(idx, 1);
      coarseRuns = cellsOf(coarseIndex);
      near.runs = coarseRuns;
      near.grow(1, WAVE_UP);
    }
    const want = on ? coarseIndex : fineIndex;
    if (nearGeo.index !== want) {
      nearGeo.setIndex(want);
      near.runs = on ? coarseRuns : fineRuns;
      near.share(0, want.count);
    }
    snap = on ? CELL * 2 : CELL;
  };

  function update(time, cameraPos) {
    uniforms.uTime.value = Number.isFinite(time) ? time : 0;
    CITY_U.uRwTime.value = uniforms.uTime.value;
    if (!cameraPos) return;
    // Snap to whole cells so vertices do not swim across the waves.
    const sx = Math.round(cameraPos.x / snap) * snap;
    const sz = Math.round(cameraPos.z / snap) * snap;
    near.position.set(sx, 0, sz);
    uniforms.uCenter.value.set(sx, sz);
    // The far plane only needs coarse following.
    // The city's shore function: given, or found on the running game.
    let sd = shoreDist;
    if (!sd) {
      const g = typeof globalThis !== 'undefined' ? globalThis.__rw : null;
      if (g && g.city && typeof g.city.shoreDist === 'function') sd = g.city.shoreDist;
    }
    shore.update(cameraPos.x, cameraPos.z, sd);
    const fs = 500;
    far.position.set(Math.round(cameraPos.x / fs) * fs, FAR_PLANE_Y, Math.round(cameraPos.z / fs) * fs);
  }

  return { mesh: group, near, far, update };
}

// ---- foam ----------------------------------------------------------------
// One shader for all boat foam: the wake trail slices and each boat's bow
// sheets / stern wash (boatmesh.js). Both are instanced meshes with the
// same attributes, so they share one program. Normal alpha blending with
// lacy procedural foam (world-space value noise), not additive light, so
// foam reads white on bright turquoise instead of glowing cyan.
//   aF (per vertex): x along -1..1, y across (crests at +-1), z sheet
//   strength (spray sheets only).
//   aW (per instance): x age 0..1, y strength, z seed, w mode (0 wake
//   slice, 1 spray sheet). The instance matrix's [3][3] scales alpha (it
//   is reset to 1 before use), so each boat's spray fades on its own.
const FOAM_VS = /* glsl */`
attribute vec3 aF;
attribute vec4 aW;
varying vec3 vF;
varying vec4 vW;
varying vec2 vP;
varying float vK;
void main() {
  mat4 im = instanceMatrix;
  vK = im[3][3];
  im[3][3] = 1.0;
  vec4 wp = modelMatrix * im * vec4(position, 1.0);
  vP = wp.xz;
  vF = aF;
  vW = aW;
  gl_Position = projectionMatrix * viewMatrix * wp;
}
`;
const FOAM_FS = /* glsl */`
uniform vec3 uTint;
uniform float uTime;
varying vec3 vF;
varying vec4 vW;
varying vec2 vP;
varying float vK;
float fmH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float fmN(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(fmH(i), fmH(i + vec2(1.0, 0.0)), f.x), mix(fmH(i + vec2(0.0, 1.0)), fmH(i + 1.0), f.x), f.y);
}
void main() {
  float age = vW.x;
  vec2 p = vP * 1.4 + vW.z * 13.0 + vec2(uTime * 0.07, -uTime * 0.05);
  float nz = fmN(p) * 0.5 + fmN(p * 2.6 + 3.1) * 0.32 + fmN(p * 6.3 - 1.7) * 0.18;
  float shape;
  if (vW.w < 0.5) {
    float along = 1.0 - smoothstep(0.35, 1.0, abs(vF.x));
    float ay = abs(vF.y);
    float arms = exp(-pow((ay - 0.9) / 0.13, 2.0));
    float core = exp(-pow(vF.y / (0.3 + 0.25 * age), 2.0));
    shape = along * (arms * (0.75 - 0.35 * age) + core * (1.0 - 0.6 * age));
  } else {
    shape = vF.z;
  }
  float f = shape * vW.y * (1.0 - age) * vK;
  // Lace: fresh foam is mostly solid, old foam breaks into threads.
  float lace = smoothstep(0.32 + 0.3 * age, 0.62 + 0.2 * age, nz + f * 0.35);
  float a = clamp(f * (0.3 + 0.9 * lace), 0.0, 0.9);
  if (a < 0.004) discard;
  gl_FragColor = vec4(mix(vec3(0.78, 0.9, 0.92), vec3(1.0), lace) * uTint, a);
}
`;
let foamMat = null;
// The shared foam material (one program). uTint follows the light.
export function foamMaterial() {
  if (!foamMat) {
    foamMat = new THREE.ShaderMaterial({
      uniforms: { uTint: { value: new THREE.Color(1, 1, 1) }, uTime: { value: 0 } },
      vertexShader: FOAM_VS, fragmentShader: FOAM_FS,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    });
    foamMat.name = 'foam';
  }
  return foamMat;
}

// Foam light: scale the foam by the day's light (hemisphere + sun), so it
// does not glow at night. hemi / sun are three.js lights (or null).
export function setFoamLight(hemi, sun, time) {
  const m = foamMaterial();
  const c = m.uniforms.uTint.value;
  let r = 0.35, g = 0.37, b = 0.4;
  if (hemi) {
    r = hemi.color.r * hemi.intensity * 0.45; g = hemi.color.g * hemi.intensity * 0.45; b = hemi.color.b * hemi.intensity * 0.45;
  }
  if (sun) {
    r += sun.color.r * sun.intensity * 0.3; g += sun.color.g * sun.intensity * 0.3; b += sun.color.b * sun.intensity * 0.3;
  }
  // Half desaturated: foam stays white-ish, not orange, at sunset.
  const y = (r + g + b) / 3;
  c.setRGB(Math.min(1, (r + y) / 2), Math.min(1, (g + y) / 2), Math.min(1, (b + y) / 2));
  if (Number.isFinite(time)) m.uniforms.uTime.value = time % 1000;
}

// One wake slice: a flat quad; the shader draws a churned center and two
// foam crests at the rims (the arms of the V). Instances are scaled
// sideways as they age, so consecutive slices fan out into a V wake.
function wakeGeometry(max) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -1.15, 0.5, 0, -1.15, 0.5, 0, 1.15, -0.5, 0, 1.15], 3));
  g.setAttribute('aF', new THREE.Float32BufferAttribute([-1, -1.15, 0, 1, -1.15, 0, 1, 1.15, 0, -1, 1.15, 0], 3));
  g.setIndex([0, 2, 1, 0, 3, 2]);
  const w = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
  w.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('aW', w);
  return g;
}

export function createWakeTrail(scene, max = 160) {
  const geo = wakeGeometry(max);
  const mesh = new THREE.InstancedMesh(geo, foamMaterial(), max);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.frustumCulled = false;
  mesh.renderOrder = 1;
  mesh.name = 'wake';
  const aw = geo.attributes.aW;
  const wd = aw.array;
  if (scene) scene.add(mesh);

  const px = new Float32Array(max), pz = new Float32Array(max), ph = new Float32Array(max);
  const age = new Float32Array(max), life = new Float32Array(max), str = new Float32Array(max);
  for (let i = 0; i < max; i++) age[i] = life[i] = 1;
  let head = 0;
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();

  function emit(x, z, heading, strength = 1) {
    const s = Math.min(1, Math.max(0, +strength || 0));
    if (!(s > 0.01) || !Number.isFinite(x + z + heading)) return;
    const i = head;
    head = (head + 1) % max;
    px[i] = x;
    pz[i] = z;
    ph[i] = heading;
    str[i] = s;
    age[i] = 0;
    life[i] = 2.6 + 4.2 * s;
  }

  function update(dt, time) {
    for (let i = 0; i < max; i++) {
      if (age[i] < life[i]) age[i] += dt;
      const t = age[i] / life[i];
      if (t >= 1) {
        sc.set(0, 0, 0);
        wd[i * 4 + 1] = 0;
      } else {
        wd[i * 4] = t;
        wd[i * 4 + 1] = 0.55 + 0.45 * str[i];
        wd[i * 4 + 2] = (i * 0.618) % 1;
        wd[i * 4 + 3] = 0;
        // Long along the track; the crests run out sideways as it ages
        // (about the Kelvin angle behind a boat moving at full wake).
        sc.set(6 + 3 * t, 1, (1.1 + 14 * t * life[i] * 0.3) * (0.45 + 0.55 * str[i]));
      }
      q.setFromAxisAngle(up, -ph[i]);
      p.set(px[i], waveHeight(px[i], pz[i], time) + 0.06, pz[i]);
      m4.compose(p, q, sc);
      mesh.setMatrixAt(i, m4);
    }
    mesh.instanceMatrix.needsUpdate = true;
    aw.needsUpdate = true;
    foamMaterial().uniforms.uTime.value = Number.isFinite(time) ? time % 1000 : 0;
  }

  update(0, 0);
  return { mesh, emit, update };
}
