# Plan: secure Google Play purchases

Roadmap priority 5. Branch `claude/project-thread-fjg5an`, PR only, never merged by this work.
Planned by Fable (architect), 2026-12-08. Status of each task is in the PR description.

## Decisions

| Topic | Decision | Reason |
|---|---|---|
| Verification API | `purchases.productsv2.getproductpurchasev2`, then `purchases.products.acknowledge` (field names confirmed against live docs before coding) | One call gives state, obfuscated account id and test flag |
| Signature | ECDSA P-256 / SHA-256 | Works in old Android WebViews and node; Ed25519 does not everywhere |
| Record | `{v, store:'play', product, installId, tokenHash, state, issuedAt, keyId}` + signature | Bound to one install; `keyId` allows rotation; `store` leaves room for StoreKit |
| Trust limits | Signature stops localStorage edits and copying records; a patched APK or rooted device can still bypass | No client check can stop that; content is cosmetic |
| Offline | Records never expire by clock; revalidated whenever online | Offline play is promised; a refunded player who stays offline keeps the item |
| Identity | Random 128 bit install id under its own key; `obfuscatedAccountId` = its SHA-256. No accounts, email or ad id | Minimum data |
| Restore | Client sends tokens from `queryPurchasesAsync`; server re-verifies and issues a record for this install; max 10 installs per token | Google account is the real owner; cap limits sharing |
| Pending | Granted only when the server sees PURCHASED; client shows "pending" and retries on purchase event, resume, connect | Slow payment methods |
| Duplicates | Server stores token hashes only; verification idempotent; token seen with another product or package is rejected | Blocks replay |
| Refund | Voided purchases poll + RTDN push mark token revoked; next reconcile returns a signed revocation | Save and wallet never touched |
| Acknowledge | Server side, after verify and store; also on RTDN ONE_TIME_PRODUCT_PURCHASED (re-checked with Play, stored owned with no installs, acked), so a pending purchase that completes while the app stays closed is not auto refunded | If server is down Google auto refunds after 3 days (needs uptime alert) |
| Client storage | Key `ent.v1`, sanitized field by field, never imported by `save.js`, untouched by save reset | Kept apart from saves |
| Server storage | Interface: memory (tests), file (local), Firestore over REST (production) | No dependencies, scales to zero |
| Product IDs | `pack_supporter_01`, `pack_livery_01` | Independent of title; Play ids are permanent |
| Network | Native plugin makes the HTTPS calls to one host fixed at build time; WebView CSP unchanged; adds INTERNET permission | Smallest exception to the offline rule |
| Later hooks | Reserved capability `noAds`; store-neutral adapter | Rewarded ads and StoreKit slot in later, not built now |

Points stay unlimited (1e9 start), so paid items are real-money only, permanent, previewable cosmetics. No loot boxes, premium currency or consumables.

## Tasks

Review is one tier up (Sonnet by Opus, Opus by Fable).

| # | Task | Files | Check | Model |
|---|---|---|---|---|
| **M1** | **Client core** | | | |
| 1.1 | Catalog and capabilities | `src/core/billing/catalog.js` | ids frozen, no clash with wallet `PRICES` | Sonnet |
| 1.2 | Entitlement store + sanitize | `src/core/billing/entitlements.js` | fuzz never throws or grants; save.js does not import it | Sonnet |
| 1.3 | Record verification (injected verifier) | `src/core/billing/verify.js` | tamper, wrong install, unknown key, bad sig rejected (node P-256 vectors) | Opus |
| 1.4 | Purchase state machine | `src/core/billing/flow.js` | table test over every state and event | Opus |
| 1.5 | Reconciliation | `src/core/billing/reconcile.js` | offline keeps, online grants and revokes idempotently | Opus |
| **M2** | **Server** | | | |
| 3.1 | Validation, rate limit, storage interface | `server/*` (no deps) | malformed and oversized input rejected; limits | Sonnet |
| 3.2 | Play client, verify, sign, acknowledge | `server/play.js`, `server/verify.js` | fake Play API: pending, wrong package or product, reused token, ack retry, no secrets in logs | Opus |
| 3.3 | Voided poll + RTDN endpoint | `server/voided.js` | push JWT checked; idempotent revoke | Opus |
| 3.4 | Firestore REST adapter + Dockerfile | `server/store-firestore.js` | shared contract tests with memory store | Sonnet |
| **M3** | **Android and adapter** | | | |
| 2.1 | Capacitor plugin, Billing 9.1.0 | `android/.../com/ssi18/billing/BillingPlugin.java`, gradle, manifest, MainActivity (1 line) | Opus review; gradle build; device test 4.2 | Opus |
| 2.2 | JS adapter | `src/systems/billing.js` | unavailable without plugin; fake plugin test; smoke | Sonnet |
| **M4** | **Docs and review** | | | |
| 4.1 | Owner guide, data safety, threat model | `docs/BILLING.md` | read through | Sonnet |
| 4.3 | Independent security review | none | no high findings open | Fable |
| 4.2 | Device test with license testers | none | buy, pending, refund, restore on internal track | owner + Opus (later) |

