// Fixed window limiter keyed by string. `now` is injected (ms); the map is
// bounded and the oldest key (insertion order) is evicted when full.
export function createLimiter({ limit = 30, windowMs = 60000, maxKeys = 10000, now = Date.now } = {}) {
  const map = new Map();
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
    size() {
      return map.size;
    },
  };
}
