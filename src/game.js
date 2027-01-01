// The game itself: owns the world, the vehicles, the player and the
// list of systems, and runs them each step.
import { installPress } from './ui/press.js';
import * as THREE from 'three';
import { generateCity } from './world/citygen.js';
import { hudPlace } from './world/maps.js';
import { createCollisionWorld } from './world/collision.js';
import { buildCityMesh } from './render/citymesh.js';
import { buildRealCity } from './render/realcity.js';
import { tileFetch } from './render/tilefetch.js';
import { createTextures } from './render/textures.js';
import { drawnQuality } from './core/tiers.js';
import { createInput, attachKeyboard } from './core/input.js';
import { defaultProgress } from './core/save.js';
import { STARTER_SPEC, carKey } from './core/wallet.js';
import { streetLocked, lockPrompt, lockHow } from './core/carlock.js';
import { storyGift } from './core/story.js';
import { respawnPlacement } from './core/health.js';
import { clearAroundCar, clearLaneAhead, START_SAFE_M } from './core/spawnclear.js';
import { findRespawnSpot, respawnHeading } from './core/respawn.js';
import { planTeleport } from './core/teleport.js';
import { createSpots } from './systems/spots.js';
import { createFlightProbe } from './core/flightprobe.js';
import { createPlayLog } from './core/playlog.js';
import { createLoop, STEP } from './core/loop.js';
import { loopOf } from './core/records.js';
import { keepShown, shownY } from './core/camfollow.js';
import { speedLines } from './core/speedsense.js';
import { createErrorLog, consoleLog } from './core/errorlog.js';
import { createEvents } from './core/events.js';
import { createRng, angleDiff } from './core/rng.js';
import { createVehicle, stepVehicle, collideVehicles, sweepVehicles, VEHICLE_SPECS, STUCK_ROAD_T } from './entities/vehicle.js';
import { trackedMaterialCount, materialCensus } from './render/vehiclemats.js';
import { scratchPooledBytes } from './render/meshbuilder.js';
import { createVehicleMesh, updateVehicleMesh, releaseVehicleMesh, clearVehicleHits, showVehicleWear, setVehicleLights, FLEET_L2_M, prebuildBody, requestVehicleModel, vehicleModelsPending } from './render/vehiclemesh.js';
import { createChaseCamera } from './render/chasecam.js';
import { createTitleCam, titlePose } from './render/titlecam.js';
import { createTouchControls } from './ui/touch.js';
import { createHud } from './ui/hud.js';
import { injectStyles } from './ui/styles.js';
import { createParkedCars } from './systems/parked.js';
import { createMapUi } from './systems/mapui.js';
import { createAudio } from './systems/audio.js';
import { createRadio } from './systems/radio.js';
import { createPeds } from './systems/peds.js';
import { createFleet } from './systems/fleet.js';
import { createEconomy } from './systems/economy.js';
import { testModeOn, profileStorage, unlimitedMoneyOn } from './core/testmode.js';
import { createFuel, registerFuelScreen } from './systems/fuel.js';
import { createRepair, registerRepairScreen } from './systems/repair.js'; // car damage that stays and its repair (core/wear.js)
import { createCodes } from './systems/codes.js';
import { nativeAds } from './core/nativeads.js';
import { createNeedOffers } from './systems/needoffers.js';
import { createGift } from './systems/gift.js';
import { createSpecial } from './systems/special.js';
import { createSeason } from './systems/season.js';
import { createReminders, nativeReminders } from './systems/reminders.js';
import { registerSeasonScreen } from './ui/seasonscreen.js';
import { createHouseSignSystem } from './systems/housesign.js';
import { createHouseSign } from './render/housesign.js';
import { storeBuild } from './core/storebuild.js';
import { validDay } from './core/daily.js';
import { registerGiftScreen } from './ui/giftscreen.js';
import { chooseAds, createSampleAds, sampleAdsOn } from './ui/sampleads.js';
import { createAmmo } from './systems/ammo.js';
import { registerOfferScreens } from './ui/offers.js';
import { createTraffic } from './systems/traffic.js';
import { createDayNight, nightAt } from './systems/daynight.js';
import { frontSolids } from './world/sbfronts.js';
import { dressForTiles } from './world/tilecity.js';
import { createFrontMesh } from './render/frontmesh.js';
import { planPlaces, walkReach, markShopFronts } from './world/sbplaces.js';
import { DAY_MINUTES } from './core/realfeel.js'; // SB:A1
import { createActivities } from './systems/activities.js';
import { createPolice, resetHeat, SWAT_SPEC } from './systems/police.js';
import { respawnToll, BAIL_POINTS } from './core/heat.js';
import { createCombat, layDown, warmCombat } from './systems/combat.js';
import { createCrew } from './systems/crew.js';
import { createMissions } from './systems/missions.js';
import { createScore } from './systems/score.js';
import { createWallet } from './systems/wallet.js'; // SB:D3
import { createPhone } from './systems/phone.js'; // SB:D4
import { createJobs } from './systems/jobs.js'; // SB:D5
import { createStorySystem } from './systems/story.js';
import { createStorySlice } from './systems/storyslice.js';
import { createLoaner } from './systems/loaner.js';
import { createStoryChainC } from './systems/storychainc.js';
import { createStoryPinks } from './systems/storypinks.js';
import { createStoryChainE } from './systems/storychaine.js';
import { createTurfSystem } from './systems/turf.js';
import { createEncounters } from './systems/encounters.js';
import { createStoryChainD } from './systems/storychaind.js';
import { createStoryChainF } from './systems/storychainf.js';
import { createStoryFinale } from './systems/storyfinale.js';
import { createSideJobs } from './systems/sidejobs.js';
import { createServiceCalls } from './systems/servicecalls.js';
import { createChaseReport } from './systems/chasereport.js';
import { createInteriors } from './systems/interiors.js'; // SB:D2
import { createFuelGauge } from './ui/fuelgauge.js'; // v0.58: the compact fuel gauge (reads game.fuel.view())
import { createInteriorMesh, loadRoomModel } from './render/interiormesh.js'; // SB:D2
import { createShopSigns } from './render/shopsigns.js'; // SB:D2
import { createShopPanel, createShopHud } from './ui/shop.js'; // SB:D2
import { createWardrobePanel } from './ui/wardrobe.js';
import { createCarThumbs } from './render/carthumbs.js'; // the showroom's car pictures
import { createTuning } from './systems/tuning.js';
import { createTuningPanel } from './ui/tuning.js';
import { createStunts } from './systems/stunts.js';
import { carsClear } from './world/stunts.js';
import { createCombatFx, warmCombatFx } from './render/combatfx.js';
import { createCombatHud } from './ui/combathud.js';
import { createCinematic } from './systems/cinematic.js';
import { createTutorial } from './systems/tutorial.js';
import { createIntroReelSystem } from './systems/introreel.js';
import { createPhotoMode } from './systems/photomode.js';
import { createReplaySystem } from './systems/replay.js';
import { createHighlightSystem } from './systems/highlights.js';
import { createObjective } from './systems/objective.js';
import { createRoadRoute } from './systems/roadroute.js';
import { createEffects } from './render/effects.js';
import { createGraphics } from './render/graphics.js';
import { wantsAntialias } from './render/adaptres.js';
import { createMenu } from './ui/menu.js';
import { createBoat, stepBoat, collideBoats } from './entities/boat.js';
import { createBoatMesh, updateBoatMesh } from './render/boatmesh.js';
import { createWater, createWakeTrail, setFoamLight } from './render/water.js';
import { floatWake } from './core/floatwake.js';
import { createAircraft, stepAircraft, collideAircraft, collideGrounded } from './entities/aircraft.js';
import { createAircraftMesh, updateAircraftMesh } from './render/aircraftmesh.js';
import { createWalker, stepWalker, findEnterable, exitPosition } from './entities/onfoot.js';
// Tank (task 32): tracked craft, its mesh and the armor system.
import { stepTank, collideTank } from './entities/tank.js';
import { createTankMesh, updateTankMesh } from './render/tankmesh.js';
import { createArmor } from './systems/armor.js';
import { eyeBody, createPersonMesh, updatePersonMesh, dressPerson } from './render/personmesh.js';
import { outfitLook, CAR_IDS } from './core/shopstock.js';
import { heroLand } from './core/pedanim.js';
import { createSeatDriver, boardSeat } from './render/seatdriver.js';
import { createCarDoor } from './render/cardoor.js';
import { createRealDoor, carHasRealDoor } from './render/realdoor.js';
import { BOARD, BOARD_IN, BOARD_OUT, createBoarding, makeBoardPose, planEnter, planExit, moveOutside, stepBoarding, stopBoarding, boardingPose } from './core/boarding.js';
import { createOccupants } from './render/occupants.js';
// Police helicopter pilots and the fighter's shock ring (task 33).
import { createHeliPilots } from './systems/helipilot.js';
import { createJetFx } from './render/jetfx.js';
// Carjacking (core/carjack.js) and the saved place, craft and garage.
import { createCarjack } from './systems/carjack.js';
// Service vehicles: extras, beacons, homes and their look (docs/REVAMP.md 6.11).
import { createService } from './systems/service.js';
import { createSession } from './systems/session.js';
import { createSecrets } from './systems/secrets.js';
import { createHiddenSpots } from './systems/hiddenspots.js';
// Garages, adventures and exploring on the Miami map (docs/REVAMP.md 6.6).
import { createAdventures } from './systems/adventures.js';
import { createGarages, favoriteCar } from './systems/garages.js';
import { registerExploreScreens } from './ui/explore.js';
import { SEA_LEVEL } from './world/ground.js';
import { createRotationGate } from './core/launch.js';
import { staticTouch, pairTouch } from './core/contact.js';
import { brakeLit } from './core/brakelight.js';

const SKY = 0x9fc8e8;
// Street tiles built before the first frame (docs/PERF.md, 0.13.8
// start): pairs of (m ahead of the first view's camera along its view,
// reach m; a tile's distance counts the camera height): the tiles round
// the camera and two points down the view. The other near tiles stream
// in round the camera (behind the title on a phone).
export const START_AT = [0, 40, 80, 5, 160, 5];
export const START_VIEW_M = 70;
// Tile building time a frame (ms): while the title shows (nothing to
// steer yet) the streamer gets more, so the near tiles are done sooner.
// (The title draws 30 pictures a second, TITLE_FPS: 10 ms a picture keeps
// about the 6 ms a refresh it had at 60.)
const STREAM_MS = 3, STREAM_TITLE_MS = 10;
export const TITLE_FPS = 30;
// In play the streamer gets only the room left in a 60 a second frame (the
// frame's steps and render work so far, plus the last draws' time), at
// least STREAM_MIN_MS: on a slow phone tiles come in a little later
// instead of every frame running long. A fast device always has the full
// STREAM_MS. (The streamer's own urgent case, ground the player stands on,
// still takes 6 ms.)
const STREAM_MIN_MS = 1, FRAME_MS = 1000 / 60;
// The streamer builds ahead: the lead point is where the camera will be in
// LEAD_S s at the player's speed (at most LEAD_MAX_M m off). Behind the
// title it is the place the next start puts the player. A cut (start,
// respawn, teleport) builds every tile within SNAP_BUILD_M m of the new
// spot at once, so the first picture there is never bare blocks.
export const LEAD_S = 4, LEAD_MAX_M = 220, SNAP_BUILD_M = 90;
// Cars past this (m) are drawn as a body only (no wheels or lamps; a fleet
// body as its L2 shell): FLEET_L2_M, where the fleet's own levels put it
// (was 75 m, 0.13.8).
const CAR_FAR_M = FLEET_L2_M;
// The player's look-ahead collision warm (fixedUpdate): from this speed (m/s), this far ahead (s).
const WARM_MIN_V = 10, WARM_AHEAD_S = 1.5;
// The wake trail's foam lives under 5.8 s (render/water.js).
const WAKE_IDLE = 6;

// city: a ready-made city object (the Miami map, see world/maps.js);
// left out, the procedural island is generated as before.
//
// The build runs as a generator (createGameSteps) that yields { label, pct }
// between stages, so main.js can give the browser a turn and draw a real
// progress bar; createGame runs it straight through (tests, tools).
export function createGame(opts) {
  const it = createGameSteps(opts);
  let r = it.next();
  while (!r.done) r = it.next();
  return r.value;
}

// Crafts whose centers are farther apart than this (m, plus their travel
// in the step) cannot touch: the longest body (a yacht, a bus, the heavy
// helicopter) is 14 m, so two half-lengths and a wide margin.
export const PAIR_REACH = 30;
// Empty boats and aircraft at rest farther than this (m) from the player sleep.
export const FAR_SLEEP_M = 260;

