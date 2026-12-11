// HUD size (0.49.0, owner 2026-12-11: "the buttons are taking over the
// entire screen"). One setting scales the on-screen controls and the HUD
// pills together. `k` is the control scale (buttons, pedals, steering wheel,
// the More fan), `t` the HUD scale (minimap, speed, score, the top center
// stack, the prompt strip, SKIP), which stays a little larger so text reads,
// `w` the drawn steering wheel, which keeps its rim where a thumb that turns
// it reads as a rotation (src/ui/wheel.js ROT_CORE_PX) on the shortest screens.
// Large is the layout from before 0.49.0. Pure data: no DOM here.
//
// 0.49.2 (owner: "a little overkill ... a few might be a little too small"):
// the 0.49.0 Small drew the 48 px cells at 36 px (42 with the hit margin) and
// labels at 8.5 px. The sizes now follow the platform guidance for touch
// targets, in CSS px (about 1 dp on an Android phone): Material asks for a
// 48 dp touch target, Apple for 44 pt, and the visible face may be smaller
// than the target. So every control keeps a hit box of at least 48 px at every
// size (the face plus the margin in styles.js "HUD size"), its face at least
// 40 px; the pedals and the wheel, hit without looking while moving, stay near
// their Large size. Text: button labels at least 10 px drawn (bold caps), the
// HUD's small text at least 11 px (Material's smallest label size).
// Medium is the new default; a 0.49.0 save still on its default Small moves to
// it once (core/save.js hudSizeV).
export const HUD_SIZES = ['small', 'medium', 'large'];
export const DEFAULT_HUD_SIZE = 'medium';
/** The smallest hit box (CSS px) any control keeps at any size, and the smallest drawn texts. */
export const MIN_TARGET_PX = 48;
export const MIN_LABEL_PX = 10;
export const MIN_TEXT_PX = 11;
const SCALE = {
  small: { k: 0.84, t: 0.94, w: 0.9 },
  medium: { k: 0.9, t: 0.95, w: 0.94 },
  large: { k: 1, t: 1, w: 1 },
};

/** A known size name, or the default for anything else. */
export function hudSizeName(v) {
  return HUD_SIZES.includes(v) ? v : DEFAULT_HUD_SIZE;
}

/** { k, t } for a size name (the default for an unknown one). */
export function hudScale(v) {
  return SCALE[hudSizeName(v)];
}
