// Videos at the moment of need (D 2026-12-30, from how other games earn:
// a video is watched when it answers something the player wants right now).
//  - Save your run: a wreck took half the run (core/flow.js WRECK_LOSS);
//    one video gives that half back as spendable points.
//  - Out of fuel: one video fills the shared reserve (the same refill the
//    Fuel screen sells; systems/fuel.js).
// A card (ui/offercard.js) shows the offer for a short while. Nothing is
// ever shown while wanted, in the testing profile, without a provider or
// past the day's limit; the tap is the player's ask and the game stands
// still while the video plays (adctx.js watchPaused). Closing the card or
// letting it time out costs nothing. The logic runs in node tests: the card
// is made only when there is a document.
import { earn } from '../core/wallet.js';
import { createRewardLedger, watchForReward, AD_REWARDED, AD_CANCELED, AD_OFF, AD_BUSY } from '../core/rewarded.js';
import { adOpts, adLeft, videosOn, watchPaused, LOADING } from './adctx.js';
import { createOfferCard } from '../ui/offercard.js';

export const SAVE_MIN = 500; // a smaller loss is not worth a card
export const OFFER_S = 12; // simulated seconds a card stays up
export const WAIT_S = 30; // an offer made while wanted waits this long for the stars to clear

const fmt = (n) => Math.floor(n).toLocaleString('en-US');
const LEFT = { left: 0, waitS: 0 };

export function createNeedOffers(game, doc = typeof document !== 'undefined' ? document : null) {
  const ledger = game.adLedger || (game.adLedger = createRewardLedger()); // one video at a time, shared
  let offer = null; // { kind, placement, points, claim, age, shown }
  let watching = false;
  let wasEmpty = false;
  let seq = 0;
  const wanted = () => !!game.player && game.player.wanted > 0;
  const can = (placement) => videosOn(game) && !wanted() && adLeft(game, placement, LEFT).left > 0 && LEFT.waitS <= 0;
  const card = createOfferCard(doc, { onWatch: () => { watch(); }, onClose: () => drop() });

  function drop() {
    offer = null;
    if (card) card.hide();
  }
  function present() {
    if (!offer || offer.shown) return;
    offer.shown = true;
    offer.age = 0;
    if (!card) return;
    if (offer.kind === 'run') card.show({ role: 'need-run', title: 'Run lost  -' + fmt(offer.points), text: 'Optional: one video gives it back.', button: 'SAVE IT  +' + fmt(offer.points) });
    else card.show({ role: 'need-fuel', title: 'Out of fuel', text: 'Optional: one video fills the tank. Points work too (REFUEL).', button: 'FREE FILL UP' });
  }
  function make(kind, placement, points) {
    if (watching || game.testMode || !videosOn(game)) return false;
    if (adLeft(game, placement, LEFT).left <= 0) return false;
    if (card) card.hide();
    offer = { kind, placement, points, claim: kind === 'run' ? 'run-' + (++seq) + '-' + Math.round((game.progress && game.progress.score ? game.progress.score.total : 0)) + '-' + points : '', age: 0, shown: false };
    if (can(placement)) present();
    return true;
  }
  function grant(o) {
    if (o.kind === 'run') {
      const p = game.progress;
      if (p && p.wallet) earn(p.wallet, o.points); // spendable only: the lifetime score stays what play banked
      if (game.hud && game.hud.toast) game.hud.toast('Run saved  +' + fmt(o.points), 3);
    } else {
      if (game.fuel && game.fuel.fillFree) game.fuel.fillFree();
      if (game.hud && game.hud.toast) game.hud.toast('Tank filled. Thanks for watching.', 3);
    }
    if (game.events) game.events.emit('progress');
  }
  /** The player's tap. Resolves with an AD_ code. */
  function watch() {
    const o = offer;
    if (!o || watching || !can(o.placement)) return Promise.resolve(AD_OFF);
    watching = true;
    if (card) card.busy(LOADING, true);
    return watchPaused(game, () => watchForReward(ledger, game.ads, o.placement, () => grant(o), !!game.testMode || wanted(), adOpts(game, o.claim))).then((r) => {
      watching = false;
      if (r === AD_REWARDED || offer !== o) { if (offer === o) drop(); return r; }
      o.age = 0; // closed early or no video: the card stays for another look
      if (card) card.busy(r === AD_CANCELED ? 'Video closed early: nothing given.' : r === AD_BUSY ? '' : 'No video right now.', r !== AD_CANCELED);
      return r;
    }, () => { watching = false; drop(); return AD_OFF; });
  }

  const offs = game.events ? [
    game.events.on('flowWiped', (lost) => { if (lost >= SAVE_MIN) make('run', 'save-run', Math.round(lost)); }),
    game.events.on('progressReset', drop),
  ] : [];

  return {
    name: 'needOffers',
    get offer() { return offer; },
    get showing() { return !!offer && offer.shown; },
    watch,
    dismiss: drop,
    dispose() { for (const off of offs) off(); drop(); },
    fixedUpdate(dt) {
      // Out of fuel: once each time the reserve runs dry, in a car.
      const empty = !!game.fuel && !!game.fuel.empty && !game.testMode;
      if (empty && !wasEmpty && (!offer || offer.kind !== 'run')) make('fuel', 'fuel-refill', 0);
      if (!empty && offer && offer.kind === 'fuel' && !watching) drop(); // filled another way
      wasEmpty = empty;
      if (!offer || watching) return;
      offer.age += dt;
      if (!offer.shown) {
        if (offer.age > WAIT_S) drop();
        else if (can(offer.placement)) present();
      } else if (offer.age > OFFER_S || wanted()) drop();
    },
  };
}
