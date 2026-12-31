import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { balance } from '../src/core/wallet.js';
import { createFakeAds, AD_REWARDED, AD_CANCELED, AD_OFF, LIMITS } from '../src/core/rewarded.js';
import { createNeedOffers, SAVE_MIN, OFFER_S, WAIT_S } from '../src/systems/needoffers.js';

const DT = 1 / 60;
function rig(script = [AD_REWARDED]) {
  const progress = defaultProgress();
  progress.wallet.grant = 0;
  const game = {
    events: createEvents(), progress, toasts: [], player: { wanted: 0 }, adDay: () => 20261230,
    ads: createFakeAds(script), fuel: { empty: false, filled: 0, fillFree() { this.filled++; this.empty = false; } },
  };
  game.hud = { toast: (t) => game.toasts.push(t) };
  const sys = createNeedOffers(game, null);
  const bal = () => balance(progress.wallet, progress.score.total);
  const tick = (s) => { for (let i = 0; i < Math.round(s / DT); i++) sys.fixedUpdate(DT); };
  return { game, sys, bal, tick };
}

test('save your run: a wreck that took enough is offered back once, as spendable points', async () => {
  const { game, sys, bal } = rig();
  game.events.emit('flowWiped', SAVE_MIN - 1);
  assert.equal(sys.offer, null, 'too small for a card');
  game.events.emit('flowWiped', 2100);
  assert.equal(sys.offer.points, 2100);
  let paused = null;
  const show = game.ads.show;
  game.ads.show = (p) => { paused = game.paused; return show(p); };
  assert.equal(await sys.watch(), AD_REWARDED);
  assert.equal(paused, true, 'the game stands still under the video');
  assert.equal(!!game.paused, false);
  assert.equal(bal(), 2100);
  assert.equal(game.progress.score.total, 0, 'the lifetime score is untouched');
  assert.equal(game.progress.ads.used['save-run'], 1);
  assert.equal(sys.offer, null);
  assert.equal(await sys.watch(), AD_OFF, 'nothing to watch twice');
  assert.equal(bal(), 2100);
});

test('closed early gives nothing and may be tried again; the card times out; the day has a limit', async () => {
  const { game, sys, bal, tick } = rig([AD_CANCELED, AD_REWARDED]);
  game.events.emit('flowWiped', 900);
  assert.equal(await sys.watch(), AD_CANCELED);
  assert.equal(bal(), 0);
  assert.equal(game.progress.ads.used['save-run'], 0);
  assert.ok(sys.offer, 'still offered');
  assert.equal(await sys.watch(), AD_REWARDED);
  assert.equal(bal(), 900);
  game.events.emit('flowWiped', 900);
  tick(OFFER_S + 1);
  assert.equal(sys.offer, null, 'timed out, nothing lost or given');
  assert.equal(bal(), 900);
  game.progress.ads.used['save-run'] = LIMITS['save-run'].perDay;
  game.progress.ads.day = 20261230;
  game.events.emit('flowWiped', 900);
  assert.equal(sys.offer, null, 'past the day\'s limit: no card');
});

test('never while wanted, in the testing profile or without a provider', async () => {
  let r = rig();
  r.game.player.wanted = 3;
  r.game.events.emit('flowWiped', 5000);
  assert.ok(r.sys.offer && !r.sys.showing, 'held back while wanted');
  assert.equal(await r.sys.watch(), AD_OFF);
  r.game.player.wanted = 0;
  r.tick(0.1);
  assert.equal(r.sys.showing, true, 'shown once the stars are gone');
  r.game.player.wanted = 1;
  r.tick(0.1);
  assert.equal(r.sys.offer, null, 'stars again: the card goes');
  r = rig();
  r.game.player.wanted = 3;
  r.game.events.emit('flowWiped', 5000);
  r.tick(WAIT_S + 1);
  assert.equal(r.sys.offer, null, 'waited long enough');
  r = rig();
  r.game.testMode = true;
  r.game.events.emit('flowWiped', 5000);
  assert.equal(r.sys.offer, null);
  r = rig();
  r.game.ads = null;
  r.game.events.emit('flowWiped', 5000);
  assert.equal(r.sys.offer, null);
});

test('out of fuel: one video fills the tank; filling another way takes the card away', async () => {
  const { game, sys, tick } = rig();
  game.fuel.empty = true;
  tick(0.1);
  assert.equal(sys.offer.kind, 'fuel');
  assert.equal(await sys.watch(), AD_REWARDED);
  assert.equal(game.fuel.filled, 1);
  assert.equal(game.progress.ads.used['fuel-refill'], 1);
  tick(0.1);
  assert.equal(sys.offer, null);
  // Empty again inside the cooldown: no card (the Fuel screen's points price still works).
  game.fuel.empty = true;
  tick(0.1);
  assert.ok(!sys.showing);
  game.fuel.empty = false;
  tick(0.1);
  assert.equal(sys.offer, null);
});
