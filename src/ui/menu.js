import { formatDistance, formatMiles, formatClock12 } from '../core/units.js';
import { createPhoneCheck, createLabDrive, SOUNDS, SOUND_NOTES, DRIVE_SECONDS, SOUND_SECONDS } from './phonecheck.js';
import { fillAbout, fullResetAndReload } from './title.js';
// The pause menu (docs/REVAMP.md 6.4): four sections (Resume, Stats,
// Settings, Help), Settings in four groups, destructive actions on their own
// confirm screens, and a registry for screens other systems add.
// All text goes through textContent / DOM APIs, never innerHTML.
import { setHandlingMode, setHandlingPreset } from '../entities/vehicle.js';
import { PRESETS, PRESET_LABELS, VERDICTS, VERDICT_LABELS, validPreset, validVerdict } from '../core/handlingpreset.js';
import { volumeFromSettings } from '../audio/levels.js';
import { nextStation, stationInfo } from '../core/radio.js';
import { SECRET_DEFS, GARAGE_NAME } from '../world/secrets.js';
import { fillMapPicker, switchMap } from './mappicker.js';
import { mapName, pickerCurrent, canChooseMap } from '../core/travel.js';
import { isLaunchMap } from '../world/regions.js';
import { MAP_CHOICE_KEY } from '../world/maps.js';
// The loop's screens (docs/LOOP.md sections c, d, f): Records, Daily, Customize.
import { loopOf, medalCounts, boardRows, closestMedals, bestFlow, totalDistance, REGION_SLUGS, REGION_NAMES, wantedText } from '../core/records.js';
import { valueText, TEMPLATE_INFO, nextMedal, cap } from '../core/streetevents.js';
import { PAINTS, STORY_PAINTS, BRAND_PAINTS, SEASON_PAINTS, SEASON_BASE, FINISHES, WHEELS, TINTS, DECALS, lockText, lookFinish } from '../core/custom.js';
import { TEXT_SIZES } from '../core/access.js';
import { DEFAULT_HUD_SIZE } from '../core/hudsize.js';
import { VEHICLE_SPECS } from '../entities/vehicle.js';
import { ensureUiTokens, uiIcon, STORE_ICON } from './tokens.js';
import { storeRows, TOKENS } from '../core/uikit.js';
import { renderFeedback, createMarkButton } from './feedback.js';
import { ownedGuns, bonusOffered } from './offers.js';
import { menuPic } from './menupics.js';
import { giftSub, pic } from './giftscreen.js';
import { seasonSub } from './seasonscreen.js';
import { hubColumns } from '../core/menuhub.js';
import { videosOn } from '../systems/adctx.js';
import { nextGoal } from '../core/nextgoal.js';
import { carriedTap } from '../core/tapguard.js';
const GOAL = { owned: 0, of: 0, next: null, text: '' };

const STYLE_ID = 'rw-menu-style';
const CREDIT = 'Map data (c) OpenStreetMap contributors, ODbL';
const HEIGHT_CREDIT = 'Building heights and missing outlines: Miami-Dade County (public record); Overture Maps Foundation (USGS lidar, public domain; Microsoft ML Buildings, ODbL)';
const RECORD_CREDIT = 'Building types, years, roofs and shapes: Miami-Dade County property records and 3D building model (public records)';

