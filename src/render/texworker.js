// The texture worker: paints the base textures (render/textures.js
// paintBase) on OffscreenCanvas while the main thread builds the city, and
// sends them back as ImageBitmaps (render/texload.js turns them into
// textures again). About a sixth of a phone's load was this painting.
// Message in: { seed, cap }. Out: { ready } (its canvases are ready), { ok, shape, bitmaps, rngState, fine, coarse }
// or { ok: false, error }, then { detail } (the shared craft detail
// pixels, render/hullkit.js) or { detail: null }.
import { paintBase, readyCanvases, setTextureCap } from './textures.js';
import { detailPixels } from './craftmath.js';

// A texture becomes { __tex: index, ...its settings }; everything else in
// the result (atlas rects, counts) is plain data and copies as it is.
async function pack(v, bitmaps, jobs) {
  if (v && v.isTexture) {
    const i = bitmaps.length;
    bitmaps.push(null);
    // Flipped here: WebGL ignores flipY for an ImageBitmap (texload.js sets
    // flipY false). Straight alpha and no color conversion, as a canvas
    // texture is uploaded.
    jobs.push(createImageBitmap(v.image, { imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).then((b) => { bitmaps[i] = b; }));
    return {
      __tex: i,
      name: v.name, wrapS: v.wrapS, wrapT: v.wrapT, colorSpace: v.colorSpace, anisotropy: v.anisotropy,
      repeat: [v.repeat.x, v.repeat.y], offset: [v.offset.x, v.offset.y],
    };
  }
  if (Array.isArray(v)) return Promise.all(v.map((x) => pack(x, bitmaps, jobs)));
  if (v && typeof v === 'object' && !ArrayBuffer.isView(v)) {
    const out = {};
    for (const k of Object.keys(v)) out[k] = await pack(v[k], bitmaps, jobs);
    return out;
  }
  return v;
}

self.onmessage = async (ev) => {
  try {
    const { seed, cap } = ev.data;
    setTextureCap(cap || 0);
    // Before the main thread starts the city in one long task: the painting
    // then runs beside the city instead of after it (textures.js).
    readyCanvases();
    self.postMessage({ ready: true });
    const b = paintBase(seed);
    const bitmaps = [], jobs = [];
    const shape = await pack(b.textures, bitmaps, jobs);
    await Promise.all(jobs);
    const fine = b.N.fine, coarse = b.N.coarse;
    self.postMessage({ ok: true, shape, bitmaps, rngState: b.rng.state(), fine, coarse }, [...bitmaps, fine.buffer, coarse.buffer]);
  } catch (e) {
    self.postMessage({ ok: false, error: String((e && e.message) || e).slice(0, 200) });
  }
  // After the base set, so the city's textures are never later for it.
  try {
    const detail = detailPixels();
    self.postMessage({ detail }, [detail.buffer]);
  } catch {
    self.postMessage({ detail: null });
  }
};
