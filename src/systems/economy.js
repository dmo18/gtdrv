// Saving and the small bits of bookkeeping that go with it (distance
// traveled, first-visit flags). There is no money, shop or purchase any
// more: everything is available from the start and the only progression
// is score (src/systems/score.js).
import { loadProgress, saveProgress, saveFailure, defaultProgress } from '../core/save.js';
import { applyTestPrivileges } from '../core/testmode.js';
import { applyRefunds } from '../core/wallet.js';
import { setHandlingMode, setHandlingPreset } from '../entities/vehicle.js';
import { volumeFromSettings } from '../audio/levels.js';
import { RULES } from '../core/weapons.js';
import { applyAccess } from '../core/access.js';
import { dropOldestStored } from '../core/photo.js';
import { DISTRICTS } from '../world/citygen.js';
import { SHORE_NAME } from '../world/maps.js';

const SAVE_EVERY = 20; // seconds, at most, when something changed
const MAX_STEP = 120; // a bigger jump in one step is a teleport, not travel

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// Make `dst` hold what `src` holds without replacing `dst` or its nested
// objects (other systems keep references to them). Keys that `src` lacks
// are removed, which also clears the old money and owned fields.
function assignInPlace(dst, src) {
  for (const key of Object.keys(dst)) if (!Object.hasOwn(src, key)) delete dst[key];
  for (const key of Object.keys(src)) {
    if (isPlain(src[key]) && isPlain(dst[key])) assignInPlace(dst[key], src[key]);
    else dst[key] = src[key];
  }
}

