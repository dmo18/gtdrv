import { loadCrafts } from './render/craftmodels.js';
import { backStep } from './ui/backnav.js';
import { createGameSteps } from './game.js';
import { LOT_CAR_MIX } from './world/baycars.js';
import { startFleetStreaming, preloadFleetModels, requestVehicleModel } from './render/vehiclemesh.js';
import { VEHICLE_SPECS, setGripCornering } from './entities/vehicle.js';
import { STARTER_SPEC } from './core/wallet.js';
import { registerServiceWorker } from './pwa.js';
import { createTitle } from './ui/title.js';
import { pickMap, devMapAccess, loadMapCity, MAP_CHOICE_KEY, DEV_MAPS_KEY } from './world/maps.js';
import { migrateMapChoice, loadProgress, saveProgress } from './core/save.js';
import { testModeOn, profileStorage } from './core/testmode.js';
import { takeTravelNote, arrivalReady, carsNear } from './core/travel.js';
import { bootQuality, applyStartTier, softwareRenderer, NORMAL } from './core/qualitybench.js';
import { startTileWorker } from './render/tilefetch.js';
import { writeResumeNote, takeResumeNote, askRemade } from './core/resumenote.js';
import { nativeBridge } from './ui/fileout.js';
import { setPaintQuality } from './render/vehiclemats.js';
import { setTextureCap } from './render/textures.js';
import { startBaseTextures } from './render/texload.js';
import { CITY_SEED } from './world/regions.js';
import { TIERS } from './core/tiers.js';
import { setCrowdDetail } from './render/crowd.js';
import { continueAfter, failureKind, failureMessage } from './core/launch.js';
import { applyPendingReset } from './core/reset.js';
import { applyPending } from './core/cloudsave.js';
import { nativeCloud, createCloudSave } from './systems/cloudsave.js';
import { registerCloudScreen } from './ui/cloudsync.js';
import { setCullWasm } from './render/cullwasm.js';

// How long the first picture waits for the start car's model (loading, not simulation).
const STARTER_MODEL_WAIT_MS = 4000;
// How long it waits for the models of the cars standing on the map, the start car's wait included.
const FLEET_MODELS_WAIT_MS = 5000;
// Resolves after ms of time in which this thread was free: the warm-up's long shader tasks
// (seconds on a slow phone) stop every load, so they do not use up a wait for loads.
const freeTime = async (ms) => {
  for (let left = ms; left > 0; left -= 50) await new Promise((r) => setTimeout(r, 50));
};
// The car a run starts in. Automated runs only (?autostart&startcar=<car id>: the job proofs keep
// the car they were recorded in, scripts/seen/d5.mjs); a player always gets the start car.
const START_CAR = (() => {
  const q = new URLSearchParams(location.search), id = q.has('autostart') ? q.get('startcar') : null;
  return id && VEHICLE_SPECS[id] && VEHICLE_SPECS[id].body ? id : STARTER_SPEC;
})();

// A full reset (About, hidden) asked for on the last page: erase the game
// keys again before anything reads them (core/reset.js).
try {
  applyPendingReset(localStorage, sessionStorage);
} catch {
  // no storage: nothing saved, nothing to erase
}
// A cloud save picked on the last page goes in place, also before anything reads the save (core/cloudsave.js).
try {
  applyPending(localStorage);
} catch {
  // no storage: nothing was staged
}

const msg = document.getElementById('bootmsg');
const title = createTitle(document);
// Each progress step tells the HTML shell's watchdog the start is alive.
let shellOk = false; // __rwOk was sent: the shell no longer shows failures
const shellCall = (name) => {
  if (name === '__rwOk') shellOk = true;
  if (typeof window[name] === 'function') window[name]();
};
{
  const setProgress = title.setProgress;
  title.setProgress = (...a) => {
    shellCall('__rwTick');
    return setProgress.apply(title, a);
  };
}

