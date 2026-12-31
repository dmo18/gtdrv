// Story cards (docs/DESIGN_PLAY.md 3.6, package 3): the briefing card (the
// giver's initials in a colored circle, the mission's two lines, START),
// the result card (medal, time, what you got; a tap or 4 s closes it) and
// the small SKIP offered after 3 misses at one checkpoint. Nothing here is
// permanent: every part is hidden until the story system shows it, and
// none of it is a touch control (the button caps of scripts/ui-test.mjs
// count .rw-touch .rw-btn only). Returns null without a document.

import { createZoneKeeper } from './hudzones.js';

const CSS = `
.rw-story-brief, .rw-story-result, .rw-story-skip {
  --rw-st: env(safe-area-inset-top, 0px);
  font-family: "Outfit", system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
  color: #f6efe6; box-sizing: border-box; -webkit-user-select: none; user-select: none;
}
.rw-story-off { display: none !important; }
.rw-story-brief { position: absolute; left: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)) + 172px); top: calc(var(--rw-st) + 120px); z-index: 23; pointer-events: auto;
  display: flex; align-items: center; gap: 10px; width: min(400px, calc(100vw - 172px - 280px)); min-width: 250px; padding: 8px 10px 8px 10px; border-radius: 16px;
  background: rgba(24, 18, 15, 0.9); border: 1px solid rgba(246, 239, 230, 0.25); border-top: 4px solid #ffc83d; box-shadow: 0 6px 24px rgba(0, 0, 0, 0.5); }
.rw-story-face { flex: none; width: 44px; height: 44px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
  font: 900 16px/1 system-ui, sans-serif; letter-spacing: 0.02em; color: #1a120d; border: 2px solid #f6efe6; box-shadow: 0 2px 6px rgba(0, 0, 0, 0.45); }
.rw-story-text { flex: 1; min-width: 0; text-align: left; }
.rw-story-text h2 { margin: 0; font-size: 13px; line-height: 1.15; letter-spacing: 0.05em; text-transform: uppercase; color: #ffe39a;
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rw-story-line { font-size: 12px; line-height: 1.2; color: rgba(246, 239, 230, 0.9); display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.rw-story-go { flex: none; min-width: 92px; min-height: 56px; padding: 0 14px; border-radius: 14px; cursor: pointer; touch-action: manipulation;
  font: 900 20px/1 system-ui, sans-serif; letter-spacing: 0.08em; color: #2a1d05; background: #ffc83d; border: 2px solid #fff1c4; box-shadow: 0 2px 8px rgba(0, 0, 0, 0.4); }
.rw-story-result { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); z-index: 30; pointer-events: auto; cursor: pointer;
  width: min(300px, 70vw); padding: 12px 16px 12px; border-radius: 18px; text-align: center; background: rgba(24, 18, 15, 0.92);
  border: 1px solid rgba(246, 239, 230, 0.25); border-top: 4px solid #ffc83d; box-shadow: 0 6px 30px rgba(0, 0, 0, 0.55); }
.rw-story-result h2 { margin: 0 0 2px; font-size: 14px; letter-spacing: 0.06em; text-transform: uppercase; }
.rw-story-medal { font-size: 28px; font-weight: 900; line-height: 1.15; }
.rw-story-medal.rw-m-gold { color: #ffd34d; }
.rw-story-medal.rw-m-silver { color: #dfe6ee; }
.rw-story-medal.rw-m-bronze { color: #e0a070; }
.rw-story-res { font-size: 13px; color: rgba(246, 239, 230, 0.9); margin-top: 2px; }
/* The compact medal while the car moves (QA report 0.48.2, PJ-0482-01): the medal and the mission's
   name in SKIP's place under the points pill, clear of the road ahead, the stack and every control.
   Time and what you got wait for the full card (the car still). A tap closes it. */
.rw-story-result.rw-story-mini { left: auto; top: calc(var(--rw-st) + 44px); right: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)) + 84px); transform: none;
  width: auto; max-width: 108px; padding: 4px 8px 5px; border-radius: 12px; border-top-width: 3px; text-align: right; }
.rw-story-mini h2 { margin: 0; font-size: 10px; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-story-mini .rw-story-medal { font-size: 14px; line-height: 1.15; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.rw-story-mini .rw-story-res { display: none; }
/* Full HUD mode shows the ammo panel in that place: the medal goes under it. */
.rw-touch.rw-full ~ .rw-story-result.rw-story-mini { top: calc(var(--rw-st) + 106px); }
/* SKIP sits under the points pill, clear of the road ahead and of every control (docs/PLAYTEST.md 2). */
.rw-story-skip { position: absolute; right: calc(max(env(safe-area-inset-left, 0px), env(safe-area-inset-right, 0px)) + 84px); top: calc(var(--rw-st) + 44px); z-index: 23; pointer-events: auto; cursor: pointer; white-space: nowrap;
  min-width: 72px; min-height: 48px; padding: 0 14px; border-radius: 12px; touch-action: manipulation;
  font: 800 13px/1 system-ui, sans-serif; letter-spacing: 0.06em; color: #f6efe6; background: rgba(24, 18, 15, 0.82); border: 1px solid rgba(246, 239, 230, 0.4); }
/* The open More fan reaches up into this corner on small phones (568x320: SKIP sat on VIEW, so taps on
   VIEW in the parking stage hit SKIP, QA 0.48.4). While the fan is open SKIP and the medal step aside. */
.rw-touch.rw-fan-open ~ .rw-story-skip, .rw-touch.rw-fan-open ~ .rw-story-result.rw-story-mini { visibility: hidden; pointer-events: none; }
@media (max-height: 300px) {
  .rw-story-brief { top: calc(var(--rw-st) + 96px); }
  .rw-story-brief { padding: 5px 8px; }
  .rw-story-go { min-height: 48px; font-size: 17px; min-width: 80px; }
  .rw-story-result { padding: 8px 12px; }
  .rw-story-medal { font-size: 22px; }
  .rw-story-result.rw-story-mini { padding: 3px 8px 4px; }
  .rw-story-mini .rw-story-medal { font-size: 13px; }
}
`;

