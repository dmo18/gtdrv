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
  createReplayBuffer, createRecorder, createReplayPlayer, replayCamera, panAnchorTime, makePose, SHOTS, SPEEDS,
} from '../core/replay.js';
import { createReplayUi } from '../ui/replay.js';
import { createClipRecorder } from '../ui/cliprec.js';
import { clipName, OUTRO_S, outroAlpha } from '../core/share.js';
import { createFileOut, resultText } from '../ui/fileout.js';

const SHOT_NAMES = SHOTS.map((s) => s.charAt(0).toUpperCase() + s.slice(1));

export function createReplaySystem(game, doc = typeof document !== 'undefined' ? document : null) {
  const buffer = createReplayBuffer();
  const rec = createRecorder(buffer);
  let kept = null; // the saved clip (save), made once
  let keptLabel = '';
  let src = buffer; // the clip playing: the live record or the saved one
  const clip = { get duration() { return src.duration; } };
  const player = createReplayPlayer(clip);
  const ep = makePose(), own = makePose(), anchor = makePose();
  const cam = { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 55 };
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
  const toast = (t, s = 2.5) => { if (t && game.hud && game.hud.toast) game.hud.toast(t, s, 'info'); };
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
  function send(action) {
    const file = clipFile;
    if (!file) return false;
    if (action === 'save') {
      files.save(file).then((r) => toast(resultText('clip', r)));
    } else {
      files.share(file).then((r) => {
        if (r === 'needtap') toast('Clip ready: tap SHARE', 3);
        else toast(resultText('clip', r));
      });
    }
    if (game.events) game.events.emit('share', 'clip', action);
    return true;
  }
  function finishClip() {
    const r = clipRec, mine = gen;
    if (!r) return;
    r.stop().then((blob) => {
      if (mine !== gen || clipState !== 'rec') return; // dropped, or the replay closed meanwhile
      const wanted = pending;
      pending = '';
      if (!blob || typeof File === 'undefined') {
        setClip('idle');
        toast('Could not record the clip');
        return;
      }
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
    if (clipState === 'rec') {
      if (ui && ui.setClip) ui.setClip('rec', -1, pending);
      return true;
    }
    if (!record()) {
      pending = '';
      toast('This browser cannot record clips');
      return false;
    }
    return true;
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
    pm.position.set(e.x, e.y, e.z);
    pm.rotation.y = -e.heading;
    if (!pm.matrixAutoUpdate) pm.updateMatrix();
    return true;
  }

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
          kept.push(buffer.refAt(k, j), buffer.valueAt(k, j, 0), buffer.valueAt(k, j, 1), buffer.valueAt(k, j, 2), buffer.valueAt(k, j, 3), buffer.valueAt(k, j, 4), buffer.valueAt(k, j, 5));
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
      if (ui) {
        ui.set(SHOT_NAMES[0], 0, false, false);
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
      rec.step(game.time || 0, ownOf(), game.vehicles);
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
      const t = player.t;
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
      const a = src.entityAt(panAnchorTime(src.duration), 0, anchor) || own;
      replayCamera(player.k, own, a, cam);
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
