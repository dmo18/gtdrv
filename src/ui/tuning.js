import { ensureUiTokens, uiIcon, backButton } from './tokens.js';
import { copyText } from './feedback.js';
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
// The pane's frame: corners stepped twice like a hotel front. Clip paths, not pictures (the page's
// policy allows no data: image). step(i): the outline i px in; ring(a, b): the line between two outlines.
const step = (i) => {
  const e = (n) => `calc(100% - ${n + i}px)`, n = (v) => `${v + i}px`;
  return [[n(12), n(0)], [e(12), n(0)], [e(12), n(6)], [e(6), n(6)], [e(6), n(12)], [e(0), n(12)], [e(0), e(12)], [e(6), e(12)], [e(6), e(6)], [e(12), e(6)], [e(12), e(0)],
    [n(12), e(0)], [n(12), e(6)], [n(6), e(6)], [n(6), e(12)], [n(0), e(12)], [n(0), n(12)], [n(6), n(12)], [n(6), n(6)], [n(12), n(6)], [n(12), n(0)]].map((q) => q.join(' ')).join(', ');
};
const ring = (a, b) => `polygon(evenodd, ${step(a)}, ${step(b)}, ${step(a).split(', ')[0]})`;
const CSS = `
.rw-tune { position: absolute; inset: 0; z-index: 46; display: none; justify-content: space-between; align-items: stretch; gap: var(--ui-s2);
  padding: calc(4px + var(--ui-st)) calc(8px + var(--ui-sr)) calc(4px + var(--ui-sb)) calc(8px + var(--ui-sl));
  pointer-events: none; touch-action: none; }
/* the street between the panes: one finger turns the car, two zoom */
.rw-tune-turn { position: absolute; inset: 0; pointer-events: auto; touch-action: none; cursor: grab; }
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
.rw-tune-say em { flex: none; font-style: normal; font-size: 16px; font-weight: 700; padding: 0 6px; border-radius: 6px; background: var(--ui-teal-soft); color: var(--ui-teal); }
.rw-tune-stat { flex: none; padding: 0 4px; display: flex; flex-direction: column; gap: 3px; }
.rw-tune-stat div { display: flex; justify-content: space-between; gap: 6px; font-size: 16px; line-height: 1.15; font-weight: 600; color: var(--ui-dim); white-space: nowrap; }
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
/* Art Deco pass (2026-12-21): stepped double frames like a hotel front, square stepped tiles, level bars that climb
   like a setback tower, a sunset on the chosen part and BUY, porthole paints. The controls stay where they were. */
.rw-tune-pane { position: relative; border-radius: 0; background: rgba(26, 13, 51, 0.95); box-shadow: none; clip-path: polygon(${step(0)}); }
.rw-tune-pane::before, .rw-tune-pane::after { content: ""; position: absolute; inset: 0; pointer-events: none; }
.rw-tune-pane::before { background: var(--ui-teal); clip-path: ${ring(0, 1.5)}; }
.rw-tune-pane::after { background: rgba(255, 210, 63, 0.45); clip-path: ${ring(3.5, 4.5)}; }
.rw-tune-part { border-radius: 3px; background: rgba(255, 255, 255, 0.055); box-shadow: inset 0 0 0 1px rgba(25, 195, 192, 0.24); }
.rw-tune-part.rw-pick { background: var(--rw-sunset); color: var(--ui-accent-ink); box-shadow: 0 0 0 1px var(--ui-accent-hi); }
.rw-tune-part.rw-pick small, .rw-tune-part.rw-pick svg { color: var(--ui-accent-ink); stroke: var(--ui-accent-ink); }
.rw-tune { --rw-sunset: linear-gradient(180deg, #FFD23F 0%, #FFA534 52%, #FF8A2B 100%); }
.rw-tune-mini { height: 16px; align-items: flex-end; }
.rw-tune-mini i { height: calc(28% + 18% * var(--n)); border-radius: 1px; }
.rw-tune-mini i.rw-on { background: var(--ui-teal); }
.rw-tune-part.rw-pick .rw-tune-mini i { background: rgba(30, 15, 56, 0.26); }
.rw-tune-part.rw-pick .rw-tune-mini i.rw-on { background: var(--ui-accent-ink); }
.rw-tune-bar { align-items: flex-end; }
.rw-tune-bar i { height: calc(44% + 14% * var(--n)); border-radius: 2px 2px 0 0; }
.rw-tune-bar i.rw-fit { background: var(--rw-sunset); }
.rw-tune-step .rw-ui-btn, .rw-tune-head .rw-ui-btn, .rw-tune-act, .rw-tune-opts button { border-radius: 3px; }
.rw-tune-head { position: relative; }
.rw-tune-head h2 { font-weight: 800; letter-spacing: 0.01em; }
/* the head rule: three speed lines, as on the hotel fronts of Ocean Drive */
.rw-tune-head::after { content: ""; position: absolute; left: 4px; right: 4px; bottom: -4px; height: 5px; pointer-events: none;
  background: linear-gradient(90deg, var(--ui-teal), rgba(25, 195, 192, 0)) 0 0 / 100% 1px no-repeat, linear-gradient(90deg, var(--ui-accent-hi), rgba(255, 210, 63, 0)) 0 2px / 72% 1px no-repeat,
    linear-gradient(90deg, #FF5E5B, rgba(255, 94, 91, 0)) 0 4px / 44% 1px no-repeat; }
.rw-tune-act:not([disabled]) { background: var(--rw-sunset); font-weight: 800; }
.rw-tune-opts button.rw-pick { background: rgba(255, 138, 43, 0.2); box-shadow: inset 0 0 0 2px var(--ui-accent-hi); }
.rw-tune-stat i, .rw-tune-stat i b { border-radius: 1px; }
.rw-tune-sw button { border-radius: 50%; box-shadow: inset 0 0 0 2px rgba(26, 13, 51, 0.9), inset 0 0 0 3px rgba(255, 246, 232, 0.55); }
.rw-tune-sw button:first-child { letter-spacing: -0.02em; }
.rw-tune-sw button.rw-pick { box-shadow: inset 0 0 0 3px var(--ui-accent-hi), inset 0 0 0 5px rgba(26, 13, 51, 0.95); }
.rw-tune-sw button.rw-locked { background: var(--ui-raise); box-shadow: inset 0 0 0 1px var(--ui-line); color: var(--ui-warn); cursor: default; display: flex; align-items: center; justify-content: center; }
.rw-tune-sw svg, .rw-tune-sub svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-tune-sub span.rw-tune-lock { display: inline-flex; align-items: center; gap: 4px; color: var(--ui-warn); }
/* every part, choice and paint stays in reach: a list scrolls when the screen is too short for its rows */
.rw-tune-grid, .rw-tune-opts { overflow-y: auto; touch-action: pan-y; scrollbar-width: none; }
.rw-tune-opts { flex: 0 1 auto; min-height: 0; }
.rw-tune-grid button, .rw-tune-opts button, .rw-tune-sw button { touch-action: pan-y; }
.rw-tune-sw { flex: 0 1 auto; min-height: 0; gap: 2px 4px; overflow-y: auto; touch-action: pan-y; scrollbar-width: none; }
.rw-tune-paints .rw-tune-msg { display: none; }
@media (max-width: 700px) { .rw-tune-sw { column-gap: 1px; } }
@media (max-height: 399px) { .rw-tune-paints .rw-tune-say { display: none; } }
/* the look code: this car's code with copy and share, a box for a friend's code, and what it would do */
.rw-tune-code { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; gap: 6px; }
.rw-tune-code > div:not(.rw-tune-msg) { flex: none; display: flex; gap: 6px; }
.rw-tune-code input { flex: 1 1 0; min-width: 0; height: 48px; padding: 0 8px; border: 0; border-radius: 3px; background: rgba(0, 0, 0, 0.3); box-shadow: inset 0 0 0 1px var(--ui-line); color: var(--ui-text);
  font: 700 16px/1 var(--ui-font); letter-spacing: 0.03em; text-transform: uppercase; touch-action: manipulation; user-select: text; -webkit-user-select: text; }
.rw-tune-code input[readonly] { background: none; box-shadow: inset 0 0 0 1px var(--ui-teal-line); color: var(--ui-accent-hi); }
.rw-tune-code input::placeholder { color: var(--ui-dim); opacity: 1; font-weight: 500; letter-spacing: 0; text-transform: none; }
.rw-tune-code input:focus { outline: 2px solid var(--ui-accent-hi); outline-offset: -2px; }
.rw-tune-code .rw-ui-btn { flex: 0 0 48px; width: 48px; padding: 0; border-radius: 3px; }
.rw-tune-code svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-tune-code .rw-tune-msg { flex: 1 1 0; min-height: 20px; display: block; white-space: normal; overflow-y: auto; touch-action: pan-y; scrollbar-width: none; }
.rw-tune-code .rw-tune-msg.rw-warn { color: var(--ui-warn); }
@media (max-height: 399px) { .rw-tune-coding .rw-tune-say { display: none; } }
@media (max-height: 300px) { .rw-tune-coding .rw-tune-sub { display: none; } .rw-tune-code .rw-tune-msg:not(.rw-done) { display: block; } .rw-tune-code { gap: 3px; } }
/* the phone's keyboard took the rest of the screen: the box being typed in stays on it */
@media (max-height: 230px) { .rw-tune-coding:focus-within .rw-tune-head, .rw-tune-coding:focus-within .rw-tune-sub, .rw-tune-coding:focus-within .rw-tune-mine { display: none !important; } }
/* the street's messages and gauges step aside while the screen is open */
.rw-tuning-on .rw-hud, .rw-tuning-on .rw-touch { visibility: hidden !important; }
/* between the panes, low: closer, further and hold to rev */
.rw-tune-view { position: relative; flex: 1 1 0; min-width: 0; align-self: flex-end; display: flex; flex-wrap: wrap; justify-content: center; gap: 6px; padding-bottom: 4px; pointer-events: none; }
.rw-tune-view button { pointer-events: auto; flex: 0 0 48px; width: 48px; height: 48px; padding: 0; border: 0; border-radius: 3px; background: rgba(26, 13, 51, 0.88); color: var(--ui-text); box-shadow: inset 0 0 0 1px var(--ui-teal-line);
  font: 800 16px/1 var(--ui-font); letter-spacing: 0.06em; display: flex; align-items: center; justify-content: center; gap: 6px; touch-action: none; cursor: pointer; -webkit-tap-highlight-color: transparent; -webkit-touch-callout: none; user-select: none; -webkit-user-select: none; }
.rw-tune-view svg { flex: none; width: 22px; height: 22px; fill: none; stroke: var(--ui-teal); stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
.rw-tune-view button:active { background: rgba(60, 34, 104, 0.95); }
.rw-tune-view .rw-tune-rev { order: 3; flex-basis: 102px; width: 102px; }
.rw-tune-view .rw-tune-rev.rw-held { background: var(--rw-sunset); color: var(--ui-accent-ink); }
.rw-tune-view .rw-tune-rev.rw-held svg { stroke: var(--ui-accent-ink); }
@media (max-width: 625px) { .rw-tune-view .rw-tune-rev { flex-basis: 48px; width: 48px; } .rw-tune-rev span { display: none; } }
@media (min-width: 780px) { .rw-tune-view .rw-tune-rev { order: 1; } .rw-tune-view .rw-tune-in { order: 2; } }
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
  tint: '<path d="M4 16l3-7h10l3 7z"/><path d="M8 16l2-7M12 16V9M16 16l-2-7"/>',
  decal: '<path d="M5 4h14v16H5z"/><path d="M10 4v16M14 4v16"/>',
  code: '<path d="M4 7h16v10H4zM8 10v4M11 10v4M14 10v4M17 10v4"/>',
};
const COPY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 9h11v11H9zM5 15H4V4h11v1"/></svg>';
const PASTE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5H5v16h14V5h-4M9 3h6v4H9zM12 10v7M9 14l3 3 3-3"/></svg>';
const LOCK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3M12 14.5v2"/></svg>';
const REV_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 17a8.5 8.5 0 1 1 16 0M12 15l4-6M5.5 11.5l1.5.6M12 6.5V8M18.5 11.5l-1.5.6"/></svg>';
const tuneIcon = (id) => (TUNE_ICON[id] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + TUNE_ICON[id] + '</svg>' : '');

/** One finger turns the car, two pinch, the wheel zooms. */
function turnSurface(el, h) {
  const pts = new Map();
  let spread = 0;
  const gap = () => {
    if (pts.size < 2) return 0;
    const [a, b] = pts.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  };
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { el.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
    spread = gap();
  });
  el.addEventListener('pointermove', (e) => {
    const p = pts.get(e.pointerId);
    if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (pts.size < 2) { h.onTurn(dx, dy); return; }
    const g = gap();
    if (spread > 10 && g > 10) h.onZoom(g / spread);
    spread = g;
  });
  const up = (e) => { pts.delete(e.pointerId); spread = gap(); };
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); h.onZoom(e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });
}

/**
 * handlers: { onTurn(dx, dy), onZoom(ratio), onZoomStep(d), onRev(held), onPart(id), onStep(delta), onOption(i), onCode(text), onAction(), onClose() }.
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
  const turn = mk('div', 'rw-tune-turn', el);
  turn.dataset.role = 'tune-turn';
  turnSurface(turn, handlers);
  const left = mk('div', 'rw-tune-pane rw-tune-left rw-ui-sheet', el);
  const grid = mk('div', 'rw-tune-grid', left);
  grid.setAttribute('role', 'tablist');
  grid.setAttribute('aria-label', 'Parts');
  const mid = mk('div', 'rw-tune-view', el);
  const zoomBtn = (d, icon, label, cls) => {
    const b = btn(cls, mid, '', () => handlers.onZoomStep(d), label);
    b.innerHTML = uiIcon(icon);
    b.dataset.role = d > 0 ? 'tune-closer' : 'tune-further';
  };
  zoomBtn(-1, 'minus', 'Further from the car', 'rw-tune-out');
  zoomBtn(1, 'plus', 'Closer to the car', 'rw-tune-in');
  const revBtn = btn('rw-tune-rev', mid, '', () => {}, 'Hold to rev the engine');
  revBtn.innerHTML = REV_ICON;
  mk('span', '', revBtn, 'REV');
  revBtn.dataset.role = 'tune-rev';
  const setHeld = (on) => { revBtn.classList.toggle('rw-held', on); handlers.onRev(on); };
  revBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    try { revBtn.setPointerCapture(e.pointerId); } catch { /* gone already */ }
    setHeld(true);
  });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture', 'blur']) revBtn.addEventListener(t, () => setHeld(false));
  revBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  revBtn.addEventListener('keydown', (e) => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) setHeld(true); });
  revBtn.addEventListener('keyup', () => setHeld(false));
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
        for (let i = 0; i < p.max; i++) mk('i', '', mini).style.setProperty('--n', String(i));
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
      const lv = mk('i', cls, bar, String(i));
      lv.dataset.level = String(i);
      lv.style.setProperty('--n', String(i - 1));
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
        if (o.locked) { b.classList.add('rw-locked'); b.innerHTML = LOCK; } else if (o.color != null) b.style.backgroundColor = hex(o.color);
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
  // The look code's own rows. Built once per visit: typing only changes the lines under the box, so the keyboard stays up.
  let codeUi = null;
  function renderCode(d) {
    const root = mk('div', 'rw-tune-code', detail);
    const field = (parent, label, role) => {
      const f = mk('input', '', parent);
      f.type = 'text';
      f.spellcheck = false;
      f.autocomplete = 'off';
      f.setAttribute('autocapitalize', 'characters');
      f.setAttribute('aria-label', label);
      f.dataset.role = role;
      return f;
    };
    const mine = mk('div', 'rw-tune-mine', root);
    const own = field(mine, 'The code of this look', 'tune-code');
    own.readOnly = true;
    const say = (text) => { codeUi.msg.textContent = text; codeUi.msg.className = 'rw-tune-msg'; };
    const copy = btn('rw-ui-btn', mine, '', () => {
      copyText(own.value, own).then((ok) => say(ok ? 'Copied. Send it to a friend.' : 'Hold the code to copy it.'));
    }, 'Copy the code');
    copy.innerHTML = COPY;
    copy.dataset.role = 'tune-copy';
    if (typeof navigator !== 'undefined' && navigator.share) {
      const share = btn('rw-ui-btn', mine, '', () => { navigator.share({ text: codeUi.shareText }).catch(() => { /* closed without sending */ }); }, 'Share the code');
      share.innerHTML = uiIcon('share');
      share.dataset.role = 'tune-share';
    }
    const load = mk('div', '', root);
    const box = field(load, 'A look code to load', 'tune-code-in');
    box.placeholder = 'Friend\'s code';
    box.setAttribute('enterkeyhint', 'done');
    box.value = d.text;
    box.addEventListener('input', () => handlers.onCode(box.value));
    // Letters typed here are not the game's keys (P is the phone, E a punch).
    for (const t of ['keydown', 'keyup']) box.addEventListener(t, (e) => {
      e.stopPropagation();
      if (t === 'keydown' && (e.key === 'Enter' || e.key === 'Escape')) box.blur();
    });
    const paste = btn('rw-ui-btn', load, '', () => {
      const byHand = () => { box.focus(); say('Hold the box, then tap Paste.'); };
      if (typeof navigator === 'undefined' || !navigator.clipboard || !navigator.clipboard.readText) { byHand(); return; }
      navigator.clipboard.readText().then((t) => { if (box.isConnected) handlers.onCode(t); }, byHand);
    }, 'Paste a code');
    paste.innerHTML = PASTE;
    paste.dataset.role = 'tune-paste';
    const msg = mk('div', 'rw-tune-msg', root);
    msg.setAttribute('aria-live', 'polite');
    msg.dataset.role = 'tune-message';
    const act = btn('rw-ui-btn rw-ui-primary rw-tune-act', detail, d.action.label, () => handlers.onAction());
    act.dataset.role = 'tune-action';
    codeUi = { root, own, box, msg, act, shareText: '' };
    updateCode(d);
  }
  function updateCode(d) {
    const u = codeUi;
    u.own.value = d.code;
    u.shareText = d.shareText;
    if (u.box.value !== d.text) u.box.value = d.text;
    u.msg.textContent = d.message;
    u.msg.className = 'rw-tune-msg' + (d.changed ? ' rw-done' : d.warn ? ' rw-warn' : '');
    u.act.disabled = !d.action.enabled;
  }
  let gapShift = 0;
  return {
    el,
    /** How far the middle of the gap between the panes sits from the screen's middle, as a share of its width (right is +). */
    get gapShift() { return gapShift; },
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
      // Paint costs nothing: while a story paint is locked the lock's meaning stands where the balance does.
      balEl.classList.toggle('rw-tune-lock', !!d.lockNote);
      if (d.lockNote) { balEl.innerHTML = LOCK; mk('span', '', balEl, d.lockNote); } else balEl.textContent = view.balanceText || '';
      right.classList.toggle('rw-tune-paints', !!d.swatch);
      right.classList.toggle('rw-tune-coding', d.kind === 'code');
      if (open && d.kind === 'code' && codeUi && codeUi.root.parentNode === detail) { updateCode(d); return; }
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
      if (d.kind === 'code') renderCode(d);
      else if (d.kind === 'level') renderLevel(d);
      else renderChoice(d);
      if (d.bar) renderBar(d.bar);
      if (d.kind !== 'code') {
        const msg = mk('div', 'rw-tune-msg' + (d.changed ? ' rw-done' : ''), detail, d.message || '');
        msg.setAttribute('aria-live', 'polite');
        msg.dataset.role = 'tune-message';
      }
      if (d.action && d.kind !== 'code') {
        const a = btn('rw-ui-btn rw-ui-primary rw-tune-act', detail, d.action.label, () => handlers.onAction());
        a.disabled = !d.action.enabled;
        a.dataset.role = 'tune-action';
      }
      open = true;
      el.classList.add('rw-tune-open');
      uiRoot.classList.add('rw-tuning-on');
      const w = el.clientWidth;
      gapShift = w ? ((left.offsetLeft + left.offsetWidth + right.offsetLeft) / 2 - w / 2) / w : 0;
    },
    hide() {
      open = false;
      revBtn.classList.remove('rw-held');
      el.classList.remove('rw-tune-open');
      uiRoot.classList.remove('rw-tuning-on');
    },
    isOpen: () => open,
  };
}
