// Paid catalog (docs/PLAN_BILLING.md). Pure data and lookups: no DOM, no three.js.
//
// Rules: real money only, permanent, previewable cosmetics. No consumables,
// no premium currency, no loot boxes. Points stay free and unlimited.
// Product ids are permanent in Play Console: never rename or reuse one.

export const PRODUCT_ID_RE = /^[a-z0-9][a-z0-9_.]{0,39}$/;

// Capability keys a product can grant. `cap.noads` is reserved: no product
// grants it yet. It is the hook for a future opt-in rewarded ads or
// remove-ads offer. Nothing reads it today and no ads are built.
export const CAPS = Object.freeze({
  LIVERY_SUNSET: 'cap.livery.sunset',
  LIVERY_CORAL: 'cap.livery.coral',
  LIVERY_LAGOON: 'cap.livery.lagoon',
  LIVERY_PALM: 'cap.livery.palm',
  BADGE_SUPPORTER: 'cap.badge.supporter',
  NOADS: 'cap.noads',
});

const def = (id, grants, title, blurb) => Object.freeze({
  id,
  kind: 'permanent',
  grants: Object.freeze(grants),
  preview: Object.freeze({ title, blurb }),
});

export const PRODUCTS = Object.freeze([
  def('pack_supporter_01',
    [CAPS.BADGE_SUPPORTER, CAPS.LIVERY_SUNSET, CAPS.LIVERY_CORAL],
    'Supporter Pack',
    'A shiny beach-club badge plus two warm paint jobs, sunset and coral. Thanks for keeping the radio on.'),
  def('pack_livery_01',
    [CAPS.LIVERY_LAGOON, CAPS.LIVERY_PALM, CAPS.LIVERY_SUNSET],
    'Lagoon Livery Pack',
    'Cool lagoon blue, palm green and a sunset fade. Cosmetic only, yours for keeps.'),
]);

const byId = new Map(PRODUCTS.map((p) => [p.id, p]));

export const isProductId = (id) => typeof id === 'string' && byId.has(id);
export const productById = (id) => (typeof id === 'string' ? byId.get(id) || null : null);

/** Deduped capability keys granted by the given product ids (unknown ids ignored). */
export function capabilitiesOf(productIds) {
  const out = new Set();
  if (!Array.isArray(productIds)) return out;
  for (const id of productIds) {
    const p = productById(id);
    if (p) for (const c of p.grants) out.add(c);
  }
  return out;
}
