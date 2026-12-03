// The buy panel of a walk-in place (docs/DESIGN_SB.md D2): the car showroom
// and the clothing shop. It only draws what core/shopstock.js panelView
// says and reports taps; the weapons keep the wallet's own Shop panel
// (systems/wallet.js), so there is one buy flow for them.
// Every touch target is at least 48 px tall; the panel fits 690 x 280.
const CSS = `
.rw-store { position: absolute; inset: 0; z-index: 45; display: none; align-items: center; justify-content: center;
  background: rgba(4, 6, 10, 0.3); pointer-events: auto; touch-action: none;
  font: 700 12px/1.2 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: #f2f4f7; }
.rw-store.rw-store-open { display: flex; }
.rw-store-box { width: min(664px, calc(100% - 16px)); max-height: calc(100% - 8px); box-sizing: border-box; padding: 6px 8px;
  background: rgba(12, 16, 22, 0.9); border: 1.5px solid rgba(255, 255, 255, 0.3); border-radius: 12px; }
.rw-store-head { display: flex; justify-content: space-between; align-items: baseline; height: 20px; font-size: 13px; letter-spacing: 0.06em; }
.rw-store-bal { font-size: 14px; }
.rw-store-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; margin: 3px 0 5px; }
.rw-store-grid.rw-store-wide { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.rw-store-item { min-height: 48px; padding: 3px 5px; border-radius: 9px; border: 2px solid rgba(255, 255, 255, 0.22);
  background: rgba(255, 255, 255, 0.07); color: inherit; font: inherit; text-align: left; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 3px; }
.rw-store-item span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-store-item small { font-size: 11px; font-weight: 600; opacity: 0.85; display: flex; align-items: center; gap: 4px; }
.rw-store-item small b { display: inline-block; width: 10px; height: 10px; border-radius: 3px; border: 1px solid rgba(255, 255, 255, 0.5); }
.rw-store-item.rw-owned small { color: #8fd18a; opacity: 1; }
.rw-store-item.rw-poor small { color: #ffc46b; opacity: 1; }
.rw-store-item.rw-pick { border-color: #e2733a; box-shadow: 0 0 0 2px rgba(242, 141, 85, 0.4); }
.rw-store-paints { display: grid; grid-template-columns: repeat(12, minmax(0, 1fr)); gap: 4px; margin: 0 0 5px; }
.rw-store-paint { height: 48px; border-radius: 9px; border: 2px solid rgba(255, 255, 255, 0.3); padding: 0; }
.rw-store-paint.rw-pick { border-color: #ffffff; box-shadow: 0 0 0 2px #e2733a; }
.rw-store-foot { display: flex; align-items: center; gap: 8px; }
.rw-store-msg { flex: 1; font-weight: 600; font-size: 12px; }
.rw-store-btn { min-width: 104px; height: 48px; border-radius: 10px; border: 1.5px solid rgba(255, 255, 255, 0.35);
  background: rgba(255, 255, 255, 0.1); color: inherit; font: inherit; font-size: 14px; letter-spacing: 0.05em; padding: 0 10px; }
.rw-store-buy { background: #e2733a; color: #14100c; border-color: #e2733a; min-width: 132px; }
.rw-store-buy[disabled] { background: rgba(255, 255, 255, 0.12); color: rgba(255, 255, 255, 0.5); border-color: rgba(255, 255, 255, 0.2); }
`;
const hex = (c) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');

/**
 * handlers: { onPick(id), onPaint(i), onAction(), onClose() }.
 * Returns { show(view, swatches), hide(), isOpen() } or null without a DOM.
 * swatches: optional { itemId: [colors] } drawn as dots on an item's line.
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
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const panel = mk('div', 'rw-store', uiRoot);
  panel.setAttribute('role', 'dialog');
  const box = mk('div', 'rw-store-box', panel);
  const head = mk('div', 'rw-store-head', box);
  const titleEl = mk('span', '', head);
  const balEl = mk('span', 'rw-store-bal', head);
  const grid = mk('div', 'rw-store-grid', box);
  const paints = mk('div', 'rw-store-paints', box);
  const foot = mk('div', 'rw-store-foot', box);
  const msgEl = mk('div', 'rw-store-msg', foot);
  msgEl.setAttribute('aria-live', 'polite');
  const buyBtn = mk('button', 'rw-store-btn rw-store-buy', foot, 'BUY');
  buyBtn.type = 'button';
  buyBtn.addEventListener('click', () => handlers.onAction());
  const closeBtn = mk('button', 'rw-store-btn rw-store-close', foot, 'CLOSE');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => handlers.onClose());
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) panel.addEventListener(t, (e) => e.stopPropagation());
  let open = false, builtFor = '', itemEls = {}, paintEls = [];

  function rebuild(view, swatches) {
    grid.textContent = '';
    paints.textContent = '';
    itemEls = {};
    paintEls = [];
    grid.classList.toggle('rw-store-wide', !view.paints);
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
    show(view, swatches) {
      if (builtFor !== view.title) {
        rebuild(view, swatches);
        builtFor = view.title;
      }
      panel.setAttribute('aria-label', view.title);
      titleEl.textContent = view.title;
      balEl.textContent = view.balanceText;
      for (const l of view.lines) {
        const it = itemEls[l.id];
        it.el.classList.toggle('rw-owned', l.owned);
        it.el.classList.toggle('rw-poor', l.poor);
        it.el.classList.toggle('rw-pick', l.picked);
        it.state.textContent = l.state;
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