const CSS = `
/* 0.16.1 redo: one token set (core/uikit.js, ui/tokens.js). Text 16 px or more, targets 48 px or more,
   an icon rail, glass cards, one accent (orange) for selected and primary. */
.rw-menu {
  --rw-accent: var(--ui-accent); --rw-accent-hi: var(--ui-accent-hi); --rw-accent-ink: var(--ui-accent-ink);
  --rw-accent-soft: var(--ui-accent-soft); --rw-accent-line: rgba(245,154,98,0.75);
  --rw-text: var(--ui-text); --rw-dim: var(--ui-dim);
  --rw-panel: var(--ui-bg); --rw-panel-edge: var(--ui-edge);
  --rw-fill: var(--ui-raise); --rw-fill-2: var(--ui-raise-2); --rw-fill-3: var(--ui-raise-3);
  --rw-line: var(--ui-line); --rw-ease: var(--ui-ease);
  --rw-sl: var(--ui-sl); --rw-sr: var(--ui-sr); --rw-st: var(--ui-st); --rw-sb: var(--ui-sb);
  position: fixed; inset: 0; z-index: 40; display: none;
  padding: calc(6px + var(--rw-st)) calc(10px + var(--rw-sr)) calc(6px + var(--rw-sb)) calc(10px + var(--rw-sl));
  background: radial-gradient(120% 140% at 70% 0%, rgba(18,30,38,0.6), rgba(5,7,11,0.86) 70%);
  color: var(--rw-text);
  font-family: var(--ui-font);
  font-size: var(--ui-t-body); line-height: 1.3; touch-action: pan-y;
  -webkit-tap-highlight-color: transparent; -webkit-font-smoothing: antialiased;
}
.rw-menu.rw-menu-open, .rw-menu.rw-menu-closing { display: flex; gap: 8px; }
.rw-menu.rw-menu-closing { pointer-events: none; }
.rw-menu *, .rw-menu *::before, .rw-menu *::after { box-sizing: border-box; }
.rw-menu svg { flex: 0 0 auto; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; pointer-events: none; }
/* the side rail: Back and the four sections, an icon over each name */
.rw-menu-side {
  flex: 0 0 108px; display: flex; flex-direction: column; gap: 8px; min-height: 0; padding: 6px;
  border-radius: var(--ui-r-sheet); background: linear-gradient(180deg, rgba(24,32,42,0.96), var(--rw-panel) 40%); box-shadow: inset 0 0 0 1px var(--rw-panel-edge), var(--ui-shadow);
}
.rw-menu-rail { display: flex; flex-direction: column; gap: 4px; }
.rw-menu button { font-family: inherit; color: var(--rw-text); cursor: pointer; touch-action: manipulation; }
.rw-menu-tab, .rw-menu-btn, .rw-menu-seg button, .rw-menu-back {
  min-height: 48px; border-radius: var(--ui-r-card); border: 0; background: var(--rw-fill);
  box-shadow: inset 0 0 0 1px var(--rw-line);
  font-weight: 600; font-size: 16px; padding: 0 16px; letter-spacing: 0.02em;
  transition: background-color 0.14s ease, color 0.14s ease, box-shadow 0.14s ease, transform 0.14s var(--rw-ease);
}
.rw-menu-btn:active, .rw-menu-seg button:active, .rw-menu-back:active, .rw-menu-tab:active { background: var(--rw-fill-3); }
.rw-menu-tab {
  position: relative; width: 100%; flex: 0 0 auto; height: 62px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; padding: 0 2px;
  background: transparent; box-shadow: none; color: var(--rw-dim); line-height: 1.1;
}
.rw-menu-tab svg { width: 22px; height: 22px; stroke-width: 1.7; }
.rw-menu-tab svg { color: var(--ui-teal); opacity: 0.85; }
.rw-menu-tab[aria-selected="true"] { background: rgba(255,255,255,0.06); color: var(--rw-text); box-shadow: none; font-weight: 600; }
.rw-menu-tab[aria-selected="true"]::before { content: ""; position: absolute; left: 0; top: 16px; bottom: 16px; width: 2px; border-radius: 0 2px 2px 0; background: var(--rw-accent-hi); box-shadow: 0 0 8px rgba(255,138,43,0.6); }
.rw-menu-tab[aria-selected="true"] svg { color: var(--rw-accent-hi); opacity: 1; }
.rw-menu-backrow { flex: 0 0 48px; display: flex; align-items: center; gap: 6px; }
.rw-menu-backword { flex: 1 1 auto; align-self: stretch; display: flex; align-items: center; font-weight: 650; color: var(--rw-dim); cursor: pointer; }
.rw-menu-back { width: 48px; height: 48px; min-height: 48px; padding: 0; flex: 0 0 48px; display: flex; align-items: center; justify-content: center; border-radius: 50%; background: var(--rw-fill-2); }
.rw-menu-back svg { width: 26px; height: 26px; stroke-width: 2.4; }
.rw-menu-btn.rw-menu-primary {
  background: var(--rw-accent); color: var(--rw-accent-ink); font-weight: 700;
  box-shadow: 0 4px 14px rgba(255,138,43,0.22);
}
.rw-menu-btn.rw-menu-primary:active { background: var(--rw-accent-hi); }
.rw-menu-btn.rw-menu-danger { background: var(--ui-bad); color: #fff; box-shadow: none; }
.rw-menu-btn:disabled { opacity: 0.45; cursor: default; } /* the one disabled look, as .rw-ui-btn */
.rw-menu button:focus-visible, .rw-menu input:focus-visible { outline: 1px solid rgba(255,210,181,0.85); outline-offset: 2px; }
.rw-menu-main {
  flex: 1 1 auto; min-width: 0; min-height: 0; display: flex; flex-direction: column; overflow: hidden;
  border-radius: var(--ui-r-sheet); background: linear-gradient(180deg, rgba(24,32,42,0.96), var(--rw-panel) 90px); box-shadow: inset 0 0 0 1px var(--rw-panel-edge), var(--ui-shadow);
}
.rw-menu-head { position: relative; flex: 0 0 48px; height: 48px; display: flex; align-items: center; gap: 8px; padding: 0 8px 0 20px; }
.rw-menu-head::after { content: ""; position: absolute; left: 16px; right: 16px; bottom: 0; height: 1px; background: var(--ui-deco-rule); opacity: 0.8; pointer-events: none; }
.rw-menu-title { margin: 0; font-size: var(--ui-t-title); font-weight: 700; letter-spacing: 0.02em; flex: 1 1 auto; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-menu-version { font-size: 16px; opacity: 0.8; }
.rw-menu-goal { flex: 0 1 auto; min-width: 0; display: flex; align-items: center; gap: 7px; font-size: 14px; font-weight: 600; color: var(--ui-dim); white-space: nowrap; margin-right: 4px; }
.rw-menu-goal svg { width: 20px; height: 20px; flex: 0 0 auto; fill: none; stroke: #5ee6e0; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rw-menu-goal b { color: #fff; font-weight: 700; overflow: hidden; text-overflow: ellipsis; min-width: 0; }
.rw-goal-bar { flex: 0 0 74px; height: 9px; border-radius: 5px; background: rgba(160,140,255,0.25); overflow: hidden; }
.rw-goal-bar i { display: block; height: 100%; background: linear-gradient(90deg, #ffd34d, #5ee6e0); border-radius: 5px; }
.rw-goal-bar.rw-goal-full i { background: #5ee6e0; }
.rw-goal-count { display: flex; align-items: center; gap: 4px; padding-left: 8px; border-left: 1px solid rgba(160,140,255,0.3); }
@media (max-width: 700px) { .rw-menu-goal { display: none !important; } }
.rw-menu-points {
  flex: 0 0 auto; font-size: 16px; font-weight: 700; color: #ffc49e; font-variant-numeric: tabular-nums; white-space: nowrap;
  padding: 4px 12px; margin-right: 4px; border-radius: 999px; background: var(--rw-fill); box-shadow: inset 0 0 0 1px var(--rw-line);
}
/* Settings groups: plain tabs with an accent bar under the chosen one */
.rw-menu-groups { display: flex; gap: 2px; flex: 1 1 auto; margin-left: -12px; align-self: stretch; }
.rw-menu-groups button {
  position: relative; flex: 1 1 0; min-width: 0; height: 48px; min-height: 48px; margin: 0; padding: 0 4px;
  background: transparent; box-shadow: none; border-radius: 10px; color: var(--rw-dim); font-size: 16px;
}
.rw-menu-groups button[aria-selected="true"] { color: var(--rw-text); font-weight: 600; }
.rw-menu-groups button[aria-selected="true"]::after {
  content: ""; position: absolute; left: 24%; right: 24%; bottom: 0; height: 2px; border-radius: 3px 3px 0 0; background: var(--rw-accent);
}
/* head buttons (Access, Done): a 48 px hit area drawing a slimmer pill */
.rw-menu-head > .rw-menu-btn { position: relative; z-index: 0; flex: 0 0 auto; margin: 0; background: transparent; box-shadow: none; }
.rw-menu-head > .rw-menu-btn::before {
  content: ""; position: absolute; z-index: -1; inset: 6px 0; border-radius: 999px;
  background: var(--rw-fill-2); box-shadow: inset 0 0 0 1px var(--rw-line);
}
.rw-menu-head > .rw-menu-btn:active { background: transparent; }
.rw-menu-head > .rw-menu-btn:active::before { background: var(--rw-fill-3); }
.rw-menu-head > .rw-menu-btn.rw-menu-primary::before { background: var(--rw-accent); box-shadow: none; }
.rw-menu-access { display: inline-flex; align-items: center; gap: 6px; height: 48px; min-height: 48px; min-width: 56px; padding: 0 14px; font-size: 16px; }
.rw-menu-access svg { width: 20px; height: 20px; }
.rw-menu-body { flex: 1 1 auto; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch; overscroll-behavior: contain; padding: 0 12px 4px; }
.rw-menu-body p { margin: 0 0 8px; }
.rw-menu-body > p:first-child { margin-top: 10px; }
.rw-menu-dim { color: var(--rw-dim); font-size: 16px; line-height: 1.4; }
.rw-menu-group { margin: 16px 4px 8px; font-size: 16px; font-weight: 600; letter-spacing: 0.16em; text-transform: uppercase; color: var(--ui-teal); }
.rw-menu-row { display: flex; justify-content: space-between; align-items: center; gap: 10px; min-height: 28px; padding: 2px 0; }
/* a run of setting rows reads as one grouped card */
.rw-menu-setting {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; height: 48px; padding: 0 0 0 16px;
  background: var(--rw-fill); box-shadow: inset 0 -1px var(--rw-line); font-size: 16px;
}
.rw-menu-pair { display: flex; align-self: stretch; }
.rw-menu-setting:not(.rw-menu-setting + .rw-menu-setting) { margin-top: 4px; border-top-left-radius: var(--ui-r-card); border-top-right-radius: var(--ui-r-card); }
.rw-menu-setting:not(:has(+ .rw-menu-setting)) { border-bottom-left-radius: var(--ui-r-card); border-bottom-right-radius: var(--ui-r-card); box-shadow: none; margin-bottom: 4px; }
.rw-menu-setting > span:first-child { flex: 0 0 auto; min-width: 7.5em; white-space: nowrap; font-weight: 600; line-height: 1.15; }
.rw-menu-setting input[type=range] {
  --p: 50%; flex: 1 1 120px; min-width: 0; height: 48px; margin: 0; padding: 0; background: transparent;
  -webkit-appearance: none; appearance: none; accent-color: var(--rw-accent); cursor: pointer; touch-action: pan-y;
}
.rw-menu-setting input[type=range]::-webkit-slider-runnable-track {
  height: 4px; border-radius: 2px; background: linear-gradient(90deg, var(--rw-accent) var(--p), rgba(255,255,255,0.16) var(--p));
}
.rw-menu-setting input[type=range]::-webkit-slider-thumb {
  -webkit-appearance: none; appearance: none; width: 22px; height: 22px; margin-top: -9px; border-radius: 50%;
  background: #fff; border: 0; box-shadow: 0 0 0 2px rgba(255,138,43,0.9), 0 2px 6px rgba(0,0,0,0.4);
}
.rw-menu-setting input[type=range]::-moz-range-track { height: 8px; border-radius: 4px; background: rgba(255,255,255,0.16); }
.rw-menu-setting input[type=range]::-moz-range-progress { height: 8px; border-radius: 4px; background: var(--rw-accent); }
.rw-menu-setting input[type=range]::-moz-range-thumb { width: 28px; height: 28px; border-radius: 50%; background: #fff; border: 0; box-shadow: 0 0 0 4px rgba(255,138,43,0.9); }
.rw-menu-setting input[type=range]:active::-webkit-slider-thumb { box-shadow: 0 0 0 3px rgba(255,138,43,0.95), 0 0 14px rgba(255,138,43,0.5); }
.rw-menu-setting input[type=range]:disabled { opacity: 0.35; cursor: default; }
.rw-menu-value { flex: 0 0 4.6em; padding-right: 16px; text-align: right; color: var(--rw-text); font-size: 16px; font-weight: 650; font-variant-numeric: tabular-nums; white-space: nowrap; box-sizing: content-box; }
/* buttons at the right end of a row sit flush with the card's padding */
.rw-menu-setting > .rw-menu-btn, .rw-menu-setting > .rw-menu-seg { margin-right: 6px; }
.rw-menu-tier { display: block; max-width: 13em; overflow: hidden; text-overflow: ellipsis; font-size: 16px; font-weight: 500; color: var(--rw-dim); font-variant-numeric: tabular-nums; }
.rw-menu-tier.rw-menu-tier-down { max-width: 16em; white-space: normal; font-size: 14px; line-height: 1.25; color: #ffc83d; }
/* switches: the button keeps its On / Off text beside a drawn track */
.rw-menu-switch { min-width: 96px; }
.rw-menu-switch[role="switch"] {
  position: relative; min-width: 104px; padding: 0 68px 0 8px; text-align: right; background: transparent; box-shadow: none;
  font-size: 16px; font-weight: 650; color: var(--rw-dim);
}
.rw-menu-switch[role="switch"]::before {
  content: ""; position: absolute; right: 8px; top: 50%; width: 52px; height: 30px; margin-top: -15px; border-radius: 15px;
  background: rgba(255,255,255,0.16); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); transition: background-color 0.16s ease;
}
.rw-menu-switch[role="switch"]::after {
  content: ""; position: absolute; right: 34px; top: 50%; width: 24px; height: 24px; margin-top: -12px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 4px rgba(0,0,0,0.45); transition: transform 0.16s var(--rw-ease);
}
.rw-menu-switch[role="switch"][aria-checked="true"] { color: var(--rw-text); }
.rw-menu-switch[role="switch"][aria-checked="true"]::before { background: var(--rw-accent); box-shadow: none; }
.rw-menu-switch[role="switch"][aria-checked="true"]::after { transform: translateX(23px); }
.rw-menu-switch[role="switch"]:active { background: transparent; }
.rw-menu-switch[role="switch"]:active::after { width: 28px; }
/* segmented controls (2 to 4 choices) */
.rw-menu-seg { display: flex; gap: 2px; padding: 0; border-radius: var(--ui-r-card); background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px var(--rw-line); }
.rw-menu-seg button { min-width: 72px; padding: 0 12px; background: transparent; box-shadow: none; color: var(--rw-dim); line-height: 1.15; }
.rw-menu-seg button[data-verdict] { padding: 0 8px; }
/* narrow phones (568 wide; QA report 2026-12-09): the four steering choices ran past the card's
   right edge and cut "Slider" in half. Buttons size to their words and the row label may shrink. */
@media (max-width: 700px) {
  .rw-menu-setting { gap: 8px; }
  .rw-menu-setting > span:first-child { min-width: 0; flex-shrink: 1; overflow: hidden; text-overflow: ellipsis; }
  .rw-menu-seg { flex: 0 1 auto; min-width: 0; }
  .rw-menu-seg button { min-width: 48px; padding: 0 9px; } /* words decide, never under the 48 px target (640x360: Tilt 44, Full 46) */
}
.rw-menu-seg button[aria-checked="true"] { background: var(--rw-accent); color: var(--rw-accent-ink); font-weight: 650; box-shadow: none; }
/* a row that opens another screen: its value and a chevron */
.rw-menu-go {
  display: flex; align-items: center; justify-content: flex-end; gap: 10px; min-width: 132px;
  background: transparent; box-shadow: none; color: var(--rw-dim); font-weight: 650; padding: 0 16px 0 12px;
}
.rw-menu-go::after {
  content: ""; flex: 0 0 auto; width: 8px; height: 8px; margin-left: 2px; border: solid var(--rw-accent-hi); border-width: 1.5px 1.5px 0 0;
  transform: rotate(45deg);
}
.rw-menu-go:active { background: var(--rw-fill-2); }
.rw-menu-setting .rw-menu-go { margin-right: 0; }
.rw-menu-switch:not([role="switch"]) { background: var(--rw-fill-2); }
.rw-menu-confirm { display: flex; gap: 8px; flex: 0 0 auto; }
.rw-menu-confirm .rw-menu-btn { min-width: 112px; }
.rw-menu-confirmrow {
  display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 64px; padding: 8px 8px 8px 16px;
  border-radius: var(--ui-r-card); background: var(--rw-fill); box-shadow: inset 0 0 0 1px var(--rw-line);
}
.rw-menu-body > .rw-menu-confirmrow { margin: 8px 0; }
.rw-menu-confirmrow[role="alert"] { box-shadow: inset 0 0 0 1px rgba(255,110,90,0.55); background: rgba(196,57,45,0.12); }
.rw-menu-confirmrow > span { flex: 1 1 auto; font-size: 16px; line-height: 1.35; }
.rw-menu-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 10px 0; }
.rw-menu-stat { padding: 5px 10px; border-radius: var(--ui-r-card); background: var(--rw-fill); box-shadow: inset 0 0 0 1px var(--rw-line); min-height: 56px; overflow: hidden; display: flex; flex-direction: column; justify-content: center; }
.rw-menu-stat:has(.rw-st-art) { flex-direction: row; align-items: center; justify-content: flex-start; gap: 9px; }
.rw-st-art { flex: 0 0 30px; width: 30px; height: 30px; border-radius: 50%; display: flex !important; align-items: center; justify-content: center; background: rgba(94,230,224,0.13); color: #5ee6e0; }
.rw-st-art svg { width: 19px; height: 19px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rw-st-words { min-width: 0; display: block; }
.rw-menu-stat b { display: block; font-size: 20px; font-weight: 750; white-space: nowrap; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; }
.rw-menu-stat span { display: block; font-size: 16px; line-height: 1.2; overflow-wrap: anywhere; } /* wraps: a cut label hid what the number counts (ui-sweep) */
@media (max-width: 700px) { .rw-menu-stat { padding: 5px 8px; } .rw-menu-stat b { font-size: 18px; } }
.rw-menu ul { margin: 0 0 10px; padding-left: 24px; }
.rw-menu li { margin-bottom: 6px; font-size: 16px; line-height: 1.4; }
.rw-menu li::marker { color: var(--rw-accent); }
/* the hub: Resume (with PHOTO and REPLAY beside it), then one tile per place to go */
.rw-menu-hub { display: flex; flex-direction: column; gap: 8px; padding-top: 12px; }
.rw-menu-hubrow { display: flex; gap: 8px; }
.rw-menu-hubrow > .rw-menu-primary { flex: 1 1 auto; min-width: 0; }
.rw-menu-hubrow > .rw-menu-cam { flex: 0 0 auto; height: auto; min-height: 48px; align-self: stretch; display: flex; align-items: center; gap: 8px; padding: 0 16px; border-radius: var(--ui-r-card); font-weight: 600; }
.rw-menu-hubrow > .rw-menu-cam { box-shadow: inset 0 0 0 1px var(--rw-line); }
.rw-menu-hubrow > .rw-menu-cam svg { width: 20px; height: 20px; stroke-width: 1.7; color: var(--ui-teal); }
@media (max-width: 800px) { .rw-menu-hubrow > .rw-menu-cam { padding: 0 12px; } }
.rw-menu-hub .rw-menu-primary { height: 52px; font-size: var(--ui-t-lead); font-weight: 700; letter-spacing: 0.04em; display: flex; align-items: center; justify-content: center; gap: 12px; border-radius: var(--ui-r-card);
  box-shadow: 0 6px 18px rgba(255,110,80,0.22); }
.rw-menu-hub .rw-menu-primary svg { width: 16px; height: 16px; fill: currentColor; stroke-width: 1.5; }
.rw-menu-tiles { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.rw-menu-tile {
  position: relative; min-height: 68px; display: grid; grid-template-columns: auto minmax(0, 1fr); grid-template-rows: auto auto; column-gap: 8px; row-gap: 3px;
  align-content: center; justify-items: start; text-align: left; padding: 0 12px; border-radius: var(--ui-r-card);
  background: rgba(255,255,255,0.045); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.08);
}
.rw-menu-tile:active { transform: scale(0.97); background: rgba(255,255,255,0.1); }
.rw-menu-tile svg { grid-row: 1; grid-column: 1; width: 20px; height: 20px; stroke-width: 1.7; align-self: center; color: var(--ui-teal); }
.rw-menu-tile b { grid-row: 1; grid-column: 2; font-size: 16px; font-weight: 600; letter-spacing: 0.02em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
.rw-menu-tile span { grid-row: 2; grid-column: 1 / -1; font-size: 16px; font-weight: 500; color: var(--rw-dim); line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
/* narrow phones (568 to 640 wide): three tiles a row leave about 110 px, so names and lines step down a size instead of being cut (ui-sweep) */
@media (max-width: 640px) { .rw-menu-tile b, .rw-menu-tile span { font-size: 14px; letter-spacing: 0; } .rw-menu-see .rw-menu-title { white-space: normal; font-size: 17px; line-height: 1.1; } }
.rw-menu-tile[data-new="true"]::after { content: ""; position: absolute; right: 10px; top: 10px; width: 7px; height: 7px; border-radius: 50%; background: var(--rw-accent-hi); box-shadow: 0 0 8px rgba(255,166,92,0.8); }
.rw-menu-tile[data-key="true"] { background: rgba(255,143,107,0.08); box-shadow: inset 0 0 0 1px rgba(255,143,107,0.32); }
.rw-menu-tile[data-key="true"] svg { color: var(--rw-accent-hi); }
/* Stores: one card per store with what it sells, how far, and ROUTE */
.rw-menu-stores { padding-top: 12px; }
/* 360 to 412 px high: a one-line hint and 52 px rows, so the stores and the weapons row fit without scrolling */
@media (max-height: 430px) {
  .rw-menu-stores { padding-top: 8px; }
  .rw-menu-stores .rw-menu-hint { padding: 8px 12px; }
  .rw-menu-stores .rw-ui-row { min-height: 52px; padding-top: 2px; padding-bottom: 2px; }
  .rw-menu-stores .rw-ui-row + .rw-ui-row { margin-top: 6px; }
  .rw-menu-stores .rw-ui-row b, .rw-menu-stores .rw-ui-row small { line-height: 1.2; }
  .rw-menu .rw-menu-sounds li { min-height: 40px; }
  .rw-menu .rw-menu-sounds { margin-bottom: 8px; row-gap: 2px; }
  .rw-menu-sounds li > div { min-width: 0; display: flex; align-items: baseline; gap: 8px; }
  .rw-menu-sounds b { flex: 0 0 auto; }
  .rw-menu-sounds span.rw-menu-note { min-width: 0; overflow-wrap: anywhere; } /* wraps rather than cut (ui-sweep) */
  .rw-lp-card { min-height: 60px; padding-top: 6px; padding-bottom: 6px; }
}
.rw-menu-stores .rw-ui-btn { min-width: 104px; }
.rw-menu-hint {
  display: flex; align-items: center; gap: 10px; margin: 0 0 8px; padding: 10px 14px; border-radius: var(--ui-r-card);
  background: var(--ui-teal-soft); box-shadow: inset 0 0 0 1px rgba(25,195,192,0.32); font-size: 16px; line-height: 1.3;
}
.rw-menu-hint svg { width: 22px; height: 22px; color: var(--ui-teal); }
.rw-lp-row { display: flex; align-items: center; gap: 8px; min-height: 56px; padding: 2px 6px 2px 14px; margin-bottom: 6px; border-radius: var(--ui-r-card); background: var(--rw-fill); }
.rw-lp-row > span { flex: 1 1 auto; min-width: 0; overflow-wrap: anywhere; line-height: 1.15; font-weight: 600; }
.rw-lp-row > i { flex: 0 1 auto; min-width: 0; overflow-wrap: anywhere; line-height: 1.15; text-align: right; font-style: normal; font-size: 16px; font-variant-numeric: tabular-nums; color: var(--rw-dim); } /* event names and targets wrap, not cut (ui-sweep 568x320) */
.rw-lp-row .rw-menu-btn { flex: 0 0 auto; min-width: 84px; min-height: 48px; }
.rw-lp-medal { display: inline-block; width: 14px; height: 14px; border-radius: 50%; margin-right: 8px; vertical-align: -1px; background: rgba(255,255,255,0.16); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.12); }
.rw-lp-gold { background: #ffd34d; } .rw-lp-silver { background: #d4dbe2; } .rw-lp-bronze { background: #c98a52; }
.rw-lp-table { width: 100%; border-collapse: separate; border-spacing: 0; margin: 0 0 8px; font-variant-numeric: tabular-nums; border-radius: var(--ui-r-card); overflow: hidden; background: var(--rw-fill); }
.rw-lp-table th, .rw-lp-table td { text-align: right; padding: 8px 10px; font-weight: 500; font-size: 16px; box-shadow: inset 0 -1px var(--rw-line); }
.rw-lp-table th { font-weight: 700; color: var(--rw-dim); }
.rw-lp-table th:first-child, .rw-lp-table td:first-child { text-align: left; }
.rw-lp-table tr:last-child td { box-shadow: none; font-weight: 700; }
.rw-lp-table tr[data-here="true"] td { color: #ffc49e; font-weight: 700; background: rgba(255,138,43,0.1); }
.rw-lp-card { display: flex; align-items: center; gap: 12px; min-height: 68px; margin: 0 0 8px; padding: 8px 8px 8px 16px; border-radius: var(--ui-r-card); background: var(--rw-fill); box-shadow: inset 0 0 0 1px var(--rw-line); }
.rw-lp-card[data-done="true"] { box-shadow: inset 0 0 0 2px var(--ui-good); }
.rw-lp-card > div { flex: 1 1 auto; min-width: 0; }
.rw-dy-top { display: flex; align-items: center; gap: 10px; margin: 0 0 10px; font-size: 15px; color: var(--ui-dim); }
.rw-dy-pips { display: flex; gap: 6px; } .rw-dy-pips i { width: 26px; height: 10px; border-radius: 5px; background: rgba(160,140,255,0.25); }
.rw-dy-pips i.rw-dy-on { background: #5ee6e0; }
.rw-dy-count { font-weight: 700; color: #fff; }
.rw-dy-days { margin-left: auto; display: flex; align-items: center; gap: 6px; color: #ffe08a; border: 1.5px solid rgba(255,211,77,0.45); border-radius: 999px; padding: 3px 12px; }
.rw-dy-days svg, .rw-dy-art svg { fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
.rw-dy-days svg { width: 17px; height: 17px; }
.rw-dy-art { flex: 0 0 44px; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center; margin-left: -6px; }
.rw-dy-art svg { width: 26px; height: 26px; }
.rw-dy-g0 { background: rgba(94,230,224,0.16); color: #5ee6e0; } .rw-dy-g1 { background: rgba(255,211,77,0.16); color: #ffd34d; } .rw-dy-g2 { background: rgba(255,94,91,0.18); color: #ff7a6e; }
.rw-lp-card[data-done="true"] .rw-dy-art { background: rgba(94,230,224,0.16); color: #5ee6e0; }
.rw-dy-sub { display: flex; align-items: center; gap: 6px; }
.rw-dy-sub i { width: 11px; height: 11px; border-radius: 50%; display: inline-block; } .rw-dy-sub i + * { margin-right: 8px; }
.rw-dy-sub em { font-style: normal; margin-left: 8px; color: #5ee6e0; }
.rw-lp-card b { display: block; font-size: 17px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-lp-card span { font-size: 16px; color: var(--rw-dim); }
.rw-lp-card .rw-menu-btn { flex: 0 0 auto; min-width: 88px; }
.rw-lp-opts { display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 6px; }
.rw-lp-opts button {
  min-width: 48px; min-height: 48px; border-radius: 12px; border: 0; background: var(--rw-fill-2); box-shadow: inset 0 0 0 1px var(--rw-line);
  font-weight: 650; font-size: 16px; padding: 0 12px;
}
.rw-lp-opts button[aria-checked="true"] { box-shadow: inset 0 0 0 2px var(--rw-accent), 0 0 0 2px rgba(255,138,43,0.35); background: var(--rw-accent-soft); }
.rw-lp-opts button.rw-lp-sw[aria-checked="true"] { box-shadow: inset 0 0 0 3px #fff, 0 0 0 3px var(--rw-accent); }
.rw-lp-opts button:disabled { opacity: 0.45; }
.rw-lp-sw { width: 48px; padding: 0 !important; background-image: linear-gradient(160deg, rgba(255, 255, 255, 0.42) 0%, rgba(255, 255, 255, 0.08) 38%, rgba(255, 255, 255, 0) 52%), linear-gradient(0deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0) 55%); }
/* Customize: the menu steps aside so the car shows while its look changes. */
.rw-menu.rw-menu-see { background: transparent; }
.rw-menu.rw-menu-see .rw-menu-side { display: none; }
.rw-menu.rw-menu-see .rw-menu-main { margin-left: auto; flex: 0 0 min(48%, 400px); }
.rw-menu.rw-menu-see .rw-menu-points { display: none; }
.rw-menu.rw-menu-see .rw-menu-head .rw-menu-btn { min-width: 84px; height: 48px; }
.rw-menu.rw-menu-see .rw-menu-title { font-size: 18px; white-space: normal; line-height: 1.1; overflow-wrap: anywhere; }
.rw-menu-steer { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding: 8px 0 10px; }
.rw-menu-btn.rw-menu-choice {
  min-height: 72px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start;
  gap: 3px; padding: 8px 14px; text-align: left; line-height: 1.2; border-radius: var(--ui-r-card);
}
.rw-menu-choice b { font-size: 18px; }
.rw-menu-choice span { font-size: 16px; font-weight: 500; color: var(--rw-dim); }
.rw-menu-choice[aria-checked="true"] { background: var(--rw-accent-soft); box-shadow: inset 0 0 0 2px var(--rw-accent); }
.rw-menu-choice[aria-checked="true"] b { color: #ffc49e; }
.rw-menu-maps { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; padding-top: 4px; }
.rw-menu-card { padding: 10px 12px; border-radius: var(--ui-r-card); background: var(--rw-fill); display: flex; flex-direction: column; gap: 8px; min-height: 96px; }
.rw-menu-card[data-current="true"] { box-shadow: inset 0 0 0 2px var(--rw-accent); }
.rw-menu-card b { font-size: 18px; }
.rw-menu-ask {
  position: fixed; inset: 0; z-index: 41; display: flex; align-items: center; justify-content: center;
  padding: calc(8px + var(--rw-st)) calc(10px + var(--rw-sr)) calc(8px + var(--rw-sb)) calc(10px + var(--rw-sl));
}
.rw-menu-askbox {
  width: min(700px, 100%); max-height: 100%; overflow-y: auto; padding: 14px 16px 12px;
  border-radius: var(--ui-r-sheet); background: var(--rw-panel); box-shadow: inset 0 0 0 1px var(--rw-panel-edge), var(--ui-shadow);
}
.rw-menu-askbox h2 { margin: 0 0 2px; font-size: var(--ui-t-title); font-weight: 750; }
.rw-menu-askbox p { margin: 0; }
@media (max-height: 380px) {
  .rw-menu-btn.rw-menu-choice { min-height: 62px; padding: 6px 12px; }
  .rw-menu-askbox { padding: 10px 14px 8px; }
  .rw-menu-askbox h2 { font-size: 20px; }
  .rw-menu-steer { padding: 6px 0 8px; }
}
.rw-about-h { margin: 16px 0 6px; font-size: 16px; letter-spacing: 0.08em; text-transform: uppercase; color: var(--ui-teal); font-weight: 750; }
.rw-menu-body .rw-about-p { margin: 0 0 8px; font-size: 16px; line-height: 1.45; }
.rw-about-dim { color: var(--rw-dim); }
.rw-about-resetrow { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 8px; }
.rw-about-coderow { flex-wrap: nowrap; } .rw-about-code { flex: 1 1 0; min-width: 0; height: 48px; padding: 0 14px; border: 0; border-radius: 999px; background: rgba(0,0,0,0.3); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.25); color: inherit; font: inherit; font-size: 18px; font-weight: 700; letter-spacing: 0.06em; text-transform: uppercase; } .rw-about-code::placeholder { opacity: 0.6; font-weight: 500; letter-spacing: 0; text-transform: none; } .rw-about-code:focus { outline: 2px solid #ffd2b5; outline-offset: -2px; } .rw-about-codemsg { min-height: 22px; font-weight: 700; }
.rw-about-reset { min-height: 48px; padding: 0 18px; font: inherit; font-size: 16px; font-weight: 700; border-radius: 999px; border: 0; background: rgba(255,255,255,0.1); box-shadow: inset 0 0 0 1px rgba(255,255,255,0.16); color: var(--ui-text, #f4f6f9); cursor: pointer; touch-action: manipulation; }
.rw-about-reset-yes { background: var(--ui-bad, #d9443f); color: #fff; }
.rw-about-link { display: inline-flex; align-items: center; min-height: 48px; min-width: 48px; padding: 0 4px; color: #ffc49e; font-weight: 700; }
.rw-menu-sounds { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-flow: column; grid-template-rows: repeat(4, auto); gap: 4px 12px; margin: 4px 0 6px; padding: 0; list-style: none; }
.rw-menu-sounds li { margin: 0; display: flex; align-items: center; gap: 10px; min-height: 48px; }
.rw-menu-sounds .rw-menu-num { flex: 0 0 34px; height: 34px; border-radius: 50%; background: var(--ui-teal-soft); box-shadow: inset 0 0 0 1px var(--ui-teal-line); color: var(--ui-teal); font-weight: 800; font-size: 16px; display: flex; align-items: center; justify-content: center; }
.rw-menu-sounds b { display: block; font-size: 16px; }
.rw-menu-sounds span.rw-menu-note { display: block; font-size: 16px; color: var(--rw-dim); }
.rw-menu-body > .rw-menu-btn.rw-menu-primary { padding: 0 20px; }
/* open: the backdrop fades and the two sheets rise into place; close: a short fade. Opacity and transform only. */
@media (prefers-reduced-motion: no-preference) {
  html:not([data-rw-calm="on"]) .rw-menu.rw-menu-open { animation: rw-ui-fade-in var(--ui-open) ease-out; }
  html:not([data-rw-calm="on"]) .rw-menu.rw-menu-open > .rw-menu-main, html:not([data-rw-calm="on"]) .rw-menu.rw-menu-open > .rw-menu-side { animation: rw-ui-pop-in var(--ui-open) var(--rw-ease); }
  html:not([data-rw-calm="on"]) .rw-menu.rw-menu-closing { animation: rw-ui-fade-out var(--ui-close) ease-in forwards; }
}
@media (prefers-reduced-motion: reduce) { .rw-menu *, .rw-menu *::before, .rw-menu *::after { transition: none !important; } .rw-menu-tile:active { transform: none; } .rw-menu.rw-menu-closing { display: none; } }
html[data-rw-calm="on"] .rw-menu.rw-menu-closing { display: none; }
html[data-rw-calm="on"] .rw-menu *, html[data-rw-calm="on"] .rw-menu *::before, html[data-rw-calm="on"] .rw-menu *::after { transition: none !important; }
/* high contrast: solid panels, visible edges on every control */
html[data-rw-contrast="high"] .rw-menu { --rw-panel: rgba(6,8,12,0.98); --rw-panel-edge: rgba(255,255,255,0.55); --rw-dim: rgba(236,240,246,0.92); --rw-line: rgba(255,255,255,0.32); --rw-fill: rgba(255,255,255,0.09); }
html[data-rw-contrast="high"] .rw-menu-btn, html[data-rw-contrast="high"] .rw-menu-tab, html[data-rw-contrast="high"] .rw-menu-seg button { box-shadow: inset 0 0 0 1px rgba(255,255,255,0.5); }
html[data-rw-contrast="high"] .rw-menu-switch[role="switch"]::before { box-shadow: inset 0 0 0 2px #fff; }
@media (min-width: 880px) {
  .rw-menu-side { flex-basis: 116px; }
  .rw-menu-tiles, .rw-menu-stats { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
@media (min-height: 381px) {
  .rw-menu { padding-top: calc(8px + var(--rw-st)); padding-bottom: calc(8px + var(--rw-sb)); gap: 10px; }
  .rw-menu.rw-menu-open { gap: 10px; }
  .rw-menu-head { flex-basis: 56px; height: 56px; }
  .rw-menu-groups button { height: 56px; }
  .rw-menu-head > .rw-menu-btn::before { inset: 8px 0; }
  .rw-menu-setting { height: 52px; }
  .rw-menu-tab { height: 68px; }
  .rw-menu-rail { gap: 6px; }
  .rw-menu-body { padding: 0 16px 8px; }
  .rw-menu-hub .rw-menu-primary { height: 60px; }
  .rw-menu-tile { min-height: 76px; }
  .rw-menu-hub, .rw-menu-tiles { gap: 10px; }
}
/* short screens (Chrome's bars showing, 748x285 and 690x280): the rail's five targets fit as 48 px rows with
   the icon beside the name; a page that is taller than the sheet scrolls */
@media (max-height: 300px) {
  .rw-menu-side { gap: 4px; padding: 4px 6px; }
  .rw-menu-tab { height: 48px; flex-direction: row; gap: 6px; }
  .rw-menu-tab svg { width: 22px; height: 22px; }
  .rw-menu-hub { padding-top: 8px; }
  .rw-menu-hub .rw-menu-primary { height: 48px; }
  .rw-menu-tile { min-height: 60px; }
}
/* The reworked menu (settings.newMenu, the default since the owner approved it 2026-12-18; false = classic): no side rail; Back first in the head;
   the hub is one top row and three labeled columns of one-line rows (core/menuhub.js). */
.rw-menu-headback, .rw-menu-hubhead { display: none; }
.rw-menu-v2 .rw-menu-side { display: none; }
.rw-menu-v2 .rw-menu-head { padding-left: 8px; }
.rw-menu-v2 .rw-menu-headback { display: flex; }
.rw-menu-v2 .rw-menu-groups { margin-left: 0; }
.rw-menu-v2 .rw-menu-hubhead { display: flex; gap: 4px; flex: 0 0 auto; }
.rw-menu-headback, .rw-menu-headbtn { align-items: center; gap: 8px; padding: 0 14px; }
.rw-menu-headbtn { display: flex; }
.rw-menu-headback svg, .rw-menu-headbtn svg { width: 20px; height: 20px; stroke-width: 1.8; color: var(--ui-teal); }
.rw-menu-v2 .rw-menu-head > .rw-menu-title { padding-left: 12px; }
.rw-menu-v2 .rw-menu-headback + .rw-menu-title { padding-left: 0; }
.rw-hub2.rw-menu-hub { gap: 10px; }
.rw-hub2-cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; align-items: start; }
.rw-hub2-col { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
.rw-hub2-label { margin: 0 0 0 4px; font-size: 13px; font-weight: 700; letter-spacing: 0.14em; text-transform: uppercase; color: var(--ui-teal); }
.rw-hub2 .rw-menu-tile, .rw-hub2 .rw-menu-tile:active { transform: none; }
.rw-hub2 .rw-menu-tile { min-height: 48px; grid-template-columns: 20px minmax(0, 1fr) auto; grid-template-rows: auto; column-gap: 10px; align-items: center; padding: 0 12px; }
.rw-hub2 .rw-menu-tile b { grid-column: 2; }
.rw-hub2 .rw-menu-tile span { grid-row: 1; grid-column: 3; font-size: 15px; justify-self: end; }
.rw-hub2 .rw-menu-tile span:empty { display: none; }
.rw-hub2 .rw-menu-tile:active { background: rgba(255,255,255,0.12); }
.rw-hub2 .rw-menu-tile[data-new="true"]::after { top: 6px; right: 6px; }
.rw-hub2 .rw-menu-tile[data-role="quitmission"] { box-shadow: inset 0 0 0 1px rgba(255,107,107,0.5); }
@media (max-width: 700px) { .rw-hub2 .rw-menu-tile { padding: 0 8px; column-gap: 8px; } .rw-hub2 .rw-menu-tile b { font-size: 15px; letter-spacing: 0; } .rw-hub2 .rw-menu-tile span { font-size: 14px; } .rw-menu-headbtn > span { display: none; } }
@media (max-height: 380px) { .rw-hub2.rw-menu-hub { gap: 6px; padding-top: 8px; } .rw-hub2 .rw-menu-primary { height: 48px; } .rw-hub2-col { gap: 4px; } }
/* The color cards (D 2026-12-30: "more like the color cards but graphical with actual visuals and icons"):
   three colored panels, each a grid of picture tiles: a full color drawing (ui/menupics.js), one name, a
   yellow count badge. Buttons have a lit top edge and a solid lower edge, and sink when pressed. */
.rw-hub2 .rw-hub2-cols { gap: 12px; align-items: stretch; }
.rw-hub2 .rw-hub2-col { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; align-content: start; border-radius: 22px; padding: 8px 10px 12px;
  box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 5px 0 rgba(8,4,24,0.7); }
.rw-hub2 .rw-hub2-col[data-col="play"] { background: linear-gradient(170deg, #ff8a5b, #e8457a); }
.rw-hub2 .rw-hub2-col[data-col="shop"] { background: linear-gradient(170deg, #25d6c6, #1b8fc4); }
.rw-hub2 .rw-hub2-col[data-col="you"] { background: linear-gradient(170deg, #9f76ff, #5c3fd6); }
.rw-hub2 .rw-hub2-label { grid-column: 1 / -1; margin: 0 0 -2px 6px; font-size: 14px; letter-spacing: 0.16em; color: #fff; text-shadow: 0 2px 0 rgba(0,0,0,0.25); }
.rw-hub2 .rw-menu-tile { position: relative; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; min-height: 94px; padding: 6px 4px 7px;
  border-radius: 16px; background: rgba(22,9,50,0.8); box-shadow: inset 0 1px 0 rgba(255,255,255,0.2), 0 4px 0 rgba(0,0,0,0.38); }
.rw-hub2 .rw-menu-tile:active { background: rgba(22,9,50,0.8); transform: translateY(3px); box-shadow: inset 0 1px 0 rgba(255,255,255,0.2), 0 1px 0 rgba(0,0,0,0.38); }
.rw-hub2 .rw-menu-tile svg.rw-pic { width: 54px; height: 54px; stroke: none; fill: none; filter: drop-shadow(0 2px 0 rgba(0,0,0,0.35)); }
.rw-hub2 .rw-menu-tile svg:not(.rw-pic) { width: 34px; height: 34px; color: #fff; stroke-width: 1.8; }
.rw-hub2 .rw-menu-tile b { font-size: 15px; font-weight: 700; letter-spacing: 0; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-hub2 .rw-menu-tile span { position: absolute; top: -5px; right: -4px; font-size: 13px; font-weight: 800; line-height: 1; color: #2a1250; background: #ffd34d; border-radius: 999px; padding: 4px 8px;
  box-shadow: 0 2px 0 rgba(0,0,0,0.3); white-space: nowrap; max-width: none; overflow: visible; }
.rw-hub2 .rw-menu-tile[data-new="true"]::after { display: none; }
.rw-hub2 .rw-menu-tile[data-key="true"] { background: rgba(22,9,50,0.8); }
.rw-hub2 .rw-menu-tile[data-new="true"] span { background: #fff; }
.rw-menu-headbtn > span { display: none; }
.rw-menu-btn.rw-menu-headbtn { width: 48px; padding: 0; justify-content: center; border-radius: 50%; background: linear-gradient(180deg, #3a2a78, #2a1c5c); box-shadow: inset 0 1px 0 rgba(255,255,255,0.25), 0 4px 0 rgba(8,4,24,0.8); }
.rw-menu-btn.rw-menu-headbtn::before { display: none; }
.rw-hub2 .rw-menu-tile[data-role="quitmission"] { box-shadow: inset 0 0 0 2px rgba(255,107,107,0.8), 0 4px 0 rgba(0,0,0,0.38); }
.rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile { min-height: 58px; gap: 1px; padding: 3px 2px 4px; }
.rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile svg.rw-pic { width: 30px; height: 30px; }
.rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile b { font-size: 13px; }
.rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary { height: 58px; border-radius: 20px; font-size: 23px; box-shadow: inset 0 2px 0 rgba(255,255,255,0.55), 0 5px 0 #5b3fc0; }
.rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary:active { transform: translateY(3px); box-shadow: inset 0 2px 0 rgba(255,255,255,0.55), 0 2px 0 #5b3fc0; }
.rw-hub2 .rw-menu-hubrow > .rw-menu-cam { border-radius: 20px; background: linear-gradient(180deg, #3a2a78, #2a1c5c); box-shadow: inset 0 1px 0 rgba(255,255,255,0.25), 0 5px 0 rgba(8,4,24,0.8); font-weight: 700; }
.rw-hub2 .rw-menu-hubrow > .rw-menu-cam:active { transform: translateY(3px); box-shadow: inset 0 1px 0 rgba(255,255,255,0.25), 0 2px 0 rgba(8,4,24,0.8); }
@media (max-width: 700px) { .rw-hub2 .rw-hub2-cols { gap: 8px; } .rw-hub2 .rw-hub2-col { padding: 6px 7px 9px; gap: 7px; } .rw-hub2 .rw-menu-tile { padding-left: 1px; padding-right: 1px; } .rw-hub2 .rw-menu-tile b { font-size: 12px; } .rw-hub2 .rw-menu-tile span { font-size: 12px; padding: 3px 6px; } }
/* short phones: the picture sits beside the name so both rows of every card still fit */
@media (max-height: 400px) {
  .rw-hub2 .rw-menu-tile { min-height: 78px; gap: 1px; padding: 4px; }
  .rw-hub2 .rw-menu-tile svg.rw-pic { width: 44px; height: 44px; }
  .rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary { height: 50px; }
  .rw-hub2 .rw-hub2-col { gap: 6px; padding: 5px 8px 9px; }
}
@media (max-height: 340px) {
  .rw-hub2 .rw-menu-tile { min-height: 54px; }
  .rw-hub2 .rw-menu-tile svg.rw-pic { width: 30px; height: 30px; }
  .rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary { height: 48px; font-size: 20px; }
  .rw-hub2 .rw-hub2-label { font-size: 12px; }
}
@media (max-height: 400px) { .rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile { min-height: 48px; } .rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile svg.rw-pic { width: 24px; height: 24px; } .rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile b { font-size: 12px; } }
/* The same look on every screen behind a tile: a head in its card's color with its picture, and buttons with a
   lit top edge and a solid lower edge that sink when pressed. Shadows only: no row changes its size. */
.rw-menu-v2[data-section] .rw-menu-head { border-radius: 16px; box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 4px 0 rgba(8,4,24,0.7); }
.rw-menu-v2[data-section] .rw-menu-head::after { display: none; }
.rw-menu-v2[data-section="play"] .rw-menu-head { background: linear-gradient(170deg, #ff8a5b, #e8457a); }
.rw-menu-v2[data-section="shop"] .rw-menu-head { background: linear-gradient(170deg, #25d6c6, #1b8fc4); }
.rw-menu-v2[data-section="you"] .rw-menu-head { background: linear-gradient(170deg, #9f76ff, #5c3fd6); }
.rw-menu-v2[data-section] .rw-menu-title { color: #fff; text-shadow: 0 2px 0 rgba(0,0,0,0.25); }
.rw-menu-see .rw-menu-title svg.rw-pic { display: none; }
.rw-menu-v2 .rw-menu-title svg.rw-pic { display: inline-block; vertical-align: -9px; margin-right: 8px; width: 34px; height: 34px; filter: drop-shadow(0 2px 0 rgba(0,0,0,0.3)); }
.rw-menu-v2[data-section] .rw-menu-head > .rw-menu-headback { background: rgba(22,9,50,0.8); box-shadow: inset 0 1px 0 rgba(255,255,255,0.2), 0 3px 0 rgba(0,0,0,0.38); }
.rw-menu-v2[data-section] .rw-menu-head > .rw-menu-headback::before { display: none; }
.rw-menu-v2[data-section] .rw-menu-headback svg { color: #fff; }
.rw-menu-v2[data-section] .rw-menu-points { background: #ffd34d; color: #2a1250; font-weight: 800; box-shadow: 0 3px 0 rgba(0,0,0,0.3); }
.rw-menu svg.rw-pic { stroke: none !important; fill: none !important; }
.rw-menu .rw-menu-body > :not(.rw-hub2) svg.rw-pic { width: 38px; height: 38px; filter: drop-shadow(0 2px 0 rgba(0,0,0,0.3)); }
.rw-menu .rw-menu-body .rw-gift-day svg.rw-pic.rw-pic, .rw-menu .rw-menu-body .rw-season-step svg.rw-pic.rw-pic { width: 40px; height: 40px; }
.rw-menu-v2[data-section] .rw-menu-body { padding-top: 8px; }
.rw-menu .rw-menu-body > :not(.rw-hub2) .rw-menu-btn svg.rw-pic { width: 24px; height: 24px; margin-right: 8px; vertical-align: -6px; }
.rw-menu-v2 .rw-menu-body .rw-menu-btn:not(.rw-menu-tile):not(.rw-menu-primary):not(.rw-menu-danger) { box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 4px 0 rgba(8,4,24,0.75); background: linear-gradient(180deg, #3a2a78, #2a1c5c); font-weight: 700; }
.rw-menu-v2 .rw-menu-body .rw-menu-btn.rw-menu-primary { box-shadow: inset 0 2px 0 rgba(255,255,255,0.55), 0 4px 0 #5b3fc0; }
.rw-menu-v2 .rw-menu-body .rw-menu-btn.rw-menu-danger { background: var(--ui-bad); box-shadow: inset 0 1px 0 rgba(255,255,255,0.3), 0 4px 0 #8f2433; }
.rw-menu-v2 .rw-menu-body .rw-menu-btn:not(.rw-menu-tile):active { transform: translateY(3px); box-shadow: inset 0 1px 0 rgba(255,255,255,0.22), 0 1px 0 rgba(8,4,24,0.75); }
/* 3D and glow (D 2026-12-30: "missing the 3d effects and glow. remember.. TIKTOK generation"): every card and
   tile is a raised glossy block with a thick colored lower edge, a shine across its top and a neon glow in its
   own color; pictures glow; badges glow; Resume and anything ready to collect pulse (opacity only). */
.rw-hub2 .rw-hub2-col { position: relative; border: 2px solid rgba(255,255,255,0.55); padding-bottom: 12px; }
.rw-hub2 .rw-hub2-col::before { content: ""; position: absolute; left: 6px; right: 6px; top: 4px; height: 38%; border-radius: 18px 18px 60% 60% / 18px 18px 22px 22px; background: linear-gradient(180deg, rgba(255,255,255,0.42), rgba(255,255,255,0)); pointer-events: none; }
.rw-hub2 .rw-hub2-col > * { position: relative; }
.rw-hub2 .rw-hub2-col[data-col="play"] { background: linear-gradient(170deg, #ffa25f, #ff4f7e 70%, #e0348f); box-shadow: 0 7px 0 #a01c53, 0 0 26px rgba(255,92,120,0.75), 0 16px 26px rgba(0,0,0,0.5); }
.rw-hub2 .rw-hub2-col[data-col="shop"] { background: linear-gradient(170deg, #4ff2d6, #19b7d8 70%, #1a86e0); box-shadow: 0 7px 0 #0f5a94, 0 0 26px rgba(47,214,220,0.75), 0 16px 26px rgba(0,0,0,0.5); }
.rw-hub2 .rw-hub2-col[data-col="you"] { background: linear-gradient(170deg, #c08bff, #7a52ff 70%, #5a2fe6); box-shadow: 0 7px 0 #3a1a9c, 0 0 26px rgba(150,110,255,0.8), 0 16px 26px rgba(0,0,0,0.5); }
.rw-hub2 .rw-hub2-label { font-size: 15px; font-weight: 800; text-shadow: 0 2px 0 rgba(0,0,0,0.3), 0 0 12px rgba(255,255,255,0.75); }
.rw-hub2 .rw-menu-tile { overflow: visible; border: 1.5px solid rgba(255,255,255,0.28); background: radial-gradient(circle at 50% 36%, rgba(255,255,255,0.2), rgba(255,255,255,0) 58%), linear-gradient(180deg, #3b1d78, #170a3a);
  box-shadow: inset 0 2px 0 rgba(255,255,255,0.35), inset 0 -8px 12px rgba(0,0,0,0.35), 0 5px 0 #0c0424, 0 9px 12px rgba(0,0,0,0.45); }
.rw-hub2 .rw-menu-tile[data-key="true"] { background: radial-gradient(circle at 50% 36%, rgba(255,255,255,0.2), rgba(255,255,255,0) 58%), linear-gradient(180deg, #3b1d78, #170a3a); }
.rw-hub2 .rw-menu-tile::before { content: ""; position: absolute; left: 5px; right: 5px; top: 3px; height: 42%; border-radius: 12px 12px 50% 50% / 12px 12px 14px 14px; background: linear-gradient(180deg, rgba(255,255,255,0.2), rgba(255,255,255,0)); pointer-events: none; }
.rw-hub2 .rw-menu-tile:active { transform: translateY(4px); background: radial-gradient(circle at 50% 36%, rgba(255,255,255,0.28), rgba(255,255,255,0) 58%), linear-gradient(180deg, #3b1d78, #170a3a);
  box-shadow: inset 0 2px 0 rgba(255,255,255,0.35), inset 0 -8px 12px rgba(0,0,0,0.35), 0 1px 0 #0c0424, 0 2px 4px rgba(0,0,0,0.45); }
.rw-hub2 [data-col="play"] .rw-menu-tile svg.rw-pic { filter: drop-shadow(0 3px 0 rgba(0,0,0,0.45)) drop-shadow(0 0 9px rgba(255,150,110,0.95)); }
.rw-hub2 [data-col="shop"] .rw-menu-tile svg.rw-pic { filter: drop-shadow(0 3px 0 rgba(0,0,0,0.45)) drop-shadow(0 0 9px rgba(80,235,225,0.95)); }
.rw-hub2 [data-col="you"] .rw-menu-tile svg.rw-pic { filter: drop-shadow(0 3px 0 rgba(0,0,0,0.45)) drop-shadow(0 0 9px rgba(190,150,255,0.95)); }
.rw-hub2 .rw-menu-tile b { text-shadow: 0 2px 0 rgba(0,0,0,0.45); }
.rw-hub2 .rw-menu-tile span { z-index: 1; background: linear-gradient(180deg, #fff3a6, #ffc62e); border: 1.5px solid #fff; box-shadow: 0 3px 0 #b3720a, 0 0 12px rgba(255,211,77,0.95); }
.rw-hub2 .rw-menu-tile[data-new="true"] span { background: linear-gradient(180deg, #ffffff, #ffe9f2); box-shadow: 0 3px 0 #c2417a, 0 0 14px rgba(255,120,190,1); }
.rw-hub2 .rw-menu-tile[data-new="true"]::after { content: ""; display: block; position: absolute; inset: -3px; top: -3px; right: -3px; width: auto; height: auto; border-radius: 18px; background: none; border: 2px solid #fff; box-shadow: 0 0 16px 3px rgba(255,255,255,0.9), inset 0 0 14px rgba(255,255,255,0.5); pointer-events: none; animation: rw-glow 1.1s ease-in-out infinite alternate; }
@keyframes rw-glow { from { opacity: 0.25; } to { opacity: 1; } }
.rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary { position: relative; border: 2px solid rgba(255,255,255,0.85); text-shadow: 0 1px 0 rgba(255,255,255,0.5);
  box-shadow: inset 0 4px 0 rgba(255,255,255,0.6), inset 0 -10px 14px rgba(60,20,140,0.28), 0 7px 0 #4a2fb0, 0 0 28px rgba(140,220,255,0.8), 0 16px 24px rgba(0,0,0,0.45); }
.rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary:active { transform: translateY(5px); box-shadow: inset 0 4px 0 rgba(255,255,255,0.6), inset 0 -10px 14px rgba(60,20,140,0.28), 0 2px 0 #4a2fb0, 0 0 18px rgba(140,220,255,0.8); }
.rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary::after { content: ""; position: absolute; inset: -5px; border-radius: 24px; box-shadow: 0 0 26px 6px rgba(255,160,230,0.85); pointer-events: none; animation: rw-glow 1.4s ease-in-out infinite alternate; }
.rw-hub2 .rw-menu-hubrow > .rw-menu-cam { border: 2px solid rgba(255,255,255,0.3); background: linear-gradient(180deg, #5a3fc0, #2a1a70); box-shadow: inset 0 3px 0 rgba(255,255,255,0.3), inset 0 -8px 12px rgba(0,0,0,0.3), 0 7px 0 #150a44, 0 0 18px rgba(120,100,255,0.6); }
.rw-hub2 .rw-menu-hubrow > .rw-menu-cam:active { transform: translateY(5px); box-shadow: inset 0 3px 0 rgba(255,255,255,0.3), inset 0 -8px 12px rgba(0,0,0,0.3), 0 2px 0 #150a44, 0 0 12px rgba(120,100,255,0.6); }
.rw-hub2 .rw-menu-hubrow > .rw-menu-cam svg { color: #7ff5ee; filter: drop-shadow(0 0 6px rgba(94,230,224,0.95)); }
.rw-menu-btn.rw-menu-headbtn { border: 2px solid rgba(255,255,255,0.3); background: linear-gradient(180deg, #5a3fc0, #2a1a70); box-shadow: inset 0 3px 0 rgba(255,255,255,0.3), 0 4px 0 #150a44, 0 0 14px rgba(120,100,255,0.6); }
.rw-menu-headbtn svg { filter: drop-shadow(0 0 6px rgba(94,230,224,0.95)); }
.rw-menu-v2 .rw-menu-title { text-shadow: 0 2px 0 rgba(0,0,0,0.35); }
.rw-menu-v2 .rw-menu-points { box-shadow: 0 0 14px rgba(255,211,77,0.55), inset 0 0 0 1.5px rgba(255,211,77,0.7); }
.rw-menu-v2[data-section] .rw-menu-points { background: linear-gradient(180deg, #fff3a6, #ffc62e); border: 1.5px solid #fff; box-shadow: 0 3px 0 #b3720a, 0 0 12px rgba(255,211,77,0.95); }
.rw-menu-v2[data-section] .rw-menu-head { border: 2px solid rgba(255,255,255,0.5); }
.rw-menu-v2[data-section="play"] .rw-menu-head { background: linear-gradient(170deg, #ffa25f, #ff4f7e 70%, #e0348f); box-shadow: inset 0 3px 0 rgba(255,255,255,0.4), 0 5px 0 #a01c53, 0 0 22px rgba(255,92,120,0.7); }
.rw-menu-v2[data-section="shop"] .rw-menu-head { background: linear-gradient(170deg, #4ff2d6, #19b7d8 70%, #1a86e0); box-shadow: inset 0 3px 0 rgba(255,255,255,0.4), 0 5px 0 #0f5a94, 0 0 22px rgba(47,214,220,0.7); }
.rw-menu-v2[data-section="you"] .rw-menu-head { background: linear-gradient(170deg, #c08bff, #7a52ff 70%, #5a2fe6); box-shadow: inset 0 3px 0 rgba(255,255,255,0.4), 0 5px 0 #3a1a9c, 0 0 22px rgba(150,110,255,0.75); }
.rw-menu-v2 .rw-menu-body .rw-menu-btn:not(.rw-menu-tile):not(.rw-menu-primary):not(.rw-menu-danger) { border: 1.5px solid rgba(255,255,255,0.28); background: linear-gradient(180deg, #5a3fc0, #2a1a70); box-shadow: inset 0 3px 0 rgba(255,255,255,0.28), 0 5px 0 #150a44, 0 0 14px rgba(120,100,255,0.5); }
.rw-menu-v2 .rw-menu-body .rw-menu-btn.rw-menu-primary { border: 2px solid rgba(255,255,255,0.85); box-shadow: inset 0 3px 0 rgba(255,255,255,0.6), 0 5px 0 #4a2fb0, 0 0 20px rgba(140,220,255,0.8); }
.rw-menu .rw-menu-body > :not(.rw-hub2) svg.rw-pic { filter: drop-shadow(0 3px 0 rgba(0,0,0,0.4)) drop-shadow(0 0 8px rgba(255,255,255,0.6)); }
@media (max-width: 620px) { .rw-hub2 .rw-menu-tile b, .rw-hub2 .rw-hub2-col[data-many="true"] .rw-menu-tile b { font-size: 11px; letter-spacing: -0.01em; } .rw-hub2 .rw-menu-tile { padding-left: 0; padding-right: 0; border-width: 1px; } }
@media (prefers-reduced-motion: reduce) { .rw-hub2 .rw-menu-tile[data-new="true"]::after, .rw-menu-hub.rw-hub2 .rw-menu-btn.rw-menu-primary::after { animation: none; } }
.rw-menu-v2 .rw-menu-body .rw-menu-btn:disabled { border-color: transparent; box-shadow: inset 0 0 0 1px var(--rw-line); background: var(--rw-fill); transform: none; }
`;

