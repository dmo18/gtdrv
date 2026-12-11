// Replay clips as a system (core/replay.js holds the buffer, the clock and
// the camera path). Every second fixed step it records the player's craft
// (or the walker) and the nearest traffic into the ring buffer: the last
// 20 s, about 0.4 MB, made once. The pause menu's REPLAY plays the clip back
// with the cinematic camera (low chase, side pan, top orbit), with PAUSE,
// 0.25x and EXIT. Playback holds the world paused and only moves the meshes
// of crafts that still exist (never their state); on the way out every mesh
// is drawn from its craft again. The panel is guarded without a document.
//
// save(label) keeps a copy of the clip as it is now (a story moment: C4's
// landing, docs/DESIGN_PLAY.md 2.4), in a second buffer made on the first
// save; openSaved() plays that copy instead of the live record. The copy
// lives for the session (it holds references to the crafts, not a file).
import {
  createReplayBuffer, createRecorder, createReplayPlayer, shotCamera, panAnchorTime, makePose, SHOTS, SPEEDS,
  FLAG_DOWN, findAction, clipWindow, smoothHeading, clearShot,
} from '../core/replay.js';
import { replayRatio } from '../core/share.js';
import { createReplayUi } from '../ui/replay.js';
import { createClipRecorder } from '../ui/cliprec.js';
import { clipName, OUTRO_S, outroAlpha, CLIP_WAIT_MS } from '../core/share.js';
import { createFileOut, resultText } from '../ui/fileout.js';

const SHOT_NAMES = SHOTS.map((s) => s.charAt(0).toUpperCase() + s.slice(1));

