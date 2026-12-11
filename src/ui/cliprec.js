// Records what the game draws into a video file on the device (the replay's
// SHARE CLIP). Each drawn frame is copied, scaled to at most 1280 wide, onto
// a 2D canvas with the brand mark, and that canvas is recorded with the
// browser's MediaRecorder. Nothing is uploaded. Returns null where there is
// no document, canvas capture or recorder (node, old browsers).
import { pickVideoType, clipSize, CLIP_FPS, CLIP_BITS } from '../core/share.js';
import { drawMark, drawEndCard } from './sharemark.js';

export const STOP_WAIT_MS = 4000;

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
  // The mark is drawn once per recording into its own canvas, then copied each frame (text drawing is slow on phones).
  const mark = doc.createElement('canvas');
  const mctx = mark.getContext('2d');
  let rec = null, chunks = [], stream = null, outro = 0;
  return {
    type,
    get recording() { return !!rec; },
    /** Begins a recording at the source's size now. False when it cannot. */
    start() {
      if (rec) return false;
      clipSize(source.width, source.height, size);
      cv.width = size.w;
      cv.height = size.h;
      if (mctx) {
        mark.width = size.w;
        mark.height = size.h;
        mctx.clearRect(0, 0, size.w, size.h);
        drawMark(mctx, size.w, size.h);
      }
      chunks = [];
      outro = 0;
      try {
        stream = cv.captureStream(CLIP_FPS);
        rec = new Rec(stream, { mimeType: type, videoBitsPerSecond: CLIP_BITS });
      } catch {
        rec = null;
        return false;
      }
      const mine = chunks;
      rec.ondataavailable = (e) => { if (e.data && e.data.size) mine.push(e.data); };
      rec.start(1000);
      return true;
    },
    /** The end card's opacity for the next frames (0: none). */
    setOutro(a) { outro = a > 0 ? Math.min(1, a) : 0; },
    /** Right after the game drew a frame: copy it with the mark (and the end card). */
    frame() {
      if (!rec) return;
      ctx.drawImage(source, 0, 0, size.w, size.h);
      if (outro < 1) {
        if (mctx) ctx.drawImage(mark, 0, 0);
        else drawMark(ctx, size.w, size.h);
      }
      if (outro > 0) drawEndCard(ctx, size.w, size.h, outro);
    },
    /**
     * Ends the recording; resolves to the video Blob (null when nothing was
     * recorded). A recorder that never reports it stopped (outside QA
     * 0.48.6: SAVE sat 90 s with no word) is given up on after STOP_WAIT_MS:
     * the pieces it gave so far make the file.
     */
    stop() {
      const r = rec, got = chunks, st = stream; // this recording's own: a new start() cannot take them
      rec = null;
      stream = null;
      if (!r) return Promise.resolve(null);
      return new Promise((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          if (st) for (const t of st.getTracks()) t.stop();
          resolve(got.length ? new Blob(got, { type: type.split(';')[0] }) : null);
        };
        r.onstop = finish;
        const t = setTimeout(finish, STOP_WAIT_MS);
        if (t && t.unref) t.unref();
        try { r.stop(); } catch { finish(); }
      });
    },
    /** The last recorded frame (with the mark) as a PNG Blob, or null: the fallback when no video comes out. */
    still() {
      if (!cv.width || typeof cv.toBlob !== 'function') return Promise.resolve(null);
      return new Promise((resolve) => {
        let done = false;
        const t = setTimeout(() => { if (!done) { done = true; resolve(null); } }, STOP_WAIT_MS);
        if (t && t.unref) t.unref();
        try {
          cv.toBlob((b) => { if (!done) { done = true; resolve(b || null); } }, 'image/png');
        } catch {
          done = true;
          resolve(null);
        }
      });
    },
  };
}
