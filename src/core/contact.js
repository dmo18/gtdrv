// Contact episodes: one collision event per touch, not one per step. A car
// pressed against a wall or a parked car touches it again on every fixed
// step; the game's 'vehicleImpact' and 'vehicleCrash' events (heard by the
// sounds, the score, the flight recorder) are sent only when an episode
// starts (nothing touched for CONTACT_GAP s before) or when a hit inside the
// episode is CONTACT_HARDER m/s harder than its hardest so far (a real
// crash while scraping). Pure: no DOM, no three.js; times are the game's
// simulated seconds (never the wall clock), nothing is allocated.

export const CONTACT_GAP = 0.5; // s without a touch that ends an episode
export const CONTACT_HARDER = 3; // m/s over the episode's hardest hit: a new hit

// A touch of static geometry (walls, props) by craft c at time `now` with
// closing speed `strength`. True: send the event.
export function staticTouch(c, now, strength) {
  const s = strength > 0 ? strength : 0;
  const fresh = !(now - c.touchT < CONTACT_GAP) || s > (c.touchPeak || 0) + CONTACT_HARDER;
  c.touchT = now;
  if (fresh || !(c.touchPeak >= s)) c.touchPeak = s;
  return fresh;
}

// A touch between two crafts. Each keeps its own episode (a car squeezed
// between two parked cars touches one, then the other: one episode). True
// when the touch is new to either of them, or a harder hit.
export function pairTouch(a, b, now, strength) {
  const s = strength > 0 ? strength : 0;
  const fa = !(now - a.rubT < CONTACT_GAP) || s > (a.rubPeak || 0) + CONTACT_HARDER;
  const fb = !(now - b.rubT < CONTACT_GAP) || s > (b.rubPeak || 0) + CONTACT_HARDER;
  a.rubT = now;
  b.rubT = now;
  if (fa || !(a.rubPeak >= s)) a.rubPeak = s;
  if (fb || !(b.rubPeak >= s)) b.rubPeak = s;
  return fa || fb;
}

// True while craft c is in a contact episode (touched within CONTACT_GAP s):
// the scrape sound plays on through an episode without its events.
export function inContact(c, now) {
  return now - c.touchT < CONTACT_GAP || now - c.rubT < CONTACT_GAP;
}
