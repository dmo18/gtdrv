// All CSS for the touch controls and HUD. One <style> element, added once.
const CSS = `
.rw-touch, .rw-hud, .rw-chud {
  --rw-accent: #FF8A2B;
  --rw-accent-hi: #FFA65C;
  --rw-accent-soft: rgba(255, 138, 43, 0.78);
  --rw-text: #FFF6E8;
  --rw-dim: rgba(225, 212, 240, 0.72);
  /* Palmjacked: deep purple glass, see-through enough to keep the road visible */
  --rw-panel: rgba(16, 9, 32, 0.44);
  --rw-panel-edge: rgba(255, 255, 255, 0.2);
  --rw-sl: max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px));
  --rw-sr: max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px));
  --rw-st: max(env(safe-area-inset-top, 0px), var(--rw-test-st, 0px));
  --rw-sb: max(env(safe-area-inset-bottom, 0px), var(--rw-test-sb, 0px));
  position: absolute; inset: 0; overflow: hidden;
  font-family: "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: var(--rw-text);
  -webkit-user-select: none; user-select: none;
  -webkit-touch-callout: none; -webkit-tap-highlight-color: transparent;
  touch-action: none;
}
.rw-touch *, .rw-hud *, .rw-chud * {
  box-sizing: border-box; -webkit-user-select: none; user-select: none;
  touch-action: none; -webkit-tap-highlight-color: transparent;
}

/* ---------- touch controls ---------- */
.rw-touch { z-index: 20; pointer-events: none; }
.rw-touch.rw-hidden { display: none; }
.rw-zone { position: absolute; pointer-events: auto; }
.rw-look { left: 40%; right: 0; top: 0; bottom: 0; }
.rw-stickzone { left: 0; width: 40%; top: calc(var(--rw-st) + 100px * var(--rw-ht, 1)); bottom: 0; } /* the whole left 40 percent under the minimap */

/* steering styles: only the chosen one shows (car and boat) */
.rw-touch:not(.rw-steer-wheel) .rw-st-wheel,
.rw-touch:not(.rw-steer-slider) .rw-st-slider,
.rw-touch:not(.rw-steer-buttons) .rw-st-buttons,
.rw-touch:not(.rw-steer-tilt) .rw-st-tilt { display: none; }

/* on-screen steering wheel (touches anywhere in the zone turn it) */
.rw-wheel {
  position: absolute; left: calc(var(--rw-sl) + 16px + (var(--slot) - var(--wsize)) / 2);
  bottom: calc(var(--rw-sb) + var(--sgap) + (var(--slot) - var(--wsize)) / 2);
  width: var(--wsize); height: var(--wsize); pointer-events: none; opacity: 0.78; transition: opacity 0.12s;
  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.45));
}
.rw-wheel.rw-active { opacity: 1; }
.rw-wheel-rot { width: 100%; height: 100%; will-change: transform; }
.rw-wheel.rw-spring .rw-wheel-rot { transition: transform 0.24s cubic-bezier(0.3, 1.45, 0.55, 1); }
.rw-wheel svg { display: block; width: 100%; height: 100%; fill: none; stroke-linecap: round; stroke-linejoin: round; }
.rw-w-rim { stroke: rgba(14, 18, 25, 0.82); stroke-width: 13; }
.rw-w-edge { stroke: rgba(255, 255, 255, 0.34); stroke-width: 1.5; }
.rw-w-grip { stroke: rgba(255, 255, 255, 0.24); stroke-width: 9; }
.rw-w-spoke { stroke: rgba(14, 18, 25, 0.8); stroke-width: 9; }
.rw-w-hub { fill: rgba(14, 18, 25, 0.88); stroke: rgba(255, 255, 255, 0.3); stroke-width: 1.5; }
.rw-w-mark { stroke: var(--rw-accent-hi); stroke-width: 3; }
.rw-w-top { fill: var(--rw-accent); stroke: none; }
.rw-wheel.rw-active .rw-w-rim { stroke: rgba(20, 25, 34, 0.92); }
.rw-wheel.rw-active .rw-w-edge { stroke: rgba(242, 141, 85, 0.85); }
.rw-wheel.rw-active .rw-w-grip { stroke: rgba(242, 141, 85, 0.55); }

/* floating steering slider (car, style 'slider'): rests in the steering slot (docs/REVAMP.md 6.5) */
.rw-pad {
  position: absolute; left: 0; top: 0; width: var(--slot); height: 56px; border-radius: 28px;
  background: var(--rw-panel); border: 1px solid var(--rw-panel-edge);
  opacity: 0.7; pointer-events: none; transition: opacity 0.12s;
}
.rw-pad.rw-active { opacity: 1; border-color: var(--rw-accent-hi); box-shadow: 0 0 12px rgba(255, 138, 43, 0.3); }
.rw-pad::before, .rw-pad::after {
  content: ""; position: absolute; top: 50%; width: 0; height: 0; margin-top: -6px;
  border: 6px solid transparent;
}
.rw-pad::before { left: 10px; border-right-color: var(--rw-dim); border-left-width: 0; }
.rw-pad::after { right: 10px; border-left-color: var(--rw-dim); border-right-width: 0; }
.rw-pad .rw-knob { left: 50%; top: 50%; margin: -20px 0 0 -20px; width: 40px; height: 40px; }

/* steering arrow pads (style 'buttons'): two 72 square buttons, 8 apart, bottom of the slot */
.rw-btn.rw-steerbtn { width: var(--sbtn); height: var(--sbtn); border-radius: 16px; bottom: calc(var(--rw-sb) + var(--sgap)); }
.rw-btn.rw-steerbtn svg { width: 32px; height: 32px; stroke-width: 1.8; }
.rw-sleft { left: calc(var(--rw-sl) + 16px); }
.rw-sright { left: calc(var(--rw-sl) + 16px + var(--sbtn) + 8px); }

/* tilt indicator (style 'tilt'): a 120 by 20 display, not a target; a tap in the zone re-centers */
.rw-btn.rw-tiltbar {
  left: calc(var(--rw-sl) + 16px + (var(--slot) - 120px) / 2); bottom: calc(var(--rw-sb) + var(--sgap));
  width: 120px; height: 20px; border-radius: 10px; pointer-events: none;
}
.rw-tiltbar .rw-face { flex-direction: row; gap: 6px; border-radius: 10px; }
.rw-tilt-track {
  position: relative; display: block; width: 76px; height: 8px; border-radius: 4px;
  background: rgba(0, 0, 0, 0.45); border: 1px solid var(--rw-panel-edge);
}
.rw-tilt-track::before { content: ""; position: absolute; left: 50%; top: -3px; bottom: -3px; width: 2px; margin-left: -1px; background: var(--rw-dim); }
.rw-tilt-dot {
  position: absolute; left: 50%; top: 50%; width: 14px; height: 14px; margin: -7px 0 0 -7px; border-radius: 50%;
  background: radial-gradient(circle at 35% 30%, #f3a173, var(--rw-accent) 70%); border: 2px solid rgba(255, 255, 255, 0.6);
}
.rw-tilt-label { font-size: 10px; color: var(--rw-text); }

/* floating 2-axis stick (foot, plane, heli, tank): rests in the steering slot */
.rw-stick {
  position: absolute; left: 0; top: 0; width: 128px; height: 128px; border-radius: 50%;
  background: radial-gradient(circle, rgba(12, 16, 22, 0.2) 0 38%, var(--rw-panel) 39%); border: 1px solid var(--rw-panel-edge);
  opacity: 0.7; pointer-events: none; transition: opacity 0.12s;
}
.rw-stick.rw-active { opacity: 1; border-color: var(--rw-accent-hi); box-shadow: 0 0 12px rgba(255, 138, 43, 0.3); }
.rw-stick.rw-sprint { border-color: var(--rw-accent); box-shadow: 0 0 16px var(--rw-accent-soft); }
.rw-stick .rw-knob { left: 50%; top: 50%; margin: -26px 0 0 -26px; width: 52px; height: 52px; }

.rw-knob {
  position: absolute; border-radius: 50%; pointer-events: none;
  background: radial-gradient(circle at 38% 32%, #ffb488, var(--rw-accent) 72%);
  border: 1px solid rgba(255, 255, 255, 0.7); box-shadow: 0 2px 8px rgba(0, 0, 0, 0.35);
}

/* buttons: the box is the hit area; the .rw-face inside is what you see */
.rw-btn {
  position: absolute; pointer-events: auto; display: block; padding: 0; margin: 0;
  width: 58px; height: 58px; border-radius: 50%; background: transparent; color: var(--rw-text);
  border: 0; outline: none;
  font: 600 10px/1 "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0.14em; text-transform: uppercase;
}
/* 0.13.7: the face fills the hit box (a full circle or pedal), dark glass with a thin light edge;
   pressed: accent fill and a soft glow. 0.47 slim pass: hairline edge, flat glass, no bevel, small tracked caps. */
.rw-face {
  position: absolute; inset: 0; border-radius: inherit; pointer-events: none;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  background: var(--rw-panel); border: 1px solid var(--rw-panel-edge);
  box-shadow: 0 1px 8px rgba(0, 0, 0, 0.16);
  transition: inset 0.1s ease-out, opacity 0.12s ease-out, background-color 0.08s, border-color 0.08s, box-shadow 0.12s ease-out;
}
.rw-btn svg { width: 22px; height: 22px; fill: none; stroke: currentColor; stroke-width: 1.7; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; filter: drop-shadow(0 1px 1px rgba(0, 0, 0, 0.4)); }
.rw-btn span { pointer-events: none; text-shadow: 0 1px 2px rgba(0, 0, 0, 0.55); }
.rw-btn:focus-visible .rw-face { outline: 2px solid #fff; outline-offset: 3px; }
.rw-btn.rw-down .rw-face {
  background: rgba(255, 138, 43, 0.82); border-color: rgba(255, 228, 205, 0.9);
  box-shadow: 0 0 14px rgba(255, 138, 43, 0.45);
}
/* Press feedback lands on the frame the finger does (no ease-in: a 0.1 s fade read as input lag); release still eases. */
.rw-btn.rw-down .rw-face, .rw-wheel.rw-active, .rw-pad.rw-active, .rw-stick.rw-active { transition: none; }
.rw-off { display: none !important; }

/* idle: the face sits 7.5 percent in from the hit box (85 percent wide, the HUD cover budget) and dims; under a
   finger it fills the box and gets the ring. Inset, not a scale, so icons and labels keep their size. */
.rw-pri .rw-face { inset: 7.5%; opacity: 0.7; }
.rw-pri.rw-down .rw-face, .rw-pri:focus-visible .rw-face { inset: 0; opacity: 1; }
.rw-full .rw-pri .rw-face { inset: 0; opacity: 1; }

.rw-pedal { width: var(--pw); height: var(--ph); border-radius: 16px; font-size: 11px; }
.rw-pedal .rw-face { gap: 6px; }
.rw-pedal svg { width: 24px; height: 24px; }
/* GAS keeps the dark glass under its orange tint, so it reads over bright sidewalk like every other button (first-player QA). */
.rw-pedal.rw-gas .rw-face { border-color: rgba(255, 138, 43, 0.9); background: linear-gradient(rgba(255, 138, 43, 0.3), rgba(255, 138, 43, 0.3)), var(--rw-panel); color: #FFE1C7; }
/* First drive: GAS glows in its pressed orange until the first press (touch.setGasHint). */
.rw-touch .rw-gas.rw-gas-hint:not(.rw-down) .rw-face { opacity: 1; animation: rw-gas-hint 1.2s ease-in-out infinite; }
@keyframes rw-gas-hint {
  0%, 100% { background: rgba(255, 138, 43, 0.5); box-shadow: 0 0 6px rgba(255, 138, 43, 0.35); }
  50% { background: rgba(255, 138, 43, 0.88); box-shadow: 0 0 18px rgba(255, 150, 60, 0.75); }
}
@media (prefers-reduced-motion: reduce) { .rw-touch .rw-gas.rw-gas-hint:not(.rw-down) .rw-face { animation: none; background: rgba(255, 138, 43, 0.8); } }
.rw-pedal.rw-gas.rw-down .rw-face { background: rgba(255, 138, 43, 0.88); }

/* per-mode groups: a gated element shows only in the modes it lists */
.rw-mode-foot .rw-gated:not(.rw-m-foot),
.rw-mode-car .rw-gated:not(.rw-m-car),
.rw-mode-boat .rw-gated:not(.rw-m-boat),
.rw-mode-plane .rw-gated:not(.rw-m-plane),
.rw-mode-heli .rw-gated:not(.rw-m-heli),
.rw-mode-tank .rw-gated:not(.rw-m-tank) { display: none; }

/* flight stick: cross-hair ring behind the knob */
.rw-stick.rw-flight { border-style: dashed; }
.rw-stick.rw-flight::before, .rw-stick.rw-flight::after {
  content: ""; position: absolute; background: var(--rw-dim); opacity: 0.45; border-radius: 1px;
}
.rw-stick.rw-flight::before { left: 50%; top: 10px; bottom: 10px; width: 2px; margin-left: -1px; }
.rw-stick.rw-flight::after { top: 50%; left: 10px; right: 10px; height: 2px; margin-top: -1px; }

/* placement (docs/REVAMP.md 6.5): --x from the thumb-side edge, --y from the
   bottom, both before the safe-area insets. Left-handed swaps the side.
   Size set A is 915x412; the media query at the end of this block is 780x360. */
.rw-touch {
  --dir: 1; --slot: 160px; --sgap: 12px; --sbtn: 72px; --mx: 16px; --my: 176px;
  --pw: 72px; --ph: 88px; --fw: 64px; --ew: 56px; --wsize: 150px;
}
.rw-touch.rw-lefty { --dir: -1; }
.rw-gas, .rw-brake, .rw-exit, .rw-enter, .rw-fire, .rw-dbfire, .rw-lock, .rw-chipbtn, .rw-more,
.rw-sec, .rw-extra, .rw-slot {
  right: calc(var(--rw-sr) + var(--x)); bottom: calc(var(--rw-sb) + var(--y));
}
.rw-lefty .rw-gas, .rw-lefty .rw-brake, .rw-lefty .rw-exit, .rw-lefty .rw-enter, .rw-lefty .rw-fire,
.rw-lefty .rw-dbfire, .rw-lefty .rw-lock, .rw-lefty .rw-chipbtn, .rw-lefty .rw-more,
.rw-lefty .rw-sec, .rw-lefty .rw-extra, .rw-lefty .rw-slot {
  right: auto; left: calc(var(--rw-sl) + var(--x));
}
.rw-gas { --x: 8px; --y: 8px; }
.rw-brake { --x: calc(8px + var(--pw) + 12px); --y: 8px; }
.rw-exit, .rw-enter { --x: 16px; --y: 108px; width: var(--ew); height: var(--ew); }
.rw-enter svg { width: 28px; height: 28px; }
.rw-enter span { font-size: 11px; }
.rw-dbfire { --x: 180px; --y: 8px; width: var(--fw); height: var(--fw); }
.rw-lock, .rw-chipbtn { --x: 184px; --y: 84px; width: var(--ew); height: var(--ew); }
.rw-chipbtn .rw-face { background: rgba(140, 34, 24, 0.66); border-color: rgba(255, 150, 120, 0.9); font-size: 10px; }
.rw-chipbtn svg { width: 22px; height: 22px; }
.rw-touch:not(.rw-chip-on) .rw-chipbtn, .rw-full .rw-chipbtn { display: none; }
.rw-chip-on:not(.rw-full) .rw-lock { display: none; }
.rw-enter.rw-dim { opacity: 0.32; filter: grayscale(0.8); pointer-events: none; }
.rw-more { --x: var(--mx); --y: var(--my); width: var(--ew); height: var(--ew); }
.rw-full .rw-more { display: none; }
.rw-touch.rw-fan-open .rw-more .rw-face { background: rgba(255, 138, 43, 0.82); border-color: rgba(255, 228, 205, 0.9); opacity: 1; box-shadow: 0 0 14px rgba(255, 138, 43, 0.45); }
/* extra primaries other systems register without a slot (GARAGE, TALK): the BOOST cell above MORE
   (docs/REVAMP.md 6.12). BOOST hides while one shows; a second one waits; the cell above is never used. */
.rw-extra { --x: var(--mx); --y: calc(var(--my) + 64px); width: var(--ew); height: var(--ew); }
.rw-extra.rw-spare { display: none; }
.rw-slot { width: var(--ew); height: var(--ew); }
/* HAND (car, boat), SWAP (foot): above BRAKE. RUN (foot): the BRAKE rect. */
.rw-slot-hand { --hand-x: 100px; --y: 108px; width: var(--ew); height: var(--ew); }
/* BOOST: the cell above MORE (915x412: 843, 116; 780x360: 716, 88) */
.rw-slot-boost { --x: var(--mx); --y: calc(var(--my) + 64px); width: var(--ew); height: var(--ew); }
.rw-slot-boost .rw-face { border-color: rgba(255, 190, 90, 0.9); color: #ffe1b8; }
.rw-slot-boost.rw-down .rw-face { background: rgba(255, 150, 40, 0.88); color: #fff; box-shadow: 0 0 16px rgba(255, 150, 40, 0.6); }
.rw-slot-run { --x: calc(8px + var(--pw) + 12px); --y: 8px; width: var(--pw); height: var(--ph); border-radius: 20px; }
.rw-slot-run .rw-face { gap: 6px; }
.rw-a-detonate .rw-face { border-color: rgba(255, 120, 90, 0.95); animation: rw-pulse 0.9s ease-in-out infinite; }
.rw-a-detonate .rw-pip { right: 8%; top: 6%; min-width: 18px; padding: 2px 3px; border-radius: 9px; background: rgba(20, 10, 8, 0.85); font-size: 14px; text-align: center; color: #fff; }
.rw-a-detonate.rw-close .rw-face { background: rgba(190, 30, 20, 0.85); border-color: #fff; }
@keyframes rw-pulse { 50% { box-shadow: 0 0 14px rgba(255, 90, 60, 0.9); } }

/* armed craft (docs/ARMS.md): the weapon arc sits inside the bottom right
   352 by 220 box and keeps clear of EXIT, MORE, the pedals and the prompt
   strip: GUN (FIRE rect), BOMB (HAND rect), LOCK (LOCK rect), MSL left of
   LOCK, BOOM beside or above MSL. Tank: CANNON (FIRE rect), LOCK (LOCK rect),
   COAX left of LOCK. */
.rw-slot span { font-size: 11px; }
.rw-slot svg { width: 24px; height: 24px; }
.rw-slot-gun, .rw-slot-cannon { --x: 180px; --y: 8px; width: var(--fw); height: var(--fw); }
.rw-slot-msl, .rw-slot-coax { --x: calc(184px + var(--ew) + 8px); --y: 84px; }
.rw-slot-bomb { --hand-x: 100px; --y: 108px; }
.rw-slot-alock, .rw-slot-tlock, .rw-slot-extra, .rw-slot-cswap { --x: 184px; --y: 84px; }
/* SWAP while driving (car, boat): the LOCK rect above the drive-by FIRE. In a service vehicle EXTRA keeps
   that rect and SWAP moves 8 px above SIREN (beside the steering slot, mirrored with it). */
.rw-extra-on .rw-btn.rw-slot-cswap { right: auto; left: calc(var(--rw-sl) + var(--sx)); bottom: calc(var(--rw-sb) + var(--sy) + 64px); }
.rw-lefty.rw-extra-on .rw-btn.rw-slot-cswap { left: auto; right: calc(var(--rw-sr) + var(--sx)); }
/* SIREN: 8 px beside the steering slot on the side toward the screen center, centered on its height
   (915x412: 184, 292; 780x360: 164, 246). It moves with the left inset and mirrors with the slot. */
.rw-btn.rw-slot-siren { right: auto; left: calc(var(--rw-sl) + var(--sx)); bottom: calc(var(--rw-sb) + var(--sy)); width: var(--ew); height: var(--ew); }
.rw-lefty .rw-btn.rw-slot-siren { left: auto; right: calc(var(--rw-sr) + var(--sx)); }
.rw-touch { --sx: 184px; --sy: 64px; }
/* EXTRA: a 4 px fill bar along the bottom of the face; dim (40 %) when it cannot act */
.rw-xbar { position: absolute; left: 8px; right: 8px; bottom: 4px; height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.25); overflow: hidden; display: none; }
.rw-xbar i { display: block; height: 100%; background: #6fd1ff; transform-origin: left; transform: scaleX(0); }
.rw-pri.rw-weak .rw-face { opacity: 0.4; }
.rw-slot-det { --x: 272px; --y: 148px; }
.rw-slot-gun svg, .rw-slot-cannon svg { width: 28px; height: 28px; }
.rw-mode-tank .rw-exit { --x: 16px; --y: 108px; }
.rw-slot-gun .rw-face, .rw-slot-cannon .rw-face { border-color: rgba(255, 120, 96, 0.85); background: rgba(120, 28, 20, 0.5); }
.rw-slot.rw-down .rw-face { background: rgba(226, 70, 48, 0.86); border-color: rgba(255, 228, 205, 0.9); box-shadow: 0 0 14px rgba(255, 110, 80, 0.45); }
.rw-slot.rw-on .rw-face { background: rgba(226, 46, 31, 0.86); border-color: rgba(255, 228, 205, 0.9); box-shadow: 0 0 16px rgba(255, 70, 50, 0.6); }
.rw-slot .rw-face::after {
  content: ""; position: absolute; inset: -4px; border-radius: 50%; pointer-events: none; opacity: 0;
  background: conic-gradient(#ffb48a calc(var(--ring, 0) * 1turn), rgba(0, 0, 0, 0.25) 0);
  -webkit-mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
  mask: radial-gradient(farthest-side, transparent calc(100% - 4px), #000 calc(100% - 3px));
}
.rw-slot.rw-ringon .rw-face::after { opacity: 1; }
.rw-pip { position: absolute; right: 12%; top: 10%; font: 800 10px/1 system-ui, sans-serif; color: #ffe2cc; font-variant-numeric: tabular-nums; pointer-events: none; }

/* the fan: up to 6 secondary buttons, 3 columns by 2 rows, growing up and
   away from MORE (--r row, --c column; 56 squares, 8 apart) */
.rw-sec {
  --x: calc(var(--mx) + 64px + (var(--c, 0) + var(--c0, 0)) * 64px); --y: calc(var(--my) + var(--r, 0) * 64px);
  width: var(--ew); height: var(--ew);
  transform: translate(calc(var(--dir) * (var(--c, 0) + 1) * 64px), calc(var(--r, 0) * 64px)) scale(0.3);
  opacity: 0; visibility: hidden;
  transition: transform 0.16s cubic-bezier(0.2, 0.8, 0.3, 1), opacity 0.16s ease, visibility 0s linear 0.16s;
}
.rw-fan-open .rw-sec, .rw-full .rw-sec {
  transform: none; opacity: 1; visibility: visible; transition-delay: 0s;
}
.rw-sec { border-radius: 16px; }
.rw-sec .rw-face { background: rgba(12, 16, 22, 0.62); }
.rw-sec span { font-size: 10px; letter-spacing: 0.03em; }
.rw-sec svg { width: 22px; height: 22px; }

/* 780 by 360 and smaller: the second set of rectangles */
@media (max-height: 380px) {
  .rw-touch { --slot: 140px; --sgap: 16px; --sbtn: 66px; --mx: 8px; --my: 152px; --pw: 64px; --ph: 72px; --wsize: 136px; }
  .rw-brake, .rw-slot-run { --x: calc(8px + var(--pw) + 12px); }
  .rw-exit, .rw-enter, .rw-mode-tank .rw-exit { --x: 8px; --y: 88px; }
  .rw-slot-hand, .rw-slot-bomb { --hand-x: 88px; --y: 88px; }
  .rw-dbfire, .rw-slot-gun, .rw-slot-cannon { --x: 156px; }
  .rw-lock, .rw-chipbtn, .rw-slot-alock, .rw-slot-tlock, .rw-slot-extra, .rw-slot-cswap { --x: 160px; --y: 80px; }
  .rw-touch { --sx: 164px; --sy: 58px; }
  .rw-slot-msl, .rw-slot-coax { --x: calc(160px + var(--ew) + 8px); --y: 80px; }
  .rw-slot-det { --x: 288px; --y: 80px; }
  /* the fan at 780x360 (docs/REVAMP.md 6.12): 48 px cells, 8 apart, columns at x 660, 604, 548, rows at y 156 and 100 */
  .rw-sec {
    --x: calc(var(--mx) + 64px + (var(--c, 0) + var(--c0, 0)) * 56px); --y: calc(var(--my) + 4px + var(--r, 0) * 56px);
    width: 48px; height: 48px;
    transform: translate(calc(var(--dir) * (var(--c, 0) + 1) * 56px), calc(var(--r, 0) * 56px)) scale(0.3);
  }
  .rw-fan-open .rw-sec, .rw-full .rw-sec { transform: none; }
}
/* Narrower than 780 (the owner's phone reports 748x360): the keep-out rect (36 to 64 percent of the width)
   moves 20 px toward the right edge while everything is placed from the edge, so the weapon arc and the fan
   would reach into it. The pedals are 56 wide with 8 between, the fire and lock column moves 16 px in,
   the prompt is 240 wide (rule at the end of this sheet) and MORE, BOOST and the offers are 48 cells
   (the fan cells already are), which brings the arc to 264 px from the edge. 780 and wider keep the contract rectangles above untouched. */
@media (max-height: 380px) and (max-width: 779px) {
  .rw-touch { --pw: 56px; --mx: 8px; }
  .rw-brake, .rw-slot-run { --x: calc(8px + var(--pw) + 8px); }
  .rw-slot-hand, .rw-slot-bomb { --hand-x: 72px; }
  .rw-dbfire, .rw-slot-gun, .rw-slot-cannon { --x: 136px; }
  .rw-lock, .rw-chipbtn, .rw-slot-alock, .rw-slot-tlock, .rw-slot-extra, .rw-slot-cswap { --x: 144px; }
  .rw-slot-msl, .rw-slot-coax { --x: calc(144px + var(--ew) + 8px); }
  .rw-more, .rw-extra, .rw-slot-boost { width: 48px; height: 48px; }
  .rw-extra, .rw-slot-boost { --y: calc(var(--my) + 56px); }
  .rw-sec {
    --x: calc(var(--mx) + 56px + (var(--c, 0) + var(--c0, 0)) * 56px); --y: calc(var(--my) + var(--r, 0) * 56px);
  }
}
/* Short screens (300 px high or less: Chrome with its bars showing, 748x285 and 690x280 on the owner's
   phone). The right column cannot hold GAS, EXIT, MORE, BOOST and pause above each other, so:
   pedals and FIRE are 56 high in the bottom row; EXIT, HAND and the LOCK rect (SWAP, EXTRA) the row above;
   MORE above EXIT with the fan in two rows of 48 cells left of it (rows at y H-184 and H-240); BOOST (and the
   GARAGE and TALK offers) take a fourth column beside the LOCK rect, 48 wide, so it stays clear of the
   keep-out rect (x 64 percent) down to 690 wide. Checked with no side inset (the browser keeps the cut-out). */
@media (max-height: 300px) {
  /* the steering slot is 120 (wheel 116, arrow pads 56, stick 112); SIREN 8 px beside it */
  .rw-touch { --pw: 56px; --ph: 56px; --fw: 56px; --mx: 8px; --my: 136px; --slot: 120px; --wsize: 116px; --sbtn: 56px; --sx: 144px; --sy: 48px; }
  .rw-stick { width: 112px; height: 112px; }
  .rw-stick .rw-knob { margin: -23px 0 0 -23px; width: 46px; height: 46px; }
  .rw-brake, .rw-slot-run { --x: calc(8px + var(--pw) + 8px); }
  .rw-exit, .rw-enter, .rw-mode-tank .rw-exit { --x: 8px; --y: 72px; }
  .rw-slot-hand, .rw-slot-bomb { --hand-x: 72px; --y: 72px; }
  .rw-dbfire, .rw-slot-gun, .rw-slot-cannon { --x: 136px; }
  .rw-lock, .rw-chipbtn, .rw-slot-alock, .rw-slot-tlock, .rw-slot-extra, .rw-slot-cswap { --x: 136px; --y: 72px; }
  .rw-slot-msl, .rw-slot-coax { --x: 200px; --y: 8px; width: 48px; height: 48px; }
  .rw-more, .rw-extra, .rw-slot-boost { width: 48px; height: 48px; }
  .rw-extra, .rw-slot-boost { --x: 200px; --y: 72px; }
  .rw-sec { --x: calc(var(--mx) + 56px + (var(--c, 0) + var(--c0, 0)) * 56px); --y: calc(var(--my) + var(--r, 0) * 56px); }
  /* left-handed: the top left holds the minimap, speed and street label, so MORE and its fan stay at the
     top right (the rest of the cluster mirrors) */
  .rw-lefty .rw-more, .rw-lefty .rw-sec { left: auto; right: calc(var(--rw-sr) + var(--x)); }
  .rw-lefty .rw-sec { --dir: 1; }
  /* left-handed in a service vehicle the SWAP cell above SIREN would sit under that fan: SWAP waits */
  .rw-lefty.rw-extra-on .rw-slot-cswap { display: none; }
}

/* HORN in a car or boat (Tier 2, one tap): the SIREN rect beside the steering slot, mirrored with the
   slot. In a service vehicle SIREN holds it, so HORN steps one column further toward the center. 8 px
   more keeps it off the drawn wheel. */
.rw-btn.rw-slot-horn { right: auto; left: calc(var(--rw-sl) + var(--sx) + var(--hvx, 8px)); width: var(--ew); height: var(--ew); bottom: calc(var(--rw-sb) + var(--sy)); }
.rw-lefty .rw-btn.rw-slot-horn { left: auto; right: calc(var(--rw-sr) + var(--sx) + var(--hvx, 8px)); }
.rw-extra-on { --hvx: 72px; }
/* VIEW in a car or boat (owner 2026-12-23): it was the rect above HORN, right beside the steering wheel,
   and a thumb coming back to the wheel landed on it. D's place for it: under the photo button, where it
   makes an arc with the photo and glitch-mark buttons (left and top as theirs, feedback.js and
   photomode.js), 37 px above the drawn wheel's rim on a 412 px tall screen. */
.rw-btn.rw-slot-view { right: auto; bottom: auto; left: calc(var(--rw-sl) + 126px); top: calc(var(--rw-st) + 189px); width: 48px; height: 48px; }
/* Where that spot is taken, VIEW goes to the pedal side, beside MORE and a row above HAND, and the fan
   opens one column further out (--c0): left-handed (BOOST, MORE and the fan stand under the photo button
   there) and on screens up to 380 px tall (the wheel reaches up to the photo button). */
.rw-slot-view { --x: calc(var(--mx) + var(--vdx, 64px)); --y: calc(var(--my) + var(--vdy, 0px)); }
.rw-lefty .rw-btn.rw-slot-view { top: auto; right: auto; left: calc(var(--rw-sl) + var(--x)); bottom: calc(var(--rw-sb) + var(--y)); }
.rw-lefty.rw-mode-car, .rw-lefty.rw-mode-boat { --c0: 1; }
@media (max-height: 380px) {
  .rw-touch { --vdy: 14px; }
  .rw-btn.rw-slot-view { top: auto; left: auto; right: calc(var(--rw-sr) + var(--x)); bottom: calc(var(--rw-sb) + var(--y)); }
  /* left-handed there the photo button and the radio line fill the pedal side too: VIEW keeps its old
     rect above HORN (the one case still beside the wheel) */
  .rw-lefty .rw-btn.rw-slot-view { left: auto; right: calc(var(--rw-sr) + var(--sx) + var(--hvx, 8px)); bottom: calc(var(--rw-sb) + var(--sy) + 64px); }
  .rw-mode-car, .rw-mode-boat { --c0: 1; }
  .rw-lefty.rw-mode-car, .rw-lefty.rw-mode-boat { --c0: 0; }
}
@media (max-height: 380px) and (max-width: 779px) { .rw-touch { --vdx: 56px; --vdy: 10px; } }
@media (max-height: 300px) { .rw-touch { --vdx: 56px; --vdy: 10px; } }

/* Button opacity (Settings > Controls): untouched faces and the steering widget; a held button shows in full. */
.rw-touch .rw-btn:not(.rw-down) .rw-face, .rw-touch .rw-wheel-rot, .rw-touch .rw-stick, .rw-touch .rw-pad { filter: opacity(var(--rw-ctl-op, 1)); }

/* EXIT and the HAND slot above the pedals keep 12 screen px from them, and HAND 12 px from EXIT, at every
   size and HUD zoom (the touch lab, QA: 7 to 11 px, so a thumb slipping off GAS could land on EXIT).
   12px / --rw-hk is 12 screen px inside the zoomed touch layer. */
.rw-touch .rw-exit, .rw-touch .rw-enter, .rw-touch.rw-mode-tank .rw-exit, .rw-touch .rw-slot-hand, .rw-touch .rw-slot-bomb {
  --y: calc(8px + var(--ph) + 12px / var(--rw-hk, 1));
}
.rw-touch .rw-slot-hand, .rw-touch .rw-slot-bomb { --x: max(var(--hand-x, 0px), calc(8px + var(--ew) + 12px / var(--rw-hk, 1))); }

/* weapon wheel: hold SWAP, drag, lift. A 216 px ring placed at the SWAP
   button by touch.js (kept off FIRE and pause). Never takes touches. */
.rw-ww {
  position: absolute; left: 0; top: 0; width: 216px; height: 216px; z-index: 30;
  pointer-events: none; visibility: hidden; opacity: 0;
  transition: opacity 0.1s ease-out, visibility 0s linear 0.1s;
}
.rw-ww.rw-ww-open { visibility: visible; opacity: 1; transition-delay: 0s; }
.rw-ww-disc {
  position: absolute; inset: 0; border-radius: 50%;
  background: radial-gradient(circle, rgba(8, 11, 16, 0.96) 0 24px, rgba(14, 18, 25, 0.9) 25px);
  border: 1.5px solid rgba(255, 255, 255, 0.22); box-shadow: 0 6px 22px rgba(0, 0, 0, 0.5);
}
.rw-ww-cancel .rw-ww-disc { border-color: rgba(226, 70, 48, 0.8); opacity: 0.7; }
.rw-ww-slice {
  position: absolute; width: 54px; height: 50px; margin: -25px 0 0 -27px; border-radius: 14px;
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px;
  color: var(--rw-text); border: 2px solid transparent;
  font: 700 9px/1 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; letter-spacing: 0.04em;
}
.rw-ww-slice svg { width: 24px; height: 24px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.rw-ww-slice.rw-cur { border-color: rgba(255, 255, 255, 0.28); }
.rw-ww-slice.rw-sel { background: var(--rw-accent); border-color: rgba(255, 228, 205, 0.9); transform: scale(1.14); box-shadow: 0 0 0 3px rgba(242, 141, 85, 0.4); }
.rw-ww-label {
  position: absolute; left: 50%; top: 50%; width: 84px; transform: translate(-50%, -50%);
  text-align: center; font: 700 11px/1.15 system-ui, -apple-system, "Segoe UI", Roboto, sans-serif; color: var(--rw-text);
}
.rw-ww-cancel .rw-ww-label { color: #ff9c86; }
/* view ring (hold VIEW): the same ring; its slices carry whole words (COCKPIT), so they are a little wider. */
/* The ring opens under the photo button now: what the HUD draws there steps aside while it is open. */
.rw-touch.rw-vw-on ~ .rw-hud .rw-snapcam, .rw-touch.rw-vw-on ~ .rw-hud .rw-radiocap, .rw-touch.rw-vw-on .rw-mark { visibility: hidden; }
.rw-vw .rw-ww-slice { width: 60px; margin-left: -30px; font-size: 8.5px; }

/* combat: FIRE takes the GAS rect on foot, LOCK and the reload chip share the LOCK rect */
.rw-btn.rw-fire { --x: 8px; --y: 8px; width: var(--pw); height: var(--ph); border-radius: 16px; font-size: 11px; }
.rw-btn.rw-fire .rw-face, .rw-btn.rw-dbfire .rw-face {
  background: rgba(196, 48, 34, 0.24); border: 1px solid rgba(255, 130, 105, 0.75);
}
.rw-btn.rw-fire svg { width: 28px; height: 28px; }
.rw-btn.rw-dbfire { font-size: 11px; }
.rw-btn.rw-dbfire svg { width: 26px; height: 26px; }
.rw-btn.rw-fire.rw-down .rw-face, .rw-btn.rw-dbfire.rw-down .rw-face { background: rgba(226, 70, 48, 0.85); border-color: rgba(255, 228, 205, 0.9); box-shadow: 0 0 14px rgba(255, 110, 80, 0.45); }
.rw-fire-mag { position: absolute; right: 10%; top: 8%; font: 800 11px/1 system-ui, sans-serif; color: #ffe2cc; font-variant-numeric: tabular-nums; }
.rw-dbfire .rw-fire-mag { right: 14%; top: 12%; }
.rw-lock.rw-on .rw-face { background: rgba(226, 70, 48, 0.82); border-color: rgba(255, 228, 205, 0.9); opacity: 1; box-shadow: 0 0 14px rgba(255, 110, 80, 0.45); }
/* ammo panel: HUD Full only, under the score; a display (reload is RELOAD in the fan or the chip) */
.rw-btn.rw-ammo { right: calc(var(--rw-sr) + 64px); top: calc(var(--rw-st) + 60px); width: 160px; height: 40px; border-radius: 6px; pointer-events: none; }
.rw-ammo .rw-face {
  flex-direction: row; justify-content: flex-start; gap: 6px; padding: 0 8px; border-radius: 8px;
  background: rgba(10, 14, 20, 0.66); border: 0; box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.1);
}
.rw-touch:not(.rw-full) .rw-ammo { display: none; }
.rw-ammo-icon svg { width: 20px; height: 20px; display: block; }
.rw-ammo-txt { display: flex; align-items: baseline; gap: 1px; }
.rw-ammo-n { font-size: 18px; font-weight: 800; color: #fff; font-variant-numeric: tabular-nums; }
.rw-ammo-of { font-size: 11px; color: #fff; }
.rw-ammo-name { margin-left: auto; font-style: normal; font-size: 10px; color: #fff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 62px; }
.rw-ammo-bar { position: absolute; left: 8px; right: 8px; bottom: 3px; height: 3px; border-radius: 2px; background: rgba(255, 255, 255, 0.25); display: none; overflow: hidden; }
.rw-ammo-bar i { display: block; height: 100%; background: var(--rw-accent); transform-origin: left; transform: scaleX(0); }
.rw-ammo.rw-reloading .rw-ammo-bar { display: block; }
.rw-ammo.rw-reloading .rw-ammo-n { color: var(--rw-dim); }
.rw-ammo.rw-empty .rw-ammo-n { color: #ff9c86; }
.rw-nocombat .rw-cmb, .rw-nodrive .rw-dbfire,
.rw-nodrive.rw-mode-car .rw-ammo, .rw-nodrive.rw-mode-boat .rw-ammo { display: none; }

.rw-btn.rw-pause { right: calc(var(--rw-sr) + 8px); top: calc(var(--rw-st) + 8px); width: 48px; height: 48px; }

/* left-handed: steering slot and the button cluster mirror to the other side;
   minimap, speed, score, stars and pause stay (docs/REVAMP.md 6.5) */
.rw-lefty .rw-look { left: 0; right: 40%; }
.rw-lefty .rw-stickzone { left: auto; right: 0; }
.rw-lefty .rw-wheel { left: auto; right: calc(var(--rw-sr) + 16px + (var(--slot) - var(--wsize)) / 2); }
.rw-lefty .rw-tiltbar { left: auto; right: calc(var(--rw-sr) + 16px + (var(--slot) - 120px) / 2); }
.rw-lefty .rw-sright { left: auto; right: calc(var(--rw-sr) + 16px); }
.rw-lefty .rw-sleft { left: auto; right: calc(var(--rw-sr) + 16px + var(--sbtn) + 8px); }

@media (prefers-reduced-motion: reduce) {
  .rw-hot .rw-badge.rw-on { animation: none !important; background: #ff3b30; }
  .rw-face, .rw-sec, .rw-ww, .rw-wheel, .rw-wheel-rot, .rw-pad, .rw-stick, .rw-minimap, .rw-tl { transition: none !important; }
}
html[data-rw-calm="on"] .rw-face, html[data-rw-calm="on"] .rw-sec, html[data-rw-calm="on"] .rw-ww, html[data-rw-calm="on"] .rw-wheel,
html[data-rw-calm="on"] .rw-pad, html[data-rw-calm="on"] .rw-stick, html[data-rw-calm="on"] .rw-wheel-rot, html[data-rw-calm="on"] .rw-minimap,
html[data-rw-calm="on"] .rw-tl { transition: none !important; }
html[data-rw-calm="on"] .rw-badge, html[data-rw-calm="on"] .rw-hot, html[data-rw-calm="on"] [class*="rw-siren"], html[data-rw-calm="on"] [class*="rw-pulse"],
html[data-rw-calm="on"] [class*="rw-hplow"], html[data-rw-calm="on"] .rw-a-detonate .rw-face { animation: none !important; }
@media (prefers-reduced-motion: reduce) {
  .rw-a-detonate .rw-face { animation: none; }
}

/* ---------- HUD (docs/REVAMP.md 6.5) ---------- */
/* Every HUD text sits on its own dark pill: white on rgba(0,0,0,0.6) is at least 4.8 to 1 over any sky. */
.rw-hud { z-index: 21; pointer-events: none; --map: 84px; --map-big: 170px; --mapw: var(--map); --spw: 88px; }
.rw-hud.rw-mapbig { --mapw: var(--map-big); }
.rw-hud .rw-tl { position: absolute; left: calc(var(--rw-sl) + 8px); top: calc(var(--rw-st) + 8px); width: var(--mapw); transition: width 0.16s ease; }
.rw-minimap {
  display: block; width: 100%; aspect-ratio: 1; height: auto; border-radius: 50%; cursor: pointer;
  pointer-events: auto; touch-action: none;
  background: rgba(24, 18, 15, 0.7); border: 1.5px solid var(--rw-accent);
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.25), 0 2px 10px rgba(0, 0, 0, 0.4);
}
.rw-minimap:focus-visible { outline: 3px solid #fff; outline-offset: 3px; }
.rw-pill {
  background: rgba(12, 8, 24, 0.62); color: #fff; border-radius: 6px;
  box-shadow: inset 0 0 0 1px rgba(255, 255, 255, 0.09);
  font-variant-numeric: tabular-nums; white-space: nowrap;
}
/* speed: always 8 px right of the minimap (also when it is grown); a craft only */
.rw-speedbox {
  position: absolute; left: calc(var(--rw-sl) + 16px + var(--mapw)); top: calc(var(--rw-st) + 8px);
  width: 88px; height: 44px; padding: 3px 6px 0; text-align: center; overflow: hidden;
}
.rw-speedbox.rw-none, .rw-prompt.rw-none { display: none; }
.rw-speed { font-size: 28px; font-weight: 600; line-height: 34px; height: 34px; }
.rw-speed small { font-size: 11px; font-weight: 700; margin-left: 3px; letter-spacing: 0.06em; }
.rw-vehbar { position: absolute; left: 6px; right: 6px; bottom: 4px; width: auto; height: 4px; }
.rw-hpmeter {
  position: absolute; left: calc(var(--rw-sl) + 16px + var(--mapw)); top: calc(var(--rw-st) + 56px);
  width: 88px; height: 12px; border-radius: 6px; overflow: hidden;
  background: rgba(0, 0, 0, 0.6); border: 1px solid rgba(255, 255, 255, 0.4);
}
.rw-hpmeter.rw-none { display: none; }
.rw-hpfill { position: absolute; inset: 0; transform-origin: left; background: hsl(120, 70%, 48%); transition: transform 0.15s linear; }
.rw-hpmeter.rw-low { animation: rw-hplow 0.9s ease-in-out infinite; }
@keyframes rw-hplow { 50% { border-color: #e2503a; } }
.rw-hptext {
  position: absolute; inset: 0; display: flex; align-items: center; justify-content: center;
  font-size: 9px; font-weight: 800; letter-spacing: 0.06em; font-variant-numeric: tabular-nums; color: #fff;
  text-shadow: 0 1px 2px #000;
}
/* Speed lines (boost, and a car's own from 30 mph: core/speedsense.js): streaks toward the screen
   edges. Three sheets of differently spaced streaks take turns (90 ms each, opacity only: nothing is
   repainted), so the lines flicker past instead of standing still like a sunburst (owner on 0.58.92:
   "going at full speed feels like you're going slow"; the one still sheet at up to 0.6 could not be
   seen at 77 mph). The turns run only while the lines show (rw-on). */
.rw-speedlines {
  position: absolute; inset: 0; opacity: 0; transition: opacity 0.2s linear; pointer-events: none;
  -webkit-mask-image: radial-gradient(ellipse at 50% 54%, transparent 46%, #000 90%);
  mask-image: radial-gradient(ellipse at 50% 54%, transparent 46%, #000 90%);
}
.rw-speedlines i { position: absolute; inset: 0; opacity: 0; animation: rw-streak 0.27s steps(1) infinite; animation-play-state: paused; }
.rw-speedlines i:nth-child(1) { background: repeating-conic-gradient(from 0deg at 50% 54%, rgba(255, 255, 255, 0) 0deg 2.6deg, rgba(255, 255, 255, 0.8) 2.8deg 3.05deg, rgba(255, 255, 255, 0) 3.25deg 7.5deg, rgba(255, 255, 255, 0.5) 7.7deg 7.85deg, rgba(255, 255, 255, 0) 8.05deg 11deg); }
.rw-speedlines i:nth-child(2) { animation-delay: -0.09s; background: repeating-conic-gradient(from 4.3deg at 50% 54%, rgba(255, 255, 255, 0) 0deg 3.4deg, rgba(255, 255, 255, 0.75) 3.6deg 3.8deg, rgba(255, 255, 255, 0) 4deg 9.2deg, rgba(255, 255, 255, 0.55) 9.4deg 9.6deg, rgba(255, 255, 255, 0) 9.8deg 13deg); }
.rw-speedlines i:nth-child(3) { animation-delay: -0.18s; background: repeating-conic-gradient(from 8.1deg at 50% 54%, rgba(255, 255, 255, 0) 0deg 1.9deg, rgba(255, 255, 255, 0.6) 2.1deg 2.25deg, rgba(255, 255, 255, 0) 2.45deg 6.1deg, rgba(255, 255, 255, 0.8) 6.3deg 6.55deg, rgba(255, 255, 255, 0) 6.75deg 9deg); }
.rw-speedlines.rw-on i { animation-play-state: running; }
@keyframes rw-streak { 0% { opacity: 1; } 33.4%, 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .rw-speedlines { display: none; } }
/* boost meter: under the speed (health and clock slots push it down) */
.rw-boostbar {
  position: absolute; left: calc(var(--rw-sl) + 16px + var(--mapw)); top: calc(var(--rw-st) + 56px);
  width: 88px; height: 6px; border-radius: 3px; overflow: hidden; background: rgba(0, 0, 0, 0.6);
}
.rw-boostbar.rw-hp { top: calc(var(--rw-st) + 72px); }
.rw-full .rw-boostbar { top: calc(var(--rw-st) + 91px); }
.rw-boostbar.rw-none { display: none; }
.rw-boostfill { position: absolute; inset: 0; transform-origin: left; background: #ffa63c; transition: transform 0.1s linear; }
.rw-boostbar.rw-on .rw-boostfill { background: #fff0b0; }
.rw-boostbar.rw-spent .rw-boostfill { background: #e2503a; }
/* clock: Full only, under the health slot */
.rw-clock {
  display: none; position: absolute; left: calc(var(--rw-sl) + 16px + var(--mapw)); top: calc(var(--rw-st) + 72px);
  width: 88px; height: 16px; font-size: 12px; line-height: 16px; text-align: center;
}
.rw-full .rw-clock { display: block; }

/* top center stack (docs/REVAMP.md 6.12): 335 by 92 (300 by 92 at 780x360), centered, top at 8.
   Status row (stars, objective cell), then two one-line message rows at y 32 and 64 of the box.
   Rows never move: an empty row stays empty. */
.rw-stack {
  position: absolute; left: 50%; top: calc(var(--rw-st) + 8px); width: 335px; height: 92px; margin-left: -167.5px;
  pointer-events: none;
}
/* stars: centered, only while wanted; the cooldown bar sits right under */
.rw-wanted {
  position: absolute; left: 50%; top: 0; width: 150px; height: 24px; margin-left: -75px;
  display: flex; align-items: center; justify-content: center;
}
/* objective arrow and distance: beside the stars, right end of the status row */
.rw-objcell {
  position: absolute; right: 0; top: 0; width: 84px; height: 24px; padding: 0 6px; gap: 4px;
  display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 800; overflow: hidden;
}
.rw-objcell.rw-none { display: none; }
.rw-objarrow { display: block; width: 16px; height: 16px; flex: 0 0 16px; will-change: transform; }
.rw-objarrow svg { display: block; width: 16px; height: 16px; }
.rw-objdist { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-wanted.rw-none { display: none; }
.rw-stars { display: flex; gap: 4px; }
.rw-badge {
  width: 16px; height: 16px; background: rgba(246, 239, 230, 0.3);
  clip-path: polygon(50% 0, 62% 35%, 98% 36%, 69% 57%, 80% 92%, 50% 71%, 20% 92%, 31% 57%, 2% 36%, 38% 35%);
}
.rw-badge.rw-on { background: #ffd24a; }
.rw-hot .rw-badge.rw-on { animation: rw-siren 0.6s steps(1, end) infinite; }
.rw-hot .rw-badge.rw-on:nth-child(even) { animation-delay: -0.3s; }
@keyframes rw-siren { 0% { background: #ff3b30; } 50% { background: #3a7bff; } }
.rw-cooling .rw-badge.rw-on { opacity: 0.8; }
.rw-cool { display: none; position: absolute; left: 0; top: 25px; width: 150px; height: 4px; border-radius: 2px; background: rgba(0, 0, 0, 0.6); overflow: hidden; }
.rw-cooling .rw-cool { display: block; }
.rw-coolfill { height: 100%; width: 100%; background: #6fd18b; transform-origin: left; transform: scaleX(0); }
.rw-busting .rw-cool { height: 6px; top: 25px; box-shadow: 0 0 0 1px rgba(255, 111, 97, 0.7); }
.rw-busting .rw-coolfill { background: #ff6f61; animation: rw-bustpulse 0.5s steps(1, end) infinite; }
@keyframes rw-bustpulse { 50% { background: #ffd24a; } }

/* score and combo: right aligned, left of the pause button */
/* The score block gives way to the top center stack when a camera cut-out margin pushes it inward
   (the side margins are equal, core rule: the larger cut-out margin on both sides, so the screen stays centered). 238 = 64 + 167.5 + 6.5. */
.rw-tr { position: absolute; right: calc(var(--rw-sr) + 64px); top: calc(var(--rw-st) + 8px); width: clamp(120px, calc(50vw / var(--rw-ht, 1) - var(--rw-sr) - 238px), 160px); }
.rw-money { height: 28px; padding: 0 8px; text-align: right; font-size: 17px; font-weight: 600; line-height: 28px; letter-spacing: 0.02em; }
/* the score is the currency (systems/wallet.js): the word POINTS, and smaller digits from a billion up */
.rw-score.rw-points::before { content: "POINTS"; float: left; font-size: 8px; font-weight: 700; letter-spacing: 0.08em; opacity: 0.8; }
.rw-score.rw-long { font-size: 13px; letter-spacing: 0; }
@media (max-height: 380px) and (max-width: 779px) { .rw-score.rw-long::before { display: none; } }
.rw-ww-slice.rw-lock svg, .rw-ww-slice.rw-lock span { opacity: 0.5; }
/* a padlock drawn in CSS at the slice corner: the shackle, then the body */
.rw-ww-slice.rw-lock::before { content: ""; position: absolute; right: 5px; top: 1px; width: 8px; height: 8px; box-sizing: border-box; border: 2px solid #ffc46b; border-bottom: 0; border-radius: 4px 4px 0 0; }
.rw-ww-slice.rw-lock::after { content: ""; position: absolute; right: 3px; top: 6px; width: 12px; height: 9px; border-radius: 2px; background: #ffc46b; }
.rw-ww-label { white-space: pre-line; }
.rw-ww-slice.rw-foot:not(.rw-lock) svg, .rw-ww-slice.rw-foot:not(.rw-lock) span { opacity: 0.6; }
.rw-ww-slice.rw-foot:not(.rw-lock) { border-style: dashed; border-color: rgba(255, 255, 255, 0.45); }
.rw-combo { height: 18px; padding: 0 8px; text-align: right; font-size: 12px; font-weight: 700; line-height: 18px; }
.rw-slowmo {
  position: absolute; inset: 0; pointer-events: none; opacity: 0; z-index: 3;
  background: radial-gradient(ellipse at center, rgba(40, 60, 90, 0) 28%, rgba(16, 24, 44, 0.78) 100%), rgba(110, 120, 140, 0.22);
}
.rw-bar { height: 4px; border-radius: 2px; background: rgba(255, 255, 255, 0.25); overflow: hidden; }
.rw-fill { height: 100%; width: 100%; border-radius: 2px; background: #6fd18b; }
.rw-bar.rw-low .rw-fill { background: #ff6a50; }
.rw-bar.rw-empty { display: none; }

/* message rows: one line in one pill of fixed height; nothing wraps, long text ends in an ellipsis */
.rw-msg {
  position: absolute; left: 0; right: 0; margin: 0 auto; width: fit-content; max-width: 100%; height: 28px; padding: 0 12px;
  font-size: 14px; font-weight: 700; line-height: 28px; text-align: center;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  border-left: 4px solid transparent; transition: opacity 0.3s;
}
.rw-toasts { display: contents; }
.rw-msg[hidden] { display: none; }
.rw-m1 { top: 32px; }
.rw-m2 { top: 64px; }
/* The full HUD on short screens: the always-open grid reaches up to about 92 px under the right half, so the
   two rows tighten (26 and 24 high, 2 apart) to end above it (hud-sweep 568x320: the second row sat on RESPAWN). */
@media (max-height: 380px) {
  .rw-touch.rw-full ~ .rw-hud .rw-m1 { top: 30px; height: 26px; line-height: 26px; }
  .rw-touch.rw-full ~ .rw-hud .rw-m2 { top: 58px; height: 24px; line-height: 24px; }
}
.rw-msg.rw-in { animation: rw-toast-in 0.2s ease-out; }
.rw-msg.rw-out { opacity: 0; }
.rw-k-police { border-left-color: #ff4a3a; }
.rw-k-score { border-left-color: #ffb43a; }
.rw-k-hint { border-left-color: #4a8bff; }
.rw-k-district { font-size: 15px; letter-spacing: 0.08em; text-transform: uppercase; }
@keyframes rw-toast-in { from { opacity: 0; transform: translateY(-8px); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .rw-msg.rw-in { animation: none; } }
/* with the minimap grown the speed readout reaches further right: keep long lines clear of it */
.rw-mapbig .rw-msg { max-width: calc(100vw - 2 * (var(--rw-sl) + 24px + var(--mapw) + var(--spw))); }

/* prompt strip: centered, under the keep-out rect */
.rw-prompt {
  position: absolute; left: 50%; bottom: calc(var(--rw-sb) + 8px); width: 300px; height: 28px; margin-left: -150px;
  font-size: 14px; font-weight: 700; line-height: 28px; text-align: center; overflow: hidden; text-overflow: ellipsis;
  border: 1px solid var(--rw-accent-soft);
}

/* ---------- combat HUD (combathud.js) ---------- */
.rw-chud { z-index: 15; pointer-events: none; }
.rw-chud > * { position: absolute; pointer-events: none; }
.rw-xhair { left: 0; top: 0; width: 60px; height: 60px; margin: -30px 0 0 -30px; display: none; will-change: transform; }
.rw-xhair.rw-on { display: block; }
.rw-xhair svg { position: absolute; inset: 0; width: 100%; height: 100%; overflow: visible; fill: none; stroke-linecap: round; }
.rw-x-ticks { stroke: #fff; stroke-width: 2.6; filter: drop-shadow(0 0 1.5px rgba(0, 0, 0, 0.9)); }
.rw-x-dot { fill: #fff; stroke: rgba(0, 0, 0, 0.6); stroke-width: 0.8; }
.rw-xhair.rw-hot .rw-x-ticks { stroke: #ff4a36; }
.rw-xhair.rw-hot .rw-x-dot { fill: #ff4a36; }
.rw-x-hit { stroke: #fff; stroke-width: 2.8; opacity: 0; }
.rw-xhair.rw-hit .rw-x-hit { opacity: 1; }
.rw-xhair.rw-hot.rw-hit .rw-x-hit { stroke: #ffd2a8; }
.rw-x-lock { stroke: #ff4a36; stroke-width: 2.2; opacity: 0; stroke-dasharray: 8 5; }
.rw-xhair.rw-locked .rw-x-lock { opacity: 1; }
.rw-xring { position: absolute; inset: 0; display: none; }
.rw-xring.rw-on { display: block; }
.rw-x-ringbg { stroke: rgba(0, 0, 0, 0.35); stroke-width: 3.5; }
.rw-x-ringarc { stroke: #ffd0b5; stroke-width: 3.5; stroke-dasharray: 100; stroke-dashoffset: 100; transform: rotate(-90deg); }
.rw-tgt { left: 0; top: 0; width: 40px; height: 40px; display: none; will-change: transform; }
.rw-tgt.rw-on { display: block; }
.rw-tgt i { position: absolute; width: 28%; height: 28%; border: 0 solid #ff6a50; filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.8)); }
.rw-tgt i:nth-child(1) { left: 0; top: 0; border-left-width: 3px; border-top-width: 3px; }
.rw-tgt i:nth-child(2) { right: 0; top: 0; border-right-width: 3px; border-top-width: 3px; }
.rw-tgt i:nth-child(3) { left: 0; bottom: 0; border-left-width: 3px; border-bottom-width: 3px; }
.rw-tgt i:nth-child(4) { right: 0; bottom: 0; border-right-width: 3px; border-bottom-width: 3px; }
.rw-tgt.rw-locked i { border-color: #ff2e1f; width: 36%; height: 36%; }
/* armed craft: nose pipper, seeker box (shrinks while locking), arrow */
.rw-pipper { left: 0; top: 0; width: 40px; height: 40px; margin: -20px 0 0 -20px; display: none; will-change: transform; }
.rw-pipper.rw-on { display: block; }
.rw-pipper svg { width: 100%; height: 100%; overflow: visible; fill: none; stroke: #bff5c8; stroke-width: 2; filter: drop-shadow(0 0 1.5px rgba(0, 0, 0, 0.9)); }
.rw-pipper .rw-pdot { fill: #bff5c8; }
.rw-seek { left: 0; top: 0; width: 60px; height: 60px; display: none; will-change: transform; }
.rw-seek.rw-on { display: block; }
.rw-seek i { position: absolute; width: 26%; height: 26%; border: 0 solid #ffd27a; filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.8)); }
.rw-seek i:nth-child(1) { left: 0; top: 0; border-left-width: 2px; border-top-width: 2px; }
.rw-seek i:nth-child(2) { right: 0; top: 0; border-right-width: 2px; border-top-width: 2px; }
.rw-seek i:nth-child(3) { left: 0; bottom: 0; border-left-width: 2px; border-bottom-width: 2px; }
.rw-seek i:nth-child(4) { right: 0; bottom: 0; border-right-width: 2px; border-bottom-width: 2px; }
.rw-seek b { position: absolute; left: 50%; top: 100%; transform: translate(-50%, 4px); font-size: 11px; font-weight: 800; color: #ff3b26; display: none; text-shadow: 0 1px 3px #000; }
.rw-seek.rw-locked i { border-color: #ff2e1f; border-width: 3px; }
.rw-seek.rw-locked b { display: block; }
.rw-sarrow { left: 50%; top: 50%; width: 0; height: 0; display: none; }
.rw-sarrow.rw-on { display: block; }
.rw-sarrow i {
  position: absolute; left: min(40vw, 42vh); top: -9px; width: 0; height: 0;
  border-left: 16px solid #ffd27a; border-top: 9px solid transparent; border-bottom: 9px solid transparent;
  filter: drop-shadow(0 0 3px rgba(0, 0, 0, 0.8));
}
.rw-notarget {
  left: 50%; top: 58%; transform: translateX(-50%); padding: 4px 10px; border-radius: 10px; display: none;
  font-size: 13px; font-weight: 700; background: var(--rw-panel); border: 1px solid var(--rw-panel-edge);
}
.rw-notarget.rw-on { display: block; }
.rw-chp {
  left: 50%; bottom: var(--rw-sb); width: 180px; margin-left: -90px; height: 7px; border-radius: 4px;
  background: rgba(0, 0, 0, 0.55); border: 1px solid rgba(246, 239, 230, 0.3); overflow: hidden;
  opacity: 0; transition: opacity 0.25s;
}
.rw-chp.rw-on { opacity: 1; }
.rw-chp i { display: block; height: 100%; background: #6fd18b; transform-origin: left; }
.rw-chp.rw-low i { background: #e2503a; }
.rw-dmg { left: 50%; top: 50%; width: 0; height: 0; opacity: 0; }
.rw-dmg i {
  position: absolute; left: -70px; top: calc(-1 * min(46vh, 40vw)); width: 140px; height: 26px;
  border-radius: 50% 50% 0 0 / 100% 100% 0 0; border-top: 6px solid rgba(255, 70, 40, 0.85);
  filter: drop-shadow(0 0 6px rgba(255, 60, 30, 0.8));
}
.rw-cfade { inset: 0; background: #0d0907; opacity: 0; display: none; }
.rw-cfade.rw-on { display: block; }
.rw-cfade-text {
  left: 0; right: 0; top: 40%; text-align: center; opacity: 0; transition: opacity 0.4s;
  font-size: 30px; font-weight: 800; letter-spacing: 0.14em; text-transform: uppercase; color: #ffe2cc;
  text-shadow: 0 2px 10px rgba(0, 0, 0, 0.9);
}
.rw-cfade-text.rw-on { opacity: 1; }

@media (max-height: 380px) {
  .rw-hud { --map: 72px; --map-big: 140px; --spw: 80px; }
  .rw-speedbox, .rw-hpmeter, .rw-clock { width: 80px; }
  .rw-speedbox { height: 40px; padding-top: 2px; }
  .rw-speed { font-size: 28px; line-height: 32px; height: 32px; }
  .rw-hpmeter { top: calc(var(--rw-st) + 52px); }
  .rw-boostbar { width: 80px; top: calc(var(--rw-st) + 52px); }
  .rw-boostbar.rw-hp { top: calc(var(--rw-st) + 68px); }
  .rw-full .rw-boostbar { top: calc(var(--rw-st) + 85px); }
  .rw-clock { top: calc(var(--rw-st) + 68px); }
  .rw-tr { width: clamp(120px, calc(50vw / var(--rw-ht, 1) - var(--rw-sr) - 221px), 152px); }
  .rw-money { height: 26px; line-height: 26px; }
  .rw-stack { width: 300px; margin-left: -150px; }
  .rw-objcell { width: 67px; padding: 0 4px; gap: 3px; font-size: 11px; }
  .rw-btn.rw-ammo { width: 152px; height: 24px; top: calc(var(--rw-st) + 56px); }
  .rw-ammo-name, .rw-ammo-bar { display: none; }
  .rw-ammo-n { font-size: 14px; }
}
@media (max-height: 380px) and (max-width: 779px) {
  .rw-prompt { width: 240px; margin-left: -120px; }
  .rw-tr { width: 120px; }
}
/* Narrow short screens (568x320, 667x375; QA report 2026-12-09): a centered 300 px stack ran under the
   score, so the objective distance hid behind the points. The stack now fits between the speed readout
   (left edge + 176) and the score column (right edge - 192): centered when there is room, else pushed
   left, and never wider than the gap. Its stars go to the left end so the objective cell fits beside them. */
@media (min-height: 301px) and (max-height: 380px) and (max-width: 779px) {
  .rw-stack {
    --sw: min(300px, calc(100vw - var(--rw-sl) - var(--rw-sr) - 368px));
    width: var(--sw); margin-left: 0;
    left: max(calc(var(--rw-sl) + 176px), min(calc(50vw - var(--sw) / 2), calc(100vw - var(--rw-sr) - 192px - var(--sw))));
  }
  .rw-wanted { left: 0; margin-left: 0; width: 124px; }
  .rw-cool { width: 124px; }
  .rw-msg { font-size: 13px; padding: 0 8px; }
  /* The prompt strip (tutorial lines, "Tap ENTER") sat over FIRE at 568 wide: it now fits the gap
     between the steering wheel (edge + 162) and FIRE (other edge - 208), centered in it. Left-handed
     mirrors the gap. */
  .rw-prompt {
    --pg: calc(100vw - var(--rw-sl) - var(--rw-sr) - 370px);
    --pw: min(240px, var(--pg));
    width: var(--pw); margin-left: 0; font-size: 13px;
    left: calc(var(--rw-sl) + 162px + (var(--pg) - var(--pw)) / 2);
  }
  .rw-touch.rw-lefty ~ .rw-hud .rw-prompt { left: calc(var(--rw-sl) + 208px + (var(--pg) - var(--pw)) / 2); }
}
/* Short screens (300 px high or less): the stack ends 8 px left of the fan's third column (V - 232), the
   stars move to the left end of the status row so the objective cell fits beside them; the score is 24
   high; the combo line and the Full mode ammo panel are dropped (the score toast and FIRE's count carry them). */
@media (max-height: 300px) {
  .rw-stack { width: min(300px, calc(100vw - 464px)); margin-left: calc(min(300px, calc(100vw - 464px)) / -2); }
  .rw-wanted { left: 0; margin-left: 0; }
  .rw-money { height: 24px; line-height: 24px; font-size: 16px; }
  .rw-combo, .rw-btn.rw-ammo { display: none !important; }
  /* the prompt strip: 20 high under the keep-out rect (it ends at 90 percent of the height), 190 wide */
  .rw-prompt { width: 190px; margin-left: -95px; height: 20px; line-height: 18px; font-size: 12px; }
  /* the stack is about 232 px wide at 700x278: 13 px type and a slimmer pad keep a 30 character line whole */
  .rw-msg { font-size: 13px; padding: 0 8px; }
}

/* HUD size (0.49.0, core/hudsize.js, Settings > HUD size). touch.setHudSize sets --rw-hk (controls) and
   --rw-ht (HUD pills) on <html>. Each placed piece is zoomed, which scales its size and its offset from the
   edge it is anchored to together, so every layout rule above keeps working at each size (Large is the
   layout from before). The safe-area insets are divided back out so nothing slides into a cut-out. */
.rw-touch .rw-btn, .rw-touch .rw-pad, .rw-touch .rw-stick, .rw-touch .rw-mark {
  zoom: var(--rw-hk, 1);
  --rw-sl: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) / var(--rw-hk, 1));
  --rw-sr: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) / var(--rw-hk, 1));
  --rw-st: calc(max(env(safe-area-inset-top, 0px), var(--rw-test-st, 0px)) / var(--rw-hk, 1));
  --rw-sb: calc(max(env(safe-area-inset-bottom, 0px), var(--rw-test-sb, 0px)) / var(--rw-hk, 1));
}
.rw-touch .rw-btn.rw-ammo, .rw-hud .rw-tl, .rw-hud .rw-speedbox, .rw-hud .rw-hpmeter, .rw-hud .rw-boostbar, .rw-hud .rw-clock,
.rw-hud .rw-tr, .rw-hud .rw-stack, .rw-hud .rw-prompt, .rw-hud .rw-street, .rw-hud .rw-snapcam, .rw-hud .rw-hl,
.rw-story-skip, .rw-story-result.rw-story-mini {
  zoom: var(--rw-ht, 1);
  --rw-sl: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) / var(--rw-ht, 1));
  --rw-sr: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) / var(--rw-ht, 1));
  --rw-st: calc(max(env(safe-area-inset-top, 0px), var(--rw-test-st, 0px)) / var(--rw-ht, 1));
  --rw-sb: calc(max(env(safe-area-inset-bottom, 0px), var(--rw-test-sb, 0px)) / var(--rw-ht, 1));
}
/* Text floors (0.50.1, core/hudsize.js MIN_LABEL_PX, MIN_TEXT_PX): button labels and the counts on them
   never draw under 10 px, the HUD's small text (street, distance left, mph, combo, clock) never under 11 px,
   whatever the zoom. A lighter, tighter cap at the smaller sizes. */
.rw-touch .rw-btn .rw-face > span { font-size: max(1em, calc(10px / var(--rw-hk, 1))); }
.rw-touch .rw-btn:not(.rw-a-detonate) .rw-pip { font-size: max(10px, calc(10px / var(--rw-hk, 1))); }
.rw-touch .rw-btn .rw-fire-mag { font-size: max(11px, calc(10px / var(--rw-hk, 1))); }
.rw-hud .rw-street, .rw-hud .rw-navrem, .rw-hud .rw-speed small { font-size: max(11px, calc(11px / var(--rw-ht, 1))); }
.rw-hud .rw-combo, .rw-hud .rw-clock, .rw-hud .rw-objcell { font-size: max(12px, calc(11px / var(--rw-ht, 1))); }
@media (max-height: 380px) { .rw-hud .rw-objcell { font-size: max(11px, calc(11px / var(--rw-ht, 1))); } }
.rw-hud .rw-hptext { font-size: max(10px, calc(10px / var(--rw-ht, 1))); }
html[data-rw-hud-size="small"] .rw-touch .rw-btn .rw-face > span,
html[data-rw-hud-size="medium"] .rw-touch .rw-btn .rw-face > span { letter-spacing: 0.06em; font-weight: 600; }
/* the fan cells are the narrowest faces (40 to 43 px): their 10 px labels (RESPAWN, RELOAD) set tight */
html[data-rw-hud-size="small"] .rw-touch .rw-sec .rw-face > span,
html[data-rw-hud-size="medium"] .rw-touch .rw-sec .rw-face > span { letter-spacing: 0; }
/* Thinner glass: no drop shadow under idle faces, the fan cells as light as the rest. */
html[data-rw-hud-size="small"] .rw-face, html[data-rw-hud-size="medium"] .rw-face { box-shadow: none; }
html[data-rw-hud-size="small"] .rw-sec .rw-face, html[data-rw-hud-size="medium"] .rw-sec .rw-face { background: rgba(16, 9, 32, 0.5); }
html[data-rw-hud-size="small"] .rw-w-rim { stroke-width: 10; }
html[data-rw-hud-size="small"] .rw-w-spoke { stroke-width: 7; }
html[data-rw-hud-size="small"] .rw-story-skip, html[data-rw-hud-size="medium"] .rw-story-skip { background: rgba(16, 9, 32, 0.56); border-color: rgba(246, 239, 230, 0.28); }
/* The drawn steering wheel (its own scale, --rw-hw) shrinks about the steering slot's center, where the
   drag reads its rotation (touch.js), not toward the corner. At 1 this is the rule at the top of the sheet. */
.rw-touch .rw-wheel {
  zoom: var(--rw-hw, 1);
  left: calc((max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) + 16px + var(--slot) / 2) / var(--rw-hw, 1) - var(--wsize) / 2);
  bottom: calc((max(env(safe-area-inset-bottom, 0px), var(--rw-test-sb, 0px)) + var(--sgap) + var(--slot) / 2) / var(--rw-hw, 1) - var(--wsize) / 2);
}
.rw-touch.rw-lefty .rw-wheel { left: auto; right: calc((max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px), var(--rw-test-sl, 0px), var(--rw-test-sr, 0px)) + 16px + var(--slot) / 2) / var(--rw-hw, 1) - var(--wsize) / 2); }
/* Smaller sizes: every button's hit box reaches past its face so the smallest (48 px cells) stay 48 px or
   more to the finger (core/hudsize.js MIN_TARGET_PX): 4 px at Medium (44 face, 51 hit), 5 px at Small
   (40 face, 49 hit). Neighbors sit 8 apart, so the margins meet in the gap at most. */
html[data-rw-hud-size="small"] .rw-touch .rw-btn:not(.rw-pedal):not(.rw-tiltbar):not(.rw-ammo)::before,
html[data-rw-hud-size="medium"] .rw-touch .rw-btn:not(.rw-pedal):not(.rw-tiltbar):not(.rw-ammo)::before { content: ""; position: absolute; inset: -4px; border-radius: inherit; }
html[data-rw-hud-size="small"] .rw-touch .rw-btn:not(.rw-pedal):not(.rw-tiltbar):not(.rw-ammo)::before { inset: -5px; }
/* The pedals keep a comfortable target at every size: their hit box reaches a little past the drawn face
   (into the margins and the gap between them, never over a neighbor). */
.rw-touch .rw-pedal::before { content: ""; position: absolute; inset: -8px -4px; }

/* Accessibility (0.13.0, core/access.js): data attributes on <html>. Larger HUD text uses --rw-text-scale; high
   contrast adds white outlines (outline, so no box moves); both are off by default and change no layout. */
html[data-rw-text="large"] .rw-msg, html[data-rw-text="large"] .rw-prompt { font-size: calc(14px * var(--rw-text-scale, 1)); }
html[data-rw-text="large"] .rw-nav { font-size: calc(13px * var(--rw-text-scale, 1)); }
html[data-rw-text="large"] .rw-street, html[data-rw-text="large"] .rw-navrem { font-size: calc(11px * var(--rw-text-scale, 1)); }
html[data-rw-text="large"] .rw-speed { font-size: calc(28px * var(--rw-text-scale, 1)); }
html[data-rw-text="large"] .rw-money { font-size: calc(17px * var(--rw-text-scale, 1)); }
html[data-rw-text="large"] .rw-combo { font-size: calc(12px * var(--rw-text-scale, 1)); }
html[data-rw-contrast="high"] .rw-msg, html[data-rw-contrast="high"] .rw-prompt, html[data-rw-contrast="high"] .rw-nav,
html[data-rw-contrast="high"] .rw-street, html[data-rw-contrast="high"] .rw-speedbox, html[data-rw-contrast="high"] .rw-money,
html[data-rw-contrast="high"] .rw-hpmeter, html[data-rw-contrast="high"] .rw-clock, html[data-rw-contrast="high"] .rw-objcell {
  outline: 2px solid #fff; outline-offset: -2px; background-color: rgba(0, 0, 0, 0.82); color: #fff; text-shadow: 0 0 2px #000, 0 1px 3px #000;
}
html[data-rw-contrast="high"] .rw-btn { outline: 2px solid #fff; outline-offset: -2px; }
html[data-rw-contrast="high"] .rw-face { background-color: rgba(0, 0, 0, 0.72); border-color: #fff; opacity: 1; }
html[data-rw-contrast="high"] .rw-btn span { text-shadow: 0 0 2px #000, 0 1px 3px #000; }
`;

// Adds the style element once (safe to call many times).
export function injectStyles() {
  if (document.getElementById('rw-styles')) return;
  const el = document.createElement('style');
  el.id = 'rw-styles';
  el.textContent = CSS;
  document.head.appendChild(el);
}
