import { ensureUiTokens, backButton } from './tokens.js';
import { LOADING } from '../systems/adctx.js';
import { guardCarriedTaps } from '../core/tapguard.js';
// The buy panel of a walk-in place (docs/DESIGN_SB.md D2): the car showroom
// and the clothing shop. It only draws what core/shopstock.js panelView
// says and reports taps; the weapons keep the wallet's own Shop panel
// (systems/wallet.js), so there is one buy flow for them.
// Every touch target is at least 48 px, every text 14 px or more (most 16); the panel fits 690 x 280.
// Clothing: two panes, the outfits on the left (the list scrolls when it
// must), the price line and BUY on the right.
// Showroom (owner feedback 2026-12-08, "you can't see the pictures of the
// cars"): every car is a tile with its picture (render/carthumbs.js draws
// the real car mesh into the tile's canvas), its name and its price. A tap
// opens the car up close: a big turning picture, the colors, four plain
// bars (speed, handling, toughness, room), BUY and BACK. After a buy a card
// says where the car is, how to get in and how to drive it (core/carcard.js
// howToUse). CLOSE is in the head, always on screen. The look is ui/tokens.js.
const CSS = `
.rw-store { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  background: rgba(4, 6, 10, 0.45); pointer-events: auto; touch-action: none; }
.rw-store.rw-store-open { display: flex; }
@media (prefers-reduced-motion: no-preference) { html:not([data-rw-calm="on"]) .rw-store.rw-store-open > .rw-store-box { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); } }
.rw-store-box { position: relative; width: min(760px, 100%); max-height: 100%; display: flex; flex-direction: column; gap: var(--ui-s2); padding: var(--ui-s2) var(--ui-s3) var(--ui-s3); }
.rw-store-paint-on { height: 100%; }
.rw-store-head { flex: none; padding-left: var(--ui-s1); gap: var(--ui-s2); }
.rw-store-head .rw-ui-btn { padding: 0 var(--ui-s3); }
.rw-store-cols { flex: 1 1 auto; min-height: 0; display: flex; gap: var(--ui-s3); }
.rw-store-grid { flex: 1 1 auto; min-width: 0; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y;
  display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-s2); align-content: start; padding: 2px; }
.rw-store-item { min-height: 58px; padding: 4px 10px; border-radius: var(--ui-r-card); border: 0; box-shadow: inset 0 0 0 1px var(--ui-line), var(--ui-shadow-card);
  background: var(--ui-raise); color: inherit; font: inherit; text-align: left; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 2px; touch-action: manipulation; }
.rw-store-item span { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.rw-store-item small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); display: flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; white-space: nowrap; max-width: 100%; }
.rw-store-item small b { flex: none; display: inline-block; width: 12px; height: 12px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5); }
.rw-store-item.rw-owned small { color: var(--ui-good); }
.rw-store-item.rw-poor small { color: var(--ui-warn); }
.rw-store-item.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-store-side { flex: 0 0 204px; min-height: 0; display: flex; flex-direction: column; gap: var(--ui-s2); }
.rw-store-paints { flex: none; display: grid; grid-template-columns: repeat(6, 48px); gap: 4px; }
.rw-store-paint { width: 48px; height: 48px; border-radius: 12px; border: 0; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.3); padding: 0; touch-action: manipulation; background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.08) 38%, rgba(255, 255, 255, 0) 52%), linear-gradient(0deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0) 55%); }
.rw-store-paint.rw-pick { box-shadow: inset 0 0 0 3px #ffffff, 0 0 0 3px var(--ui-accent); }
.rw-store-msg { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; align-items: center; font-weight: 500; font-size: var(--ui-t-body); line-height: 1.25; color: var(--ui-text); }
.rw-store-foot { flex: none; display: flex; gap: var(--ui-s2); }
.rw-store-btn { flex: 1 1 0; min-width: 0; padding: 0 var(--ui-s2); }
.rw-store-buy { flex: 1.5 1 0; }
.rw-store-buy[disabled] { background: var(--ui-raise); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); opacity: 1; }
@media (min-height: 400px) { .rw-store-box { padding: var(--ui-s3) var(--ui-s4) var(--ui-s4); gap: var(--ui-s3); } .rw-store-item { min-height: 64px; } }
@media (max-width: 739px) { .rw-store-plain .rw-store-item { padding: 4px 8px; } }
@media (max-width: 679px) { .rw-store-plain .rw-store-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* the showroom: picture tiles, four across from 740 px, three below */
.rw-store-paint-on .rw-store-side { display: none; }
.rw-store-paint-on .rw-store-item { padding: 4px 6px 6px; justify-content: flex-start; gap: 0; }
.rw-store-paint-on .rw-store-grid { grid-auto-rows: max-content; }
.rw-store-pic { display: block; flex: none; width: 100%; height: 70px; object-fit: contain; border-radius: 8px; background: #1b0f2c; margin-bottom: 4px; }
@media (max-height: 300px) { .rw-store-pic { height: 54px; } }
@media (min-width: 740px) { .rw-store-paint-on .rw-store-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
/* the car up close */
.rw-store-detail { flex: 1 1 auto; min-height: 0; display: none; gap: var(--ui-s3); }
.rw-store-card .rw-store-cols { display: none; }
.rw-store-card .rw-store-detail { display: flex; }
.rw-store-dl { flex: 1 1 52%; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: var(--ui-s2); }
.rw-store-big { flex: 1 1 0; min-height: 0; width: 100%; object-fit: cover; border-radius: var(--ui-r-card); background: #0e0818; box-shadow: inset 0 0 0 1px var(--ui-line); }
.rw-store-dr { flex: 1 1 48%; min-width: 0; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.rw-store-dname { flex: none; display: flex; align-items: baseline; justify-content: space-between; gap: var(--ui-s2); }
.rw-store-dname b { font-size: 20px; font-weight: 800; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-dname span { flex: none; font-size: 18px; font-weight: 700; color: #ffc49e; font-variant-numeric: tabular-nums; }
.rw-store-dname span.rw-owned { color: var(--ui-good); }
.rw-store-stats { flex: none; display: grid; grid-template-columns: max-content minmax(0, 1fr) max-content; align-items: center; column-gap: 8px; row-gap: 6px; }
.rw-store-stats span { font-size: 16px; font-weight: 600; white-space: nowrap; }
.rw-store-stats i { display: block; height: 12px; border-radius: 6px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.rw-store-stats i b { display: block; height: 100%; border-radius: 6px; background: var(--ui-teal); }
.rw-store-stats small { font-size: 14px; font-weight: 600; color: var(--ui-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-dmsg { flex: 1 1 auto; min-height: 0; overflow: hidden; font-size: 16px; line-height: 1.25; display: flex; align-items: center; }
.rw-store-dfoot { flex: none; display: flex; gap: var(--ui-s2); margin-top: auto; }
.rw-store-dfoot .rw-store-buy { flex: 2 1 0; }
.rw-store-dfoot .rw-store-tune { flex: 1 1 0; min-width: 0; }
.rw-store-test { white-space: normal; line-height: 1.1; padding-left: 6px; padding-right: 6px; }
.rw-store-test[disabled] { opacity: 0.55; }
.rw-store-head .rw-store-tune { max-width: 40%; gap: 0.3em; }
/* The title keeps its whole name; on a narrow head the Tune button gives way instead: the car's name on a
   second, smaller line (568x320 with a five-figure balance cut 'Coral Motors' to 'Coral Mo...'). */
.rw-store-head .rw-ui-title { flex: 0 1 auto; min-width: max-content; }
.rw-store-head .rw-store-bal { margin-left: auto; }
@media (max-width: 679px) {
  .rw-store-head .rw-store-tune { flex-direction: column; justify-content: center; gap: 0; line-height: 1.05; }
  .rw-store-head .rw-store-tune .rw-store-tune-car { display: block; font-size: 14px; font-weight: 600; opacity: 0.85; }
}
/* status of each car (owned, can buy, short of points, locked) on its tile and up close */
.rw-store-item.rw-st-afford small { color: #ffc49e; }
.rw-store-item.rw-st-short small { color: var(--ui-dim); }
.rw-store-item.rw-st-locked .rw-store-pic { opacity: 0.45; filter: saturate(0.3); }
.rw-store-item.rw-st-locked small { color: var(--ui-dim); }
.rw-store-tag { flex: none; padding: 1px 6px; border-radius: 6px; font-size: 14px; font-weight: 800; letter-spacing: 0.03em; line-height: 18px; }
.rw-st-owned .rw-store-tag { background: rgba(127, 227, 160, 0.18); color: var(--ui-good); }
.rw-st-afford .rw-store-tag { background: rgba(255, 196, 158, 0.16); color: #ffc49e; }
.rw-st-short .rw-store-tag { background: rgba(255, 255, 255, 0.08); color: var(--ui-dim); }
.rw-st-locked .rw-store-tag { background: rgba(155, 115, 230, 0.22); color: #c9b4ff; }
.rw-store-dsub { flex: none; display: flex; align-items: center; gap: var(--ui-s2); font-size: 15px; font-weight: 600; color: var(--ui-dim); white-space: nowrap; overflow: hidden; }
.rw-store-dsub b { font-variant-numeric: tabular-nums; color: var(--ui-text); font-weight: 700; }
.rw-store-dsub span { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
.rw-store-dsub.rw-store-gift b { display: none; }
/* narrow phones (under 620 px): the left pane is exactly the paint grid wide (6 x 48), and the
   finish is one full-width button that steps to the next finish (Finish: Satin) */
@media (max-width: 619px) {
  .rw-store-dl { flex: 0 0 308px; }
  .rw-store-dr .rw-store-finishes { grid-template-columns: minmax(0, 1fr); }
  .rw-store-finish:not(.rw-pick) { display: none; }
  .rw-store-box:not(.rw-store-vidon) .rw-store-finish.rw-pick::before { content: "Finish: "; font-weight: 600; color: var(--ui-dim); }
  .rw-store-dname { flex-wrap: wrap; row-gap: 0; }
  .rw-store-dname b { max-width: 100%; line-height: 22px; }
  .rw-store-dname span { line-height: 16px; }
}
/* an earned car (owner decision 2026-12-16: achievement rewards only): a locked preview in its own
   color, no paints or finish, a lock tag on the picture, and the goal with the player's progress */
.rw-store-earnedcar .rw-store-paints { display: none; }
.rw-store-dl { position: relative; }
.rw-store-locktag { position: absolute; left: 8px; top: 8px; display: none; padding: 3px 10px; border-radius: 8px; background: rgba(43, 21, 80, 0.88);
  box-shadow: inset 0 0 0 1px #9b73e6; color: #e6dcff; font-size: 14px; font-weight: 800; letter-spacing: 0.04em; pointer-events: none; }
.rw-store-earnedcar .rw-store-locktag { display: block; }
.rw-store-earnedcar .rw-store-big { filter: saturate(0.75) brightness(0.85); }
.rw-store-earn { flex: none; display: none; flex-wrap: wrap; align-items: baseline; justify-content: space-between; column-gap: 8px; row-gap: 3px; padding: 6px 8px; border-radius: 10px; background: rgba(155, 115, 230, 0.14); box-shadow: inset 0 0 0 1px rgba(155, 115, 230, 0.45); }
.rw-store-earnedcar .rw-store-earn { display: flex; }
.rw-store-earn b { flex: 1 1 auto; min-width: 0; font-size: 14px; font-weight: 700; color: #e6dcff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-earn i { display: block; flex: 1 0 100%; order: 3; height: 8px; border-radius: 4px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.rw-store-earn i u { display: block; height: 100%; border-radius: 4px; background: #ffd23f; transform-origin: left; }
.rw-store-earn small { flex: 0 1 auto; min-width: 0; font-size: 14px; font-weight: 600; color: var(--ui-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
@media (min-height: 371px) { .rw-store-earnedcar .rw-store-dmsg { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; align-self: stretch; flex: 0 1 auto; } }
/* a car on sale that optional videos can also open: the finish steps in one button, the video beside it */
.rw-store-vid { display: none; min-height: 40px; padding: 0 4px; border: 0; border-radius: 10px; background: rgba(25, 195, 192, 0.16); color: #bff3f1; font: inherit; font-size: 14px; font-weight: 700;
  box-shadow: inset 0 0 0 1px rgba(25, 195, 192, 0.6); touch-action: manipulation; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-vidon .rw-store-vid { display: block; }
.rw-store-vidon .rw-store-dr .rw-store-finishes { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
.rw-store-vidon .rw-store-finish:not(.rw-pick) { display: none; }
.rw-store-vid[disabled] { opacity: 0.55; }
@media (max-height: 340px) { .rw-store-vid { min-height: 36px; } .rw-store-earn { padding: 3px 8px; row-gap: 2px; } .rw-store-earn b, .rw-store-earn small { line-height: 16px; } }
/* an unlock text (the economy's own words) may take two lines */
.rw-store-dsub.rw-store-locked { white-space: normal; align-items: flex-start; }
.rw-store-dsub.rw-store-locked span { color: #c9b4ff; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; line-height: 1.2; }
.rw-store-finishes { flex: none; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 4px; }
.rw-store-finish { min-height: 40px; padding: 0 2px; border: 0; border-radius: 10px; background: var(--ui-raise); color: inherit; font: inherit; font-size: 14px; font-weight: 700;
  box-shadow: inset 0 0 0 1px var(--ui-line); touch-action: manipulation; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-finish.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
/* short phones (320 to 340 px high): the car up close keeps BUY and BACK on screen with the finish row */
@media (max-height: 340px) {
  .rw-store-dr { gap: 4px; }
  .rw-store-dname b { font-size: 18px; }
  .rw-store-dname span { font-size: 16px; }
  .rw-store-dsub { font-size: 14px; }
  .rw-store-stats { row-gap: 2px; }
  .rw-store-stats span { font-size: 14px; line-height: 18px; }
  .rw-store-stats i { height: 10px; }
  .rw-store-finish { min-height: 36px; }
}
/* up close, the status line already says what the message would (a sliver of it would read as cut off) */
@media (max-height: 370px) { .rw-store-card .rw-store-dmsg { display: none; } }
/* after a buy: how to use it */
.rw-store-howto { position: absolute; left: var(--ui-s3); right: var(--ui-s3); bottom: var(--ui-s3); top: 60px; display: none; flex-direction: column; gap: 6px;
  padding: var(--ui-s2) var(--ui-s3); border-radius: var(--ui-r-card); background: #1b2029; box-shadow: inset 0 0 0 2px var(--ui-teal), var(--ui-shadow-card); overflow: hidden; }
.rw-store-howto.rw-on { display: flex; }
.rw-store-howto h3 { margin: 0; font-size: 20px; font-weight: 800; line-height: 1.2; color: var(--ui-teal); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-howto p { margin: 0; font-size: 16px; line-height: 1.25; }
.rw-store-howto ul { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 3px; }
.rw-store-howto li { font-size: 16px; line-height: 1.25; padding-left: 14px; position: relative; }
.rw-store-howto li::before { content: ""; position: absolute; left: 2px; top: 0.5em; width: 6px; height: 6px; border-radius: 3px; background: var(--ui-accent-hi); }
.rw-store-howto .rw-store-foot { margin-top: auto; }
@media (max-height: 300px) {
  .rw-store-box { padding: 4px var(--ui-s2) var(--ui-s2); gap: 4px; }
  .rw-store-plain .rw-store-cols { gap: var(--ui-s2); }
  .rw-store-dmsg { display: none; }
  .rw-store-stats { row-gap: 3px; }
  .rw-store-stats span { font-size: 15px; }
  .rw-store-dr { gap: 4px; }
  .rw-store-finish { min-height: 36px; }
  .rw-store-dsub { font-size: 14px; }
  .rw-store-howto { top: 54px; padding: 4px var(--ui-s2); gap: 3px; }
  .rw-store-howto h3 { font-size: 18px; }
  .rw-store-howto p, .rw-store-howto li { font-size: 15px; line-height: 1.2; }
}
`;
// 'CORAL MOTORS' (the sign) reads as a title here: 'Coral Motors'.
const titleCase = (t) => String(t || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const hex = (c) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');
// Canvas sizes in pixels (the drawing buffer): a tile's picture and the big one.
export const THUMB_W = 256, THUMB_H = 112, BIG_W = 512, BIG_H = 288;

/**
 * handlers: { onPick(id), onPaint(i), onFinish(i), onVideo(), onAction(), onClose(), onTune(), onBack(), onGo(), onTurn(px) }.
 * Returns { show(view, swatches, extra), hide(), isOpen(), pics(), showHowTo(card), hideHowTo() }
 * or null without a DOM.
 * swatches: optional { itemId: [colors] } drawn as dots on an item's line.
 * extra: optional { tune: 'Baywood Grand' } shows the Tune button for the car of that name.
 * pics(): { thumbs: { id: canvas }, big: canvas, card: picked car id or '' } for render/carthumbs.js.
 */
/** What the panel's buttons were built for: the shop and its item ids in order. */
export function storeKey(view) {
  let k = view.title;
  for (const l of view.lines) k += '\n' + l.id;
  return k;
}
export function createShopPanel(uiRoot, handlers) {
  if (!uiRoot || typeof document === 'undefined') return null;
  const mk = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  const button = (cls, parent, text, fn) => {
    const b = mk('button', cls, parent, text);
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  ensureUiTokens(document);
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = mk('div', 'rw-store', uiRoot);
  const freshOpen = guardCarriedTaps(panel); // the tap that opens the sheet must not also press on it
  panel.setAttribute('role', 'dialog');
  const box = mk('div', 'rw-store-box rw-ui-sheet', panel);
  const head = mk('div', 'rw-store-head rw-ui-head', box);
  const titleEl = mk('h2', 'rw-ui-title', head);
  const balEl = mk('span', 'rw-store-bal rw-ui-chip', head);
  // The showroom's way to the Tuning screen (systems/tuning.js). It names the car it opens: in the head of
  // the grid the car the player drove here, up close the owned car in the picture.
  const tuneBtn = button('rw-store-tune rw-ui-btn', head, 'Tune', () => { if (handlers.onTune) handlers.onTune(); });
  tuneBtn.dataset.role = 'store-tune';
  tuneBtn.style.display = 'none';
  // A test drive of the car up close (systems/loaner.js): beside Buy, where Tune stands for an owned car
  // (a car is either owned or can be test driven, never both).
  const testBtn = button('rw-store-tune rw-store-test rw-ui-btn', head, 'Test drive', () => { if (handlers.onTest && !testBtn.disabled) { testBtn.disabled = true; handlers.onTest(); } });
  testBtn.dataset.role = 'store-test';
  testBtn.style.display = 'none';
  // Back is first in the head (as in the pause menu and every panel), on screen in every view, and the only
  // Back there is: from a car up close to all the cars, from there out of the panel.
  const closeBtn = backButton(document, head, 'Back', () => {
    if (cardId && handlers.onBack) handlers.onBack();
    else handlers.onClose();
  }, 'Back');
  closeBtn.classList.add('rw-store-close');
  closeBtn.dataset.role = 'store-close';
  const cols = mk('div', 'rw-store-cols', box);
  const grid = mk('div', 'rw-store-grid', cols);
  const side = mk('div', 'rw-store-side', cols);
  const msgEl = mk('div', 'rw-store-msg', side);
  msgEl.setAttribute('aria-live', 'polite');
  const foot = mk('div', 'rw-store-foot', side);
  const buyBtn = button('rw-store-btn rw-store-buy rw-ui-btn rw-ui-primary', foot, 'Buy', () => handlers.onAction());
  // The car up close (the showroom).
  const detail = mk('div', 'rw-store-detail', box);
  const dl = mk('div', 'rw-store-dl', detail);
  const big = mk('canvas', 'rw-store-big', dl);
  big.width = BIG_W;
  big.height = BIG_H;
  big.setAttribute('role', 'img');
  big.dataset.role = 'store-big';
  // A drag on the picture turns the car (handlers.onTurn(pixels)); it turns slowly by itself otherwise.
  let turnId = -1, turnX = 0;
  big.style.touchAction = 'none';
  big.addEventListener('pointerdown', (e) => { turnId = e.pointerId; turnX = e.clientX; if (big.setPointerCapture) big.setPointerCapture(e.pointerId); });
  big.addEventListener('pointermove', (e) => {
    if (e.pointerId !== turnId) return;
    if (handlers.onTurn) handlers.onTurn(e.clientX - turnX);
    turnX = e.clientX;
  });
  const turnEnd = (e) => { if (e.pointerId === turnId) turnId = -1; };
  big.addEventListener('pointerup', turnEnd);
  big.addEventListener('pointercancel', turnEnd);
  const paints = mk('div', 'rw-store-paints', dl);
  const lockTag = mk('div', 'rw-store-locktag', dl, 'LOCKED: EARN IT');
  lockTag.dataset.role = 'store-locktag';
  const dr = mk('div', 'rw-store-dr', detail);
  const dname = mk('div', 'rw-store-dname', dr);
  const dnameB = mk('b', '', dname);
  const dprice = mk('span', '', dname);
  // Top speed and where the car stands for the player: owned, points short, or what earns it.
  const dsub = mk('div', 'rw-store-dsub', dr);
  dsub.dataset.role = 'store-dsub';
  const dtop = mk('b', '', dsub);
  const dstate = mk('span', '', dsub);
  const stats = mk('div', 'rw-store-stats', dr);
  stats.dataset.role = 'store-stats';
  // An earned car: what earns it and how far the player is.
  const earn = mk('div', 'rw-store-earn', dr);
  earn.dataset.role = 'store-earn';
  const earnHow = mk('b', '', earn);
  const earnBar = mk('i', '', earn);
  const earnFill = mk('u', '', earnBar);
  const earnText = mk('small', '', earn);
  earnBar.setAttribute('role', 'progressbar');
  // The finish: what the picture shows is what is delivered.
  const finishes = mk('div', 'rw-store-finishes', dr);
  finishes.dataset.role = 'store-finishes';
  const dmsg = mk('div', 'rw-store-dmsg', dr);
  dmsg.setAttribute('aria-live', 'polite');
  // One BUY button: in the side pane (clothing), moved into the car up close (showroom).
  const dfoot = mk('div', 'rw-store-dfoot', dr);
  // After a buy: where it is and how to drive it.
  const howto = mk('div', 'rw-store-howto', box);
  howto.setAttribute('role', 'dialog');
  howto.dataset.role = 'store-howto';
  const hTitle = mk('h3', '', howto);
  const hWhere = mk('p', '', howto);
  const hList = mk('ul', '', howto);
  const hFoot = mk('div', 'rw-store-foot', howto);
  const hGo = button('rw-store-btn rw-store-go rw-ui-btn rw-ui-primary', hFoot, 'GO TO IT', () => { if (handlers.onGo) handlers.onGo(); });
  hGo.dataset.role = 'store-go';
  const hOk = button('rw-store-btn rw-store-ok rw-ui-btn', hFoot, 'Keep shopping', () => { howto.classList.remove('rw-on'); });
  hOk.dataset.role = 'store-ok';
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
  let vidBtn = null;
  let open = false, builtFor = '', itemEls = {}, paintEls = [], finishEls = [], thumbs = {}, statEls = [], cardId = '';

  function rebuild(view, swatches) {
    grid.textContent = '';
    paints.textContent = '';
    finishes.textContent = '';
    itemEls = {};
    paintEls = [];
    finishEls = [];
    thumbs = {};
    const cars = !!view.paints;
    for (const l of view.lines) {
      const b = mk('button', 'rw-store-item', grid);
      b.type = 'button';
      b.dataset.item = l.id;
      if (cars) {
        const c = mk('canvas', 'rw-store-pic', b);
        c.width = THUMB_W;
        c.height = THUMB_H;
        c.dataset.pic = l.id;
        thumbs[l.id] = c;
      }
      mk('span', '', b, l.name);
      const sub = mk('small', '', b);
      const sw = swatches && swatches[l.id];
      if (sw) for (const c of sw) mk('b', '', sub).style.background = hex(c);
      itemEls[l.id] = { el: b, state: mk(cars ? 'em' : 'i', cars ? 'rw-store-tag' : '', sub), st: '' };
      itemEls[l.id].state.style.fontStyle = 'normal';
      b.addEventListener('click', () => handlers.onPick(l.id));
    }
    box.classList.toggle('rw-store-paint-on', cars);
    box.classList.toggle('rw-store-plain', !cars);
    if (cars) {
      view.paints.forEach((p, i) => {
        const b = button('rw-store-paint', paints, '', () => handlers.onPaint(i));
        b.dataset.paint = String(i);
        b.style.backgroundColor = hex(p[1]);
        b.setAttribute('aria-label', p[0]);
        paintEls.push(b);
      });
      if (view.finishes) view.finishes.forEach((f, i) => {
        // A tap picks this finish; on a narrow phone only the picked one shows, and a tap steps to the next.
        const b = button('rw-store-finish', finishes, f[0], () => {
          if (!handlers.onFinish) return;
          const one = b.classList.contains('rw-pick') && finishEls.length > 1 && finishEls.every((e) => e === b || !e.offsetWidth);
          handlers.onFinish(one ? (i + 1) % finishEls.length : i);
        });
        b.dataset.finish = String(i);
        finishEls.push(b);
      });
      vidBtn = button('rw-store-vid', finishes, '', () => { if (handlers.onVideo) { vidBtn.disabled = true; vidBtn.textContent = LOADING; handlers.onVideo(); } });
      vidBtn.dataset.role = 'store-video';
    }
  }
  function showCard(card) {
    cardId = card ? card.id : '';
    box.classList.toggle('rw-store-card', !!card);
    const home = card ? dfoot : foot;
    if (buyBtn.parentNode !== home) home.insertBefore(buyBtn, home.firstChild);
    const tuneHome = card ? dfoot : head;
    if (tuneBtn.parentNode !== tuneHome) tuneHome.appendChild(tuneBtn);
    const test = card && card.test ? card.test : null;
    if (test && testBtn.parentNode !== dfoot) dfoot.appendChild(testBtn);
    testBtn.style.display = test ? '' : 'none';
    testBtn.disabled = false;
    if (test) {
      testBtn.textContent = test.label;
      testBtn.dataset.mode = test.mode;
      testBtn.setAttribute('aria-label', test.say);
    }
    if (!card) return;
    dnameB.textContent = card.name;
    dprice.textContent = card.priceText;
    dprice.classList.toggle('rw-owned', card.owned);
    dtop.textContent = card.topText || '';
    dstate.textContent = card.owned ? 'In your garage' : card.earn ? 'Earn it' : card.gift ? 'Story reward: ' + card.gift : card.status === 'locked' ? card.lock : card.status === 'short' ? card.short.toLocaleString('en-US') + ' pts to go' : 'You can buy it';
    finishes.style.display = card.status === 'locked' ? 'none' : '';
    dsub.classList.toggle('rw-store-locked', card.status === 'locked' && !card.earn);
    dsub.classList.toggle('rw-store-gift', !!card.gift && !card.owned && !card.earn); // the mission name takes the whole line on the smallest phone; the Speed bar below still shows the pace
    const g = card.earn;
    box.classList.toggle('rw-store-earnedcar', !!g);
    if (g) {
      earnHow.textContent = 'Finish ' + g.adventure;
      earnFill.style.transform = 'scaleX(' + (g.need > 0 ? Math.max(0.02, g.have / g.need) : 0.02) + ')';
      earnText.textContent = g.text;
      earnBar.setAttribute('aria-label', g.adventure + ': ' + g.text);
    }
    const vids = card.videos;
    box.classList.toggle('rw-store-vidon', !!vids && !!vidBtn);
    if (vids && vidBtn) {
      vidBtn.textContent = '\u25B6 Video ' + vids.have + '/' + vids.need;
      vidBtn.setAttribute('aria-label', 'Watch an optional video: ' + vids.have + ' of ' + vids.need + ' open the ' + card.name + ' for free');
      vidBtn.disabled = false;
    }
    big.setAttribute('aria-label', 'Picture of the ' + card.name);
    if (statEls.length !== card.stats.length) {
      stats.textContent = '';
      statEls = card.stats.map(() => {
        const label = mk('span', '', stats);
        const bar = mk('i', '', stats);
        const fill = mk('b', '', bar);
        bar.setAttribute('role', 'img');
        return { label, bar, fill, word: mk('small', '', stats) };
      });
    }
    card.stats.forEach((s, i) => {
      const e = statEls[i];
      e.label.textContent = s.label;
      e.fill.style.width = Math.round(s.value * 100) + '%';
      e.bar.setAttribute('aria-label', s.label + ': ' + s.text);
      e.bar.dataset.stat = s.id;
      e.word.textContent = s.text;
    });
  }
  return {
    show(view, swatches, extra) {
      const tune = (extra && extra.tune) || '';
      tuneBtn.style.display = tune ? '' : 'none';
      tuneBtn.textContent = 'Tune';
      // 'Tune Baywood Grand' on one line; on a narrow head the name goes under 'Tune' (CSS above).
      if (!view.card) mk('span', 'rw-store-tune-car', tuneBtn, tune);
      tuneBtn.setAttribute('aria-label', 'Tune the ' + tune);
      // Built again when the shop or its list changes: a story outfit won
      // since the last visit hangs on the rail as a new line (the burn-in:
      // the panel had no button for it, threw, and the shop never opened again).
      const key = storeKey(view);
      if (builtFor !== key) {
        rebuild(view, swatches);
        builtFor = key;
      }
      panel.setAttribute('aria-label', view.title);
      titleEl.textContent = titleCase(view.title);
      balEl.textContent = view.balanceText.replace(' POINTS', ' pts');
      for (const l of view.lines) {
        const it = itemEls[l.id];
        it.el.classList.toggle('rw-owned', l.owned);
        it.el.classList.toggle('rw-poor', l.poor);
        it.el.classList.toggle('rw-pick', l.picked);
        it.state.textContent = l.badge || (l.on ? 'Wearing' : l.owned ? 'Owned' : l.state + ' pts');
        if (l.status && it.st !== l.status) {
          if (it.st) it.el.classList.remove('rw-st-' + it.st);
          it.st = l.status;
          it.el.classList.add('rw-st-' + l.status);
        }
        it.el.setAttribute('aria-label', l.name + ', ' + (l.owned ? l.state.toLowerCase() : l.status === 'locked' ? 'locked: ' + l.lock : l.price + ' points'));
      }
      for (let i = 0; i < paintEls.length; i++) paintEls[i].classList.toggle('rw-pick', i === view.paint);
      for (let i = 0; i < finishEls.length; i++) finishEls[i].classList.toggle('rw-pick', i === view.finish);
      if (!view.card) box.classList.remove('rw-store-earnedcar', 'rw-store-vidon');
      showCard(view.card || null);
      msgEl.textContent = view.message;
      dmsg.textContent = view.message;
      buyBtn.textContent = view.action.label;
      buyBtn.disabled = !view.action.enabled;
      if (!open) freshOpen();
      open = true;
      panel.classList.add('rw-store-open');
    },
    hide() {
      open = false;
      howto.classList.remove('rw-on');
      panel.classList.remove('rw-store-open');
    },
    isOpen: () => open,
    pics: () => ({ thumbs, big, card: cardId }),
    /** The card after a buy (core/carcard.js howToUse): where, how to get in, three control lines. */
    showHowTo(h) {
      hTitle.textContent = h.title;
      hWhere.textContent = h.where + ' ' + h.enter;
      hList.textContent = '';
      for (const line of h.controls) mk('li', '', hList, line);
      mk('li', '', hList, h.gps);
      howto.classList.add('rw-on');
    },
    hideHowTo() { howto.classList.remove('rw-on'); },
    get howToOpen() { return howto.classList.contains('rw-on'); },
  };
}

// ---- the shop HUD (docs/UI.md "Inside a shop") ------------------------------------
// While the player is inside a walk-in place the street HUD steps back: no
// FIRE, SWAP, RUN, LOCK, minimap, flag, photo or route pills (`rw-inshop` on
// the UI root hides them). What stays: the move stick, ENTER (lit and
// pulsing at the counter), the points, pause, the prompt strip (larger), and
// two things of its own: an EXIT door button with the shop's name at the top
// left, and a tag hung over the counter in the world that says what the
// counter does.
export const SHOP_HUD_HIDES = ['.rw-fire', '.rw-dbfire', '.rw-lock', '.rw-a-swap', '.rw-a-carswap', '.rw-a-run', '.rw-a-reload', '.rw-more', '.rw-sec',
  '.rw-extra', '.rw-mark', '.rw-snapcam', '.rw-tl', '.rw-objcell', '.rw-nav', '.rw-street', '.rw-speedbox', '.rw-boostbar', '.rw-radiocap', '.rw-chud',
  '.rw-wanted', '.rw-combo', '.rw-k-hint', '.rw-k-objective', '.rw-k-district']; // the last three: driving hints and street news
const HUD_CSS = SHOP_HUD_HIDES.map((s) => '.rw-inshop ' + s).join(', ') + ` { display: none !important; }
.rw-inshop .rw-prompt { width: 360px; margin-left: -180px; height: 38px; line-height: 38px; font-size: 18px; font-weight: 800; box-shadow: 0 0 0 2px #ffd34d, 0 6px 18px rgba(0, 0, 0, 0.35); }
.rw-inshop .rw-enter:not(.rw-dim) .rw-face { animation: rw-shop-pulse 1.1s ease-in-out infinite; background: #ffd34d; color: #1a120d; opacity: 1; }
@keyframes rw-shop-pulse { 0%, 100% { transform: scale(1); box-shadow: 0 0 0 0 rgba(255, 211, 77, 0.7); } 50% { transform: scale(1.12); box-shadow: 0 0 0 12px rgba(255, 211, 77, 0); } }
.rw-shophud { position: absolute; inset: 0; pointer-events: none; z-index: 12; display: none; font: 700 16px/1.2 var(--ui-font, system-ui, sans-serif); color: #fff; }
.rw-inshop .rw-shophud { display: block; }
.rw-shophud-bar { position: absolute; left: calc(8px + var(--ui-sl, 0px)); top: calc(8px + var(--ui-st, 0px)); display: flex; align-items: center; gap: 8px; pointer-events: auto; }
.rw-shophud-exit { min-width: 48px; min-height: 48px; padding: 0 14px 0 10px; border: 0; border-radius: 14px; background: rgba(12, 14, 20, 0.72);
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.22); color: #fff; font: 800 16px/1 var(--ui-font, system-ui, sans-serif); letter-spacing: 0.04em;
  display: inline-flex; align-items: center; gap: 8px; touch-action: manipulation; -webkit-tap-highlight-color: transparent; }
.rw-shophud-exit:active { background: rgba(40, 44, 56, 0.85); }
.rw-shophud-exit svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; }
.rw-shophud-name { padding: 6px 12px; border-radius: 999px; background: rgba(12, 14, 20, 0.55); font-size: 16px; font-weight: 750; letter-spacing: 0.06em; white-space: nowrap; }
.rw-shophud-tag { position: absolute; left: 0; top: 0; transform: translate(-9999px, 0); display: flex; flex-direction: column; align-items: center; gap: 2px; white-space: nowrap; will-change: transform; }
.rw-shophud-tag span { padding: 6px 14px; border-radius: 12px; background: rgba(12, 14, 20, 0.78); box-shadow: inset 0 0 0 2px var(--rw-shop-c, #ffd34d); font-size: 16px; font-weight: 800; }
.rw-shophud-tag i { width: 0; height: 0; border-left: 9px solid transparent; border-right: 9px solid transparent; border-top: 11px solid var(--rw-shop-c, #ffd34d); }
.rw-shophud-tag.rw-here span { background: #ffd34d; color: #1a120d; font-size: 18px; box-shadow: 0 0 18px rgba(255, 211, 77, 0.6); }
.rw-shophud-tag.rw-here i { border-top-color: #ffd34d; }
/* the way out and the car on show (owner feedback 2026-12-08: "hard to navigate around" in a store) */
.rw-shophud-tag.rw-mark-exit span { box-shadow: inset 0 0 0 2px #7fe3a0; }
.rw-shophud-tag.rw-mark-exit i { border-top-color: #7fe3a0; }
.rw-shophud-tag.rw-mark-exit.rw-behind i { display: none; }
.rw-shophud-tag.rw-mark-show span { box-shadow: inset 0 0 0 2px #8fd6ff; font-weight: 700; }
.rw-shophud-tag.rw-mark-show i { border-top-color: #8fd6ff; }
.rw-shophud-hint { position: absolute; left: 50%; bottom: calc(var(--ui-sb, 0px) + 8px); transform: translateX(-50%); max-width: calc(100% - 340px); padding: 6px 14px;
  border-radius: 12px; background: rgba(12, 14, 20, 0.7); font-size: 16px; font-weight: 700; line-height: 1.2; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; display: none; }
.rw-shophud-hint.rw-on { display: block; }
.rw-shoppanel .rw-shophud-tag, .rw-shoppanel .rw-shophud-hint, .rw-shoporbit .rw-shophud-tag, .rw-shoporbit .rw-shophud-hint { visibility: hidden; }
@media (max-width: 739px) { .rw-shophud-hint { font-size: 15px; max-width: calc(100% - 300px); } }
@media (prefers-reduced-motion: reduce) { .rw-inshop .rw-enter:not(.rw-dim) .rw-face { animation: none; } }
`;
const EXIT_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4H6v16h8"/><path d="M10 12h10M17 8l4 4-4 4"/></svg>';

/** The counter tag's two lines: away from the counter, and standing at it. */
export function counterTag(counterPrompt) {
  const near = counterPrompt || 'Tap ENTER';
  return { away: 'Counter: ' + near.replace(/^Tap ENTER:\s*/, ''), near };
}

/**
 * handlers: { onLeave() }. Returns { show(shop), hide(), place(camera, point, here), isShown() }
 * or null without a DOM. shop: { name, counter (the counter prompt), color ('#rrggbb') }.
 * place: hangs the counter tag over `point` ({ x, y, z }, world) as `camera` sees it;
 * `here` (standing at the counter) turns the tag into the ENTER line.
 */
export function createShopHud(uiRoot, handlers = {}) {
  if (!uiRoot || typeof document === 'undefined') return null;
  ensureUiTokens(document);
  const style = document.createElement('style');
  style.textContent = HUD_CSS;
  document.head.appendChild(style);
  const mk = (tag, cls, parent) => {
    const e = document.createElement(tag);
    e.className = cls;
    parent.appendChild(e);
    return e;
  };
  const root = mk('div', 'rw-shophud', uiRoot);
  const bar = mk('div', 'rw-shophud-bar', root);
  const exit = mk('button', 'rw-shophud-exit', bar);
  exit.type = 'button';
  exit.dataset.role = 'shop-exit';
  exit.setAttribute('aria-label', 'Leave the shop');
  exit.innerHTML = EXIT_ICON + '<b>EXIT</b>';
  const name = mk('div', 'rw-shophud-name', bar);
  // A tag hung over a point of the room: { el, text, tx, ty, vis }.
  const makeTag = (cls, role) => {
    const el = mk('div', 'rw-shophud-tag' + (cls ? ' ' + cls : ''), root);
    el.dataset.role = role;
    const text = mk('span', '', el);
    mk('i', '', el);
    return { el, text, tx: -1e4, ty: 0, vis: false, say: '' };
  };
  const counterT = makeTag('', 'shop-tag');
  const exitT = makeTag('rw-mark-exit', 'shop-exit-tag');
  const showT = makeTag('rw-mark-show', 'shop-show-tag');
  const tag = counterT.el, tagText = counterT.text;
  // The hint line at the bottom while away from the counter.
  const hint = mk('div', 'rw-shophud-hint', root);
  hint.dataset.role = 'shop-hint';
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) bar.addEventListener(t, (e) => e.stopPropagation());
  exit.addEventListener('click', () => { if (handlers.onLeave) handlers.onLeave(); });
  let shown = false, here = null, lines = counterTag(''), hintOn = false;
  const off = (T) => {
    if (!T.vis && T.tx === -1e4) return;
    T.el.style.transform = 'translate(-9999px, 0)';
    T.tx = -1e4;
    T.vis = false;
  };
  const say = (T, text) => { if (T.say !== text) { T.say = text; T.text.textContent = text; } };
  // World to screen with the camera's own matrices (one frame old at most). False when behind the camera.
  const S = { x: 0, y: 0, behind: false };
  function project(cam, point) {
    const V = cam.matrixWorldInverse && cam.matrixWorldInverse.elements, M = cam.projectionMatrix && cam.projectionMatrix.elements;
    const W = uiRoot.clientWidth || 0, H = uiRoot.clientHeight || 0;
    if (!V || !M || !W) return false;
    const x = point.x, y = point.y, z = point.z;
    const vx = V[0] * x + V[4] * y + V[8] * z + V[12], vy = V[1] * x + V[5] * y + V[9] * z + V[13], vz = V[2] * x + V[6] * y + V[10] * z + V[14];
    const cx = M[0] * vx + M[4] * vy + M[8] * vz + M[12], cy = M[1] * vx + M[5] * vy + M[9] * vz + M[13], cw = M[3] * vx + M[7] * vy + M[11] * vz + M[15];
    S.behind = !(cw > 0.1);
    if (S.behind) return true;
    S.x = Math.round((cx / cw * 0.5 + 0.5) * W);
    S.y = Math.round((0.5 - cy / cw * 0.5) * H);
    return true;
  }
  function put(T, sx, sy) {
    if (T.vis && Math.abs(sx - T.tx) < 1 && Math.abs(sy - T.ty) < 1) return;
    T.tx = sx; T.ty = sy; T.vis = true;
    T.el.style.transform = 'translate(' + sx + 'px, ' + sy + 'px) translate(-50%, -100%)';
  }
  // A tag over a point, held on screen near the edge it would leave by, clear of the top bar and the points.
  function hang(T, cam, point) {
    if (!point || !project(cam, point)) { off(T); return; }
    const W = uiRoot.clientWidth, H = uiRoot.clientHeight;
    if (S.behind || S.x < -W * 0.25 || S.x > W * 1.25 || S.y > H) { off(T); return; }
    put(T, Math.max(130, Math.min(W - 130, S.x)), Math.max(140, Math.min(H - 40, S.y)));
  }

  return {
    show(shop) {
      name.textContent = shop.name || '';
      lines = counterTag(shop.counter);
      tag.style.setProperty('--rw-shop-c', shop.color || '#ffd34d');
      hint.textContent = shop.hint || '';
      here = null;
      shown = true;
      uiRoot.classList.add('rw-inshop');
    },
    hide() {
      shown = false;
      uiRoot.classList.remove('rw-inshop');
      off(counterT); off(exitT); off(showT);
      hint.classList.remove('rw-on');
      hintOn = false;
    },
    isShown: () => shown,
    get tagText() { return tagText.textContent; },
    /**
     * Hang the tags: the counter over `point`; marks (optional): { exit, show, showText }
     * the door (a tag over it in view; behind the camera, held at the bottom edge) and the car on show.
     */
    place(cam, point, atCounter, marks = null) {
      if (!shown || !cam || !point) return;
      const h = !!atCounter;
      if (h !== here) {
        here = h;
        tagText.textContent = h ? lines.near : lines.away;
        tag.classList.toggle('rw-here', h);
      }
      hang(counterT, cam, point);
      const wantHint = !h && !(marks && marks.near) && !!hint.textContent;
      if (wantHint !== hintOn) { hintOn = wantHint; hint.classList.toggle('rw-on', wantHint); }
      if (!marks) return;
      // The door: over it when in view; behind the player, a note at the bottom left of the hint.
      if (marks.exit && project(cam, marks.exit)) {
        const W = uiRoot.clientWidth, H = uiRoot.clientHeight;
        const back = S.behind || S.y > H || S.x < 0 || S.x > W;
        say(exitT, back ? 'Door: behind you' : 'Door: walk out to leave');
        exitT.el.classList.toggle('rw-behind', back);
        if (back && (h || marks.near)) off(exitT); // at the counter or the car the prompt strip has the bottom
        else if (back) put(exitT, Math.round(W / 2), H - (hintOn ? 56 : 12));
        else put(exitT, Math.max(130, Math.min(W - 130, S.x)), Math.max(88, Math.min(H - 40, S.y)));
      } else off(exitT);
      if (marks.show) {
        say(showT, marks.showText || 'On show');
        hang(showT, cam, marks.show);
      } else off(showT);
    },
  };
}
