// Billing adapter (docs/PLAN_BILLING.md, task 2.2). Store neutral glue between the
// native Billing plugin, the pure core in src/core/billing and local storage.
// All dependencies are injected, so it runs in node tests. No DOM or window at import.
//
// Trust rule: nothing is granted from plugin data alone. Ownership comes only from
// signed records that pass verifyRecord (via reconcile). The install id leaves the
// device only inside the /v1/verify body and as its SHA-256 (accountHash) to Play.
// Purchase tokens are never logged. Nothing here runs per frame.
import { PRODUCTS, isProductId, capabilitiesOf } from '../core/billing/catalog.js';
import { INSTALL_KEY, validInstallId, newInstallId, loadEntitlements, saveEntitlements } from '../core/billing/entitlements.js';
import { verifiedEntitlements } from '../core/billing/verify.js';
import { reconcile } from '../core/billing/reconcile.js';
import { createFlow } from '../core/billing/flow.js';
import { PUBLIC_KEYS } from '../core/billing/keys.js';

/** Minimum fixed-step game seconds between two resume reconciles. */
export const RESUME_MIN_SECONDS = 30;

/** The native plugin, only on a native platform where it exists; else null. */
export function detectPlugin(win) {
  try {
    const cap = win && win.Capacitor;
    if (!cap || typeof cap.isNativePlatform !== 'function' || cap.isNativePlatform() !== true) return null;
    const p = cap.Plugins && cap.Plugins.Billing;
    return p || null;
  } catch { return null; }
}

const hex = (buf) => {
  const b = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < b.length; i++) s += (b[i] < 16 ? '0' : '') + b[i].toString(16);
  return s;
};