const uiRoot = document.getElementById('ui');
const showUi = (on) => {
  if (uiRoot) uiRoot.style.visibility = on ? '' : 'hidden';
};

// Page load to running (the Phone check start field, PLAN_V2 section 4):
// set once, the first time the game is playable: the title is up with
// Start enabled (on Miami the simulation already runs behind it, the
// moment scripts/perf-scenarios.mjs times as the first loop start), or
// play itself began (?autostart).
function markRunning() {
  try {
    if (window.__rwStartMs > 0) return;
    window.__rwStartMs = Math.round(performance.now());
    performance.mark('rw-running');
  } catch {
    // no performance API: the Phone check prints n/a
  }
}

// Play has begun on this map id (null while the title shows). A page that
// leaves in play says so (core/resumenote.js): if Android made the screen
// again, the next page carries on from the saved place instead of the title.
let playingMap = null;
const noteLeaving = () => {
  if (playingMap === null) return;
  try {
    writeResumeNote(localStorage, playingMap);
  } catch {
    // no storage: the next start shows the title
  }
};
window.addEventListener('pagehide', noteLeaving);
document.addEventListener('visibilitychange', () => { if (document.hidden) noteLeaving(); });
document.addEventListener('freeze', noteLeaving);

function start(game, blend) {
  // Leave unfinished models to the systems' incremental warmers.
  const tPlay = performance.now();
  title.hide();
  playingMap = (game.city && (game.city.mapId || game.city.map)) || 'island';
  // Play begins: from here the place is autosaved again.
  game.session.hold(false);
  game.resize();
  // The title no longer covers a portrait screen: pause under the rotate cover.
  if (game.checkRotation) game.checkRotation();
  game.loop.start();
  if (!(game.playTapMs >= 0)) game.playTapMs = performance.now() - tPlay;
  markRunning();
  // The HUD and controls show when the camera has blended to the chase view
  // (docs/REVAMP.md 6.8); then, on the first visit only, the player may pick
  // how they want to steer. (Skipped for the automated checks, which start
  // with ?autostart.)
  // 0.26.0: no question before the first drive (owner rule: driving almost
  // immediately). The game starts on the Wheel; a short toast says where to
  // change it, once (menu.noteSteering).
  const steerNote = () => { if (game.menu.noteSteering) game.menu.noteSteering(); };
  const begin = () => {
    showUi(true);
    if (!new URLSearchParams(location.search).has('autostart')) steerNote();
  };
  // The quick start (core/introreel.js, 0.26.0): one 2.5 s swoop down to the
  // car with the HUD and controls already up; GAS or a steer ends it at once.
  // Only after a new game's Play (blend), never Continue, never ?autostart.
  const auto = new URLSearchParams(location.search).has('autostart');
  // On the story map (South Beach) the cold open replaces the reel and the
  // gate intro (docs/DESIGN_PLAY.md 2.5, owner decision 2): the reel's best
  // shot, then A1 Check-In starts as the camera blends back to the car. With
  // A1 done there is no reel: the title camera blends to the car.
  const co = game.coldOpen;
  const storyMap = !!(game.story && game.story.on);
  // (In the cold open the steering note waits for the second beat, systems/storyslice.js: the first
  // screen says one thing only, "Hold GAS".)
  // 0.33: the quick start leaves from the title camera's pose (no cut at Play).
  const from = blend && game.titleCam && game.titleCam.active ? game.titleCam.pose : null;
  if (blend && !auto && co && co.ready()) {
    co.prepare();
    if (game.introReel && game.introReel.begin(() => showUi(true), null, { quick: true, from, onBlend: () => co.begin() })) {
      if (game.titleCam) game.titleCam.stop();
    } else {
      if (game.titleCam) game.titleCam.stop();
      begin();
      co.begin();
    }
  } else if (!storyMap && blend && !auto && game.introReel && game.introReel.begin(() => showUi(true), steerNote, { quick: true, from })) {
    if (game.titleCam) game.titleCam.stop();
  } else if (blend && game.titleCam && game.titleCam.active) game.titleCam.blend(begin);
  else {
    if (game.titleCam) game.titleCam.stop();
    begin();
  }
}

