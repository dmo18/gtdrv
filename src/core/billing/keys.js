// Public keys that sign entitlement records (docs/PLAN_BILLING.md, "Wire contract").
// Shape: { keyId: 'SPKI DER, standard base64' }.
//
// Production key ids and SPKI base64 are added once the owner's server key
// exists (generated on the host; only the public half comes here). Never ship
// a key whose private half is in the repo. Tests inject their own keys.
export const PUBLIC_KEYS = Object.freeze({});
