// Per-product purchase state machine (docs/PLAN_BILLING.md). Store neutral and pure:
// no DOM, no three.js, no clock. The adapter feeds store and server events in and
// executes the returned effect descriptors. Nothing here grants anything by itself:
// 'owned' must come from a verified signed record (server_ok or restore_owned).
import { PRODUCTS, isProductId } from './catalog.js';

export const STATES = Object.freeze(['idle', 'buying', 'pending', 'verifying', 'owned', 'failed']);
export const EVENTS = Object.freeze([
  'buy', 'store_purchased', 'store_pending', 'store_cancelled', 'store_error',
  'server_ok', 'server_pending', 'server_rejected', 'server_offline', 'revoked', 'restore_owned',
]);

// Effect codes used in the table: 'launch', 'verify', 'retry', or 'show:<message>'.
const t = (to, ...effects) => Object.freeze({ to, effects: Object.freeze(effects) });

// TABLE[state][event] = { to, effects }. A missing entry means the event is ignored
// in that state (no state change, no effects). Extra guards, applied before the table:
// - store_purchased needs a non-empty string token; in 'verifying' the same token
//   again is ignored (no second verify).
// - server_ok with a records array is ignored unless one record is owned for this product.
export const TABLE = Object.freeze({
  idle: Object.freeze({
    buy: t('buying', 'launch'),
    store_purchased: t('verifying', 'verify'),
    store_pending: t('pending', 'show:pending'),
    server_ok: t('owned', 'show:owned'),
    server_pending: t('pending', 'show:pending'),
    restore_owned: t('owned'),
  }),
  buying: Object.freeze({
    store_purchased: t('verifying', 'verify'),
    store_pending: t('pending', 'show:pending'),
    store_cancelled: t('idle', 'show:cancelled'),
    store_error: t('failed', 'show:failed'),
    server_ok: t('owned', 'show:owned'),
    server_pending: t('pending', 'show:pending'),
    restore_owned: t('owned', 'show:owned'),
  }),
  pending: Object.freeze({
    store_purchased: t('verifying', 'verify'),
    store_cancelled: t('idle', 'show:cancelled'),
    server_ok: t('owned', 'show:owned'),
    server_rejected: t('failed', 'show:failed'),
    server_offline: t('pending', 'retry'),
    restore_owned: t('owned', 'show:owned'),
  }),
  verifying: Object.freeze({
    store_purchased: t('verifying', 'verify'),
    server_ok: t('owned', 'show:owned'),
    server_pending: t('pending', 'show:pending'),
    server_rejected: t('failed', 'show:failed'),
    server_offline: t('pending', 'retry', 'show:offline_retry'),
    restore_owned: t('owned', 'show:owned'),
  }),
  owned: Object.freeze({
    buy: t('owned', 'show:owned'),
    revoked: t('idle', 'show:refunded'),
  }),
  failed: Object.freeze({
    buy: t('buying', 'launch'),
    store_purchased: t('verifying', 'verify'),
    store_pending: t('pending', 'show:pending'),
    server_ok: t('owned', 'show:owned'),
    server_pending: t('pending', 'show:pending'),
    restore_owned: t('owned'),
  }),
});

const MAX_TOKEN = 4096;
const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const NOOP = Object.freeze([]);

function eventType(ev) {
  if (!ev || typeof ev !== 'object' || !hasOwn(ev, 'type')) return '';
  const ty = ev.type;
  return typeof ty === 'string' && EVENTS.includes(ty) ? ty : '';
}

function tokenOf(ev) {
  const tok = hasOwn(ev, 'token') ? ev.token : null;
  return typeof tok === 'string' && tok.length > 0 && tok.length <= MAX_TOKEN ? tok : '';
}

function ownsProduct(ev, productId) {
  const recs = hasOwn(ev, 'records') ? ev.records : undefined;
  if (!Array.isArray(recs)) return true;
  for (const r of recs) if (r && typeof r === 'object' && r.product === productId && r.state === 'owned') return true;
  return false;
}

export function createFlow() {
  const states = new Map();
  const tokens = new Map(); // productId -> token, memory only, never in snapshot()
  for (const p of PRODUCTS) states.set(p.id, 'idle');

  const state = (productId) => (isProductId(productId) ? states.get(productId) : null);

  function dispatch(productId, event) {
    if (!isProductId(productId)) return { state: null, effects: [] };
    const from = states.get(productId);
    const ignored = () => ({ state: from, effects: [] });
    const type = eventType(event);
    if (!type) return ignored();
    const row = TABLE[from];
    const tr = hasOwn(row, type) ? row[type] : null;
    if (!tr) return ignored();

    let token = '';
    if (type === 'store_purchased') {
      token = tokenOf(event);
      if (!token) return ignored();
      if (from === 'verifying' && tokens.get(productId) === token) return ignored();
    }
    if (type === 'server_ok' && !ownsProduct(event, productId)) return ignored();

    const effects = [];
    for (const code of tr.effects || NOOP) {
      if (code === 'launch') effects.push({ type: 'launch_purchase', product: productId });
      else if (code === 'verify') effects.push({ type: 'verify', product: productId, token });
      else if (code === 'retry') effects.push({ type: 'retry_later', product: productId });
      else effects.push({ type: 'show', product: productId, message: code.slice(5) });
    }
    states.set(productId, tr.to);
    if (token) tokens.set(productId, token);
    else if (tr.to === 'idle' || tr.to === 'owned' || tr.to === 'failed') tokens.delete(productId);
    return { state: tr.to, effects };
  }

  function snapshot() {
    const out = {};
    for (const [id, s] of states) out[id] = s;
    return out;
  }

  return { state, dispatch, snapshot };
}