export function* createGameSteps({ canvas, uiRoot, city: givenCity = null, warmBehindTitle = false, baseTextures = null, fixedWork = false, startCar = STARTER_SPEC }) {
  // The clock the city stream budgets its draw-time work by. Normally the
  // page's own; with fixedWork (test runs, ?fixedwork) a counter that moves
  // a fixed 0.05 ms a reading, so a draw does the same work on any machine.
  // Game logic still reads caches that draws fill (the dressed lots, the
  // ground's net); on identical inputs a sim-locked test run on a slow and a
  // fast machine then plays the same (0.58 getaway chase).
  let workT = 0;
  const workNow = fixedWork ? () => (workT += 0.05) : () => performance.now();
  yield { label: 'Preparing', pct: 2 };
  const rng = createRng(77123);
  const city = givenCity || generateCity();
  const collision = createCollisionWorld();
  const events = createEvents();
  const input = createInput();

  // --- Drawing setup. ---
  // Multisampling only where pixels are big (ratio <= 1.5); on denser
  // phone screens the adaptive resolution keeps edges clean instead.
  // stencil: the Low tier's building shadows darken each pixel once (render/castshade.js).
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: wantsAntialias(window.devicePixelRatio || 1), powerPreference: 'high-performance', stencil: true });
  const scene = new THREE.Scene();
  scene.background = new THREE.Color().setHex(SKY, THREE.SRGBColorSpace);
  scene.fog = new THREE.Fog(scene.background.getHex(), 220, 1050);
  const camera = new THREE.PerspectiveCamera(62, 1, 0.5, 1800);
  const hemi = new THREE.HemisphereLight(0xe4f1ff, 0x8a8272, 1.9);
  const sun = new THREE.DirectionalLight(0xfff0d8, 1.7);
  sun.position.set(0.55, 1, 0.35);
  scene.add(hemi, sun);
  // Garages, adventures and locked routes go on a real map before its
  // tiles are dressed (lot dressing skips the garage rects).
  // SB:B3 street fronts: planned before any tile is built (buildings.js leaves the fronted boxes plain).
  // Both in world/tilecity.js, which the street tiles' worker runs on its own copy of the map.
  const tFronts = performance.now();
  dressForTiles(city);
  for (const b of frontSolids(city.fronts)) collision.addBox(b[0], b[1], b[2], b[3], b[4], 'front');
  city.frontsPlanMs = performance.now() - tFronts; // a load number for scripts/seen/b3.mjs, not used by any logic
  yield { label: 'Painting textures', pct: 8 };
  // A real map (city.landGrid) is streamed in tiles round the camera. Its
  // textures are drawn in their own stage (the same set buildRealCity makes).
  let textures = null;
  if (city.landGrid && typeof document !== 'undefined') {
    const sn = city.streetNames;
    const names = sn ? sn.plates || [...sn.x.slice(0, 16), ...sn.z.slice(0, 16)] : [];
    // The base set was painted in a worker while the city was built
    // (render/texload.js, started by main.js): wait for it here (the
    // caller awaits `wait`), then only the street name signs are painted.
    if (baseTextures && baseTextures.seed === city.seed + 7) {
      // While the worker paints, the main thread would sit idle: it builds
      // car bodies then, one a load step (the cache traffic's warm list
      // reads later, behind the title or at Play), until the worker is done.
      let painted = false;
      baseTextures.promise.then(() => { painted = true; });
      for (const id of Object.keys(VEHICLE_SPECS)) {
        if (painted) break;
        if (prebuildBody(VEHICLE_SPECS[id])) yield { label: 'Painting textures', pct: 8 };
      }
      yield { label: 'Painting textures', pct: 8, wait: baseTextures.promise };
      textures = baseTextures.finish(names);
    }
    if (!textures) textures = createTextures(city.seed + 7, names);
  }
  yield { label: 'Building streets', pct: 20 };
  // A real map: the far level and the whole map's collision here, then only
  // the street tiles the first view stands on, one stage each (the rest
  // stream in round the camera, behind the title on a phone).
  const cityMesh = city.landGrid ? buildRealCity(city, collision, { ...(textures ? { textures } : {}), treeBatch: renderer.extensions.has('WEBGL_multi_draw'), startNear: -1, now: workNow, tileFetch: fixedWork ? null : tileFetch() }) : buildCityMesh(city, collision);
  const stream0 = cityMesh.userData.stream;
  if (stream0) {
    // The tiles the first view sees close: round the title shot's camera
    // (the designed start view) or the start, and two points ahead.
    const sv = city.startView, sp = city.spawn;
    const pose = sv && sv.camera ? titlePose(sv, 0, true, { x: 0, y: 0, z: 0, lx: 0, ly: 0, lz: 0, fov: 0 }) : null;
    const x0 = pose ? pose.x : sp.x, z0 = pose ? pose.z : sp.z;
    const h = pose ? Math.atan2(pose.lz - pose.z, pose.lx - pose.x) : sp.heading || 0;
    const at = { position: { x: 0, y: 2, z: 0 } };
    let n = 0;
    for (let k = 0; k < START_AT.length; k += 2) {
      at.position.x = x0 + Math.cos(h) * START_AT[k];
      at.position.z = z0 + Math.sin(h) * START_AT[k];
      while (n < 6 && stream0.prime(at, START_AT[k + 1])) yield { label: 'Building streets', pct: 26 + 2 * n++ };
    }
    // Then everything the title shot sees close (owner 2026-12-10: no bare
    // blocks that suddenly get their skin): the tiles within START_VIEW_M of
    // a point START_VIEW_M ahead of the camera, and of the camera itself.
    at.position.x = x0 + Math.cos(h) * START_VIEW_M;
    at.position.z = z0 + Math.sin(h) * START_VIEW_M;
    while (n < 10 && stream0.prime(at, START_VIEW_M)) yield { label: 'Building streets', pct: Math.min(38, 26 + 2 * n++) };
    at.position.x = x0;
    at.position.z = z0;
    while (n < 10 && stream0.prime(at, START_VIEW_M)) yield { label: 'Building streets', pct: Math.min(38, 26 + 2 * n++) };
    // The spawn itself, when the title shot looks from elsewhere: a quick
    // tap on Play must not stand on unbuilt ground.
    if (pose) {
      at.position.x = sp.x;
      at.position.z = sp.z;
      while (n < 12 && stream0.prime(at, SNAP_BUILD_M)) yield { label: 'Building streets', pct: Math.min(38, 26 + 2 * n++) };
    }
    // Commit visibility once for the actual first camera, retaining the
    // spawn neighborhood even when it is far from the title.
    at.position.x = x0;
    at.position.z = z0;
    stream0.update(at, Infinity, 0, false, sp);
  }
  yield { label: 'Building streets', pct: 40 };
  scene.add(cityMesh);
  // The walk-in places are picked before the fronts are drawn: a front that holds one shows the shop's name only.
  city.places = markShopFronts(city, planPlaces(city, walkReach(collision)));
  const frontMesh = createFrontMesh(city, cityMesh, 1); // SB:B3
  scene.add(frontMesh.group);
  // Animated sea in place of the flat placeholder. Sea level sits a
  // little below the land so waves never wash over the beach.
  const SEA_Y = SEA_LEVEL; // world/ground.js: the one water surface
  cityMesh.remove(cityMesh.userData.water);
  const water = createWater({});
  // Draw the sea "behind" the land wherever the two nearly touch, so
  // distant shorelines do not flicker.
  for (const m of [water.near, water.far]) {
    if (m && m.material) {
      m.material.polygonOffset = true;
      m.material.polygonOffsetFactor = 6;
      m.material.polygonOffsetUnits = 6;
    }
  }
  const sea = new THREE.Group();
  sea.position.y = SEA_Y;
  sea.add(water.mesh);
  scene.add(sea);
  const wake = createWakeTrail(sea);

  const waterCollision = createCollisionWorld();
  for (const r of city.piers) waterCollision.addBox(r.x0, r.z0, r.x1, r.z1, 2, 'pier');

  const game = {
    city, collision, waterCollision, events, input, rng, renderer, scene, camera,
    lights: { hemi, sun },
    world: { collision, waterCollision, city, time: 0, crafts: null },
    // How each kind of craft is simulated and drawn. Boats and aircraft
    // register themselves here.
    kinds: {
      car: { step: stepVehicle, createMesh: createVehicleMesh, updateMesh: updateVehicleMesh, releaseMesh: releaseVehicleMesh, clearDamage: clearVehicleHits, showWear: showVehicleWear },
      boat: { step: stepBoat, createMesh: createBoatMesh, updateMesh: updateBoatMesh },
      plane: { step: stepAircraft, createMesh: createAircraftMesh, updateMesh: updateAircraftMesh },
      heli: { step: stepAircraft, createMesh: createAircraftMesh, updateMesh: updateAircraftMesh },
      tank: { step: stepTank, createMesh: createTankMesh, updateMesh: updateTankMesh },
    },
    vehicles: [],
    actors: [], // every live person (combat actors, see docs/COMBAT.md)
    aim: { dx: 1, dy: 0, dz: 0, manual: false }, // set by the aiming controls
    systems: [],
    resizeHooks: [], // functions (width, height, pixelRatio) called on resize
    renderFrame: null, // optional replacement for the final draw call
    // performance.now() (ms) at the first step of the frame being drawn, -1
    // when not known: the graphics module times the frame's JavaScript from
    // it to the draw (adaptive resolution); never read by game logic.
    frameStartMs: -1,
    craftStepMs: 0, // ms the craft steps and contacts took since the last drawn frame (core/flightprobe.js)
    drawn: 0, // frames drawn so far (the HUD was filled for each)
    // Errors caught round each system and at the frame loop (shown once each).
    errors: createErrorLog({ log: consoleLog }),
    time: 0, // simulated seconds since start
    clock: 9, // time of day in hours, 0..24 (the day/night system advances it)
    cityMesh,
    waypoint: null,
    // A map with its own activity list (Miami: none yet); null builds the
    // procedural courses (systems/activities.js).
    courses: Array.isArray(city.courses) ? city.courses : null,
    // Everything that is saved between sessions lives here.
    // Score, medals, best times and settings (no money: everything is
    // available from the start). The economy system loads a saved copy
    // into this same object when the game starts.
    progress: defaultProgress(),
    paused: false,
    quality: 1,
    player: {
      mode: 'car', // 'foot', or the kind of craft being driven
      vehicle: null,
      walker: null,
      y: 0,
      x: city.spawn.x, z: city.spawn.z, heading: city.spawn.heading,
      health: 100, armor: 0, wanted: 0,
    },
    hudState: {
      mode: 'car', speedKmh: 0, health: 100, armor: 0, wanted: 0,
      district: '', time: 9, vehicleHealth: 1, weapon: null, ammo: null,
    },
    addSystem(sys) {
      game.systems.push(sys);
      return sys;
    },
    addVehicle(v) {
      const kind = game.kinds[v.kind];
      v.mesh = kind.createMesh(v.spec, v.color);
      const pending = v.kind === 'car' && requestVehicleModel(v.spec);
      if (pending) pending.then(() => { if (v.mesh) v.meshDirty = true; });
      v.meshDirty = true;
      scene.add(v.mesh);
      game.vehicles.push(v);
      kind.updateMesh(v.mesh, v, 1, game.time);
      return v;
    },
    removeVehicle(v) {
      // Never leave the player sitting in a craft that is gone (its mesh is
      // dropped below): out onto the spot where it was.
      if (v && v === game.player.vehicle) {
        const p = game.player, w = p.walker;
        v.driver = null;
        p.vehicle = null;
        if (w) {
          w.x = w.px = v.x;
          w.z = w.pz = v.z;
          w.heading = w.pheading = v.heading;
          w.vx = w.vz = 0;
        }
        if (game.setPlayerMode) game.setPlayerMode('foot');
        events.emit('exit', v);
      }
      const i = game.vehicles.indexOf(v);
      if (i >= 0) game.vehicles.splice(i, 1);
      // A damaged car's private paint (and its fade twins) is held by the
      // vehicle material registry until released: let go of it here, before
      // the mesh is dropped (0.51.2 to 0.57.0 nulled the mesh first, so the
      // vehicleRemoved listener never saw it and every damaged car that left
      // the world kept its materials: the soak's heap growth).
      if (v.mesh) {
        scene.remove(v.mesh);
        const kind = game.kinds[v.kind];
        if (kind && kind.releaseMesh) kind.releaseMesh(v.mesh);
      }
      v.mesh = null;
      v.removed = true;
      events.emit('vehicleRemoved', v);
    },
  };

  // Work the first view does not need, done after the first frames of
  // play, one job a drawn frame (game.later(fn), in the order given):
  // what it makes is never read by the simulation's answers, only its
  // cost moves out of the start (0.13.9 hitches and start).
  const laterJobs = [];
  let drawnFrames = 0;
  game.later = (fn) => { laterJobs.push(fn); };
  function runLater() {
    const f = laterJobs.shift();
    try {
      f();
    } catch (e) {
      game.errors.report('later', e);
    }
  }

  // --- Player starts in a car on the street. ---
  // `startCar`: the start car, or the one an automated run asked for (main.js ?startcar).
  const car = createVehicle(VEHICLE_SPECS[startCar] ? startCar : STARTER_SPEC, city.spawn.x, city.spawn.z, city.spawn.heading, rng);
  car.driver = 'player';
  car.starter = true; // the untouched first car: Start (session.startFresh) removes it
  game.addVehicle(car);
  game.player.vehicle = car;

  const chase = createChaseCamera(camera);
  game.chase = chase;
  // The title shot (6.8) and the blend from it to the chase camera.
  const titleCam = createTitleCam(camera, chase);
  game.titleCam = titleCam;
  const camTarget = { x: car.x, z: car.z, y: 0, heading: car.heading, pitch: 0, roll: 0, speed: 0, height: 1.2, vehicle: null };
  game.camHeading = car.heading;
  game.camTarget = camTarget;
  chase.snap(camTarget, collision);

  injectStyles();
  const touch = createTouchControls(uiRoot, input);
  const hud = createHud(uiRoot);
  game.touch = touch;
  game.hud = hud;
  // A tap on the grown minimap opens the full map (the map button's own path, systems/mapui.js).
  hud.onMapTap = () => { input.press('map'); input.release('map'); };
  attachKeyboard(input);
  touch.setMode('car');
  // The camera view the player chose (VIEW tapped, or held for the ring: ui/touch.js): saved with the
  // other settings, named in a toast. The first two taps of a session say the button can be held.
  let viewTaps = 0;
  function viewChosen(name, hint) {
    game.progress.settings.firstPerson = chase.getPreferFirst();
    if (chase.getCarView()) game.progress.settings.carView = chase.getCarView();
    hud.toast('Camera: ' + name + (hint || ''), hint ? 2.2 : 1.2);
  }
  if (touch.setViewPicker) {
    touch.setViewPicker({
      names: () => chase.viewNames(),
      current: () => chase.getView(),
      pick(name) { const got = chase.pickView(name); if (got) viewChosen(got, ''); },
    });
  }

  game.world.crafts = game.vehicles;

  // --- The player on foot. ---
  const p0 = game.player;
  p0.walker = createWalker(p0.x, p0.z, p0.heading);
  const personMesh = createPersonMesh(outfitLook('street'));
  personMesh.userData.person.anim.hero = true; // the player's own walk, run, idle and landings (core/pedanim.js)
  personMesh.visible = false;
  personMesh.rotation.order = 'YXZ'; // lets the knock-down pose tip it over
  scene.add(personMesh);
  personMesh.userData.person.holster = true; // the weapon shows only while in use (personmesh.js HOLSTER_S)
  game.personMesh = personMesh; // the seen scripts read whether it is hidden at eye level
  game.posePerson = (w) => updatePersonMesh(personMesh, w, 1); // the replay walks the body from its record
  // The same look seated at the wheel, seen from outside in a car (render/seatdriver.js).
  const seatDriver = createSeatDriver(outfitLook('street'));
  game.seatDriver = seatDriver;
  // Drivers, passengers and riders in the nearest occupied cars and bikes (render/occupants.js).
  const occupants = createOccupants(game);
  game.occupants = occupants;
  const exitSpot = { x: 0, z: 0, ok: false };
  // Further out a boat looks for a dock, a ramp or the shore to step onto (m past the usual step).
  const BOAT_EXIT_REACH = [1.2, 2.4, 3.6];
  const uiModeFor = (kind) => kind;

  // Nearest safe standing spot on land: walk a line from the given
  // point toward the closer of the main island and the airfield.
  const landAim = { x: 0, z: 0 };
  function findRescueSpot(x, z, out) {
    const islet = city.airfield && city.airfield.islet;
    const ix = islet ? (islet.x0 + islet.x1) / 2 : 0, iz = islet ? (islet.z0 + islet.z1) / 2 : 0;
    const toIslet = !!islet && Math.hypot(x - ix, z - iz) < Math.hypot(x, z) - 500;
    let tx = toIslet ? ix : 0, tz = toIslet ? iz : 0;
    // A real map has no land at the origin: aim for the nearest dry land.
    if (city.landTarget) {
      city.landTarget(x, z, landAim);
      tx = landAim.x;
      tz = landAim.z;
    }
    const d = Math.hypot(tx - x, tz - z) || 1;
    const ux = (tx - x) / d, uz = (tz - z) / d;
    out.x = tx;
    out.z = tz;
    out.ok = true;
    for (let t = 0; t < d; t += 3) {
      const px = x + ux * t, pz = z + uz * t;
      if (city.shoreDist(px, pz) > 4 && !collision.resolveCircle(px, pz, 0.6, 0).hit) {
        out.x = px;
        out.z = pz;
        break;
      }
    }
    return out;
  }

  game.setPlayerMode = (mode) => {
    const p = game.player;
    p.mode = mode;
    touch.setMode(uiModeFor(mode));
    chase.setPreferFirst(game.progress.settings.firstPerson === true);
    chase.setCarView(game.progress.settings.carView);
    chase.setMode(mode);
    personMesh.visible = mode === 'foot';
    events.emit('mode', mode);
  };
  // Getting in and out, seen (core/boarding.js): the rule is instant as ever, the figure
  // and the camera take a fraction of a second to follow. Only a press of the player
  // plays it (`seen`); a scene that seats or stands the player cuts as before.
  const board = createBoarding();
  const boardPose = makeBoardPose();
  const BSEAT = { x: 0, y: 0, z: 0, fig: false, door: false, sit: 1 };
  const camFrom = new THREE.Vector3(), camFromQ = new THREE.Quaternion();
  let camFromFov = 0, camT0 = 0, camDur = 0, ghostOn = false, jackDoor = 0;
  game.boarding = board;
  const carDoor = createCarDoor();
  game.carDoor = carDoor;
  const realDoor = createRealDoor(); // a car built with real doors swings its own (render/realdoor.js)
  game.realDoor = realDoor;
  // The car the player is getting out of keeps its full body, the one with the door, until
  // the door is shut again (render/vehiclemesh.js reads v.doorHeld beside "driven by the player").
  let doorCar = null;
  const holdDoorCar = (c) => {
    if (doorCar && doorCar !== c) doorCar.doorHeld = false;
    doorCar = c;
    if (c) c.doorHeld = true;
  };
  // Off for players (D 2026-12-31, on the clip: the look is rejected: a flap under a closed
  // window, a flat black opening, the body through the glass). The press cuts as it did
  // before. `?boarding=1` turns the seen move on for the lab and for showing D the next
  // version. For players it plays only on a car whose model has real doors
  // (render/realdoor.js carHasRealDoor), each approved by D car by car: the Kestrel,
  // D 2026-12-31 19:40 UTC. Every other craft cuts.
  game.boardSeen = /[?&]boarding=1(?:&|$)/.test((typeof location !== 'undefined' && location.search) || '');
  const BOARD_CAM_S = 0.4, BOARD_STEP = 1 / 60;
  function boardCam() {
    camFrom.copy(camera.position);
    camFromQ.copy(camera.quaternion);
    camFromFov = camera.fov;
    camT0 = game.time;
    camDur = BOARD_CAM_S;
  }
  game.enterVehicle = (v, seen = false) => {
    const p = game.player;
    // A craft already taken off the map (swept, towed in, a hull gone) has
    // no mesh any more: driving it would break every draw.
    if (!v || v.removed || !v.mesh) return false;
    const w = p.walker;
    const from = seen && (game.boardSeen || carHasRealDoor(v)) && !p.vehicle && w && (!w.life || w.life === 'ok');
    v.driver = 'player';
    v.asleep = false;
    v.parked = false;
    p.vehicle = v;
    game.setPlayerMode(v.kind);
    stopBoarding(board);
    holdDoorCar(null);
    if (from && v.spec) {
      boardSeat(v, BSEAT);
      const c = Math.cos(v.heading), s = Math.sin(v.heading), dx = w.x - v.x, dz = w.z - v.z;
      if (planEnter(board, v, dx * c + dz * s, dz * c - dx * s, angleDiff(w.heading, v.heading), BSEAT.x, BSEAT.y, BSEAT.z, v.spec.width / 2, BSEAT.door, BSEAT.sit)) {
        board.fig = BSEAT.fig;
        board.pre = board.door && v.doorOpen > 0; // a carjack left it open
        board.oy = (w.up || w.ramp ? w.y : 0) - v.mesh.position.y;
        boardCam();
      }
    }
    events.emit('enter', v);
    return true;
  };
  game.findRescueSpot = findRescueSpot;
  // ENTER on a craft: empty ones are entered at once, occupied ones are
  // carjacked (systems/carjack.js runs the sequence and enters at the end).
  // A premium car the street put there stays shut until the player owns the
  // model (core/carlock.js): the prompt strip says so, a tap says how it is had.
  // (A daily's lent car opens again while its run is on: stepping out by mistake never ends the run.)
  game.carLocked = (v) => streetLocked(v, game.progress ? game.progress.wallet : null) && !(v.eventCar && game.streetEvents && game.streetEvents.active);
  game.tryEnterVehicle = (v) => {
    if (game.carLocked(v)) {
      const key = carKey(v.spec.id);
      const o = game.wallet && game.wallet.offer ? game.wallet.offer(key) : null;
      hud.toast(lockHow(v.spec.id, { onSale: CAR_IDS.includes(v.spec.id), gift: storyGift(key), earn: o && o.lock ? o.lock : '' }), 4, 'hint');
      return false;
    }
    if (v.driver && v.driver !== 'player' && game.carjack) return game.carjack.start(v);
    game.enterVehicle(v, true);
    return true;
  };
  // Test hook: put a fresh car on the map and keep it from being swept away.
  game.debug = {
    // Car models still on their way from the model worker (scripts/showroom-shots.mjs waits for none).
    modelsPending: () => vehicleModelsPending(),
    // Fill of the bounded caches the soak's heap samples watch (scripts/soak.mjs LAB_CACHES).
    caches() {
      const st = game.cityMesh && game.cityMesh.userData && game.cityMesh.userData.stream;
      const L = st && st.lotLayer ? st.lotLayer() : null;
      return {
        vehicleMaterials: trackedMaterialCount(),
        materialCensus: (() => {
          const used = new Set();
          if (game.scene) game.scene.traverse((o) => { const m = o.material; if (Array.isArray(m)) for (const x of m) used.add(x); else if (m) used.add(m); });
          return materialCensus(used);
        })(),
        scratchMB: +(scratchPooledBytes() / 1048576).toFixed(1),
        dressedLots: L && L.cache && L.cache.size ? L.cache.size() : null,
        dressMax: L && L.cache && L.cache.max ? L.cache.max() : null,
        dressMade: L && L.cache ? L.cache.stats.dressed : null,
        dressEvicted: L && L.cache ? L.cache.stats.evicted : null,
        lotShapesKept: L ? L.stats.kept : null,
        propShapesKept: collision.layerNamed && collision.layerNamed('props') ? collision.layerNamed('props').stats.kept : null,
        edgeShapesKept: collision.layerNamed && collision.layerNamed('edges') ? collision.layerNamed('edges').stats.kept : null,
        lotShapesMade: L ? L.stats.shapes : null,
        lotsDropped: L ? L.stats.dropped : null,
        lotCells: L ? L.stats.cells : null,
        vehicles: game.vehicles.length,
      };
    },
    spawnCar(specId, x, z, heading = 0) {
      // 'swat': the SWAT unit's armored truck (its own spec on the SUV chassis).
      const unit = specId === 'swat' ? SWAT_SPEC : null;
      const v = createVehicle(unit ? unit.id : specId, x, z, heading, unit ? null : rng);
      if (unit) {
        v.spec = unit;
        v.color = unit.colors[0];
        v.health = unit.health;
        v.unit = unit.unit;
      }
      v.home = { craft: v };
      return game.addVehicle(v);
    },
    // A boat on the water (screenshots and tests).
    spawnBoat(specId, x, z, heading = 0) {
      const v = createBoat(specId, x, z, heading, rng);
      v.home = { craft: v };
      return game.addVehicle(v);
    },
    // An aircraft at x, z, y m up (scripts/perf-views.mjs: a helicopter over the rooftops).
    spawnAircraft(specId, x, z, heading = 0, y = 0) {
      const v = createAircraft(specId, x, z, heading, rng);
      v.y = v.py = y;
      v.onGround = y <= 0;
      v.home = { craft: v };
      return game.addVehicle(v);
    },
    // A parked car with somebody at the wheel (team: 'civ' | 'police' | 'crew').
    spawnOccupied(specId, x, z, heading = 0, team = 'civ') {
      const v = game.debug.spawnCar(specId, x, z, heading);
      v.driver = { dead: false, debug: true };
      v.ai = v.driver;
      v.occupantTeam = team;
      v.controls = { steer: 0, throttle: 0, brake: 1, handbrake: true };
      return v;
    },
  };
  game.exitVehicle = (seen = false) => {
    const p = game.player;
    const v = p.vehicle;
    if (!v) return false;
    // Cars and boats: jump out at any speed (the car keeps going). Aircraft must land first.
    const aircraft = v.kind === 'plane' || v.kind === 'heli';
    if (!v.wrecked && aircraft && (v.y > 0.6 || Math.abs(v.speed) > 3)) {
      hud.toast(v.y > 0.6 ? 'Land first' : 'Slow down to get out', 1.5);
      return false;
    }
    const boat = v.kind === 'boat';
    let rolling = Math.abs(v.speed) > 1;
    exitPosition(v, game.world, exitSpot);
    // A boat stopped a few strides off a dock, a ramp or the shore: step
    // across onto it (BOAT_EXIT_REACH, D 2026-12-13: "you can't get out").
    for (let i = 0; boat && !exitSpot.ok && i < BOAT_EXIT_REACH.length; i++) exitPosition(v, game.world, exitSpot, BOAT_EXIT_REACH[i]);
    if (!exitSpot.ok && (boat || v.wrecked || aircraft)) {
      // Out on open water (or ditched, wrecked): swim to the nearest dry land.
      findRescueSpot(v.x, v.z, exitSpot);
      hud.toast(boat && !v.wrecked ? 'Swam to shore' : 'Rescued! Back on dry land.', 2.5);
      rolling = false;
    }
    if (!exitSpot.ok) {
      hud.toast('No room to get out here', 2);
      return false;
    }
    v.driver = null;
    const w = p.walker;
    w.x = w.px = exitSpot.x;
    w.z = w.pz = exitSpot.z;
    w.heading = w.pheading = v.heading;
    w.vx = w.vz = 0;
    if (rolling) {
      // Hop out in the car's direction of travel, with a bit of its speed.
      const sp = v.speed, h = v.heading;
      w.vx = Math.cos(h) * sp * 0.5;
      w.vz = Math.sin(h) * sp * 0.5;
    }
    p.vehicle = null;
    game.setPlayerMode('foot');
    stopBoarding(board);
    holdDoorCar(null);
    if (seen && (game.boardSeen || carHasRealDoor(v)) && v.mesh && v.spec) {
      boardSeat(v, BSEAT);
      const c = Math.cos(v.heading), s = Math.sin(v.heading), dx = w.x - v.x, dz = w.z - v.z;
      if (planExit(board, v, dx * c + dz * s, dz * c - dx * s, BSEAT.x, BSEAT.y, BSEAT.z, v.spec.width / 2, v.spec.length / 2, BSEAT.door, BSEAT.sit)) {
        board.oy = -v.mesh.position.y;
        if (board.door) holdDoorCar(v);
        boardCam();
      }
    }
    // The hop down out of the seat: at once when nothing is shown, else as the feet reach the street.
    if (!board.mode || rolling) heroLand(personMesh.userData.person.anim, rolling ? 0.8 : 0.45);
    events.emit('exit', v);
    return true;
  };

  yield { label: 'Placing traffic', pct: 50 };
  game.parkedCars = game.addSystem(createParkedCars(game));
  game.map = game.addSystem(createMapUi(game, uiRoot));
  game.audio = game.addSystem(createAudio(game));
  game.playLog = game.addSystem(createPlayLog(game)); // this run's counts, for the player's own report (core/playlog.js)
  installPress(game); // menu taps: a short buzz and a quiet tick (ui/press.js)
  game.radio = game.addSystem(createRadio(game, uiRoot));
  game.peds = game.addSystem(createPeds(game));
  // Saved progress (score, medals, best times, settings) lives in the
  // browser's own storage on this device. Some private modes forbid it.
  let storage;
  try {
    storage = window.localStorage;
  } catch {
    storage = null;
  }
  // The testing profile (hidden About tools, core/testmode.js): its own keys, the normal save untouched.
  game.testMode = testModeOn(storage);
  if (game.testMode) storage = profileStorage(storage);
  // Unlimited money: only ever on in the testing profile (its flag is under its own keys).
  game.unlimitedMoney = game.testMode && unlimitedMoneyOn(storage);
  game.economy = game.addSystem(createEconomy(game, storage));
  game.session = game.addSystem(createSession(game, storage));
  // First drive: GAS glows until its first press on a save that has never driven (first-player QA, v0.58.25).
  { const d = loopOf(game.progress).dist; let m = 0; for (const k in d) m += d[k] || 0; touch.setGasHint(m < 50); }
  yield { label: 'Placing traffic', pct: 60 };
  game.fleet = game.addSystem(createFleet(game));
  game.traffic = game.addSystem(createTraffic(game));
  // The designed first view: moving cars on the start street behind the title (6.8).
  // The quiet minute begins when Play is pressed (session.startFresh, core/quietstart.js),
  // which takes these cars away again.
  if (city.startView) game.traffic.seedStart(city.startView.traffic);
  game.daynight = game.addSystem(createDayNight(game, { dayMinutes: DAY_MINUTES })); // SB:A1
  game.seaY = SEA_Y;
  game.activities = game.addSystem(createActivities(game, uiRoot));
  game.police = game.addSystem(createPolice(game));
  // Traffic bodies (and the police car, tank and helicopter) built now, a
  // few between load steps, not one every six steps after Start (a 24 ms
  // traffic step on a desktop about 2 s into play, 0.17.x hunt).
  // warmBehindTitle (a launch that shows the title, main.js): the bodies
  // are built behind the title instead, a few a frame (core/spatial.js
  // createWarmer), and continue incrementally after a quick tap on Play.
  // Tools can still force completion with game.finishWarm(). 33 bodies were about a quarter of the
  // load at 4x CPU throttle (3 s of 12.7 s), so the title shows that much
  // sooner. Without a title (?autostart) they are built here as before.
  game.finishWarm = () => {
    while (!game.traffic.warmed) game.traffic.warm(8);
    game.police.warm(5); // police car, SWAT truck, army truck, tank, helicopter
    while (game.fleet.warm(8)); // the berths' boats, aircraft and tanks (systems/fleet.js)
    if (game.peds && game.peds.warm) while (game.peds.warm(8)); // every look's body (systems/peds.js)
  };
  if (!warmBehindTitle) {
    for (let k = 0; !game.traffic.warmed; k++) {
      game.traffic.warm(4);
      yield { label: 'Placing traffic', pct: Math.min(69, 62 + k) };
    }
    game.police.warm(5);
    while (game.fleet.warm(8));
    if (game.peds && game.peds.warm) while (game.peds.warm(8));
  }
  // Combat core and the systems built on it. Registered once here; the
  // later combat tasks fill these files without touching this one.
  yield { label: 'Setting the scene', pct: 70 };
  game.combat = game.addSystem(createCombat(game));
  // The first hit rehearsed on a stand-in (systems/combat.js warmCombat:
  // nothing of the game changes), so the first real one costs no
  // first-run code (11 to 15 ms at 4x).
  game.later(() => warmCombat(city, city.spawn.x, city.spawn.z, city.spawn.heading || 0));
  // The first shot, kill and blast of the effects the same way (render/combatfx.js
  // warmCombatFx: five small jobs, a drawn frame each, queued once the system exists).
  game.later(() => {
    const jobs = warmCombatFx(city, city.spawn.x, city.spawn.z, game.combatFx && game.combatFx.atlas);
    for (const j of jobs) game.later(j);
  });
  game.crew = game.addSystem(createCrew(game));
  game.carjack = game.addSystem(createCarjack(game)); // after traffic, police and crew: it holds the car still
  game.service = game.addSystem(createService(game)); // after combat: water-downed people, hulls put out, the tow
  // The service bodies (ambulance, tow, fire and garbage truck) and the police light bar are
  // fitted by the service look (render/servicebody.js) the first time one is made: fitted now,
  // one a load step, not at the first spawn in play (a 30 ms traffic step, 0.19 fast drive hunt).
  if (game.kinds.car.serviceFitted) {
    for (const id of Object.keys(VEHICLE_SPECS)) {
      const spec = VEHICLE_SPECS[id];
      if (!spec.service && id !== 'police') continue;
      game.kinds.car.createMesh(spec);
      yield { label: 'Setting the scene', pct: 70 };
    }
  }
  game.armor = game.addSystem(createArmor(game, uiRoot));
  game.helipilot = game.addSystem(createHeliPilots(game));
  game.missions = game.addSystem(createMissions(game, uiRoot));
  game.score = game.addSystem(createScore(game));
  game.fronts = game.addSystem({ stats: frontMesh.stats, list: frontMesh.fronts, group: frontMesh.group, render() { frontMesh.update(camera, nightAt(game.clock), game.quality, game.daynight && game.daynight.sky, drawnQuality(game)); } }); // SB:B3
  game.wallet = game.addSystem(createWallet(game, uiRoot)); // SB:D3 (after score: the HUD balance of the same step)
  // Optional videos: the app's real plugin where it has one (docs/ADS.md), else the labeled
  // stand-in player on test builds (ui/sampleads.js; never in the store build).
  if (!game.testMode) game.ads = chooseAds(nativeAds(), createSampleAds(typeof document !== 'undefined' ? document : null, () => sampleAdsOn(storage, typeof location !== 'undefined' ? location.search : '')));
  game.addSystem(createFuel(game)); // game.fuel: the shared reserve (core/fuel.js), after the wallet that pays refills
  // ?day=yyyymmdd fixes the calendar day the gift, the weekly special and the video limits read (tests and
  // the picture harness, whose scenes must not change with the date). Web test builds only.
  if (typeof location !== 'undefined' && !storeBuild()) {
    const dm = /[?&]day=(\d{8})(?:&|$)/.exec(location.search || '');
    if (dm && validDay(+dm[1])) { const fixedDay = +dm[1]; game.adDay = () => fixedDay; }
  }
  game.needOffers = game.addSystem(createNeedOffers(game)); // videos at the moment of need: after the fuel it reads
  game.gift = game.addSystem(createGift(game)); // the seven day gift: taken in the pause menu, never over play
  game.special = createSpecial(game); // the weekly special: one car a quarter off, Monday to Sunday
  game.season = game.addSystem(createSeason(game)); // four week seasons: a free track walked by playing
  // Come-back reminders: the Android app only, after the player asks for them (core/reminders.js). A no-op in a browser.
  game.reminders = game.addSystem(createReminders(game, {
    provider: nativeReminders(typeof window !== 'undefined' ? window : null),
    atTitle: () => { const boot = typeof document !== 'undefined' && document.getElementById ? document.getElementById('boot') : null; return !!boot && boot.style.display !== 'none'; },
  }));
  game.houseSign = game.addSystem(createHouseSignSystem(game, { createSign: createHouseSign })); // the game's own ad board over Coral Motors
  game.addSystem(createRepair(game)); // game.repair: after the wallet that pays and the fuel system that steps the video cooldowns
  game.fuelGauge = game.addSystem(createFuelGauge(game, uiRoot)); // hidden until a fuel system offers view()
  game.addSystem(createAmmo(game)); // game.ammo: the player's ammo reserves (core/ammo.js), after the wallet
  game.addSystem(createCodes(game)); // game.codes: promo, place and developer codes (core/promo.js), after the wallet, fuel and ammo it gives to
  game.jobs = game.addSystem(createJobs(game, uiRoot)); // SB:D5 (after score, wallet and police: it pays and reads the heat)
  game.phone = game.addSystem(createPhone(game, uiRoot, storage)); // SB:D4
  game.addSystem(createStorySystem(game, uiRoot)); // game.story (docs/DESIGN_PLAY.md package 3): after events, jobs, crew and police, which it reads
  game.addSystem(createStorySlice(game)); // A1 to A3, the cold open and Room 6 (package 4), laid over game.story
  game.addSystem(createLoaner(game)); // game.loaner: the opening's loaned car and showroom test drives (core/loaner.js), after the story it reads
  game.addSystem(createStoryChainC(game)); // Chain C, Saturday Smash (package 9), laid over game.story
  game.addSystem(createStoryPinks(game)); // Chain B, Pink Slips (package 8): races with rivals, Hot Wire, laid over game.story
  game.addSystem(createStoryChainE(game)); // Chain E, Low Tide (package 12): crates, the wave ramp, crew boats and the ferry, laid over game.story
  game.addSystem(createTurfSystem(game)); // game.turf (docs/DESIGN_PLAY.md package 5): meters, map tint, Anchor props, crew placement
  game.addSystem(createEncounters(game)); // game.encounters (docs/DESIGN_PLAY.md package 6): the street encounter director (after turf, crew, police, jobs and the story host, which it reads)
  game.addSystem(createStoryChainD(game)); // game.storyChainD (package 11): Chain D, Front Page, laid over game.story; the talk station's headlines
  game.addSystem(createStoryChainF(game)); // game.storyChainF (package 13): Chain F, Air Mail, laid over game.story (after crew, combat and the helicopter pilots)
  game.addSystem(createStoryFinale(game)); // game.storyFinale (package 14): A4 and A5, Marla's taunts, the nightly fireworks, laid over game.story
  game.addSystem(createSideJobs(game)); // game.sidejobs (docs/DESIGN_PLAY.md package 10): Fare Streak, Night Shift, wanted trophies (after service, turf and encounters, which it reads)
  game.addSystem(createServiceCalls(game)); // game.serviceCalls: tow, trash and fire calls in the service trucks (after service and side jobs, which it reads)
  // SB:D2 walk-in places: the room, its panel and the player's clothes are made here (the system is pure).
  game.addSystem(createInteriors(game, uiRoot, {
    createMesh: createInteriorMesh,
    loadRoom: loadRoomModel,
    createPanel: createShopPanel,
    createHud: createShopHud, // the clean shop HUD while inside
    createThumbs: () => createCarThumbs(renderer, scene, game.lights), // the showroom's car pictures (no new shader program)
    createSigns: createShopSigns,
    createWardrobe: createWardrobePanel, // the clothing shop's screen: outfits, hair and body (ui/wardrobe.js)
    // The player's body and the same person in the driver's seat: clothes, hair, build (render/personmesh.js dressPerson).
    dress(look) {
      dressPerson(personMesh, look);
      dressPerson(seatDriver.mesh, look);
    },
  }));
  // Full tuning (core/tuning.js): opened from a garage or the showroom counter; after the wallet, the looks and the rooms.
  game.tuning = game.addSystem(createTuning(game, uiRoot, { createPanel: createTuningPanel }));
  game.stunts = game.addSystem(createStunts(game, Array.isArray(city.rampSpots) ? { spots: city.rampSpots } : {})); // ramps, jumps and stunt medals (after score)
  game.secrets = game.addSystem(createSecrets(game));
  game.addSystem(createHiddenSpots(game, storage)); // game.hiddenSpots: the Shaare Ezra door and its minigame (world/hiddenspots.js)
  // Exploring (after score and stunts): game.explore, then the garages on it.
  yield { label: 'Setting the scene', pct: 80 };
  game.adventures = game.addSystem(createAdventures(game, storage));
  game.garages = game.addSystem(createGarages(game));
  game.favoriteCar = () => favoriteCar(game);
  // Downed and back: fresh at a quiet road, police lose interest, nothing lost.
  let snapCam = false;
  game.snapCam = () => { snapCam = true; };
  // A broken prop leaves its street tile (drawn again without it).
  events.on('propBreak', (b) => {
    const st = cityMesh.userData.stream;
    if (st && st.propBreak) st.propBreak(b.x, b.z);
  });
  let respawnKeepsHeat = false; // the RESPAWN button pressed while wanted, with too few points to pay the police off
  events.on('respawn', () => {
    snapCam = true;
    if (respawnKeepsHeat) { respawnKeepsHeat = false; return; }
    if (game.police && game.police.heat) resetHeat(game.police.heat, 3);
    game.player.wanted = 0;
  });
  // RESPAWN button (H4): back to the nearest legal spot near where you are.
  // On foot: a road or sidewalk spot clear of buildings and water. In a
  // working car or boat: the craft is set down on the nearest road (open
  // water) with full health and you stay at the wheel. Any other craft (or
  // a wreck): you step out onto dry land as before. Health is restored and
  // the wanted level clears by the existing 'respawn' rule; the HUD fades in.
  const spawnSpot = { x: 0, z: 0, ok: false, craftSide: false };
  const legalSpot = { x: 0, z: 0, ok: false };
  // The craft set down at `spot`, still, level and on the ground; a car
  // along the road with nothing stuck onto it.
  function setCraftDown(v, kind, spot) {
    v.x = v.px = spot.x;
    v.z = v.pz = spot.z;
    v.vx = v.vz = v.speed = v.yawRate = 0;
    if (v.vy !== undefined) v.vy = 0;
    // Along the road, the way its lane runs, not into the storefronts.
    if (kind === 'car') v.heading = v.pheading = respawnHeading(city, v.x, v.z, v.heading);
    // Nothing stuck onto it and an open lane ahead (owner 2026-12-10).
    if (kind === 'car') {
      clearAroundCar(game, v, (o) => game.removeVehicle(o), START_SAFE_M);
      clearLaneAhead(game, v, (o) => game.removeVehicle(o));
    }
    // Mid jump: back on the ground, level, out of the stunt's flight.
    if (v.air && v.air.on) v.air.on = false;
    if (kind === 'car' && v.y !== undefined) v.y = 0;
    v.airPitch = v.airRoll = 0;
    v.stuntRamp = false;
    v.rampH = 0;
    v.pitch = v.roll = v.pitchV = v.rollV = 0;
    v.asleep = false;
    v.meshDirty = true;
    v.throttle = v.brake = 0;
    v.wedgeT = v.stuckT = 0;
  }
  // Still wedged after STUCK_ROAD_T s of gas and reverse with no clear pose
  // near (outside QA 0.48.6, entities/vehicle.js unwedge): the car is set
  // down on the nearest road. Unlike Respawn it keeps its damage and the
  // wanted level.
  game.freeStuckCar = () => {
    const v = game.player.vehicle;
    if (!v || v.kind !== 'car' || v.wrecked) return false;
    findRespawnSpot(city, collision, v.x, v.z, 'car', legalSpot, 60);
    if (!legalSpot.ok) findRespawnSpot(city, collision, v.x, v.z, 'car', legalSpot, 600);
    v.stuckT = 0;
    if (!legalSpot.ok) return false;
    setCraftDown(v, 'car', legalSpot);
    snapCam = true;
    hud.toast('Unstuck: back on the road', 2);
    return true;
  };
  game.respawnPlayer = () => {
    const p = game.player;
    const w = p.walker;
    // While wanted the button is no free way out (D 2026-12-23): it costs what paying the police off costs.
    // Too few points: the move still happens (nobody is left stuck), the stars stay.
    respawnKeepsHeat = false;
    if (respawnToll(game.police ? game.police.stars : p.wanted, game.wallet, !!game.testMode) === 'keep') {
      respawnKeepsHeat = true;
      hud.toast('Respawned. Clearing the stars costs ' + BAIL_POINTS + ' points', 3);
    }
    if (game.carjack && game.carjack.cancel) game.carjack.cancel();
    // In a shop: out through the door first, so the spot search starts on the
    // street. From inside, the nearest legal spot was the sidewalk in front of
    // the shop, still within the room's reach, so the room stayed and its
    // walls held the player (QA driver, content seed 201).
    if (game.interiors && game.interiors.world && game.interiors.leave) game.interiors.leave(true);
    const v = p.vehicle;
    const combat = game.combat;
    const keepCraft = !!v && !v.wrecked && (v.kind === 'car' || v.kind === 'boat');
    if (keepCraft) {
      const kind = v.kind === 'boat' ? 'boat' : 'car';
      findRespawnSpot(city, collision, v.x, v.z, kind, legalSpot);
      // Far off road or far up the shore: look wider before leaving the craft behind.
      if (!legalSpot.ok) findRespawnSpot(city, collision, v.x, v.z, kind, legalSpot, 600);
      if (legalSpot.ok) {
        setCraftDown(v, kind, legalSpot);
        v.health = v.spec.health;
        v.onFire = false;
        v.burning = undefined;
        spawnSpot.x = legalSpot.x;
        spawnSpot.z = legalSpot.z;
        combat.reviveAt(spawnSpot.x, spawnSpot.z);
        p.vehicle = v;
        game.setPlayerMode(v.kind);
        hud.toast('Respawned', 1.5);
        return;
      }
    }
    if (v) {
      respawnPlacement(true, p.x, p.z, p.heading, findRescueSpot, (x, z, out) => combat.respawnSpot(x, z, out), spawnSpot);
      v.driver = null;
      p.vehicle = null;
      w.heading = w.pheading = v.heading;
      game.setPlayerMode('foot');
      events.emit('exit', v);
    } else {
      findRespawnSpot(city, collision, p.x, p.z, 'foot', legalSpot);
      if (legalSpot.ok) {
        spawnSpot.x = legalSpot.x;
        spawnSpot.z = legalSpot.z;
      } else {
        respawnPlacement(false, p.x, p.z, p.heading, null, (x, z, out) => combat.respawnSpot(x, z, out), spawnSpot);
      }
    }
    combat.reviveAt(spawnSpot.x, spawnSpot.z);
    hud.toast('Respawned', 1.5);
  };
  // Developer teleport (the full map's TELEPORT, after the hidden unlock in
  // About): the player, and the craft they drive, land at the nearest safe
  // spot to (x, z) (core/teleport.js). Returns '' or the reason it did not.
  const tpSpot = { x: 0, z: 0, heading: 0, ok: false, mode: 'foot' };
  // `say`: the toast on arrival (a shared spot names the place, systems/spots.js).
  game.teleportPlayer = (x, z, say = 'Teleported') => {
    const p = game.player;
    const w = p.walker;
    if (game.interiors && game.interiors.world) return 'Step outside first';
    if (game.carjack && game.carjack.cancel) game.carjack.cancel();
    let v = p.vehicle;
    if (v && (v.wrecked || v.removed)) {
      // A wreck stays where it is: step out and go on foot.
      v.driver = null;
      p.vehicle = null;
      game.setPlayerMode('foot');
      events.emit('exit', v);
      v = null;
    }
    planTeleport(city, collision, game.vehicles, x, z, v, tpSpot);
    if (!tpSpot.ok) return v ? 'No room for it near there' : 'No safe spot near there';
    if (v) {
      v.x = v.px = tpSpot.x;
      v.z = v.pz = tpSpot.z;
      if (tpSpot.mode !== 'air') {
        v.heading = v.pheading = tpSpot.heading;
        v.vx = v.vz = v.speed = v.yawRate = 0;
        if (v.vy !== undefined) v.vy = 0;
        if (v.airspeed !== undefined) v.airspeed = 0;
        if (v.air && v.air.on) v.air.on = false;
        if (v.y !== undefined && v.kind !== 'boat') v.y = 0;
        if (v.onGround !== undefined) v.onGround = true;
        v.airPitch = v.airRoll = 0;
        v.stuntRamp = false;
        v.rampH = 0;
        v.pitch = v.roll = v.pitchV = v.rollV = 0;
        v.throttle = v.brake = 0;
      }
      v.asleep = false;
      v.meshDirty = true;
    }
    if (w) {
      w.x = w.px = tpSpot.x;
      w.z = w.pz = tpSpot.z;
      w.vx = w.vz = 0;
      if (w.speed !== undefined) w.speed = 0;
    }
    p.x = tpSpot.x;
    p.z = tpSpot.z;
    snapCam = true;
    events.emit('teleport', tpSpot.x, tpSpot.z);
    if (say) hud.toast(say, say === 'Teleported' ? 1.5 : 3);
    return '';
  };
  // Shared spots (core/spotcode.js): a link or a code lands the player at a friend's place.
  game.spots = game.addSystem(createSpots(game, { location: typeof location !== 'undefined' ? location : null, history: typeof history !== 'undefined' ? history : null }));
  game.addSystem(createTutorial(game));
  game.addSystem(createIntroReelSystem(game, typeof document !== 'undefined' ? document : null)); // the guided start after Play (renders after the chase camera)
  game.objective = game.addSystem(createObjective(game, uiRoot));
  game.roadRoute = game.addSystem(createRoadRoute(game)); // the GPS route drawn on the street (after the objective's tracker)
  yield { label: 'Lighting', pct: 90 };
  game.graphics = game.addSystem(createGraphics(game));
  game.effects = game.addSystem(createEffects(game));
  game.combatFx = game.addSystem(createCombatFx(game));
  game.jetFx = game.addSystem(createJetFx(game));
  game.combatHud = game.addSystem(createCombatHud(game, uiRoot));
  // Slow motion on big kills, pull-back camera on blasts (game.timeScale).
  game.cinematic = game.addSystem(createCinematic(game, uiRoot));
  // Photo mode and replay clips (owner, feel interview): both own the camera while open (render after the chase camera).
  game.addSystem(createReplaySystem(game, typeof document !== 'undefined' ? document : null));
  game.addSystem(createPhotoMode(game, typeof document !== 'undefined' ? document : null));
  game.addSystem(createHighlightSystem(game, typeof document !== 'undefined' ? document : null)); // after replay: keeps its clip
  game.addSystem(createChaseReport(game)); // game.chaseReport: how each chase went, and its records (core/chasereport.js)
  if (!game.flight) game.flight = createFlightProbe(game); // the session system made it (systems/session.js)
  game.menu = createMenu(uiRoot, game, game.economy);
  registerExploreScreens(game);
  registerFuelScreen(game);
  registerSeasonScreen(game, game.menu); // the season track (systems/season.js)
  registerGiftScreen(game, game.menu); // the seven day gift (systems/gift.js)
  registerRepairScreen(game);
  registerOfferScreens(game); // Ammo and Bonus (optional videos only where a provider is available)

  // --- Simulation step. ---
  // A crash between two crafts: the event once per contact episode
  // (core/contact.js); a pair pressed together sent it every step.
  function crash(a, b) {
    const st = Math.max(a.impact, b.impact);
    if (pairTouch(a, b, game.time, st)) events.emit('vehicleCrash', a, b, st);
  }
  // (Per craft travel term of the pair broad phase, its speed times twice the
  // step: grown, never reallocated per step.)
  let pairReach = new Float64Array(64);
  // (Its own functions, not inline in fixedUpdate: that one is too large for
  // the top compiler tier. Positions are copied once a step into typed arrays:
  // a car's x read from the object makes a new boxed number each time, and the
  // loop met every pair of craft, about 3,000 a frame in traffic.)
  let pairX = new Float64Array(64), pairZ = new Float64Array(64);
  function pairFill(vs, dt) {
    const n = vs.length;
    if (pairReach.length < n) {
      pairReach = new Float64Array(n * 2);
      pairX = new Float64Array(n * 2);
      pairZ = new Float64Array(n * 2);
    }
    for (let i = 0; i < n; i++) {
      const v = vs[i];
      pairReach[i] = Math.abs(v.speed || 0) * dt * 2;
      pairX[i] = v.x;
      pairZ[i] = v.z;
    }
    return n;
  }
  function collidePairs(vs, dt) {
    let n = pairFill(vs, dt);
    for (let i = 0; i < n; i++) {
      const a = vs[i];
      for (let j = i + 1; j < n; j++) {
        // Broad phase: no two crafts farther apart than PAIR_REACH (the
        // largest body's length twice over) plus this step's travel can
        // touch. With 60 crafts, 1,800 pairs a step went through the
        // per-kind tests below (frame breakdown, owner's 41 ms at 4x CPU).
        const dx = pairX[j] - pairX[i], dz = pairZ[j] - pairZ[i];
        const reach = PAIR_REACH + pairReach[i] + pairReach[j];
        if (dx * dx + dz * dz > reach * reach) continue;
        const b = vs[j];
        if (a.asleep && b.asleep) continue;
        pairTest(a, b, dt);
        // (A crash handler that removed or added a craft: go on over the list as
        // it is now, as the loop over the live list always did.)
        if (vs.length !== n) { n = pairFill(vs, dt); continue; }
        // (The tests may have moved either: the later pairs see where they are, and how fast, now.)
        pairX[i] = a.x;
        pairZ[i] = a.z;
        pairX[j] = b.x;
        pairZ[j] = b.z;
        pairReach[i] = Math.abs(a.speed || 0) * dt * 2;
        pairReach[j] = Math.abs(b.speed || 0) * dt * 2;
      }
    }
  }
  function pairTest(a, b, dt) {
    // A car moved by a test harness along a fixed way (scripts/caraudit.mjs) passes through
    // the others: at a steady 18 m/s it never brakes, so it rammed the traffic ahead into the
    // parked cars and up the curb, and its rams called the police (v0.58 audit).
    if (a.ghost || b.ghost) return;
    const aAir = a.kind === 'plane' || a.kind === 'heli';
    const bAir = b.kind === 'plane' || b.kind === 'heli';
    if (aAir || bAir) {
      // On the ground an aircraft and a car or tank meet body to body (collideGrounded),
      // also when the aircraft is parked: it is solid to a car that drives into it.
      if (aAir !== bAir && a.kind !== 'boat' && b.kind !== 'boat' && (aAir ? a : b).onGround !== false) {
        const air = aAir ? a : b, o = aAir ? b : a;
        if (collideGrounded(air, o)) {
          const hard = Math.max(a.impact, b.impact) > 1;
          a.asleep = false;
          b.asleep = false;
          if (hard) crash(a, b);
        }
        return;
      }
      // Only aircraft that are moving need checking against others.
      if (aAir && (a.driver || Math.abs(a.speed) > 1) && collideAircraft(a, b)) {
        b.asleep = false;
        crash(a, b);
      } else if (bAir && (b.driver || Math.abs(b.speed) > 1) && collideAircraft(b, a)) {
        a.asleep = false;
        crash(a, b);
      }
      return;
    }
    // Tanks shove, ram and crush any ground craft (docs/ARMS.md section 3).
    if (a.kind === 'tank' || b.kind === 'tank') {
      if ((a.kind === 'tank' ? collideTank(a, b) : collideTank(b, a)) && Math.max(a.impact, b.impact) > 1) crash(a, b);
      return;
    }
    if (a.kind !== b.kind) return;
    if (a.kind === 'boat') {
      if (collideBoats(a, b)) crash(a, b);
      return;
    }
    if (a.kind !== 'car') return;
    // A story prop car (chain C's buses, `flyOver`) is passed over by a car in the air: its solid is in the collision world.
    if ((a.flyOver && b.air && b.air.on) || (b.flyOver && a.air && a.air.on)) return;
    // A car on a ramp or in the air clear above another (higher than the lower one's roof) does not touch it.
    if (carsClear(a, b)) return;
    // Fast pairs are met where they first touched (no tunnelling), and the push apart is
    // resolved against the walls, so no car is shoved into a building.
    sweepVehicles(a, b, dt, collision);
    if (collideVehicles(a, b, collision)) {
      a.asleep = false;
      b.asleep = false;
      crash(a, b);
    }
  }
  function fixedUpdate(dt) {
    // Lets button and tilt steering ramp smoothly, independent of frame rate.
    touch.update(dt);
    input.poll();
    // A shop panel owns the pause while it is open: the key closes it instead of running the game behind it.
    // The full map takes the key first: Escape closes it (QA driver PR 138: it was ignored while the map was open).
    if (game.map && game.map.fullMap.isOpen() && input.consume('pause')) game.map.fullMap.close();
    else if (input.consume('pause') && !(game.interiors && game.interiors.pauseKey && game.interiors.pauseKey()) && !(game.tuning && game.tuning.isOpen && game.tuning.pauseKey())
      && !(game.phone && game.phone.pauseKey && game.phone.pauseKey()) && !(game.photoMode && game.photoMode.pauseKey()) && !(game.replay && game.replay.pauseKey())) {
      game.paused = !game.paused;
      events.emit('pause', game.paused);
    }
    for (let i = 0; i < game.systems.length; i++) {
      const s = game.systems[i];
      if (!s.always) continue;
      try {
        s.always(dt);
      } catch (e) {
        game.errors.report(s.name + '.always', e);
      }
    }
    if (game.paused) {
      input.endStep();
      return;
    }
    game.flight.step();
    game.time += dt;
    game.world.time = game.time;
    game.world.weather = game.weather || null;
    if (input.consume('respawn')) game.respawnPlayer();
    if (input.consume('radio') && game.radio) game.radio.press(); // opens the station picker (systems/radio.js)
    if (input.consume('camera')) {
      // A tap on VIEW (or C): back to the view before this one; the ring (hold) has them all.
      const name = chase.swapView();
      viewChosen(name, viewTaps < 2 && touch.setViewPicker ? '. Hold VIEW for all views' : '');
      viewTaps++;
    }
    const p = game.player;
    const vs = game.vehicles;
    // Phone check (ui/phonecheck.js): time the craft steps and contacts.
    const probe = game.frameProbe;
    // (Timed always since 0.54.2: the feedback report names the craft steps
    // when they make a frame long; a diagnostic only, never read by the logic.)
    const tPhys = performance.now();

    const fx = p.x, fz = p.z;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v.asleep) {
        // A boat or aircraft put to sleep far away wakes as the player nears
        // (its bobbing and idle motion show again).
        if (v.farSleep && (v.x - fx) * (v.x - fx) + (v.z - fz) * (v.z - fz) < FAR_SLEEP_M * FAR_SLEEP_M * 0.8) { v.asleep = false; v.farSleep = false; } else continue;
      }
      keepShown(v); // x, z, heading and the height before the step (core/camfollow.js)
      const controls = v === p.vehicle ? input : v.controls || null;
      game.kinds[v.kind].step(v, controls, dt, game.world);
      if (v.boostOn !== undefined && v.boostOn !== !!v.boostSeen) {
        v.boostSeen = v.boostOn;
        events.emit('boost', { craft: v.kind, on: v.boostOn, vehicle: v });
      }
      // One event per contact episode (core/contact.js), not one per step.
      if (v.impact > 0 && staticTouch(v, game.time, v.impact)) events.emit('vehicleImpact', v, v.impact);
      // A parked car that has settled goes back to sleep.
      if ((v.kind === 'car' || v.kind === 'tank') && !v.driver && !v.controls && Math.abs(v.speed) < 0.02 && Math.abs(v.yawRate) < 0.02) {
        v.asleep = true;
        v.meshDirty = true;
      } else if ((v.kind === 'boat' || v.kind === 'plane' || v.kind === 'heli') && !v.driver && !v.controls && !v.ai && !(v.y > 0.6 && v.kind !== 'boat')
        && Math.abs(v.speed || 0) < 0.3 && (v.x - fx) * (v.x - fx) + (v.z - fz) * (v.z - fz) > FAR_SLEEP_M * FAR_SLEEP_M) {
        // An empty boat or aircraft at rest far from the player (out of
        // sight) is not stepped (frame breakdown: 25 of them took a fifth
        // of the craft steps); a crash or the player nearing wakes it.
        v.asleep = true;
        v.farSleep = true;
        v.meshDirty = true;
      }
    }
    const pv = p.vehicle;
    if (pv && pv.kind === 'car' && pv.stuckT > STUCK_ROAD_T) game.freeStuckCar();
    // Fill the cold collision cells (lots, street props, sea walls) on the
    // player's path WARM_AHEAD_S ahead, one a step, so a fast car does not
    // meet several at once in one step (0.54.2, the owner's phone: long
    // frames at 70 mph on Pine Tree Drive). What a cell holds does not
    // depend on when it is filled.
    if (pv && pv.kind === 'car' && collision.warmLine && pv.speed * pv.speed > WARM_MIN_V * WARM_MIN_V) {
      collision.warmLine(pv.x, pv.z, pv.x + pv.vx * WARM_AHEAD_S, pv.z + pv.vz * WARM_AHEAD_S, 1);
    }
    // Pairs of crafts that can touch (broad phase: PAIR_REACH), see collidePairs.
    collidePairs(vs, dt);

    if (board.mode) {
      // The seen part of getting in or out: ends with its craft, or when the player is knocked down.
      const bc = board.car, bw = p.walker;
      if (!bc || bc.removed || !bc.mesh || (board.mode === BOARD_IN ? p.vehicle !== bc : !!p.vehicle || (bw.life && bw.life !== 'ok'))) stopBoarding(board);
      else if (stepBoarding(board, dt) && !p.vehicle) heroLand(personMesh.userData.person.anim, 0.3);
      if (!board.mode && doorCar) holdDoorCar(null);
    }
    if (p.vehicle) {
      p.x = p.vehicle.x;
      p.z = p.vehicle.z;
      p.y = p.vehicle.y || 0;
      p.heading = p.vehicle.heading;
      // Count take-offs for the records screen.
      const flying = (p.vehicle.kind === 'plane' || p.vehicle.kind === 'heli') && p.y > 8;
      if (flying && !wasFlying) {
        game.progress.stats.flights++;
        events.emit('progress');
      }
      wasFlying = flying;
      if (input.consume('enter')) game.exitVehicle(true);
    } else {
      const w = p.walker;
      w.px = w.x;
      w.pz = w.z;
      w.pheading = w.heading;
      const jacking = !!(game.carjack && game.carjack.busy);
      if (jacking) game.carjack.stepPlayer(dt);
      else stepWalker(w, input, dt, (game.interiors && game.interiors.world) || game.world, game.camHeading); // SB:D2 a room is its own small world
      p.x = w.x;
      p.z = w.z;
      p.y = w.up || w.ramp ? w.y : 0; // on a landmark stair or terrace, or a stunt ramp
      p.heading = w.heading;
      const up = !w.life || w.life === 'ok';
      const rooms = game.interiors; // SB:D2 a shop door or counter takes ENTER before a car does
      p.near = up && !jacking && !p.vehicle && !(rooms && rooms.inside) ? findEnterable(w, vs, 3.2, game.carjack ? game.carjack.canEnter : null) : null;
      const houses = game.safehouses; // DESIGN_PLAY.md package 7: a safehouse door's wardrobe takes ENTER after a shop door
      const spots = game.hiddenSpots; // a hidden spot's door (world/hiddenspots.js) takes ENTER before a car in reach
      if (game.touch && game.touch.setEnterReady) game.touch.setEnterReady(!!p.near || !!(rooms && rooms.prompt) || !!(houses && houses.prompt) || !!(spots && spots.prompt));
      if (input.consume('enter') && !(rooms && up && !jacking && rooms.use()) && !(spots && up && !jacking && spots.prompt && spots.use()) && !(houses && up && !jacking && !p.near && houses.use()) && p.near) game.tryEnterVehicle(p.near);
    }
    // Every few seconds, clear away craft nobody is using or tracking
    // once they are far behind, so the world never fills up.
    sweepTimer -= dt;
    if (sweepTimer <= 0) {
      sweepTimer = 3;
      for (let i = vs.length - 1; i >= 0; i--) {
        const v = vs[i];
        if (v.driver || v.parked || v.ai || (v.home && v.home.craft === v)) continue;
        const dx = v.x - p.x, dz = v.z - p.z;
        if (dx * dx + dz * dz > 300 * 300) game.removeVehicle(v);
      }
    }
    const physMs = performance.now() - tPhys;
    if (probe) probe.physics += physMs;
    game.craftStepMs += physMs;
    for (let i = 0; i < game.systems.length; i++) {
      const s = game.systems[i];
      if (!s.fixedUpdate) continue;
      try {
        s.fixedUpdate(dt);
      } catch (e) {
        game.errors.report(s.name + '.fixedUpdate', e);
      }
    }
    input.endStep();
  }

  // --- Drawing step. ---
  let sweepTimer = 3;
  let wasFlying = false;
  let lastDistrict = '', lastDistrictKey = '';
  const placeNow = { key: '', name: '' };
  let promptFor = null;
  let wakeTick = 0;
  let lastShown = 0; // game time of the car as last drawn (render)
  let wakeLast = -1e9;
  // The loop's frame timing (for the adaptive resolution only): the first
  // step of a frame, or its draw when it has no step, opens the frame.
  let frameOpen = false;
  function loopStep(dt) {
    if (!frameOpen) {
      frameOpen = true;
      game.frameStartMs = performance.now();
    }
    const fl = game.flight;
    if (fl.sampling) {
      const t = performance.now();
      fixedUpdate(dt);
      fl.whole(0, performance.now() - t);
    } else fixedUpdate(dt);
  }
  function loopRender(alpha, dt) {
    if (!frameOpen) game.frameStartMs = performance.now();
    frameOpen = false;
    const fl = game.flight;
    if (fl.sampling) {
      const t = performance.now();
      render(alpha, dt);
      fl.whole(1, performance.now() - t);
    } else render(alpha, dt);
    fl.frame(dt);
  }
  // The parts of a drawn frame that no system owns, for the feedback
  // report (core/flightprobe.js part and lap): timed on sampled frames only.
  const lapIx = { meshes: -1, water: -1, camera: -1, hud: -1, tiles: -1 };
  function lapParts(fl) {
    lapIx.meshes = fl.part('craft meshes');
    lapIx.water = fl.part('water and lights');
    lapIx.camera = fl.part('camera');
    lapIx.hud = fl.part('hud');
    lapIx.tiles = fl.part('street tiles');
  }

  // A draw: what it fills in the lazy collision cells (the camera's rays,
  // the stream's warm-up) is not counted as known to the simulation
  // (world/collision.js `known`): draws come as fast as the machine allows.
  function render(alpha, dt) {
    collision.setDrawing(true);
    try {
      drawFrame(alpha, dt);
    } finally {
      collision.setDrawing(false);
    }
  }
  function drawFrame(alpha, dt) {
    if (laterJobs.length && ++drawnFrames > 2) runLater();
    const p = game.player;
    const fl = game.flight, lapOn = fl.sampling;
    if (lapOn && lapIx.meshes < 0) lapParts(fl);
    let lapT = lapOn ? performance.now() : 0;
    const vs = game.vehicles;
    for (let i = 0; i < vs.length; i++) {
      const v = vs[i];
      if (v.asleep && !v.meshDirty) continue;
      game.kinds[v.kind].updateMesh(v.mesh, v, v.asleep ? 1 : alpha, game.time);
      // The drawn drift of the player's car (core/feelprofile.js): the body
      // turns about its front axle, the tail out; not in first person.
      if (v === p.vehicle && v.kind === 'car' && (v.drift || v.pdrift) && !chase.isFirstPerson()) {
        const d = (v.pdrift || 0) + ((v.drift || 0) - (v.pdrift || 0)) * alpha, a = v.spec.wheelBase * 0.5, m = v.mesh;
        const hh = -m.rotation.y;
        m.position.x += a * (Math.cos(hh) - Math.cos(hh + d));
        m.position.z += a * (Math.sin(hh) - Math.sin(hh + d));
        m.rotation.y -= d;
        m.updateMatrix();
      }
      if (v.kind === 'boat') {
        v.mesh.position.y += SEA_Y;
        if (v.wake > 0.15 && (wakeTick + v.id) % 4 === 0) {
          wakeLast = game.time;
          wake.emit(v.x - Math.cos(v.heading) * v.spec.length * 0.45, v.z - Math.sin(v.heading) * v.spec.length * 0.45, v.heading, v.wake);
        }
      } else if (v.kind === 'plane' && v.onWater && v.spec.floats && (wakeTick + v.id) % 4 === 0) {
        // A seaplane on its floats leaves a wake too (core/floatwake.js).
        const fw = floatWake(v.speed || 0);
        if (fw > 0.15) {
          wakeLast = game.time;
          wake.emit(v.x - Math.cos(v.heading) * v.spec.length * 0.3, v.z - Math.sin(v.heading) * v.spec.length * 0.3, v.heading, fw);
        }
      }
      v.meshDirty = false;
    }
    wakeTick++;
    // Far-away cars are drawn as a body only (no wheels or lamps): a
    // big saving in draw calls that nobody can see. Checked in slices.
    for (let i = wakeTick % 8; i < vs.length; i += 8) {
      const v = vs[i];
      // Fleet visibility belongs to graphics.updateCarLod. A second
      // distance switch here used to restart fades at the 60 m boundary.
      if (v.kind !== 'car' || !v.mesh || v.mesh.userData.fleet) continue;
      const dx = v.x - camera.position.x, dz = v.z - camera.position.z;
      const far = dx * dx + dz * dz > CAR_FAR_M * CAR_FAR_M;
      if (v.lodFar === far) continue;
      v.lodFar = far;
      const ud = v.mesh.userData;
      for (let k = 0; k < ud.wheels.length; k++) ud.wheels[k].visible = !far;
      if (ud.head) ud.head.visible = !far;
      if (ud.tail) ud.tail.visible = !far;
    }
    if (lapOn) lapT = fl.lap(lapIx.meshes, lapT);
    water.update(game.time, camera.position);
    setFoamLight(game.lights.hemi, game.lights.sun, game.time);
    // The wake trail only while some foam lives (its longest life is
    // under WAKE_IDLE s): 160 instances drawn, moved and uploaded every
    // frame for nothing otherwise (0.13.8).
    const wakeOn = game.time - wakeLast < WAKE_IDLE;
    if (wakeOn || wake.mesh.visible) {
      wake.update(dt, game.time);
      wake.mesh.visible = wakeOn;
    }
    if (p.vehicle) {
      const v = p.vehicle;
      if (v.kind === 'car' && v.mesh) setVehicleLights(v.mesh, { brake: brakeLit(v), siren: false, time: game.time });
      camTarget.x = v.px + (v.x - v.px) * alpha;
      camTarget.z = v.pz + (v.z - v.pz) * alpha;
      camTarget.y = shownY(v, alpha);
      // Between the two steps like the place (a 120 Hz screen draws two frames a step: the heading stood still on one and jumped on the next).
      camTarget.heading = v.kind === 'car' && Number.isFinite(v.pheading) ? v.pheading + angleDiff(v.heading, v.pheading) * alpha : v.heading;
      camTarget.pitch = v.kind === 'car' ? 0 : v.pitch;
      camTarget.roll = v.kind === 'car' ? 0 : v.roll;
      camTarget.speed = v.speed;
      camTarget.height = 1.2;
      camTarget.vehicle = v; // first-person views sit on the car's own mesh (chasecam.js)
      // The time the drawn car moved through since the last frame (not the
      // frame's own length: the loop drops time on a very long frame and
      // slow motion stretches it), so the camera's follow keeps its gap.
      const shown = game.time + alpha * STEP;
      const moved = shown - lastShown;
      lastShown = shown;
      camTarget.dt = !game.paused && moved > 0 && moved < 0.25 ? moved : -1;
      camTarget.boost = game.progress.settings.reduceMotion === true ? 0 : v.boostLevel || 0; // FOV widening and speed lines
      if (v.kind === 'tank' && chase.tankAim) {
        // Behind the turret's wanted aim, not the hull (docs/ARMS.md).
        camTarget.heading = chase.tankAim.yaw;
        camTarget.pitch = chase.tankAim.pitch;
        camTarget.roll = 0;
        camTarget.height = 0;
      }
      const want = v.wrecked ? 'wreck' : null;
      if (promptFor !== want) {
        promptFor = want;
        hud.setPrompt(want ? 'Wrecked. Tap EXIT to get out.' : null);
      }
    } else {
      const w = p.walker;
      const replaying = !!(game.replay && game.replay.active); // a replay poses the body from its record (systems/replay.js)
      const out = !replaying && board.mode === BOARD_OUT && (!w.life || w.life === 'ok') && !chase.isFirstPerson();
      if (out) {
        // Getting out: the body starts in the seat and reaches the player's own spot.
        boardingPose(board, board.t + alpha * BOARD_STEP, boardPose);
        const S = personMesh.userData.person.anim;
        S.sit = boardPose.sit;
        S.getin = boardPose.crouch;
      }
      if (!replaying) updatePersonMesh(personMesh, w, alpha);
      if (out) {
        const bm = board.car.mesh, bh = board.car.heading, c = Math.cos(bh), s = Math.sin(bh);
        const dx = personMesh.position.x - bm.position.x, dz = personMesh.position.z - bm.position.z;
        moveOutside(board, dx * c + dz * s, dz * c - dx * s);
        board.oy = personMesh.position.y - bm.position.y;
        boardingPose(board, board.t + alpha * BOARD_STEP, boardPose);
        personMesh.position.set(bm.position.x + c * boardPose.x - s * boardPose.z, bm.position.y + boardPose.y, bm.position.z + s * boardPose.x + c * boardPose.z);
        personMesh.rotation.y -= angleDiff(bh, -personMesh.rotation.y) * boardPose.face;
      }
      if (replaying) personMesh.visible = true;
      else if (w.life && w.life !== 'ok') layDown(personMesh, w);
      else if (personMesh.rotation.z !== 0 || !personMesh.visible) {
        personMesh.rotation.z = 0;
        personMesh.visible = true;
      }
      camTarget.x = w.px + (w.x - w.px) * alpha;
      camTarget.z = w.pz + (w.z - w.pz) * alpha;
      camTarget.y = w.up || w.ramp ? w.y : 0;
      camTarget.heading = w.heading;
      camTarget.pitch = 0;
      camTarget.roll = 0;
      camTarget.speed = w.speed;
      camTarget.height = 1.5;
      camTarget.vehicle = null;
      camTarget.boost = 0;
      camTarget.dt = -1;
      const want = (game.interiors && game.interiors.prompt) || (game.hiddenSpots && game.hiddenSpots.prompt) || p.near; // SB:D2 a door's or a counter's line, a hidden spot's door, else the craft in reach
      if (want !== promptFor) {
        promptFor = want;
        hud.setPrompt(typeof want === 'string' ? want : want ? (game.carLocked(want) ? lockPrompt(want.spec.label) : `Tap ENTER: ${want.driver && want.driver !== 'player' ? 'take ' : ''}${want.spec.label}`) : null);
      }
    }
    if (lapOn) lapT = fl.lap(lapIx.water, lapT);
    const camCol = (game.interiors && game.interiors.world && game.interiors.world.collision) || collision; // SB:D2 inside a room its walls hold the camera
    if (snapCam) {
      snapCam = false;
      camDur = 0;
      chase.snap(camTarget, camCol); // the cut is placed in the world it is in now (out of a shop: the street's walls)
      const st = cityMesh.userData.stream;
      if (st && !titleCam.active) {
        leadCam.position.x = p.x;
        leadCam.position.z = p.z;
        st.flush(leadCam, SNAP_BUILD_M);
      }
    }
    chase.update(camTarget, dt, input, camCol);
    if (camDur > 0) {
      // Getting in or out: the view travels from where it was instead of cutting.
      const k = (game.time + alpha * BOARD_STEP - camT0) / camDur;
      if (k >= 1 || k < 0) {
        camDur = 0;
        camera.updateProjectionMatrix();
      } else {
        const e = k * k * (3 - 2 * k);
        camera.position.lerpVectors(camFrom, camera.position, e);
        camera.quaternion.slerpQuaternions(camFromQ, camera.quaternion, e);
        camera.fov = camFromFov + (camera.fov - camFromFov) * e;
        camera.updateProjectionMatrix();
      }
    }
    let bp = null, byaw = 0;
    if (p.vehicle && board.mode === BOARD_IN && board.car === p.vehicle) {
      boardingPose(board, board.t + alpha * BOARD_STEP, boardPose);
      byaw = boardPose.yaw * (1 - boardPose.face);
      if (board.fig) bp = boardPose;
      else if (!chase.isFirstPerson() && boardPose.w < 0.85) {
        // No figure of the player is drawn in this craft (an aircraft, a tank): the
        // player's own body runs to the cabin and is gone into it.
        const bm = p.vehicle.mesh, bh = p.vehicle.heading, c = Math.cos(bh), s = Math.sin(bh);
        const S = personMesh.userData.person.anim;
        S.sit = 0;
        S.getin = boardPose.crouch;
        updatePersonMesh(personMesh, p.walker, 1);
        personMesh.position.set(bm.position.x + c * boardPose.x - s * boardPose.z, bm.position.y + boardPose.y, bm.position.z + s * boardPose.x + c * boardPose.z);
        personMesh.rotation.y = -(bh + byaw);
        personMesh.rotation.z = 0;
        personMesh.visible = true;
        ghostOn = true;
      } else if (ghostOn) {
        ghostOn = false;
        personMesh.visible = false;
      }
    } else if (ghostOn) {
      ghostOn = false;
      if (p.vehicle) personMesh.visible = false;
    }
    if (!p.vehicle) {
      // At eye level the player's own body is drawn without its head (render/personmesh.js eyeBody);
      // knocked down, or as a replay's figure, it is as before (hidden at eye level).
      const w = p.walker, first = chase.isFirstPerson();
      const own = first && personMesh.visible && (!w.life || w.life === 'ok') && !(game.replay && game.replay.active);
      eyeBody(personMesh, own, own ? chase.viewYaw() : 0);
      personMesh.visible = personMesh.visible && (!first || own);
    }
    seatDriver.update(p.vehicle, chase.isFirstPerson(), cityMesh.userData.tier === 0, bp, byaw);
    if (board.mode && board.door) {
      if (!p.vehicle) boardingPose(board, board.t + alpha * BOARD_STEP, boardPose); // at eye level the foot branch did not ask
      if (realDoor.show(board.car, boardPose.side, boardPose.door)) { if (carDoor.shown) carDoor.hide(); }
      else if (game.boardSeen) carDoor.show(board.car, board.sx, boardPose.side, boardPose.door); // the rejected overlay: lab only
    } else {
      // A carjack pulls the driver's door open before anybody moves through it (systems/carjack.js).
      const jk = game.carjack && game.carjack.jack, jc = jk && jk.doorSide ? jk.car : null;
      if (game.boardSeen && jc && jc.doorOpen > 0 && jc.kind === 'car' && jc.mesh && !(jc.spec && jc.spec.body === 'bike')) {
        jackDoor = Math.min(1, jackDoor + dt / BOARD.DOOR_T);
        const jo = jackDoor * jackDoor * (3 - 2 * jackDoor);
        if (realDoor.show(jc, jk.doorSide, jo)) { if (carDoor.shown) carDoor.hide(); }
        else carDoor.show(jc, boardSeat(jc, BSEAT).x, jk.doorSide, jo);
      } else {
        jackDoor = 0;
        if (carDoor.shown) carDoor.hide();
        if (realDoor.shown) realDoor.hide();
      }
    }
    occupants.update(camera);
    if (titleCam.active) titleCam.apply(game.time, dt);
    // In the Hood and Cockpit views the camera sits ahead of the car's center: use where it looks.
    game.camHeading = chase.isFirstPerson() ? chase.viewYaw() : Math.atan2(camTarget.z - camera.position.z, camTarget.x - camera.position.x);

    if (lapOn) lapT = fl.lap(lapIx.camera, lapT);
    for (let i = 0; i < game.systems.length; i++) {
      const s = game.systems[i];
      if (!s.render) continue;
      try {
        s.render(alpha, dt);
      } catch (e) {
        game.errors.report(s.name + '.render', e);
      }
    }
    if (lapOn) lapT = performance.now();

    const h = game.hudState;
    h.mode = p.mode === 'foot' ? 'foot' : 'car';
    h.speedKmh = p.vehicle ? Math.abs(p.vehicle.speed) * 3.6 : 0;
    h.health = p.health;
    h.maxHealth = p.walker.maxHp || 100;
    h.mortal = game.progress.settings.mortal === true;
    h.armor = p.armor;
    h.time = game.clock;
    h.wanted = p.wanted;
    h.stars = game.police ? game.police.stars : p.wanted;
    h.cooling = game.police ? game.police.heat.cooldown : 0;
    h.busting = game.police ? game.police.heat.bust : 0;
    h.boost = p.vehicle && p.vehicle.kind !== 'tank' && p.vehicle.boostMeter >= 0 ? p.vehicle.boostMeter : -1;
    // Speed lines (ui/hud.js rw-speedlines): the boost's, and a car's own from 40 mph up (core/speedsense.js).
    const sl = p.vehicle && p.vehicle.kind === 'car' && game.progress.settings.reduceMotion !== true ? speedLines(p.vehicle.speed) : 0;
    h.boostFx = sl > camTarget.boost ? sl : camTarget.boost;
    h.boostOn = !!(p.vehicle && p.vehicle.boostOn);
    h.boostLock = !!(p.vehicle && p.vehicle.boostLock);
    h.vehicleHealth = p.vehicle ? Math.max(0, p.vehicle.health / p.vehicle.spec.health) : null;
    // Name on the HUD; the key goes with it for the first-visit flags.
    hudPlace(city, p.x, p.z, placeNow);
    h.district = placeNow.name;
    if (h.district !== lastDistrict || placeNow.key !== lastDistrictKey) {
      lastDistrict = h.district;
      lastDistrictKey = placeNow.key;
      events.emit('district', h.district, placeNow.key);
    }
    // The points from the save on every drawn frame, not only after a step
    // (outside QA 0.48.6: after a reload, Continue drew 0 points at first).
    if (game.wallet) h.points = game.wallet.balance;
    hud.update(h);
    game.drawn++; // frames drawn with the HUD filled (main.js holds the arrival veil for a few)
    // Real map: build and swap detail tiles round the camera.
    if (lapOn) lapT = fl.lap(lapIx.hud, lapT);
    const probe = game.frameProbe;
    const tTiles = probe ? performance.now() : 0;
    if (cityMesh.userData.stream) cityMesh.userData.stream.update(camera, titleCam.active ? STREAM_TITLE_MS : streamBudget(), undefined, false, streamLead(camera));
    if (probe) probe.tiles += performance.now() - tTiles;
    if (lapOn) fl.lap(lapIx.tiles, lapT);
    // A graphics module may take over the final draw (post effects).
    const tDraw = performance.now();
    try {
      if (game.renderFrame) game.renderFrame(dt);
      else renderer.render(scene, camera);
    } catch (e) {
      game.errors.report('renderFrame', e);
    }
    // (The final draw's JavaScript time, smoothed, for streamBudget; a
    // single long one, a shader compile, is clipped.)
    const d = performance.now() - tDraw;
    game.lastDrawMs = d; // (the feedback report's slowest part of a frame, core/flightprobe.js)
    if (probe) {
      probe.draw += d;
      probe.frames++;
    }
    drawEstMs += ((d < 3 * drawEstMs + 4 ? d : 3 * drawEstMs + 4) - drawEstMs) * 0.1;
    // After the draw (the drawing buffer is readable now): the replay's clip recorder.
    if (game.captureFlag) game.captureFlag(renderer.domElement);
    if (game.onDrawn) {
      try {
        game.onDrawn();
      } catch (e) {
        game.errors.report('onDrawn', e);
      }
    }
  }
  let drawEstMs = 0;
  const lead = { x: 0, z: 0 }, leadCam = { position: { x: 0, y: 2, z: 0 } };
  let leadTitle = false;
  // Tile building time this frame (ms): see STREAM_MS.
  // Where the street tiles should be ready next (realcity.js update's lead).
  function streamLead(cam) {
    if (titleCam.active) {
      if (!leadTitle) {
        leadTitle = true;
        lead.destination = true;
        lead.x = city.spawn.x;
        lead.z = city.spawn.z;
        try {
          if (game.session && game.session.playSpot) game.session.playSpot(lead);
        } catch {
          // no saved place: the spawn
        }
      }
      return lead;
    }
    leadTitle = false;
    lead.destination = false;
    const p = game.player, v = p.vehicle || p.walker;
    const vx = (v && v.vx) || 0, vz = (v && v.vz) || 0;
    const m = Math.hypot(vx, vz) * LEAD_S;
    if (!(m > 1)) return null;
    const k = m > LEAD_MAX_M ? LEAD_MAX_M / m : 1;
    lead.x = cam.position.x + vx * LEAD_S * k;
    lead.z = cam.position.z + vz * LEAD_S * k;
    return lead;
  }
  function streamBudget() {
    if (fixedWork || !(game.frameStartMs >= 0)) return STREAM_MS;
    // (A loop paced slower than 60 a second, core/pacepick.js, has that
    // longer frame to fill: the tiles get their full slice, not the minimum.)
    const paced = game.graphics && game.graphics.pace > 0 ? game.graphics.pace * 1000 : 0;
    const room = (paced > FRAME_MS ? paced : FRAME_MS) - (performance.now() - game.frameStartMs) - drawEstMs - 1;
    return room < STREAM_MIN_MS ? STREAM_MIN_MS : room > STREAM_MS ? STREAM_MS : room;
  }

  function resize() {
    const w = window.innerWidth, h = window.innerHeight;
    if (!(w > 0 && h > 0)) return;
    // The graphics module picks the pixel ratio (adaptive, bounded by the
    // device and the quality setting); otherwise cap the drawn height.
    const dpr = window.devicePixelRatio || 1;
    // The drawing buffer stays within the GPU's sizes and a pixel budget.
    const ratio = game.graphics && game.graphics.resolution ? game.graphics.resolution(dpr, w, h) : Math.max(0.75, Math.min(dpr, (1440 * game.quality) / Math.max(1, h)));
    if (ratio !== renderer.getPixelRatio()) renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    for (let i = 0; i < game.resizeHooks.length; i++) game.resizeHooks[i](w, h, renderer.getPixelRatio());
  }
  window.addEventListener('resize', resize);
  window.addEventListener('orientationchange', resize);
  resize();

  // The portrait cover (index.html #rotate, the same media query) hides the
  // game: pause under it and let go of held controls. A manual pause stays.
  const rotation = createRotationGate();
  const portraitQuery = typeof window.matchMedia === 'function' ? window.matchMedia('(orientation: portrait) and (pointer: coarse)') : null;
  const clearHeld = () => {
    // The touch layer lets go of everything on a window blur.
    try {
      window.dispatchEvent(new Event('blur'));
    } catch {
      /* no events: nothing to clear */
    }
  };
  // The title screen (#boot, shown until play starts) covers the game: a
  // portrait start must not pause the game and open the pause menu behind it.
  const titleUp = () => {
    const boot = typeof document !== 'undefined' && document.getElementById ? document.getElementById('boot') : null;
    return !!boot && boot.style.display !== 'none';
  };
  const checkRotation = () => {
    const portrait = portraitQuery ? portraitQuery.matches : false;
    if (portrait && titleUp()) {
      clearHeld();
      return;
    }
    rotation.update(portrait, game, (p) => events.emit('pause', p), clearHeld);
  };
  window.addEventListener('resize', checkRotation);
  window.addEventListener('orientationchange', checkRotation);
  if (portraitQuery && portraitQuery.addEventListener) portraitQuery.addEventListener('change', checkRotation);
  checkRotation();

  // Pause automatically when the page is hidden. The Android WebView keeps
  // document.hidden false on HOME and only sends pagehide (MainActivity).
  const pauseHidden = () => {
    if (!game.paused) {
      game.paused = true;
      events.emit('pause', true);
    }
  };
  document.addEventListener('visibilitychange', () => { if (document.hidden) pauseHidden(); });
  window.addEventListener('pagehide', pauseHidden);
  document.addEventListener('freeze', pauseHidden);

  // Pick up where the player left off on this map (a no-op on a new
  // game; a session saved on another map stays with that map).
  game.restoreSession();

  // Pace (core/loop.js getPace): Low and Normal draw at most 60 pictures a
  // second, so a 90 to 144 Hz phone that is not a top one does not spend
  // twice the GPU work (and heat, and battery) on in-between pictures of
  // 60 steps a second. High (a phone the first-run probe found fast) draws
  // on every refresh.
  // High that has shed detail to hold its frame rate (render/adaptres.js)
  // is not such a phone: it draws 60 a second like Normal.
  // The title (owner 2026-12-20, 0.58.46: "the opening screen is very very
  // choppy and slow") draws at most TITLE_FPS pictures a second: its slow
  // dolly or tour reads smooth at an even 30, and every other refresh is
  // left free for the work done behind it (street tiles, car and people
  // bodies, the sound bank), which made uneven 60 a second frames. Not
  // while the first-run probe times frames (main.js runQualityBench).
  game.loop = createLoop({ fixedUpdate: loopStep, render: loopRender, getScale: () => game.timeScale || 1, errors: game.errors, getPace: () => {
    if (titleCam.state === 'title' && !game.benchActive) return 1 / TITLE_FPS;
    const gr = game.graphics;
    const own = game.quality > 1 && !(gr && gr.res && gr.res.shed > 0) ? 0 : 1 / 60;
    // (A device whose own code cannot hold that evenly: core/pacepick.js.)
    const slow = gr && !game.benchActive ? gr.pace || 0 : 0;
    return slow > own ? slow : own;
  } });
  game.resize = resize;
  game.checkRotation = checkRotation; // start() re-runs it once the title is gone
  game.step = fixedUpdate; // for tests
  game.draw = render;
  return game;
}