export function createReplaySystem(game, doc = typeof document !== 'undefined' ? document : null) {
  const buffer = createReplayBuffer();
  const rec = createRecorder(buffer);
  let kept = null; // the saved clip (save), made once
  let keptLabel = '';
  let src = buffer; // the clip playing: the live record or the saved one
  // The part of it that plays (0.48.3): round the action (a knock-down, a
  // crash) when there is one, else all of it.
  const win = { start: 0, end: 0, b1: -1, b2: -1 };
  const action = { t: -1, kind: '', ref: null, heading: 0 };
  const clip = { get duration() { return Math.max(0, Math.min(src.duration, win.end) - win.start); } };
  const player = createReplayPlayer(clip);
  const ep = makePose(), own = makePose(), anchor = makePose(), strikerPose = makePose();
  const cam = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 55 };
  const camOpts = { foot: false, size: 0, heading: NaN, striker: null, panHeading: NaN };
  const ownRec = { x: 0, y: 0, z: 0, heading: 0, pitch: 0, roll: 0, flags: 0 };
  // The walker drawn from the record (game.posePerson animates the player's
  // body from it): its walk cycle follows the replayed steps.
  const proxy = { x: 0, z: 0, px: 0, pz: 0, y: 0, heading: 0, pheading: 0, speed: 0, moving: false, stride: 0, life: 'ok', act: null };
  let lastT = -1, heldChase = false, heldRatio = false, strikerSeen = false;
  const keepPerson = { x: 0, y: 0, z: 0, ry: 0, has: false };
  let pausedHere = false;
  // The clip to SHARE or SAVE (0.48.0): recording starts the moment the
  // replay opens ('rec': the clip plays once from the start at normal speed
  // with the brand mark, then its end card), so SHARE and SAVE are there at
  // once. A tap while it records waits for the file and then goes on by
  // itself ('ready' after that: later taps send the same file at once).
  // PAUSE or SLOW while it records with nothing waiting drops the recording
  // (a later SHARE or SAVE records again). 'idle' when the replay closes.
  let clipRec = null, clipState = 'idle', clipFile = null, clipLoops = 0, clips = 0, pending = '', gen = 0;
  let outroT = -1; // s into the clip's end card (-1: not yet, -2: done, the file is being made)
  const files = game.fileOut || (game.fileOut = createFileOut(doc && typeof window !== 'undefined' ? window : null));
  // While the replay is open the HUD (and its toasts) is hidden: the word goes on the replay itself.
  const toast = (t, s = 2.5) => {
    if (!t) return;
    if (player.active && ui && ui.say) ui.say(t, s);
    else if (game.hud && game.hud.toast) game.hud.toast(t, s > 0 ? s : 3, 'info');
  };
  const controlTap = (fn) => {
    if (clipState === 'rec') {
      if (pending) return; // a SHARE or SAVE is waiting on this recording
      dropRec();
    }
    fn();
  };
  const ui = createReplayUi(doc, {
    pause: () => controlTap(() => player.togglePause()),
    slow: () => controlTap(() => player.toggleSlow()),
    exit: () => sys.close(),
    share: () => sys.shareClip(),
    save: () => sys.saveClip(),
  }, { canShare: files.canShare });
  const setClip = (state) => {
    clipState = state;
    if (ui && ui.setClip) ui.setClip(state, 0, pending);
  };
  function dropRec() {
    gen++;
    if (clipState === 'rec' && clipRec) clipRec.stop();
    pending = '';
    setClip('idle');
  }
  /** Starts recording the clip from its start. False where the browser cannot record a canvas. */
  function record() {
    if (!clipRec) clipRec = createClipRecorder(doc, game.renderer && game.renderer.domElement);
    if (!clipRec || !player.start() || !clipRec.start()) return false;
    gen++;
    clipLoops = player.loops;
    outroT = -1;
    clipFile = null;
    setClip('rec');
    return true;
  }
  function send(action, file = clipFile, kind = 'clip') {
    if (!file) return false;
    if (action === 'save') {
      toast(kind === 'photo' ? 'Could not make the video: saving a photo instead' : 'Saving the clip', 2);
      files.save(file).then((r) => toast(resultText(kind, r), 3));
    } else {
      files.share(file).then((r) => {
        if (r === 'needtap') toast('Clip ready: tap SHARE', 3);
        else toast(resultText('clip', r));
      });
    }
    if (game.events) game.events.emit('share', 'clip', action);
    return true;
  }
  function finishClip(cut = false) {
    const r = clipRec, mine = gen;
    if (!r) return;
    r.stop().then((blob) => {
      if (mine !== gen || clipState !== 'rec') return; // dropped, or the replay closed meanwhile
      const wanted = pending;
      pending = '';
      if (!blob || typeof File === 'undefined') {
        setClip('idle');
        // No video here: SAVE still leaves with a picture of the replay (outside QA 0.48.6).
        if (wanted === 'save' && r.still && typeof File !== 'undefined') {
          r.still().then((png) => {
            if (png) send('save', new File([png], 'palmjacked-replay-' + (clips + 1) + '.png', { type: 'image/png' }), 'photo');
            else toast('Could not record the clip', 3);
          });
        } else toast('Could not record the clip', 3);
        return;
      }
      if (cut) toast('Recording was slow here: saving a shorter clip', 3);
      clips++;
      const type = blob.type || 'video/webm';
      clipFile = new File([blob], clipName(clips, type), { type });
      files.prepare(clipFile);
      setClip('ready');
      if (!wanted) return;
      // The share sheet in a browser needs a tap the browser still counts; past that, the button pulses for one more.
      if (wanted === 'share' && !files.isApp && !files.tapFresh()) toast('Clip ready: tap SHARE', 3);
      else send(wanted);
    });
  }
  /** SHARE or SAVE: sends the clip now when it is made, else waits for it (recording first if needed). */
  function act(action) {
    if (!player.active) return false;
    if (clipState === 'ready' && clipFile) return send(action);
    pending = action;
    if (clipState !== 'rec' && !record()) {
      pending = '';
      toast('This browser cannot record clips', 3);
      return false;
    }
    if (ui && ui.setClip) ui.setClip('rec', -1, pending);
    // Word at once, and a time limit: the clip records as the replay plays,
    // which on a slow device takes far longer than the clip itself (outside
    // QA 0.48.6: no file and no word in 90 s). Past CLIP_WAIT_MS the clip
    // is cut where it is and goes out shorter.
    toast(action === 'save' ? 'Making the clip: it saves when the replay ends' : 'Making the clip: it opens to share when the replay ends', 0);
    waitPlay = 0;
    waitFor(gen, CLIP_WAIT_MS);
    return true;
  }
  // Playback seconds recorded since the wait began (counted in always()).
  let waitPlay = 0, waitMs = 0;
  function waitFor(mine, ms) {
    if (typeof setTimeout !== 'function') return;
    waitMs = ms;
    const t = setTimeout(() => {
      if (mine !== gen || clipState !== 'rec' || !pending || outroT === -2) return;
      // Recording near real time: let it finish when that is soon.
      const rate = waitPlay / (ms / 1000);
      const left = Math.max(0, src.duration - player.t) + (outroT >= 0 ? OUTRO_S - outroT : OUTRO_S);
      if (rate > 0.5 && left / rate < 15) {
        waitPlay = 0;
        waitFor(mine, Math.ceil((left / rate) * 1000) + 3000);
        return;
      }
      outroT = -2;
      if (clipRec && clipRec.setOutro) clipRec.setOutro(0);
      if (player.paused) player.togglePause();
      finishClip(true);
    }, CLIP_WAIT_MS);
    if (t && t.unref) t.unref();
  }
  const uiLayer = () => (doc && doc.getElementById ? doc.getElementById('ui') : null);
  function showGameUi(on) {
    if (game.touch && game.touch.setVisible) game.touch.setVisible(on);
    const l = uiLayer();
    if (l) l.classList.toggle('rw-pm-away', !on); // the rule is in systems/photomode.js
  }
  const ownOf = () => {
    const p = game.player;
    return p ? p.vehicle || p.walker || null : null;
  };
  // An entity is moved only while it still exists: a craft in the world with
  // its mesh, or the player's walker with the person mesh.
  function place(e) {
    const r = e.ref;
    if (!r || r.removed) return false;
    if (r.kind) {
      const m = r.mesh;
      if (!m) return false;
      m.position.set(e.x, e.y + (r.kind === 'boat' && Number.isFinite(game.seaY) ? game.seaY : 0), e.z);
      m.rotation.set(e.roll, -e.heading, e.pitch);
      if (!m.matrixAutoUpdate) m.updateMatrix();
      return true;
    }
    const pm = game.personMesh;
    if (!pm || !game.player || r !== game.player.walker) return false;
    pm.visible = true; // seen in the replay even when the game was at eye level
    if (e.flags & FLAG_DOWN) {
      // Knocked down: the body as it was drawn then.
      pm.position.set(e.x, e.y, e.z);
      pm.rotation.set(e.roll, -e.heading, e.pitch);
    } else {
      // On its feet: walking as it walked (speed and stride from the record).
      const T = player.t;
      const moved = lastT >= 0 ? Math.hypot(e.x - proxy.x, e.z - proxy.z) : 0;
      const dt = lastT >= 0 ? T - lastT : 0;
      proxy.px = proxy.x; proxy.pz = proxy.z; proxy.pheading = proxy.heading;
      proxy.x = e.x; proxy.z = e.z; proxy.y = e.y; proxy.heading = e.heading;
      if (lastT < 0 || dt < 0 || moved > 3) { proxy.px = e.x; proxy.pz = e.z; proxy.pheading = e.heading; }
      if (dt > 0 && moved <= 3) {
        proxy.speed = moved / dt;
        proxy.stride = (proxy.stride + (moved / 1.5) * Math.PI * 2) % (Math.PI * 2);
      } else if (dt !== 0) proxy.speed = 0;
      proxy.moving = proxy.speed > 0.3;
      lastT = T;
      if (game.posePerson) game.posePerson(proxy);
      else {
        pm.position.set(e.x, e.y, e.z);
        pm.rotation.y = -e.heading;
      }
      pm.rotation.x = 0;
      pm.rotation.z = 0;
    }
    if (!pm.matrixAutoUpdate) pm.updateMatrix();
    return true;
  }
  // The world's third-person view for the replay (the eye-level view hid the
  // body and the cockpit sat on the camera), and a sharper picture while it
  // plays (the world stands still: the frame has room for it).
  function holdView(on) {
    const ch = game.chase;
    if (on && !heldChase && ch && ch.holdChase) heldChase = ch.holdChase(true);
    else if (!on && heldChase) {
      if (ch && ch.holdChase) ch.holdChase(false);
      heldChase = false;
    }
    const gr = game.graphics;
    if (on && !heldRatio && gr && gr.holdRatio && typeof window !== 'undefined' && game.renderer && game.renderer.getPixelRatio) {
      const r = replayRatio(window.innerWidth, gr.maxRatio ? gr.maxRatio() : 1, game.renderer.getPixelRatio());
      if (r > game.renderer.getPixelRatio() + 0.01) {
        gr.holdRatio(r);
        heldRatio = true;
        if (game.resize) game.resize();
      }
    } else if (!on && heldRatio) {
      if (gr && gr.holdRatio) gr.holdRatio(0);
      heldRatio = false;
      if (game.resize) game.resize();
    }
  }
  // The walker's drawn body while it is down (combat's layDown tilts it): the
  // record keeps that, so the replay shows the fall.
  function ownPoseOf(o) {
    const p = game.player;
    if (!o || !p || o !== p.walker || !o.life || o.life === 'ok') return null;
    const pm = game.personMesh;
    ownRec.flags = o.life === 'getup' ? 0 : FLAG_DOWN;
    if (pm && pm.position && pm.rotation) {
      ownRec.x = pm.position.x; ownRec.y = pm.position.y; ownRec.z = pm.position.z;
      ownRec.heading = -pm.rotation.y; ownRec.pitch = pm.rotation.z; ownRec.roll = pm.rotation.x;
    } else {
      ownRec.x = o.x; ownRec.y = o.up && Number.isFinite(o.y) ? o.y : 0; ownRec.z = o.z;
      ownRec.heading = Number.isFinite(o.heading) ? o.heading : 0; ownRec.pitch = Math.PI / 2; ownRec.roll = 0;
    }
    if (o.life === 'getup') { ownRec.pitch = 0; ownRec.roll = 0; }
    return ownRec;
  }

  const heightAt = (x, z) => game.collision.heightAt(x, z);
  const sys = {
    name: 'replay',
    buffer,
    player,
    get active() { return player.active; },
    /** Seconds of clip held now. */
    get seconds() { return buffer.duration; },
    /** The saved clip's label ('' when none) and length in seconds. */
    get savedLabel() { return kept && kept.filled > 1 ? keptLabel : ''; },
    get savedSeconds() { return kept ? kept.duration : 0; },
    /**
     * Keeps a copy of the clip as it is now under `label` (one saved clip;
     * `lastS`: only its last so many seconds;
     * a new save replaces it). Returns its length in seconds (0: nothing kept).
     */
    save(label = 'Clip', lastS = Infinity) {
      if (buffer.filled < 2) return 0;
      if (!kept) kept = createReplayBuffer({ seconds: buffer.frames / buffer.hz, hz: buffer.hz, maxEnt: buffer.maxEnt });
      kept.clear();
      // `lastS`: only the last so many seconds (a highlight keeps the moment, not the drive before it).
      const from = buffer.timeAt(buffer.filled - 1) - lastS;
      for (let k = 0; k < buffer.filled; k++) {
        if (buffer.timeAt(k) < from) continue;
        kept.begin(buffer.timeAt(k));
        const n = buffer.countAt(k);
        for (let j = 0; j < n; j++) {
          kept.push(buffer.refAt(k, j), buffer.valueAt(k, j, 0), buffer.valueAt(k, j, 1), buffer.valueAt(k, j, 2), buffer.valueAt(k, j, 3), buffer.valueAt(k, j, 4), buffer.valueAt(k, j, 5), buffer.valueAt(k, j, 6));
        }
        kept.commit();
      }
      keptLabel = String(label);
      if (game.events) game.events.emit('replaySaved', keptLabel, kept.duration);
      return kept.duration;
    },
    /** Plays the saved clip (as open() plays the live one). False with none. */
    openSaved() {
      if (!kept || kept.filled < 2) return false;
      return sys.open(kept);
    },
    /** Opens the replay. False with under a second of record, or another full screen open. */
    open(which = buffer) {
      if (player.active || (game.photoMode && game.photoMode.active)) return false;
      src = which === kept && kept ? kept : buffer;
      findAction(src, action);
      clipWindow(src.duration, action.t, win);
      player.setPlan(win.b1, win.b2);
      lastT = -1;
      strikerSeen = false;
      if (!player.start()) {
        if (game.hud && game.hud.toast) game.hud.toast('No replay yet: play a few seconds first', 2.5, 'info');
        return false;
      }
      if (game.menu && game.menu.isOpen && game.menu.isOpen()) game.menu.close();
      if (game.phone && game.phone.isOpen && game.phone.isOpen()) game.phone.close(true);
      pausedHere = !game.paused;
      game.paused = true;
      const pm = game.personMesh;
      keepPerson.has = !!pm;
      if (pm) {
        keepPerson.x = pm.position.x; keepPerson.y = pm.position.y; keepPerson.z = pm.position.z; keepPerson.ry = pm.rotation.y;
      }
      showGameUi(false);
      holdView(true);
      if (ui) {
        ui.set(SHOT_NAMES[player.shot], 0, false, false);
        if (ui.say) ui.say('');
        ui.show(true);
      }
      if (game.events) game.events.emit('replay', true);
      record(); // the shareable file is made while it plays: SHARE and SAVE work from the first tap
      return true;
    },
    /** 'idle', 'rec' or 'ready' (see the clip above). */
    get clipState() { return clipState; },
    /** 'share', 'save' or '' : what waits for the clip being recorded. */
    get clipPending() { return pending; },
    /** SHARE: the clip through the share sheet (waits for it while it records). */
    shareClip() { return act('share'); },
    /** SAVE: the clip into the gallery (app) or downloads (browser). */
    saveClip() { return act('save'); },
    /** The one-button form: SHARE where there is a share sheet, else SAVE. */
    clip() { return act(files.canShare ? 'share' : 'save'); },
    /** Leaves the replay: every mesh is drawn from its craft again, the world runs if it ran before. */
    close() {
      if (!player.active) return false;
      dropRec();
      clipFile = null;
      player.stop();
      const vs = game.vehicles || [];
      for (let i = 0; i < vs.length; i++) vs[i].meshDirty = true;
      const pm = game.personMesh;
      if (pm && keepPerson.has) {
        pm.position.set(keepPerson.x, keepPerson.y, keepPerson.z);
        pm.rotation.y = keepPerson.ry;
        if (!pm.matrixAutoUpdate) pm.updateMatrix();
      }
      if (ui) ui.show(false);
      showGameUi(true);
      holdView(false);
      if (pausedHere) game.paused = false;
      pausedHere = false;
      if (game.events) game.events.emit('replay', false);
      return true;
    },
    pauseKey() {
      if (!player.active) return false;
      sys.close();
      return true;
    },
    // Recording: only while the world runs (fixedUpdate is not called while paused).
    fixedUpdate() {
      if (player.active) return;
      const o = ownOf();
      rec.step(game.time || 0, o, game.vehicles, ownPoseOf(o));
    },
    // Playback runs on the fixed steps (they go on while paused), never on the wall clock.
    always(dt) {
      if (!player.active) return;
      if ((game.menu && game.menu.isOpen && game.menu.isOpen()) || (game.map && game.map.fullMap && game.map.fullMap.isOpen && game.map.fullMap.isOpen())) {
        sys.close();
        return;
      }
      if (!game.paused) game.paused = true; // something let go of the pause: playback never runs over a live world
      // Recording: hold on the clip's last frame (not the wrap to its start), then the end card, then the file.
      if (clipState === 'rec' && outroT === -1 && player.t + dt * player.speed >= src.duration) {
        if (!player.paused) player.togglePause();
        outroT = 0;
      }
      player.step(dt);
      if (pending && waitMs) waitPlay += player.paused ? dt : dt * player.speed;
      if (clipState === 'rec' && outroT !== -2 && (outroT >= 0 || player.loops !== clipLoops)) {
        if (outroT < 0) outroT = 0;
        outroT += dt;
        if (clipRec && clipRec.setOutro) clipRec.setOutro(outroAlpha(outroT));
        if (outroT >= OUTRO_S) {
          outroT = -2;
          clipLoops = player.loops;
          if (player.paused) player.togglePause(); // held for the end card: the replay loops on
          finishClip();
        }
      }
      if (ui) {
        ui.set(SHOT_NAMES[player.shot], player.k, player.paused, player.speed === SPEEDS[1]);
        if (clipState === 'rec') ui.setClip('rec', outroT === -1 ? player.k * 0.9 : 0.9 + 0.1 * Math.max(0, outroT) / OUTRO_S, pending);
      }
    },
    // After the chase camera and every craft mesh are placed for the frame.
    render() {
      if (!player.active) return;
      const t = win.start + player.t;
      let hasOwn = false;
      for (let j = 0; j < src.maxEnt; j++) {
        if (!src.entityAt(t, j, ep)) break;
        if (j === 0) {
          own.ref = ep.ref; own.x = ep.x; own.y = ep.y; own.z = ep.z; own.heading = ep.heading; own.pitch = ep.pitch; own.roll = ep.roll;
          hasOwn = true;
        }
        place(ep);
      }
      const c = game.camera;
      if (!c || !hasOwn) return;
      if (own.ref && own.ref.kind === 'boat' && Number.isFinite(game.seaY)) own.y += game.seaY;
      // The pan stands at the action when there is one, else the clip's middle.
      const at = win.b1 >= 0 && action.t >= 0 ? action.t : win.start + panAnchorTime(clip.duration);
      const a = src.entityAt(at, 0, anchor) || own;
      if (a === anchor && (anchor.flags & FLAG_DOWN)) anchor.heading = action.heading; // a tumbling body's yaw means nothing
      camOpts.foot = !!(own.ref && !own.ref.kind);
      camOpts.size = own.ref && own.ref.spec ? own.ref.spec.length || 0 : 0;
      camOpts.heading = smoothHeading(src, t, camOpts.foot ? 0.6 : 0.35);
      camOpts.striker = null;
      camOpts.panHeading = action.t >= 0 && win.b1 >= 0 ? action.heading : NaN;
      if (action.ref && win.b1 >= 0) {
        const k0 = Math.max(0, Math.min(src.filled - 1, Math.floor(t * src.hz)));
        const j = src.find(k0, action.ref);
        if (j >= 0 && src.entityAt(t, j, strikerPose)) strikerSeen = true;
        // Out of the record this frame (past its radius): the strike framing holds where it was last seen.
        if (strikerSeen) camOpts.striker = strikerPose;
      }
      shotCamera(player.shot, player.local, own, a, cam, camOpts);
      const col = game.collision;
      if (col && typeof col.heightAt === 'function') clearShot(cam, heightAt);
      c.position.set(cam.x, cam.y, cam.z);
      c.lookAt(cam.lx, cam.ly, cam.lz);
      if (Math.abs(c.fov - cam.fov) > 0.01) {
        c.fov = cam.fov;
        c.updateProjectionMatrix();
      }
    },
  };
  // Each drawn frame goes into the clip while it records (game.js calls this after the draw).
  const prevDrawn = game.onDrawn;
  game.onDrawn = () => {
    if (prevDrawn) prevDrawn();
    if (clipState === 'rec' && clipRec) clipRec.frame();
  };
  game.replay = sys;
  return sys;
}
