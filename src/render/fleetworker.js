import { reduceFleet } from './lablod.js';

import { decodeLevels } from './lodpack.js';

globalThis.onmessage = ({ data }) => {
  if (data.packUrl) return unpack(data.packUrl);
  send(reduceFleet(data));
};

async function unpack(url) {
  let levels;
  try {
    const m = await import(/* @vite-ignore */ url);
    const bytes = atob(m.default);
    const u = new Uint8Array(bytes.length);
    for (let i = 0; i < bytes.length; i++) u[i] = bytes.charCodeAt(i);
    levels = decodeLevels(u);
  } catch {
    globalThis.postMessage(null);
    return;
  }
  send(levels);
}

function send(levels) {
  const buffers = Object.values(levels).flatMap(m => Object.values(m).map(a => a.buffer));
  globalThis.postMessage(levels, [...new Set(buffers)]);
}
