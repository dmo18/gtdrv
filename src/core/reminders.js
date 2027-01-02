// Come-back reminders (D 2027-01-01: "no way off the app notifying the user to
// come back and play again"). The phone itself shows at most one reminder a
// day, only after the player allowed it, each naming a real reward that is
// waiting: the seven day gift, the day's Daily Three, the weekly special, a
// new season. Nothing is ever lost by staying away, so no reminder says so:
// no countdowns, no "last chance". A player who stays away hears from the
// game on days 1, 3, 7, 14 and 30 after the last session, then never again.
// Nothing between 9 PM and 9 AM. No server, no account, nothing collected.
//
// Pure: the day comes in as a number (core/daily.js dayKey) and the texts of
// other systems as small functions, so every rule is proven in node tests.
// The Android side is systems/reminders.js.
import { validDay } from './daily.js';
import { dayNumber, weekOf } from './special.js';
import { giftStep, giftPoints, GIFT_DAYS, GIFT_NAME } from './gift.js';
import { seasonOf, seasonPaint } from './season.js';
import { SEASON_PAINTS } from './custom.js';

/** Days after the last session a reminder is shown. After the last one the game stays silent. */
export const OFFSETS = [1, 3, 7, 14, 30];
/** One fixed id per place in OFFSETS: scheduling again replaces, it never adds. */
export const REMINDER_IDS = OFFSETS.map((_, i) => 7101 + i);
/** Android's two categories: a player can mute one in the phone's settings and keep the other. */
export const CH_DAILY = 'daily';
export const CH_NEWS = 'news';
export const CHANNELS = [
  { id: CH_DAILY, name: 'Daily gift and Daily Three', description: 'One reminder when your gift or the Daily Three is ready.' },
  { id: CH_NEWS, name: 'Specials and seasons', description: 'The weekly special and new seasons.' },
];
/** Screens a tapped reminder may open (ui/menu.js ids); '' opens the game as it is. */
export const OPEN_TARGETS = ['gift', 'daily', 'season', ''];
export const TITLE_MAX = 40;
export const BODY_MAX = 90;
/** Never before 9:00 and never after 20:30, local time. */
export const EARLIEST_MIN = 9 * 60;
export const LATEST_MIN = 20 * 60 + 30;
/** Before the phone has seen three sessions: half past six in the evening. */
export const DEFAULT_MIN = 18 * 60 + 30;
const LEARN_AFTER = 3;
const HOUR_CAP = 9999;
const COUNT_CAP = 1e9;
/** A season's last step within this many points of play counts as "in reach" (one good session). */
export const PAINT_REACH = 5000;

const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/**
 * { on: the player turned reminders on, asked: the player was offered them once,
 *   hours: sessions started in each hour of the day (the usual hour is learned on the phone),
 *   offered, granted, scheduled, opened: counts for the tester's report, never sent anywhere }.
 */
export const defaultReminders = () => ({ on: false, asked: false, hours: new Array(24).fill(0), offered: 0, granted: 0, scheduled: 0, opened: 0 });

export function sanitizeReminders(raw) {
  const r = defaultReminders();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return r;
  r.on = raw.on === true;
  r.asked = raw.asked === true || r.on;
  if (Array.isArray(raw.hours) && raw.hours.length === 24) {
    for (let i = 0; i < 24; i++) {
      const v = raw.hours[i];
      if (Number.isInteger(v) && v > 0) r.hours[i] = Math.min(HOUR_CAP, v);
    }
  }
  for (const k of ['offered', 'granted', 'scheduled', 'opened']) {
    if (Number.isInteger(raw[k]) && raw[k] > 0) r[k] = Math.min(COUNT_CAP, raw[k]);
  }
  return r;
}

/** A session began in this hour of the day (0..23). */
export function noteSession(r, hour) {
  if (!r || !Number.isInteger(hour) || hour < 0 || hour > 23) return;
  r.hours[hour] = Math.min(HOUR_CAP, r.hours[hour] + 1);
}

/** The minute of the day a reminder is shown: the hour the player plays most, kept inside the day's window. */
export function usualMinute(r) {
  let total = 0, best = -1;
  if (r && Array.isArray(r.hours)) {
    for (let h = 0; h < 24; h++) {
      total += r.hours[h];
      // a tie goes to the hour nearer the evening default
      if (r.hours[h] > 0 && (best < 0 || r.hours[h] > r.hours[best] || (r.hours[h] === r.hours[best] && Math.abs(h - 18) < Math.abs(best - 18)))) best = h;
    }
  }
  if (total < LEARN_AFTER || best < 0) return DEFAULT_MIN;
  return Math.max(EARLIEST_MIN, Math.min(LATEST_MIN, best * 60));
}

