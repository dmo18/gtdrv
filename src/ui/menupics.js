// Full color pictures for the pause menu's tiles (D 2026-12-30: "graphical with actual visuals and icons
// and pictural representation"). One small drawing per entry, in the game's colors, so a tile reads by its
// picture before its word. Plain markup strings: no DOM at import time. A role without a picture keeps
// its line icon (ui/menu.js).

const INK = '#2a1250';
const CORAL = '#ff6b5e';
const ORANGE = '#ff9a3c';
const YELLOW = '#ffd34d';
const TEAL = '#2fd6c6';
const SKY = '#7fdcff';
const PURPLE = '#8f6bff';
const WHITE = '#fff8f0';

const PICS = {
  // a job case with a clasp
  jobs: `<rect x="17" y="8" width="14" height="9" rx="3" fill="none" stroke="#c9521c" stroke-width="3.4"/>
    <rect x="5" y="14" width="38" height="27" rx="6" fill="${ORANGE}"/>
    <path d="M5 26h38v9a6 6 0 0 1-6 6H11a6 6 0 0 1-6-6z" fill="#f2702f"/>
    <rect x="5" y="23" width="38" height="4" fill="${INK}" opacity="0.35"/>
    <rect x="20" y="21" width="8" height="9" rx="2" fill="${YELLOW}"/>`,
  // a calendar page with three ticks
  daily: `<rect x="6" y="9" width="36" height="33" rx="6" fill="${WHITE}"/>
    <path d="M6 15a6 6 0 0 1 6-6h24a6 6 0 0 1 6 6v5H6z" fill="${CORAL}"/>
    <rect x="13" y="5" width="4" height="9" rx="2" fill="${INK}"/><rect x="31" y="5" width="4" height="9" rx="2" fill="${INK}"/>
    <circle cx="15" cy="31" r="4.2" fill="${TEAL}"/><circle cx="24" cy="31" r="4.2" fill="${YELLOW}"/><circle cx="33" cy="31" r="4.2" fill="${PURPLE}"/>`,
  // a folded map with a route and a flag
  adventures: `<path d="M5 13l12-4 14 4 12-4v26l-12 4-14-4-12 4z" fill="${TEAL}"/>
    <path d="M17 9l14 4v26l-14-4z" fill="#22b3a8"/>
    <path d="M11 32c5-1 7-6 12-7s7 3 11 1" fill="none" stroke="${WHITE}" stroke-width="2.6" stroke-linecap="round" stroke-dasharray="1 5"/>
    <path d="M33 7v19" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
    <path d="M34 8l11 4.5-11 4.5z" fill="${CORAL}"/>`,
  // a gold cup
  records: `<path d="M13 12H6c0 8 3 12 9 13M35 12h7c0 8-3 12-9 13" fill="none" stroke="${ORANGE}" stroke-width="3.6" stroke-linecap="round"/>
    <path d="M12 7h24v11c0 8-5 13-12 13s-12-5-12-13z" fill="${YELLOW}"/>
    <path d="M24 7h12v11c0 8-5 13-12 13z" fill="#f5b72e"/>
    <rect x="21" y="30" width="6" height="7" fill="${ORANGE}"/>
    <rect x="13" y="36" width="22" height="6" rx="3" fill="${INK}"/>
    <path d="M24 12l1.9 3.9 4.3.6-3.1 3 .7 4.3-3.8-2-3.8 2 .7-4.3-3.1-3 4.3-.6z" fill="${WHITE}"/>`,
  // a shop front with a striped awning
  stores: `<rect x="8" y="20" width="32" height="22" rx="3" fill="${WHITE}"/>
    <rect x="25" y="27" width="10" height="15" rx="1.5" fill="${TEAL}"/>
    <rect x="12" y="27" width="10" height="8" rx="1.5" fill="${SKY}"/>
    <path d="M7 8h34l4 12H3z" fill="${CORAL}"/>
    <path d="M15.5 8h8.5v12h-10.5zM32.5 8H41l4 12h-10.5z" fill="${WHITE}"/>
    <path d="M3 20h42v2a5 5 0 0 1-10.5 0 5 5 0 0 1-10.5 0 5 5 0 0 1-10.5 0 5 5 0 0 1-10.5 0z" fill="#e8457a"/>`,
  // a toy blaster
  weapons: `<path d="M5 14h30l8 3v7H25l-2 5h-8l1-5H5z" fill="${TEAL}"/>
    <path d="M13 24h9l-3 17h-9z" fill="${ORANGE}"/>
    <rect x="5" y="14" width="6" height="10" rx="1" fill="${INK}"/>
    <rect x="35" y="17" width="10" height="4" rx="2" fill="${YELLOW}"/>
    <rect x="15" y="9" width="12" height="5" rx="2.5" fill="${CORAL}"/>`,
  // a spray can with paint
  customize: `<rect x="11" y="19" width="18" height="24" rx="4" fill="${PURPLE}"/>
    <rect x="11" y="25" width="18" height="8" fill="${YELLOW}"/>
    <path d="M14 19c0-4 2-6 6-6s6 2 6 6z" fill="${WHITE}"/>
    <rect x="17" y="6" width="6" height="8" rx="2" fill="${INK}"/>
    <circle cx="32" cy="9" r="2.6" fill="${CORAL}"/><circle cx="39" cy="6" r="2" fill="${ORANGE}"/><circle cx="39" cy="13" r="3" fill="${TEAL}"/><circle cx="44" cy="19" r="2" fill="${YELLOW}"/>`,
  // a garage with a car inside
  garages: `<path d="M4 20L24 6l20 14v22H4z" fill="${TEAL}"/>
    <path d="M4 20L24 6l20 14v4L24 10 4 24z" fill="${INK}" opacity="0.4"/>
    <rect x="10" y="23" width="28" height="19" rx="2" fill="${INK}"/>
    <path d="M15 32l2.5-5h13l2.5 5h1.5a1.5 1.5 0 0 1 1.5 1.5V39H12v-5.5a1.5 1.5 0 0 1 1.5-1.5z" fill="${CORAL}"/>
    <path d="M18.5 28.5h11l1.6 3.5H16.9z" fill="${SKY}"/>
    <circle cx="16" cy="36" r="1.8" fill="${YELLOW}"/><circle cx="32" cy="36" r="1.8" fill="${YELLOW}"/>`,
  // a wrapped present
  gift: `<rect x="7" y="21" width="34" height="21" rx="4" fill="${CORAL}"/>
    <rect x="4" y="14" width="40" height="9" rx="3" fill="#ff8a7a"/>
    <rect x="20" y="14" width="8" height="28" fill="${YELLOW}"/>
    <path d="M24 14c-3-9-13-9-12-3 .6 3.4 6 3.6 12 3zM24 14c3-9 13-9 12-3-.6 3.4-6 3.6-12 3z" fill="${YELLOW}" stroke="#f5b72e" stroke-width="1.4"/>`,
  // a fuel pump
  fuel: `<rect x="7" y="7" width="23" height="35" rx="4" fill="${CORAL}"/>
    <rect x="11" y="11" width="15" height="11" rx="2" fill="${WHITE}"/>
    <path d="M15 19l5-5" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <rect x="4" y="39" width="29" height="4" rx="2" fill="#c93a4e"/>
    <path d="M30 17h4a4 4 0 0 1 4 4v13a3 3 0 0 0 6 0V17l-5-6" fill="none" stroke="${WHITE}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M18.5 27c2.6 3.3 4 5.4 4 7.2a4 4 0 0 1-8 0c0-1.8 1.4-3.9 4-7.2z" fill="${YELLOW}"/>`,
  // a bar chart
  stats: `<rect x="5" y="39" width="38" height="4" rx="2" fill="${WHITE}" opacity="0.85"/>
    <rect x="8" y="24" width="9" height="15" rx="2.5" fill="${TEAL}"/>
    <rect x="19.5" y="14" width="9" height="25" rx="2.5" fill="${YELLOW}"/>
    <rect x="31" y="6" width="9" height="33" rx="2.5" fill="${CORAL}"/>`,
  // a map pin with a way back
  respawn: `<ellipse cx="24" cy="41" rx="10" ry="3" fill="${INK}" opacity="0.45"/>
    <path d="M24 4c8.3 0 14 6 14 13.6C38 27 28 34 24 40c-4-6-14-13-14-22.4C10 10 15.700 4 24 4z" fill="${CORAL}"/>
    <circle cx="24" cy="17.5" r="8" fill="${WHITE}"/>
    <path d="M28.500 17.5a4.5 4.5 0 1 1-1.600-3.400" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M27.500 11v3.600h-3.600" fill="none" stroke="${INK}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`,
  // a video screen that pays a coin
  bonus: `<rect x="4" y="9" width="32" height="24" rx="5" fill="${PURPLE}"/>
    <path d="M16 15l10 6-10 6z" fill="${WHITE}"/>
    <rect x="13" y="35" width="14" height="4" rx="2" fill="${INK}"/>
    <circle cx="35" cy="33" r="10" fill="${YELLOW}" stroke="#f5b72e" stroke-width="2"/>
    <path d="M35 27l1.800 3.700 4 .600-2.900 2.800.700 4-3.600-1.900-3.600 1.900.700-4-2.900-2.800 4-.600z" fill="${ORANGE}"/>`,
  // a tee shirt
  shirt: `<path d="M16 6l-12 7 5 9 5-3v23h20V19l5 3 5-9-12-7c-1 4-4 6-8 6s-7-2-8-6z" fill="${TEAL}"/>
    <path d="M24 12c4 0 7-2 8-6l12 7-5 9-5-3v23H24z" fill="#22b3a8"/>
    <path d="M24 22l1.900 3.900 4.300.600-3.100 3 .700 4.300-3.800-2-3.800 2 .700-4.300-3.100-3 4.300-.600z" fill="${YELLOW}"/>`,
  // a done mark
  done: `<circle cx="24" cy="24" r="19" fill="${TEAL}"/><circle cx="24" cy="24" r="19" fill="none" stroke="${WHITE}" stroke-width="2.500" opacity="0.5"/>
    <path d="M14.500 24.500l6.500 6.500 13-14" fill="none" stroke="${WHITE}" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`,
  // a crate of refills
  ammo: `<rect x="5" y="16" width="38" height="26" rx="4" fill="${ORANGE}"/>
    <rect x="5" y="16" width="38" height="7" rx="3" fill="#f2702f"/>
    <rect x="18" y="26" width="12" height="7" rx="2" fill="${INK}"/>
    <rect x="12" y="6" width="5" height="10" rx="2.500" fill="${TEAL}"/><rect x="21.500" y="6" width="5" height="10" rx="2.500" fill="${YELLOW}"/><rect x="31" y="6" width="5" height="10" rx="2.500" fill="${CORAL}"/>`,
};

/** The picture for a menu entry as inline SVG markup, or '' when it has none. */
export function menuPic(role) {
  return Object.hasOwn(PICS, role) ? '<svg class="rw-pic" viewBox="0 0 48 48" aria-hidden="true">' + PICS[role] + '</svg>' : '';
}

/** Every entry that has a picture (tests). */
export const MENU_PICS = Object.freeze(Object.keys(PICS));
