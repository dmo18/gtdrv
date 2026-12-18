// The sky reflection map redrawn a little each frame (0.38.1).
//
// Normal and High redraw the sky reflection map (a three.js PMREM) as the
// sky moves: every 0.6 game hours by day, 0.12 at dawn and dusk, and when
// the weather turns. Done at once that is one long frame: D's phone
// report (0.38.0, High) showed one 105 ms "graphics draw", and on the
// software GPU here a redraw takes about 630 ms, two thirds of it the
// first blurred level (GGX, 256 samples a pixel over 6 faces of 128 px).
//
// Here the same passes run in small slices, one slice a frame: the sky
// itself and the sharp level first, then each blurred level face by face,
// the biggest faces in bands of rows (a scissor), so no frame carries more
// than about a twentieth of the work. The passes, uniforms and settings are
// three.js PMREMGenerator's own (_applyPMREM, r187), drawn straight into the
// map in use: the old and new maps differ by a few minutes of sky, so a
// half-updated map for a fraction of a second shows no seam.
//
// envSlicePlan is pure (node tests); createEnvSlicer needs a renderer.

import * as THREE from 'three';

// three.js r187 PMREMGenerator constants (test/envslice.test.js checks them
// against the installed source).
export const PMREM_LOD_MIN = 3;
export const PMREM_GGX_SAMPLES = 256;
export const PMREM_INTEGRATION_SIZE = 16;
export const PMREM_INTEGRATION_LEVELS = 3;

// Relative cost of one pixel of each pass, from the software GPU timings
// (lod 1: 413 ms for 6 x 128 x 128 GGX pixels; lod 3: 71 ms for
// 6 x 32 x 32 integration pixels; lod 0 is a plain copy).
const COPY_COST = 1 / 64, GGX_COST = 1, INTEGRATION_COST = 3;

/**
 * Whether a sky change of dc game hours (redraws due every stepH hours) is a
 * jump in the clock (a new hour set, a save loaded, time skipped) that must
 * be redrawn whole. Sliced, the half-updated map shows the old sky in some
 * cube faces and the new in others: a hard straight seam on the sea along a
 * face edge, out to the horizon (0.58 sea seam).
 */
export function envClockJump(dc, stepH) {
  return dc >= Math.max(1, 4 * stepH);
}

/**
 * The slices of one redraw of a size x size map, in order.
 * Each slice: { source, lod, faces: [face...], y0, y1, cost }.
 * source: draw the sky into the source map first (the first slice only).
 * y0..y1: the rows of the level drawn (all rows unless a face is split).
 * budget: the most cost a slice may carry (a slice holds at least one band).
 */
export function envSlicePlan(size = 256, budget = 8192) {
  const maxLod = Math.log2(size) - PMREM_LOD_MIN;
  const slices = [];
  let cur = null;
  for (let lod = 0; lod <= maxLod; lod++) {
    const s = size >> lod;
    const integ = lod > maxLod - PMREM_INTEGRATION_LEVELS;
    const per = lod === 0 ? COPY_COST : integ ? INTEGRATION_COST : GGX_COST;
    const faceCost = s * s * per;
    const bands = Math.max(1, Math.ceil(faceCost / budget));
    for (let face = 0; face < 6; face++) {
      for (let b = 0; b < bands; b++) {
        const y0 = Math.round((b * s) / bands), y1 = Math.round(((b + 1) * s) / bands);
        const cost = (y1 - y0) * s * per;
        const whole = bands === 1;
        if (cur && whole && cur.lod === lod && cur.y1 - cur.y0 === s && cur.cost + cost <= budget) {
          cur.faces.push(face);
          cur.cost += cost;
          continue;
        }
        cur = { source: slices.length === 0, lod, faces: [face], y0, y1, cost };
        slices.push(cur);
      }
    }
  }
  return slices;
}

/**
 * Redraws `target` (a PMREM made by `pmrem` from `skyScene`) slice by slice.
 * start(target): begin (draws the first slice now). step(): the next slice;
 * true when the map is whole again. cancel(): stop (a full redraw follows).
 * ready(target): whether this generator can redraw that map in slices.
 */
