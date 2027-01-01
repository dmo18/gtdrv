// Come-back reminders at work (core/reminders.js; D 2027-01-01). Only the
// Android app can show one: a web page cannot leave a note for the time it
// is closed without a push server, and the game has none. Everything here is
// a no-op in a browser, in an app build without the plugin and in the
// testing profile.
//
// The phone holds the reminders (the Capacitor local notifications plugin,
// inexact alarms: no exact alarm permission is asked for or used). Each time
// the game starts and each time it goes to the background, the set is worked
// out again from the save and replaces the old one, so a player who played
// today hears nothing today. Android's own permission question is shown only
// after the player taps the button that offers reminders (ui/giftscreen.js,
// or the Settings row), never at launch and never over play.
//
// Provider (nativeReminders, or a fake in tests); every call resolves, none throws:
//   check()            'granted', 'denied' or 'prompt'
//   ask()              the same, after Android's question
//   replace(ids, list) cancels `ids`, then schedules list: [{ id, title, body, at (ms), channel, open }]
//   cancel(ids)
//   channels(list)     makes Android's categories (core/reminders.js CHANNELS)
//   onTap(fn)          fn(open) when the player opened the game from a reminder
// No DOM at import.
import { nativeBridge } from '../ui/fileout.js';
import { dayKey } from '../core/daily.js';
import { TIERS, TIER_COUNT } from '../core/season.js';
import { defaultReminders, planReminders, noteSession, REMINDER_IDS, CHANNELS, OPEN_TARGETS } from '../core/reminders.js';

const PLUGIN = 'LocalNotifications';
const ICON = 'ic_stat_palm'; // android/native/app/src/main/res/drawable
const ICON_COLOR = '#19C3C0';
const SOON_MS = 60000; // a time this near (or past) is not worth a reminder

/** The Android app's reminders, or null (a browser, or an app build without the plugin). */
export function nativeReminders(win) {
  const cap = nativeBridge(win);
  if (!cap) return null;
  try {
    if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable(PLUGIN)) return null;
  } catch {
    return null;
  }
  const call = async (method, args) => {
    try {
      return (await cap.nativePromise(PLUGIN, method, args || {})) || {};
    } catch {
      return null;
    }
  };
  const state = (res) => (res && res.display === 'granted' ? 'granted' : res && res.display === 'denied' ? 'denied' : 'prompt');
  const idList = (ids) => ({ notifications: ids.map((id) => ({ id })) });
  return {
    check: async () => state(await call('checkPermissions')),
    ask: async () => state(await call('requestPermissions')),
    cancel: async (ids) => { await call('cancel', idList(ids)); },
    channels: async (list) => {
      for (const c of list) await call('createChannel', { id: c.id, name: c.name, description: c.description, importance: 3, visibility: 1 });
    },
    replace: async (ids, list) => {
      await call('cancel', idList(ids));
      if (!list.length) return true;
      // isExactNotification false: the phone picks the moment near `at`, and the plugin never opens
      // Android's exact alarm settings. The app holds no exact alarm permission (AndroidManifest.xml).
      const res = await call('schedule', { notifications: list.map((n) => ({
        id: n.id, title: n.title, body: n.body, channelId: n.channel, smallIcon: ICON, iconColor: ICON_COLOR, autoCancel: true,
        isExactNotification: false, schedule: { at: new Date(n.at).toISOString(), allowWhileIdle: true }, extra: { open: n.open },
      })) });
      return !!res;
    },
    onTap: (fn) => {
      try {
        if (typeof cap.addListener !== 'function') return;
        cap.addListener(PLUGIN, 'localNotificationActionPerformed', (ev) => {
          const x = ev && ev.notification && ev.notification.extra;
          fn(x && typeof x.open === 'string' ? x.open : '');
        });
      } catch {
        // no listener: a tapped reminder just opens the game
      }
    },
  };
}

/** Local time of a day key and a minute of that day, in ms. */
const localMs = (day, minute) => new Date(Math.floor(day / 10000), Math.floor(day / 100) % 100 - 1, day % 100, Math.floor(minute / 60), minute % 60, 0, 0).getTime();

/**
 * opts: provider (above, or null), now() (a Date; injectable), atTitle() (true
 * while the title covers the game: a tapped reminder waits for play to start),
 * toMs(day, minute) (tests).
 */
