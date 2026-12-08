import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlow, TABLE, STATES, EVENTS } from '../src/core/billing/flow.js';

const P = 'pack_supporter_01';
const Q = 'pack_livery_01';
const ev = (type, extra = {}) => ({ type, ...extra });
const sample = {
  buy: ev('buy'),
  store_purchased: ev('store_purchased', { token: 'tok-A' }),
  store_pending: ev('store_pending'),
  store_cancelled: ev('store_cancelled'),
  store_error: ev('store_error', { code: 7 }),
  server_ok: ev('server_ok', { records: [{ product: P, state: 'owned' }] }),
  server_pending: ev('server_pending'),
  server_rejected: ev('server_rejected', { reason: 'bad' }),
  server_offline: ev('server_offline'),
  revoked: ev('revoked'),
  restore_owned: ev('restore_owned'),
};

// Drives a fresh flow for P into the given state.
const PATHS = {
  idle: [],
  buying: ['buy'],
  pending: ['buy', 'store_pending'],
  verifying: ['buy', 'store_purchased'],
  owned: ['restore_owned'],
  failed: ['buy', 'store_error'],
};
function flowIn(state) {
  const f = createFlow();
  for (const e of PATHS[state]) f.dispatch(P, sample[e]);
  assert.equal(f.state(P), state);
  return f;
}

test('table is frozen and covers only known states and events', () => {
  assert.ok(Object.isFrozen(TABLE));
  assert.deepEqual(Object.keys(TABLE).sort(), [...STATES].sort());
  for (const s of STATES) {
    assert.ok(Object.isFrozen(TABLE[s]));
    for (const [e, tr] of Object.entries(TABLE[s])) {
      assert.ok(EVENTS.includes(e), e);
      assert.ok(STATES.includes(tr.to), tr.to);
      assert.ok(Object.isFrozen(tr) && Object.isFrozen(tr.effects));
    }
  }
});

test('every state x event pair runs without exceptions and follows the table', () => {
  const allowedShow = new Set(['pending', 'owned', 'cancelled', 'failed', 'offline_retry', 'refunded']);
  for (const s of STATES) {
    for (const e of EVENTS) {
      const f = flowIn(s);
      const before = f.snapshot();
      const out = f.dispatch(P, sample[e]);
      const tr = TABLE[s][e];
      const ignoredDup = s === 'verifying' && e === 'store_purchased'; // same token 'tok-A'
      if (!tr || ignoredDup) {
        assert.equal(out.state, s, `${s} ${e}`);
        assert.deepEqual(out.effects, [], `${s} ${e}`);
        assert.deepEqual(f.snapshot(), before);
        continue;
      }
      assert.equal(out.state, tr.to, `${s} ${e}`);
      assert.equal(f.state(P), tr.to);
      assert.equal(f.state(Q), 'idle', 'other product untouched');
      for (const fx of out.effects) {
        assert.equal(fx.product, P);
        if (fx.type === 'show') assert.ok(allowedShow.has(fx.message), fx.message);
        else assert.ok(['launch_purchase', 'verify', 'retry_later'].includes(fx.type), fx.type);
        if (fx.type === 'verify') assert.equal(fx.token, 'tok-A');
      }
      // Pending never grants.
      if (e === 'store_pending' || e === 'server_pending') assert.notEqual(out.state, 'owned');
      // Only verified-record events reach owned from a non owned state.
      if (out.state === 'owned' && s !== 'owned') assert.ok(e === 'server_ok' || e === 'restore_owned', `${s} ${e}`);
    }
  }
});

test('happy path: buy, purchased, verify, owned', () => {
  const f = createFlow();
  assert.deepEqual(f.dispatch(P, ev('buy')), { state: 'buying', effects: [{ type: 'launch_purchase', product: P }] });
  assert.deepEqual(f.dispatch(P, ev('store_purchased', { token: 't1' })),
    { state: 'verifying', effects: [{ type: 'verify', product: P, token: 't1' }] });
  assert.deepEqual(f.dispatch(P, sample.server_ok),
    { state: 'owned', effects: [{ type: 'show', product: P, message: 'owned' }] });
});

test('buy while owned never launches a second charge', () => {
  const f = flowIn('owned');
  assert.deepEqual(f.dispatch(P, ev('buy')), { state: 'owned', effects: [{ type: 'show', product: P, message: 'owned' }] });
});