const TABS = [['resume', 'Resume'], ['stats', 'Stats'], ['settings', 'Settings'], ['help', 'Help']];
const GROUPS = [['controls', 'Controls'], ['sound', 'Sound'], ['game', 'Game'], ['display', 'Display']];
const STEER_CHOICES = [
  ['wheel', 'Wheel', 'Turn the on-screen wheel with your thumb.'],
  ['buttons', 'Buttons', 'Hold the left or right arrow; the turn builds up.'],
  ['tilt', 'Tilt', 'Tilt your phone like a steering wheel.'],
  ['slider', 'Slider', 'Slide your thumb left and right on a pad.'],
];
// Small line icons (24 by 24, 2 px stroke), static markup only.
const ICON = {
  repair: '<path d="M14.7 6.3a4 4 0 0 0 5 5l-9.4 9.4a2.1 2.1 0 0 1-3-3l9.4-9.4a4 4 0 0 0-5-5l2.6 2.6-1.6 1.6z"/>',
  fuel: '<path d="M5 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M4 21h12M7 8h6"/><path d="M15 10h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V9l-3-3"/>',
  ammo: '<rect x="5" y="9" width="4" height="12" rx="1"/><rect x="15" y="9" width="4" height="12" rx="1"/><path d="M5 9l2-5 2 5M15 9l2-5 2 5M11 21V12h2v9"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 13h18M12 8c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/>',
  bonus: '<rect x="3" y="8" width="18" height="13" rx="2"/><path d="M12 8v13M3 13h18M12 8c-2-4-6-4-6-1s6 1 6 1 6 2 6-1-4-3-6 1"/>',
  resume: '<path d="M8 5.5v13l10.5-6.5z"/>',
  stats: '<path d="M5 20v-8M12 20V4M19 20v-5"/>',
  settings: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.6 9.6a2.5 2.5 0 0 1 4.8.9c0 1.7-2.4 2-2.4 3.6"/><path d="M12 17.3v.2"/>',
  access: '<circle cx="12" cy="4.6" r="1.8"/><path d="M5 8.6l7 1.4 7-1.4M12 10v4.6M9 21l3-6.4 3 6.4"/>',
  adventures: '<path d="M6 21V4M6 4h11l-2.5 4L17 12H6"/>',
  garages: '<path d="M3 10l9-6 9 6v10H3z"/><path d="M7 20v-6h10v6M7 17h10"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
  jobs: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5h6v2M3 12h18"/>',
  travel: '<path d="M4 12h15M13 6l6 6-6 6"/>',
  shop: '<path d="M3 8h17v4h-7l-1 3H8l1-3H3zM7 15l-1 5"/>',
  stores: '<path d="M4 9l1.5-5h13L20 9M4 9v11h16V9M4 9h16M9 20v-6h6v6"/>',
  records: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
  daily: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  customize: '<path d="M14 4l6 6-8 8H6v-6z"/><path d="M11 7l6 6"/>',
  intro: '<path d="M6 5l8 7-8 7z"/><path d="M18 5v14"/>',
  feedback: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5"/>',
  photo: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  replay: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3"/><path d="M4.5 4.5v4h4"/><path d="M10.5 9.5l4 2.5-4 2.5z"/>',
  respawn: '<circle cx="12" cy="6" r="2.5"/><path d="M12 9v5M8 21l4-7 4 7M6 13a6 6 0 0 0 12 0"/>',
  quitmission: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
};
// Which color card a screen belongs to (core/menuhub.js columns), and the picture in its head when its id has none.
const SCREEN_CARD = { daily: 'play', adventures: 'play', records: 'play', lastresult: 'play', stores: 'shop', customize: 'shop', garages: 'shop', travel: 'shop', gift: 'you', season: 'you', bonus: 'you', fuel: 'you', ammo: 'you', stats: 'you' };
const SCREEN_PIC = { season: 'records', lastresult: 'records', travel: 'adventures' };
const icon = (name) => (ICON[name] ? '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON[name] + '</svg>' : '');
const h = (tag, cls, text) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
};
// The Settings graphics row's note: what is drawn now, e.g. "Now Normal at 2.25x"
// (pixels per CSS pixel), "of 2.25x" when the adaptive resolution is under its cap.
// With `chosen` (the picked setting's name) different from the tier drawn
// (QA 0.48.4: "Normal" highlighted beside "Now Low at 1x, detail shed" read
// as a contradiction), it says the game stepped down by itself to stay smooth.
export function tierText(t, chosen) {
  const f = (x) => String(Math.round(x * 100) / 100);
  const under = t.max > 0 && t.ratio < t.max - 0.01 ? ` of ${f(t.max)}x` : '';
  if (chosen && chosen !== t.name) {
    return `Picked ${chosen}, running ${t.name} at ${f(t.ratio)}x to stay smooth${t.shed > 0 ? ' (less detail)' : ''}`;
  }
  return `Now ${t.name} at ${f(t.ratio)}x${under}${t.shed > 0 ? ', detail shed' : ''}`;
}