/**
 * handlers: { onStart(), onSkip(), onClose() }. Returns
 * { brief(info) | hideBrief(), result(info) | hideResult(), mini(on), skip(on), briefOn, resultOn, miniOn }
 * or null when there is no document.
 */
export function createStoryCard(uiRoot, handlers = {}) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  if (!document.getElementById('rw-story-styles')) {
    const st = document.createElement('style');
    st.id = 'rw-story-styles';
    st.textContent = CSS;
    (document.head || document.documentElement).appendChild(st);
  }
  const root = uiRoot || document.body;
  const el = (tag, cls, parent, text) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text) e.textContent = text;
    parent.appendChild(e);
    return e;
  };
  // A tap here must not start a camera drag or steer underneath.
  const press = (node, fn) => {
    if (node.tagName === 'BUTTON') node.type = 'button';
    node.addEventListener('pointerdown', (e) => e.stopPropagation());
    node.addEventListener('click', (e) => { e.stopPropagation(); if (fn) fn(); });
  };

  const brief = el('div', 'rw-story-brief rw-story-off', root);
  brief.dataset.role = 'story-brief';
  const face = el('div', 'rw-story-face', brief);
  const text = el('div', 'rw-story-text', brief);
  const title = el('h2', '', text);
  const line1 = el('div', 'rw-story-line', text);
  const line2 = el('div', 'rw-story-line', text);
  const go = el('button', 'rw-story-go', brief, 'START');
  go.dataset.role = 'story-start';
  press(go, handlers.onStart);

  const result = el('div', 'rw-story-result rw-story-off', root);
  result.dataset.role = 'story-result';
  result.setAttribute('role', 'button');
  result.setAttribute('aria-label', 'Close the result');
  const rTitle = el('h2', '', result);
  const rMedal = el('div', 'rw-story-medal', result);
  const rTime = el('div', 'rw-story-res', result);
  const rGot = el('div', 'rw-story-res', result);
  press(result, handlers.onClose);

  const skip = el('button', 'rw-story-skip rw-story-off', root, 'SKIP');
  skip.dataset.role = 'story-skip';
  skip.setAttribute('aria-label', 'Skip this part (bronze at best)');
  press(skip, handlers.onSkip);

  const st = { brief: false, result: false, skip: false, mini: false };
  // SKIP and the compact medal live under the top-right status stack, placed from its size (ui/hudzones.js).
  const zone = createZoneKeeper(document, () => [skip, st.mini ? result : null]);
  const placeLater = () => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => zone.place()); else zone.place(); };
  return {
    get briefOn() { return st.brief; },
    get resultOn() { return st.result; },
    get skipOn() { return st.skip; },
    /** info: { initials, color, title, lines: [a, b] } */
    brief(info) {
      face.textContent = info.initials || '';
      face.style.background = info.color || '#ffc83d';
      title.textContent = info.title || '';
      line1.textContent = (info.lines && info.lines[0]) || '';
      line2.textContent = (info.lines && info.lines[1]) || '';
      go.setAttribute('aria-label', 'Start ' + (info.title || 'the mission'));
      brief.classList.remove('rw-story-off');
      st.brief = true;
    },
    hideBrief() {
      if (!st.brief) return;
      brief.classList.add('rw-story-off');
      st.brief = false;
    },
    /** info: { title, medal ('gold' | 'silver' | 'bronze'), lines: [medal, time, got] } */
    result(info) {
      rTitle.textContent = info.title || '';
      rMedal.textContent = info.lines[0];
      rMedal.className = 'rw-story-medal rw-m-' + (info.medal || 'bronze');
      rTime.textContent = info.lines[1];
      rGot.textContent = info.lines[2];
      result.classList.remove('rw-story-off');
      st.result = true;
      if (st.mini) placeLater();
    },
    hideResult() {
      if (!st.result) return;
      result.classList.add('rw-story-off');
      st.result = false;
    },
    /** The compact medal (true: the car moves) or the full card. */
    mini(on) {
      const v = !!on;
      if (v === st.mini) return;
      st.mini = v;
      result.classList.toggle('rw-story-mini', v);
      if (v) placeLater();
      else { result.style.top = ''; result.style.right = ''; }
      result.setAttribute('aria-label', v ? 'Open the result' : 'Close the result');
    },
    get miniOn() { return st.mini; },
    skip(on, label = 'SKIP') {
      const v = !!on;
      if (v && skip.textContent !== label) {
        skip.textContent = label;
        skip.setAttribute('aria-label', label === 'SKIP' ? 'Skip this part (bronze at best)' : 'Skip the intro');
      }
      if (v === st.skip) return;
      st.skip = v;
      skip.classList.toggle('rw-story-off', !v);
      if (v) placeLater();
    },
  };
}
