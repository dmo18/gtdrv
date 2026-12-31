// The cell visibility test in WebAssembly (A1 speed work, stage 4).
//
// Some phones run JavaScript without its optimizer (Android's Advanced
// Protection turns it off in Chrome; the owner's phone, report 0.58.117:
// the same loop 12.3 ms in JavaScript, 1.8 ms in WebAssembly). There the
// box tests of boxcull.js CellMesh.seen, about 1,300 a picture, are worth
// moving. The arithmetic is the JavaScript's, in the same order, in doubles:
// the answers are equal to the bit (test/cullwasm.test.js).
//
// Where WebAssembly is missing or blocked, cullWasm() is null and the
// JavaScript runs as before. Source: scripts/wasm/cull.c (build.sh).
import { CULL_WASM } from './cullwasm.bytes.js';

let api; // undefined: not tried; null: not to be had

function make() {
  if (typeof WebAssembly !== 'object' || typeof atob !== 'function') return null;
  const s = atob(CULL_WASM), bytes = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) bytes[i] = s.charCodeAt(i);
  const x = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
  const planes = x.planes() >> 3, out = x.out() >> 3;
  let top = (x.__heap_base.value + 7) & ~7; // the next free byte
  let f64 = new Float64Array(x.memory.buffer);
  const free = new Map(); // doubles -> blocks given back
  return {
    /** A block of n doubles: its place, in doubles (an index into f64()). */
    alloc(n) {
      const l = free.get(n);
      if (l && l.length > 0) return l.pop();
      const at = top;
      top += n * 8;
      if (top > x.memory.buffer.byteLength) {
        x.memory.grow(Math.ceil((top - x.memory.buffer.byteLength) / 65536) + 3);
        f64 = new Float64Array(x.memory.buffer);
      }
      return at >> 3;
    },
    release(at, n) {
      let l = free.get(n);
      if (!l) free.set(n, l = []);
      l.push(at);
    },
    /** The memory as doubles (ask again after an alloc: it may have grown). */
    f64: () => f64,
    /** The six planes of a THREE.Frustum, for the calls of seen that follow. */
    view(frustum) {
      const p = frustum.planes;
      for (let i = 0, k = planes; i < 6; i++, k += 4) {
        const q = p[i], n = q.normal;
        f64[k] = n.x; f64[k + 1] = n.y; f64[k + 2] = n.z; f64[k + 3] = q.constant;
      }
    },
    /** Whether any of the n runs at `at` is in the view; a() and b() are then its index range. */
    seen: (at, n, from, to, tx, ty, tz) => x.seen(at << 3, n, from, to, tx, ty, tz) === 1,
    a: () => f64[out],
    b: () => f64[out + 1],
  };
}

/** The WebAssembly cell test, or null where it is not to be had (or switched off). */
export function cullWasm() {
  if (api === undefined) {
    try {
      api = make();
    } catch {
      api = null; // (blocked by a policy, or no memory: the JavaScript does it)
    }
  }
  return api;
}

/** Tests and the ?wasm=off switch: false keeps to the JavaScript; true tries WebAssembly again. */
export function setCullWasm(on) {
  api = on ? undefined : null;
}
