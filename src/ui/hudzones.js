// Reserved HUD zones (overnight campaign, Agent 4): the pieces that come and
// go in the top-right corner (the story SKIP and the compact medal) are placed
// under the status stack (points pill, fuel gauge, the Flow meter's slot, and
// the ammo panel in the full HUD) instead of at a fixed offset, so a new or
// larger pill can never end up under them (the fuel gauge of 0.58 did: SKIP
// sat on it). If that spot would touch a control, the piece steps down below
// it (never left of the stack: the top-center stack and its distance pill live there). DOM only; reads layout a few times a second while a
// piece is shown, never in the simulation.

const GAP = 6;
const FLOW_SLOT = 22; // the Flow meter (18 px and its margin) under the points pill, kept free whether or not it shows

const visible = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const hits = (a, b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0;

/** Where a piece of size w x h goes: { top, right } in px from the viewport's top and right. Null without a status stack. */
export function statusSlot(doc, w, h) {
  const tr = doc.querySelector('.rw-hud .rw-tr');
  if (!visible(tr)) return null;
  const W = doc.documentElement.clientWidth;
  const t = tr.getBoundingClientRect();
  const score = tr.querySelector('.rw-score');
  let bottom = Math.max(t.bottom, (visible(score) ? score.getBoundingClientRect().bottom : t.top) + FLOW_SLOT);
  const ammo = doc.querySelector('.rw-touch .rw-btn.rw-ammo');
  if (visible(ammo)) bottom = Math.max(bottom, ammo.getBoundingClientRect().bottom);
  const right = W - t.right;
  const under = { left: W - right - w, right: W - right, top: bottom + GAP, bottom: bottom + GAP + h };
  // A control in the way (an offer button under the stack, say): step below it, a few times at most.
  const ctl = [];
  for (const c of doc.querySelectorAll('.rw-touch .rw-btn, .rw-touch .rw-mark, .rw-hud .rw-snapcam')) {
    if (visible(c) && getComputedStyle(c).pointerEvents !== 'none') ctl.push(c.getBoundingClientRect());
  }
  // The stack's right edge can reach a few px past the right column's left edge (BOOST, MORE at 844x390):
  // then the piece moves left to clear the column; a control mostly in the way steps it down instead.
  for (let n = 0; n < 4; n++) {
    const c = ctl.find((r) => hits(under, r));
    if (!c) break;
    if (c.left > under.left + w / 2) {
      under.right = c.left - GAP;
      under.left = under.right - w;
    } else {
      under.top = c.bottom + GAP;
      under.bottom = under.top + h;
    }
  }
  return { top: Math.round(under.top), right: Math.round(W - under.right) };
}

/**
 * Keeps the pieces `list()` returns (null entries skipped) in the status slot
 * while any of them shows: call place() when one is shown; it re-reads twice a second until none shows (the Flow meter,
 * the HUD mode and size, a rotation can move the stack).
 */
export function createZoneKeeper(doc, list) {
  let timer = 0;
  function place() {
    let any = false;
    for (const e of list()) {
      if (!e || !visible(e)) continue;
      any = true;
      const r = e.getBoundingClientRect();
      const s = statusSlot(doc, r.width, r.height);
      if (!s) continue;
      e.style.top = s.top + 'px';
      e.style.right = s.right + 'px';
    }
    if (any && !timer && typeof setInterval === 'function') timer = setInterval(place, 500);
    if (!any && timer) { clearInterval(timer); timer = 0; }
  }
  if (doc.defaultView) doc.defaultView.addEventListener('resize', place);
  return { place };
}
