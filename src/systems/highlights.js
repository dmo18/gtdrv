// Highlights as a system (core/highlights.js holds the rules): listens for
// the player's big jumps, police escapes, cop wipeouts and Heat Waves, keeps the replay of
// the moment (game.replay.save) and shows the REPLAY chip for a few seconds.
// A tap opens the kept clip; the chip's SHARE opens it and starts the video
// to share at once (the replay's SHARE then sends it). The chip is
// guarded: without a document the rules still run (node tests).
import { createHighlights, stuntLabel, escapeLabel, CLIP_S, COP_WIPE_LABEL, BLOCK_RUN_LABEL } from '../core/highlights.js';
import { createHighlightChip } from '../ui/highlights.js';

export function createHighlightSystem(game, doc = typeof document !== 'undefined' ? document : null) {
  const hl = createHighlights();
  const chip = createHighlightChip(doc, doc && doc.querySelector ? doc.querySelector('#ui .rw-hud') : null, () => sys.watch(), () => sys.share());
  const keep = (label) => (game.replay && game.replay.save ? game.replay.save(label, CLIP_S) : 0);
  const ev = game.events;
  if (ev && ev.on) {
    ev.on('stunt', (e) => { if (e && e.player) hl.note(stuntLabel(e)); });
    ev.on('policeEscaped', (level) => hl.note(escapeLabel(level)));
    ev.on('heatWave', (on) => { if (on) hl.note('Heat Wave'); });
    // A police car wiped out near the player (systems/score.js COP_SHAKE): the crash is the clip.
    ev.on('copWipe', () => hl.note(COP_WIPE_LABEL));
    ev.on('roadblockRun', () => hl.note(BLOCK_RUN_LABEL));
  }
  const sys = {
    name: 'highlights',
    core: hl,
    get chip() { return hl.chip; },
    /** Plays the kept clip (the chip's tap). */
    watch() {
      if (!hl.chip) return false;
      hl.dismiss();
      if (chip) chip.set('');
      const ok = !!(game.replay && game.replay.openSaved && game.replay.openSaved());
      if (ok && ev && ev.emit) ev.emit('highlightWatched');
      return ok;
    },
    /** The chip's SHARE: plays the kept clip and starts recording it (the share sheet needs the next tap). */
    share() {
      if (!sys.watch()) return false;
      return !!(game.replay && game.replay.clip && game.replay.clip());
    },
    fixedUpdate(dt) {
      // A replay or photo mode playing: nothing is kept over it.
      if ((game.replay && game.replay.active) || (game.photoMode && game.photoMode.active)) return;
      hl.step(dt, keep);
      if (chip) chip.set(hl.chip);
    },
  };
  game.highlights = sys;
  return sys;
}
