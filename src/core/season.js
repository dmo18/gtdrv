// Four week seasons (D 2026-12-30): a free reward track that every player
// walks by playing. The track counts the points play earned since the season
// began (the lifetime score's growth: no new currency, nothing to buy), pays
// spendable points at each step and ends in the season's own car paint
// (core/custom.js SEASON_PAINTS). A new season starts the count again; what
// was earned and every paint stay. A missed season loses nothing a player
// had: its paint comes around again. Pure: the day comes in as a number.
import { validDay } from './daily.js';
import { dayNumber } from './special.js';
import { SEASON_PAINTS } from './custom.js';

export const SEASON_DAYS = 28;
/** The steps: play points earned in the season, and the spendable points each pays. The last also hands over the paint. */
export const TIERS = [
  { need: 5000, points: 500 }, { need: 15000, points: 1000 }, { need: 30000, points: 1500 },
  { need: 50000, points: 2500 }, { need: 80000, points: 4000 }, { need: 120000, points: 5000 },
];
export const TIER_COUNT = TIERS.length;
const MAX_TOTAL = 1e12;

/** The season a day is in (seasons start on a Monday), 0 for a bad day. */
export const seasonOf = (day) => (validDay(day) ? Math.floor((dayNumber(day) + 3) / SEASON_DAYS) : 0);
/** Days the season still has, today included. */
export const seasonDaysLeft = (day) => (validDay(day) ? SEASON_DAYS - ((dayNumber(day) + 3) % SEASON_DAYS) : 0);
/** The paint (SEASON_PAINTS index) a season ends in. */
export const seasonPaint = (id) => ((id % SEASON_PAINTS.length) + SEASON_PAINTS.length) % SEASON_PAINTS.length;

/** { id: the season, base: the lifetime score when it began for this player, claimed: steps paid, paints: [indexes owned] }. */
export const defaultSeason = () => ({ id: 0, base: 0, claimed: 0, paints: [] });

export function sanitizeSeason(raw) {
  const s = defaultSeason();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (Number.isInteger(raw.id) && raw.id > 0 && raw.id < 1e6) s.id = raw.id;
  if (typeof raw.base === 'number' && Number.isFinite(raw.base) && raw.base > 0 && s.id) s.base = Math.min(MAX_TOTAL, Math.floor(raw.base));
  if (Number.isInteger(raw.claimed) && raw.claimed > 0 && s.id) s.claimed = Math.min(TIER_COUNT, raw.claimed);
  if (Array.isArray(raw.paints)) {
    for (let i = 0; i < raw.paints.length && i < 64; i++) {
      const j = raw.paints[i];
      if (Number.isInteger(j) && j >= 0 && j < SEASON_PAINTS.length && !s.paints.includes(j)) s.paints.push(j);
    }
  }
  return s;
}

/** Move to the season of `day` when it is a later one (seasons never go back). True when a new season began. */
export function rollSeason(s, day, total) {
  const id = seasonOf(day);
  if (!(id > s.id)) return false;
  s.id = id;
  s.base = Math.max(0, Math.floor(total) || 0);
  s.claimed = 0;
  return true;
}

/** Play points earned this season. */
export const seasonEarned = (s, total) => Math.max(0, (Math.floor(total) || 0) - s.base);
/** Steps reached (0..TIER_COUNT). */
export function tiersReached(s, total) {
  const e = seasonEarned(s, total);
  let n = 0;
  while (n < TIER_COUNT && e >= TIERS[n].need) n++;
  return n;
}

/**
 * Pay the next reached, unpaid step. Returns { tier (1..), points, paint }
 * into `out` (paint: the SEASON_PAINTS index newly handed over, -1 for none)
 * or null when nothing is due. The caller adds the points to the wallet.
 */
export function claimTier(s, total, out = {}) {
  if (!s.id || s.claimed >= tiersReached(s, total)) return null;
  const t = TIERS[s.claimed];
  s.claimed += 1;
  out.tier = s.claimed;
  out.points = t.points;
  out.paint = -1;
  if (s.claimed === TIER_COUNT) {
    const j = seasonPaint(s.id);
    if (!s.paints.includes(j)) { s.paints.push(j); out.paint = j; }
  }
  return out;
}
