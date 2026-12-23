// The Holo Pop look (D picked it 2026-12-22 from ten options): deep violet
// panels, rounded pills, a holographic edge on every button, a holographic
// fill on the one main action, white for what is selected. This sheet only
// repaints: no size, place or layout of any control changes. It rides in the
// token sheet (ui/tokens.js) and every rule starts with `html`, so it wins
// over the screen's own sheet whichever is put in the page first.
//
// Motion: only the main action shimmers, and only in a menu (never on the
// driving controls), not with reduced motion or the calm setting.

/** The holographic band: cyan, lavender, pink, yellow and back to cyan, so it can slide without a seam. */
export const HOLO = 'linear-gradient(115deg, #5FF3EF, #B79BFF 30%, #FF8AC4 55%, #FFD23F 80%, #5FF3EF)';

// A holographic hairline around a box without touching its size: a mask keeps only the 2 px rim of the layer.
const rim = (sel) => `${sel} { content: ""; position: absolute; inset: 0; border-radius: inherit; padding: 2px; background: var(--ui-holo); pointer-events: none;
  -webkit-mask: linear-gradient(#000 0 0) content-box, linear-gradient(#000 0 0); -webkit-mask-composite: xor; mask: linear-gradient(#000 0 0) content-box exclude, linear-gradient(#000 0 0); }`;