/** The day key `n` days after `day` (calendar days: no clock, no time zone). */
export function addDays(day, n) {
  const d = new Date(Date.UTC(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, (day % 100) + n));
  return d.getUTCFullYear() * 10000 + (d.getUTCMonth() + 1) * 100 + d.getUTCDate();
}

const fits = (title, body) => title.length <= TITLE_MAX && body.length <= BODY_MAX;
const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

/**
 * The reminders to hand to the phone when the player was last in the game on
 * `today`. Returns [] when reminders are off, in the testing profile or on a
 * bad day. Each: { id, day, minute, title, body, channel, open }.
 *
 * input:
 *   today        day key of the last session (now)
 *   r            the saved reminders state
 *   testMode     the testing profile never gets one (it has no gift and no season)
 *   gift         the saved gift state (core/gift.js)
 *   shirtOwned   the day seven exclusive is already owned
 *   dailyText(day)    the first of that day's Daily Three as words ("Ocean Drive jump in a Redtail"), or ''
 *   specialName(day)  the car on special in that day's week, or ''
 *   specialPercent    how much cheaper it is (a whole number)
 *   paintLeft    points of play to this season's paint, 0 when owned or there is no season
 */
export function planReminders(input) {
  const out = [];
  const { today, r } = input || {};
  if (!r || !r.on || input.testMode || !validDay(today)) return out;
  const minute = usualMinute(r);
  const step = giftStep(input.gift);
  const pts = fmt(giftPoints(step));
  const shirt = step === GIFT_DAYS && !input.shirtOwned;
  const daily = (day) => (typeof input.dailyText === 'function' ? String(input.dailyText(day) || '') : '');
  const special = (day) => (typeof input.specialName === 'function' ? String(input.specialName(day) || '') : '');
  const off = Number.isInteger(input.specialPercent) && input.specialPercent > 0 ? input.specialPercent : 0;
  const giftLine = () => (shirt
    ? { title: 'Day ' + step + ' gift is ready', body: fmt(giftPoints(step)) + ' points and the ' + GIFT_NAME + ' are waiting in South Beach.', channel: CH_DAILY, open: 'gift' }
    : { title: 'Day ' + step + ' gift is ready', body: pts + ' points are waiting for you in South Beach.', channel: CH_DAILY, open: 'gift' });
  const dailyLine = (day) => {
    const t = daily(day);
    if (!t) return null;
    const m = { title: "Today's Daily Three", body: cap(t) + ', and two more. Your Day ' + step + ' gift is ready too.', channel: CH_DAILY, open: 'daily' };
    if (fits(m.title, m.body)) return m;
    m.body = cap(t) + ', and two more.';
    return fits(m.title, m.body) ? m : null;
  };
  for (let i = 0; i < OFFSETS.length; i++) {
    const n = OFFSETS[i];
    const day = addDays(today, n);
    if (!validDay(day)) continue;
    let m = null;
    if (n === 1) {
      // The day after: the gift and the Daily Three take turns, so the words change from day to day.
      const left = input.paintLeft > 0 && input.paintLeft <= PAINT_REACH && seasonOf(day) === seasonOf(today) ? Math.ceil(input.paintLeft) : 0;
      if (shirt) m = giftLine();
      else if (dayNumber(day) % 2 === 0) m = left ? { title: 'Season paint in reach', body: fmt(left) + " points of play to this season's paint. Your Day " + step + ' gift is ready too.', channel: CH_NEWS, open: 'season' } : dailyLine(day);
    } else if (n === 3) {
      m = { title: 'Your Day ' + step + ' gift is still here', body: 'It does not expire: ' + pts + ' points whenever you want them.', channel: CH_DAILY, open: 'gift' };
    } else if (n === 7) {
      const car = weekOf(day) > 0 ? special(day) : '';
      if (car && off) m = { title: 'This week at Coral Motors', body: 'The ' + car + ' is ' + off + '% off through Sunday.', channel: CH_NEWS, open: '' };
      if (!m || !fits(m.title, m.body)) m = dailyLine(day);
    } else if (n === 14) {
      const s = seasonOf(day);
      if (s > seasonOf(today)) m = { title: 'A new season started', body: 'A new paint is on the free track: ' + SEASON_PAINTS[seasonPaint(s)][0] + '.', channel: CH_NEWS, open: 'season' };
      if (!m || !fits(m.title, m.body)) m = dailyLine(day);
    } else {
      m = { title: 'South Beach is still here', body: 'Your Day ' + step + ' gift and your garage are waiting whenever you want a drive.', channel: CH_DAILY, open: '' };
    }
    if (!m || !fits(m.title, m.body)) m = giftLine();
    out.push({ id: REMINDER_IDS[i], day, minute, title: m.title, body: m.body, channel: m.channel, open: m.open });
  }
  return out;
}
