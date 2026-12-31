// The reworked pause hub (owner 2026-12-18: "so much crap to go through"):
// one top row (Resume, Map, Photo, Replay when there is one) and three short,
// labeled columns instead of a scrolling grid of 15 look-alike tiles.
// Pure: the menu (src/ui/menu.js) says which entries exist now; this file
// decides where each one goes. Rarely used entries leave the hub: Skip intro
// moves to Settings > Game, and Settings, Help and Report sit in the hub's head.

// Column order and the entries each column takes, most used first.
export const HUB_COLUMNS = [
  ['play', 'Play', ['quitmission', 'lastresult', 'jobs', 'daily', 'adventures', 'records']],
  ['shop', 'Shop', ['stores', 'shop', 'customize', 'garages', 'travel']],
  ['you', 'You', ['gift', 'bonus', 'fuel', 'repair', 'ammo', 'stats', 'respawn']],
];

// Entries that sit in the top row (never in a column).
export const HUB_TOP = ['resume', 'map', 'photo', 'replay'];

// Every id a column may take (for checks: an entry outside this list is dropped).
export const HUB_IDS = HUB_COLUMNS.flatMap(([, , ids]) => ids);

/**
 * Sort the entries on offer into the three columns.
 * @param {Iterable<string>} available ids the game offers right now
 * @param {object[]} [out] reused output: [{ id, label, ids: [] }] (no per-open garbage)
 * @returns {{ id: string, label: string, ids: string[] }[]} columns, empty ones left out
 */
export function hubColumns(available, out = []) {
  const have = available instanceof Set ? available : new Set(available);
  out.length = 0;
  for (const [id, label, ids] of HUB_COLUMNS) {
    const picked = [];
    for (const e of ids) if (have.has(e)) picked.push(e);
    if (picked.length) out.push({ id, label, ids: picked });
  }
  return out;
}