export function createEnvSlicer(renderer, pmrem, skyScene, near = 0.1, far = 20) {
  const clear = new THREE.Color();
  let plan = null, planSize = 0, srcCam = null;
  let target = null, next = 0;

  function ready(t) {
    return !!(t && pmrem && pmrem._ggxMaterial && pmrem._integrationMaterial && pmrem._boxMesh && pmrem._cubeCamera &&
      pmrem._cubeSize === t.width && t.texture.mipmaps.length === Math.log2(t.width) - PMREM_LOD_MIN + 1);
  }

  function drawSource() {
    // As PMREMGenerator.fromScene (sigma 0): every face cleared, the sky drawn.
    const source = pmrem._getSourceTarget(true);
    if (!srcCam) srcCam = new THREE.CubeCamera(near, far, source);
    srcCam.renderTarget = source;
    const ac = renderer.autoClear, acc = renderer.autoClearColor, acd = renderer.autoClearDepth, acs = renderer.autoClearStencil;
    const bg = skyScene.background;
    renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = renderer.autoClearStencil = true;
    if (bg === null) skyScene.background = renderer.getClearColor(clear);
    srcCam.update(renderer, skyScene);
    renderer.autoClear = ac;
    renderer.autoClearColor = acc;
    renderer.autoClearDepth = acd;
    renderer.autoClearStencil = acs;
    skyScene.background = bg;
  }

  function drawSlice(s) {
    if (s.source) drawSource();
    const size = pmrem._cubeSize;
    const maxLod = target.texture.mipmaps.length - 1;
    const roughness = maxLod > 0 ? 1 - Math.sqrt(1 - s.lod / maxLod) : 0;
    let mat;
    if (s.lod > maxLod - PMREM_INTEGRATION_LEVELS) {
      mat = pmrem._integrationMaterial;
      const u = mat.uniforms;
      u.envMap.value = pmrem._sourceTarget.texture;
      u.sourceLod.value = Math.log2(size / PMREM_INTEGRATION_SIZE);
      u.roughness.value = roughness;
    } else {
      mat = pmrem._ggxMaterial;
      const u = mat.uniforms;
      u.envMap.value = pmrem._sourceTarget.texture;
      u.roughness.value = roughness;
      u.lodBias.value = roughness > 0
        ? Math.log2(size) + 0.5 * Math.log2(6 / (PMREM_GGX_SAMPLES * Math.pow(roughness, 4))) + 0.5
        : 0;
    }
    const box = pmrem._boxMesh, cc = pmrem._cubeCamera;
    box.material = mat;
    if (cc.parent === null) cc.updateMatrixWorld();
    if (cc.coordinateSystem !== renderer.coordinateSystem) {
      cc.coordinateSystem = renderer.coordinateSystem;
      cc.updateCoordinateSystem();
    }
    const w = target.width >> s.lod;
    target.viewport.set(0, 0, w, w);
    const band = s.y0 > 0 || s.y1 < w;
    if (band) {
      target.scissor.set(0, s.y0, w, s.y1 - s.y0);
      target.scissorTest = true;
    }
    const auto = target.texture.mipmapsAutoUpdate;
    target.texture.mipmapsAutoUpdate = false;
    for (let i = 0; i < s.faces.length; i++) {
      renderer.setRenderTarget(target, s.faces[i], s.lod);
      renderer.render(box, cc.children[s.faces[i]]);
    }
    target.texture.mipmapsAutoUpdate = auto;
    target.viewport.set(0, 0, target.width, target.height);
    if (band) {
      target.scissor.set(0, 0, target.width, target.height);
      target.scissorTest = false;
    }
  }

  function run() {
    const prevT = renderer.getRenderTarget(), prevF = renderer.getActiveCubeFace(), prevM = renderer.getActiveMipmapLevel();
    const tm = renderer.toneMapping, xr = renderer.xr.enabled;
    renderer.toneMapping = THREE.NoToneMapping;
    renderer.xr.enabled = false;
    try {
      drawSlice(plan[next++]);
    } finally {
      renderer.toneMapping = tm;
      renderer.xr.enabled = xr;
      renderer.setRenderTarget(prevT, prevF, prevM);
    }
    if (next >= plan.length) target = null;
    return target === null;
  }

  return {
    ready,
    get busy() { return target !== null; },
    get slices() { return plan ? plan.length : 0; },
    start(t) {
      if (!plan || planSize !== t.width) {
        plan = envSlicePlan(t.width);
        planSize = t.width;
      }
      target = t;
      next = 0;
      return run();
    },
    step() {
      return target === null ? true : run();
    },
    cancel() {
      target = null;
    },
  };
}
