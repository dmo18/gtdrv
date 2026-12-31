import { ensureUiTokens, backButton } from './tokens.js';
import { LOADING } from '../systems/adctx.js';
import { guardCarriedTaps } from '../core/tapguard.js';
// The wardrobe screen of the clothing shop (owner request 2026-12-22:
// change and skin the character). A sheet on the right half of the screen,
// so the player's own body stands in view on the left and changes as the
// player taps. Three tabs: Outfits, Hair, Body. It only draws what
// core/wardrobe.js wardrobeView says and reports taps.
// Every touch target is at least 48 px, every text 14 px or more; it fits 690 x 280.
const CSS = `
.rw-ward { position: absolute; inset: 0; z-index: 45; display: none; justify-content: flex-end;
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  pointer-events: auto; touch-action: none; }
.rw-ward.rw-ward-open { display: flex; }
.rw-ward-box { width: min(440px, 58%); height: 100%; display: flex; flex-direction: column; gap: var(--ui-s2); padding: var(--ui-s2) var(--ui-s3) var(--ui-s3); }
.rw-ward-head { flex: none; gap: var(--ui-s2); }
.rw-ward-tabs { flex: none; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--ui-s1); }
.rw-ward-tab { min-height: 48px; padding: 0 var(--ui-s1); }
.rw-ward-tab.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-ward-list { flex: 1 1 auto; min-height: 0; overflow-y: auto; overscroll-behavior: contain; touch-action: pan-y; padding: 2px; }
.rw-ward-group + .rw-ward-group { margin-top: var(--ui-s2); }
.rw-ward-group h3 { margin: 0 0 var(--ui-s1); color: var(--ui-dim); }
.rw-ward-only h3 { display: none; }
.rw-ward-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--ui-s2); }
.rw-ward-item { min-height: 52px; padding: 4px 10px; border-radius: var(--ui-r-card); border: 0; box-shadow: inset 0 0 0 1px var(--ui-line), var(--ui-shadow-card);
  background: var(--ui-raise); color: inherit; font: inherit; text-align: left; overflow: hidden; display: flex; flex-direction: column; justify-content: center; gap: 2px; touch-action: manipulation; }
.rw-ward-item span { font-weight: 700; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.rw-ward-item small { font-size: var(--ui-t-body); font-weight: 500; color: var(--ui-dim); display: flex; align-items: center; gap: 4px; font-variant-numeric: tabular-nums; white-space: nowrap; max-width: 100%; }
.rw-ward-item small b { flex: none; display: inline-block; width: 14px; height: 14px; border-radius: 4px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.5); }
.rw-ward-item.rw-owned small { color: var(--ui-good); }
.rw-ward-item.rw-poor small { color: var(--ui-warn); }
.rw-ward-item.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-ward-item.rw-on { box-shadow: inset 0 0 0 2px var(--ui-good); }
.rw-ward-msg { flex: none; min-height: 18px; font-weight: 500; font-size: var(--ui-t-body); line-height: 1.25; color: var(--ui-text); }
.rw-ward-foot { flex: none; display: none; gap: var(--ui-s2); }
.rw-ward-buying .rw-ward-foot { display: flex; }
.rw-ward-btn { flex: 1 1 0; min-width: 0; min-height: 48px; padding: 0 var(--ui-s2); }
.rw-ward-buy[disabled] { background: var(--ui-raise); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); opacity: 1; }
.rw-ward-vid { display: none; background: rgba(25, 195, 192, 0.16); color: #bff3f1; }
.rw-ward-vidon .rw-ward-vid { display: block; }
/* nothing else on screen while the wardrobe is open: the room's tags, the HUD and the touch controls step back */
.rw-wardrobe-on .rw-hud, .rw-wardrobe-on .rw-touch, .rw-wardrobe-on .rw-shophud { visibility: hidden !important; }
@media (max-height: 320px) { .rw-ward-item { min-height: 48px; } .rw-ward-box { gap: var(--ui-s1); } }
/* a short screen: while buying, the tile and the button already say the price, so the line gives its room to the list */
@media (max-height: 320px) { .rw-ward-buying .rw-ward-msg { display: none; } }
`;
const hex = (c) => '#' + (c >>> 0).toString(16).padStart(6, '0');

/**
 * handlers: { onTab(id), onPick(group, id), onAction(), onVideo(), onClose() }.
 * Returns { show(view), hide(), isOpen() } or null without a DOM.
 */
