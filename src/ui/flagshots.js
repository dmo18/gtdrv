import { flagName } from '../core/runreport.js';

// Read only the game's WebGL canvas, immediately after the next draw.
// No continuous readback, microphone, screen permissions or saved files.
export function createFlagShots(game, doc, limit = 24 * 1024 * 1024) {
  const pictures = new Map(), pending = new Set();
  let used = 0;
  function request(flag) {
    if (used >= limit) { flag.image = 'image limit reached'; return; }
    if (pending.size >= 3) { flag.image = 'capture busy'; return; }
    let done;
    const task = new Promise(resolve => { done = resolve; });
    pending.add(task);
    function finish(bytes) {
      if (!pending.delete(task)) return;
      clearTimeout(timer);
      if (game.captureFlag === capture) game.captureFlag = null;
      if (!bytes?.length) flag.image = 'image unavailable';
      else if (bytes.length + used > limit) flag.image = 'image limit reached';
      else {
        used += bytes.length;
        pictures.set(flag.id, bytes);
        flag.image = flagName(flag.id);
      }
      done();
    }
    const previous = game.captureFlag;
    function capture(source) {
      if (previous) previous(source);
      if (game.captureFlag === capture) game.captureFlag = null;
      if (!pending.has(task)) return;
      try {
        const canvas = doc.createElement('canvas');
        const scale = Math.min(1, 960 / Math.max(source.width, source.height));
        canvas.width = Math.max(1, Math.round(source.width * scale));
        canvas.height = Math.max(1, Math.round(source.height * scale));
        canvas.getContext('2d').drawImage(source, 0, 0, canvas.width, canvas.height);
        // Readback may itself take seconds on software WebGL. Allow the
        // encoder its own deadline, starting only after the pixels exist.
        clearTimeout(timer);
        timer = setTimeout(() => finish(), 15000);
        canvas.toBlob(async blob => {
          try { finish(new Uint8Array(await blob.arrayBuffer())); } catch { finish(); }
        }, 'image/jpeg', 0.78);
      } catch { finish(); }
    }
    let timer = setTimeout(() => finish(), 5000);
    game.captureFlag = capture;
  }
  return { pictures, request, ready: () => Promise.all(pending) };
}
