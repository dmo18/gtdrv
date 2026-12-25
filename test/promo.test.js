// Promo codes and the developer code (core/promo.js, systems/codes.js).
// No real code word appears here: the tests use their own table.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  sha256Hex, normalizeCode, codeId, findPromo, isDevCode, redeemPromo, promoUsed, sanitizePromo, tableProblems, promoKeyAllowed,
  PROMO_CODES, DEV_CODES, PROMO_MAX_POINTS, RESERVED_PREFIXES, MAX_USED,
} from '../src/core/promo.js';
import { defaultProgress, sanitizeProgress } from '../src/core/save.js';
import { balance, owns, GRANT_ONLY } from '../src/core/wallet.js';
import { FUEL_MAX } from '../src/core/fuel.js';
import { AMMO_MAX } from '../src/core/ammo.js';
import { REWARD_CAR_KEYS } from '../src/core/rewardcars.js';
import { HUB_IDS } from '../src/core/menuhub.js';
import { createCodes, thingName } from '../src/systems/codes.js';
import { devUnlocked, DEV_KEY } from '../src/core/devtools.js';
import { TEST_FLAG } from '../src/core/testmode.js';

const TABLE = [
  { id: codeId('TESTGIFT'), name: 'Test gift', until: '', rewards: [['points', 2500], ['fuel'], ['ammo']] },
  { id: codeId('TESTCAR1'), name: 'Test car', until: '2027-01-31', rewards: [['own', 'car-compact']] },
];
const DEV = [codeId('TESTDEV-1234')];
const memory = () => {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
};

test('sha256Hex matches the standard hash, across block edges', () => {
  for (const n of [0, 1, 3, 55, 56, 63, 64, 65, 119, 120, 200]) {
    const s = 'aZ9-'.repeat(60).slice(0, n);
    assert.equal(sha256Hex(s), createHash('sha256').update(s).digest('hex'), 'length ' + n);
  }
});

test('a code reads the same whatever the case, spaces or dashes', () => {
  assert.equal(normalizeCode(' test-gift '), 'TESTGIFT');
  assert.equal(codeId('test gift'), codeId('TESTGIFT'));
  assert.equal(normalizeCode('abc'), '', 'too short');
  assert.equal(normalizeCode('x'.repeat(61)), '', 'too long');
  assert.equal(normalizeCode(null), '');
  assert.equal(codeId('!!'), '');
  assert.ok(findPromo('TeSt-GiFt', TABLE));
  assert.equal(findPromo('TESTGIFTS', TABLE), null);
  assert.equal(isDevCode('testdev1234', DEV), true);
  assert.equal(isDevCode('TESTGIFT', DEV), false);
});

test('the shipped table is sound: hashes only, nothing forbidden, no reserved prefix can match', () => {
  assert.deepEqual(tableProblems(), []);
  assert.ok(DEV_CODES.length >= 1);
  for (const e of PROMO_CODES) for (const r of e.rewards) if (r[0] === 'own') assert.ok(!REWARD_CAR_KEYS.includes(r[1]));
  for (const key of REWARD_CAR_KEYS.concat(GRANT_ONLY)) assert.equal(promoKeyAllowed(key), false, key);
  assert.equal(promoKeyAllowed('car-compact'), true);
  assert.equal(promoKeyAllowed('car-nothing'), false);
  const bad = tableProblems([
    { id: 'abc', name: 'x', until: '', rewards: [['fuel']] },
    { id: codeId('AAAA'), name: 'x', until: 'soon', rewards: [['points', PROMO_MAX_POINTS + 1], ['own', 'car-sunchaser'], ['gold']] },
    { id: codeId('AAAA'), name: '', until: '', rewards: [] },
  ], []);
  assert.equal(bad.length, 8);
  assert.deepEqual(RESERVED_PREFIXES, ['PJ-', 'GO-']);
});

test('a code gives its rewards once, and the save remembers it', () => {
  const p = defaultProgress();
  p.wallet.owned.push('weapon-pistol');
  p.fuel.level = 10;
  p.ammo.pistol = 1;
  const before = balance(p.wallet, p.score.total);
  const r = redeemPromo(p, TABLE[0], '2026-12-25');
  assert.equal(r.ok, true);
  assert.deepEqual(r.lines, ['+2,500 points', 'Full tank', 'Full ammo']);
  assert.equal(balance(p.wallet, p.score.total), before + 2500);
  assert.equal(p.fuel.level, FUEL_MAX);
  assert.equal(p.ammo.pistol, AMMO_MAX.pistol);
  assert.equal(p.ammo.smg, 0, 'a gun that is not owned gets nothing');
  assert.equal(promoUsed(p, TABLE[0]), true);
  const again = redeemPromo(p, TABLE[0], '2026-12-25');
  assert.equal(again.ok, false);
  assert.equal(again.reason, 'used');
  assert.equal(balance(p.wallet, p.score.total), before + 2500);
  // Through a save and load (and so through a cloud snapshot, which is the whole save).
  const loaded = sanitizeProgress(JSON.parse(JSON.stringify(p)));
  assert.equal(promoUsed(loaded, TABLE[0]), true);
  assert.equal(redeemPromo(loaded, TABLE[0], '2026-12-25').reason, 'used');
  assert.equal(promoUsed(loaded, TABLE[1]), false);
});

