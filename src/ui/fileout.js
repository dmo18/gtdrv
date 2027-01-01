// Where a photo or clip goes when the player taps SHARE or SAVE (0.48.0).
// Nothing is uploaded by the game: the file is made on the device and goes
// only where the player sends it.
//
// In the Android app (the Capacitor wrapper) the WebView has no share sheet
// and ignores download links, so the file is handed to the app's own
// ClipFiles plugin (android/native/.../ClipFilesPlugin.java): SAVE puts it in
// the phone's gallery (Movies/Palmjacked or Pictures/Palmjacked; the run
// report's ZIP in Download/Palmjacked), SHARE opens Android's share sheet. In a browser SHARE is the Web Share API and SAVE is
// the browser's download (Chrome on Android: the Downloads folder).
//
// share() resolves to 'opened' (the app's share sheet opened: Android does not
// say whether anything was sent, so this is never called a share), 'shared'
// (a browser share sheet reported it done), 'busy' (a share is already on its
// way: no second sheet), 'closed' (the player closed the sheet),
// 'needtap' (the browser wants a fresh tap: show the button ready) or
// 'failed'; save() to 'gallery', 'downloads' or 'failed'. Neither throws.
// No DOM at import; `win` is the window (tests pass a fake).
import { canShareFile, hasShareSheet, SHARE_TITLE, SHARE_TEXT } from '../core/share.js';

const PLUGIN = 'ClipFiles';
const CHUNK = 3 * 512 * 1024; // bytes per bridge call (a multiple of 3: whole base64 pieces)

/** The app's native bridge, or null in a browser or an app build without the plugin's bridge. */
export function nativeBridge(win) {
  const cap = win && win.Capacitor;
  if (!cap || typeof cap.nativePromise !== 'function') return null;
  try {
    if (typeof cap.isNativePlatform === 'function' && !cap.isNativePlatform()) return null;
  } catch {
    return null;
  }
  return cap;
}

/** Base64 of a byte array (no Buffer in the browser; pieces keep the call stack small). */
export function toBase64(bytes, btoaFn = typeof btoa === 'function' ? btoa : null) {
  if (!btoaFn) return '';
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoaFn(s);
}

async function bytesOf(blob, from, to) {
  const part = blob.slice(from, to);
  if (typeof part.arrayBuffer === 'function') return new Uint8Array(await part.arrayBuffer());
  return new Uint8Array(0);
}

