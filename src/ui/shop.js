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
