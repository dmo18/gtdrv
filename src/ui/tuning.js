import { ensureUiTokens, uiIcon, backButton } from './tokens.js';
// The Tuning screen (systems/tuning.js draws it from core/tuning.js): two
// glass panes over the paused game with the car left in view between them.
// Left: every part of the car as a tile with its level bar or its choice.
// Right: the picked part: a big level bar with minus and plus, the figures
// before and after, the price and the BUY button; or the choices of a kit
// part, the paint or the wheels. Nothing scrolls at 640 x 360; every target
// is 48 px or more and every text 16 px or more (core/uikit.js tokens).
// All text goes in through textContent, never innerHTML (icons are static).
// Owner feedback 2026-12-08 ("you have no idea what you're upgrading"): every
// part tile has a small picture of the part; the picked part says in one
// plain sentence what it changes, shows the bar it moves before and after
// (green: what the level looked at adds), what is fitted now, the price;
// and just after a buy, what changed.
const CSS = `
.rw-tune { position: absolute; inset: 0; z-index: 46; display: none; justify-content: space-between; align-items: stretch; gap: var(--ui-s2);
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  pointer-events: none; touch-action: none; }
.rw-tune.rw-tune-open { display: flex; }
.rw-tune-pane { pointer-events: auto; min-height: 0; min-width: 0; overflow: hidden; display: flex; flex-direction: column; gap: 6px; padding: var(--ui-s2); }
.rw-tune-left { flex: 0 0 clamp(232px, 33vw, 320px); }
.rw-tune-right { flex: 0 0 clamp(262px, 38vw, 360px); }
.rw-tune-grid { flex: 1 1 auto; min-height: 0; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(48px, 1fr); gap: 6px; }
.rw-tune-part { min-height: 48px; min-width: 0; padding: 3px 6px; border: 0; border-radius: var(--ui-r-small); background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line);
  color: inherit; font: inherit; text-align: left; display: flex; flex-direction: column; justify-content: center; gap: 3px; overflow: hidden; touch-action: manipulation; cursor: pointer; }
.rw-tune-part b { font-weight: 700; font-size: 16px; line-height: 1.1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-part small { font-size: 16px; line-height: 1.1; font-weight: 500; color: var(--ui-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-part.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-tune-line { display: flex; align-items: center; gap: 5px; min-width: 0; }
.rw-tune-line svg, .rw-tune-say svg { flex: none; width: 20px; height: 20px; fill: none; stroke: var(--ui-teal); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-tune-line .rw-tune-mini { flex: 1 1 auto; }
.rw-tune-mini { display: flex; gap: 3px; height: 7px; }
.rw-tune-mini i { flex: 1 1 0; border-radius: 3px; background: rgba(255, 255, 255, 0.16); }
.rw-tune-mini i.rw-on { background: var(--ui-accent-hi); }
.rw-tune-head { flex: none; display: flex; align-items: center; gap: var(--ui-s2); min-height: 48px; }
.rw-tune-head h2 { flex: 1 1 auto; min-width: 0; margin: 0 0 0 4px; font-size: 18px; font-weight: 750; white-space: normal; line-height: 1.1; overflow: hidden; overflow-wrap: anywhere; }
/* narrow phones: a long car name wraps to two lines instead of being cut (ui-sweep 568x320: "Tuning: Baywood Grand") */
@media (max-width: 640px) { .rw-tune-head h2 { white-space: normal; font-size: 16px; line-height: 1.1; } }
.rw-tune-sub { flex: none; display: flex; align-items: baseline; justify-content: space-between; gap: var(--ui-s2); padding: 0 4px; }
.rw-tune-sub b { min-width: 0; font-size: 16px; font-weight: 750; color: var(--ui-good); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-sub span { flex: none; font-size: 16px; font-weight: 600; color: #ffc49e; font-variant-numeric: tabular-nums; white-space: nowrap; }
.rw-tune-bal { flex: none; padding: 0 4px; font-size: 16px; font-weight: 600; color: #ffc49e; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-step { flex: none; display: flex; align-items: center; gap: 6px; }
.rw-tune-step .rw-ui-btn { width: 48px; padding: 0; }
.rw-tune-bar { flex: 1 1 auto; display: flex; gap: 4px; height: 48px; align-items: stretch; }
.rw-tune-bar i { flex: 1 1 0; min-width: 0; border-radius: 6px; background: rgba(255, 255, 255, 0.12);
  display: flex; align-items: center; justify-content: center; font: normal 700 16px/1 var(--ui-font); color: var(--ui-dim); }
.rw-tune-bar i.rw-fit { background: var(--ui-accent); color: var(--ui-accent-ink); }
.rw-tune-bar i.rw-add { background: var(--ui-good); color: #0c1a0b; }
.rw-tune-bar i.rw-cut { background: rgba(255, 255, 255, 0.12); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-tune-figs { flex: none; display: grid; grid-template-columns: minmax(0, 1fr) auto; column-gap: 8px; row-gap: 2px; padding: 0 4px; font-size: 16px; font-variant-numeric: tabular-nums; }
.rw-tune-figs span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--ui-dim); }
.rw-tune-figs b { white-space: nowrap; text-align: right; font-weight: 500; color: var(--ui-dim); }
.rw-tune-figs b em { font-style: normal; font-weight: 700; color: var(--ui-text); }
.rw-tune-figs b em.rw-up { color: var(--ui-good); } .rw-tune-figs b em.rw-down { color: var(--ui-warn); }
.rw-tune-say { flex: none; display: flex; align-items: flex-start; gap: 6px; padding: 0 4px; font-size: 16px; line-height: 1.2; }
.rw-tune-say span { min-width: 0; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rw-tune-say em { flex: none; font-style: normal; font-size: 14px; font-weight: 700; padding: 1px 6px; border-radius: 6px; background: var(--ui-teal-soft); color: var(--ui-teal); }
.rw-tune-stat { flex: none; padding: 0 4px; display: flex; flex-direction: column; gap: 3px; }
.rw-tune-stat div { display: flex; justify-content: space-between; gap: 6px; font-size: 14px; font-weight: 600; color: var(--ui-dim); white-space: nowrap; }
.rw-tune-stat div b { color: var(--ui-text); font-weight: 700; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-stat i { position: relative; display: block; height: 10px; border-radius: 5px; background: rgba(255, 255, 255, 0.14); overflow: hidden; }
.rw-tune-stat i b { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 5px; }
.rw-tune-stat i b.rw-after { background: var(--ui-good); }
.rw-tune-stat i b.rw-before { background: var(--ui-teal); }
.rw-tune-state { flex: none; padding: 0 4px; font-size: 14px; font-weight: 700; color: var(--ui-good); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-msg.rw-done { color: var(--ui-good); font-weight: 700; }
.rw-tune-msg { flex: 1 1 auto; min-height: 20px; overflow: hidden; padding: 0 4px; font-size: 16px; line-height: 1.2; color: var(--ui-text); display: flex; align-items: center; }
.rw-tune-act { flex: none; width: 100%; }
.rw-tune-act[disabled] { background: var(--ui-raise); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); opacity: 1; }
.rw-tune-opts { flex: none; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px; }
.rw-tune-opts button { min-height: 48px; min-width: 0; padding: 2px 8px; border: 0; border-radius: var(--ui-r-small); background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line);
  color: inherit; font: 600 16px/1.15 var(--ui-font); text-align: left; overflow: hidden; touch-action: manipulation; cursor: pointer; display: flex; flex-direction: column; justify-content: center; }
.rw-tune-opts button span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-opts button small { font-size: 16px; font-weight: 500; color: var(--ui-dim); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-tune-opts button.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent); }
.rw-tune-opts button:disabled { opacity: 0.45; cursor: default; }
.rw-tune-sw { flex: none; display: grid; grid-template-columns: repeat(5, 48px); gap: 4px; justify-content: center; }
.rw-tune-sw button { width: 48px; height: 48px; padding: 0; border: 0; border-radius: 12px; box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.3); touch-action: manipulation; cursor: pointer;
  font: 700 16px/1 var(--ui-font); color: var(--ui-text); background: var(--ui-raise); }
/* paint chips: a lacquer sheen on the color */
.rw-tune-sw button { background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.08) 38%, rgba(255, 255, 255, 0) 52%), linear-gradient(0deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0) 55%); }
.rw-tune-sw button:first-child { background-image: none; }
/* finish and wheel choices with a picture */
.rw-tune-opts button.rw-tune-pic { flex-direction: row; align-items: center; justify-content: flex-start; gap: 8px; padding: 2px 6px; }
.rw-tune-pic em { font-style: normal; min-width: 0; display: flex; flex-direction: column; }
.rw-tune-chip, .rw-tune-rim { flex: none; width: 38px; height: 38px; border-radius: 10px; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.25); }
.rw-fin-0 { background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.55) 0%, rgba(255, 255, 255, 0.1) 34%, rgba(255, 255, 255, 0) 50%), linear-gradient(0deg, rgba(0, 0, 0, 0.3), rgba(0, 0, 0, 0) 60%); }
.rw-fin-1 { background-image: radial-gradient(circle at 30% 25%, rgba(255, 255, 255, 0.7), rgba(255, 255, 255, 0) 40%), repeating-radial-gradient(circle at 60% 60%, rgba(255, 255, 255, 0.16) 0 1px, rgba(0, 0, 0, 0.12) 1px 2px), linear-gradient(135deg, rgba(255, 255, 255, 0.25), rgba(0, 0, 0, 0.45)); }
.rw-fin-2 { background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.06), rgba(0, 0, 0, 0.12)); filter: saturate(0.7); }
.rw-fin-3 { background-image: radial-gradient(ellipse at 35% 20%, rgba(255, 255, 255, 0.32), rgba(255, 255, 255, 0) 65%), linear-gradient(0deg, rgba(0, 0, 0, 0.22), rgba(0, 0, 0, 0) 70%); }
.rw-fin-4 { background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.6) 0%, rgba(255, 255, 255, 0) 40%), linear-gradient(120deg, rgba(120, 255, 240, 0.32), rgba(255, 150, 230, 0.3) 50%, rgba(255, 230, 140, 0.32)); }
.rw-fin-5 { background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.95) 0%, rgba(255, 255, 255, 0.35) 30%, rgba(0, 0, 0, 0.75) 48%, rgba(255, 255, 255, 0.55) 54%, rgba(0, 0, 0, 0.5) 100%); }
.rw-fin-6 { background-image: radial-gradient(circle at 30% 25%, rgba(255, 255, 255, 0.75), rgba(255, 255, 255, 0) 30%), radial-gradient(circle at 60% 70%, rgba(255, 255, 255, 0.0), rgba(0, 0, 0, 0.55) 90%); filter: saturate(1.5); }
.rw-tune-rim { border-radius: 50%; background:
  radial-gradient(circle, #1a1a1d 0 11%, var(--rim) 12% 20%, transparent 21%),
  radial-gradient(circle, transparent 0 56%, var(--rim) 57% 64%, #141416 65% 100%),
  repeating-conic-gradient(var(--rim) 0deg 16deg, #1c1c21 16deg 72deg);
  -webkit-mask: radial-gradient(circle, #000 0 98%, transparent 100%); mask: radial-gradient(circle, #000 0 98%, transparent 100%); }
.rw-tune-sw button.rw-pick { box-shadow: inset 0 0 0 3px #ffffff, 0 0 0 3px var(--ui-accent); }
@media (min-height: 400px) { .rw-tune-pane { padding: var(--ui-s3); gap: var(--ui-s2); } .rw-tune-grid { gap: var(--ui-s2); } }
/* 0.19 polish: raised part tiles, a teal kicker line, the panes rise on open (opacity and transform only) */
.rw-tune-part { background: linear-gradient(180deg, rgba(255,255,255,0.085), rgba(255,255,255,0.045)); box-shadow: inset 0 0 0 1px var(--ui-line), var(--ui-shadow-card); }
.rw-tune-part.rw-pick { background: var(--ui-accent-soft); box-shadow: inset 0 0 0 2px var(--ui-accent-hi), 0 0 12px rgba(255,110,80,0.25); }
.rw-tune-head { position: relative; }
.rw-tune-head::after { content: ""; position: absolute; left: 4px; right: 4px; bottom: -3px; height: 1px; background: var(--ui-deco-rule); opacity: 0.8; pointer-events: none; }
.rw-tune-mini i.rw-on { background: var(--ui-teal); }
@media (prefers-reduced-motion: no-preference) {
  html:not([data-rw-calm="on"]) .rw-tune.rw-tune-open > .rw-tune-pane { animation: rw-ui-pop-in var(--ui-open) var(--ui-ease); }
}
/* short screens (690x280, Chrome's bars showing): the part name is the picked tile already, the line under the
   figures gives way first, so DONE, the level bar, the figures, the balance and BUY all stay on the screen */
/* phones (under 400 px high): the bar shows the figure the part moves; the full table of figures waits for a taller screen */
@media (max-height: 399px) {
  .rw-tune-figs { display: none; }
  .rw-tune-msg { flex: 0 0 auto; min-height: 0; display: block; line-height: 20px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .rw-tune-msg.rw-done { white-space: normal; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
}
@media (max-height: 300px) {
  .rw-tune-figs { display: none; }
  .rw-tune-msg:not(.rw-done) { display: none; }
  .rw-tune-justfit .rw-tune-say { display: none; }
  .rw-tune-step .rw-ui-btn, .rw-tune-bar { height: 48px; }
  .rw-tune-msg { flex: 0 0 auto; min-height: 0; display: block; line-height: 18px; white-space: nowrap; text-overflow: ellipsis; }
  .rw-tune-figs { row-gap: 0; line-height: 18px; }
  .rw-tune-pane { gap: 3px; }
}
`;

