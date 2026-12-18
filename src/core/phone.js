// The in-game phone (docs/DESIGN_SB.md "D4"): the app list, the screen state
// machine, the 12 hour clock and the rule for when the game waits behind the
// phone. Pure logic, runs in node tests. No app opens a web address.
//
// Owner, 2026-12-18 ("the phone submenu seems redundant"): the phone keeps only
// what nothing else does. Its home screen is the jobs list (contacts, odd
// jobs, stores) with Camera and Photos on top. The Map, Radio and Settings
// apps went: MAP and RADIO are one tap in the MORE fan, Settings is in the
// pause menu.

export const APPS = [
  { id: 'camera', name: 'Camera' },
];
export const APP_IDS = APPS.map((a) => a.id);

// Slower than this (m/s) counts as stopped.
export const STOP_SPEED = 0.5;

/**
 * The game keeps running behind the phone only on foot, or in a car, boat or
 * tank that stands still. Moving, or in the air, it waits (pauses).
 */
export function keepsRunning(mode, speed) {
  if (mode === 'foot') return true;
  if (mode === 'car' || mode === 'boat' || mode === 'tank') return Math.abs(speed || 0) < STOP_SPEED;
  return false;
}

/** Game hour (0 to 24, fractional) as "3:05 PM". */
export function clock12(hour) {
  const h = Number.isFinite(hour) ? ((hour % 24) + 24) % 24 : 0;
  let hh = Math.floor(h), mm = Math.floor((h - hh) * 60 + 1e-6);
  if (mm >= 60) { mm = 0; hh = (hh + 1) % 24; }
  const pm = hh >= 12;
  const h12 = hh % 12 === 0 ? 12 : hh % 12;
  return h12 + ':' + (mm < 10 ? '0' : '') + mm + (pm ? ' PM' : ' AM');
}

// Screens: 'off' (in the pocket), 'home' (the jobs list), 'camera', and the
// 'gallery' and the 'viewer' of one photo. `from` is where the gallery was
// opened (home or the camera): back returns there.
export function createPhoneState() {
  return { screen: 'off', index: 0, from: 'camera' };
}

export const isOpen = (s) => s.screen !== 'off';

export function openPhone(s) {
  if (s.screen !== 'off') return false;
  s.screen = 'home';
  return true;
}

export function closePhone(s) {
  if (s.screen === 'off') return false;
  s.screen = 'off';
  return true;
}

/** From the home screen (or another app) into an app. False for an unknown id or a phone in the pocket. */
export function openApp(s, id) {
  if (s.screen === 'off' || !APP_IDS.includes(id)) return false;
  s.screen = id;
  return true;
}

export function openGallery(s) {
  if (s.screen !== 'camera' && s.screen !== 'viewer' && s.screen !== 'home') return false;
  if (s.screen !== 'viewer') s.from = s.screen;
  s.screen = 'gallery';
  return true;
}

/** Shows photo `i` of `count`. */
export function openViewer(s, i, count) {
  if ((s.screen !== 'gallery' && s.screen !== 'viewer' && s.screen !== 'camera') || !(i >= 0 && i < count)) return false;
  s.screen = 'viewer';
  s.index = i;
  return true;
}

/** One step back: viewer, gallery, camera (or home), home, pocket. Returns the new screen. */
export function back(s) {
  if (s.screen === 'viewer') s.screen = 'gallery';
  else if (s.screen === 'gallery') s.screen = s.from === 'home' ? 'home' : 'camera';
  else if (s.screen === 'home') s.screen = 'off';
  else if (s.screen !== 'off') s.screen = 'home';
  return s.screen;
}

/** The words in the phone's top bar. */
export function titleOf(screen) {
  if (screen === 'gallery' || screen === 'viewer') return 'Photos';
  if (screen === 'home') return 'Jobs';
  const a = APPS.find((x) => x.id === screen);
  return a ? a.name : 'Phone';
}

/**
 * The Jobs list: every activity the game offers now, nearest first.
 * `courses` are the activity system's courses; `isOpenFn` hides locked ones.
 */
export function jobList(courses, x, z, isOpenFn = null) {
  const out = [];
  if (!Array.isArray(courses)) return out;
  for (const c of courses) {
    if (!c || !c.start || (isOpenFn && !isOpenFn(c))) continue;
    out.push({ id: c.id, name: c.name || String(c.id), type: c.type || 'street', job: c.job === true, x: c.start.x, z: c.start.z, meters: Math.round(Math.hypot(c.start.x - x, c.start.z - z)) });
  }
  out.sort((a, b) => a.meters - b.meters);
  return out;
}

const TYPE_WORDS = { street: 'Street race', boat: 'Boat race', sky: 'Sky course', delivery: 'Delivery', valet: 'Valet', taxi: 'Taxi fare', race: 'Street race', photo: 'Photo hunt', getaway: 'Getaway' };
export const jobTypeWord = (type) => TYPE_WORDS[type] || 'Activity';

/** "420 m" or "1.3 km". */
export function metersText(m) {
  return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km';
}

// ---- the Jobs app in two groups (docs/DESIGN_PLAY.md 3.5, package 10) ----
// "Contacts": the story people with a mission waiting (the gold pin's first,
// then the nearest), one GPS each. "Odd jobs": the two side job ladders
// (Fare Streak, Night Shift), then every old job and activity (jobList).
export const JOB_GROUPS = ['Contacts', 'Odd jobs'];
export const NO_CONTACTS = 'Nobody needs you right now.';

/**
 * The Contacts rows from the story's pins ({ id, contact, x, z, type };
 * type 'story-next' is the gold pin). `names` maps a contact id to its name,
 * `titles` a mission id to its title. One row per contact. Returns a list.
 */
export function contactRows(pins, names, titles, x, z) {
  const out = [];
  if (!Array.isArray(pins)) return out;
  for (const p of pins) {
    if (!p || typeof p.contact !== 'string' || !p.contact || out.some((r) => r.contact === p.contact)) continue;
    out.push({
      contact: p.contact, mission: p.id, gold: p.type === 'story-next',
      name: (names && names[p.contact]) || p.contact, title: (titles && titles[p.id]) || String(p.id),
      x: p.x, z: p.z, meters: Math.round(Math.hypot(p.x - x, p.z - z)),
    });
  }
  out.sort((a, b) => (b.gold ? 1 : 0) - (a.gold ? 1 : 0) || a.meters - b.meters);
  return out;
}
/** "Next: Check-In · 420 m" */
export const contactLine = (row) => 'Next: ' + row.title + ' · ' + metersText(row.meters);