export function createEconomy(game, storage) {
  const events = game.events;
  const progress = game.progress;
  // The HUD sends the district key with the name; the name map is the
  // fallback for a sender without the key (the island's names).
  const districtKeys = { [SHORE_NAME]: 'shore' };
  for (const k of Object.keys(DISTRICTS)) districtKeys[DISTRICTS[k].name] = k;

  let dirty = false;
  let saveWarned = false; // one toast per run of failed saves
  let sinceSave = 0;
  let lastFailure = ''; // why the last save failed ('' when it did not)
  let lastX = NaN, lastZ = NaN;

  function applySettings() {
    const s = progress.settings;
    if (game.audio && game.audio.setVolume) game.audio.setVolume(volumeFromSettings(s));
    if (game.input) game.input.invertPitch = s.invertPitch;
    setHandlingMode(s.handling);
    // The Handling lab preset (absent reads as 'standard').
    setHandlingPreset(s.handlingPreset);
    // Hard mode: the player can be hurt and killed (the death flow is combat.js).
    RULES.invulnerable = s.mortal !== true;
    if (game.touch && game.touch.setLeftHanded) game.touch.setLeftHanded(s.leftHanded);
    if (game.touch && game.touch.setWheelMode) game.touch.setWheelMode(s.wheelMode);
    if (game.touch && game.touch.setSteering) {
      const used = game.touch.setSteering(s.steering, s.steerSensitivity, steerFallback);
      if (used && used !== s.steering) steerFallback(used);
    }
    if (game.touch && game.touch.setHudMode) game.touch.setHudMode(s.hud);
    if (game.touch && game.touch.setHudSize) game.touch.setHudSize(s.hudSize);
    if (game.touch && game.touch.setCompact) game.touch.setCompact(s.newMenu !== false);
    if (game.touch && game.touch.setOpacity) game.touch.setOpacity(Number.isFinite(s.controlOpacity) ? s.controlOpacity : 1);
    if (game.hud && game.hud.setHudMode) game.hud.setHudMode(s.hud);
    applyAccess(s, typeof document !== 'undefined' ? document.documentElement : null, game);
    if (game.radio && game.radio.sync) game.radio.sync();
    if (game.combatHud && game.combatHud.setHudMode) game.combatHud.setHudMode(s.hud);
    if (game.quality !== s.quality) {
      game.quality = s.quality;
      if (game.resize) game.resize();
    }
  }

  // Tilt asked for but the phone cannot do it: remember the wheel instead.
  function steerFallback(style) {
    const s = progress.settings;
    if (s.steering !== 'tilt' || style === 'tilt') return;
    s.steering = style || 'wheel';
    if (game.hud && game.hud.toast) game.hud.toast('Tilt steering is not available here, using the wheel', 3);
    save();
    events.emit('progress');
  }

  // Why a save failed, in the player's words (core/save.js saveFailure).
  const SAVE_FAIL_TEXT = {
    quota: 'Could not save progress: storage is full',
    newer: 'This save is from a newer version of the game. Update to keep saving',
  };
  function save() {
    sinceSave = 0;
    let ok = saveProgress(storage, progress);
    let why = ok ? '' : saveFailure(storage);
    // Storage full, and only then: the progress save wins over the photo roll,
    // which shares the quota. Photos go oldest first until the save fits (the
    // roll is finite, so this ends). No other failure costs a photo.
    while (!ok && why === 'quota' && dropPhoto()) {
      ok = saveProgress(storage, progress);
      why = ok ? '' : saveFailure(storage);
    }
    // A failed save stays dirty: the timer tries again every SAVE_EVERY
    // seconds, never every frame. One warning per run of failures.
    dirty = !ok && !!storage;
    if (!ok && storage && !saveWarned && game.hud && game.hud.toast) game.hud.toast(SAVE_FAIL_TEXT[why] || 'Could not save progress. Trying again shortly', 4);
    saveWarned = !ok;
    lastFailure = why;
    return ok;
  }
  function dropPhoto() {
    const g = game.phone && game.phone.gallery;
    return g && g.dropOldest ? g.dropOldest() : dropOldestStored(storage);
  }

  // The testing profile (core/testmode.js) gets its privileges on every load; its storage is its own.
  const testing = !!(storage && storage.testProfile);
  assignInPlace(progress, testing ? applyTestPrivileges(loadProgress(storage)) : loadProgress(storage));
  applySettings();
  // Refunds for things sold before they became free (core/wallet.js REFUNDS),
  // paid once and saved at once; the player hears about it in the first second.
  let refundNote = '';
  if (!testing) {
    const paid = applyRefunds(progress.wallet);
    for (const r of paid) refundNote += (refundNote ? '. ' : '') + r.label + ' is free now: ' + r.points.toLocaleString('en-US') + ' points refunded';
    if (paid.length) save();
  }

  events.on('progress', save);
  events.on('district', (name, k) => {
    const key = typeof k === 'string' && (k === 'shore' || Object.hasOwn(DISTRICTS, k)) ? k : districtKeys[name];
    if (!key) return;
    const flag = 'seen_' + key;
    if (progress.medals[flag]) return;
    progress.medals[flag] = 'bronze';
    if (game.hud && game.hud.toast) game.hud.toast('New area: ' + name, 2.5);
    dirty = true;
  });
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => { if (document.hidden) save(); });
    window.addEventListener('pagehide', save);
  }

  return {
    name: 'economy',
    fixedUpdate(dt) {
      const p = game.player;
      if (Number.isFinite(lastX)) {
        const d = Math.hypot(p.x - lastX, p.z - lastZ);
        if (d > 0 && d < MAX_STEP) {
          progress.stats.distance += d;
          dirty = true;
        }
      }
      lastX = p.x;
      lastZ = p.z;
      if (refundNote && game.hud && game.hud.toast) { game.hud.toast(refundNote, 6); refundNote = ''; }
      // A save moved from Real to Arcade handling (core/save.js): say so once, in the first car.
      const st = progress.settings;
      if (st.handlingMoved && p.mode === 'car' && p.vehicle && game.hud && game.hud.toast) {
        game.hud.toast('Arcade handling is the default now. Real is still in Settings', 5);
        delete st.handlingMoved;
        dirty = true;
      }
      if (dirty && (sinceSave += dt) >= SAVE_EVERY) save();
    },
    save, applySettings,
    /** Why the last save failed: 'quota', 'newer', 'inaccessible', 'error', or ''. */
    get saveFailure() { return lastFailure; },
    reset() {
      assignInPlace(progress, testing ? applyTestPrivileges(defaultProgress()) : defaultProgress());
      applySettings();
      save();
      events.emit('progressReset');
      events.emit('progress');
    },
  };
}
