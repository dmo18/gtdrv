// The car radio: which station is chosen. The RADIO button, the station
// strip, the pause menu setting and the in-game phone all go through
// here: `game.radio.stations`, `game.radio.station`, `game.radio.track`,
// `game.radio.setStation(id)`, `game.radio.cycle()`. The strip
// (ui/radiostrip.js) shows the station and the track on air while the
// player is in a car or a boat; a tap tunes to the next station. The talk
// station has no speech: its captions are shown in the strip while a
// stylised vowel-blip texture plays. The audio side (generation and
// playback) is audio/radioplayer.js with the composers of
// core/radioseq.js. Logic here runs in node tests when `document` is missing.
import { STATIONS, sanitizeStation, nextStation, stationInfo, canListen } from '../core/radio.js';
import { createRadioStrip } from '../ui/radiostrip.js';

export function createRadio(game, root) {
  const settings = () => (game.progress && game.progress.settings) || {};
  let station = sanitizeStation(settings().station);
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
    // The RADIO button and a tap on the strip: the next station, wrapping to off.
    // The strip already names the station, so only the button shows a toast.
    cycle(announce = true) {
      if (!listening()) return station;
      return sys.setStation(nextStation(station, 1), announce);
    },
    // Re-read the saved setting (after a reset or a loaded save).
    sync() {
      const id = sanitizeStation(settings().station);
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
      if (station === 'off') line = 'Tap to tune in';
      else if (settings().music === false) line = 'Music is off in settings';
      else line = capText || sys.track || stationInfo(station).tag;
      if (strip) strip.set(on, stationInfo(station).name, line, station === 'off');
    },
    dispose() {
      if (strip) strip.dispose();
      if (game.audio && game.audio.onCaption === onCaption) game.audio.onCaption = null;
    },
  };
  const strip = createRadioStrip(root, () => {
    if (game.audio && game.audio.unlock) game.audio.unlock();
    sys.cycle(false);
  });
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
