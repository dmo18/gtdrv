/*
 * Android Publisher API v3 client (only the three calls the server needs).
 *
 * Checked against the live Google docs on 2026-12-08:
 *   https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2
 *   https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.productsv2/getproductpurchasev2
 *   https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.products/acknowledge
 *   https://developers.google.com/android-publisher/api-ref/rest/v3/purchases.voidedpurchases/list
 *   https://developer.android.com/google/play/billing/rtdn-reference
 *   https://docs.cloud.google.com/pubsub/docs/authenticate-push-subscriptions
 *
 * Facts relied on:
 * - ProductPurchaseV2 (GET .../purchases/productsv2/tokens/{token}) has top level
 *   productLineItem[] ({ productId, productOfferDetails }), purchaseStateContext
 *   .purchaseState (PURCHASE_STATE_UNSPECIFIED | PURCHASED | CANCELLED | PENDING),
 *   testPurchaseContext (set only for test purchases), orderId,
 *   obfuscatedExternalAccountId (top level, only if the app set it) and
 *   acknowledgementState (ACKNOWLEDGEMENT_STATE_PENDING | ACKNOWLEDGEMENT_STATE_ACKNOWLEDGED).
 *   It has NO packageName field: the package is fixed by the URL, and a token
 *   from another app is answered with an error.
 * - Acknowledge: POST .../purchases/products/{productId}/tokens/{token}:acknowledge,
 *   optional body { developerPayload }, empty response.
 * - Voided list: GET .../purchases/voidedpurchases?startTime=ms&token=&maxResults=&type=0.
 *   startTime may not be older than 30 days and is ignored when a page token is set.
 *   Response { voidedPurchases: [{ purchaseToken, orderId, voidedTimeMillis, ... }],
 *   tokenPagination: { nextPageToken } }.
 *
 * Errors are thrown as { code } only; response bodies are never read into
 * errors or logs. Codes: 'invalid' (400, 404, 410: the token is not a valid
 * purchase of this app), 'upstream' (network, timeout, 401, 403, 429, 5xx,
 * unreadable body).
 */
const BASE = 'https://androidpublisher.googleapis.com/androidpublisher/v3/applications/';

export function playError(code, status = 0) {
  return Object.assign(new Error(code), { code, status });
}

export function createPlayClient({ packageName, getAccessToken, fetch = globalThis.fetch, timeoutMs = 10000 }) {
  if (typeof packageName !== 'string' || !packageName) throw new Error('packageName required');
  const app = BASE + encodeURIComponent(packageName);

  async function call(method, url, body) {
    let auth;
    try {
      auth = await getAccessToken();
    } catch {
      throw playError('upstream');
    }
    const headers = { authorization: `Bearer ${auth}`, accept: 'application/json' };
    if (body !== undefined) headers['content-type'] = 'application/json';
    let res;
    try {
      res = await fetch(url, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        redirect: 'error',
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch {
      throw playError('upstream');
    }
    if (!res.ok) {
      const s = res.status;
      throw playError(s === 400 || s === 404 || s === 410 ? 'invalid' : 'upstream', s);
    }
    if (method !== 'GET') return null;
    try {
      const j = await res.json();
      if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('shape');
      return j;
    } catch {
      throw playError('upstream', res.status);
    }
  }

  return {
    getPurchase(token) {
      return call('GET', `${app}/purchases/productsv2/tokens/${encodeURIComponent(token)}`);
    },
    async acknowledge(productId, token) {
      await call('POST',
        `${app}/purchases/products/${encodeURIComponent(productId)}/tokens/${encodeURIComponent(token)}:acknowledge`,
        {});
    },
    async listVoided({ startTime, pageToken } = {}) {
      const q = new URLSearchParams({ type: '0', maxResults: '1000' });
      if (pageToken) q.set('token', String(pageToken));
      else if (Number.isFinite(startTime)) q.set('startTime', String(Math.floor(startTime)));
      const j = await call('GET', `${app}/purchases/voidedpurchases?${q}`);
      const items = Array.isArray(j.voidedPurchases) ? j.voidedPurchases : [];
      const next = j.tokenPagination && typeof j.tokenPagination.nextPageToken === 'string'
        ? j.tokenPagination.nextPageToken : null;
      return { items, nextPageToken: next || null };
    },
  };
}
