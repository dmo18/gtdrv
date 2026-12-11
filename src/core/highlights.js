// Highlights (0.29.0, shareable moments): the game notices a moment worth
// showing (a big jump, a police escape, a Heat Wave) and keeps the replay of
// it; a small REPLAY chip shows for a few seconds and a tap plays it, where
// CLIP turns it into a video to share. Never pauses or covers play: the
// chip is the only sign, and it goes away by itself.
//
// Pure: no DOM, no clock (fixed steps), no allocation per step.

export const HOLD_S = 1.5; // s after the moment before the clip is kept (the landing or the getaway is in it)
export const CHIP_S = 6; // s the chip shows
export const GAP_S = 25; // s between two highlights (never a stream of chips)
export const MIN_CLIP_S = 3; // s of record needed
export const CLIP_S = 10; // s kept: the moment and the run-up, short enough to post

// What counts. A jump: clean landing and real air, distance or a flip or roll.
export const JUMP_AIR_S = 1.2;
export const JUMP_DIST_M = 35;
export const ESCAPE_STARS = 2;
export const COP_WIPE_LABEL = 'Cop wiped out';
export const BLOCK_RUN_LABEL = 'Roadblock run';

/** The label for a stunt event, '' when it is not a highlight. */
export function stuntLabel(e) {
  if (!e || !e.ok) return '';
  const tricks = (e.flips | 0) + (e.rolls | 0);
  if (tricks >= 2) return 'Double trick';
  if (tricks === 1) return (e.flips | 0) ? 'Flip' : 'Barrel roll';
  if ((e.dist || 0) >= JUMP_DIST_M * 2) return 'Huge jump';
  if ((e.air || 0) >= JUMP_AIR_S || (e.dist || 0) >= JUMP_DIST_M) return 'Big air';
  return '';
}

/** The label for a police escape at `level` stars, '' below ESCAPE_STARS. */
export function escapeLabel(level) {
  return level >= ESCAPE_STARS ? 'Escaped ' + level + ' stars' : '';
}

export function createHighlights() {
  let gap = 0, hold = 0, chip = 0;
  let pending = '', label = '';
  let count = 0;
  return {
    /** The label of the chip showing now ('' when none). */
    get chip() { return chip > 0 ? label : ''; },
    get pending() { return pending; },
    get count() { return count; },
    /** A moment happened. False when it is too soon after the last or one is waiting. */
    note(text) {
      if (!text || pending || gap > 0) return false;
      pending = text;
      hold = HOLD_S;
      return true;
    },
    /**
     * One fixed step. `keep(label)` keeps the clip and returns its seconds;
     * the chip shows when it kept at least MIN_CLIP_S. Returns true on the
     * step the chip appears.
     */
    step(dt, keep) {
      if (gap > 0) gap -= dt;
      if (chip > 0) {
        chip -= dt;
        if (chip <= 0) { chip = 0; label = ''; }
      }
      if (!pending) return false;
      hold -= dt;
      if (hold > 0) return false;
      const text = pending;
      pending = '';
      const s = keep ? keep(text) : 0;
      if (!(s >= MIN_CLIP_S)) return false;
      label = text;
      chip = CHIP_S;
      gap = GAP_S;
      count++;
      return true;
    },
    /** The chip was tapped (or something else took over): hide it. */
    dismiss() { chip = 0; label = ''; },
  };
}
