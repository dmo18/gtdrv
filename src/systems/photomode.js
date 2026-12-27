// Photo mode as a system (core/photomode.js holds the rules). Opened from
// the camera button of the minimal HUD (input 'photo') or the pause menu's
// hub; the world holds still (game.paused, set without the 'pause' event so
// the menu stays shut), the HUD and the touch controls go away, and a free
// camera circles the player: drag, pinch, height and field of view. Four
// looks, an hour nudge (put back on the way out), HIDE for a clean view and
// SNAP: the frame as drawn (no HUD), through the look, saved as a PNG file
// (ui/fileout.js: the gallery in the app, downloads in a browser; nothing
// leaves the device unless the player shares it) and a
// small JPEG of it kept in PHOTOS (core/photo.js, inside its limits). The
// photo hunts and story photo stages are shot here (the phone's camera, gone
// since 2026-12-18): SNAP tells them what the lens saw. Nothing here changes the game: the clock comes back, the world
// was never stepped. The panel is guarded: without a document or a renderer
// the camera rules still run (node tests).
import {
  createOrbit, dragOrbit, pinchOrbit, setHeight, setFov, fovMinFor, orbitPose, filterById, applyMatrix, nudgeHour,
  thumbSize, THUMB_QUALITY, THUMB_MAX_CHARS, pngName,
} from '../core/photomode.js';
import { createGallery } from '../core/photo.js';
import { formatClock12 } from '../core/units.js';
import { createPhotoUi, createPhotoButton } from '../ui/photomode.js';
import { createFileOut, resultText } from '../ui/fileout.js';
import { drawMark } from '../ui/sharemark.js';

