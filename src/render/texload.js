// Main-thread side of the texture worker (render/texworker.js): starts it
// as early as the load allows, and turns what it sends back into textures
// for render/textures.js paintNamed. Anything missing (no Worker, no
// OffscreenCanvas, an error, another seed) and the caller paints on the
// main thread as before (createTextures): the same pictures either way.
import * as THREE from 'three';
import { createRng } from '../core/rng.js';
import { paintNamed } from './textures.js';
import { setDetailPixels } from './hullkit.js';

// The worker file sits next to game.js (scripts/build.mjs builds it).
const WORKER_URL = './texworker.js';
// A worker that has not answered by then is given up (the main thread paints).
const GIVE_UP_MS = 20000;

function unpack(v, bitmaps) {
  if (v && typeof v === 'object' && typeof v.__tex === 'number') {
    const t = new THREE.Texture(bitmaps[v.__tex]);
    t.name = v.name || '';
    t.wrapS = v.wrapS; t.wrapT = v.wrapT;
    t.colorSpace = v.colorSpace;
    t.anisotropy = v.anisotropy;
    t.repeat.set(v.repeat[0], v.repeat[1]);
    t.offset.set(v.offset[0], v.offset[1]);
    // The bitmap was flipped in the worker (WebGL ignores flipY for one).
    t.flipY = false;
    t.needsUpdate = true;
    return t;
  }
  if (Array.isArray(v)) return v.map((x) => unpack(x, bitmaps));
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = unpack(v[k], bitmaps);
    return out;
  }
  return v;
}

/**
 * Starts painting the base textures of `seed` in a worker. Returns null
 * where it cannot run, else { seed, promise, finish(names) }: `promise`
 * settles when the worker is done (never rejects); `ready` once it can
 * paint without the main thread (keep that free until then); finish returns the
 * whole texture set, or null when the worker failed (paint on the main
 * thread then).
 */
export function startBaseTextures(seed, cap = 0) {
  if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') return null;
  let worker;
  try {
    worker = new Worker(new URL(WORKER_URL, import.meta.url), { type: 'module' });
  } catch {
    return null;
  }
  let result = null, setReady;
  const ready = new Promise((resolve) => { setReady = resolve; });
  const promise = new Promise((resolve) => {
    let based = false;
    const stop = () => {
      clearTimeout(timer);
      setReady();
      worker.terminate();
    };
    const done = (r) => {
      if (based) return;
      based = true;
      result = r;
      resolve();
    };
    const timer = setTimeout(() => { done(null); stop(); }, GIVE_UP_MS);
    // Two answers: the base set, then the craft detail pixels.
    worker.onmessage = (ev) => {
      const d = ev.data;
      if (d && d.ready) return setReady();
      if (d && 'detail' in d) {
        if (d.detail) setDetailPixels(d.detail);
        done(null);
        stop();
      } else done(d && d.ok ? d : null);
    };
    worker.onerror = (e) => {
      if (e && e.preventDefault) e.preventDefault();
      done(null);
      stop();
    };
    worker.postMessage({ seed, cap });
  });
  return {
    seed,
    ready,
    promise,
    finish(names) {
      if (!result) return null;
      try {
        const textures = unpack(result.shape, result.bitmaps);
        const rng = createRng(seed, result.rngState);
        return paintNamed(textures, rng, { fine: result.fine, coarse: result.coarse }, names);
      } catch (e) {
        console.error(e);
        return null;
      } finally {
        result = null;
      }
    },
  };
}