function button(text, cls, onClick, label) {
  const b = h('button', 'rw-menu-btn' + (cls ? ' ' + cls : ''), text);
  b.type = 'button';
  if (label) b.setAttribute('aria-label', label);
  b.addEventListener('click', onClick);
  return b;
}
const num = (n) => Math.round(n).toLocaleString('en-US');
// A number tile with a small picture of what it counts (D 2026-12-30: pictures, not only words).
const STAT_PICS = [[/point|score|session|banked/i, 'coin'], [/medal|gold/i, 'star'], [/jump|air|flight/i, 'jump'], [/drift|combo|multiplier|flow/i, 'flow'],
  [/speed/i, 'gauge'], [/near miss/i, 'target'], [/smash/i, 'burst'], [/vehicle|race/i, 'car'], [/distance|explored|area/i, 'pin']];
function statTile(v, label) {
  const s = h('div', 'rw-menu-stat');
  const hit = STAT_PICS.find((q) => q[0].test(label));
  if (hit) {
    const art = h('span', 'rw-st-art');
    art.setAttribute('aria-hidden', 'true');
    art.innerHTML = pic(hit[1]);
    const words = h('span', 'rw-st-words');
    words.append(h('b', '', v), h('span', 'rw-menu-dim', label));
    s.append(art, words);
  } else s.append(h('b', '', v), h('span', 'rw-menu-dim', label));
  return s;
}
const isFlag = (k) => k.startsWith('seen_') || k.startsWith('hint_');

