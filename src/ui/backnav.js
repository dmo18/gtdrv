// The Android Back button (v0.58, QA driver PR 138): Back closes what is on
// top first and only leaves the app from the top of the pause menu.
// Order: the full map, a hidden spot's minigame, photo mode or replay, Tuning, a store panel (Coral
// Motors or Weapons), the bust and travel prompts, the radio picker, the Jobs panel, a pause sub-screen (back to its parent, a top tab back
// to the hub). In play it pauses. Returns 'paused' when it handled the press
// (the game stays or becomes paused) and 'leave' when the app should go to
// the background. No DOM needed: it only calls the systems' own close paths.

export function backStep(game) {
  if (!game) return 'leave';
  const fm = game.map && game.map.fullMap;
  if (fm && fm.isOpen && fm.isOpen()) { fm.close(); return 'paused'; }
  const hs = game.hiddenSpots;
  if (hs && hs.isOpen && hs.isOpen()) { hs.close(); return 'paused'; } // a hidden spot's minigame: Back ends the visit
  if (game.photoMode && game.photoMode.pauseKey && game.photoMode.pauseKey()) return 'paused';
  if (game.replay && game.replay.pauseKey && game.replay.pauseKey()) return 'paused';
  if (game.tuning && game.tuning.isOpen && game.tuning.pauseKey()) return 'paused';
  if (game.interiors && game.interiors.pauseKey && game.interiors.pauseKey()) return 'paused';
  if (game.police && game.police.bustOpen) return 'paused'; // Pay, jail or fight is the player's choice: Back makes none
  if (game.travelPrompt && game.travelPrompt.isOpen()) { game.travelPrompt.stay(); return 'paused'; }
  if (game.radio && game.radio.pickerOpen) { game.radio.closePicker(); return 'paused'; }
  const w = game.wallet;
  if (w && w.open && w.closeShop) { w.closeShop(); return 'paused'; }
  const m = game.menu;
  const jobs = game.phone; // the Jobs panel (and Photos in it): one level up, then closed
  if (jobs && jobs.isOpen && jobs.isOpen() && !(m && m.isOpen && m.isOpen())) { jobs.back(); return 'paused'; }
  if (m && m.isOpen && m.isOpen()) return m.back && m.back() ? 'paused' : 'leave';
  if (!game.paused) {
    game.paused = true;
    if (game.events) game.events.emit('pause', true);
    return 'paused';
  }
  return 'leave';
}