export function createReminders(game, opts = {}) {
  const provider = opts.provider || null;
  const now = typeof opts.now === 'function' ? opts.now : () => new Date();
  const atTitle = typeof opts.atTitle === 'function' ? opts.atTitle : () => false;
  const toMs = typeof opts.toMs === 'function' ? opts.toMs : localMs;
  const available = !!provider && !game.testMode;
  const state = () => {
    const p = game.progress;
    if (!p) return null;
    if (!p.reminders || typeof p.reminders !== 'object') p.reminders = defaultReminders();
    return p.reminders;
  };
  const save = () => { if (game.loopSave) game.loopSave(); else if (game.events) game.events.emit('progress'); };
  const today = () => (typeof game.adDay === 'function' ? game.adDay() : dayKey(now()));
  let granted = false; // what Android said last
  let chain = Promise.resolve();
  let pendingOpen = null;
  let channelsMade = false;

  // What the other systems have waiting, as words (each guarded: a missing system only shortens the list).
  function input() {
    const r = state(), p = game.progress;
    const se = game.season;
    let paintLeft = 0;
    if (se && se.on && !se.paintOwned) paintLeft = Math.max(0, TIERS[TIER_COUNT - 1].need - se.earned);
    return {
      today: today(), r, testMode: !!game.testMode,
      gift: p ? p.gift : null,
      shirtOwned: !!(game.gift && game.gift.shirtOwned),
      dailyText: (day) => {
        const d = game.daily;
        const picks = d && typeof d.picksFor === 'function' ? d.picksFor(day) : null;
        const f = picks && picks[0];
        return f && f.ev && f.twist ? f.ev.name + ' ' + f.twist.text : '';
      },
      specialName: (day) => (game.special && typeof game.special.nameOn === 'function' ? game.special.nameOn(day) : ''),
      specialPercent: game.special ? game.special.percent : 0,
      paintLeft,
    };
  }

  /** The list the phone would get now (tests and the report read it). */
  function plan() {
    const t = now().getTime();
    const list = planReminders(input());
    const out = [];
    for (const n of list) {
      const at = toMs(n.day, n.minute);
      if (at > t + SOON_MS) out.push({ id: n.id, title: n.title, body: n.body, at, channel: n.channel, open: n.open });
    }
    return out;
  }

  // One piece of work after the other: a start and a leave never cross.
  const queue = (fn) => {
    chain = chain.then(fn).catch(() => {});
    return chain;
  };

  /** Work the set out again and hand it to the phone. Resolves to the number scheduled. */
  function sync() {
    if (!available) return Promise.resolve(0);
    return queue(async () => {
      const r = state();
      if (!r || !r.on) return 0;
      // Never schedule without the permission: the plugin would show Android's question by itself.
      granted = (await provider.check()) === 'granted';
      if (!granted) return 0;
      if (!channelsMade) { await provider.channels(CHANNELS); channelsMade = true; }
      const list = plan();
      const ok = await provider.replace(REMINDER_IDS, list);
      if (ok && list.length) r.scheduled = Math.min(1e9, r.scheduled + 1);
      return ok ? list.length : 0;
    });
  }

  /** The player asked for reminders: Android's question, then the first set. Resolves true when they are on. */
  function enable() {
    if (!available) return Promise.resolve(false);
    return queue(async () => {
      const r = state();
      if (!r) return false;
      r.asked = true;
      r.offered = Math.min(1e9, r.offered + 1);
      const res = await provider.ask();
      granted = res === 'granted';
      if (granted) {
        r.on = true;
        r.granted = Math.min(1e9, r.granted + 1);
      }
      save();
      return granted;
    }).then((ok) => (ok ? sync().then(() => true) : false));
  }

  /** The player turned them off: nothing stays on the phone. */
  function disable() {
    const r = state();
    if (r) { r.on = false; r.asked = true; }
    save();
    if (!available) return Promise.resolve();
    return queue(() => provider.cancel(REMINDER_IDS));
  }

  if (available) {
    const r = state();
    if (r) noteSession(r, now().getHours());
    provider.onTap((open) => {
      const s = state();
      if (s) s.opened = Math.min(1e9, s.opened + 1);
      pendingOpen = OPEN_TARGETS.includes(open) ? open : '';
    });
    provider.check().then((res) => { granted = res === 'granted'; }).catch(() => {});
    sync();
    // Leaving the game: the set for the days ahead. The Android WebView only sends pagehide (MainActivity).
    const leave = () => { sync(); };
    if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => { if (document.hidden) leave(); });
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('pagehide', leave);
    // A gift taken moves the ladder: tomorrow's words change with it.
    if (game.events && game.events.on) game.events.on('gift', () => { sync(); });
  }

  return {
    name: 'reminders',
    // A tapped reminder opens its screen once play runs: never over the title, never mid-mission flow
    // (the menu only pauses, as the pause button does).
    update() {
      if (pendingOpen === null || atTitle()) return;
      const id = pendingOpen;
      pendingOpen = null;
      if (id && game.menu && typeof game.menu.open === 'function' && !(game.menu.isOpen && game.menu.isOpen())) game.menu.open(id);
    },
    /** True in the Android app with the plugin, outside the testing profile. */
    available,
    /** On: the player chose it and Android still allows it. */
    get on() { const r = state(); return available && !!r && r.on && granted; },
    /** The gift screen may offer reminders: never asked yet, and a first gift was taken. */
    get canOffer() {
      const r = state(), g = game.progress ? game.progress.gift : null;
      return available && !!r && !r.on && !r.asked && !!g && g.step > 0;
    },
    get counts() { const r = state(); return r ? { offered: r.offered, granted: r.granted, scheduled: r.scheduled, opened: r.opened } : null; },
    plan, sync, enable, disable,
    /** Resolves when the work asked for so far is done (tests). */
    idle: () => chain,
  };
}
