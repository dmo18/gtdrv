// The compact fuel gauge (v0.58, Coral Motors and mobile UI): one slim row
// under the points pill, shown only while the player drives a car. It reads
// the economy's shared fuel reserve through its own view (systems/fuel.js
// game.fuel.view(): { percent, low, critical, empty, ... }, no allocation)
// and never offers anything itself: refills stay in the pause menu's Fuel
// screen, so driving is never interrupted by a prompt.
//
//   above 25 percent  teal bar, the percent in plain white
//   25 or below       coral bar and text (low)
//   10 or below       the row pulses gently (off with reduced motion or calm mode)
//   empty             "EMPTY" in coral, the bar a thin coral sliver
//
// The DOM is written only when what it shows changes (whole percent or
// level), so the per-frame cost is one property read. Without a DOM, a fuel
// system or the HUD's top-right block it does nothing.

export const FUEL_OK = 'ok', FUEL_LOW = 'low', FUEL_CRITICAL = 'critical', FUEL_EMPTY = 'empty';

/** The level a view reads as (the view's own flags first, then its percent). */
export function fuelLevel(view) {
  if (!view) return FUEL_OK;
  const p = Number.isFinite(view.percent) ? view.percent : 100;
  if (view.empty || p <= 0) return FUEL_EMPTY;
  if (view.critical || p <= 10) return FUEL_CRITICAL;
  if (view.low || p <= 25) return FUEL_LOW;
  return FUEL_OK;
}
/** What the row says: "62%" or "EMPTY". */
export function fuelText(view) {
  if (fuelLevel(view) === FUEL_EMPTY) return 'EMPTY';
  const p = view && Number.isFinite(view.percent) ? Math.max(0, Math.min(100, Math.round(view.percent))) : 100;
  return p + '%';
}

const CSS = `
.rw-fuel { display: flex; align-items: center; gap: 5px; height: 20px; margin-top: 4px; margin-left: auto; width: 100%; padding: 0 8px 0 6px; box-sizing: border-box;
  border-radius: 10px; background: rgba(12, 14, 20, 0.55); color: #fff; font: 700 13px/20px var(--ui-font, system-ui, sans-serif); font-variant-numeric: tabular-nums; pointer-events: none; }
.rw-fuel.rw-none { display: none; }
.rw-fuel svg { flex: none; width: 13px; height: 13px; fill: none; stroke: currentColor; stroke-width: 2.2; stroke-linecap: round; stroke-linejoin: round; opacity: 0.9; }
.rw-fuel i { flex: 1 1 auto; min-width: 24px; height: 6px; border-radius: 3px; background: rgba(255, 255, 255, 0.16); overflow: hidden; }
.rw-fuel i b { display: block; height: 100%; width: 100%; border-radius: 3px; background: #19c3c0; transform-origin: left; transition: transform 0.4s linear; }
.rw-fuel span { flex: none; min-width: 34px; text-align: right; }
.rw-fuel.rw-fuel-low, .rw-fuel.rw-fuel-critical, .rw-fuel.rw-fuel-empty { color: #ff8a6b; box-shadow: inset 0 0 0 1px rgba(255, 94, 91, 0.55); }
.rw-fuel.rw-fuel-low i b, .rw-fuel.rw-fuel-critical i b, .rw-fuel.rw-fuel-empty i b { background: #ff5e5b; }
@media (prefers-reduced-motion: no-preference) { html:not([data-rw-calm="on"]) .rw-fuel.rw-fuel-critical { animation: rw-fuel-pulse 1.4s ease-in-out infinite; } }
@keyframes rw-fuel-pulse { 50% { background: rgba(120, 30, 40, 0.7); } }
.rw-inshop .rw-fuel { display: none; }
@media (max-height: 340px) { .rw-fuel { height: 18px; line-height: 18px; font-size: 12px; margin-top: 3px; } }
`;
const PUMP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M3 21h12M4 10h10"/><path d="M14 8h2a2 2 0 0 1 2 2v6a1.5 1.5 0 0 0 3 0V9l-3-3"/></svg>';

/**
 * A system (game.addSystem) that keeps the gauge in step with game.fuel.
 * Returns the system, or a do-nothing system without a DOM.
 */
export function createFuelGauge(game, uiRoot) {
  const sys = { name: 'fuelgauge', shown: false, text: '', level: '' };
  if (!uiRoot || typeof document === 'undefined' || !uiRoot.querySelector) return sys;
  const host = uiRoot.querySelector('.rw-tr');
  if (!host) return sys;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const row = document.createElement('div');
  row.className = 'rw-fuel rw-none';
  row.setAttribute('role', 'meter');
  row.setAttribute('aria-label', 'Fuel');
  row.setAttribute('aria-valuemin', '0');
  row.setAttribute('aria-valuemax', '100');
  row.dataset.role = 'fuel-gauge';
  row.innerHTML = PUMP + '<i><b></b></i><span></span>';
  const fill = row.querySelector('b'), label = row.querySelector('span');
  // Right under the points pill (before the flow combo, which comes and goes).
  const score = host.querySelector('.rw-score');
  if (score && score.nextSibling) host.insertBefore(row, score.nextSibling);
  else host.appendChild(row);
  let pct = -1;
  sys.render = () => {
    const fuel = game.fuel;
    const v = fuel && typeof fuel.view === 'function' ? fuel.view() : null;
    const p = game.player;
    const car = p && p.vehicle && p.vehicle.kind === 'car' && !p.vehicle.wrecked;
    const show = !!v && !!car && !game.testMode;
    if (show !== sys.shown) {
      sys.shown = show;
      row.classList.toggle('rw-none', !show);
    }
    if (!show) return;
    const lv = fuelLevel(v);
    if (lv !== sys.level) {
      if (sys.level) row.classList.remove('rw-fuel-' + sys.level);
      sys.level = lv;
      row.classList.add('rw-fuel-' + lv);
    }
    const whole = Math.max(0, Math.min(100, Math.round(v.percent)));
    if (whole !== pct) {
      pct = whole;
      fill.style.transform = 'scaleX(' + (lv === FUEL_EMPTY ? 0.03 : Math.max(0.03, whole / 100)) + ')';
      row.setAttribute('aria-valuenow', String(whole));
    }
    const t = fuelText(v);
    if (t !== sys.text) { sys.text = t; label.textContent = t; }
  };
  return sys;
}
