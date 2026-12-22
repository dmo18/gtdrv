// A room modeled and lit in Blender (scripts/blender-room/), unpacked for
// render/interiormesh.js: plain triangles whose colors already hold the
// light, by day or by night. Pure: no three.js, no DOM.
export const LIGHT_MAX = 1.5; // the brightest baked light a color byte can hold

const toLinear = (c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

/** { positions, colors (three floats a corner, unindexed), triangles }. night (0..1): over a half is the night bake. */
export function decodeRoom(head, base64, night = 0) {
  const s = atob(base64), u = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i);
  const n = head.vertices, m = head.indices;
  const P = new Uint16Array(u.buffer, 0, n * 3), I = new Uint16Array(u.buffer, n * 6, m);
  const C = u.subarray(n * 6 + m * 2 + (night > 0.5 ? n * 3 : 0));
  const light = new Float32Array(256);
  for (let i = 0; i < 256; i++) light[i] = toLinear(i / 255) * LIGHT_MAX;
  const positions = new Float32Array(m * 3), colors = new Float32Array(m * 3);
  for (let i = 0; i < m; i++) {
    for (let k = 0; k < 3; k++) {
      const j = I[i] * 3 + k;
      positions[i * 3 + k] = head.min[k] + (head.max[k] - head.min[k]) * P[j] / 65535;
      colors[i * 3 + k] = light[C[j]];
    }
  }
  return { positions, colors, triangles: m / 3 };
}
