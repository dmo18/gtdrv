// The car radio: which station is chosen. RADIO in the MORE fan, the station
// strip and the pause menu setting all go through
// here: `game.radio.stations`, `game.radio.station`, `game.radio.track`,
// `game.radio.setStation(id)`, `game.radio.cycle()`. The strip
// (ui/radiostrip.js) shows the station and the track on air while a
// station plays in a car or a boat; it is display only (it lies over the
// steering zone and must not take touches). The talk
// station has no speech: its captions are shown in the strip while a
// stylised vowel-blip texture plays. The audio side (generation and
// playback) is audio/radioplayer.js with the composers of
// core/radioseq.js. Logic here runs in node tests when `document` is missing.
import { STATIONS, sanitizeStation, initialStation, nextStation, stationInfo, canListen } from '../core/radio.js';
import { createRadioStrip } from '../ui/radiostrip.js';

// The strip's second line while the station's samples are still being made.
export const TUNING = 'Tuning in…';

export function createRadio(game, root) {
  const settings = () => (game.progress && game.progress.settings) || {};
  // a save that never chose a station starts on the first one (core/radio.js FIRST_STATION)
  let station = initialStation(settings().station);
  let capLeft = 0; // seconds the shown caption still has
  let capText = '';
  let line = ''; // what the strip's second line says now

  function clearCap() {
    capLeft = 0;
    capText = '';
  }

  function push() {
    if (game.audio && game.audio.setStation) game.audio.setStation(station);
    clearCap();
  }

  function toastFor(id) {
    const s = settings();
    const info = stationInfo(id);
    let text = id === 'off' ? 'Radio off' : `Radio: ${info.name} (${info.tag})`;
    if (id !== 'off' && s.music === false) text += '. Music is off in settings.';
    if (game.hud && game.hud.toast) game.hud.toast(text, 2);
    return text;
  }

  const listening = () => canListen(game.player ? game.player.mode : 'foot');

  const sys = {
    name: 'radio',
    get station() {
      return station;
    },
    stations: STATIONS,
    // Name of the track on air ('' when the radio is silent or on the talk station).
    get track() {
      return station !== 'off' && game.audio && game.audio.radioTrack ? game.audio.radioTrack : '';
    },
    // What the strip shows under the station name.
    get line() {
      return line;
    },
    // Choose a station; saved with the settings. announce: show a toast.
    setStation(id, announce = false) {
      const next = sanitizeStation(id);
      const changed = next !== station;
      station = next;
      const s = settings();
      if (s && s.station !== next) {
        s.station = next;
        if (game.events && game.events.emit) game.events.emit('progress');
      }
      if (changed) push();
      if (announce) toastFor(next);
      return next;
    },
    // The RADIO button: the next station, wrapping to off.
    cycle(announce = true) {
      if (!listening()) return station;
      return sys.setStation(nextStation(station, 1), announce);
    },
    // Re-read the saved setting (after a reset or a loaded save).
    sync() {
      const id = initialStation(settings().station);
      if (id !== station) {
        station = id;
        push();
      }
    },
    // fixed step: counts the caption down (never the wall clock) and keeps the strip current
    fixedUpdate(dt) {
      if (capLeft > 0) {
        capLeft -= dt;
        if (capLeft <= 0) clearCap();
      }
      const on = listening();
      if (station === 'off') line = '';
      else if (settings().music === false) line = 'Music is off in settings';
      else if (game.audio && game.audio.radioReady === false) line = TUNING;
      else line = capText || sys.track || stationInfo(station).tag;
      if (strip) strip.set(on && station !== 'off', stationInfo(station).name, line, false);
    },
    dispose() {
      if (strip) strip.dispose();
      if (game.audio && game.audio.onCaption === onCaption) game.audio.onCaption = null;
    },
  };
  const strip = createRadioStrip(root);
  function onCaption(text, dur) {
    if (!text) {
      clearCap();
      return;
    }
    capText = text;
    capLeft = Math.max(1.5, Number.isFinite(dur) ? dur : 4);
  }
  if (game.audio) {
    game.audio.onCaption = onCaption;
    if (station !== 'off' && game.audio.setStation) game.audio.setStation(station);
  }
  return sys;
}
