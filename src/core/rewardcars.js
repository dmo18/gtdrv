// The three achievement cars (owner decision, 2026-12-16): Sunchaser,
// Tidewinder and Night Heron are never sold and never opened by a video.
// They are earned by play: the adventure that awards each
// (world/adventures.js REWARD_CARS) or the story mission that grants it
// (progress.story.granted). This reads how far the player is toward each,
// for the showroom's locked preview. Pure: runs in node tests.
import { ADVENTURE_DEFS, REWARD_CARS } from '../world/adventures.js';
import { stepsDone } from './explore.js';

export const REWARD_CAR_KEYS = ['car-sunchaser', 'car-tidewinder', 'car-nightheron'];
export const isRewardCarKey = (key) => REWARD_CAR_KEYS.includes(key);
const LAUNCH_PREFIX = 'a-sb-'; // South Beach adventures (the launch map)

// The adventures that award each key, South Beach ones first.
const DEFS_OF = {};
for (const key of REWARD_CAR_KEYS) {
  const spec = key.slice(4);
  const defs = ADVENTURE_DEFS.filter((d) => REWARD_CARS[d.id] === spec);
  const sb = defs.filter((d) => d.id.startsWith(LAUNCH_PREFIX));
  DEFS_OF[key] = sb.length ? sb : defs;
}

/**
 * Progress toward reward car `key`. `ex` is the explore state (core/explore.js,
 * may be null), `granted` the story's granted reward ids (may be null).
 * Fills and returns `out`: { id, name, done, total, earned, text }, or null
 * for a key that is not one of the three.
 */
export function rewardProgress(key, ex, granted = null, out = null) {
  if (!isRewardCarKey(key)) return null;
  const o = out || { id: '', name: '', done: 0, total: 0, earned: false, text: '' };
  const defs = DEFS_OF[key];
  const doneList = ex && ex.adventures && Array.isArray(ex.adventures.done) ? ex.adventures.done : null;
  let best = null, bestDone = -1;
  for (const d of defs) {
    const n = doneList ? stepsDone(ex, d) : 0;
    if (n > bestDone) { best = d; bestDone = n; }
  }
  o.id = best ? best.id : '';
  o.name = best ? best.name : '';
  o.total = best ? best.steps.length : 0;
  o.done = Math.max(0, Math.min(o.total, bestDone));
  o.earned = (!!best && o.total > 0 && o.done >= o.total) || (Array.isArray(granted) && granted.includes(key));
  o.text = o.earned ? 'Earned' : best ? o.name + ': ' + o.done + ' of ' + o.total + (o.total === 1 ? ' step' : ' steps') : 'Not available yet';
  return o;
}

/** The lock line: where to earn it. */
export const rewardLock = (p) => (p && p.name ? 'Finish ' + p.name + ' in South Beach' : 'An achievement reward');
