// The tap that opens a screen must not also press a button on it (detail
// review 2026-12-30). PAUSE acts when the finger goes down; when the finger
// lifts, the browser sends that tap's `click` to whatever lies under it, and
// by then that is the new screen. The pause menu's Help button sits exactly
// under PAUSE, so one tap on PAUSE showed Help instead of the pause menu.
// A time limit does not hold (a slow press lifts after any limit), so the
// rule is about where the press began: a pointer click counts on a screen
// only when its press went down on that screen after it opened.

/**
 * True when a click should be ignored. `detail` is the click event's detail
 * (0 for a key press or a scripted click, which have no finger to carry
 * over); `pressedHere` is whether a pointer went down on the screen since
 * it opened.
 */
export function carriedTap(detail, pressedHere) {
  return detail > 0 && !pressedHere;
}