// The real-map city (the default), loaded as its own chunk (the map data
// is bundled, never fetched from elsewhere). ?map=island: the procedural
// island (null: createGame generates it).
function storedMap() {
  try {
    return localStorage.getItem(MAP_CHOICE_KEY);
  } catch {
    return null;
  }
}

// Players of 0.4.0 to 0.6.0 played the whole box: once, their stored choice
// becomes the region that holds their saved place (PLAN_V2 3.5). A map
// named in the URL (tests, links) is left alone.
function migrateStoredMap() {
  try {
    if (new URLSearchParams(location.search).has('map')) return;
    migrateMapChoice(localStorage);
  } catch {
    // no storage: nothing to migrate
  }
}

// A ?map= link opens an unfinished map only for testing (world/maps.js devMapAccess).
function chosenMap() {
  let flag = null;
  try {
    flag = localStorage.getItem(DEV_MAPS_KEY);
  } catch {
    // no storage: no flag
  }
  return pickMap(location.search, storedMap(), devMapAccess(location, flag, typeof __PREVIEW__ !== 'undefined' && __PREVIEW__));
}

// Test runs (scripts/seen.mjs): draw-time work counted, not timed (game.js fixedWork).
const FIXED_WORK = new URLSearchParams(location.search).has('fixedwork');
// ?wasm=off: the visibility math stays in JavaScript (render/cullwasm.js; the on and off measurements).
if (new URLSearchParams(location.search).get('wasm') === 'off') setCullWasm(false);
// ?tileworker=off: every street tile filled on the page (the picture captures:
// what a worker has delivered by a given draw follows the runner's speed).
const NO_TILE_WORKER = FIXED_WORK || new URLSearchParams(location.search).get('tileworker') === 'off';
async function loadCity(gate) {
  migrateStoredMap();
  const id = chosenMap();
  if (id === 'island') return null;
  try {
    // The street tiles' worker gets the same data and builds its own city
    // meanwhile (render/tilefetch.js); never in a fixed-work test run.
    return await loadMapCity(id, gate, NO_TILE_WORKER ? null : (mid, data, net) => startTileWorker(mid, data, net, startDevice()));
  } catch (err) {
    // A device that cannot build the real map still gets the game: the island.
    console.error('Miami map failed, using the classic island', err);
    return null;
  }
}

// A black overlay for the short fade into a continued game (0.3 s each way,
// CSS transition; the wait is a real-time UI delay, never game logic).
function fadeVeil() {
  const el = document.createElement('div');
  el.style.cssText = 'position:fixed;inset:0;background:#000;opacity:0;z-index:60;pointer-events:none;transition:opacity .3s linear';
  document.body.appendChild(el);
  return {
    to(v) {
      return new Promise((resolve) => {
        el.getBoundingClientRect();
        el.style.opacity = String(v);
        setTimeout(resolve, 320);
      });
    },
    remove() {
      el.remove();
    },
  };
}