Not touched: `src/game.js`, menus, `docs/STATUS.md`, `docs/PLAN.md`, version files (0.22.0 is shipping there).

Run cap: 17 tasks, 1.5M delegated tokens.

## Security items

Secrets never in repo or logs (token hashes only). Server checks package, product, state, obfuscated account id; test purchases refused in production unless flagged. 4 KB body cap, product allowlist, rate limits (requests per IP and install; Play lookups per IP, install and global, over budget answered `busy`), constant-time compares. RTDN Google JWT and audience checked. HTTPS only, one fixed host, no redirects. Client grants only from a verified signed record. Least privilege service account; key rotation by `keyId`. Uptime alert for the 3 day auto refund.

## Owner decisions

D decided 2026-12-08: package switches to com.ssi18.palmjacked (done on the rebrand branch); Cloud Run + Firestore; Supporter pack 3.99 USD and Livery pack 1 1.99 USD; accept rooted or patched bypass for cosmetics; accept that a refunded player who stays offline keeps the item until online.

## Owner questions as asked (recommended answer first)

1. Switch package to `com.ssi18.palmjacked` before creating products: yes.
2. Hosting: Cloud Run + Firestore in one Google Cloud project (estimate 0 to 2 USD a month at launch, not a quote).
3. Launch products: supporter pack 3.99 USD, livery pack 1.99 USD.
4. Accept rooted or patched bypass (cosmetic content): yes; Play Integrity later if abused.
5. Refunded players who stay offline keep the item: accept.
6. Service account with "view financial data" + "manage orders": owner creates it, key in host secret manager.
7. Record signing key generated on the host; only the public key in the repo.
8. Data safety: purchase history processed, not shared, no account.
9. Server URL: default Cloud Run URL at first.
10. Web build: paid items show "available in the Android app".

## Wire contract (client, server and plugin all follow this)

- Install id: 32 lowercase hex chars (128 random bits), stored under key `ent.install`. `accountHash` = SHA-256 hex of the install id, sent to Play as `obfuscatedAccountId`.
- Account check: a purchase whose `obfuscatedAccountId` differs from this install's hash is a restore, not an error (the app always sets the id, so every reinstall differs). It is granted within the 10 install cap; the install whose hash matches is granted even when the cap is full.
- Token hash: SHA-256 hex of the Play purchase token. The server stores only hashes.
- Record fields, in this exact order: `v` (1), `store` ('play'), `product` (catalog id), `installId`, `tokenHash`, `state` ('owned' or 'revoked'), `issuedAt` (server ms, informational only), `keyId` (string, `[a-z0-9-]{1,32}`).
- Signed bytes: UTF-8 of `JSON.stringify([v, store, product, installId, tokenHash, state, issuedAt, keyId])`.
- Signature: ECDSA P-256 SHA-256, IEEE P1363 form (64 bytes r||s, what WebCrypto produces; node uses `dsaEncoding: 'ieee-p1363'`), base64url without padding, field `sig`.
- Public keys: client holds `{ keyId: spki base64 }` in `src/core/billing/keys.js` (placeholder dev key until the owner's host key exists).
- Endpoint `POST /v1/verify`, JSON body max 4 KB: `{ installId, purchases: [{ product, token }], known?: [{ product, tokenHash }] }`, at most 20 of each, at least one entry overall. `known` lists owned records the client holds, so a refund still arrives after Play stops listing the purchase; the server answers `known` only from its own store and only with revocations. Response `{ records: [record + sig], pending: [product], rejected: [{ product, reason }] }`. Reason `busy` (Play lookup budget used up) means retry later, not a failure. Used for a new purchase, restore and reconcile alike (idempotent).
- Endpoint `POST /v1/rtdn` (PubSub push, Google JWT checked) and `POST /v1/voided-poll` (scheduler, bearer JWT checked).
- Pending purchases are never signed; the client keeps them as pending only in memory and the plugin re-reports them.
