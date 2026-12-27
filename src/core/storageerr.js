// Telling a full storage from every other storage failure. Pure: no DOM.
// Browsers throw a DOMException named QuotaExceededError (code 22; Firefox
// also NS_ERROR_DOM_QUOTA_REACHED, code 1014) when setItem has no room.
// Anything else (blocked storage, private mode, a passing error) is not a
// reason to delete what the player stored.

/** True for the error a browser throws when storage has no room left. */
export function isQuotaError(e) {
  if (!e) return false;
  return e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED' || e.code === 22 || e.code === 1014;
}
