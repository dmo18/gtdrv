// The brand mark on a shared photo or clip frame: "Palmjacked" in the brand
// yellow with a deep purple outline and a coral drop (the wordmark's colors),
// and #Palmjacked under it, bottom right. Draws on a 2D context; the layout
// numbers come from core/share.js markLayout. No allocation per call.
import { MARK_TEXT, MARK_TAG, markLayout } from '../core/share.js';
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