export function createFileOut(win = typeof window !== 'undefined' ? window : null) {
  const nav = win && win.navigator ? win.navigator : null;
  const doc = win && win.document ? win.document : null;
  // Files already copied into the app's cache, by File object: a second SHARE or a SAVE after SHARE copies nothing.
  const copied = new WeakMap();
  let sharing = false; // a share is on its way
  let nativeOk = true; // an older app build without ClipFiles: use the browser routes from then on
  const native = () => (nativeOk ? nativeBridge(win) : null);

  function copy(cap, file) {
    let p = copied.get(file);
    if (p) return p;
    p = (async () => {
      const size = file.size | 0;
      for (let at = 0, first = true; first || at < size; at += CHUNK, first = false) {
        const data = toBase64(await bytesOf(file, at, Math.min(size, at + CHUNK)));
        await cap.nativePromise(PLUGIN, 'write', { name: file.name, data, append: !first });
      }
      return true;
    })();
    copied.set(file, p);
    p.catch(() => copied.delete(file));
    return p;
  }
  // The app's copy is gone (Android cleared its cache, or an older clip of the
  // same name was removed): the plugin answers "missing" before it opens
  // anything. Only then: forget the copy, copy once more, ask once more.
  // A closed share sheet or any other failure is never asked twice, so no
  // second chooser can open.
  const missing = (e) => !!e && /^missing$/i.test(String(e.message || e).trim());
  async function withFile(cap, file, method, args) {
    await copy(cap, file);
    try {
      return await cap.nativePromise(PLUGIN, method, args);
    } catch (e) {
      if (!missing(e)) throw e;
      copied.delete(file);
      await copy(cap, file);
      return cap.nativePromise(PLUGIN, method, args);
    }
  }
  const unimplemented = (e) => !!e && (e.code === 'UNIMPLEMENTED' || /not implemented|unable to find plugin/i.test(String(e.message || e)));

  function download(file) {
    if (!doc || !doc.createElement || typeof URL === 'undefined' || !URL.createObjectURL) return false;
    const a = doc.createElement('a');
    const url = URL.createObjectURL(file);
    a.href = url;
    a.download = file.name;
    a.rel = 'noopener';
    a.style.display = 'none';
    if (doc.body) doc.body.appendChild(a);
    a.click();
    if (a.parentNode) a.parentNode.removeChild(a);
    // Chrome reads the file after the click returns: let it go a minute later.
    const t = setTimeout(() => URL.revokeObjectURL(url), 60000);
    if (t && t.unref) t.unref(); // node tests: never hold the process
    return true;
  }

  const out = {
    /** True in the Android app (native share and gallery save). */
    get isApp() { return !!native(); },
    /** True when SHARE can work here (the app, or a browser share sheet that takes files). */
    get canShare() { return !!native() || hasShareSheet(nav); },
    /** Starts copying `file` into the app ahead of the tap (no-op in a browser). */
    prepare(file) {
      const cap = native();
      if (cap && file) copy(cap, file).catch(() => {});
    },
    /** True when the browser still counts the player's last tap (the share sheet needs one). */
    tapFresh() {
      const ua = nav && nav.userActivation;
      return !ua || ua.isActive !== false;
    },
    async share(file, opts = {}) {
      if (!file) return 'failed';
      // One share at a time: a second tap while the first is still copying or
      // its sheet is opening must not open a second sheet.
      if (sharing) return 'busy';
      sharing = true;
      try {
        return await out.shareNow(file, opts);
      } finally {
        sharing = false;
      }
    },
    async shareNow(file, opts = {}) {
      const cap = native();
      if (cap) {
        try {
          await withFile(cap, file, 'share', { name: file.name, mime: file.type, title: opts.title || SHARE_TITLE, text: opts.text || SHARE_TEXT });
          return 'opened';
        } catch (e) {
          if (!unimplemented(e)) return 'failed';
          nativeOk = false;
        }
      }
      if (!canShareFile(nav, file)) return 'failed';
      if (!out.tapFresh()) return 'needtap';
      try {
        await nav.share({ files: [file], title: opts.title || SHARE_TITLE, text: opts.text || SHARE_TEXT });
        return 'shared';
      } catch (e) {
        if (e && e.name === 'AbortError') return 'closed';
        if (e && e.name === 'NotAllowedError') return 'needtap';
        return 'failed';
      }
    },
    async save(file) {
      if (!file) return 'failed';
      const cap = native();
      if (cap) {
        try {
          const r = await withFile(cap, file, 'save', { name: file.name, mime: file.type });
          return r && r.where === 'downloads' ? 'downloads' : 'gallery';
        } catch (e) {
          if (!unimplemented(e)) {
            // Android 9 and older keep the gallery behind a permission: hand the file to the share sheet ("Save to device", Drive, Files).
            try {
              if (missing(e)) return 'failed'; // copied twice and still not there: the share sheet has no file either
              await withFile(cap, file, 'share', { name: file.name, mime: file.type, title: SHARE_TITLE, text: '' });
              return 'opened';
            } catch {
              return 'failed';
            }
          }
          nativeOk = false;
        }
      }
      // Still the app, only an older build without the plugin: its WebView
      // ignores download links, so a "saved to downloads" here would be false.
      if (nativeBridge(win)) return 'failed';
      try {
        return download(file) ? 'downloads' : 'failed';
      } catch {
        return 'failed';
      }
    },
  };
  return out;
}

/** A short line for the toast after a SAVE or SHARE result ('' when nothing to say). */
export function resultText(kind, r) {
  const what = kind === 'photo' ? 'Photo' : 'Clip';
  if (r === 'gallery') return what + ' saved to your gallery (Palmjacked)';
  if (r === 'downloads') return what + ' saved to your downloads';
  if (r === 'failed') return 'Could not ' + (kind === 'photo' ? 'save or share the photo' : 'save or share the clip');
  return '';
}
