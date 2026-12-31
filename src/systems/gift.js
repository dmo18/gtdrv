// The seven day gift at work (core/gift.js; D 2026-12-30). The gift is taken
// in the pause menu (ui/giftscreen.js), a place the player opened: play is
// never interrupted, only a short note says one is waiting. Points go into
// the wallet as a gift (spendable, never lifetime score). The video that
// doubles the day's points pays only from the earned callback, once per day.
// The testing profile gets no gift (its wallet is unlimited and never saved
// with the real one). Runs without a DOM.
import { dayKey } from '../core/daily.js';
import { defaultGift, giftReady, giftStep, giftTaken, giftPoints, takeGift, giftDouble, giftClaim, GIFT_KEY, GIFT_NAME, GIFT_DAYS } from '../core/gift.js';
import { earn, grantOwned, owns } from '../core/wallet.js';
import { watchForReward, AD_OFF, AD_REWARDED } from '../core/rewarded.js';
import { adOpts, adLeft, videosOn, today as adDay } from './adctx.js';

const NOTE_AFTER_S = 6; // the "gift waiting" note, a few seconds into the session

export function createGift(game, now = () => new Date()) {
  const state = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.gift || typeof p.gift !== 'object') p.gift = defaultGift();
    return p.gift;
  };
  // The same day the video record uses (a test sets game.adDay), so a gift and its doubling never disagree.
  const day = () => (typeof game.adDay === 'function' ? adDay(game) : dayKey(now()));
  const wal = () => (game.progress ? game.progress.wallet : null);
  const ledger = game.adLedger || (game.adLedger = { busy: false });
  const left = { left: 0, waitS: 0 };
  const res = {};
  let noteT = NOTE_AFTER_S;
  const save = () => { if (game.loopSave) game.loopSave(); else if (game.events) game.events.emit('progress'); };

  const ready = () => !game.testMode && giftReady(state(), day());

  /** Take today's gift. Returns { place, points, exclusive: the shirt was handed over } or null. */
  function claim() {
    const g = state(), w = wal();
    if (!g || !w || game.testMode) return null;
    const r = takeGift(g, day(), res);
    if (!r) return null;
    earn(w, r.points);
    const got = r.exclusive && !owns(w, GIFT_KEY) && grantOwned(w, GIFT_KEY);
    if (game.events) game.events.emit('gift', r.place, r.points, got);
    save();
    return { place: r.place, points: r.points, exclusive: got };
  }

  /** The points a video may add again now (0: nothing to double, videos off or none left today). */
  function doubleOffer() {
    const g = state();
    if (!g || !videosOn(game)) return 0;
    const pts = giftDouble(g, day());
    if (!pts) return 0;
    adLeft(game, 'daily-gift', left);
    return left.left > 0 ? pts : 0;
  }

  /** One optional video adds today's gift points again. Resolves to an AD_ code. */
  function double() {
    const g = state(), w = wal();
    const d = day();
    const pts = g ? giftDouble(g, d) : 0;
    if (!w || !pts) return Promise.resolve(AD_OFF);
    return watchForReward(ledger, game.ads, 'daily-gift', () => {
      earn(w, pts);
      g.doubled = true;
      save();
    }, !!game.testMode, adOpts(game, giftClaim(d))).then((r) => {
      if (r === AD_REWARDED && game.events) game.events.emit('giftDoubled', pts);
      return r;
    });
  }

  return {
    name: 'gift',
    update(dt) {
      if (noteT <= 0) return;
      noteT -= dt;
      if (noteT > 0 || !ready()) return;
      if (game.hud && game.hud.toast) game.hud.toast('Day ' + giftStep(state()) + ' gift is waiting: Pause, then Rewards', 4, 'info');
    },
    get ready() { return ready(); },
    /** The ladder place (1..7) of the gift to take next. */
    get next() { return giftStep(state()); },
    /** The ladder place of the gift taken last (0 = none yet). */
    get taken() { return giftTaken(state()); },
    get shirtOwned() { const w = wal(); return !!w && owns(w, GIFT_KEY); },
    points: giftPoints,
    days: GIFT_DAYS,
    exclusiveName: GIFT_NAME,
    claim,
    doubleOffer,
    double,
  };
}
