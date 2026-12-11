// HUD size (0.49.0, owner 2026-12-11: "the buttons are taking over the
// entire screen"). One setting scales the on-screen controls and the HUD
// pills together. `k` is the control scale (buttons, pedals, steering wheel,
// the More fan), `t` the HUD scale (minimap, speed, score, the top center
// stack, the prompt strip, SKIP), which stays a little larger so text reads,
// `w` the drawn steering wheel, which keeps its rim where a thumb that turns
// it reads as a rotation (src/ui/wheel.js ROT_CORE_PX) on the shortest screens.
// Large is the layout from before 0.49.0. Pure data: no DOM here.
export const HUD_SIZES = ['small', 'medium', 'large'];
export const DEFAULT_HUD_SIZE = 'small';
const SCALE = {
  small: { k: 0.75, t: 0.86, w: 0.86 },
  medium: { k: 0.87, t: 0.93, w: 0.9 },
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
