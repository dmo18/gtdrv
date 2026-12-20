// Procedural car bodies off the main thread (vehiclemesh.js
// prebuildInWorker): the worker builds a spec's entry (carentry.js) and
// moves its arrays back; the main thread only wraps them (adoptEntry).
import { entryPack } from './carentry.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';

globalThis.onmessage = ({ data }) => {
  let out;
  try {
    out = entryPack(VEHICLE_SPECS[data.carSpec]);
  } catch {
    globalThis.postMessage(null);
    return;
  }
  globalThis.postMessage(out.pack, out.buffers);
};
