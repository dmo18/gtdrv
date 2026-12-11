// Sharing a photo or a replay clip (0.29.0): pure helpers, no DOM at import.
// The phone's own share sheet (the Web Share API) when it can take a file,
// otherwise the browser's download of a file made on the device. Nothing is
// uploaded by the game: the player picks where it goes, and only when they tap.
//
// `nav` is the navigator (or a fake in tests); `save(file)` is the fallback.

export const SHARE_TITLE = 'Palmjacked';
export const SHARE_TEXT = 'Paradise. With a wanted level. #Palmjacked';
export const MARK_TEXT = 'Palmjacked';
export const MARK_TAG = '#Palmjacked';
export const TAG_LINE = 'Paradise. With a wanted level.';
// A clip ends on a short brand card over its last frame (name, tagline, hashtag).
export const OUTRO_S = 1.5;
export const OUTRO_FADE_S = 0.35;
/** Card opacity t seconds into the outro (0 to 1, eased in over OUTRO_FADE_S). */
export function outroAlpha(t) {
  if (!(t > 0)) return 0;
  const k = t >= OUTRO_FADE_S ? 1 : t / OUTRO_FADE_S;
  return k * k * (3 - 2 * k);
}

// Video kinds in order of preference: MP4 first (plays and posts everywhere;
// Chrome on Android records it since 2024), then WebM.
export const VIDEO_TYPES = [
  'video/mp4;codecs=avc1.42E01E',
  'video/mp4;codecs=avc1',
  'video/mp4',
  'video/webm;codecs=vp9',
  'video/webm;codecs=vp8',
  'video/webm',
];
export const CLIP_FPS = 30;
export const CLIP_BITS = 6000000; // bits a second: sharp at 720p, about 4.5 MB for 6 s
export const CLIP_MAX_W = 1280; // the clip is drawn at most this wide (and the photo mark scales with width)
export const CLIP_MAX_S = 20; // a clip never records longer than the replay buffer
// SHARE or SAVE waits at most this long (ms, from the tap) for the clip to
// finish recording; then it goes out as far as it got (outside QA 0.48.6).
export const CLIP_WAIT_MS = 12000;

/** The first video kind the recorder can make, or '' when none (or no recorder). */
export function pickVideoType(Recorder) {
  if (!Recorder || typeof Recorder.isTypeSupported !== 'function') return '';
  for (let i = 0; i < VIDEO_TYPES.length; i++) {
    try {
      if (Recorder.isTypeSupported(VIDEO_TYPES[i])) return VIDEO_TYPES[i];
    } catch {
      // a browser that throws on a kind it does not know: try the next
    }
  }
  return '';
}

/** File ending for a MIME type. */
export const extFor = (type) => (/^video\/mp4/.test(type) ? 'mp4' : /^video\/webm/.test(type) ? 'webm' : /^image\/jpeg/.test(type) ? 'jpg' : 'png');
export const clipName = (n, type) => 'palmjacked-clip-' + Math.max(1, n | 0) + '.' + extFor(type);

/** True when the share sheet can take this file. */
export function canShareFile(nav, file) {
  if (!nav || typeof nav.share !== 'function' || typeof nav.canShare !== 'function' || !file) return false;
  try {
    return !!nav.canShare({ files: [file] });
  } catch {
    return false;
  }
}

/** True when this device has a share sheet for files at all (to label the button). */
export function hasShareSheet(nav) {
  return !!(nav && typeof nav.share === 'function' && typeof nav.canShare === 'function');
}

/**
 * Shares `file` through the share sheet, or saves it. Resolves to 'shared',
 * 'closed' (the player closed the sheet), 'saved' (the fallback ran) or
 * 'failed'. Never throws.
 */
export async function shareOrSave(nav, file, save, opts = {}) {
  if (canShareFile(nav, file)) {
    try {
      await nav.share({ files: [file], title: opts.title || SHARE_TITLE, text: opts.text || SHARE_TEXT });
      return 'shared';
    } catch (e) {
      if (e && e.name === 'AbortError') return 'closed';
      // NotAllowedError (no recent tap) or a target that failed: save instead
    }
  }
  try {
    if (save && save(file) !== false) return 'saved';
  } catch {
    // fall through
  }
  return 'failed';
}

/** The size a clip is drawn at: the canvas scaled to at most CLIP_MAX_W wide, even numbers (encoders want them). */
export function clipSize(w, h, out = { w: 0, h: 0 }) {
  const s = w > CLIP_MAX_W ? CLIP_MAX_W / w : 1;
  out.w = Math.max(2, Math.round((w * s) / 2) * 2);
  out.h = Math.max(2, Math.round((h * s) / 2) * 2);
  return out;
}

/**
 * Where the brand mark goes on a picture w x h: bottom right, sized by the
 * picture's height (readable in a phone feed, small enough not to cover the
 * shot). Writes { size, tagSize, x, y, pad } into out.
 */
export function markLayout(w, h, out = { size: 0, tagSize: 0, x: 0, y: 0, pad: 0 }) {
  const size = Math.max(14, Math.round(h * 0.055));
  out.size = size;
  out.tagSize = Math.max(10, Math.round(size * 0.5));
  out.pad = Math.max(8, Math.round(h * 0.03));
  out.x = w - out.pad;
  out.y = h - out.pad;
  return out;
}

// The replay draws sharper (0.48.3): while it plays the world stands still,
// so the pixel ratio goes up to fill a clip CLIP_MAX_W wide, within the
// device's cap and REPLAY_RATIO_MAX (the clip was drawn at the play ratio,
// often the floor of 1.0: an 848 px wide, soft video). Never lower than now.
export const REPLAY_RATIO_MAX = 1.75;
export function replayRatio(cssW, maxRatio, now) {
  const cur = now > 0 ? now : 1;
  if (!(cssW > 0)) return cur;
  const want = Math.min(CLIP_MAX_W / cssW, maxRatio > 0 ? maxRatio : cur, REPLAY_RATIO_MAX);
  return want > cur ? want : cur;
}
