import { reduceFleet } from './lablod.js';

globalThis.onmessage = ({ data }) => {
  const levels = reduceFleet(data);
  const buffers = Object.values(levels).flatMap(m => Object.values(m).map(a => a.buffer));
  globalThis.postMessage(levels, [...new Set(buffers)]);
};