test('a car code makes the car owned, ends after its day, and an old save has used nothing', () => {
  const p = sanitizeProgress({ version: 4 });
  assert.deepEqual(p.promo, { used: [] });
  const late = redeemPromo(p, TABLE[1], '2027-02-01');
  assert.equal(late.reason, 'expired');
  assert.equal(promoUsed(p, TABLE[1]), false);
  const r = redeemPromo(p, TABLE[1], '2027-01-31', thingName);
  assert.equal(r.ok, true);
  assert.equal(owns(p.wallet, 'car-compact'), true);
  assert.match(r.lines[0], /is yours: pick it up at Coral Motors$/);
  assert.equal(p.wallet.spent, 0, 'nothing is charged');
  // Already owned: the code is still used up, and says so.
  const q = defaultProgress();
  q.wallet.owned.push('car-compact');
  assert.match(redeemPromo(q, TABLE[1], '').lines[0], /already yours$/);
});

test('a row that names a forbidden thing gives nothing of it', () => {
  const p = defaultProgress();
  const rogue = { id: codeId('ROGUE'), name: 'x', until: '', rewards: [['own', 'car-sunchaser'], ['own', 'outfit-gold'], ['points', 9e9]] };
  const r = redeemPromo(p, rogue, '');
  assert.equal(owns(p.wallet, 'car-sunchaser'), false);
  assert.equal(owns(p.wallet, 'outfit-gold'), false);
  assert.deepEqual(r.lines, ['+50,000 points'], 'points are capped at the most one code may give');
  assert.equal(redeemPromo(null, rogue).ok, false);
  assert.equal(redeemPromo(defaultProgress(), null).ok, false);
});

test('the used list survives hostile input', () => {
  assert.deepEqual(sanitizePromo(null), { used: [] });
  assert.deepEqual(sanitizePromo({ used: 'x' }), { used: [] });
  const id = codeId('TESTGIFT').slice(0, 16);
  assert.deepEqual(sanitizePromo({ used: [id, id, 5, 'zz', '__proto__'] }), { used: [id] });
  const many = Array.from({ length: MAX_USED + 50 }, (_, i) => i.toString(16).padStart(16, '0'));
  assert.equal(sanitizePromo({ used: many }).used.length, MAX_USED);
});

test('game.codes.enter: promo, developer, look and place codes through one door', () => {
  const storage = memory();
  let saves = 0;
  const game = { progress: defaultProgress(), events: { emit: (n) => { if (n === 'progress') saves++; } } };
  const codes = createCodes(game, { table: TABLE, dev: DEV, today: () => '2026-12-25', storage });
  assert.equal(game.codes, codes);
  assert.equal(codes.enter('').ok, false);
  assert.equal(codes.enter('nope-nope').kind, 'none');
  assert.equal(saves, 0);

  const r = codes.enter(' test gift ');
  assert.deepEqual([r.ok, r.kind], [true, 'promo']);
  assert.match(r.message, /^Test gift: \+2,500 points/);
  assert.equal(saves, 1, 'saved at once');
  const again = codes.enter('TESTGIFT');
  assert.deepEqual([again.ok, again.kind, again.message], [false, 'promo', 'You already used this code.']);
  assert.equal(saves, 1);
  assert.match(codes.enter('TESTCAR1').message, /^Test car: .+ is yours: pick it up at Coral Motors\.$/);

  // A car look code is sent to Tuning, never read as a promo.
  assert.equal(codes.enter('PJ-00000-00000').kind, 'look');

  // The developer code turns the tools on in the phone's plain storage; nothing is given.
  assert.equal(codes.devOn, false);
  assert.equal(codes.switchProfile(), false, 'no profile switch without the tools');
  const before = JSON.stringify(game.progress);
  const d = codes.enter('testdev-1234');
  assert.deepEqual([d.ok, d.kind], [true, 'dev']);
  assert.equal(devUnlocked(storage), true);
  assert.equal(storage.getItem(DEV_KEY), '1');
  assert.equal(JSON.stringify(game.progress), before);
  assert.equal(codes.testing, false);
  assert.equal(codes.switchProfile(), true);
  assert.equal(storage.getItem(TEST_FLAG), '1');
  assert.equal(codes.testing, true);

  // A place code goes to the spots system first, when it is there.
  const seen = [];
  game.spots = { tryCode: (t) => { seen.push(t); return t.startsWith('GO-') ? { ok: true, message: 'Off you go' } : null; } };
  assert.deepEqual(codes.enter('GO-1234-5678'), { ok: true, kind: 'spot', message: 'Off you go', stay: false });
  assert.equal(codes.enter('TESTGIFT').kind, 'promo');
  assert.deepEqual(seen, ['GO-1234-5678', 'TESTGIFT']);
});

test('the Codes entry has a place in the pause hub', () => {
  assert.ok(HUB_IDS.includes('codes'));
});
