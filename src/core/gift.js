// The seven day gift (D 2026-12-30): one gift per calendar day played, on a
// ladder of seven that grows to an exclusive on day seven. A missed day only
// pauses the ladder: the step moves when a gift is taken and never falls, so
// nobody is punished for staying away. One optional video doubles the day's
// points. Gifts are spendable points only (wallet grant): never lifetime
// score, records or medals. Pure: the day comes in as a number (core/daily.js
// dayKey), and a clock set back gives nothing because days only move forward.
import { validDay } from './daily.js';

/** Points per step of the ladder; the last step also hands over GIFT_KEY once. */
export const GIFT_POINTS = [300, 400, 500, 650, 800, 1000, 1500];
export const GIFT_DAYS = GIFT_POINTS.length;
/** The day seven exclusive: never priced, never sold, never a video unlock (wallet.js GRANT_ONLY). */
export const GIFT_KEY = 'outfit-sevenday';
export const GIFT_NAME = 'Seven Day shirt';
const MAX_STEPS = 99999;

/** { day: the last day a gift was taken (0 = never), step: gifts taken in all, doubled: today's was doubled }. */
export const defaultGift = () => ({ day: 0, step: 0, doubled: false });

export function sanitizeGift(raw) {
  const g = defaultGift();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return g;
  if (validDay(raw.day)) g.day = raw.day;
  if (Number.isInteger(raw.step) && raw.step > 0) g.step = Math.min(MAX_STEPS, raw.step);
  if (!g.day) g.step = 0;
  g.doubled = raw.doubled === true && g.day > 0;
  return g;
}

/** True when today's gift is still to take. */
export const giftReady = (g, today) => !!g && validDay(today) && today > g.day;
/** The ladder place (1..7) of the next gift to take. */
export const giftStep = (g) => ((g && g.step > 0 ? g.step : 0) % GIFT_DAYS) + 1;
/** The ladder place (1..7) of the gift taken last, 0 before the first. */
export const giftTaken = (g) => (g && g.step > 0 ? ((g.step - 1) % GIFT_DAYS) + 1 : 0);
/** The points of a ladder place (1..7). */
export const giftPoints = (place) => GIFT_POINTS[Math.max(1, Math.min(GIFT_DAYS, place | 0)) - 1];

/**
 * Take today's gift. Returns { place, points, exclusive } (exclusive: this is
 * day seven, hand over GIFT_KEY if it is not owned yet) or null when today's
 * is already taken or the day is not a real one.
 */
export function takeGift(g, today, out = {}) {
  if (!giftReady(g, today)) return null;
  const place = giftStep(g);
  g.day = today;
  g.step = Math.min(MAX_STEPS, g.step + 1);
  g.doubled = false;
  out.place = place;
  out.points = giftPoints(place);
  out.exclusive = place === GIFT_DAYS;
  return out;
}

/** The points one video may add again: today's gift, taken and not doubled yet (else 0). */
export const giftDouble = (g, today) => (g && g.day === today && g.step > 0 && !g.doubled ? giftPoints(giftTaken(g)) : 0);
/** The one-time claim id of a day's doubling (core/rewarded.js keeps it from paying twice). */
export const giftClaim = (day) => 'gift-' + day;