export function createPhotoMode(game, doc = typeof document !== 'undefined' ? document : null) {
  let orbit = createOrbit(0);
  const pose = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 55 };
  const ts = { w: 1, h: 1 };
  let active = false, pausedHere = false, savedClock = null, filterId = 'none', snaps = 0;
  let lastFile = null, pending = ''; // the last photo, for SHARE and SAVE; what waits for the one being made
  let gallery = null;
  const files = game.fileOut || (game.fileOut = createFileOut(doc && typeof window !== 'undefined' ? window : null));
  const ui = createPhotoUi(doc, {
    save: () => sys.save(),
    canShare: files.canShare,
    exit: () => sys.close(),
    hide: (on) => { if (ui) ui.setHidden(on); },
    filter: (id) => sys.setFilter(id),
    height: (v) => setHeight(orbit, v),
    fov: (v) => setFov(orbit, v, fovMin()),
    photos: () => sys.photos(),
    hour: (d) => sys.nudge(d),
    snap: () => sys.snap(),
    share: () => sys.share(),
    drag: (dx, dy) => dragOrbit(orbit, dx, dy),
    pinch: (r) => { pinchOrbit(orbit, r); },
  });
  // The small camera on the minimal HUD (it presses the same input as a key would).
  createPhotoButton(doc, doc && doc.querySelector ? doc.querySelector('#ui .rw-hud') : null, () => {
    if (game.input && game.input.press) { game.input.press('photo'); setTimeout(() => game.input.release('photo'), 60); }
  });
  const fovMin = () => fovMinFor(game.rewards && game.rewards.zoomMax ? game.rewards.zoomMax() : 3);
  let hintAge = 0; // calls until a photo hunt's hint may be said again
  let lastHint = '';
  const canvas = () => (game.renderer && game.renderer.domElement) || null;
  const uiLayer = () => (doc && doc.getElementById ? doc.getElementById('ui') : null);
  const galleryOf = () => {
    if (game.phone && game.phone.gallery) return game.phone.gallery;
    if (!gallery) {
      let storage;
      try { storage = typeof localStorage !== 'undefined' ? localStorage : null; } catch { storage = null; }
      gallery = createGallery(storage);
    }
    return gallery;
  };
  function target(out) {
    const p = game.player;
    const v = p && p.vehicle;
    out.x = v ? v.x : p ? p.x : 0;
    out.z = v ? v.z : p ? p.z : 0;
    out.y = v ? (Number.isFinite(v.y) ? v.y : 0) + (v.kind === 'boat' && Number.isFinite(game.seaY) ? game.seaY : 0) : p && Number.isFinite(p.y) ? p.y : 0;
    out.h = v ? v.heading : p ? p.heading : 0;
    return out;
  }
  const tgt = { x: 0, y: 0, z: 0, h: 0 };
  function clockText() { return formatClock12(Math.round((game.clock || 0) * 60)); }
  function showUi(on) {
    if (game.touch && game.touch.setVisible) game.touch.setVisible(on);
    const l = uiLayer();
    if (l) l.classList.toggle('rw-pm-away', !on);
    const cv = canvas();
    if (cv && cv.style) cv.style.filter = !on && filterId !== 'none' && ui ? ui.filterCss() : '';
  }
  if (doc && doc.head && !doc.getElementById('rw-pm-away-style')) {
    const st = doc.createElement('style');
    st.id = 'rw-pm-away-style';
    st.textContent = '#ui.rw-pm-away { visibility: hidden !important; }';
    doc.head.appendChild(st);
  }

  const sys = {
    name: 'photomode',
    get active() { return active; },
    get orbit() { return orbit; },
    get filter() { return filterId; },
    pose,
    /** Opens photo mode. False when it is open already or another full screen owns the view. */
    open() {
      if (active) return false;
      if (game.replay && game.replay.active) return false;
      if (game.menu && game.menu.isOpen && game.menu.isOpen()) game.menu.close();
      if (game.phone && game.phone.isOpen && game.phone.isOpen()) game.phone.close(true);
      target(tgt);
      orbit = createOrbit(tgt.h);
      if (game.camera && Number.isFinite(game.camera.fov)) setFov(orbit, game.camera.fov);
      active = true;
      pausedHere = !game.paused;
      game.paused = true;
      savedClock = Number.isFinite(game.clock) ? game.clock : null;
      filterId = 'none';
      if (ui) {
        ui.setFilter('none', filterById('none').matrix);
        ui.setFovMin(fovMin());
        ui.setSliders(orbit.height, orbit.fov);
        ui.setClock(clockText());
        ui.show(true);
      }
      showUi(false);
      if (game.events) game.events.emit('photoMode', true);
      return true;
    },
    /** Leaves photo mode: the clock and the look go back, the world runs again if it ran before. */
    close() {
      if (!active) return false;
      active = false;
      lastFile = null; // a later SHARE never sends an old photo
      pending = '';
      if (savedClock !== null && game.clock !== savedClock) {
        if (game.daynight && game.daynight.setHour) game.daynight.setHour(savedClock);
        else game.clock = savedClock;
      }
      savedClock = null;
      filterId = 'none';
      if (ui) ui.show(false);
      showUi(true);
      if (pausedHere) game.paused = false;
      pausedHere = false;
      if (game.events) game.events.emit('photoMode', false);
      return true;
    },
    setFilter(id) {
      const f = filterById(id);
      filterId = f.id;
      if (ui) ui.setFilter(f.id, f.matrix);
      const cv = canvas();
      if (active && cv && cv.style) cv.style.filter = f.id !== 'none' && ui ? ui.filterCss() : '';
      return filterId;
    },
    /** Moves the clock by d hours while the mode is open (put back on the way out). */
    nudge(d) {
      if (!active) return game.clock;
      const h = nudgeHour(game.clock, d);
      if (game.daynight && game.daynight.setHour) game.daynight.setHour(h);
      else game.clock = h;
      if (ui) ui.setClock(clockText());
      return game.clock;
    },
    /**
     * The picture: the frame drawn now (no HUD), through the look. Saves the
     * PNG with a download link and puts a thumbnail in the gallery. Returns
     * { w, h, thumb } or null when there is nothing to read (no canvas, node).
     */
    snap() {
      const cv = canvas();
      if (!active || !cv || !doc || !cv.width || !cv.height) return null;
      if (game.draw) game.draw(1, 0); // the drawing buffer is readable right after a draw
      const w = cv.width, h = cv.height;
      const full = doc.createElement('canvas');
      full.width = w;
      full.height = h;
      const ctx = full.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(cv, 0, 0);
      const f = filterById(filterId);
      if (f.id !== 'none') {
        const im = ctx.getImageData(0, 0, w, h);
        applyMatrix(im.data, f.matrix);
        ctx.putImageData(im, 0, 0);
      }
      thumbSize(w, h, ts);
      const small = doc.createElement('canvas');
      small.width = ts.w;
      small.height = ts.h;
      const sctx = small.getContext('2d');
      let thumb = '';
      if (sctx) {
        sctx.drawImage(full, 0, 0, w, h, 0, 0, ts.w, ts.h);
        thumb = small.toDataURL('image/jpeg', THUMB_QUALITY);
      }
      drawMark(ctx, w, h); // the brand mark: on the saved and shared picture, not on the thumbnail
      const g = galleryOf();
      const kept = thumb.length > 0 && thumb.length <= THUMB_MAX_CHARS && g.add({ data: thumb, w: ts.w, h: ts.h, label: 'Photo mode, ' + clockText() });
      snaps++;
      const name = pngName(snaps);
      const done = (blob) => {
        const wanted = pending || 'save'; // SNAP saves; a SHARE or SAVE before any photo goes on by itself
        pending = '';
        if (!blob || typeof File === 'undefined') { if (ui) ui.say('Could not make the PNG file'); return; }
        lastFile = new File([blob], name, { type: 'image/png' });
        files.prepare(lastFile);
        sys.send(wanted);
      };
      if (full.toBlob) full.toBlob((b) => done(b), 'image/png');
      else done(null);
      // A photo hunt (systems/jobs.js) and a story photo stage are told what the lens saw
      // (the camera as drawn for this picture; its field of view is the zoom).
      const hunt = game.jobs && game.jobs.onPhoto ? game.jobs.onPhoto(1) : '';
      if (game.story && game.story.onPhoto) game.story.onPhoto();
      hintAge = 150;
      if (ui) {
        ui.flash();
        ui.say(hunt || (kept ? 'Snap ' + snaps + '. ' + g.count + ' of ' + g.cap + ' in PHOTOS' : 'Snap ' + snaps + ' (no room for a thumbnail)'));
      }
      return { w, h, thumb: kept ? thumb : '' };
    },
    /** SHARE: the last photo (taking one first when there is none) through the share sheet. Only on the player's tap. */
    share() { return sys.out('share'); },
    /** SAVE: the last photo again (taking one first when there is none) to the gallery or downloads. */
    save() { return sys.out('save'); },
    out(action) {
      if (!active) return false;
      if (lastFile) return sys.send(action);
      if (pending) return false; // a snap is being made, or this browser gives no Blob (no toBlob): never loop
      pending = action;
      if (!sys.snap()) { pending = ''; return false; }
      return true;
    },
    /** Sends the last photo out ('share' or 'save'). */
    send(action) {
      const file = lastFile;
      if (!file) return false;
      const say = (t) => { if (t && ui) ui.say(t); };
      if (action === 'share') {
        files.share(file).then((r) => {
          if (r === 'shared') say('Shared'); // only a browser sheet that reported it done; the app's sheet ('opened') says nothing
          else if (r === 'needtap') say('Photo ready: tap SHARE');
          else say(resultText('photo', r));
        });
        if (game.events) game.events.emit('share', 'photo', 'share');
      } else {
        files.save(file).then((r) => say(resultText('photo', r)));
      }
      return true;
    },
    /** PHOTOS: leaves photo mode and opens the saved photos (systems/phone.js). */
    photos() {
      if (!active) return false;
      sys.close();
      return !!(game.phone && game.phone.openPhotos && game.phone.openPhotos());
    },
    /** The pause key while open: leaves photo mode instead of opening the menu. */
    pauseKey() {
      if (!active) return false;
      sys.close();
      return true;
    },
    // Runs while paused (the HUD button can open it; the menu or the map coming up closes it).
    always() {
      const inp = game.input;
      if (inp && inp.consume && inp.consume('photo')) {
        if (active) sys.close();
        else sys.open();
      }
      if (!active) return;
      if (!game.paused) game.paused = true; // something let go of the pause (a rotation back to landscape): the world stays held
      if ((game.menu && game.menu.isOpen && game.menu.isOpen()) || (game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen())) { sys.close(); return; }
      // A photo hunt says which wanted front the view holds (a few times a second).
      if (ui && game.jobs && game.jobs.viewHint && --hintAge <= 0) {
        hintAge = 20;
        const hint = game.jobs.viewHint(1);
        if (hint && hint !== lastHint) ui.say(hint, 4);
        lastHint = hint;
      }
    },
    // After the chase camera has placed the camera for the frame (systems render after it).
    render() {
      if (!active) return;
      target(tgt);
      orbitPose(orbit, tgt.x, tgt.y, tgt.z, pose);
      const cam = game.camera;
      if (!cam) return;
      cam.position.set(pose.x, pose.y, pose.z);
      cam.lookAt(pose.lx, pose.ly, pose.lz);
      if (Math.abs(cam.fov - pose.fov) > 0.01) {
        cam.fov = pose.fov;
        cam.updateProjectionMatrix();
      }
    },
  };
  game.photoMode = sys;
  return sys;
}