const hex = (c) => '#' + (c & 0xffffff).toString(16).padStart(6, '0');
// A small picture of each part (24 by 24 line art, original; core/carcard.js UPGRADES names them).
export const TUNE_ICON = {
  engine: '<path d="M4 9h3l2-2h5l2 2h2v3h2v-2h1v6h-1v-2h-2v3h-3l-2 2H9l-2-2H4z"/><path d="M9 7V5h4"/>',
  turbo: '<circle cx="12" cy="12" r="7"/><path d="M12 12l4-5M12 12l-5-2M12 12l1 6"/><circle cx="12" cy="12" r="1.5"/>',
  brakes: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/><path d="M5 7a9 9 0 0 1 5-3.5L11 8"/>',
  tires: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 3.5v4M12 16.5v4M3.5 12h4M16.5 12h4"/>',
  susp: '<path d="M12 3v3M12 18v3M8 6h8M8 18h8"/><path d="M12 6l-3 2 6 2-6 2 6 2-3 2"/>',
  weight: '<path d="M7 9h10l3 11H4z"/><circle cx="12" cy="6" r="2.5"/><path d="M10 15h4"/>',
  spoiler: '<path d="M3 17h7l3-4h6"/><path d="M14 9h7v2h-7zM16 11v2M19 11v2"/>',
  bumper: '<path d="M3 11h18v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path d="M7 14h2M15 14h2M3 11l2-3h14l2 3"/>',
  paint: '<path d="M5 4h12v5H5z"/><path d="M17 6h2v5h-7v3"/><path d="M11 14h2v6h-2z"/>',
  wheels: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="2"/><path d="M12 10V4M13.9 12.6l5.7 1.9M10.1 12.6l-5.7 1.9M13.2 13.6l3.5 4.9M10.8 13.6l-3.5 4.9"/>',
};
const tuneIcon = (id) => (TUNE_ICON[id] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + TUNE_ICON[id] + '</svg>' : '');