export const SKIN_CSS = `
:root {
  --ui-holo: ${HOLO};
  --ui-solid: #1A1238;
  --ui-pill: #231A4A;
  --ui-ring: rgba(183, 155, 255, 0.45);
  --ui-glow: 0 0 0 4px rgba(183, 155, 255, 0.4), 0 0 20px rgba(95, 243, 239, 0.5);
  --ui-shadow: 0 2px 6px rgba(0, 0, 0, 0.3), 0 18px 44px rgba(8, 4, 28, 0.55);
}
/* ---- shared pieces ---- */
html .rw-ui-sheet { background: linear-gradient(160deg, rgba(34, 24, 74, 0.96), rgba(22, 14, 51, 0.96) 55%); box-shadow: inset 0 0 0 1.5px var(--ui-ring), inset 0 1px 0 1.5px rgba(255, 255, 255, 0.18), var(--ui-shadow); border-radius: 26px; }
html .rw-ui-btn { border-radius: 999px; background: var(--ui-pill); box-shadow: 0 6px 16px rgba(123, 63, 228, 0.28); }
${rim('html .rw-ui-btn::before')}
html .rw-ui-btn:active { background: #34286a; transform: scale(0.95); }
html .rw-ui-btn.rw-ui-primary { background: var(--ui-holo) 0 0 / 220% 100%; color: var(--ui-accent-ink); box-shadow: 0 8px 22px rgba(255, 138, 196, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.7); }
html .rw-ui-btn.rw-ui-primary::before { display: none; }
html .rw-ui-btn.rw-ui-primary:active { background: var(--ui-holo) 60% 0 / 220% 100%; filter: brightness(1.12); }
html .rw-ui-btn:disabled, html .rw-ui-btn[disabled] { background: rgba(255, 255, 255, 0.07); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); filter: none; }
html .rw-ui-btn:disabled::before, html .rw-ui-btn[disabled]::before { display: none; }
html .rw-ui-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
html .rw-ui-chip { background: #160E33; color: #fff; box-shadow: inset 0 0 0 1.5px var(--ui-ring); }
html .rw-ui-row { border-radius: 20px; background: rgba(255, 255, 255, 0.06); box-shadow: inset 0 0 0 1px rgba(183, 155, 255, 0.22); }
html .rw-ui-dot { border-radius: 50%; background: rgba(95, 243, 239, 0.14); color: #8FF7F4; box-shadow: inset 0 0 0 1px rgba(95, 243, 239, 0.35); }
@media (prefers-reduced-motion: no-preference) {
  html:not([data-rw-calm="on"]) .rw-ui-btn.rw-ui-primary:not(:disabled), html:not([data-rw-calm="on"]) .rw-menu-open .rw-menu-primary { animation: rw-holo 3.5s linear infinite; }
}
@keyframes rw-holo { from { background-position: 0 0; } to { background-position: 220% 0; } }

/* ---- pause menu ---- */
html .rw-menu { background: radial-gradient(90% 120% at 0% 0%, rgba(123, 63, 228, 0.42), transparent 62%), radial-gradient(90% 120% at 100% 100%, rgba(25, 195, 192, 0.3), transparent 62%), rgba(12, 8, 32, 0.86); }
html .rw-menu-side, html .rw-menu-main { border-radius: 26px; }
html .rw-menu-side { background: linear-gradient(180deg, rgba(34, 24, 74, 0.96), rgba(22, 14, 51, 0.96) 45%); box-shadow: inset 0 0 0 1.5px var(--ui-ring), var(--ui-shadow); }
html .rw-menu-btn, html .rw-menu-back, html .rw-about-reset { border-radius: 999px; }
html .rw-menu-btn.rw-menu-choice, html .rw-menu-tile, html .rw-menu-card, html .rw-lp-card, html .rw-lp-row, html .rw-menu-stat, html .rw-menu-hint { border-radius: 20px; }
html .rw-menu-btn, html .rw-menu-tile { box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.3); }
html .rw-menu-tile svg, html .rw-menu-hint svg { color: #8FF7F4; }
html .rw-menu-tile[data-key="true"] { background: rgba(255, 138, 196, 0.1); box-shadow: inset 0 0 0 1.5px rgba(255, 138, 196, 0.5); }
html .rw-menu-tile[data-new="true"]::after { background: #5FF3EF; box-shadow: 0 0 8px rgba(95, 243, 239, 0.9); }
html .rw-menu-tile:active, html .rw-menu-btn:active { background: rgba(183, 155, 255, 0.28); }
html .rw-menu-btn.rw-menu-primary, html .rw-menu-hub .rw-menu-primary { border-radius: 999px; background: var(--ui-holo) 0 0 / 220% 100%; color: var(--ui-accent-ink); box-shadow: 0 8px 24px rgba(255, 138, 196, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.7); }
html .rw-menu-head > .rw-menu-btn.rw-menu-primary::before { background: var(--ui-holo); }
html .rw-menu-btn.rw-menu-primary:active { filter: brightness(1.12); }
html .rw-menu-seg { border-radius: 999px; padding: 3px; box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.3); }
html .rw-menu-seg button { border-radius: 999px; box-shadow: none; }
html .rw-menu-seg button[aria-checked="true"], html .rw-lp-opts button[aria-checked="true"]:not(.rw-lp-sw) { background: #fff; color: var(--ui-accent-ink); box-shadow: var(--ui-glow); }
html .rw-menu-choice[aria-checked="true"] { background: rgba(183, 155, 255, 0.2); box-shadow: inset 0 0 0 2px #fff, 0 0 18px rgba(95, 243, 239, 0.35); }
html .rw-menu-choice[aria-checked="true"] b { color: #fff; }
html .rw-menu-card[data-current="true"] { box-shadow: inset 0 0 0 2px #fff, 0 0 18px rgba(95, 243, 239, 0.35); }
html .rw-menu-switch[role="switch"][aria-checked="true"]::before { background: linear-gradient(115deg, #5FF3EF, #B79BFF, #FF8AC4); }
html .rw-lp-opts button { border-radius: 999px; }
html .rw-lp-opts button.rw-lp-sw { border-radius: 50%; }
html .rw-lp-opts button.rw-lp-sw[aria-checked="true"], html .rw-store-paint.rw-pick, html .rw-tune-sw button.rw-pick { box-shadow: inset 0 0 0 3px #fff, inset 0 0 0 5.5px var(--ui-solid), 0 0 14px 2px rgba(183, 155, 255, 0.9); }
html .rw-menu-setting input[type=range]::-webkit-slider-thumb { box-shadow: 0 0 0 4px rgba(183, 155, 255, 0.95), 0 0 12px rgba(95, 243, 239, 0.5); }
html .rw-menu-setting input[type=range]::-moz-range-thumb { box-shadow: 0 0 0 4px rgba(183, 155, 255, 0.95); }
html .rw-menu-askbox { border-radius: 26px; box-shadow: inset 0 0 0 1.5px var(--ui-ring), var(--ui-shadow); }
html .rw-menu-points { color: #FFE08A; }
html .rw-hl .rw-hl-share { background: linear-gradient(115deg, #5FF3EF, #B79BFF 50%, #FF8AC4); }
html .rw-about-h { color: #8FF7F4; }
html .rw-about-link, html .rw-lp-table tr[data-here="true"] td { color: #FFE08A; }

/* ---- stores and Coral Motors ---- */
html .rw-store { background: rgba(10, 6, 28, 0.55); }
html .rw-store-item { border-radius: 20px; background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.26); transition: transform 0.12s var(--ui-ease), background-color 0.14s ease; }
html .rw-store-item:active { transform: scale(0.97); }
html .rw-store-item.rw-pick { background: rgba(183, 155, 255, 0.22); box-shadow: inset 0 0 0 2px #fff, 0 0 18px rgba(95, 243, 239, 0.4); }
html .rw-store-pic { border-radius: 14px; background: radial-gradient(90% 90% at 50% 100%, rgba(255, 138, 196, 0.35), transparent 70%), #1B1145; }
html .rw-store-big { border-radius: 22px; box-shadow: inset 0 0 0 1.5px var(--ui-ring); }
html .rw-store-paint { border-radius: 50%; }
html .rw-store-stats i { background: rgba(255, 255, 255, 0.14); }
html .rw-store-stats i b { background: var(--ui-holo); }
html .rw-store-dname span, html .rw-tune-sub span, html .rw-tune-bal { color: #FFE08A; }
html .rw-store-buy[disabled] { background: rgba(255, 255, 255, 0.07); color: var(--ui-dim); box-shadow: inset 0 0 0 1px var(--ui-line); }

/* ---- Tuning ---- */
html .rw-tune { --rw-sunset: var(--ui-holo); }
html .rw-tune-pane { clip-path: none; border-radius: 26px; background: linear-gradient(160deg, rgba(34, 24, 74, 0.96), rgba(22, 14, 51, 0.96) 55%); box-shadow: inset 0 0 0 1.5px var(--ui-ring); }
html .rw-tune-pane::before, html .rw-tune-pane::after { display: none; }
html .rw-tune-part { border-radius: 18px; background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.28); transition: transform 0.12s var(--ui-ease), background-color 0.14s ease; }
html .rw-tune-part:active { transform: scale(0.96); }
html .rw-tune-part.rw-pick { background: #fff; color: var(--ui-accent-ink); box-shadow: inset 0 0 0 2px #fff, var(--ui-glow); }
html .rw-tune-mini i.rw-on { background: #5FF3EF; }
html .rw-tune-part.rw-pick .rw-tune-mini i.rw-on { background: #7B3FE4; }
html .rw-tune-step .rw-ui-btn, html .rw-tune-head .rw-ui-btn, html .rw-tune-act { border-radius: 999px; }
html .rw-tune-opts button { border-radius: 18px; }
html .rw-tune-opts button.rw-pick { background: rgba(183, 155, 255, 0.22); box-shadow: inset 0 0 0 2px #fff, 0 0 14px rgba(95, 243, 239, 0.35); }
html .rw-tune-head::after { height: 2px; bottom: -3px; background: linear-gradient(90deg, #5FF3EF, #B79BFF 35%, #FF8AC4 65%, rgba(255, 210, 63, 0)); }
html .rw-tune-act:not([disabled]) { background: var(--ui-holo) 0 0 / 220% 100%; color: var(--ui-accent-ink); }
html .rw-tune-act[disabled] { background: rgba(255, 255, 255, 0.07); color: var(--ui-dim); }
html .rw-tune-sw button { box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.45), 0 3px 8px rgba(0, 0, 0, 0.35); transition: transform 0.14s var(--ui-ease); }
html .rw-tune-sw button:active { transform: scale(0.9); }
html .rw-tune-sw button.rw-locked { background: rgba(255, 255, 255, 0.07); box-shadow: inset 0 0 0 1px var(--ui-line); }
html .rw-tune-chip { border-radius: 12px; }
html .rw-tune-view button { border-radius: 50%; background: rgba(26, 18, 56, 0.88); box-shadow: inset 0 0 0 1.5px var(--ui-ring); }
html .rw-tune-code input { border-radius: 14px; }

/* ---- driving controls: flat and cheap, nothing moves by itself ---- */
html .rw-touch, html .rw-hud, html .rw-chud { --rw-accent: #B79BFF; --rw-accent-hi: #5FF3EF; --rw-accent-soft: rgba(183, 155, 255, 0.78); --rw-panel: rgba(22, 14, 51, 0.46); --rw-panel-edge: rgba(200, 180, 255, 0.5); }
html .rw-face { border-width: 1.5px; box-shadow: 0 1px 8px rgba(8, 4, 28, 0.3), inset 0 1px 0 rgba(255, 255, 255, 0.14); }
html .rw-btn.rw-down .rw-face { background: rgba(255, 255, 255, 0.92); border-color: #fff; color: #1E0F38; box-shadow: 0 0 0 3px rgba(183, 155, 255, 0.55), 0 0 18px rgba(95, 243, 239, 0.7); }
html .rw-btn.rw-down span { text-shadow: none; }
html .rw-btn.rw-down svg { filter: none; }
html .rw-pedal, html .rw-slot-run { border-radius: 26px; }
html .rw-pedal.rw-gas .rw-face { border-color: rgba(255, 255, 255, 0.85); background: linear-gradient(135deg, rgba(95, 243, 239, 0.55), rgba(183, 155, 255, 0.6) 45%, rgba(255, 138, 196, 0.62)); color: #fff; }
html .rw-pedal.rw-gas.rw-down .rw-face { background: linear-gradient(135deg, #5FF3EF, #B79BFF 45%, #FF8AC4); color: #1E0F38; }
html .rw-touch .rw-gas.rw-gas-hint:not(.rw-down) .rw-face { animation: rw-gas-hint-holo 1.2s ease-in-out infinite; }
@keyframes rw-gas-hint-holo {
  0%, 100% { box-shadow: 0 0 6px rgba(183, 155, 255, 0.4); filter: brightness(1); }
  50% { box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.5), 0 0 20px rgba(95, 243, 239, 0.85); filter: brightness(1.35); }
}
@media (prefers-reduced-motion: reduce) { html .rw-touch .rw-gas.rw-gas-hint:not(.rw-down) .rw-face { animation: none; background: linear-gradient(135deg, #5FF3EF, #B79BFF 45%, #FF8AC4); color: #1E0F38; } }
html .rw-knob { background: radial-gradient(circle at 38% 32%, #fff, #B79BFF 70%); }
html .rw-pad.rw-active, html .rw-stick.rw-active { box-shadow: 0 0 12px rgba(183, 155, 255, 0.45); }
html .rw-wheel.rw-active .rw-w-edge { stroke: rgba(95, 243, 239, 0.9); }
html .rw-wheel.rw-active .rw-w-grip { stroke: rgba(183, 155, 255, 0.6); }
html .rw-touch.rw-fan-open .rw-more .rw-face { background: rgba(255, 255, 255, 0.9); border-color: #fff; color: #1E0F38; box-shadow: 0 0 14px rgba(183, 155, 255, 0.6); }
@media (prefers-reduced-motion: reduce) { html .rw-ui-btn:active, html .rw-store-item:active, html .rw-tune-part:active, html .rw-tune-sw button:active { transform: none; } }
html[data-rw-calm="on"] .rw-ui-btn:active, html[data-rw-calm="on"] .rw-store-item:active, html[data-rw-calm="on"] .rw-tune-part:active, html[data-rw-calm="on"] .rw-tune-sw button:active { transform: none; }
/* ---- stage 2: the driving screen's readouts, prompts and small panels ---- */
html .rw-boostfill { background: linear-gradient(90deg, #5FF3EF, #B79BFF 55%, #FF8AC4); }
html .rw-ww-slice.rw-sel { background: #fff; color: #1E0F38; border-color: #fff; box-shadow: 0 0 0 3px rgba(183, 155, 255, 0.55), 0 0 16px rgba(95, 243, 239, 0.6); }
html .rw-radiopick { border-radius: 22px; background: rgba(26, 18, 56, 0.94); border-color: rgba(183, 155, 255, 0.7); box-shadow: 0 0 18px rgba(123, 63, 228, 0.4), 0 6px 18px rgba(0, 0, 0, 0.45); }
html .rw-radiopick header b, html .rw-radiocap b { color: #8FF7F4; }
html .rw-radiopick .rw-rp-x { border-radius: 50%; }
html .rw-radiopick button.rw-rp-st { border-radius: 16px; }
html .rw-radiocap { background: rgba(26, 18, 56, 0.8); border-left-color: #B79BFF; }
html .rw-tp .rw-tp-yes, html .rw-bp .rw-bp-pay { background: var(--ui-holo) 0 0 / 220% 100%; color: #160A30; box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7), 0 8px 20px rgba(255, 138, 196, 0.35); }
html .rw-tp button { border-radius: 999px; }
html .rw-bp button { border-radius: 22px; }
html .rw-tp .rw-tp-stay { background: #231A4A; box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.6); color: #fff; }
html .rw-rp-bar .rw-ui-btn[aria-pressed="true"] { background: #fff; color: #160A30; box-shadow: var(--ui-glow); }
html .rw-rp-track i { background: linear-gradient(90deg, #5FF3EF, #B79BFF 55%, #FF8AC4); }
html .rw-mp-card { border-radius: 20px; }
html .rw-mp-card[data-current="true"] { background: rgba(183, 155, 255, 0.2); box-shadow: inset 0 0 0 2px #fff, 0 0 18px rgba(95, 243, 239, 0.35); }
html .rw-mp-card[data-current="true"]::after { background: #5FF3EF; }
html .rw-ex-card[aria-pressed="true"] { box-shadow: inset 0 0 0 2px #fff, 0 0 16px rgba(95, 243, 239, 0.35); background: rgba(183, 155, 255, 0.2); }
html .rw-ex-tag { background: #B79BFF; color: #160A30; }
html .rw-snapcam:active i { background: rgba(255, 255, 255, 0.92); }
html #boot .rw-aboutclose, html #boot .rw-about-reset { background: #231A4A; box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.6); }
/* ---- stage 3: the full map, the phone, the readout boxes of the driving screen ---- */
html .rw-map-root { background: #120C2C; }
html .rw-map-root .rw-ui-btn { background: rgba(26, 18, 56, 0.94); box-shadow: 0 6px 18px rgba(8, 4, 28, 0.5); }
html .rw-map-root .rw-ui-btn:active { background: #34286a; }
html .rw-map-root .rw-ui-btn.rw-ui-primary { background: var(--ui-holo) 0 0 / 220% 100%; color: var(--ui-accent-ink); box-shadow: 0 8px 22px rgba(255, 138, 196, 0.42), inset 0 1px 0 rgba(255, 255, 255, 0.7); }
html .rw-map-root .rw-ui-btn[aria-pressed="true"] { background: #fff; color: var(--ui-accent-ink); box-shadow: var(--ui-glow); }
html .rw-map-root .rw-ui-btn[aria-pressed="true"]::before { display: none; }
html .rw-map-card, html .rw-map-legend { border-radius: 22px; }
html .rw-ph-frame { background: linear-gradient(160deg, #3A2C78, #160E33 60%); box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.7), inset 0 0 0 4px #0D0822, 0 0 26px rgba(123, 63, 228, 0.4), var(--ui-shadow); }
html .rw-ph-screen { background: linear-gradient(180deg, #241A52, #140D30 70%); }
html .rw-ph-app, html .rw-ph-row { border-radius: 20px; box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.26); }
html .rw-ph-btn { border-radius: 999px; background: #231A4A; box-shadow: inset 0 0 0 1.5px rgba(183, 155, 255, 0.55); }
html .rw-ph-btn:active { background: #34286a; }
html .rw-ph-grid2 .rw-ph-btn { border-radius: 20px; }
html .rw-ph-btn.rw-ph-on { background: #fff; color: var(--ui-accent-ink); box-shadow: var(--ui-glow); }
html .rw-ph-btn.rw-ph-start, html .rw-ph-btn.rw-ph-route { background: var(--ui-holo) 0 0 / 220% 100%; color: var(--ui-accent-ink); box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.7), 0 6px 16px rgba(255, 138, 196, 0.35); }
html .rw-ph-h { color: #8FF7F4; }
html .rw-ph-thumb { border-radius: 12px; }
html .rw-fuel { background: rgba(26, 18, 56, 0.62); box-shadow: inset 0 0 0 1px rgba(200, 180, 255, 0.3); }
html .rw-fuel i b { background: linear-gradient(90deg, #5FF3EF, #B79BFF); }
html .rw-minimap { background: rgba(26, 18, 56, 0.7); box-shadow: 0 0 0 1px rgba(8, 4, 28, 0.35), 0 0 12px rgba(183, 155, 255, 0.45), 0 2px 10px rgba(0, 0, 0, 0.4); }
html .rw-hud .rw-pill { background: rgba(26, 18, 56, 0.6); box-shadow: inset 0 0 0 1px rgba(200, 180, 255, 0.28), 0 1px 8px rgba(8, 4, 28, 0.25); }
`;
