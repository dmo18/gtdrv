// Records what the game draws into a video file on the device (the replay's
// SHARE CLIP). Each drawn frame is copied, scaled to at most 1280 wide, onto
// a 2D canvas with the brand mark, and that canvas is recorded with the
// browser's MediaRecorder. Nothing is uploaded. Returns null where there is
// no document, canvas capture or recorder (node, old browsers).
import { pickVideoType, clipSize, CLIP_FPS, CLIP_BITS } from '../core/share.js';
import { drawMark } from './sharemark.js';

export function createClipRecorder(doc, source, win = typeof window !== 'undefined' ? window : null) {
  const Rec = win && win.MediaRecorder;
  if (!doc || !doc.createElement || !source || !Rec) return null;
  const type = pickVideoType(Rec);
  if (!type) return null;
  const cv = doc.createElement('canvas');
  if (typeof cv.captureStream !== 'function') return null;
  const ctx = cv.getContext('2d');
  if (!ctx) return null;
  const size = { w: 0, h: 0 };
  let rec = null, chunks = [], stream = null;
  return {
    type,
    get recording() { return !!rec; },
    /** Begins a recording at the source's size now. False when it cannot. */
    start() {
      if (rec) return false;
      clipSize(source.width, source.height, size);
      cv.width = size.w;
      cv.height = size.h;
      chunks = [];
      try {
        stream = cv.captureStream(CLIP_FPS);
        rec = new Rec(stream, { mimeType: type, videoBitsPerSecond: CLIP_BITS });
      } catch {
        rec = null;
        return false;
      }
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.start(1000);
      return true;
    },
    /** Right after the game drew a frame: copy it with the mark. */
    frame() {
      if (!rec) return;
      ctx.drawImage(source, 0, 0, size.w, size.h);
      drawMark(ctx, size.w, size.h);
    },
    /** Ends the recording; resolves to the video Blob (null when nothing was recorded). */
    stop() {
      const r = rec;
      rec = null;
      if (!r) return Promise.resolve(null);
      return new Promise((resolve) => {
        r.onstop = () => {
          if (stream) for (const t of stream.getTracks()) t.stop();
          stream = null;
          const out = chunks.length ? new Blob(chunks, { type: type.split(';')[0] }) : null;
          chunks = [];
          resolve(out);
        };
        try { r.stop(); } catch { resolve(null); }
      });
    },
  };
}
