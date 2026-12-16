// The optional-reward screens' logic (src/ui/offers.js) without a DOM:
// the job bonus is tracked from jobDone, offered only with a provider and
// outside the testing profile, and a doubled job is never offered again.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createEvents } from '../src/core/events.js';
import { defaultProgress } from '../src/core/save.js';
import { createFakeAds, createNoAds, AD_REWARDED, AD_CLAIMED } from '../src/core/rewarded.js';
import { createWallet } from '../src/systems/wallet.js';
import { registerOfferScreens, bonusOffered, bonusClaim, ownedGuns, videoText } from '../src/ui/offers.js';

function makeGame(ads) {
  const game = { events: createEvents(), progress: defaultProgress(), ads, adDay: () => '2026-12-16', player: { x: 0, z: 0, wanted: 0 } };
  game.wallet = createWallet(game);
  registerOfferScreens(game); // no document: only the tracking
  return game;
}

test('a paid job is offered once for doubling, and the claim sticks', async () => {
  const g = makeGame(createFakeAds([AD_REWARDED, AD_REWARDED]));
  assert.equal(bonusOffered(g), false);
  g.progress.score.total = 1200;
  g.events.emit('jobDone', 'valet', { name: 'Valet', paid: 300 });
  assert.equal(g.bonus.claim, bonusClaim('valet', 1200));
  assert.equal(bonusOffered(g), true);
  const before = g.wallet.balance;
  assert.equal(await g.wallet.doubleReward(g.bonus.claim, g.bonus.points), AD_REWARDED);
  assert.equal(g.wallet.balance - before, 300);
  assert.equal(bonusOffered(g), false);
  assert.equal(await g.wallet.doubleReward(g.bonus.claim, g.bonus.points), AD_CLAIMED);
  assert.equal(g.wallet.balance - before, 300);
});

test('no provider, the testing profile, or an unpaid job: no bonus offer', () => {
  const g = makeGame(createNoAds());
  g.events.emit('jobDone', 'photo', { name: 'Photo', paid: 200 });
  assert.equal(bonusOffered(g), false);
  const t = makeGame(createFakeAds());
  t.testMode = true;
  t.events.emit('jobDone', 'photo', { name: 'Photo', paid: 200 });
  assert.equal(bonusOffered(t), false);
  const z = makeGame(createFakeAds());
  z.events.emit('jobDone', 'photo', { name: 'Photo', paid: 0 });
  assert.equal(z.bonus, null);
});

test('owned guns follow the wallet; every video result has a message', () => {
  const g = makeGame(createNoAds());
  assert.deepEqual(ownedGuns(g), ownedGuns(g).filter((id) => g.wallet.owns('weapon-' + id)));
  for (const r of ['rewarded', 'canceled', 'failed', 'off', 'limit', 'claimed']) assert.ok(videoText(r, 'done').length > 0, r);
});
