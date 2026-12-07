import { ensureUiTokens } from './tokens.js';
// The buy panel of a walk-in place (docs/DESIGN_SB.md D2): the car showroom
// and the clothing shop. It only draws what core/shopstock.js panelView
// says and reports taps; the weapons keep the wallet's own Shop panel
// (systems/wallet.js), so there is one buy flow for them.
// Every touch target is at least 48 px, every text 16 px; the panel fits 640 x 360.
// Two panes: the things on sale on the left (the list scrolls when it must),
// the colors, the price line and BUY on the right. The look is ui/tokens.js.
const CSS = `
.rw-store { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  background: rgba(4, 6, 10, 0.45); pointer-events: auto; touch-action: none; }
.rw-store.rw-store-open { display: flex; }
@media (prefers-reduced-motion: no-preference) { html:not([data-rw-calm="on"]) .rw-store.rw-store-open > .rw-store-box { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); } }
.rw-store-box { width: min(760px, 100%); max-height: 100%; display: flex; flex-direction: column; gap: var(--ui-s2); padding: var(--ui-s2) var(--ui-s3) var(--ui-s3); }
.rw-store-head { flex: none; padding-left: var(--ui-s1); }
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
.rw-store-paints { flex: none; display: grid; grid-template-columns: repeat(4, 48px); gap: 4px; }
.rw-store-paint { width: 48px; height: 48px; border-radius: 12px; border: 0; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.3); padding: 0; touch-action: manipulation; }
.rw-store-paint.rw-pick { box-shadow: inset 0 0 0 3px #ffffff, 0 0 0 3px var(--ui-accent); }
.rw-store-msg { flex: 1 1 auto; min-height: 0; overflow: hidden; display: flex; align-items: center; font-weight: 500; font-size: var(--ui-t-body); line-height: 1.25; color: var(--ui-text); }
.rw-store-foot { flex: none; display: flex; gap: var(--ui-s2); }
.rw-store-btn { flex: 1 1 0; min-width: 0; padding: 0 var(--ui-s2); }
.rw-store-buy { flex: 1.5 1 0; }
.rw-store-buy[disabled] { background: var(--ui-raise); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); opacity: 1; }
@media (min-height: 400px) { .rw-store-box { padding: var(--ui-s3) var(--ui-s4) var(--ui-s4); gap: var(--ui-s3); } .rw-store-item { min-height: 64px; } }
/* a store without colors on a narrow phone: two wider columns, so the dots and the price stay on one line */
@media (max-width: 739px) { .rw-store-plain .rw-store-item { padding: 4px 8px; } }
@media (max-width: 679px) { .rw-store-plain .rw-store-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
/* 740 px wide or more (any height from 360): the sixteen cars in four columns, no scrolling */
@media (min-width: 740px) { .rw-store-paint-on .rw-store-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); } }
/* short screens (748x285, 690x280): the colors in two rows of six so BUY and CLOSE stay on screen; the cars scroll beside them */
@media (max-height: 300px) {
  .rw-store-paint-on .rw-store-side { flex-basis: 308px; }
  .rw-store-paint-on .rw-store-paints { grid-template-columns: repeat(6, 48px); }
  .rw-store-paint-on .rw-store-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
`;
// 'CORAL MOTORS' (the sign) reads as a title here: 'Coral Motors'.
const titleCase = (t) => String(t || '').toLowerCase().replace(/(^|\s)\S/g, (c) => c.toUpperCase());
const hex = (c) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');

/**
 * handlers: { onPick(id), onPaint(i), onAction(), onClose(), onTune() }.
 * Returns { show(view, swatches, extra), hide(), isOpen() } or null without a DOM.
 * swatches: optional { itemId: [colors] } drawn as dots on an item's line.
 * extra: optional { tune: true } shows the TUNE MY CAR button in the head.
 */
