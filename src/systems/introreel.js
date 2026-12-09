// The guided start as a system: runs core/introreel.js in the fixed steps,
// puts its camera over the chase camera in render, and drives the small
// panel (src/ui/introreel.js, guarded when there is no document). main.js
// starts it when Play is tapped (`game.introReel.begin()`); it answers false
// when the map has no shots, and Play goes on as before. When it ends (or
// SKIP is tapped and the short blend is over) the quiet start is armed anew,
// so the player gets the whole quiet minute in control, not what the reel used.
import { createIntroReel, hasReel, PROMPTS } from '../core/introreel.js';
import { createReelUi } from '../ui/introreel.js';

export function createIntroReelSystem(game, doc) {
  const reel = createIntroReel({ seed: 7 });
  const ui = createReelUi(doc, () => reel.skip());
  let after = null; // main.js: what to run when the reel ends
  let uiBack = null; // main.js: show the HUD
  let lastPrompt = -2;
  let onBlend = null; // the cold open: what to start as the camera blends back

  reel.onBlend(() => {
    if (ui) ui.hideSkip(true);
    if (uiBack && !reel.quick) uiBack();
    const fn = onBlend;
    onBlend = null;
    if (fn) fn();
  });
  reel.onEnd(() => {
    if (ui) ui.show(false);
    if (game.session && game.session.rearmQuiet) game.session.rearmQuiet();
    game.events.emit('introReelEnd');
    if (after) after();
  });

  const sys = {
    name: 'introreel',
    get active() { return reel.active; },
    get phase() { return reel.phase; },
    reel,
    ui,
    /**
     * Start the reel for a new game at the player's start pose; `showHud` shows the HUD, `done` runs at the end.
     * opts: { shots (only the first so many), onBlend (runs as the camera starts back: the cold open's mission),
     *   quick (the quick start: one 2.5 s swoop, HUD and controls up from the first frame, no SKIP or reel line,
     *   GAS or a steer ends it), from (quick only: the title camera's pose; no swoop, the camera blends
     *   from there straight down to the car, so Play never cuts) }.
     */
    begin(showHud, done, opts = {}) {
      const mapId = game.city && game.city.mapId;
      if (!hasReel(mapId) || reel.active) return false;
      const p = game.player;
      after = done || null;
      uiBack = showHud || null;
      onBlend = typeof opts.onBlend === 'function' ? opts.onBlend : null;
      lastPrompt = -2;
      // The quick start: HUD and controls first (a start from the title pose blends at once).
      if (opts.quick && uiBack) uiBack();
      reel.start(p.x, p.z, p.heading, opts.shots, !!opts.quick, opts.from || null);
      if (opts.quick) return true;
      if (ui) {
        ui.hideSkip(false);
        ui.show(true);
      }
      return true;
    },
    skip() { return reel.skip(); },
    fixedUpdate(dt) {
      if (!reel.active) return;
      const inp = game.input;
      if (inp && !game.paused) reel.drive(inp.throttle || 0, inp.steer || 0);
      reel.step(dt);
      if (ui && reel.prompt !== lastPrompt) {
        lastPrompt = reel.prompt;
        ui.setLine(reel.prompt >= 0 ? PROMPTS[reel.prompt].text : '');
      }
    },
    // After the chase camera and the title camera have placed the camera for
    // the frame (systems render after both).
    render() {
      if (!reel.active) return;
      const cam = game.camera;
      const k = reel.blendK, kl = reel.blendLookK;
      if (reel.phase === 'blend') {
        // From the last shot to where the chase camera just put the camera.
        const f = reel.from, r = game.chase.ray;
        const cl = 30;
        const px = cam.position.x, py = cam.position.y, pz = cam.position.z;
        const lx = r.x + r.dx * cl, ly = r.y + r.dy * cl, lz = r.z + r.dz * cl;
        const fov = f.fov + (cam.fov - f.fov) * k;
        cam.position.set(f.x + (px - f.x) * k, f.y + (py - f.y) * k + reel.blendArc, f.z + (pz - f.z) * k);
        cam.lookAt(f.lx + (lx - f.lx) * kl, f.ly + (ly - f.ly) * kl, f.lz + (lz - f.lz) * kl);
        if (Math.abs(cam.fov - fov) > 0.01) {
          cam.fov = fov;
          cam.updateProjectionMatrix();
        }
        return;
      }
      const p = reel.pose;
      cam.position.set(p.x, p.y, p.z);
      cam.lookAt(p.lx, p.ly, p.lz);
      if (Math.abs(cam.fov - p.fov) > 0.01) {
        cam.fov = p.fov;
        cam.updateProjectionMatrix();
      }
    },
  };
  game.introReel = sys;
  return sys;
}