test('buy while buying, pending or verifying is ignored', () => {
  for (const s of ['buying', 'pending', 'verifying']) {
    const f = flowIn(s);
    assert.deepEqual(f.dispatch(P, ev('buy')), { state: s, effects: [] });
  }
});

test('duplicate store_purchased with the same token emits no second verify', () => {
  const f = flowIn('verifying');
  assert.deepEqual(f.dispatch(P, ev('store_purchased', { token: 'tok-A' })), { state: 'verifying', effects: [] });
  const other = f.dispatch(P, ev('store_purchased', { token: 'tok-B' }));
  assert.deepEqual(other.effects, [{ type: 'verify', product: P, token: 'tok-B' }]);
  assert.deepEqual(f.dispatch(P, ev('store_purchased', { token: 'tok-B' })).effects, []);
});

test('store_purchased without a usable token is ignored', () => {
  for (const token of [undefined, '', 5, null, 'x'.repeat(5000)]) {
    const f = flowIn('buying');
    assert.deepEqual(f.dispatch(P, ev('store_purchased', { token })), { state: 'buying', effects: [] });
  }
});

test('pending never grants; later purchase verifies', () => {
  const f = flowIn('pending');
  assert.equal(f.dispatch(P, ev('server_pending')).state, 'pending');
  assert.equal(f.dispatch(P, ev('store_pending')).state, 'pending');
  assert.equal(f.dispatch(P, ev('store_purchased', { token: 't9' })).state, 'verifying');
});

test('server_offline while verifying keeps it pending and retries later', () => {
  const f = flowIn('verifying');
  assert.deepEqual(f.dispatch(P, ev('server_offline')), {
    state: 'pending',
    effects: [{ type: 'retry_later', product: P }, { type: 'show', product: P, message: 'offline_retry' }],
  });
  // The store re-reports the same token on resume: verified again.
  assert.deepEqual(f.dispatch(P, ev('store_purchased', { token: 'tok-A' })).effects,
    [{ type: 'verify', product: P, token: 'tok-A' }]);
});

test('server_rejected fails; refund revokes ownership', () => {
  const f = flowIn('verifying');
  assert.deepEqual(f.dispatch(P, ev('server_rejected', { reason: 'x' })),
    { state: 'failed', effects: [{ type: 'show', product: P, message: 'failed' }] });
  const g = flowIn('owned');
  assert.deepEqual(g.dispatch(P, ev('revoked')),
    { state: 'idle', effects: [{ type: 'show', product: P, message: 'refunded' }] });
});

test('server_ok whose records do not own this product is ignored', () => {
  const f = flowIn('verifying');
  assert.deepEqual(f.dispatch(P, ev('server_ok', { records: [{ product: Q, state: 'owned' }] })), { state: 'verifying', effects: [] });
  assert.deepEqual(f.dispatch(P, ev('server_ok', { records: [{ product: P, state: 'revoked' }] })).effects, []);
  assert.equal(f.dispatch(P, ev('server_ok', { records: [null, { product: P, state: 'owned' }] })).state, 'owned');
});

test('unknown products and malformed events are ignored safely', () => {
  const f = createFlow();
  assert.deepEqual(f.dispatch('pack_nope', ev('buy')), { state: null, effects: [] });
  assert.equal(f.state('pack_nope'), null);
  assert.equal(f.state(undefined), null);
  for (const bad of [null, undefined, 'buy', 3, {}, { type: 'nope' }, { type: 'toString' }, { type: '__proto__' },
    Object.create({ type: 'buy' }), { type: ['buy'] }]) {
    assert.deepEqual(f.dispatch(P, bad), { state: 'idle', effects: [] });
  }
  assert.deepEqual(f.snapshot(), { [P]: 'idle', [Q]: 'idle' });
});

test('snapshot never exposes tokens and is a copy', () => {
  const f = createFlow();
  f.dispatch(P, ev('buy'));
  f.dispatch(P, ev('store_purchased', { token: 'secret-token' }));
  const snap = f.snapshot();
  assert.deepEqual(snap, { [P]: 'verifying', [Q]: 'idle' });
  assert.ok(!JSON.stringify(snap).includes('secret-token'));
  snap[P] = 'owned';
  assert.equal(f.state(P), 'verifying');
});