// Under the veil after Continue or travel: a few drawn frames and a moment
// of play (the HUD shows the saved points) and some traffic round the player
// (core/travel.js arrivalReady; QA report 0.48.2 saw 0 points and an empty street).
function arrivalDrawn(game) {
  const t0 = performance.now();
  // Frames the game drew since play began (a waiting animation frame is not a drawn one).
  const f0 = game.drawn | 0, s0 = game.time || 0;
  return new Promise((resolve) => {
    const tick = () => {
      const p = game.player;
      const cars = p ? carsNear(game.vehicles, p.x, p.z, p.vehicle) : 0;
      if (arrivalReady((game.drawn | 0) - f0, (game.time || 0) - s0, cars, performance.now() - t0)) resolve();
      else requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

// Best effort: go full screen and lock sideways. Not every browser allows it.
function goFullscreen() {
  Promise.resolve()
    .then(() => document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }))
    .then(() => screen.orientation?.lock?.('landscape'))
    .catch(() => {
      /* fine without */
    });
}

// Gives the browser a turn to paint the progress bar between build stages: the
// next frame, then a task. A page that never paints (hidden tab) moves on after 100 ms.
function yieldToBrowser() {
  return new Promise((resolve) => {
    let done = false;
    const go = () => {
      if (!done) {
        done = true;
        resolve();
      }
    };
    setTimeout(go, 100);
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(go, 0));
  });
}

// The start tier (core/qualitybench.js bootQuality): High on every device
// unless the player picked a level in Settings. startUp already stored it
// before anything was built; this covers a game whose settings were read
// before that (blocked or late storage).
// The device facts the start tier reads (qualitybench.js startCeiling):
// memory, cores, and whether WebGL is drawn in software.
// Asked once from a throwaway context, which is given back at once.
let startDev = null;
function startDevice() {
  if (startDev) return startDev;
  startDev = { software: false, memory: 0, cores: 0 };
  try {
    startDev.memory = Number(navigator.deviceMemory) || 0;
    startDev.cores = Number(navigator.hardwareConcurrency) || 0;
  } catch {
    /* no navigator: nothing lowers the start */
  }
  try {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      startDev.software = softwareRenderer(String(gl.getParameter(gl.RENDERER))) || (!!ext && softwareRenderer(String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL))));
      const lose = gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  } catch {
    /* no WebGL to ask: the default */
  }
  return startDev;
}
function applyStartQuality(game) {
  const st = game.progress && game.progress.settings;
  if (!st || !applyStartTier(st, startDevice())) return;
  if (game.economy && game.economy.applySettings) game.economy.applySettings();
  game.events.emit('progress');
}

// See startUp: the title tour holds its first view.
const HOLD_TITLE_TOUR = true;

// Offline support, and the look for a newer version, which begins now and is
// settled before anything of the game is shown (pwa.js watchForUpdate).
const update = registerServiceWorker();

// The storage of the profile being played, for the looks at the save made before the game exists.
const bootStore = () => (testModeOn(window.localStorage) ? profileStorage(window.localStorage) : window.localStorage);