export function createShopPanel(uiRoot, handlers) {
  if (!uiRoot || typeof document === 'undefined') return null;
  const mk = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    e.className = cls;
    if (text) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  ensureUiTokens(document);
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = mk('div', 'rw-store', uiRoot);
  panel.setAttribute('role', 'dialog');
  const box = mk('div', 'rw-store-box rw-ui-sheet', panel);
  const head = mk('div', 'rw-store-head rw-ui-head', box);
  const titleEl = mk('h2', 'rw-ui-title', head);
  const balEl = mk('span', 'rw-store-bal rw-ui-chip', head);
  // The showroom's way to the Tuning screen (systems/tuning.js) for the player's own car.
  const tuneBtn = mk('button', 'rw-store-tune rw-ui-btn', head, 'TUNE MY CAR');
  tuneBtn.type = 'button';
  tuneBtn.dataset.role = 'store-tune';
  tuneBtn.style.display = 'none';
  tuneBtn.addEventListener('click', () => { if (handlers.onTune) handlers.onTune(); });
  const cols = mk('div', 'rw-store-cols', box);
  const grid = mk('div', 'rw-store-grid', cols);
  const side = mk('div', 'rw-store-side', cols);
  const paints = mk('div', 'rw-store-paints', side);
  const msgEl = mk('div', 'rw-store-msg', side);
  msgEl.setAttribute('aria-live', 'polite');
  const foot = mk('div', 'rw-store-foot', side);
  const buyBtn = mk('button', 'rw-store-btn rw-store-buy rw-ui-btn rw-ui-primary', foot, 'BUY');
  buyBtn.type = 'button';
  buyBtn.addEventListener('click', () => handlers.onAction());
  const closeBtn = mk('button', 'rw-store-btn rw-store-close rw-ui-btn', foot, 'CLOSE');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => handlers.onClose());
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
  let open = false, builtFor = '', itemEls = {}, paintEls = [];

  function rebuild(view, swatches) {
    grid.textContent = '';
    paints.textContent = '';
    itemEls = {};
    paintEls = [];
    for (const l of view.lines) {
      const b = mk('button', 'rw-store-item', grid);
      b.type = 'button';
      b.dataset.item = l.id;
      mk('span', '', b, l.name);
      const sub = mk('small', '', b);
      const sw = swatches && swatches[l.id];
      if (sw) for (const c of sw) mk('b', '', sub).style.background = hex(c);
      itemEls[l.id] = { el: b, state: mk('i', '', sub) };
      itemEls[l.id].state.style.fontStyle = 'normal';
      b.addEventListener('click', () => handlers.onPick(l.id));
    }
    paints.style.display = view.paints ? 'grid' : 'none';
    box.classList.toggle('rw-store-paint-on', !!view.paints);
    box.classList.toggle('rw-store-plain', !view.paints);
    if (view.paints) {
      view.paints.forEach((p, i) => {
        const b = mk('button', 'rw-store-paint', paints);
        b.type = 'button';
        b.dataset.paint = String(i);
        b.style.background = hex(p[1]);
        b.setAttribute('aria-label', p[0]);
        b.addEventListener('click', () => handlers.onPaint(i));
        paintEls.push(b);
      });
    }
  }
  return {
    show(view, swatches, extra) {
      tuneBtn.style.display = extra && extra.tune ? '' : 'none';
      if (builtFor !== view.title) {
        rebuild(view, swatches);
        builtFor = view.title;
      }
      panel.setAttribute('aria-label', view.title);
      titleEl.textContent = titleCase(view.title);
      balEl.textContent = view.balanceText.replace(' POINTS', ' pts');
      for (const l of view.lines) {
        const it = itemEls[l.id];
        it.el.classList.toggle('rw-owned', l.owned);
        it.el.classList.toggle('rw-poor', l.poor);
        it.el.classList.toggle('rw-pick', l.picked);
        it.state.textContent = l.on ? 'Wearing' : l.owned ? 'Owned' : l.state + ' pts';
        it.el.setAttribute('aria-label', l.name + ', ' + (l.owned ? l.state.toLowerCase() : l.price + ' points'));
      }
      for (let i = 0; i < paintEls.length; i++) paintEls[i].classList.toggle('rw-pick', i === view.paint);
      msgEl.textContent = view.message;
      buyBtn.textContent = view.action.label;
      buyBtn.disabled = !view.action.enabled;
      open = true;
      panel.classList.add('rw-store-open');
    },
    hide() {
      open = false;
      panel.classList.remove('rw-store-open');
    },
    isOpen: () => open,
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
  '.rw-wanted', '.rw-combo'];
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
  const tag = mk('div', 'rw-shophud-tag', root);
  tag.dataset.role = 'shop-tag';
  const tagText = mk('span', '', tag);
  mk('i', '', tag);
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) bar.addEventListener(t, (e) => e.stopPropagation());
  exit.addEventListener('click', () => { if (handlers.onLeave) handlers.onLeave(); });
  let shown = false, here = null, lines = counterTag(''), tx = -1e4, ty = 0, vis = false;
  const off = () => {
    tag.style.transform = 'translate(-9999px, 0)';
    tx = -1e4;
    vis = false;
  };

  return {
    show(shop) {
      name.textContent = shop.name || '';
      lines = counterTag(shop.counter);
      tag.style.setProperty('--rw-shop-c', shop.color || '#ffd34d');
      here = null;
      shown = true;
      uiRoot.classList.add('rw-inshop');
    },
    hide() {
      shown = false;
      uiRoot.classList.remove('rw-inshop');
      off();
    },
    isShown: () => shown,
    get tagText() { return tagText.textContent; },
    place(cam, point, atCounter) {
      if (!shown || !cam || !point) return;
      const h = !!atCounter;
      if (h !== here) {
        here = h;
        tagText.textContent = h ? lines.near : lines.away;
        tag.classList.toggle('rw-here', h);
      }
      // World to screen with the camera's own matrices (one frame old at most).
      const V = cam.matrixWorldInverse && cam.matrixWorldInverse.elements, M = cam.projectionMatrix && cam.projectionMatrix.elements;
      if (!V || !M) return;
      const x = point.x, y = point.y, z = point.z;
      const vx = V[0] * x + V[4] * y + V[8] * z + V[12], vy = V[1] * x + V[5] * y + V[9] * z + V[13], vz = V[2] * x + V[6] * y + V[10] * z + V[14];
      const cx = M[0] * vx + M[4] * vy + M[8] * vz + M[12], cy = M[1] * vx + M[5] * vy + M[9] * vz + M[13], cw = M[3] * vx + M[7] * vy + M[11] * vz + M[15];
      const W = uiRoot.clientWidth || 0, H = uiRoot.clientHeight || 0;
      if (!(cw > 0.1) || !W) { if (vis) off(); return; }
      let sx = Math.round((cx / cw * 0.5 + 0.5) * W), sy = Math.round((0.5 - cy / cw * 0.5) * H);
      if (sx < -W * 0.25 || sx > W * 1.25 || sy > H) { if (vis) off(); return; }
      // Held on screen near the edge it would leave by, clear of the top bar and the points.
      sx = Math.max(130, Math.min(W - 130, sx));
      sy = Math.max(88, Math.min(H - 40, sy));
      if (vis && Math.abs(sx - tx) < 1 && Math.abs(sy - ty) < 1) return;
      tx = sx; ty = sy; vis = true;
      tag.style.transform = 'translate(' + sx + 'px, ' + sy + 'px) translate(-50%, -100%)';
    },
  };
}
