// Fixed window limiter keyed by string. `now` is injected (ms); the map is
// bounded and the oldest key (insertion order) is evicted when full.
export function createLimiter({ limit = 30, windowMs = 60000, maxKeys = 10000, now = Date.now } = {}) {
  const map = new Map();
  const live = (key, t) => {
    const e = map.get(key);
    return e && t - e.start < windowMs ? e : null;
  };
  return {
    allow(key) {
      const t = now();
      const e = map.get(key);
      if (e && t - e.start < windowMs) {
        if (e.count >= limit) return false;
        e.count++;
        return true;
      }
      if (e) map.delete(key);
      while (map.size >= maxKeys) map.delete(map.keys().next().value);
      map.set(key, { start: t, count: 1 });
      return true;
    },
    /** True when allow(key) would succeed; consumes nothing. */
    has(key) {
      const e = live(key, now());
      return !e || e.count < limit;
    },
    size() {
      return map.size;
    },
  };
}

/*
 * Budget of Google Play lookups (not requests): per client IP, per install id
 * and one global ceiling that protects the Play API quota. take() spends one
 * lookup from all three or from none.
 */
export function createPlayBudget({
  perIp = 60, perInstall = 40, global = 3000, windowMs = 60000, maxKeys = 10000, now = Date.now,
} = {}) {
  const ip = createLimiter({ limit: perIp, windowMs, maxKeys, now });
  const inst = createLimiter({ limit: perInstall, windowMs, maxKeys, now });
  const all = createLimiter({ limit: global, windowMs, maxKeys: 1, now });
  return {
    take(clientIp, installId) {
      const a = `play:${clientIp || 'unknown'}`;
      const b = `play:${installId}`;
      if (!all.has('play') || !ip.has(a) || !inst.has(b)) return false;
      all.allow('play');
      ip.allow(a);
      inst.allow(b);
      return true;
    },
  };
}