async function startUp() {
  title.setProgress('Loading the map', 1);
  // Asked now, read when the title would show: did Android make this screen again?
  const remade = askRemade(nativeBridge(window));
  // The base textures of a real map are painted in a worker while the
  // city loads and builds (render/texload.js); Low caps them at half size.
  let lowBoot = false;
  try {
    // The profile's own keys (core/testmode.js): the testing profile must
    // never read or write the normal save, not even for this early look.
    const store0 = bootStore();
    const p0 = loadProgress(store0);
    const st0 = p0.settings;
    // Every start is on High unless the player picked a level (owner
    // 2026-12-25): stored before anything is built, so this very start and
    // the whole opening are drawn on it.
    if (applyStartTier(st0, startDevice())) saveProgress(store0, p0);
    lowBoot = bootQuality(st0, startDevice()) < NORMAL;
  } catch {
    /* blocked storage: the default */
  }
  // The start car's model first (the Keyrunner): the player's own car is never out of sight, so a
  // model that lands after its first draw is not taken (vehiclemesh.js fallbackShown) and the car
  // would keep its stand-in body. Then the sedan, the commonest car on the street.
  const starterModel = startFleetStreaming(VEHICLE_SPECS[START_CAR]);
  startFleetStreaming(VEHICLE_SPECS.sedan);
  const baseTextures = chosenMap() !== 'island' ? startBaseTextures(CITY_SEED + 7, lowBoot ? TIERS.Low.textureCap : 0) : null;
  await yieldToBrowser();
  // The city is one long task, and the texture worker's first canvas needs
  // the main thread for a moment (render/texworker.js): that comes first,
  // so the two run side by side. Never more than a short wait.
  // Where the start's time goes, for the feedback report (core/flightrec.js
  // "load parts"): when the script began, the map's load, each build stage's
  // own time, the waits between them, the models' wait, the first picture.
  const boot = (window.__rwBoot = { scriptMs: Math.round(performance.now()), cityMs: 0, stages: {}, waitMs: 0, modelsMs: 0, modelsFromMs: 0, firstDrawMs: 0 });
  const bootT = performance.now();
  const city = await loadCity(baseTextures && Promise.race([baseTextures.ready, new Promise((r) => setTimeout(r, 1500))]));
  boot.cityMs = Math.round(performance.now() - bootT);
  // A newer version is taken here, behind the loading bar, or not until the
  // next launch: the built scene is never thrown away in front of the player.
  await update.beforeShow(() => title.setProgress('Getting the new version', 30));
  const mapId = (city && city.mapId) || 'island';
  // The models of the cars parked round the start: asked for now, so they load
  // in the gaps of the build below instead of after it.
  if (city) for (const id of new Set(LOT_CAR_MIX[city.districtOf(city.spawn.x, city.spawn.z)] || [])) requestVehicleModel(VEHICLE_SPECS[id]);
  // A page that starts on Low paints its cars without the clear coat (one
  // shader program less, and a cheaper pixel) and makes the far crowd from
  // coarser spheres: decided before any car or person is made.
  try {
    const st = loadProgress(bootStore()).settings;
    const low = bootQuality(st, startDevice()) < NORMAL;
    setPaintQuality(!low);
    // Low: the big pictures (the sign atlas) uploaded at half size.
    setTextureCap(low ? TIERS.Low.textureCap : 0);
    setCrowdDetail(low);
  } catch {
    /* blocked storage: the default paint */
  }
  // ?corner=grip: the grip cornering under evaluation (entities/vehicle.js setGripCornering).
  setGripCornering(new URLSearchParams(location.search).get('corner') === 'grip');
  // The build runs in stages; between them the browser paints the bar.
  const steps = createGameSteps({
    canvas: document.getElementById('game'),
    uiRoot: document.getElementById('ui'),
    city,
    // The title shows sooner: car bodies are built behind it (game.js).
    warmBehindTitle: !new URLSearchParams(location.search).has('autostart'),
    fixedWork: FIXED_WORK,
    startCar: START_CAR,
    baseTextures,
  });
  let sliceStart = performance.now();
  let stageT = sliceStart, stageName = 'Preparing';
  let step = steps.next();
  while (!step.done) {
    // (The time up to this yield belongs to the stage that was running.)
    const tY = performance.now();
    boot.stages[stageName] = (boot.stages[stageName] || 0) + (tY - stageT);
    stageName = step.value.label;
    title.setProgress(step.value.label, step.value.pct);
    // Coalesce cheap setup stages without holding the UI through a long task.
    if (step.value.wait) await step.value.wait;
    if (performance.now() - sliceStart >= 8) {
      await yieldToBrowser();
      sliceStart = performance.now();
    }
    stageT = performance.now();
    boot.waitMs += stageT - tY;
    step = steps.next();
  }
  boot.stages[stageName] = (boot.stages[stageName] || 0) + (performance.now() - stageT);
  const game = step.value;
  window.__rw = game;
  title.setProgress('Starting', 95);
  await yieldToBrowser();
  // The start car's model before the first picture (asked for above, before the city was built,
  // so as a rule it is in by now): drawn once on its stand-in body it would keep that body. A
  // phone too slow for it starts after STARTER_MODEL_WAIT_MS all the same.
  const waitFrom = performance.now();
  if (starterModel) await Promise.race([starterModel, new Promise((r) => setTimeout(r, STARTER_MODEL_WAIT_MS))]);
  // The models of the cars standing on the map too (each went to the front of the
  // queue when its car was made), for what is left of FLEET_MODELS_WAIT_MS: a car
  // first drawn on its stand-in keeps that body while it is in the picture.
  const waitLeft = FLEET_MODELS_WAIT_MS - (performance.now() - waitFrom);
  const present = [];
  for (const v of game.vehicles) if (v.kind === 'car') { const p = requestVehicleModel(v.spec); if (p && !present.includes(p)) present.push(p); }
  // And of the drawn cars at the curb and in the lots round the start.
  const parkedCars = game.parkedCars;
  if (parkedCars) for (const spec of parkedCars.modelsAt(game.player.x, game.player.z)) { const p = requestVehicleModel(spec); if (p && !present.includes(p)) present.push(p); }
  if (waitLeft > 0 && present.length) await Promise.race([Promise.allSettled(present), freeTime(waitLeft)]);
  // Nothing has been shown yet (the loading screen covers the warm-up pictures):
  // a car those drew on its stand-in is free to take its model for the first picture.
  for (const v of game.vehicles) if (v.mesh && v.mesh.userData.fallbackShown) { v.mesh.userData.fallbackShown = false; v.meshDirty = true; }
  if (parkedCars) parkedCars.showOwnModels();
  // Then every other traffic model, behind the title: a car made later is drawn on
  // its own model from its first frame (owner 2026-12-27, 0.58.99: "cars still
  // switch skins on the go": the cars of the first minute were drawn on stand-ins
  // and changed as their models came in). Not while the city is built: the two
  // would share this thread and the start would wait for both.
  preloadFleetModels(VEHICLE_SPECS);
  window.__rwModelWaitMs = Math.round(performance.now() - waitFrom);
  boot.modelsMs = window.__rwModelWaitMs;
  boot.modelsFromMs = Math.round(waitFrom); // page time the wait began: the report sets the shader warm-up against it
  const drawT = performance.now();
  game.draw(1, 0);
  boot.firstDrawMs = Math.round(performance.now() - drawT);
  title.endProgress();
  // The Blender-built car models (render/authored.js) load after the first frame.
  // Generated boats, aircraft and bikes (empty until promoted; render/craftmodels.js).
  setTimeout(() => loadCrafts(), 0);
  // Web preview builds only (scripts/asset-lab/live.mjs): the generated-vehicle picker.
  /* global __PREVIEW__ */
  if (typeof __PREVIEW__ !== 'undefined' && __PREVIEW__) import('./ui/labpicker.js').then((m) => { window.__labPicker = m.mountLabPicker(game); });
  // The brand line under the wordmark (the map button names the place).
  msg.textContent = (game.spots && game.spots.titleLine) || 'Paradise. With a wanted level.';
  // While the title shows, the saved place is kept as it is.
  const autostart = new URLSearchParams(location.search).has('autostart');
  // The automated checks never meet the cold open (no A1 start ring either).
  game.autostart = autostart;
  if (!autostart) game.session.hold(true);
  // The designed first view (6.8): the camera on the start street (the Ocean
  // Drive starts fly the dusk postcard tour, render/titlecam.js) under a clear
  // sky, the simulation running behind the title, no HUD.
  const sv = city && city.startView;
  if (sv && !autostart && game.titleCam) {
    const st = game.progress && game.progress.settings;
    const reduced = !!(st && st.reduceMotion) || !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    if (game.daynight && game.daynight.enterTitle) game.daynight.enterTitle(sv);
    // The Ocean Drive tour is held at its first key (the neon strip from the
    // park edge) for now. Flying, it goes 280 m out over the beach and the
    // streets it comes within NEAR distance of were built and skinned in
    // view, 4 tiles at the title and 16 by the end of the loop (owner
    // 2026-12-25: "the opening scene is very choppy and you can literally
    // see [the] building"; project rule: no visible world construction at
    // the start). It can fly again once the stream can have those tiles
    // ready before the camera leaves (render/realcity.js).
    game.titleCam.start(sv, reduced || HOLD_TITLE_TOUR);
    showUi(false);
    game.loop.start();
    game.draw(1, 0);
    title.showView(true);
  }
  title.setMap(mapId);
  // Record what the WebView actually received, including a first tap
  // which never became a click. Keep only counts and timing.
  const playButton = document.getElementById('play');
  game.startInput = { presses: 0, focused: document.hasFocus(), firstPressMs: null };
  const readyAt = performance.now();
  playButton?.addEventListener('pointerdown', () => {
    const input = game.startInput;
    input.presses++;
    if (input.firstPressMs === null) input.firstPressMs = Math.round(performance.now() - readyAt);
  });
  title.setReady(true);
  // The sound bank is built while the title shows, so play starts with sound.
  try {
    // A new game's opening is driven in a loaned car (systems/loaner.js): it takes the starter's place
    // behind the title now, so the bank makes its engine first and the opening does not start silent.
    if (game.loaner && game.loaner.always) game.loaner.always();
    if (game.audio && game.audio.prewarm) game.audio.prewarm();
  } catch (e) {
    console.error(e);
  }
  shellCall('__rwOk');
  if (!autostart) markRunning();
  title.setCanContinue(game.session.canContinue());
  // Idle work after the title is up: the first-run benchmark, then the map
  // raster (the minimap needs it once play begins; it is not drawn at start).
  if (!autostart) {
    applyStartQuality(game);
    // A few ms a frame (it was 0.4 s in one piece on a slow phone, a
    // freeze of the title 3.6 s in).
    setTimeout(() => {
      const r = game.map && game.map.renderer;
      if (!r || !r.prepare) return;
      const more = () => {
        try {
          if (r.prepare(3)) requestAnimationFrame(more);
        } catch (e) {
          console.error(e);
        }
      };
      requestAnimationFrame(more);
    }, 3600);
  }
  // Cloud saves (docs/CLOUD_SAVES.md): only in an Android build that has a Play Games id.
  if (!autostart) startCloud(game).catch((e) => console.error(e));
  title.onStart(() => {
    game.startInput.playMs = Math.round(performance.now() - readyAt);
    game.audio.unlock();
    // Best effort: go full screen and lock sideways. Not every browser allows it.
    // The camera blend must not wait on this: some browsers never settle it.
    goFullscreen();
    // A friend's link (systems/spots.js): the game starts at their spot, behind a short fade. A new game's
    // opening mission plays first as always, and the spot waits as the GPS pin.
    const sp = game.spots;
    if (sp && sp.waiting && !sp.opensLater) { startAtSpot(); return; }
    if (game.daynight && game.daynight.leaveTitle) game.daynight.leaveTitle('start');
    game.session.startFresh();
    start(game, true);
    if (sp && sp.waiting) sp.arrive({ opening: true });
  });
  async function startAtSpot() {
    const veil = fadeVeil();
    await veil.to(1);
    if (game.daynight && game.daynight.leaveTitle) game.daynight.leaveTitle('start');
    game.session.startFresh();
    start(game);
    game.spots.arrive();
    await arrivalDrawn(game);
    await veil.to(0);
    veil.remove();
  }
  // Continue, and the arrival after travel (a fresh page in the target
  // region: no tap, so no full screen). `link`: the pad the player came
  // through, for the exact arrival pose.
  async function continueGame(tapped, link, traveled = false, pauseOnArrival = false) {
    game.audio.unlock();
    if (tapped) {
      // Never wait on the browser: a promise that does not settle moves on after 1.5 s.
      await new Promise((resolve) => {
        continueAfter(
          () => Promise.resolve(document.documentElement.requestFullscreen?.({ navigationUI: 'hide' })).then(() => screen.orientation?.lock?.('landscape')),
          resolve,
          setTimeout,
        );
      });
    }
    const veil = fadeVeil();
    await veil.to(1);
    if (game.daynight && game.daynight.leaveTitle) game.daynight.leaveTitle('continue');
    let ok;
    try {
      ok = game.session.continueSaved();
    } catch {
      ok = false;
    }
    if (!ok) game.session.startFresh();
    else if ((link || traveled) && game.session.arrive) game.session.arrive(link);
    start(game);
    if (!ok && game.hud && game.hud.toast) game.hud.toast(link ? 'Arrived at the start place' : 'Could not restore your place', 3);
    // A friend's link: on to their spot before the fade lifts (not after travel or a remade screen).
    if (tapped && game.spots && game.spots.waiting) game.spots.arrive();
    await arrivalDrawn(game);
    // The player did not ask for this start: the game waits for them in the pause menu.
    if (pauseOnArrival && !game.paused) {
      game.paused = true;
      game.events.emit('pause', true);
    }
    await veil.to(0);
    veil.remove();
  }
  title.onContinue(() => continueGame(true, null));
  // Travel reloaded the page: carry on in the new region without the title.
  let note;
  try {
    note = takeTravelNote(sessionStorage, mapId);
  } catch {
    note = null;
  }
  // Android made the screen again while the player was in play (a theme
  // change, memory taken in the background): back to the saved place, paused,
  // not the title. Never without a saved place, and never in a browser.
  let left;
  try {
    left = takeResumeNote(localStorage, mapId);
  } catch {
    left = false;
  }
  if (note && !autostart) continueGame(false, note.link, true);
  else if (left && !autostart && game.session.canContinue() && (await remade)) {
    game.resumedAfterRemake = true;
    await continueGame(false, null, false, true);
  }
  if (autostart) start(game);
}
async function startCloud(game) {
  const provider = await nativeCloud(window);
  if (!provider || game.testMode) return;
  game.cloud = createCloudSave(game, {
    provider,
    storage: window.localStorage,
    reload: () => location.reload(),
    atTitle: () => title.isShown(),
    save: () => { if (game.saveSession) game.saveSession(); game.economy.save(); },
  });
  registerCloudScreen(game);
  // A phone with nothing saved yet: a returning player finds their progress here.
  if (!game.cloud.on && !game.session.canContinue()) {
    title.setCloud('Restore save', async () => {
      title.setCloud('Checking...', null);
      await game.cloud.turnOn();
      // A save that was found reloads the page; anything else says so and stays out of the way.
      const s = game.cloud.status;
      title.setCloud(s === 'synced' ? 'No cloud save yet' : s === 'ask' ? 'Pick a save in Settings' : s === 'busy' ? 'Loading...' : 'Not available now', null);
    });
  }
  await game.cloud.start();
}
// A failure after the title hid #boot: bring #boot back so the player sees
// the line written to #bootmsg (style only, nothing else changes).
function showBoot() {
  const boot = document.getElementById('boot');
  if (boot && boot.style.display === 'none') boot.style.display = '';
}
startUp().catch((err) => {
  console.error(err);
  // Say what failed, so it can be reported (name and message only).
  const why = err && (err.name || err.message) ? ' (' + String(err.name || '') + ': ' + String(err.message || '').slice(0, 120) + ')' : '';
  // After __rwOk the shell ignores a failure: write it to the message line.
  const toShell = typeof window.__rwFail === 'function' && !shellOk;
  if (toShell) window.__rwFail(failureKind(err), why.slice(2, -1));
  else msg.textContent = failureMessage(failureKind(err)) + why;
  if (!toShell) showBoot();
});

// Called by the Android wrapper when the system Back button is pressed.
// Returns 'paused' when it closed what was on top (the map, a panel, a pause
// sub-screen) or paused a running game, and 'leave' when the app should go to
// the background (the title screen, or the top of the pause menu). ui/backnav.js.
window.__rwBack = () => {
  const game = window.__rw;
  if (!game || title.isShown()) return 'leave';
  return backStep(game);
};