export function createBilling({ plugin = null, storage = null, subtle = null, keys = PUBLIC_KEYS, randomBytes = null, onChange = null } = {}) {
  const flow = createFlow();
  const notes = new Map();   // productId -> last flow message
  const prices = new Map();  // productId -> { price, title, description } from the store
  let installId = '';
  let ent = loadEntitlements(null);
  let ownedIds = [];
  let ready = false;         // plugin connected and Play reachable
  let disposed = false;
  let removeListener = null;
  let queue = Promise.resolve();
  let lastResume = null;     // game seconds of the last resume reconcile

  const enqueue = (fn) => {
    queue = queue.then(fn, fn).catch(() => {});
    return queue;
  };

  function loadInstallId() {
    let id;
    try { id = storage && typeof storage.getItem === 'function' ? storage.getItem(INSTALL_KEY) : ''; } catch { id = ''; }
    if (validInstallId(id)) return id;
    let bytes = null;
    try {
      if (typeof randomBytes === 'function') bytes = randomBytes(16);
      else if (globalThis.crypto && typeof globalThis.crypto.getRandomValues === 'function') bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
    } catch { bytes = null; }
    id = newInstallId(bytes);
    if (id) { try { storage.setItem(INSTALL_KEY, id); } catch { /* keep in memory only */ } }
    return id;
  }

  // post() for reconcile: body object in, parsed JSON out, null for anything not 200 ok.
  async function post(body) {
    if (!plugin || typeof plugin.post !== 'function') return null;
    try {
      const r = await plugin.post({ path: '/v1/verify', body: JSON.stringify(body) });
      if (!r || r.ok !== true || r.status !== 200 || typeof r.body !== 'string') return null;
      const parsed = JSON.parse(r.body);
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : null;
    } catch { return null; }
  }

  function applyEffects(res) {
    if (!res) return;
    for (const e of res.effects) if (e.type === 'show') notes.set(e.product, e.message);
  }
  const dispatch = (pid, ev) => { const r = flow.dispatch(pid, ev); applyEffects(r); return r; };

  // Reconcile with the given store items (plugin shapes), then feed outcomes to the flow.
  async function sync(items) {
    if (disposed || !validInstallId(installId)) return;
    const list = Array.isArray(items) ? items : [];
    const sent = [];
    for (const it of list) {
      if (!it || !isProductId(it.product)) continue;
      if (it.state === 'purchased' && typeof it.token === 'string') {
        sent.push(it.product);
        dispatch(it.product, { type: 'store_purchased', token: it.token });
      } else if (it.state === 'pending') {
        dispatch(it.product, { type: 'store_pending' });
      }
    }
    const res = await reconcile({ ent, installId, storePurchases: list, post, keys, subtle });
    if (disposed) return;
    ownedIds = res.owned;
    if (res.offline) {
      for (const pid of sent) dispatch(pid, { type: 'server_offline' });
      return;
    }
    ent = res.ent;
    for (const p of PRODUCTS) {
      const pid = p.id;
      const st = flow.state(pid);
      if (ownedIds.includes(pid)) {
        if (st !== 'owned') dispatch(pid, { type: 'server_ok', records: ent.records.filter((r) => r.product === pid) });
      } else if (st === 'owned') {
        dispatch(pid, { type: 'revoked' });
      } else if (res.pending.includes(pid)) {
        dispatch(pid, { type: 'server_pending' });
      } else if (res.rejected.some((x) => x.product === pid && x.reason !== 'busy')) {
        dispatch(pid, { type: 'server_rejected' });
      } else if (st === 'verifying') {
        dispatch(pid, { type: 'server_offline' }); // server said nothing or 'busy': retry later
      }
    }
    if (res.changed) {
      saveEntitlements(storage, ent);
      if (typeof onChange === 'function') { try { onChange(ownedIds.slice()); } catch { /* listener error */ } }
    }
  }

  function onPurchaseUpdate(ev) {
    if (disposed || !ev || typeof ev !== 'object') return;
    const items = Array.isArray(ev.items) ? ev.items : [];
    if (ev.code !== 'ok') {
      // The event names no product: every product waiting on the store dialog ends.
      const type = ev.code === 'canceled' ? 'store_canceled' : 'store_error';
      for (const p of PRODUCTS) if (flow.state(p.id) === 'buying') dispatch(p.id, { type });
    }
    if (items.length > 0) enqueue(() => sync(items));
  }

  async function accountHash() {
    const bytes = new TextEncoder().encode(installId);
    return hex(await subtle.digest('SHA-256', bytes));
  }

  async function refreshPrices() {
    try {
      const r = await plugin.products({ ids: PRODUCTS.map((p) => p.id) });
      if (r && Array.isArray(r.items)) {
        for (const it of r.items) {
          if (it && isProductId(it.id) && typeof it.price === 'string') prices.set(it.id, { price: it.price });
        }
      }
    } catch { /* prices stay null */ }
  }

  async function init() {
    installId = loadInstallId();
    ent = loadEntitlements(storage);
    const v = await verifiedEntitlements(ent, keys, subtle, installId);
    ownedIds = [];
    for (const r of v.records) if (r.state === 'owned' && !ownedIds.includes(r.product)) ownedIds.push(r.product);
    ownedIds = (await reconcile({ ent, installId, storePurchases: null, post, keys, subtle })).owned;
    for (const pid of ownedIds) dispatch(pid, { type: 'restore_owned' });
    if (!plugin) return;
    try {
      const c = await plugin.connect();
      ready = !!(c && c.ready === true);
    } catch { ready = false; }
    if (disposed) return;
    try {
      const l = plugin.addListener('purchaseUpdate', onPurchaseUpdate);
      Promise.resolve(l).then((h) => { removeListener = h && typeof h.remove === 'function' ? () => h.remove() : null; if (disposed && removeListener) removeListener(); }).catch(() => {});
    } catch { /* no events: resume still reconciles */ }
    if (ready) await refreshPrices();
    await enqueue(() => reconcileFromStore());
  }

  async function reconcileFromStore() {
    let items = [];
    if (plugin && ready) {
      try {
        const r = await plugin.purchases();
        if (r && r.code === 'ok' && Array.isArray(r.items)) items = r.items;
      } catch { items = []; }
    }
    await sync(items);
  }

  const owned = () => ownedIds.slice();
  const has = (capKey) => capabilitiesOf(ownedIds).has(capKey);
  const available = () => !!plugin && ready;

  function products() {
    return PRODUCTS.map((p) => {
      const s = prices.get(p.id);
      const price = s ? s.price : null;
      const o = { id: p.id, title: p.preview.title, blurb: p.preview.blurb, grants: p.grants, price, owned: ownedIds.includes(p.id), state: flow.state(p.id) };
      if (!plugin) o.note = 'android_only';
      else if (price === null) o.note = 'store_unavailable';
      return o;
    });
  }

  async function buy(productId) {
    if (!isProductId(productId)) return { ok: false, code: 'invalid' };
    if (!plugin || !ready || !installId || !subtle) return { ok: false, code: 'unavailable' };
    if (flow.state(productId) === 'owned') return { ok: false, code: 'owned' };
    const r = dispatch(productId, { type: 'buy' });
    if (!r.effects.some((e) => e.type === 'launch_purchase')) return { ok: false, code: 'busy' };
    let code;
    try {
      const res = await plugin.buy({ id: productId, accountHash: await accountHash() });
      if (res && res.launched === true) return { ok: true, code: 'launched' };
      code = res && typeof res.code === 'string' ? res.code : 'error';
    } catch { code = 'error'; }
    if (code === 'canceled') dispatch(productId, { type: 'store_canceled' });
    else if (code === 'already_owned') {
      dispatch(productId, { type: 'store_canceled' });
      enqueue(() => reconcileFromStore());
    } else dispatch(productId, { type: 'store_error' });
    return { ok: false, code };
  }

  const restore = () => enqueue(() => reconcileFromStore());

  /** `gameSeconds` is fixed-step game time, never the wall clock. At most one run per 30 s. */
  function onResume(gameSeconds) {
    if (typeof gameSeconds !== 'number' || !Number.isFinite(gameSeconds)) return Promise.resolve(false);
    if (lastResume !== null && gameSeconds >= lastResume && gameSeconds - lastResume < RESUME_MIN_SECONDS) return Promise.resolve(false);
    lastResume = gameSeconds;
    return enqueue(() => reconcileFromStore()).then(() => true);
  }

  function dispose() {
    disposed = true;
    if (removeListener) { try { removeListener(); } catch { /* ignore */ } removeListener = null; }
  }

  return {
    init, owned, has, products, available,
    state: (productId) => flow.state(productId),
    note: (productId) => notes.get(productId) || '',
    buy, restore, onResume, dispose,
    /** Resolves when queued reconciles finish (tests, and UI that wants to wait). */
    settled: async () => { let q; do { q = queue; await q; } while (q !== queue); },
  };
}