export function createWardrobePanel(uiRoot, handlers) {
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
  const panel = mk('div', 'rw-ward', uiRoot);
  const freshOpen = guardCarriedTaps(panel); // ENTER at the counter must not also pick the outfit under the finger
  panel.setAttribute('role', 'dialog');
  panel.dataset.role = 'wardrobe';
  const box = mk('div', 'rw-ward-box rw-ui-sheet', panel);
  const head = mk('div', 'rw-ward-head rw-ui-head', box);
  const titleEl = mk('h2', 'rw-ui-title', head, 'Your look');
  const balEl = mk('span', 'rw-ui-chip', head);
  const closeBtn = backButton(document, head, 'Back', () => handlers.onClose(), 'Back');
  closeBtn.dataset.role = 'wardrobe-close';
  const tabs = mk('div', 'rw-ward-tabs', box);
  tabs.setAttribute('role', 'tablist');
  const list = mk('div', 'rw-ward-list', box);
  const msgEl = mk('div', 'rw-ward-msg', box);
  msgEl.setAttribute('aria-live', 'polite');
  const foot = mk('div', 'rw-ward-foot', box);
  const buyBtn = button('rw-ward-btn rw-ward-buy rw-ui-btn rw-ui-primary', foot, 'Buy', () => handlers.onAction());
  buyBtn.dataset.role = 'wardrobe-buy';
  const vidBtn = button('rw-ward-btn rw-ward-vid rw-ui-btn', foot, '', () => {
    vidBtn.disabled = true;
    vidBtn.textContent = LOADING;
    handlers.onVideo();
  });
  vidBtn.dataset.role = 'wardrobe-video';
  const tabEls = {};
  let items = {}, builtFor = '', open = false;

  // What the tiles were built for: the tab and its looks in order (a story outfit won since hangs on the rail as a new tile).
  function keyOf(view) {
    let k = view.tab;
    for (const g of view.groups) for (const l of g.lines) k += '\n' + g.id + ':' + l.id;
    return k;
  }
  function rebuild(view) {
    list.textContent = '';
    list.scrollTop = 0;
    items = {};
    for (const g of view.groups) {
      const sec = mk('div', 'rw-ward-group' + (view.groups.length === 1 ? ' rw-ward-only' : ''), list);
      mk('h3', 'rw-ui-label', sec, g.name);
      const grid = mk('div', 'rw-ward-grid', sec);
      for (const l of g.lines) {
        const el = button('rw-ward-item', grid, '', () => handlers.onPick(l.group, l.id));
        el.dataset.look = l.group + ':' + l.id;
        mk('span', '', el, l.name);
        const small = mk('small', '', el);
        for (const c of l.swatch || []) mk('b', '', small).style.background = hex(c);
        items[l.group + ':' + l.id] = { el, state: mk('i', '', small) };
      }
    }
  }
  return {
    show(view) {
      if (!tabEls[view.tab]) {
        tabs.textContent = '';
        for (const t of view.tabs) {
          tabEls[t.id] = button('rw-ward-tab rw-ui-btn', tabs, t.name, () => handlers.onTab(t.id));
          tabEls[t.id].setAttribute('role', 'tab');
          tabEls[t.id].dataset.tab = t.id;
        }
      }
      for (const t of view.tabs) {
        tabEls[t.id].classList.toggle('rw-pick', t.id === view.tab);
        tabEls[t.id].setAttribute('aria-selected', t.id === view.tab ? 'true' : 'false');
      }
      const key = keyOf(view);
      if (builtFor !== key) {
        rebuild(view);
        builtFor = key;
      }
      panel.setAttribute('aria-label', titleEl.textContent);
      balEl.textContent = view.balanceText;
      for (const g of view.groups) for (const l of g.lines) {
        const it = items[l.group + ':' + l.id];
        it.el.classList.toggle('rw-owned', l.owned);
        it.el.classList.toggle('rw-poor', l.poor);
        it.el.classList.toggle('rw-pick', l.picked);
        it.el.classList.toggle('rw-on', l.on);
        it.state.textContent = l.state;
        it.el.setAttribute('aria-label', l.name + (l.on ? ', wearing' : l.owned ? '' : ', ' + l.price + ' points'));
        it.el.setAttribute('aria-pressed', l.on ? 'true' : 'false');
      }
      msgEl.textContent = view.message;
      box.classList.toggle('rw-ward-buying', view.action.show);
      box.classList.toggle('rw-ward-vidon', !!view.video);
      buyBtn.textContent = view.action.label;
      buyBtn.disabled = !view.action.enabled;
      if (view.video) {
        vidBtn.textContent = '\u25B6 Video ' + view.video.have + '/' + view.video.need;
        vidBtn.setAttribute('aria-label', 'Watch an optional video: ' + view.video.have + ' of ' + view.video.need + ' open this look for free');
      }
      vidBtn.disabled = false;
      if (!open) freshOpen();
      open = true;
      panel.classList.add('rw-ward-open');
      uiRoot.classList.add('rw-wardrobe-on');
    },
    hide() {
      open = false;
      panel.classList.remove('rw-ward-open');
      uiRoot.classList.remove('rw-wardrobe-on');
    },
    isOpen: () => open,
  };
}
