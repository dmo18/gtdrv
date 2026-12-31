// Looks in the game (docs/LOOP.md section f): the player's saved look for a
// vehicle class goes on whatever car of that class they get into. Free, no
// currency. The rules are core/custom.js; the materials render/vehiclemats.js
// (only touched when a mesh exists, so the logic runs in node tests).
import { defaultLook, sanitizeLook, isDefaultLook, unlocked, lookOfKey, LOOK_KEYS, LOOK_SIZE, MAX_LOOKS, PAINT_LIST, codeRgb, codeFinish } from '../core/custom.js';
import { loopOf, medalCounts } from '../core/records.js';
import { kindOfSpec } from '../core/garage.js';
import { applyLook, keepLook } from '../render/vehiclemats.js';

export function createCustom(game) {
  const looks = () => loopOf(game.progress).looks;
  const lookFor = (specId) => (Object.hasOwn(looks(), specId) ? sanitizeLook(looks()[specId]) : defaultLook());
  function apply(v) {
    if (!v || v.kind !== 'car' || !v.mesh || !v.spec) return false;
    const look = lookFor(v.spec.id);
    if (isDefaultLook(look) && !v.mesh.userData.look) return false;
    applyLook(v.mesh, look, v.color == null ? v.spec.colors[0] : v.color);
    v.meshDirty = true;
    return true;
  }
  // Is option `i` of `key` open to the player now? (Medals, and the story's looks: DESIGN_PLAY.md 3.3.)
  const granted = (id) => {
    const p = game.progress;
    const st = p && p.story;
    if (st && Array.isArray(st.granted) && st.granted.includes(id)) return true;
    // A season's paint (core/season.js) sits in the season record.
    if (typeof id === 'string' && id.startsWith('season-paint-')) return !!(p && p.season && Array.isArray(p.season.paints) && p.season.paints.includes(+id.slice(13)));
    // A look bought with points (core/custom.js LOOK_BUY) sits in the wallet.
    return !!(p && p.wallet && Array.isArray(p.wallet.owned) && p.wallet.owned.includes(id));
  };
  function open(key, i) {
    const c = medalCounts(loopOf(game.progress));
    return unlocked(key, i, c.any, c.gold, granted);
  }
  // Set one part of the look of a class. Returns false for a locked or bad option.
  function set(specId, key, i) {
    if (kindOfSpec(specId) !== 'car' || !LOOK_KEYS.includes(key) || !Number.isInteger(i) || i < (key === 'paint' ? -1 : 0) || i >= LOOK_SIZE[key] || !open(key, i)) return false;
    const all = looks();
    const look = lookFor(specId);
    look[key] = i;
    if (isDefaultLook(look)) delete all[specId];
    else if (Object.hasOwn(all, specId) || Object.keys(all).length < MAX_LOOKS) all[specId] = look;
    else return false;
    const v = game.player && game.player.vehicle;
    if (v && v.spec && v.spec.id === specId) apply(v);
    if (game.events) game.events.emit('progress');
    return true;
  }
  // The finish of a class whose car is painted `base`. Gloss with the car's own
  // paint is the default look, which shows the finish the car came with: its
  // paint is named in the look too, so the pick holds.
  function setFinish(specId, i, base) {
    if (i === 0 && lookFor(specId).paint < 0 && base >= 0 && codeFinish(base) > 0) {
      const p = PAINT_LIST.findIndex((c, k) => c[1] === codeRgb(base) && open('paint', k));
      if (p >= 0) set(specId, 'paint', p);
    }
    return set(specId, 'finish', i);
  }
  if (game.events) {
    game.events.on('enter', (v) => apply(v));
    game.events.on('progressReset', () => { const v = game.player && game.player.vehicle; if (v) apply(v); });
  }
  return {
    name: 'custom',
    lookFor,
    set,
    setFinish,
    open,
    // A bought look key (core/custom.js LOOK_BUY) that medals already open: the shop shows it as owned.
    opensKey(k) { const o = lookOfKey(k); return !!o && open(o[0], o[1]); },
    apply,
    reset(specId) { if (kindOfSpec(specId) !== 'car') return; delete looks()[specId]; const v = game.player.vehicle; if (v && v.spec.id === specId) apply(v); if (game.events) game.events.emit('progress'); },
    // Damage swaps the wheel and glass materials back: put the look's on again (one check a frame, the player's car only).
    render() {
      const v = game.player && game.player.vehicle;
      if (v && v.mesh && v.mesh.userData.look) keepLook(v.mesh);
    },
  };
}