export function createMenu(root, game, economy) {
  ensureUiTokens(document);
  if (!document.getElementById(STYLE_ID)) {
    const st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    document.head.appendChild(st);
  }
  const el = h('div', 'rw-menu');
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', 'Game menu');
  const side = h('div', 'rw-menu-side');
  const back = h('button', 'rw-menu-back');
  back.type = 'button';
  back.dataset.role = 'back';
  back.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  back.addEventListener('click', () => goBack());
  const rail = h('div', 'rw-menu-rail');
  rail.setAttribute('role', 'tablist');
  rail.setAttribute('aria-label', 'Menu sections');
  // Back sits in the same place on every screen, 48 by 48, with a word beside it that says what it does.
  const backRow = h('div', 'rw-menu-backrow');
  const backWord = h('span', 'rw-menu-backword', 'Play');
  backWord.setAttribute('aria-hidden', 'true');
  backWord.addEventListener('click', () => goBack());
  backRow.append(back, backWord);
  side.append(backRow, rail);
  const main = h('div', 'rw-menu-main');
  const head = h('div', 'rw-menu-head');
  const title = h('h2', 'rw-menu-title');
  const groupBar = h('div', 'rw-menu-groups');
  groupBar.setAttribute('role', 'tablist');
  groupBar.setAttribute('aria-label', 'Settings groups');
  const pointsEl = h('span', 'rw-menu-points');
  pointsEl.setAttribute('aria-label', 'Points');
  // Accessibility opens its own screen from a head button (every Settings group is full at 6 rows).
  const accessBtn = h('button', 'rw-menu-btn rw-menu-access');
  accessBtn.innerHTML = icon('access');
  accessBtn.appendChild(h('span', '', 'Access'));
  accessBtn.type = 'button';
  accessBtn.setAttribute('aria-label', 'Accessibility settings');
  accessBtn.dataset.role = 'access';
  accessBtn.addEventListener('click', () => go('access'));
  // The reworked menu (settings.newMenu, default on, approved by the owner 2026-12-18): no side rail. Back sits
  // first in the head on every screen but the hub; the hub's head holds Settings and Help instead.
  const headBack = h('button', 'rw-menu-btn rw-menu-headback');
  headBack.type = 'button';
  headBack.dataset.role = 'head-back';
  headBack.innerHTML = icon('back');
  headBack.appendChild(h('span', '', 'Back'));
  headBack.setAttribute('aria-label', 'Back');
  headBack.addEventListener('click', () => goBack());
  const hubHead = h('span', 'rw-menu-hubhead');
  for (const [id, label] of [['feedback', 'Report'], ['settings', 'Settings'], ['help', 'Help']]) {
    const b = h('button', 'rw-menu-btn rw-menu-headbtn');
    b.type = 'button';
    b.dataset.role = 'head-' + id;
    b.innerHTML = icon(id);
    b.appendChild(h('span', '', label));
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => go(id));
    hubHead.appendChild(b);
  }
  // The next goal, on the top screen only (core/nextgoal.js): what the player is saving toward.
  // The next goal as a picture, not a sentence (D 2026-12-30: "way too texty"): a car, its name, a bar that
  // fills toward its price, then the garage count. The sentence stays as the spoken label.
  const goalEl = h('span', 'rw-menu-goal');
  goalEl.dataset.role = 'next-goal';
  goalEl.setAttribute('role', 'img');
  const goalCar = h('span', '');
  goalCar.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 15v-3l2.5-4.5h10L19 11l2 1v3h-2"/><path d="M9 15h6"/><circle cx="7" cy="15.5" r="2"/><circle cx="17" cy="15.5" r="2"/></svg>';
  goalCar.style.display = 'flex';
  const goalName = h('b', '');
  const goalBar = h('span', 'rw-goal-bar'), goalFill = h('i', '');
  goalBar.appendChild(goalFill);
  const goalPts = h('span', '');
  const goalCount = h('span', 'rw-goal-count');
  goalCount.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true">' + ICON.garages + '</svg>';
  const goalNum = h('span', '');
  goalCount.appendChild(goalNum);
  goalEl.append(goalCar, goalName, goalBar, goalPts, goalCount);
  head.append(headBack, title, goalEl, groupBar, accessBtn, pointsEl, hubHead);
  const body = h('div', 'rw-menu-body');
  body.tabIndex = -1;
  main.append(head, body);
  el.append(side, main);
  root.appendChild(el);
  // __VERSION__ comes from package.json at build time (scripts/build.mjs).
  /* global __VERSION__ */
  const version = typeof __VERSION__ !== 'undefined' ? 'v' + __VERSION__ : '';

  const doneBtn = button('Done', 'rw-menu-primary', () => goBack(), 'Done');
  doneBtn.dataset.role = 'customize-done';
  const tabButtons = {};
  for (const [id, label] of TABS) {
    const b = h('button', 'rw-menu-tab');
    b.innerHTML = icon(id);
    b.appendChild(h('span', '', label));
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.setAttribute('aria-label', label);
    b.addEventListener('click', () => { parents.delete(id); show(id); });
    rail.appendChild(b);
    tabButtons[id] = b;
  }
  const groupButtons = {};
  for (const [id, label] of GROUPS) {
    const b = h('button', 'rw-menu-btn', label);
    b.type = 'button';
    b.setAttribute('role', 'tab');
    b.dataset.group = id;
    b.addEventListener('click', () => { group = id; armed = null; render(); });
    groupBar.appendChild(b);
    groupButtons[id] = b;
  }

  let active = 'resume';
  let group = 'controls';
  let opened = false;
  let armed = null; // key of the confirm row waiting for its second tap
  let phone = null; // the Phone check (created on first use)
  let labDrive = null; // the Handling lab test drive (created on first use)
  // The Handling lab preset every car uses (entities/vehicle.js), at load.
  if (game.progress && game.progress.settings) setHandlingPreset(game.progress.settings.handlingPreset);
  const parents = new Map(); // screen id -> the screen Back returns to
  const screens = new Map(); // registered screens: id -> { id, title, render }

  const settings = () => game.progress.settings;
  // ?newmenu=0 in the address switches back to the classic menu, ?newmenu (or =1) to the reworked one.
  try {
    const q = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('newmenu') : null;
    if (q !== null && game.progress && game.progress.settings) {
      if (q === '0') game.progress.settings.newMenu = false;
      else delete game.progress.settings.newMenu;
    }
  } catch { /* no location (tests) */ }
  if (game.touch && game.touch.setCompact && game.progress && game.progress.settings) game.touch.setCompact(game.progress.settings.newMenu !== false);
  function applySettings() {
    // Time of day: a fixed time locks the clock; live resumes the cycle.
    const st = settings();
    if (game.daynight && game.daynight.setHour) {
      if (st.liveTime === false && Number.isFinite(st.timeOfDay)) {
        game.timeLocked = true;
        game.daynight.setHour(st.timeOfDay);
      } else {
        game.timeLocked = false;
      }
    }
    setHandlingPreset(st.handlingPreset); // the Handling lab preset (entities/vehicle.js)
    if (economy && economy.applySettings) { economy.applySettings(); return; }
    const s = settings();
    if (game.audio && game.audio.setVolume) game.audio.setVolume(volumeFromSettings(s));
    if (game.input) game.input.invertPitch = s.invertPitch;
    setHandlingMode(s.handling);
    if (game.touch && game.touch.setLeftHanded) game.touch.setLeftHanded(s.leftHanded);
    if (game.touch && game.touch.setSteering) game.touch.setSteering(s.steering, s.steerSensitivity);
    if (game.touch && game.touch.setWheelMode) game.touch.setWheelMode(s.wheelMode);
    if (game.touch && game.touch.setHudMode) game.touch.setHudMode(s.hud);
    if (game.touch && game.touch.setHudSize) game.touch.setHudSize(s.hudSize);
    if (game.touch && game.touch.setCompact) game.touch.setCompact(s.newMenu !== false);
    if (game.touch && game.touch.setOpacity) game.touch.setOpacity(Number.isFinite(s.controlOpacity) ? s.controlOpacity : 1);
    if (game.hud && game.hud.setHudMode) game.hud.setHudMode(s.hud);
    if (game.hud && game.hud.setStreetLabel) game.hud.setStreetLabel(s.streetLabel !== false);
    if (game.quality !== s.quality) {
      game.quality = s.quality;
      if (game.resize) game.resize();
    }
  }
  const commit = () => { applySettings(); game.events.emit('progress'); };
  // The Phone check starts from Settings, Display and from the Sound test screen.
  function startPhoneCheck() {
    if (!phone) phone = createPhoneCheck(game, root);
    close();
    if (!phone.start() && game.hud && game.hud.toast) game.hud.toast(phone.error() || 'The phone check cannot start here', 3, 'info');
  }

  // The Handling lab test drive: the menu closes, the player is in the sedan on a clear straight street.
  function startLabDrive() {
    if (!labDrive) {
      labDrive = createLabDrive(game, root, {
        onVerdict: (id) => { settings().handlingVerdict = validVerdict(id); commit(); },
      });
    }
    close();
    if (!labDrive.start() && game.hud && game.hud.toast) game.hud.toast(labDrive.error || 'The test drive cannot start here', 3, 'info');
  }

  // ---------- the api given to registered screens ----------
  // A row with the confirm rule (docs/REVAMP.md 6.4): the first tap swaps the
  // button for "Cancel" (in the same place, so a double tap cancels) and a red
  // "Yes, ..." beside it. The armed state ends on Cancel, on leaving the
  // screen and on closing the menu. No timer.
  function confirmRow(label, yesText, onYes, opts = {}) {
    const key = opts.id || label;
    const isArmed = armed === key;
    const row = h('div', 'rw-menu-confirmrow');
    row.dataset.confirm = key;
    row.appendChild(h('span', isArmed || !opts.dim ? '' : 'rw-menu-dim', opts.text || label));
    const c = h('div', 'rw-menu-confirm');
    if (!isArmed) {
      const b = button(opts.button || label, opts.danger ? 'rw-menu-danger' : '', () => { armed = key; render(); }, opts.button || label);
      b.dataset.role = opts.role || key;
      c.appendChild(b);
    } else {
      row.setAttribute('role', 'alert');
      const yes = button(yesText, 'rw-menu-danger', () => { armed = null; onYes(); }, yesText);
      yes.dataset.role = (opts.role || key) + '-confirm';
      const cancel = button('Cancel', '', () => { armed = null; render(); }, 'Cancel');
      cancel.dataset.role = (opts.role || key) + '-cancel';
      c.append(yes, cancel);
    }
    row.appendChild(c);
    return row;
  }
  const api = {
    back: () => goBack(),
    close: () => close(),
    go: (id) => go(id),
    confirmRow,
    rerender: () => render(),
    h, button,
    game,
  };

  // ---------- Resume (the hub) ----------
  const gunsTmp = [];
  function ammoSub() {
    let have = 0, max = 0;
    for (const id of gunsTmp) { const v = game.ammo.view(id); have += v.rounds; max += v.max; }
    return max > 0 && have >= max ? 'Full' : 'Refill';
  }
  const storePins = () => (game.interiors && game.interiors.pins ? game.interiors.pins : []);
  const flagged = (k) => game.progress.medals['hint_' + k] === 'bronze';
  const flag = (k) => { if (!flagged(k)) { game.progress.medals['hint_' + k] = 'bronze'; game.events.emit('progress'); } };
  function openMap() {
    close();
    // The map system opens on the map button (systems/mapui.js).
    if (game.input && game.input.press) { game.input.press('map'); game.input.release('map'); }
  }
  // The reworked hub (core/menuhub.js): the same entries, sorted into three labeled columns.
  const hubOn = () => settings().newMenu !== false;
  const hubTmp = new Map();
  const hubCols = [];
  function respawnNow() {
    close();
    if (game.input && game.input.press) { game.input.press('respawn'); game.input.release('respawn'); }
  }
  function renderResume() {
    const v2 = hubOn();
    hubTmp.clear();
    const box = h('div', 'rw-menu-hub' + (v2 ? ' rw-hub2' : ''));
    const r = button('', 'rw-menu-primary', close, 'Resume game');
    r.innerHTML = icon('resume');
    r.appendChild(h('span', '', 'Resume'));
    r.dataset.role = 'resume';
    // Photo mode and the replay of the last 20 s (systems/photomode.js, systems/replay.js) sit beside Resume: no new tile row.
    if (game.photoMode || game.replay) {
      const row = h('div', 'rw-menu-hubrow');
      row.appendChild(r);
      const cam = (role, name, label, fn) => {
        const b = button('', 'rw-menu-cam', fn, label);
        b.dataset.role = role;
        b.innerHTML = icon(role);
        b.appendChild(h('span', '', name));
        row.appendChild(b);
        return b;
      };
      if (v2) cam('map', 'Map', 'Map and GPS', openMap);
      if (game.photoMode) cam('photo', 'Photo', 'Photo mode', () => game.photoMode.open());
      // Reworked hub: Replay only once there is something to replay (no grayed-out button).
      if (game.replay && !(v2 && !(game.replay.seconds >= 1))) {
        const rb = cam('replay', 'Replay', 'Replay the last 20 seconds', () => game.replay.open());
        if (!(game.replay.seconds >= 1)) { rb.disabled = true; rb.setAttribute('aria-label', 'Replay: nothing recorded yet'); }
      }
      box.appendChild(row);
    } else box.appendChild(r);
    if (v2 && !(game.photoMode || game.replay)) {
      const row = h('div', 'rw-menu-hubrow');
      row.appendChild(r);
      const b = button('', 'rw-menu-cam', openMap, 'Map and GPS');
      b.dataset.role = 'map';
      b.innerHTML = icon('map');
      b.appendChild(h('span', '', 'Map'));
      row.appendChild(b);
      box.appendChild(row);
    }
    const tiles = h('div', 'rw-menu-tiles');
    const ex = game.explore && game.explore.counts ? game.explore.counts() : null;
    const miami = !!(game.city && game.city.map);
    const tile = (role, name, sub, fn, key) => {
      const b = button('', 'rw-menu-tile', fn, name + (sub ? ', ' + sub : ''));
      b.dataset.role = role;
      if (key) b.dataset.key = 'true';
      b.innerHTML = (v2 && menuPic(role === 'shop' ? 'weapons' : role)) || icon(role);
      // Reworked hub: a picture, one name and a short count badge; a long status stays in the spoken label only.
      b.append(h('b', '', name), h('span', '', v2 && sub && sub.length > 12 ? '' : v2 && sub ? sub.replace(/ ready$| pts$/, '') : sub));
      if (v2) hubTmp.set(role, b);
      else tiles.appendChild(b);
      return b;
    };
    // Where to go first: the map and the stores, then the rest (the reworked hub has Map in its top row).
    if (!v2) tile('map', 'Map', 'Set your GPS', openMap, true);
    // Jobs (owner 2026-12-18: the phone is gone): contacts, odd jobs and stores, GPS or START each
    // (systems/phone.js, the Jobs panel). The menu closes and the panel opens over the game.
    if (game.phone && game.phone.open) {
      const nj = game.phone.jobs ? game.phone.jobs().length : 0;
      tile('jobs', 'Jobs', nj ? nj + (v2 ? '' : ' nearby') : 'Contacts and odd jobs', () => { close(); game.phone.open(); }, true);
    }
    // The last story result in full (QA report 0.48.2): while driving it was only the compact medal.
    const lr = game.story && game.story.lastResult;
    if (lr && lr.lines) {
      const t = tile('lastresult', lr.title || 'Last result', lr.lines[0], () => go('lastresult'));
      t.innerHTML = icon('records') + t.innerHTML;
    }
    // A running story mission is left from here only (docs/DESIGN_PLAY.md 2.4: QUIT is in Pause only).
    if (game.story && game.story.active) tile('quitmission', 'Quit mission', 'No result, play it later', () => { game.story.quit(); close(); });
    const pins = storePins();
    if (pins.length || (game.wallet && game.wallet.openShop)) {
      const st = tile('stores', 'Stores', pins.length ? pins.length + (v2 ? '' : ' on the map') : (v2 ? '' : 'Weapons'), () => go('stores'), true);
      if (!flagged('stores')) st.dataset.new = 'true';
    }
    if (game.city && game.city.region && game.session && game.session.travelTo && canChooseMap(currentMap(), true)) tile('travel', 'Travel', 'Other areas', () => go('travel'));
    // The first two belong to Miami (the classic island has no garages or adventures).
    if (game.fuel && screens.has('fuel')) tile('fuel', 'Fuel', game.testMode ? 'Unlimited' : game.fuel.percent + (v2 ? '%' : ' percent'), () => go('fuel'));
    // Shown once there is something to repair: a whole car keeps the You column at its four tiles.
    if (game.repair && screens.has('repair') && game.repair.hasCar && game.repair.condition < 100) tile('repair', 'Repair', game.repair.condition + (v2 ? '%' : ' percent'), () => go('repair'));
    // Ammo and the optional job bonus (ui/offers.js): Ammo once a gun that uses it is owned, Bonus only while a video can double the last job.
    if (game.ammo && screens.has('ammo') && ownedGuns(game, gunsTmp).length) tile('ammo', 'Ammo', game.testMode ? 'Unlimited' : ammoSub(), () => go('ammo'));
    // Rewards: one tile for the seven day gift (systems/gift.js) and the four week season (systems/season.js),
    // so the hub keeps its four rows. It opens the gift while one waits or a video can double today's, else the season.
    if (!game.testMode) {
      const giftNow = screens.has('gift') && !!game.gift && (game.gift.ready || game.gift.doubleOffer() > 0);
      const seasonOn = screens.has('season') && !!game.season && game.season.on;
      if (giftNow || seasonOn) {
        const gt = tile('gift', 'Rewards', giftNow ? giftSub(game.gift) : (v2 ? '' : 'Season ') + seasonSub(game.season).replace(/ /g, ''), () => go(giftNow ? 'gift' : 'season'), true);
        if (giftNow && game.gift.ready) gt.dataset.new = 'true';
      }
    }
    if (screens.has('bonus') && bonusOffered(game)) tile('bonus', 'Bonus', '+' + num(game.bonus.points) + ' pts', () => go('bonus'));
    if (miami && ex && ex.garagesTotal > 0 && screens.has('garages')) tile('garages', 'Garages', ex.garagesFound + ' / ' + ex.garagesTotal, () => go('garages'));
    if (miami && ex && ex.adventuresTotal > 0 && screens.has('adventures')) tile('adventures', 'Adventures', ex.adventuresDone + ' / ' + ex.adventuresTotal, () => go('adventures'));
    // The buy panel opens over the paused menu (systems/wallet.js); CLOSE comes back here.
    if (game.wallet && game.wallet.openShop) tile('shop', 'Weapons', game.wallet.ownedWeapons() + ' / ' + game.wallet.weaponCount + (v2 ? '' : ' owned'), () => game.wallet.openShop());
    // The loop (docs/LOOP.md): events and records, the Daily Three, the looks, the intro.
    const se = game.streetEvents;
    if (se && se.list.length) {
      const mc = medalCounts(loopOf(game.progress), se.slug);
      tile('records', 'Records', mc.any + ' / ' + se.list.length + (v2 ? '' : ' medals'), () => go('records'));
    }
    if (game.daily && game.daily.refresh) game.daily.refresh();
    if (game.daily && game.daily.picks.length) tile('daily', 'Daily Three', game.daily.doneCount + ' / 3' + (v2 ? '' : ' today'), () => go('daily'));
    if (game.custom) tile('customize', 'Customize', 'Paint and wheels', () => go('customize'));
    const tut = game.tutorial;
    // The reworked hub moves the intro to Settings > Game (rare) and adds Stats and Respawn (out of MORE).
    if (v2) {
      tile('stats', 'Stats', '', () => go('stats'));
      tile('respawn', 'Respawn', game.police && game.police.stars > 0 ? '150 pts' : '', respawnNow);
    } else if (tut && se && se.list.length) {
      if (tut.introOn) tile('intro', 'Skip intro', 'Guide lines off', () => { tut.skip(); render(); });
      else tile('intro', 'Replay intro', 'First five minutes', () => { tut.replay(); close(); });
    }
    const count = game.flight?.flags?.length || 0;
    if (!v2) tile('feedback', 'Report', count + (count === 1 ? ' flag' : ' flags') + ' this run', () => go('feedback'));
    if (v2) {
      const cols = h('div', 'rw-hub2-cols');
      for (const c of hubColumns(hubTmp.keys(), hubCols)) {
        const col = h('section', 'rw-hub2-col');
        col.dataset.col = c.id;
        if (c.ids.length > 4) col.dataset.many = 'true';
        col.appendChild(h('h3', 'rw-hub2-label', c.label));
        for (const id of c.ids) col.appendChild(hubTmp.get(id));
        cols.appendChild(col);
      }
      box.appendChild(cols);
      hubTmp.clear();
    } else box.appendChild(tiles);
    body.appendChild(box);
  }
  const markBtn = createMarkButton(root, game);
  const renderFeedbackPage = () => renderFeedback(body, game, { version, mark: markBtn, rerender: () => render() });

  // ---------- Stores: every walk-in store, how far, and a ROUTE button ----------
  function routeStore(row) {
    const it = game.interiors;
    if (it && it.route && it.route(row.id)) {
      close();
      if (game.hud && game.hud.toast) game.hud.toast('GPS set: ' + row.name + ', ' + row.distance, 3, 'info');
    }
  }
  function renderStores() {
    const box = h('div', 'rw-menu-stores');
    const rows = storeRows(storePins(), game.player ? game.player.x : 0, game.player ? game.player.z : 0);
    const hint = h('div', 'rw-menu-hint');
    hint.innerHTML = uiIcon('route');
    hint.appendChild(h('span', '', rows.length
      ? 'ROUTE sets the GPS. Inside, tap ENTER at the counter.'
      : 'The walk-in stores are on Ocean Drive in Miami Beach. Weapons can be bought from here.'));
    hint.dataset.role = 'stores-hint';
    box.appendChild(hint);
    for (const row of rows) {
      const el = h('div', 'rw-ui-row');
      el.dataset.store = row.id;
      const dot = h('i', 'rw-ui-dot');
      dot.innerHTML = uiIcon(STORE_ICON[row.id] || 'store');
      dot.style.color = row.color;
      const text = h('div');
      text.append(h('b', '', row.name), h('small', '', row.sells + ' · ' + row.distance));
      const b = h('button', 'rw-ui-btn rw-ui-primary');
      b.type = 'button';
      b.innerHTML = uiIcon('route');
      b.appendChild(h('span', '', 'Route'));
      b.setAttribute('aria-label', 'Route to ' + row.name + ', ' + row.distance);
      b.dataset.role = 'store-route';
      b.addEventListener('click', () => routeStore(row));
      el.append(dot, text, b);
      box.appendChild(el);
    }
    if (game.wallet && game.wallet.openShop) {
      const el = h('div', 'rw-ui-row');
      const dot = h('i', 'rw-ui-dot');
      dot.innerHTML = uiIcon('gun');
      const text = h('div');
      text.append(h('b', '', 'Weapons, right now'), h('small', '', game.wallet.ownedWeapons() + ' of ' + game.wallet.weaponCount + ' owned'));
      const b = h('button', 'rw-ui-btn', 'Buy');
      b.type = 'button';
      b.setAttribute('aria-label', 'Buy weapons now');
      b.dataset.role = 'stores-weapons';
      b.addEventListener('click', () => game.wallet.openShop());
      el.append(dot, text, b);
      box.appendChild(el);
    }
    body.appendChild(box);
    // Last: the first visit sets the flag, whose progress event draws the page again (flagging first drew it twice).
    flag('stores');
  }

  // ---------- Stats: the old Scores and Records on one page ----------
  function renderStats() {
    const p = game.progress;
    const sc = p.score;
    const live = game.score;
    const stats = h('div', 'rw-menu-stats');
    const add = (v, label) => { stats.appendChild(statTile(v, label)); };
    // Points is the one spendable balance (the HUD number); the lifetime score keeps its own line.
    if (game.wallet) add(num(game.wallet.balance), 'Points');
    add(num(live ? live.total : sc.total), 'Score earned');
    add(num(sc.sessionBest), 'Best session');
    add(sc.best.combo > 0 ? 'x' + sc.best.combo : '-', 'Best combo');
    add(sc.best.jump > 0 ? formatDistance(sc.best.jump) : '-', 'Longest jump');
    add(sc.best.airtime > 0 ? sc.best.airtime.toFixed(1) + ' s' : '-', 'Air time');
    add(sc.best.drift > 0 ? num(sc.best.drift) : '-', 'Best drift');
    add(sc.best.nearMiss > 0 ? String(Math.round(sc.best.nearMiss)) : '-', 'Near misses');
    add(formatMiles(p.stats.distance), 'Distance');
    add(String(Math.floor(p.stats.flights)), 'Flights');
    add(String(Math.floor(p.stats.races)), 'Races');
    const medalIds = Object.keys(p.medals).filter((k) => !isFlag(k));
    add(String(medalIds.length), 'Medals');
    const ex = game.explore && game.explore.counts ? game.explore.counts() : null;
    const seen = Object.keys(p.medals).filter((k) => k.startsWith('seen_')).length;
    add(ex && Number.isFinite(ex.percent) ? Math.round(ex.percent) + ' %' : String(seen), ex && Number.isFinite(ex.percent) ? 'Explored' : 'Areas seen');
    body.appendChild(stats);

    // Hidden spots: a found one shows its name.
    const foundIds = p.secrets && Array.isArray(p.secrets.found) ? p.secrets.found : [];
    const names = SECRET_DEFS.filter((d) => foundIds.includes(d.id)).map((d) => d.name);
    // At launch (one map) the line counts only the secrets this map holds, and hides when it holds none.
    const here = isLaunchMap(currentMap()) && game.city ? (game.city.secretSpots || []).map((s) => s.id) : null;
    const secFound = here ? foundIds.filter((id) => here.includes(id)).length : foundIds.length;
    const secTotal = here ? here.length : SECRET_DEFS.length;
    const line = h('p', '', 'Secrets ' + secFound + ' / ' + secTotal + (names.length ? ': ' + names.join(', ') : ''));
    line.dataset.role = 'secrets';
    if (secTotal > 0) body.appendChild(line);
    if (!here && foundIds.length >= SECRET_DEFS.length) body.appendChild(h('p', 'rw-menu-dim', GARAGE_NAME + ' unlocked: look for the lock-up garage on the map.'));
    // Hidden spots on the Miami maps (world/hiddenspots.js): listed only once one is found.
    const hs = game.hiddenSpots && game.hiddenSpots.names ? game.hiddenSpots.names() : [];
    if (hs.length) {
      const hl = h('p', '', 'Hidden spots ' + hs.length + ' / ' + game.hiddenSpots.total + ': ' + hs.join(', '));
      hl.dataset.role = 'hidden-spots';
      body.appendChild(hl);
    }
  }

  // ---------- Settings: four groups ----------
  function toggleRow(label, key, dflt = false) {
    const row = h('div', 'rw-menu-setting');
    row.appendChild(h('span', '', label));
    const on = typeof settings()[key] === 'boolean' ? settings()[key] : dflt;
    const b = button(on ? 'On' : 'Off', 'rw-menu-switch', () => {
      settings()[key] = !on;
      commit();
      render();
    }, label);
    b.setAttribute('role', 'switch');
    b.setAttribute('aria-checked', String(on));
    b.dataset.setting = key;
    row.appendChild(b);
    return row;
  }
  // A row of radio buttons: choices are [value, label]; onPick(value).
  function segRow(label, choices, current, attr, onPick) {
    const row = h('div', 'rw-menu-setting');
    row.appendChild(h('span', '', label));
    const seg = h('div', 'rw-menu-seg');
    seg.setAttribute('role', 'radiogroup');
    seg.setAttribute('aria-label', label);
    for (const [val, text] of choices) {
      const b = h('button', '', text);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(current === val));
      b.dataset[attr] = String(val);
      b.addEventListener('click', () => onPick(val));
      seg.appendChild(b);
    }
    row.appendChild(seg);
    return row;
  }
  function sliderRow(label, key, o) {
    const s = settings();
    const row = h('div', 'rw-menu-setting');
    row.appendChild(h('span', '', label));
    const val = h('span', 'rw-menu-value', '');
    const sl = document.createElement('input');
    sl.type = 'range';
    sl.min = String(o.min); sl.max = String(o.max); sl.step = String(o.step);
    const cur = Number.isFinite(s[key]) ? s[key] : o.dflt;
    sl.value = String(o.toUi(cur));
    val.textContent = o.text(Number(sl.value));
    // The filled part of the track (drawn by CSS from --p).
    const fill = () => sl.style.setProperty('--p', ((Number(sl.value) - o.min) / (o.max - o.min)) * 100 + '%');
    fill();
    sl.setAttribute('aria-label', o.aria || label);
    sl.dataset.setting = key;
    if (o.disabled) sl.disabled = true;
    sl.addEventListener('input', () => {
      settings()[key] = o.fromUi(Number(sl.value));
      if (o.after) o.after();
      val.textContent = o.text(Number(sl.value));
      fill();
      applySettings();
    });
    sl.addEventListener('change', () => commit());
    row.append(sl, val);
    return row;
  }
  const vol = (label, key, dflt) => sliderRow(label, key, {
    min: 0, max: 100, step: 1, dflt, toUi: (v) => Math.round(v * 100), fromUi: (v) => v / 100,
    text: (v) => v + '%', aria: label + ' volume',
  });
  const hourText = (x) => formatClock12(Math.floor(x) * 60 + Math.round((x - Math.floor(x)) * 60));
  // A row that opens another screen (shows an arrow).
  function goRow(label, valueText, role, id) {
    const row = h('div', 'rw-menu-setting');
    row.appendChild(h('span', '', label));
    const b = button(valueText, 'rw-menu-go', () => go(id), label + ': ' + valueText);
    b.dataset.role = role;
    row.appendChild(b);
    return row;
  }
  // The map being played (the city knows it; the island has no id).
  const currentMap = () => {
    const c = game.city;
    if (c) return c.mapId || (c.map ? 'miami' : 'island');
    try {
      return pickerCurrent(localStorage.getItem(MAP_CHOICE_KEY));
    } catch {
      return pickerCurrent(null);
    }
  };

  function renderSettings() {
    const s = settings();
    if (group === 'controls') {
      body.appendChild(segRow('Steering', STEER_CHOICES.map(([id, label]) => [id, label]), s.steering, 'steering', (id) => {
        // setSteering runs inside this tap, which tilt needs for its permission question.
        settings().steering = id; commit(); render();
      }));
      // The wheel style reads the thumb one of two ways (owner 2026-12-28, "a bit of both": both to try, the real wheel first).
      if (s.steering === 'wheel') body.appendChild(segRow('Wheel', [['turn', 'Turn it'], ['slide', 'Slide across']], s.wheelMode === 'slide' ? 'slide' : 'turn', 'wheelmode', (id) => { settings().wheelMode = id; commit(); render(); }));
      body.appendChild(sliderRow('Steering sensitivity', 'steerSensitivity', {
        min: 50, max: 150, step: 5, dflt: 1, toUi: (v) => Math.round(v * 100),
        fromUi: (v) => Math.max(0.5, Math.min(1.5, v / 100)), text: (v) => v + '%',
      }));
      body.appendChild(segRow('Handling', [['real', 'Real'], ['arcade', 'Arcade'], ['sim', 'Sim']], s.handling, 'handling', (id) => { settings().handling = id; commit(); render(); }));
      body.appendChild(goRow('Handling lab', PRESET_LABELS[validPreset(s.handlingPreset)], 'handlinglab', 'handlinglab'));
      body.appendChild(toggleRow('Left-handed', 'leftHanded'));
      body.appendChild(toggleRow('Invert flying stick', 'invertPitch'));
      // Button opacity: how see-through the on-screen controls are while untouched (a held one shows in full).
      body.appendChild(sliderRow('Button opacity', 'controlOpacity', {
        min: 40, max: 100, step: 5, dflt: 1, toUi: (v) => Math.round(v * 100),
        fromUi: (v) => Math.max(0.4, Math.min(1, v / 100)), text: (v) => v + '%',
      }));
      // Restore: steering, sensitivity, hands, stick, opacity and HUD size back to the defaults, with the
      // menu's one confirm pattern (Restore, then a red "Yes, restore" beside Cancel).
      body.appendChild(confirmRow('Restore', 'Yes, restore', () => {
        const st = settings();
        st.steering = 'wheel'; st.steerSensitivity = 1; st.leftHanded = false; st.invertPitch = false; st.hudSize = DEFAULT_HUD_SIZE; st.hud = 'minimal';
        delete st.controlOpacity; delete st.wheelMode;
        commit(); render();
      }, { id: 'restoreControls', role: 'restoreControls', text: 'Control defaults' }));
    } else if (group === 'sound') {
      if (typeof s.muteAll !== 'boolean') s.muteAll = false;
      // The old music on/off switch is gone: the Music slider at 0 is off.
      if (s.music === false) { s.music = true; s.musicVol = 0; }
      body.appendChild(vol('Master', 'master', 0.8));
      body.appendChild(toggleRow('Mute all', 'muteAll'));
      body.appendChild(vol('Music', 'musicVol', 0.5));
      body.appendChild(vol('Sound effects', 'sfxVol', 1));
      body.appendChild(vol('Ambience', 'ambVol', 1));
      // Car radio: Off and the four stations; a tap steps to the next.
      const row = h('div', 'rw-menu-setting');
      row.appendChild(h('span', '', 'Car radio'));
      const station = game.radio ? game.radio.station : s.station;
      const cur = stationInfo(station);
      const rb = button(cur.name, 'rw-menu-switch', () => {
        if (game.radio) game.radio.setStation(nextStation(game.radio.station, 1), false);
        else s.station = nextStation(s.station, 1);
        commit();
        render();
      }, 'Car radio station: ' + cur.name + '. Tap for the next one.');
      rb.dataset.setting = 'station';
      row.appendChild(rb);
      body.appendChild(row);
    } else if (group === 'game') {
      body.appendChild(toggleRow('Police chases', 'police', true));
      body.appendChild(toggleRow('Hard: you can get knocked out', 'mortal'));
      // No Blood row: the game has no blood at all (Teen rating). An old save's
      // setting is dropped on load (core/save.js).
      delete s.blood;
      // Street names: the small label under the minimap (src/ui/hud.js), on unless switched off.
      if (typeof s.streetLabel !== 'boolean') delete s.streetLabel;
      body.appendChild(toggleRow('Street names', 'streetLabel', true));
      // GPS arrows on road (systems/roadroute.js): the route drawn on the street while driving, on unless switched off.
      if (typeof s.roadArrows !== 'boolean') delete s.roadArrows;
      body.appendChild(toggleRow('GPS arrows on road', 'roadArrows', true));
      // The reworked menu moves the intro switch here from the hub (rarely used).
      const tut = game.tutorial;
      if (hubOn() && tut && game.streetEvents && game.streetEvents.list.length) {
        const row = h('div', 'rw-menu-setting');
        row.appendChild(h('span', '', 'Intro guide lines'));
        const b = button(tut.introOn ? 'Skip' : 'Replay', 'rw-menu-go', () => { if (tut.introOn) { tut.skip(); render(); } else { tut.replay(); close(); } }, tut.introOn ? 'Skip the intro' : 'Replay the intro');
        b.dataset.role = 'intro';
        row.appendChild(b);
        body.appendChild(row);
      }
      if (canChooseMap(currentMap())) body.appendChild(goRow('Map', mapName(currentMap()) || 'Miami', 'map', 'mapchoice'));
      // Only in the Android app with cloud saves built in (systems/cloudsave.js).
      if (game.cloud && game.cloud.available) body.appendChild(goRow('Cloud save', game.cloud.on ? 'On' : 'Off', 'cloud', 'cloud'));
      // Only in the Android app (systems/reminders.js): one come-back reminder a day at most, off until the player turns it on.
      const rem = game.reminders;
      if (rem && rem.available) {
        const row = h('div', 'rw-menu-setting');
        const lab = h('span', '', 'Gift reminders');
        row.appendChild(lab);
        const on = rem.on;
        const b = button(on ? 'On' : 'Off', 'rw-menu-switch', () => {
          b.disabled = true;
          (on ? rem.disable().then(() => true) : rem.enable()).then((ok) => {
            render();
            if (!ok) { const r2 = root.querySelector('[data-role="reminders-note"]'); if (r2) r2.textContent = 'Gift reminders: allow notifications for Palmjacked in Android settings'; }
          });
        }, 'Gift reminders: one a day at most');
        b.setAttribute('role', 'switch');
        b.setAttribute('aria-checked', String(on));
        b.dataset.role = 'reminders';
        lab.dataset.role = 'reminders-note';
        row.appendChild(b);
        body.appendChild(row);
      }
      body.appendChild(goRow('New game', 'Open', 'newgame', 'newgame'));
    } else {
      body.appendChild(segRow('HUD', [['minimal', 'Minimal'], ['full', 'Full']], s.hud, 'hud', (v) => { settings().hud = v; commit(); render(); }));
      // The reworked menu and slimmer MORE fan, on by default (owner 2026-12-18); Off brings back the classic menu.
      body.appendChild(toggleRow('New menu layout', 'newMenu', true));
      // HUD size (core/hudsize.js, 0.49.0): how big the buttons, the wheel and the HUD pills are drawn.
      body.appendChild(segRow('HUD size', [['small', 'Small'], ['medium', 'Medium'], ['large', 'Large']], s.hudSize || DEFAULT_HUD_SIZE, 'hudSize', (v) => { settings().hudSize = v; commit(); render(); }));
      const qRow = segRow('Graphics quality', [[0.75, 'Low'], [1, 'Normal'], [1.25, 'High']], s.quality, 'quality', (v) => { settings().quality = v; settings().qualityChosen = true; commit(); render(); });
      // The tier drawn now (render/graphics.js): the adaptive resolution and
      // shed detail move it under the chosen setting.
      const tn = game.graphics && game.graphics.tierNow ? game.graphics.tierNow() : null;
      const picked = s.quality <= 0.8 ? 'Low' : s.quality >= 1.2 ? 'High' : 'Normal';
      if (tn) qRow.firstChild.appendChild(h('span', 'rw-menu-tier' + (tn.name !== picked ? ' rw-menu-tier-down' : ''), tierText(tn, picked)));
      body.appendChild(qRow);
      if (typeof s.liveTime !== 'boolean') s.liveTime = true;
      body.appendChild(toggleRow('Live day and night', 'liveTime', true));
      body.appendChild(sliderRow('Time of day', 'timeOfDay', {
        min: 0, max: 23.5, step: 0.5, dflt: game.clock || 9, toUi: (v) => v, fromUi: (v) => v,
        text: hourText, disabled: s.liveTime, aria: 'Time of day',
      }));
      // Phone check (docs/PLAN_V1.md 4.2): the game drives itself for a minute, then plays eight
      // test sounds. It shares one row with the Sound test: with HUD size (0.49.0) the group had 7
      // rows and the last one fell below a 360 to 412 px high screen.
      const row = h('div', 'rw-menu-setting');
      row.appendChild(h('span', '', 'Checks'));
      const pair = h('span', 'rw-menu-pair');
      const pb = button('Phone check', 'rw-menu-go', startPhoneCheck, 'Phone check: a one minute drive and eight test sounds. Start');
      pb.dataset.role = 'phonecheck';
      pair.appendChild(pb);
      const sb = button('Sound test', 'rw-menu-go', () => go('soundtest'), 'Sound test: Open');
      sb.dataset.role = 'soundtest';
      pair.appendChild(sb);
      row.appendChild(pair);
      body.appendChild(row);
    }
  }

  // ---------- Accessibility: text size, reduce motion, high contrast, color-safe markers ----------
  function renderAccess() {
    const s = settings();
    const set = (k, v) => { settings()[k] = v; applySettings(); commit(); render(); };
    body.appendChild(segRow('HUD text size', [['normal', 'Normal'], ['large', 'Large']], TEXT_SIZES.includes(s.textSize) ? s.textSize : 'normal', 'textsize', (v) => set('textSize', v)));
    for (const [label, key] of [['Reduce motion', 'reduceMotion'], ['High contrast HUD', 'highContrast'], ['Color-safe markers', 'colorSafe']]) {
      const on = s[key] === true;
      const row = h('div', 'rw-menu-setting');
      row.appendChild(h('span', '', label));
      const b = button(on ? 'On' : 'Off', 'rw-menu-switch', () => set(key, !on), label);
      b.setAttribute('role', 'switch');
      b.setAttribute('aria-checked', String(on));
      b.dataset.setting = key;
      row.appendChild(b);
      body.appendChild(row);
    }
    body.appendChild(h('p', 'rw-menu-dim', 'Reduce motion: no camera shake or kick, no hit freeze. Color-safe markers add an arrow and a new palette to gates.'));
  }

  // ---------- Sound test: the eight numbered sounds of the Phone check ----------
  function renderSoundTest() {
    body.appendChild(h('p', 'rw-menu-dim', 'The Phone check drives a test car for ' + DRIVE_SECONDS + ' s, then plays these ' + SOUNDS.length + ' sounds, ' + SOUND_SECONDS + ' s each. Tap the number of any that sounds bad.'));
    const list = h('ol', 'rw-menu-sounds');
    list.dataset.role = 'sound-list';
    SOUNDS.forEach((name, i) => {
      const li = h('li');
      li.dataset.sound = String(i + 1);
      const text = h('div');
      text.append(h('b', '', name), h('span', 'rw-menu-note', SOUND_NOTES[i] || ''));
      li.append(h('span', 'rw-menu-num', String(i + 1)), text);
      list.appendChild(li);
    });
    body.appendChild(list);
    const go1 = button('Start the Phone check', 'rw-menu-primary', startPhoneCheck, 'Start the Phone check');
    go1.dataset.role = 'phonecheck-start';
    body.appendChild(go1);
  }

  // ---------- Handling lab: three presets, sensitivity, a test drive, a one-tap verdict ----------
  function renderHandlingLab() {
    const s = settings();
    body.appendChild(segRow('Preset', PRESETS.map((id) => [id, PRESET_LABELS[id]]), validPreset(s.handlingPreset), 'preset', (id) => {
      settings().handlingPreset = id; setHandlingPreset(id); commit(); render();
    }));
    body.appendChild(sliderRow('Steering sensitivity', 'steerSensitivity', {
      min: 50, max: 150, step: 5, dflt: 1, toUi: (v) => Math.round(v * 100),
      fromUi: (v) => Math.max(0.5, Math.min(1.5, v / 100)), text: (v) => v + '%',
    }));
    const row = h('div', 'rw-menu-setting');
    row.appendChild(h('span', '', 'Test drive'));
    const tb = button('Start', 'rw-menu-go', startLabDrive, 'Test drive: the sedan on a clear straight street, no traffic. Start');
    tb.dataset.role = 'labdrive';
    row.appendChild(tb);
    body.appendChild(row);
    const cur = validVerdict(s.handlingVerdict);
    body.appendChild(segRow('How it feels', VERDICTS.map((id) => [id, VERDICT_LABELS[id]]), cur, 'verdict', (id) => {
      settings().handlingVerdict = id; commit(); render();
    }));
  }

  // ---------- About: version, credits, map license, names, privacy ----------
  const aboutCodes = { open: false, last: null }; // the code box stays open, with its last answer, across redraws
  function renderAbout() {
    const box = h('div');
    fillAbout(document, box, {
      version: version || 'dev',
      ads: game.ads,
      // Hold the autosave so the page-hide save cannot write the old game back.
      onReset: () => { if (game.session && game.session.hold) game.session.hold(true); fullResetAndReload(); },
      // The testing profile's Unlimited money option takes effect at once (never outside the profile).
      onUnlimitedMoney: (on) => { game.unlimitedMoney = !!game.testMode && !!on; },
      // The code box (five taps on the version line): promo, place and developer codes (systems/codes.js).
      codes: game.codes,
      codeState: aboutCodes,
      onCode: (r) => { if (r.ok && r.kind === 'spot' && !r.stay) close(); },
      redraw: () => { if (opened && active === 'about') render(); },
    });
    body.appendChild(box);
  }

  // ---------- New game and Map choice (their own screens) ----------
  function renderNewGame() {
    body.appendChild(confirmRow('New game', 'Yes, new game', () => {
      const ses = game.session;
      if (ses && ses.newGame) ses.newGame();
      else if (game.newSession) game.newSession();
      close();
    }, { id: 'newgame', role: 'newgame', text: 'New game: back to the start street in your favorite car (the sedan if none is set). Parked cars are cleared. Score, medals and found garages are kept.' }));
    body.appendChild(confirmRow('Erase all progress', 'Yes, erase everything', () => {
      economy.reset();
      render();
    }, { id: 'reset', role: 'reset', danger: true, text: 'Erase all progress: score, medals, secrets, garages, adventures and settings.' }));
  }
  // One tap on a map: the place on this map is saved, then the page reloads
  // behind the loading veil (the region's data loads with the page).
  function renderMapChoice() {
    body.appendChild(h('p', 'rw-menu-dim', 'Pick a map. Your place on each map is kept.'));
    fillMapPicker(document, body, {
      current: currentMap(),
      onPick: (id) => {
        switchMap(document, id, { before: () => { if (game.saveSession) game.saveSession(); commit(); } });
      },
    });
  }
  // Travel: every region, tap to go (refused while wanted).
  function renderTravel() {
    const note = h('p', 'rw-menu-dim', 'Travel keeps your car. On foot, in a boat or a plane you arrive at the start place.');
    body.appendChild(note);
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'travel-msg';
    body.appendChild(msg);
    fillMapPicker(document, body, {
      current: currentMap(), regionsOnly: true, hint: 'Tap to travel',
      onPick: (id) => {
        const why = game.session && game.session.travelTo ? game.session.travelTo(id) : '';
        if (why) msg.textContent = why;
      },
    });
  }

  // ---------- Records (docs/LOOP.md section c) ----------
  const triesText = (n) => (n === 1 ? '1 try' : n + ' tries');
  const medalDot = (m) => {
    const d = h('i', 'rw-lp-medal' + (m ? ' rw-lp-' + m : ''));
    d.setAttribute('aria-hidden', 'true');
    return d;
  };
  function routeTo(ev) {
    if (game.streetEvents) game.streetEvents.track(ev);
    close();
  }
  function renderRecords() {
    const L = loopOf(game.progress);
    const se = game.streetEvents;
    const here = se ? se.slug : '';
    const stats = h('div', 'rw-menu-stats');
    stats.dataset.role = 'records-stats';
    const add = (v, label) => { stats.appendChild(statTile(v, label)); };
    const mc = medalCounts(L), mh = medalCounts(L, here);
    add(num(L.flow[here] || 0), 'Best Flow run, this map');
    add(num(bestFlow(L)), 'Best Flow run, all maps');
    add(mh.gold + ' / ' + mh.silver + ' / ' + mh.bronze, 'Gold / silver / bronze, this map');
    add(mc.any + '', 'Medals won');
    add(num(L.totals.banked), 'Flow points banked');
    add(L.best.tier > 1 ? 'x' + Math.round(L.best.tier) : '-', 'Best Flow multiplier');
    add(L.best.mph > 0 ? Math.round(L.best.mph) + ' mph' : '-', 'Top speed');
    add(L.best.jumpFt > 0 ? Math.round(L.best.jumpFt) + ' ft' : '-', 'Longest jump');
    add(num(L.totals.nearMiss + L.totals.passes), 'Near misses');
    add(num(L.totals.smashes), 'Things smashed');
    add(L.driven.length + ' / ' + Object.keys(VEHICLE_SPECS).length, 'Vehicles driven');
    add(formatMiles(L.dist[here] || 0), 'Distance on this map');
    body.appendChild(stats);
    // The longest 5-star run (DESIGN_PLAY.md 3.4): one line under the tiles, the longest time held at 5 stars.
    const most = h('p', 'rw-menu-dim', 'Longest at 5 stars: ' + (L.wanted > 0 ? wantedText(L.wanted) : 'never reached 5 stars yet'));
    most.dataset.role = 'records-wanted';
    body.appendChild(most);
    // The chase records (core/chasereport.js): the longest getaway, the most cops wiped out in one chase.
    const chase = h('p', 'rw-menu-dim', 'Longest getaway: ' + (L.getaway > 0 ? wantedText(L.getaway) : 'none yet') +
      '  \u00b7  Most police cars stopped in one chase: ' + (L.chaseWipes > 0 ? L.chaseWipes : 0));
    chase.dataset.role = 'records-chase';
    body.appendChild(chase);

    // Three closest medals, each with a button that sets the GPS on its gate.
    if (se && se.list.length) {
      body.appendChild(h('div', 'rw-menu-group', 'Closest medals'));
      for (const ev of closestMedals(L, se.list, 3)) {
        const r = L.events[ev.id] || null;
        const want = nextMedal(r ? r.m : '');
        const row = h('div', 'rw-lp-row');
        row.dataset.event = ev.id;
        const name = h('span', '', '');
        name.append(medalDot(r ? r.m : ''), document.createTextNode(cap(ev.name)));
        // a try without a value (a fail) is still shown: "2 tries · bronze 52 ft"
        const tgt = h('i', '', (r && Number.isFinite(r.b) ? valueText(ev.tpl, r.b) + ' \u2192 ' : r && r.n > 0 ? triesText(r.n) + ' \u00b7 ' : '') + want + ' ' + valueText(ev.tpl, ev.targets[want]));
        const b = button('Route', '', () => routeTo(ev), 'Route to ' + ev.name);
        b.dataset.role = 'route';
        row.append(name, tgt, b);
        body.appendChild(row);
      }
    }
    // Every region (only this one's gates are loaded; the others show what is saved).
    body.appendChild(h('div', 'rw-menu-group', 'By region'));
    const table = h('table', 'rw-lp-table');
    table.dataset.role = 'records-regions';
    const head = h('tr');
    for (const t of ['Region', 'Gold', 'Silver', 'Bronze', 'Best flow', 'Miles']) head.appendChild(h('th', '', t));
    table.appendChild(head);
    for (const slug of REGION_SLUGS) {
      const c = medalCounts(L, slug);
      if (slug !== here && !c.tried && !(L.flow[slug] > 0) && !(L.dist[slug] > 0) && (slug === 'miami' || slug === 'island')) continue;
      const tr = h('tr');
      tr.dataset.here = String(slug === here);
      for (const t of [REGION_NAMES[slug], c.gold, c.silver, c.bronze, num(L.flow[slug] || 0), formatMiles(L.dist[slug] || 0).replace(' mi', '')]) tr.appendChild(h('td', '', String(t)));
      table.appendChild(tr);
    }
    const all = h('tr');
    for (const t of ['Overall', mc.gold, mc.silver, mc.bronze, num(bestFlow(L)), formatMiles(totalDistance(L)).replace(' mi', '')]) all.appendChild(h('td', '', String(t)));
    table.appendChild(all);
    body.appendChild(table);
    // Medals by event, template by template.
    if (se) {
      for (const row of boardRows(L, se.list)) {
        body.appendChild(h('div', 'rw-menu-group', row.title + '  ' + (row.gold + row.silver + row.bronze) + ' / ' + row.total));
        for (const it of row.items) {
          const line = h('div', 'rw-lp-row');
          line.dataset.event = it.ev.id;
          const name = h('span', '', '');
          name.append(medalDot(it.medal), document.createTextNode(cap(it.ev.tpl === 'dash' ? it.ev.name : it.ev.street)));
          const best = h('i', '', Number.isFinite(it.best) ? valueText(row.tpl, it.best) : it.tries > 0 ? triesText(it.tries) + ' \u00b7 bronze ' + valueText(row.tpl, it.ev.targets.bronze) : 'gold ' + valueText(row.tpl, it.ev.targets.gold));
          const b = button('Route', '', () => routeTo(it.ev), 'Route to ' + it.ev.name);
          line.append(name, best, b);
          body.appendChild(line);
        }
      }
    }
  }

  // ---------- Daily Three (docs/LOOP.md section d) ----------
  function renderLastResult() {
    const lr = game.story && game.story.lastResult;
    if (!lr || !lr.lines) { body.appendChild(h('p', 'rw-menu-dim', 'No story result yet.')); return; }
    const head = h('p', '', (lr.title ? lr.title + ': ' : '') + lr.lines[0]);
    head.dataset.role = 'lastresult-medal';
    body.appendChild(head);
    for (let i = 1; i < lr.lines.length; i++) if (lr.lines[i]) body.appendChild(h('p', 'rw-menu-dim', lr.lines[i]));
  }

  function renderDaily() {
    const d = game.daily;
    if (d && d.refresh) d.refresh();
    if (!d || !d.picks.length) { body.appendChild(h('p', 'rw-menu-dim', 'No daily events on this map.')); return; }
    const st = d.state;
    // Three pips for today's three and a calendar badge for the days played (D 2026-12-30: pictures, not sentences).
    const top = h('div', 'rw-dy-top');
    top.dataset.role = 'daily-streak';
    top.setAttribute('aria-label', 'Three events a day, each with a twist. Days played: ' + st.streak + '.');
    const pips = h('span', 'rw-dy-pips');
    for (let i = 0; i < 3; i++) { const pp = h('i', st.done[i] ? 'rw-dy-on' : ''); pips.appendChild(pp); }
    const days = h('span', 'rw-dy-days');
    days.innerHTML = pic('calendar');
    days.appendChild(document.createTextNode(st.streak + (st.streak === 1 ? ' day' : ' days')));
    top.append(pips, h('span', 'rw-dy-count', st.done.filter(Boolean).length + ' / 3'), days);
    body.appendChild(top);
    const msg = h('p', 'rw-menu-dim', '');
    msg.dataset.role = 'daily-msg';
    const L = loopOf(game.progress);
    for (const p of d.picks) {
      const card = h('div', 'rw-lp-card');
      card.dataset.slot = String(p.slot);
      card.dataset.done = String(!!st.done[p.slot]);
      const text = h('div');
      const r = L.events[p.ev.id] || null;
      // A round picture per kind (easy, skill, mayhem), then the two targets as medal dots.
      const art = h('span', 'rw-dy-art rw-dy-g' + p.slot);
      art.innerHTML = pic(st.done[p.slot] ? 'check' : ['gauge', 'target', 'burst'][p.slot] || 'star');
      card.appendChild(art);
      const sub = h('span', 'rw-dy-sub');
      sub.setAttribute('aria-label', cap(p.ev.name) + '. Bronze ' + valueText(p.ev.tpl, p.ev.targets.bronze) + ', gold ' + valueText(p.ev.tpl, p.ev.targets.gold) + (r && r.m ? '. Yours: ' + r.m : '') + '.');
      sub.append(h('i', 'rw-lp-bronze'), valueText(p.ev.tpl, p.ev.targets.bronze), h('i', 'rw-lp-gold'), valueText(p.ev.tpl, p.ev.targets.gold));
      if (r && r.m) sub.append(h('em', '', 'You: ' + r.m));
      text.append(h('b', '', TEMPLATE_INFO[p.ev.tpl].title + ' ' + p.twist.text), sub);
      const b = button(st.done[p.slot] ? 'Again' : 'Go', st.done[p.slot] ? '' : 'rw-menu-primary', () => {
        const why = d.go(p.slot);
        if (why) msg.textContent = why; else close();
      }, 'Go: ' + p.ev.name + ' ' + p.twist.text);
      b.dataset.role = 'daily-go';
      card.append(text, b);
      body.appendChild(card);
    }
    body.appendChild(msg);
  }

  // ---------- Customize (docs/LOOP.md section f) ----------
  function renderCustomize() {
    const C = game.custom;
    const v = game.player && game.player.vehicle;
    if (!C || !v || v.kind !== 'car') {
      const p = h('p', 'rw-menu-dim', 'Get in a car to change its look. Every look is free and is kept for that kind of car.');
      p.dataset.role = 'customize-none';
      body.appendChild(p);
      return;
    }
    const id = v.spec.id;
    const look = C.lookFor(id);
    const group = (label, key, options, swatch) => {
      body.appendChild(h('div', 'rw-menu-group', label));
      const row = h('div', 'rw-lp-opts');
      row.setAttribute('role', 'radiogroup');
      row.setAttribute('aria-label', label);
      row.dataset.look = key;
      options.forEach((o, k) => {
        if (!o) return; // a story paint not handed over yet
        const i = key === 'paint' ? k - 1 : k;
        const name = key === 'paint' && k === 0 ? 'Stock' : o[0];
        const open = C.open(key, i);
        const b = h('button', swatch && k > 0 ? 'rw-lp-sw' : '', swatch && k > 0 ? '' : (open ? name : name + ' (' + lockText(key, i) + ')'));
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', String((key === 'finish' ? lookFinish(look, v.color) : look[key]) === i));
        b.setAttribute('aria-label', name + (open ? '' : ', locked: ' + lockText(key, i)));
        b.dataset.opt = String(i);
        if (swatch && k > 0) b.style.backgroundColor = '#' + o[1].toString(16).padStart(6, '0');
        if (!open) b.disabled = true;
        b.addEventListener('click', () => { if (key === 'finish') C.setFinish(id, i, v.color); else C.set(id, key, i); render(); });
        row.appendChild(b);
      });
      body.appendChild(row);
    };
    // The story's paints (DESIGN_PLAY.md 3.3) show once handed over; their index follows the free ones, then the brand paints.
    group('Paint', 'paint', [['Stock', 0]].concat(PAINTS, STORY_PAINTS.map((p, j) => (C.open('paint', PAINTS.length + j) ? p : null)), BRAND_PAINTS, SEASON_PAINTS.map((p, j) => (C.open('paint', SEASON_BASE + j) ? p : null))), true);
    group('Finish', 'finish', FINISHES, false);
    group('Wheels', 'wheels', WHEELS, false);
    group('Window tint', 'tint', TINTS, false);
    group('Decal', 'decal', DECALS, false);
    const reset = button('Back to stock', '', () => { C.reset(id); render(); }, 'Back to the stock look');
    reset.dataset.role = 'look-reset';
    body.appendChild(reset);
    if (game.tuning) body.appendChild(h('p', 'rw-menu-dim', 'Engine, brakes, tires and body kits: Tune at any garage or at the Coral Motors counter. A locked finish or wheel can be bought there with points too.'));
  }

  // ---------- Help ----------
  function renderHelp() {
    const inv = settings().invertPitch;
    const sections = [
      ['Driving', ['Turn the steering wheel on the left with your thumb (or pick buttons, tilt or a slider under Settings). Use the pedals for gas and brake.',
        'Ease off the gas to turn in sharper. Hold the brake when stopped to reverse.',
        'Hold the handbrake to slide round tight corners, then let go to straighten up.']],
      ['Boating', ['Throttle up to plane across the water. Steer gently; boats keep sliding after you turn.',
        'Pull up to a pier to get out.']],
      ['Flying a plane', ['Hold THRUST to speed up and keep the stick level until you are fast (about 70 mph in the seaplane), then push it up to climb.',
        inv ? 'Pull the stick down to climb and push it up to dive (the inverted stick setting is on).'
          : 'Push the stick up to climb and pull it down to dive (change this under Settings).',
        'Push the stick left or right to bank and turn. Ease off before landing and touch down gently.']],
      ['Helicopter', ['Raise the lift to take off and lower it to land. The stick moves you around and turns the nose.',
        'Heavy helicopters are slower to turn, so plan ahead.']],
      ['Getting in and out', ['Walk up to any craft and tap ENTER. Tap ENTER again to get out once you are slow enough.']],
      ['Map and races', ['Open the map to place a waypoint and see race starts.',
        'Finish races and challenges for medals and points.']],
      ['Flow and events', ['Near misses, clean passes, drifts, air time, smashes, wrecks and escapes fill the Flow bar under the score; a full bar raises the multiplier, up to x5. Stop anywhere with no stars to bank the run. A hard crash costs two steps and a fifth of the run; a wreck costs half of it.',
        'Drive through a glowing gate to start its event: bronze, silver and gold. RETRY puts you back at the gate. Pause shows Records, the Daily Three and Customize.']],
      ['Points', ['Points are the only currency: there is no real money in Palmjacked. The number at the top is what you can spend.',
        'Earn them by driving with style, events, jobs, medals and discoveries. Points in your total never expire and are never taken away; only part of a run that is not banked yet can be lost in a crash or a wreck. A new game starts with 2,500 welcome points.',
        'Spend them at Coral Motors, the shops, garages and the fuel and ammo screens. Your lifetime score, records and medals never go down when you spend.',
        videosOn(game) ? 'An optional video can refill fuel or ammo, double a job reward or count toward some cars and looks. Videos are never required and points always work too.'
          : 'This version shows no videos or ads.']],
      ['Scores', ['Race and stunt medals and street event medals pay points straight into the score.',
        (game.city && game.city.texts && game.city.texts.fleet) || 'The jet, stunt plane, heavy helicopter and yacht wait at Gullwing Airfield and Saltyard Marina.']],
    ];
    const aboutRow = goRow('About Palmjacked', 'Open', 'about', 'about');
    aboutRow.firstChild.style.minWidth = '0';
    body.appendChild(aboutRow);
    for (const [t, items] of sections) {
      body.appendChild(h('div', 'rw-menu-group', t));
      const ul = h('ul');
      for (const i of items) ul.appendChild(h('li', '', i));
      body.appendChild(ul);
    }
    body.appendChild(h('div', 'rw-menu-group', 'Credits'));
    const credit = h('p', 'rw-menu-dim', CREDIT);
    credit.dataset.role = 'map-credit';
    body.appendChild(credit);
    const hcredit = h('p', 'rw-menu-dim', HEIGHT_CREDIT);
    hcredit.dataset.role = 'height-credit';
    body.appendChild(hcredit);
    const rcredit = h('p', 'rw-menu-dim', RECORD_CREDIT);
    rcredit.dataset.role = 'record-credit';
    body.appendChild(rcredit);
    const ver = h('p', 'rw-menu-dim', 'Palmjacked ' + version);
    ver.dataset.role = 'version';
    body.appendChild(ver);
  }

  // ---------- screens ----------
  const BUILTIN = {
    resume: { title: 'Paused', render: renderResume },
    stores: { title: 'Stores', render: renderStores },
    stats: { title: 'Stats', render: renderStats },
    settings: { title: 'Settings', render: renderSettings },
    help: { title: 'Help', render: renderHelp },
    about: { title: 'About', render: renderAbout },
    soundtest: { title: 'Sound test', render: renderSoundTest },
    access: { title: 'Accessibility', render: renderAccess },
    handlinglab: { title: 'Handling lab', render: renderHandlingLab },
    newgame: { title: 'New game', render: renderNewGame },
    mapchoice: { title: 'Map', render: renderMapChoice },
    travel: { title: 'Travel', render: renderTravel },
    records: { title: 'Records', render: renderRecords },
    daily: { title: 'Daily Three', render: renderDaily },
    lastresult: { title: 'Last result', render: renderLastResult },
    customize: { title: 'Customize', render: renderCustomize },
    feedback: { title: 'Run report', render: renderFeedbackPage },
  };
  const screenOf = (id) => BUILTIN[id] || screens.get(id) || null;
  const isTop = (id) => TABS.some(([t]) => t === id);

  // The rail tab a screen sits under (its own when it is one).
  const railOf = (id) => (isTop(id) ? id : (parents.get(id) && isTop(parents.get(id)) ? parents.get(id) : (id === 'newgame' || id === 'mapchoice' || id === 'soundtest' || id === 'handlinglab' || id === 'access' ? 'settings' : (id === 'about' ? 'help' : 'resume'))));
  function render() {
    const top = body.scrollTop;
    body.textContent = '';
    const sc = screenOf(active) || BUILTIN.resume;
    const railId = railOf(active);
    for (const [id] of TABS) {
      tabButtons[id].setAttribute('aria-selected', String(id === railId));
      tabButtons[id].tabIndex = id === railId ? 0 : -1;
    }
    const inSettings = active === 'settings';
    const v2 = hubOn();
    el.classList.toggle('rw-menu-v2', v2);
    headBack.style.display = v2 && active !== 'resume' ? '' : 'none';
    hubHead.style.display = v2 && active === 'resume' ? '' : 'none';
    groupBar.style.display = inSettings ? '' : 'none';
    accessBtn.style.display = inSettings ? '' : 'none';
    title.style.display = inSettings ? 'none' : '';
    title.textContent = active === 'customize' && game.player && game.player.vehicle && game.player.vehicle.spec ? 'Customize: ' + game.player.vehicle.spec.label : sc.title;
    // The color card look carries into every screen: its head takes its card's color and shows its picture.
    const sect = v2 && active !== 'resume' && !inSettings ? SCREEN_CARD[active] || '' : '';
    if (sect) el.dataset.section = sect; else delete el.dataset.section;
    const tp = sect ? menuPic(SCREEN_PIC[active] || active) : '';
    if (tp) title.insertAdjacentHTML('afterbegin', tp);
    // Customize steps aside (the car shows while its look changes) and keeps a Done button in its head.
    const see = active === 'customize';
    el.classList.toggle('rw-menu-see', see);
    if (see !== !!doneBtn.parentNode) { if (see) head.appendChild(doneBtn); else doneBtn.remove(); }
    for (const [id] of GROUPS) {
      groupButtons[id].setAttribute('aria-selected', String(id === group));
      groupButtons[id].tabIndex = id === group ? 0 : -1;
    }
    const atTop = isTop(active) && !parents.has(active);
    back.setAttribute('aria-label', atTop ? 'Resume game' : 'Back');
    back.dataset.mode = atTop ? 'resume' : 'back';
    backWord.textContent = atTop ? 'Play' : 'Back';
    // The same balance the HUD shows (systems/wallet.js); without a wallet, the lifetime score.
    const goalOn = isTop(active) && !parents.has(active) && !inSettings && !game.testMode && !!game.progress && !!game.progress.wallet;
    goalEl.style.display = goalOn ? '' : 'none';
    if (goalOn) {
      const gl = nextGoal(game.progress.wallet, game.progress.score ? game.progress.score.total : 0, GOAL);
      const nx = gl.next;
      goalEl.setAttribute('aria-label', gl.text);
      goalCar.style.display = goalName.style.display = goalBar.style.display = goalPts.style.display = nx ? '' : 'none';
      if (nx) {
        goalCar.style.display = 'flex';
        goalName.textContent = nx.name;
        goalFill.style.width = Math.round(Math.min(1, nx.price > 0 ? (nx.price - nx.short) / nx.price : 1) * 100) + '%';
        goalBar.classList.toggle('rw-goal-full', !(nx.short > 0));
        goalPts.textContent = nx.short > 0 ? num(nx.price - nx.short) + ' / ' + num(nx.price) : 'Ready';
      }
      goalNum.textContent = gl.owned + ' / ' + gl.of;
    }
    pointsEl.style.display = inSettings ? 'none' : '';
    pointsEl.textContent = num(game.wallet ? game.wallet.balance : game.score ? game.score.total : game.progress.score.total) + ' pts';
    if (screenOf(active) === BUILTIN[active]) sc.render();
    else sc.render(body, api);
    // In a garage, in a car: the way to its look.
    if (active === 'garage' && game.custom && game.player && game.player.vehicle && game.player.vehicle.kind === 'car') {
      const row = goRow('Look of this car', 'Customize', 'garage-customize', 'customize');
      body.appendChild(row);
    }
    // In a garage: the Tuning screen (systems/tuning.js) for the car the player is in or came in.
    if (active === 'garage' && game.tuning && game.tuning.target) {
      const row = h('div', 'rw-menu-setting');
      row.appendChild(h('span', '', 'Engine, brakes, body kit'));
      const b = button('Tune', 'rw-menu-go', () => game.tuning.open('garage'), 'Tune this car');
      b.dataset.role = 'garage-tune';
      row.appendChild(b);
      body.appendChild(row);
    }
    body.scrollTop = top;
  }

  function show(id) {
    if (!screenOf(id)) id = 'resume';
    if (id !== active) { body.scrollTop = 0; armed = null; }
    active = id;
    render();
  }
  // Open a screen from another screen: Back returns to where it came from.
  function go(id) {
    if (!screenOf(id)) return;
    const from = active;
    if (id !== from) parents.set(id, from);
    show(id);
  }
  function goBack() {
    const p = parents.get(active);
    if (p && screenOf(p)) { parents.delete(active); show(p); } else close();
  }

  rail.addEventListener('keydown', (e) => {
    const i = TABS.findIndex(([id]) => id === active);
    let n = -1;
    if (e.key === 'ArrowDown' || e.key === 'ArrowRight') n = (i + 1) % TABS.length;
    if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') n = (i + TABS.length - 1) % TABS.length;
    if (n < 0) return;
    e.preventDefault();
    parents.delete(TABS[n][0]);
    show(TABS[n][0]);
    tabButtons[TABS[n][0]].focus();
  });

  // Closing fades for TOKENS.motion.close ms (CSS, opacity only; it takes no taps) and then the sheet is gone.
  let closeTimer = 0;
  function endClosing() {
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = 0;
    el.classList.remove('rw-menu-closing');
    if (!opened) el.classList.remove('rw-menu-see');
  }
  // The tap that opened the menu does not press what appears under it (core/tapguard.js).
  let pressedHere = false;
  el.addEventListener('pointerdown', () => { pressedHere = true; }, true);
  el.addEventListener('click', (e) => {
    if (!carriedTap(e.detail || 0, pressedHere)) return;
    e.stopPropagation();
    e.preventDefault();
  }, true);
  function reveal(id) {
    if (!opened) pressedHere = false;
    opened = true;
    endClosing();
    el.classList.add('rw-menu-open');
    if (game.touch && game.touch.setVisible) game.touch.setVisible(false);
    if (id && id !== active) parents.delete(id);
    show(id || active);
    const f = (isTop(active) ? tabButtons[active] : back);
    f.focus({ preventScroll: true });
  }
  function hide() {
    if (!opened) return;
    opened = false;
    armed = null;
    parents.clear();
    el.classList.remove('rw-menu-open');
    el.classList.add('rw-menu-closing');
    if (closeTimer) clearTimeout(closeTimer);
    closeTimer = setTimeout(endClosing, TOKENS.motion.close + 20);
    if (game.touch && game.touch.setVisible) game.touch.setVisible(true);
  }
  // open() with no id (or a pause) shows the hub; open(id) any screen by id.
  function open(id) {
    reveal(id || 'resume');
    if (!game.paused) {
      game.paused = true;
      game.events.emit('pause', true);
    }
  }
  function close() {
    hide();
    if (game.paused) {
      game.paused = false;
      game.events.emit('pause', false);
    }
  }

  game.events.on('pause', (v) => {
    if (v) { if (!opened && !(game.hiddenSpots && game.hiddenSpots.isOpen())) reveal('resume'); } else hide(); // a hidden spot's minigame pauses without the menu
  });
  const refresh = () => { if (opened) render(); };
  game.events.on('progress', refresh);
  game.events.on('scoreBanked', refresh);

  // First run: ask once how the player wants to steer. Pauses the game
  // while the question is up; remembered in the save. Returns true if shown.
  let ask = null;
  // The first drive asks nothing (0.26.0): once, a short toast names the
  // steering in use and where to change it. Marks the question as seen.
  function noteSteering() {
    const medals = game.progress.medals;
    if (medals.hint_steer === 'bronze') return false;
    medals.hint_steer = 'bronze';
    commit();
    const id = settings().steering || 'wheel';
    // Plain words for a new player (first-player QA: "Wheel steering (see Settings)" was jargon).
    const how = { wheel: 'Drag the wheel to steer', buttons: 'Hold the arrows to steer', tilt: 'Tilt your phone to steer', slider: 'Slide your thumb on the pad to steer' }[id] || 'Drag the wheel to steer';
    if (game.hud && game.hud.toast) game.hud.toast(how + '. Other ways in Settings.', 4, 'info');
    return true;
  }
  function maybeAskSteering() {
    const medals = game.progress.medals;
    if (medals.hint_steer === 'bronze' || ask || opened) return false;
    const wasPaused = game.paused;
    game.paused = true;
    if (game.touch && game.touch.setVisible) game.touch.setVisible(false);
    ask = h('div', 'rw-menu rw-menu-ask');
    ask.setAttribute('role', 'dialog');
    ask.setAttribute('aria-modal', 'true');
    ask.setAttribute('aria-label', 'Choose steering');
    const box = h('div', 'rw-menu-askbox');
    box.appendChild(h('h2', '', 'How do you want to steer?'));
    box.appendChild(steeringChooser(settings().steering, (id) => {
      medals.hint_steer = 'bronze';
      settings().steering = id;
      commit();
      ask.remove();
      ask = null;
      if (game.touch && game.touch.setVisible) game.touch.setVisible(true);
      if (!wasPaused) game.paused = false;
    }));
    box.appendChild(h('p', 'rw-menu-dim', 'You can change this any time under Settings.'));
    ask.appendChild(box);
    root.appendChild(ask);
    const first = ask.querySelector('[aria-checked="true"]') || ask.querySelector('button');
    if (first) first.focus({ preventScroll: true });
    return true;
  }

  // The four steering styles as big radio buttons; onPick(style) on tap.
  function steeringChooser(current, onPick) {
    const grid = h('div', 'rw-menu-steer');
    grid.setAttribute('role', 'radiogroup');
    grid.setAttribute('aria-label', 'Steering style');
    for (const [id, label, desc] of STEER_CHOICES) {
      const b = h('button', 'rw-menu-btn rw-menu-choice');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-checked', String(current === id));
      b.setAttribute('aria-label', label + ' steering: ' + desc);
      b.dataset.steering = id;
      b.append(h('b', '', label), h('span', '', desc));
      b.addEventListener('click', () => onPick(id));
      grid.appendChild(b);
    }
    return grid;
  }

  return {
    open, close, isOpen: () => opened, maybeAskSteering, noteSteering, isAsking: () => !!ask,
    // W11 and others add screens: { id, title, render(body, api) }. Returns a remover.
    registerScreen(def) {
      if (!def || typeof def.id !== 'string' || typeof def.render !== 'function' || BUILTIN[def.id]) return () => {};
      const s = { id: def.id, title: String(def.title || def.id), render: def.render };
      screens.set(s.id, s);
      return () => { if (screens.get(s.id) === s) screens.delete(s.id); };
    },
    screen: () => active,
    /** Android Back inside the menu: a sub-screen goes to its parent (else its rail tab), a top tab to the hub. False at the hub (the app may leave). */
    back() {
      if (!opened || active === 'resume') return false;
      const p = parents.get(active);
      const to = p && screenOf(p) ? p : (isTop(active) ? 'resume' : railOf(active));
      parents.delete(active);
      show(to);
      return true;
    },
  };
}
