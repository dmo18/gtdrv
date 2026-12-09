// The brand mark on a shared photo or clip frame: "Palmjacked" in the brand
// yellow with a deep purple outline and a coral drop (the wordmark's colors),
// and #Palmjacked under it, bottom right. Draws on a 2D context; the layout
// numbers come from core/share.js markLayout. No allocation per call.
import { MARK_TEXT, MARK_TAG, TAG_LINE, markLayout } from '../core/share.js';
import { UI_FONT } from './tokens.js';

const L = { size: 0, tagSize: 0, x: 0, y: 0, pad: 0 };
const YELLOW = '#FFD23F', PURPLE = '#2B1550', CORAL = '#FF5E5B', CREAM = '#FFF6E8';

export function drawMark(ctx, w, h) {
  if (!ctx || !(w > 0) || !(h > 0)) return;
  markLayout(w, h, L);
  ctx.save();
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';
  // #Palmjacked, small, under the name
  ctx.font = '700 ' + L.tagSize + 'px ' + UI_FONT;
  ctx.lineJoin = 'round';
  ctx.lineWidth = Math.max(2, L.tagSize * 0.28);
  ctx.strokeStyle = PURPLE;
  ctx.strokeText(MARK_TAG, L.x, L.y);
  ctx.fillStyle = CREAM;
  ctx.fillText(MARK_TAG, L.x, L.y);
  // the name: coral drop, purple outline, yellow fill (italic like the wordmark)
  const ny = L.y - L.tagSize * 1.25;
  ctx.font = 'italic 800 ' + L.size + 'px ' + UI_FONT;
  const d = Math.max(2, Math.round(L.size * 0.08));
  ctx.lineWidth = Math.max(3, L.size * 0.2);
  ctx.strokeStyle = CORAL;
  ctx.strokeText(MARK_TEXT, L.x + d, ny + d);
  ctx.strokeStyle = PURPLE;
  ctx.strokeText(MARK_TEXT, L.x, ny);
  ctx.fillStyle = YELLOW;
  ctx.fillText(MARK_TEXT, L.x, ny);
  ctx.restore();
}

// The end card of a clip: the frame dimmed in deep purple, the name large in
// the wordmark colors, the tagline and the hashtag under it. `a`: 0 to 1.
export function drawEndCard(ctx, w, h, a) {
  if (!ctx || !(w > 0) || !(h > 0) || !(a > 0)) return;
  ctx.save();
  ctx.globalAlpha = a * 0.82;
  ctx.fillStyle = PURPLE;
  ctx.fillRect(0, 0, w, h);
  ctx.globalAlpha = a;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const size = Math.round(h * 0.16), cx = w / 2, cy = h * 0.5;
  ctx.font = 'italic 800 ' + size + 'px ' + UI_FONT;
  const d = Math.max(3, Math.round(size * 0.07));
  ctx.lineWidth = Math.max(4, size * 0.16);
  ctx.strokeStyle = CORAL;
  ctx.strokeText(MARK_TEXT, cx + d, cy + d);
  ctx.strokeStyle = PURPLE;
  ctx.strokeText(MARK_TEXT, cx, cy);
  ctx.fillStyle = YELLOW;
  ctx.fillText(MARK_TEXT, cx, cy);
  const small = Math.round(h * 0.055);
  ctx.font = '700 ' + small + 'px ' + UI_FONT;
  ctx.fillStyle = CREAM;
  ctx.fillText(TAG_LINE, cx, cy + small * 1.9);
  ctx.fillStyle = '#19C3C0';
  ctx.fillText(MARK_TAG, cx, cy + small * 3.3);
  ctx.restore();
}