/**
 * handlers: { onPart(id), onStep(delta), onOption(i), onAction(), onClose() }.
 * Returns { show(view), hide(), isOpen(), el } or null without a DOM.
 */
export function createTuningPanel(uiRoot, handlers) {
  if (!uiRoot || typeof document === 'undefined') return null;
  const mk = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    if (parent) parent.appendChild(e);
    return e;
  };
  const btn = (cls, parent, text, fn, label) => {
    const b = mk('button', cls, parent, text);
    b.type = 'button';
    if (label) b.setAttribute('aria-label', label);
    b.addEventListener('click', fn);
    return b;
  };
  ensureUiTokens(document);
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const el = mk('div', 'rw-tune', uiRoot);
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Tuning');
  const left = mk('div', 'rw-tune-pane rw-tune-left rw-ui-sheet', el);
  const grid = mk('div', 'rw-tune-grid', left);
  grid.setAttribute('role', 'tablist');
  grid.setAttribute('aria-label', 'Parts');
  const right = mk('div', 'rw-tune-pane rw-tune-right rw-ui-sheet', el);
  const head = mk('div', 'rw-tune-head', right);
  const carEl = mk('h2', '', head);
  // Back first in the head, as in every panel (it was DONE at the far right).
  const done = backButton(document, head, 'Back', () => handlers.onClose(), 'Back: close tuning');
  done.dataset.role = 'tune-done';
  const sub = mk('div', 'rw-tune-sub', right);
  // The sub line: what is fitted now (left) and the balance (right).
  const partEl = mk('b', '', sub);
  partEl.dataset.role = 'tune-state';
  const balEl = mk('span', '', sub);
  balEl.dataset.role = 'tune-balance';
  const detail = mk('div', '', right);
  detail.style.cssText = 'flex:1 1 auto;min-height:0;display:flex;flex-direction:column;gap:6px';
  for (const t of ['pointerdown', 'pointerup', 'touchstart']) el.addEventListener(t, (e) => { if (e.target !== el) e.stopPropagation(); });
  let open = false, builtFor = '', partEls = {};

  function buildGrid(view) {
    grid.textContent = '';
    partEls = {};
    for (const p of view.parts) {
      const b = btn('rw-tune-part', grid, '', () => handlers.onPart(p.id));
      b.setAttribute('role', 'tab');
      b.dataset.part = p.id;
      const name = mk('b', '', b, p.name);
      // The second line: the part's picture, then its level pips or its choice.
      const line = mk('span', 'rw-tune-line', b);
      line.innerHTML = tuneIcon(p.icon);
      line.dataset.icon = p.icon || '';
      let mini = null, val = null;
      if (p.kind === 'level') {
        mini = mk('span', 'rw-tune-mini', line);
        for (let i = 0; i < p.max; i++) mk('i', '', mini);
      } else val = mk('small', '', line);
      partEls[p.id] = { el: b, name, mini, val };
    }
  }
  function renderLevel(d) {
    const step = mk('div', 'rw-tune-step', detail);
    const minus = btn('rw-ui-btn', step, '', () => handlers.onStep(-1), 'One level down');
    minus.innerHTML = uiIcon('minus');
    minus.disabled = d.draft <= 0;
    minus.dataset.role = 'tune-minus';
    // The bar is a picture (the minus and plus are the 48 px controls).
    const bar = mk('div', 'rw-tune-bar', step);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', d.name + ' level ' + d.draft + ' of ' + d.max + ', fitted ' + d.now);
    bar.dataset.role = 'tune-bar';
    for (let i = 1; i <= d.max; i++) {
      // fitted and kept: orange; added by the preview: green; fitted but taken off in the preview: outlined.
      const cls = i <= Math.min(d.now, d.draft) ? 'rw-fit' : i <= d.draft ? 'rw-add' : i <= d.now ? 'rw-cut' : '';
      mk('i', cls, bar, String(i)).dataset.level = String(i);
    }
    const plus = btn('rw-ui-btn', step, '', () => handlers.onStep(1), 'One level up');
    plus.innerHTML = uiIcon('plus');
    plus.disabled = d.draft >= d.max;
    plus.dataset.role = 'tune-plus';
    const figs = mk('div', 'rw-tune-figs', detail);
    figs.dataset.role = 'tune-figures';
    for (const r of d.rows) {
      mk('span', '', figs, r.label);
      // "142 -> 168 hp": the fitted figure, then the preview's (green when better).
      const unit = r.after.replace(/^[-\d.,]+/, '');
      const v = mk('b', '', figs, (unit && r.before.endsWith(unit) ? r.before.slice(0, -unit.length) : r.before) + ' → ');
      mk('em', r.better > 0 ? 'rw-up' : r.better < 0 ? 'rw-down' : '', v, r.after);
    }
  }
  // The bar the part moves: teal is now, green is what the level looked at adds (or what the fit just added).
  function renderBar(b) {
    const w = mk('div', 'rw-tune-stat', detail);
    w.dataset.role = 'tune-stat';
    const top = mk('div', '', w);
    mk('span', '', top, b.label);
    mk('b', '', top, b.beforeNum === b.afterNum ? b.afterText : b.beforeNum + ' → ' + b.afterText);
    const bar = mk('i', '', w);
    bar.setAttribute('role', 'img');
    bar.setAttribute('aria-label', b.label + ': ' + b.beforeText + (b.beforeText === b.afterText ? '' : ', then ' + b.afterText));
    const lo = Math.min(b.before, b.after), hi = Math.max(b.before, b.after);
    if (hi > lo) mk('b', 'rw-after', bar).style.width = Math.round(hi * 100) + '%';
    mk('b', 'rw-before', bar).style.width = Math.round(lo * 100) + '%';
  }
  function renderChoice(d) {
    const box = mk('div', d.swatch ? 'rw-tune-sw' : 'rw-tune-opts', detail);
    box.setAttribute('role', 'radiogroup');
    box.setAttribute('aria-label', d.name);
    d.options.forEach((o, i) => {
      const b = btn(o.picked ? 'rw-pick' : '', box, '', () => handlers.onOption(i), o.name + (o.sub ? ', ' + o.sub : ''));
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(!!o.picked));
      b.dataset.opt = String(i);
      if (d.swatch) {
        if (o.color != null) b.style.backgroundColor = hex(o.color);
        else b.textContent = 'Stock';
      } else {
        // a finish: a chip of the car's color taking the light that way; a wheel: its rim
        if (o.finish != null) {
          b.classList.add('rw-tune-pic');
          const c = mk('i', 'rw-tune-chip rw-fin-' + o.finish, b);
          c.style.backgroundColor = hex(o.color);
        } else if (o.rim != null) {
          b.classList.add('rw-tune-pic');
          mk('i', 'rw-tune-rim', b).style.setProperty('--rim', hex(o.rim));
        }
        const t = o.finish != null || o.rim != null ? mk('em', '', b) : b;
        mk('span', '', t, o.name);
        if (o.sub) mk('small', '', t, o.sub);
      }
      if (o.locked) b.disabled = true;
    });
  }
  return {
    el,
    show(view) {
      const key = view.car + ':' + view.parts.map((p) => p.id).join(',');
      if (key !== builtFor) { buildGrid(view); builtFor = key; }
      carEl.textContent = 'Tuning: ' + view.car;
      for (const p of view.parts) {
        const it = partEls[p.id];
        it.el.classList.toggle('rw-pick', p.id === view.sel);
        it.el.setAttribute('aria-selected', String(p.id === view.sel));
        it.el.setAttribute('aria-label', p.name + ', ' + (p.state || (p.kind === 'level' ? 'level ' + p.level + ' of ' + p.max : p.value)));
        if (it.mini) for (let i = 0; i < it.mini.children.length; i++) it.mini.children[i].classList.toggle('rw-on', i < p.level);
        if (it.val) it.val.textContent = p.value;
      }
      const d = view.detail;
      partEl.textContent = d.state || d.name;
      balEl.textContent = view.balanceText || '';
      detail.textContent = '';
      right.classList.toggle('rw-tune-justfit', !!d.changed); // on a short screen what changed takes the sentence's place
      // What it changes, in one plain sentence (and a tag when it is looks only).
      if (d.say) {
        const say = mk('div', 'rw-tune-say', detail);
        say.dataset.role = 'tune-say';
        say.innerHTML = tuneIcon(d.icon);
        mk('span', '', say, d.say);
        if (d.looksOnly) mk('em', '', say, 'LOOKS');
      }
      if (d.kind === 'level') renderLevel(d);
      else renderChoice(d);
      if (d.bar) renderBar(d.bar);
      const msg = mk('div', 'rw-tune-msg' + (d.changed ? ' rw-done' : ''), detail, d.message || '');
      msg.setAttribute('aria-live', 'polite');
      msg.dataset.role = 'tune-message';
      if (d.action) {
        const a = btn('rw-ui-btn rw-ui-primary rw-tune-act', detail, d.action.label, () => handlers.onAction());
        a.disabled = !d.action.enabled;
        a.dataset.role = 'tune-action';
      }
      open = true;
      el.classList.add('rw-tune-open');
    },
    hide() {
      open = false;
      el.classList.remove('rw-tune-open');
    },
    isOpen: () => open,
  };
}
