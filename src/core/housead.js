// The game's own ads (D 2026-12-30: "what about in game placements, like a
// billboard?"; real ad network billboards wait until after launch, the game's
// own boards advertise what is new in the game now). Pure words: what the
// board over Coral Motors says, from the weekly special (systems/special.js)
// and the seven day gift (systems/gift.js). Nothing here is paid advertising
// and nothing is tracked or fetched.
const fmt = (n) => Math.floor(n).toLocaleString('en-US');

/**
 * The boards to rotate through, into `out`: [{ tag, big, line, foot }], all upper case.
 * `special`: { id, carName, percent, price, daysLeft } or null; `gift`: { ready, next, points(place) } or null.
 * Always at least one board.
 */
export function houseAds(special, gift, out = []) {
  out.length = 0;
  if (special && special.id && special.carName) {
    const d = special.daysLeft | 0;
    out.push({
      tag: 'THIS WEEK AT CORAL MOTORS',
      big: String(special.carName).toUpperCase(),
      line: special.percent + '% OFF   ' + fmt(special.price) + ' PTS',
      foot: d <= 1 ? 'LAST DAY' : d + ' DAYS LEFT',
    });
  }
  if (gift && gift.ready) {
    out.push({ tag: 'DAILY GIFT', big: 'DAY ' + gift.next + ' IS WAITING', line: '+' + fmt(gift.points(gift.next)) + ' POINTS', foot: 'PAUSE, THEN REWARDS' });
  }
  if (!out.length) out.push({ tag: 'CORAL MOTORS', big: 'A NEW SPECIAL', line: 'EVERY MONDAY', foot: 'OCEAN DRIVE' });
  return out;
}

/** One string that changes when a board's words do (redraw only then). */
export const adKey = (ad) => (ad ? ad.tag + '|' + ad.big + '|' + ad.line + '|' + ad.foot : '');

export const BOARD_MAX_W = 5.6, BOARD_RATIO = 0.42, BOARD_LIFT = 0.12, FIN_GAP = 0.35; // m; height = width * ratio
/**
 * Where the board stands: on the roof edge of the showroom, facing the
 * street (nothing stands on the sidewalk, so nothing new can be driven
 * into, and no window, ledge or fin of the face is covered). A front with a
 * center fin (world/sbfronts.js recipe.fin) gets the board beside the fin,
 * on the left as seen from the street; without one it is centered.
 * Returns { ax, az, bx, bz, y0, y1 } (a: the left end seen from the street) or null when the front is too narrow.
 */
export function boardPlan(place, front) {
  if (!place || !place.frame || !front || !(front.h > 0) || !(front.w > 0)) return null;
  const f = place.frame, R = front.recipe || {};
  const fin = R.fin && R.finW > 0 ? R.finW / 2 + FIN_GAP : 0;
  const w = Math.min(BOARD_MAX_W, fin ? front.w / 2 - fin - 0.9 : front.w - 1.8);
  if (!(w >= 3)) return null;
  const c = fin ? -(fin + w / 2) : 0; // the board's middle, m to the right of the door as seen from the street
  const y0 = front.h + BOARD_LIFT, y1 = y0 + w * BOARD_RATIO, o = 0.06;
  // Seen from the street (looking against the face normal) right is (nz, -nx).
  const s = f.tx * f.nz - f.tz * f.nx >= 0 ? 1 : -1;
  const a = (c - w / 2) * s, b = (c + w / 2) * s;
  return {
    ax: f.ox + f.tx * a + f.nx * o, az: f.oz + f.tz * a + f.nz * o,
    bx: f.ox + f.tx * b + f.nx * o, bz: f.oz + f.tz * b + f.nz * o,
    y0, y1,
  };
}
