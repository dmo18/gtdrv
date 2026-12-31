// Walk-in places in the running game (docs/DESIGN_SB.md 2.7 and D2): three
// doors on Ocean Drive (world/sbplaces.js), each with a small room behind
// it (world/interiors.js), a clerk, one greeting line and a buy panel.
//
//   outside, on foot, within reach of a door: prompt "Tap ENTER: <shop>"
//   ENTER: the room is built, the street is hidden, the player stands inside
//   inside, at the counter: prompt and ENTER open the buy panel
//   walking back out through the door: the room is disposed, the street returns
//
// The room is a pocket world: `world` (its own collision) is what game.js
// hands to stepWalker while inside. Only the room and the player are drawn
// inside (the camera looks at one drawing layer, ROOM_LAYER). The player's map position stays at the
// building, so the street (traffic, people, police, the map) is unchanged.
// A wanted level keeps the door shut. Nothing here can hurt the player.
//
// The rules run in node tests: meshes, the panel and the player's clothes
// come in through `opts` (game.js) and are skipped when they are missing.
//   opts.createMesh(scene, layout, frame, floorY)   render/interiormesh.js
//   opts.loadRoom(id)                               the room modeled in Blender, read ahead (a promise)
//   opts.createPanel(uiRoot, handlers)              ui/shop.js
//   opts.dress(look)                                the player's body
//   opts.createSigns(scene, places, fronts, titles) render/shopsigns.js
//   opts.createHud(uiRoot, { onLeave })            ui/shop.js createShopHud: the clean shop HUD
//   opts.createThumbs(game)                         render/carthumbs.js: the showroom's car pictures
// The showroom panel shows a picture of every car (one drawn a frame while
// the panel is open, then the picked car turning), and after a buy a card
// says where the car is and how to drive it (core/carcard.js); the GPS
// points to the car.
// Each place has a pin on both maps (the bag icon in the shop's sign color);
// route(id) sets the map's destination to its door.
import { videosOn } from './adctx.js';
import { testButton } from '../core/loaner.js';
import { TEST_OK, TEST_POOR } from './loaner.js';
import { createCollisionWorld } from '../world/collision.js';
import { planPlaces, walkReach } from '../world/sbplaces.js';
import {
  roomLayout, fillPocket, toWorld, toLocal, headingIn, headingOut, leaving, inRoom, clampInside, ENTER_R, CAR_HINT_R, ARRIVE_V, COUNTER_R,
  DOOR_HALF, WALL_T,
} from '../world/interiors.js';
import {
  SHOPS, CAR_IDS, OUTFITS, carDeal, outfitDeal, outfitLook, outfitOf, wornOutfit, panelView, paintIndex, carColor, finishIndex, CAR_FINISHES, CAR_PAINTS, EARNED_CARS, BUY_OK,
} from '../core/shopstock.js';
import { SIGN_COLORS } from '../world/shopsigns.js';
import { defaultWallet, carKey, outfitKey, owns } from '../core/wallet.js';
import { wardrobeView, pickLook, buyLook, lookKey } from '../core/wardrobe.js';
import { bodyOption } from '../core/charlook.js';
import { garageAdd, garageRemove, craftRecord } from '../core/garage.js';
import { createVehicle, VEHICLE_SPECS } from '../entities/vehicle.js';
import { howToUse, showColor } from '../core/carcard.js';
import { isDefaultLook, paintCode, paintRgb, codeRgb, lookFinish } from '../core/custom.js';
import { kitOf, tunable, tunedSpec } from '../core/tuning.js';
import { applyLook } from '../render/vehiclemats.js';
import { applyKit } from '../render/tunekit.js';

const NO_CRAFTS = [];
export const ROOM_LAYER = 5; // three.js layer of everything drawn inside a room
const CAM_BACK = 4.4, CAM_Y = 2.5; // the room camera: m behind the player, m above the floor
// The wardrobe screen's camera: m in front of the player, eye height, the height it looks at, and how far
// to the side of the player it aims (the sheet covers the right of the screen).
const LOOK_BACK = 3.9, LOOK_Y = 1.3, LOOK_AT_Y = 0.95, LOOK_SIDE = 0.9;
const onRoomLayer = (o) => { o.layers.enable(ROOM_LAYER); };
const INSIDE_HEMI = 1.7; // the least sky light while inside (the room is lit at night)
// The windows show night between these hours (systems/daynight.js keeps the clock in game.clock).
const NIGHT_FROM = 19.8, NIGHT_TO = 6.2;
// Finding the way inside (owner feedback 2026-12-08, "in a store it's hard to navigate around"): a hint
// line away from the counter, tags over the door and the car on show, a yellow ring on the floor at the
// counter (render/interiormesh.js), and walking at the front wall near the door steers into the opening.
export const SHOP_HINT = 'Shop at the yellow ring. Leave by the door.';
export const DOOR_PULL = 1.4; // m/s sideways toward the opening while walking at the front wall
const PULL_V = 1.7, PULL_U = DOOR_HALF + 1.8; // the reach of that pull: m from the front wall, m from the middle
const PIC_YAW = 0.6, PIC_TURN = 0.45, PIC_EVERY = 3, PIC_DRAG = 0.012; // the big picture: radians to start, radians a second, frames between draws, radians a pixel dragged
// The showroom's light on the car (the room's own two lights, no new program): the sun turned into a key
// light high in front of the car, to the left of the door's view, the sky light a soft fill with a plum
// bounce off the black glass; the rim is the studio reflection (render/graphics.js setStudio).
const KEY = { u: -2.6, v: -3.8, y: 4.6, i: 3.4 }, FILL_I = 1.5;
// The showroom camera while the Tuning screen is open: high in the front right corner, looking at the car
// between the two panes; a drag on the picture turns the car on its turntable, all the way round (radians a pixel).
const ORBIT_FROM = Math.atan2(-0.72, 1), ORBIT_R = 6.4, ORBIT_Y = 2.75, ORBIT_PX = 0.008, ORBIT_NEAR = 3.8, TUNE_YAW = 0.55;
const ROOM_LOAD_R = 60; // m on foot from a door that reads the shop's modeled room ahead of the visit
const SHOW_R = 4.05; // m from the middle of the turntable that offers the car on show (a walker is held off at up to 3.8)
const CAR_TRY = [0, 6.5, -6.5, 13, -13, 19.5, -19.5, 26, -26, 32.5, -32.5]; // m along the curb tried for a free spot

export function createInteriors(game, uiRoot, opts = {}) {
  // Doors that can be walked to from the sidewalk (hedges are in the street's collision).
  // game.js picks the places before it draws the fronts (city.places); a test or a tool without that list picks here.
  const places = Array.isArray(game.city.places) ? game.city.places : planPlaces(game.city, game.collision && game.collision.resolveCircle ? walkReach(game.collision) : null);
  const events = game.events;
  const toast = (t, s = 3) => { if (game.hud && game.hud.toast) game.hud.toast(t, s); };
  const wal = () => {
    const p = game.progress;
    if (!p) return defaultWallet();
    if (!p.wallet || !Array.isArray(p.wallet.owned)) p.wallet = defaultWallet();
    return p.wallet;
  };
  const total = () => { const p = game.progress; return p && p.score && p.score.total > 0 ? p.score.total : 0; };
  const nightNow = () => (Number.isFinite(game.clock) && (game.clock >= NIGHT_FROM || game.clock < NIGHT_TO) ? 1 : 0);
  const wanted = () => (game.police && game.police.stars > 0) || (game.player && game.player.wanted > 0);

  // The street side: a pin on both maps and the sign over each door.
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const pins = places.map((pl) => ({ x: pl.door.x, z: pl.door.z, type: 'shop', color: hex(SIGN_COLORS[pl.id]), label: SHOPS[pl.id].name, shop: pl.id }));
  if (game.map && game.map.addMarker) for (const m of pins) game.map.addMarker(m);
  const titles = {};
  for (const id in SHOPS) titles[id] = SHOPS[id].title;
  const signs = opts.createSigns && game.scene && places.length ? opts.createSigns(game.scene, places, game.city.fronts, titles) : null;
  function route(id) {
    const pl = places.find((x) => x.id === id);
    if (!pl || !game.map || !game.map.setWaypoint) return false;
    game.map.setWaypoint({ x: pl.door.x, z: pl.door.z, label: SHOPS[id].name });
    return true;
  }

  let inside = null, layout = null, world = null, mesh = null, floorY = 0;
  let prompt = null, doorNear = null, atCounter = false;
  let panel = null, panelOpen = false, pausedHere = false, sel = '', paint = 0, finish = 0;
  let testPoints = '', testBusy = false; // the car whose test drive was asked for with points (a video did not play); one request at a time
  let dressed = '', lastCar = null, visits = 0, purchases = 0, savedMask = 0, layerT = 0, hud = null;
  let thumbs = null, picsDone = null, bigKey = '', bigYaw = PIC_YAW, bigT = 0, lastHowTo = null, picsDrawn = 0;
  const L = { u: 0, v: 0 }, P = { x: 0, z: 0 }, C = { u: 0, v: 0, y: 0 };
  // Where the HUD hangs the door and the car on show (world points, set on entering).
  const marks = { exit: { x: 0, y: 0, z: 0 }, show: null, near: false, showText: 'On show' }, showPt = { x: 0, y: 0, z: 0 };
  const asked = {}; // shops whose modeled room was asked for
  let pulls = 0, atShow = false, shownId = '', fromPanel = false;
  // The orbit camera: turned and zoomed from the Tuning screen (systems/tuning.js turnView, zoomView).
  const orb = { r: ORBIT_R, dir: { x: 0, y: 0, z: 0 } };
  const orbiting = () => !!(inside && inside.id === 'showroom' && game.tuning && game.tuning.isOpen && mesh && mesh.carMesh && game.player && !game.player.vehicle);

  // The body follows the outfit and the player's own body (core/charlook.js: hair, build, skin).
  const dB = { skin: '', hair: '', style: '', build: '' }, tryB = { skin: '', hair: '', style: '', build: '' };
  function dress(id, body = wal().body) {
    const b = body || dB;
    if (dressed === id && dB.skin === b.skin && dB.hair === b.hair && dB.style === b.style && dB.build === b.build) return;
    dressed = id;
    dB.skin = b.skin; dB.hair = b.hair; dB.style = b.style; dB.build = b.build;
    if (opts.dress) opts.dress(outfitLook(id, body));
  }
  // The wardrobe screen (ui/wardrobe.js) in the clothing shop: its tab and the look being tried on.
  let looks = null, looksOpen = false, lookTab = 'outfits', lookSel = null, faceHd = 0;
  const lookBuy = { result: '', charged: 0, worn: false };
  /** What the body shows now: what the wallet wears, with the look being tried on over it. */
  function dressNow() {
    const w = wal();
    if (!lookSel) return dress(wornOutfit(w));
    if (lookSel.group === 'outfit') return dress(lookSel.id);
    const b = w.body || dB;
    tryB.skin = b.skin; tryB.hair = b.hair; tryB.style = b.style; tryB.build = b.build;
    tryB[lookSel.group] = lookSel.id;
    dress(wornOutfit(w), tryB);
  }
  const lookName = (group, id) => (group === 'outfit' ? outfitOf(id).name : (bodyOption(group, id) || { name: '' }).name) || 'look';

  function makeRoom() {
    if (!opts.createMesh || !game.scene) return;
    if (mesh) mesh.dispose();
    mesh = opts.createMesh(game.scene, layout, inside.frame, floorY, ROOM_LAYER, { night: nightNow() });
    showCar();
  }

  // ---- in and out ----------------------------------------------------------------
  function enter(pl) {
    const p = game.player, w = p && p.walker;
    if (!pl || !w || inside || p.vehicle) return false;
    layout = roomLayout(pl.id);
    world = { collision: fillPocket(createCollisionWorld(), layout, pl.frame), city: null, crafts: NO_CRAFTS, time: 0 };
    floorY = w.y || 0;
    // The test drive car handed back outside goes back in: the curb is free for the next one.
    if (pl.id === 'showroom' && game.loaner && game.loaner.takeBack) game.loaner.takeBack();
    toWorld(pl.frame, 0, ARRIVE_V, P);
    w.x = w.px = p.x = P.x;
    w.z = w.pz = p.z = P.z;
    w.heading = w.pheading = p.heading = headingIn(pl.frame);
    w.vx = w.vz = w.speed = 0;
    inside = pl;
    sel = '';
    makeRoom();
    // Walked in before the modeled room was read (a teleport): it takes the simple room's place as it comes in.
    if (mesh && !mesh.modeled && opts.loadRoom) opts.loadRoom(pl.id).then((ok) => { if (ok && inside === pl) makeRoom(); });
    if (pl.id === 'showroom') {
      if (game.graphics && game.graphics.setStudio) game.graphics.setStudio(true);
      orb.r = ORBIT_R;
    }
    // Draw the room only: the camera sees ROOM_LAYER, which the room, the player and the two lights are on.
    const cam = game.camera;
    if (cam && cam.layers) {
      savedMask = cam.layers.mask;
      cam.layers.set(ROOM_LAYER);
      if (game.lights) for (const k of ['hemi', 'sun']) if (game.lights[k]) game.lights[k].layers.enable(ROOM_LAYER);
      layerT = 0;
    }
    if (game.snapCam) game.snapCam();
    if (!hud && opts.createHud) hud = opts.createHud(uiRoot, { onLeave: () => leave(true) });
    if (hud) hud.show({ name: SHOPS[pl.id].name, counter: SHOPS[pl.id].counter, color: hex(SIGN_COLORS[pl.id]), hint: SHOP_HINT });
    toWorld(pl.frame, 0, WALL_T, P);
    marks.exit.x = P.x; marks.exit.z = P.z; marks.exit.y = floorY + 2.5;
    marks.show = null;
    if (layout.display) {
      toWorld(pl.frame, layout.display.u, layout.display.v, P);
      showPt.x = P.x; showPt.z = P.z; showPt.y = floorY + 2.1;
      marks.show = showPt;
    }
    visits++;
    toast(SHOPS[pl.id].greeting, 4);
    if (events) events.emit('interior', pl.id, true);
    return true;
  }
  // move: put the player back on the street at the door (false when they are already elsewhere).
  function leave(move = true) {
    if (!inside) return false;
    const pl = inside, p = game.player, w = p && p.walker;
    closePanel();
    if (hud) hud.hide();
    if (pl.id === 'showroom') {
      if (game.graphics && game.graphics.setStudio) game.graphics.setStudio(false);
      if (uiRoot && uiRoot.classList) uiRoot.classList.remove('rw-shoporbit');
    }
    if (mesh) mesh.dispose();
    mesh = null;
    if (game.camera && game.camera.layers && savedMask) game.camera.layers.mask = savedMask;
    savedMask = 0;
    inside = null;
    layout = null;
    world = null;
    prompt = null;
    atCounter = atShow = fromPanel = false;
    if (move && w) {
      w.x = w.px = p.x = pl.door.x;
      w.z = w.pz = p.z = pl.door.z;
      w.heading = w.pheading = p.heading = headingOut(pl.frame);
      w.vx = w.vz = w.speed = 0;
      if (game.snapCam) game.snapCam();
    }
    dress(wornOutfit(wal())); // an outfit tried on and not bought goes back on the rail
    if (events) events.emit('interior', pl.id, false);
    return true;
  }

  // ---- buying ---------------------------------------------------------------------
  // `a`, `b`: cars about to be taken away, which do not count as in the way.
  // False (and `out` untouched) when nothing along the curb is free.
  function carSpot(pl, out, a = null, b = null) {
    const tx = pl.frame.tx, tz = pl.frame.tz;
    const vs = game.vehicles || NO_CRAFTS;
    // Second pass: passing traffic does not count (the panel pauses the game, so a queue never moves on by itself);
    // the traffic at the spot taken is sent away.
    for (let pass = 0; pass < 2; pass++) {
      for (const off of CAR_TRY) {
        const x = pl.car.x + tx * off, z = pl.car.z + tz * off;
        let free = true;
        for (let i = 0; i < vs.length && free; i++) {
          const v = vs[i];
          if (v === a || v === b || v.removed || (pass && v.driver && v.driver !== 'player')) continue;
          if (Math.hypot(v.x - x, v.z - z) < 5.5) free = false;
        }
        if (free && game.collision && game.collision.resolveCircle(x, z, 1.1).hit) free = false;
        if (!free) continue;
        if (pass && game.traffic && game.traffic.clearNear) game.traffic.clearNear(x, z, 5.5);
        out.x = x; out.z = z;
        return true;
      }
      if (!(game.traffic && game.traffic.clearNear)) break;
    }
    return false;
  }
  // The garage record of the car delivered here: driving it away and leaving it
  // makes a new record, so the car itself carries the mark (core/garage.js
  // `bought`, saved). Without one (an older save) the same model at this curb.
  function ownedRecord(pl, specId) {
    const list = game.garage;
    if (!list) return null;
    for (const g of list) if (g.spec === specId && (g.bought || (g.vehicle && g.vehicle.bought))) return g;
    for (const g of list) if (g.spec === specId && Math.hypot(g.x - pl.car.x, g.z - pl.car.z) < 35) return g;
    return null;
  }
  // Put the bought car at the curb in front of the door and into the garage list.
  // `owned`: a free DELIVER of a car bought before. Its garage record (and the
  // car, wherever it stands) moves here: no second record, so repeated
  // deliveries never push other cars out of the garage list. Null with
  // nothing changed when there is no room at the curb.
  function deliver(pl, specId, color, owned = false) {
    if (!game.addVehicle || !VEHICLE_SPECS[specId]) return null;
    // The car delivered last, still standing there untouched, makes room.
    const fresh = lastCar && !lastCar.removed && !lastCar.driver && game.player.vehicle !== lastCar && lastCar.shopFresh && Math.hypot(lastCar.x - lastCar.shopX, lastCar.z - lastCar.shopZ) < 1 ? lastCar : null;
    const rec = owned ? ownedRecord(pl, specId) : null;
    const old = rec && rec.vehicle && !rec.vehicle.removed && game.player.vehicle !== rec.vehicle ? rec.vehicle : null;
    if (!carSpot(pl, P, fresh, old)) return null;
    if (fresh) {
      if (fresh.garageEntry && game.garage) garageRemove(game.garage, fresh.garageEntry);
      game.removeVehicle(fresh);
    }
    if (rec && !(rec.vehicle && game.player.vehicle === rec.vehicle)) {
      garageRemove(game.garage, rec);
      if (old && old !== fresh) game.removeVehicle(old);
    }
    const v = createVehicle(specId, P.x, P.z, pl.car.heading, null);
    v.color = color;
    v.shopFresh = true;
    v.bought = true;
    v.shopX = P.x;
    v.shopZ = P.z;
    game.addVehicle(v);
    if (game.garage) {
      garageAdd(game.garage, craftRecord(v));
      const e = game.garage[0];
      if (e && e.spec === specId) {
        e.vehicle = v;
        v.garageEntry = e;
      }
    }
    lastCar = v;
    return v;
  }
  function buyCar(specId, paintI, finishI = finish) {
    const pl = inside || places.find((x) => x.id === 'showroom');
    const r = carDeal(wal(), total(), specId, paintI, finishI);
    if (r.result === BUY_OK) {
      purchases++;
      if (events) events.emit('bought', carKey(specId), r.charged);
    }
    // The class may carry a saved look (painted on the street or in Tuning) that goes on as the player gets in:
    // it takes the color just bought, so the car at the door stays the car in the picture.
    if (r.result === BUY_OK && game.custom && !isDefaultLook(game.custom.lookFor(specId))) {
      game.custom.set(specId, 'paint', paintIndex(paintI));
      game.custom.set(specId, 'finish', CAR_FINISHES[finishIndex(finishI)][1]);
    }
    if (r.deliver && pl) {
      if (r.result !== BUY_OK) r.color = deliverColor(specId, r.color);
      r.vehicle = deliver(pl, specId, r.color, r.result !== BUY_OK);
      if (r.vehicle && game.snapshotSession) game.snapshotSession();
      if (events) events.emit('progress'); // saved now (systems/economy.js)
      const label = VEHICLE_SPECS[specId].label;
      if (r.vehicle) {
        toast((r.result === BUY_OK ? 'Bought: ' : 'Delivered: ') + label + '. It is at the door', 3);
        // How to use it, and the GPS on the car.
        r.howto = lastHowTo = howToUse(label, VEHICLE_SPECS[specId], 'door');
        if (game.map && game.map.setWaypoint) game.map.setWaypoint({ x: r.vehicle.x, z: r.vehicle.z, label: 'Your ' + label });
      }
      else toast(r.result === BUY_OK ? 'Bought: ' + label + '. No room outside, tap Bring to the door to try again' : 'No room outside, try again', 3.5);
    }
    return r;
  }
  function buyOutfit(id) {
    const r = outfitDeal(wal(), total(), id);
    if (r.result === BUY_OK) {
      purchases++;
      if (events) events.emit('bought', outfitKey(id), r.charged);
      toast('Bought: ' + OUTFITS.find((o) => o.id === id).name, 2);
    }
    if (r.worn) {
      dress(id);
      if (events) events.emit('progress');
    }
    return r;
  }

  // ---- the panel -------------------------------------------------------------------
  const SWATCHES = {};
  for (const o of OUTFITS) SWATCHES[o.id] = [o.look.shirt, o.look.trousers].concat(o.look.hat != null ? [o.look.hat] : []);
  const mine = (id) => !!id && owns(wal(), carKey(id));
  // The player's own car of a class as it stands now: the one they drive or left, the garage's record of
  // it, a car stored in a garage, else the color its tile shows.
  function ownColor(id) {
    const last = game.tuning && game.tuning.lastCar;
    if (last && !last.removed && last.spec && last.spec.id === id && last.color != null) return last.color;
    for (const e of game.garage || NO_CRAFTS) if (e.spec === id) { const c = e.vehicle ? e.vehicle.color : e.color; if (c != null) return c; }
    const G = game.explore && game.explore.state && game.explore.state.garages;
    if (G && Array.isArray(G.cars)) for (const c of G.cars) if (c.spec === id && c.color != null) return c.color;
    return showColor(id);
  }
  // The color the showroom draws a car in. An owned car is the player's own, in its own color; one not
  // owned wears the picked paint and finish; an earned car not yet earned its stock color (a locked preview).
  function showColorOf(id) {
    if (mine(id)) return ownColor(id);
    if (id && EARNED_CARS.includes(id)) return showColor(id);
    return carColor(paint, finish);
  }
  // What an owned car wears over that color: the class look (paint, wheels, tint, decal) and its fitted kit.
  const NO_DRESS = { key: '', on: null };
  function dressOf(id) {
    if (!mine(id)) return NO_DRESS;
    const look = game.custom ? game.custom.lookFor(id) : null, spec = VEHICLE_SPECS[id];
    const tune = game.tuning && tunable(spec) ? game.tuning.tuneFor(id) : null;
    const kit = tune && kitOf(spec).length > 0;
    const ride = tune ? tunedSpec(spec, tune.lv).ride || 0 : 0;
    const plain = isDefaultLook(look);
    if (plain && !ride && !(kit && (tune.spoiler || tune.bumper))) return NO_DRESS;
    return {
      key: (plain ? '' : [look.paint, look.finish, look.wheels, look.tint, look.decal].join('.')) + '/' + (kit ? tune.spoiler + '.' + tune.bumper : '') + '/' + ride,
      on(m) {
        if (!plain) applyLook(m, look, ownColor(id));
        if (tune) applyKit(m, kit ? tune.spoiler : 0, kit ? tune.bumper : 0, ride);
      },
    };
  }
  // The paint and finish the panel marks for a car: an owned one shows what it wears (-1: a color of its own).
  function wornPaint(id) {
    if (!mine(id) || !game.custom) return paint;
    const p = game.custom.lookFor(id).paint;
    if (p >= 0) return p < CAR_PAINTS.length ? p : -1;
    return CAR_PAINTS.findIndex((c) => c[1] === codeRgb(ownColor(id)));
  }
  function wornFinish(id) {
    if (!mine(id) || !game.custom) return finish;
    const f = lookFinish(game.custom.lookFor(id), ownColor(id));
    return Math.max(0, CAR_FINISHES.findIndex((c) => c[1] === f));
  }
  // The code a car delivered to the door is painted in, look and all (it wears the look before anyone gets in).
  function deliverColor(id, picked) {
    if (!mine(id) || !game.custom) return picked;
    const look = game.custom.lookFor(id), own = ownColor(id);
    return isDefaultLook(look) ? own : paintCode(look.paint >= 0 ? paintRgb(look.paint) : codeRgb(own), lookFinish(look, own), look.decal);
  }
  /** Put the picked car (or the house's best one) on the turntable, exactly as the panel shows it. */
  function showCar() {
    if (!mesh || !inside || inside.id !== 'showroom') return;
    shownId = sel || CAR_IDS[CAR_IDS.length - 1];
    const d = dressOf(shownId);
    mesh.setCar(shownId, showColorOf(shownId), d.on, d.key);
    marks.showText = 'On show: ' + VEHICLE_SPECS[shownId].label;
  }
  // The car the Tune button opens: up close the owned car in the picture, else the one the player drove here.
  function tuneTarget() {
    if (!inside || inside.id !== 'showroom' || !game.tuning) return null;
    if (sel) return mine(sel) && tunable(VEHICLE_SPECS[sel]) ? { specId: sel, color: ownColor(sel) } : null;
    const v = game.tuning.target;
    return v ? { specId: v.spec.id, color: v.color } : null;
  }
  const advState = () => (game.explore && game.explore.state) || null; // the explore state: adventure steps and done
  function paintPanel() {
    if (looksOpen) return paintLooks();
    if (!panel || !panelOpen || !inside) return;
    // The economy's own offer for each car when it has one (core/offers.js via game.wallet.offer).
    const all = game.wallet && typeof game.wallet.offer === 'function' ? game.wallet.offer : null;
    // No video button where no video can play (a browser, the default app, offline, the testing profile).
    const offer = all && !videosOn(game) ? (key) => { const o = all(key); o.videos = null; return o; } : all;
    const t = tuneTarget();
    const view = panelView(inside.id, wal(), total(), sel, wornPaint(sel), wornFinish(sel), offer, advState());
    // A test drive of the car up close (systems/loaner.js): free the first time, then one optional video or points.
    if (view.card && inside.id === 'showroom' && game.loaner) view.card.test = testButton(game.loaner.offer(sel, testPoints === sel), view.card.name);
    panel.show(view, inside.id === 'clothing' ? SWATCHES : null, { tune: t ? VEHICLE_SPECS[t.specId].label : '' });
  }
  function paintLooks() {
    if (!looks || !looksOpen) return;
    const all = game.wallet && typeof game.wallet.offer === 'function' ? game.wallet.offer : null;
    // No video button where no video can play (a browser, the default app, offline, the testing profile).
    looks.show(wardrobeView(wal(), total(), lookTab, lookSel, all && videosOn(game) ? all : null));
  }
  const lookHandlers = {
    onTab(id) {
      lookTab = id;
      lookSel = null;
      dressNow();
      paintLooks();
    },
    // A look the player owns (or a free one) goes on at once and is saved; one to buy is tried on.
    onPick(group, id) {
      const r = pickLook(wal(), group, id);
      if (!r) return;
      lookSel = r === 'try' ? { group, id } : null;
      dressNow();
      if (r === 'worn' && events) events.emit('progress');
      paintLooks();
    },
    onAction() {
      if (!lookSel) return;
      const { group, id } = lookSel;
      const r = buyLook(wal(), total(), group, id, lookBuy);
      if (r.result === BUY_OK) {
        purchases++;
        if (events) events.emit('bought', lookKey(group, id), r.charged);
        toast('Bought: ' + lookName(group, id), 2);
      }
      if (r.worn) {
        lookSel = null;
        if (events) events.emit('progress');
      }
      dressNow();
      paintLooks();
    },
    // An optional rewarded video toward the look being tried on. Asked for by a tap here only.
    onVideo() {
      if (!lookSel || !game.wallet || typeof game.wallet.videoUnlock !== 'function') return paintLooks();
      const { group, id } = lookSel, key = lookKey(group, id), name = lookName(group, id);
      game.wallet.videoUnlock(key).then((r) => {
        if (r === 'rewarded' && owns(wal(), key)) {
          toast(name + ' is yours', 3);
          if (pickLook(wal(), group, id) === 'worn' && lookSel && lookSel.group === group && lookSel.id === id) lookSel = null;
          if (events) events.emit('progress');
          dressNow();
        } else if (r === 'rewarded') toast('Thanks for watching: one more toward ' + name, 2.5);
        else if (r === 'canceled') toast('Video closed early: nothing counted', 2.5);
        else if (r === 'limit') toast('That is all the videos for today. Points always work', 3);
        else if (r !== 'busy' && r !== 'owned') toast('No video right now. Points always work', 2.5);
        paintLooks();
      });
    },
    onClose() { closePanel(); },
  };
  function showPaint() {
    showCar();
    paintPanel();
  }
  const handlers = {
    onPick(id) {
      if (!inside) return;
      sel = id;
      testPoints = '';
      showCar();
      if (inside.id === 'clothing') dress(id); // tried on; kept only when bought
      paintPanel();
    },
    // On a car the player owns the paint goes on at once, free, as in Tuning; on one to buy it is the color it comes in.
    onPaint(i) {
      if (mine(sel) && game.custom) game.custom.set(sel, 'paint', paintIndex(i));
      else paint = paintIndex(i);
      showPaint();
    },
    // The finish (gloss, metallic, matte, satin): the car on show, the picture and the delivered car all wear it.
    // An optional rewarded video toward a car on sale that videos can open (systems/wallet.js videoUnlock).
    // Asked for by a tap in the showroom only; never offered while driving.
    onVideo() {
      if (!inside || inside.id !== 'showroom' || !sel || !game.wallet || typeof game.wallet.videoUnlock !== 'function') return;
      const id = sel;
      game.wallet.videoUnlock(carKey(id)).then((r) => {
        if (r === 'rewarded' && owns(wal(), carKey(id))) toast(VEHICLE_SPECS[id].label + ' is yours: tap Bring to the door', 3);
        else if (r === 'rewarded') toast('Thanks for watching: one more toward the ' + VEHICLE_SPECS[id].label, 2.5);
        else if (r === 'canceled') toast('Video closed early: nothing counted', 2.5);
        else if (r === 'limit') toast('That is all the videos for today. Points always work', 3);
        else if (r !== 'busy' && r !== 'owned') toast('No video right now. Points always work', 2.5);
        paintPanel();
      });
    },
    // A test drive of the car up close: paid the way the button says (free, one optional video, points), then the
    // car stands at the door with the player in it. Asked for by a tap in the showroom only; a video that is
    // closed early or cannot play charges nothing, and the button then offers the points price.
    onTest() {
      const pl = inside, id = sel;
      if (!pl || pl.id !== 'showroom' || !id || !game.loaner || testBusy) return;
      // Points first: "no room" must never stand in for "not enough points".
      const o = game.loaner.offer(id, testPoints === id);
      if (o && o.mode === 'points' && !game.testMode && game.wallet && typeof game.wallet.balance === 'number' && game.wallet.balance < o.price) { toast('Not enough points for a test drive yet', 2.5); paintPanel(); return; }
      if (!carSpot(pl, P)) { toast('No room outside right now. Step out and try again', 3); paintPanel(); return; }
      const color = carColor(paint, finish);
      testBusy = true;
      game.loaner.pay(id, testPoints === id).then((r) => {
        testBusy = false;
        if (r !== TEST_OK) {
          if (r === TEST_POOR) toast('Not enough points for a test drive yet', 2.5);
          else if (r === 'canceled') { testPoints = id; toast('Video closed early: nothing counted', 2.5); } else if (r === 'limit' || r === 'failed' || r === 'off') { testPoints = id; toast('No video right now. Points work too', 2.5); }
          paintPanel();
          return;
        }
        testPoints = '';
        if (inside === pl) { closePanel(); leave(true); }
        // Paid but no car can stand there (or the player is elsewhere by now): the drive is kept for the next tap.
        const v = carSpot(pl, P) ? game.loaner.begin(id, color, P.x, P.z, pl.car.heading) : null;
        if (v && game.snapCam) game.snapCam();
        else if (!v) toast('No room outside: your test drive is kept for the next try', 3.5);
      });
    },
    onFinish(i) {
      if (mine(sel) && game.custom) {
        game.custom.setFinish(sel, CAR_FINISHES[finishIndex(i)][1], ownColor(sel));
      } else finish = finishIndex(i);
      showPaint();
    },
    onAction() {
      if (!inside || !sel) return;
      let r = null;
      if (inside.id === 'showroom') r = buyCar(sel, paint);
      else if (inside.id === 'clothing') buyOutfit(sel);
      paintPanel();
      if (r && r.howto && panel && panel.showHowTo) panel.showHowTo(r.howto);
    },
    onClose() { closePanel(); },
    // The car up close goes back to the grid of cars.
    onBack() {
      if (!inside) return;
      if (picsDone) picsDone.done[sel] = false; // its tile again, in the color it has now
      sel = '';
      showPaint();
    },
    // GO TO IT on the card after a buy: out of the door, the GPS on the car.
    onGo() {
      if (!inside) return;
      closePanel();
      leave(true);
    },
    // A drag on the car up close turns it (the next picture is drawn at once).
    onTurn(px) {
      if (!inside || !Number.isFinite(px)) return;
      bigYaw += px * PIC_DRAG;
      bigT = PIC_EVERY;
    },
    // Tune: the Tuning screen for the car the button names (systems/tuning.js); its Back returns to this panel.
    onTune() {
      if (!inside || inside.id !== 'showroom' || !game.tuning) return;
      const pick = tuneTarget();
      if (!pick) return;
      closePanel();
      fromPanel = game.tuning.open('showroom', pick) === true;
    },
  };
  function openPanel() {
    if (!inside) return false;
    if (inside.id === 'gear') return !!(game.wallet && game.wallet.openShop && game.wallet.openShop());
    // The clothing shop opens the wardrobe screen: outfits, hair and body, the player turned to face the camera.
    if (inside.id === 'clothing' && opts.createWardrobe) {
      if (!looks) looks = opts.createWardrobe(uiRoot, lookHandlers);
      if (looks) {
        if (!game.paused) {
          game.paused = true;
          pausedHere = true;
        }
        const w = game.player && game.player.walker;
        if (w) faceHd = w.heading;
        panelOpen = looksOpen = true;
        lookSel = null;
        if (uiRoot && uiRoot.classList) uiRoot.classList.add('rw-shoppanel');
        paintLooks();
        return true;
      }
    }
    if (!panel && opts.createPanel) panel = opts.createPanel(uiRoot, handlers);
    if (!panel) return false;
    if (inside.id === 'showroom' && !thumbs && opts.createThumbs) thumbs = opts.createThumbs(game);
    if (!game.paused) {
      game.paused = true;
      pausedHere = true;
    }
    panelOpen = true;
    picsDone = null; // the tiles again: a car may have been painted, tuned or bought since
    if (uiRoot && uiRoot.classList) uiRoot.classList.add('rw-shoppanel'); // the room's tags step back behind the panel
    paintPanel();
    return true;
  }
  function closePanel() {
    if (!panelOpen) return;
    panelOpen = false;
    if (uiRoot && uiRoot.classList) uiRoot.classList.remove('rw-shoppanel');
    if (panel) panel.hide();
    if (looksOpen) {
      looksOpen = false;
      lookSel = null;
      if (looks) looks.hide();
      const w = game.player && game.player.walker;
      if (w) w.heading = w.pheading = faceHd; // back to the counter
    }
    if (thumbs) thumbs.release();
    bigKey = '';
    if (pausedHere && !(game.menu && game.menu.isOpen && game.menu.isOpen())) game.paused = false;
    pausedHere = false;
    if (inside && inside.id === 'clothing') dress(wornOutfit(wal()));
  }

  // The showroom's pictures: at most one car drawn a frame (render/carthumbs.js).
  // The picked car first, then each tile once; the picked car then turns slowly.
  function drawPics(dt) {
    const pics = panel && panel.pics ? panel.pics() : null;
    if (!pics) return;
    const state = (id) => (thumbs.state ? thumbs.state(id) : 2);
    if (!picsDone || picsDone.thumbs !== pics.thumbs) picsDone = { thumbs: pics.thumbs, done: {} };
    const color = showColorOf(pics.card), d = dressOf(pics.card);
    if (pics.card) {
      const st = state(pics.card), key = pics.card + ':' + color + ':' + d.key + ':' + st;
      if (key !== bigKey) {
        if (!bigKey.startsWith(pics.card + ':')) bigYaw = PIC_YAW;
        bigKey = key;
        bigT = 0;
        // Its model is still loading: an empty stage for a moment, never another shape or the car picked before.
        if (!st) { if (pics.big.getContext) pics.big.getContext('2d').clearRect(0, 0, pics.big.width, pics.big.height); return; }
        if (thumbs.draw(pics.card, color, pics.big, bigYaw, d.on, d.key)) picsDrawn++;
        return;
      }
    } else bigKey = '';
    for (const id in pics.thumbs) {
      if (picsDone.done[id] === 2) continue;
      const st = state(id);
      if (!st || st === picsDone.done[id]) continue;
      picsDone.done[id] = st;
      // A tile shows the car in its own most colorful stock color (the paints are picked up close), an owned one as it is.
      const t = dressOf(id);
      if (thumbs.draw(id, mine(id) ? ownColor(id) : showColor(id), pics.thumbs[id], PIC_YAW, t.on, t.key)) picsDrawn++;
      return;
    }
    if (pics.card && !bigKey.endsWith(':0') && ++bigT >= PIC_EVERY) {
      bigYaw += PIC_TURN * Math.min(0.1, dt > 0 ? dt : 1 / 60) * bigT;
      bigT = 0;
      if (thumbs.draw(pics.card, color, pics.big, bigYaw, d.on, d.key)) picsDrawn++;
    }
  }

  // Walking at the front wall beside the door: a gentle sideways pull into the opening, so
  // heading for the door is enough to leave (the opening is 1.7 m of a 8 to 12 m wall).
  function doorPull(w, dt) {
    if (L.v > PULL_V || Math.abs(L.u) > PULL_U || Math.abs(L.u) < 0.05) return;
    // The stick, as the walker reads it (entities/onfoot.js: relative to the camera): pushed toward the front?
    const inp = game.input;
    const mx = inp ? +inp.moveX || 0 : 0, my = inp ? +inp.moveY || 0 : 0;
    const mag = Math.hypot(mx, my);
    if (mag < 0.3) return;
    const c = Math.cos(game.camHeading || 0), sn = Math.sin(game.camHeading || 0);
    const dx = (c * my - sn * mx) / mag, dz = (sn * my + c * mx) / mag;
    const f = inside.frame;
    if (dx * f.nx + dz * f.nz < 0.5) return;
    const step = Math.min(Math.abs(L.u), DOOR_PULL * (dt > 0 ? Math.min(dt, 0.1) : 1 / 60)) * (L.u > 0 ? -1 : 1);
    const nx = w.x + f.tx * step, nz = w.z + f.tz * step;
    if (world && world.collision && world.collision.resolveCircle(nx, nz, (w.radius || 0.35) - 0.06).hit) return; // touching the front wall is fine
    w.x = nx;
    w.z = nz;
    pulls++;
  }

  // The showroom's key and fill (KEY, FILL_I): set every frame inside, as systems/daynight.js does outside.
  function showroomLight() {
    const Lg = game.lights;
    if (!Lg) return;
    const d = layout.display;
    toWorld(inside.frame, d.u + KEY.u, d.v + KEY.v, P);
    const dir = orb.dir;
    dir.x = P.x - showPt.x; dir.y = KEY.y; dir.z = P.z - showPt.z;
    const l = Math.hypot(dir.x, dir.y, dir.z) || 1;
    if (Lg.sun) {
      Lg.sun.position.set(dir.x / l * 100, dir.y / l * 100, dir.z / l * 100);
      if (Lg.sun.target) Lg.sun.target.position.set(0, 0, 0);
      Lg.sun.color.setRGB(1, 0.95, 0.88);
      Lg.sun.intensity = KEY.i;
    }
    if (Lg.hemi) {
      Lg.hemi.intensity = FILL_I;
      Lg.hemi.color.setRGB(0.92, 0.94, 1);
      Lg.hemi.groundColor.setRGB(0.52, 0.46, 0.5);
    }
  }

  // Back from Tuning: the panel it was opened from, at the same car, now wearing what was fitted.
  if (events) events.on('tuning', (from, on) => {
    if (on) {
      // Tuning opens on a three quarter view of the front, wherever the turntable stood.
      if (orbiting() && mesh.aim) {
        const d = layout.display, a = toWorld(inside.frame, d.u, d.v, P).x, b = P.z;
        toWorld(inside.frame, d.u + Math.cos(ORBIT_FROM), d.v + Math.sin(ORBIT_FROM), P);
        mesh.aim(Math.atan2(P.z - b, P.x - a) + TUNE_YAW);
      }
      return;
    }
    if (!fromPanel) return;
    fromPanel = false;
    if (!inside || inside.id !== 'showroom') return;
    showCar();
    openPanel();
  });
  if (events) events.on('progressReset', () => { dressed = ''; lookSel = null; dress(wornOutfit(wal())); });

  const sys = {
    name: 'interiors',
    places,
    pins,
    signs,
    route,
    get inside() { return inside ? inside.id : ''; },
    get world() { return world; },
    get prompt() { return prompt; },
    /** The Tuning screen's finger (dx, CSS px) and pinch (ratio over 1: closer) on the car on show. */
    turnCar(dx) {
      if (orbiting() && Number.isFinite(dx) && mesh.turn) mesh.turn(-dx * ORBIT_PX);
    },
    zoomCar(ratio) {
      if (orbiting() && ratio > 0) orb.r = Math.max(ORBIT_NEAR, Math.min(ORBIT_R, orb.r / ratio));
    },
    get layout() { return layout; },
    get mesh() { return mesh; },
    get hud() { return hud; },
    get panelOpen() { return panelOpen; },
    /** The wardrobe screen (the clothing shop): open, its handlers for tests and scripts. */
    get looksOpen() { return looksOpen; },
    looks: lookHandlers,
    get visits() { return visits; },
    get purchases() { return purchases; },
    get lastCar() { return lastCar; },
    get lastHowTo() { return lastHowTo; },
    get picsDrawn() { return picsDrawn; },
    get doorPulls() { return pulls; },
    get marks() { return marks; },
    back: () => handlers.onBack(),
    go: () => handlers.onGo(),
    get outfit() { return wornOutfit(wal()); },
    armorSold: false,
    enter: (id) => enter(places.find((x) => x.id === id)),
    leave,
    openPanel,
    closePanel,
    /** The pause key: true when the open panel took it (the panel owns the pause, so the key closes it). */
    pauseKey() {
      const w = game.wallet;
      if (w && w.open && w.closeShop) {
        w.closeShop(); // the gear counter's panel (systems/wallet.js) pauses the same way
        return true;
      }
      if (!panelOpen) return false;
      closePanel();
      return true;
    },
    buyCar,
    buyOutfit,
    pick: handlers.onPick,
    pickPaint: handlers.onPaint,
    pickFinish: handlers.onFinish,
    video: () => handlers.onVideo(),
    /** ENTER was pressed: true when a door or a counter took it. */
    use() {
      if (panelOpen) return true;
      if (inside && atShow) sel = shownId;
      if (inside) return atCounter || atShow ? openPanel() : false;
      if (!doorNear) return false;
      if (wanted()) {
        toast('Lose the police first', 2.5);
        return true;
      }
      return enter(doorNear);
    },
    /** Where a save made now puts the player: the street door while inside. */
    streetPlace(p) {
      if (!inside) return p;
      return { mode: 'foot', x: inside.door.x, z: inside.door.z, heading: headingOut(inside.frame) };
    },
    /** The player's place in the room: { u, v } (null outside). */
    local() {
      const w = game.player && game.player.walker;
      return inside && w ? toLocal(inside.frame, w.x, w.z, { u: 0, v: 0 }) : null;
    },
    fixedUpdate(dt = 1 / 60) {
      const p = game.player, w = p && p.walker;
      // Outside a room the body follows the worn outfit (a story grant, a safehouse wardrobe); inside, a try-on stays.
      if (!dressed || !inside) dress(wornOutfit(wal()));
      prompt = null;
      doorNear = null;
      atCounter = atShow = marks.near = false;
      if (!w) return;
      if (inside) {
        toLocal(inside.frame, w.x, w.z, L);
        // Taken elsewhere (a respawn, a region change): the room goes, the player stays where they were put.
        if (p.vehicle || !inRoom(layout, L.u, L.v, -2.5)) { leave(false); return; }
        if (leaving(layout, L.u, L.v)) { leave(true); return; }
        doorPull(w, dt);
        const c = layout.customer;
        if (Math.hypot(L.u - c.u, L.v - c.v) < COUNTER_R) {
          atCounter = true;
          prompt = SHOPS[inside.id].counter;
        } else if (layout.display && shownId && Math.hypot(L.u - layout.display.u, L.v - layout.display.v) < SHOW_R) {
          atShow = marks.near = true;
          prompt = 'Tap ENTER: ' + VEHICLE_SPECS[shownId].label;
        }
        return;
      }
      if (p.vehicle) {
        // In a car: say how to walk in, so the shop is never a silent door.
        const v = p.vehicle;
        for (let i = 0; i < places.length; i++) {
          const pl = places[i];
          const dx = v.x - pl.door.x, dz = v.z - pl.door.z;
          if (dx * dx + dz * dz < CAR_HINT_R * CAR_HINT_R) { prompt = SHOPS[pl.id].name + ': stop and get out to walk in'; break; }
        }
        return;
      }
      if (w.life && w.life !== 'ok') return;
      for (let i = 0; i < places.length; i++) {
        const pl = places[i];
        const dx = w.x - pl.door.x, dz = w.z - pl.door.z;
        if (opts.loadRoom && !asked[pl.id] && dx * dx + dz * dz < ROOM_LOAD_R * ROOM_LOAD_R) {
          asked[pl.id] = true;
          opts.loadRoom(pl.id);
        }
        if (dx * dx + dz * dz < ENTER_R * ENTER_R) {
          doorNear = pl;
          prompt = 'Tap ENTER: ' + SHOPS[pl.id].name;
          break;
        }
      }
    },
    render(alpha, dt) {
      if (!inside) return;
      if (mesh) mesh.update(orbiting() ? 0 : dt); // in Tuning the car stands still: the player turns it
      if (panelOpen && thumbs && inside.id === 'showroom') drawPics(dt);
      // Shop light on the people at any hour (systems/daynight.js sets the sky light again every frame outside).
      const hemi = game.lights && game.lights.hemi;
      if (inside.id === 'showroom' && marks.show) showroomLight();
      else if (hemi) {
        // Set, not only raised: the Low setting folds the sky map's light into this light each frame
        // (render/graphics.js lowEnvFrame) and takes the color change below for a fresh sky, so a value
        // left standing grew every frame until the room and the outfits were white. The sky's own value
        // is always under INSIDE_HEMI (daynight's hemiIntensity x the graphics light scale).
        hemi.intensity = INSIDE_HEMI;
        hemi.color.setRGB(1, 0.97, 0.9);
        hemi.groundColor.setRGB(0.5, 0.47, 0.42);
      }
      if (mesh && mesh.settle) mesh.settle();
      const cam = game.camera, w = game.player.walker, body = game.personMesh;
      if (!cam) return;
      // The Tuning screen over the showroom: the orbit camera on the car, the tags and the player out of the way.
      const orbit = orbiting();
      if (uiRoot && uiRoot.classList && orbit !== uiRoot.classList.contains('rw-shoporbit')) uiRoot.classList.toggle('rw-shoporbit', orbit);
      if (orbit) {
        const d = layout.display, a = ORBIT_FROM;
        C.u = d.u + Math.cos(a) * orb.r;
        C.v = d.v + Math.sin(a) * orb.r;
        C.y = 0.62 + (ORBIT_Y - 0.62) * (orb.r / ORBIT_R);
        clampInside(layout, C, 0.5);
        toWorld(inside.frame, C.u, C.v, P);
        cam.position.set(P.x, C.y + floorY, P.z);
        cam.lookAt(showPt.x, floorY + 0.62, showPt.z);
        if (cam.updateMatrixWorld) cam.updateMatrixWorld();
        if (body) body.visible = false;
        return;
      }
      // The player's body (and a weapon put in the hand since) is drawn inside.
      if (body && --layerT < 0) {
        layerT = 20;
        body.traverse(onRoomLayer);
      }
      if (body && body.visible && looksOpen) {
        // The wardrobe screen: the player turns to the camera, which comes close on the door side and looks
        // a little past them, so the body stands in the left half of the screen beside the sheet.
        toLocal(inside.frame, w.x, w.z, L);
        C.u = L.u;
        C.v = L.v - LOOK_BACK;
        C.y = LOOK_Y;
        clampInside(layout, C, 0.3);
        toWorld(inside.frame, C.u, C.v, P);
        cam.position.set(P.x, C.y + floorY, P.z);
        w.heading = w.pheading = Math.atan2(P.z - w.z, P.x - w.x);
        cam.lookAt(w.x, floorY + LOOK_AT_Y, w.z);
        const m = cam.matrixWorld && cam.updateMatrixWorld ? (cam.updateMatrixWorld(), cam.matrixWorld.elements) : null;
        if (m) cam.lookAt(w.x + m[0] * LOOK_SIDE, floorY + LOOK_AT_Y, w.z + m[2] * LOOK_SIDE);
        game.camHeading = Math.atan2(w.z - cam.position.z, w.x - cam.position.x);
        if (cam.updateMatrixWorld) cam.updateMatrixWorld();
        return;
      }
      if (body && body.visible) {
        // A room camera: high on the door side, behind the player, looking in.
        toLocal(inside.frame, w.x, w.z, L);
        C.u = L.u * 0.55;
        C.v = L.v - CAM_BACK;
        C.y = CAM_Y;
        clampInside(layout, C, 0.45);
        toWorld(inside.frame, C.u, C.v, P);
        cam.position.set(P.x, C.y + floorY, P.z);
        toWorld(inside.frame, L.u * 0.9, L.v + 1.0, P);
        cam.lookAt(P.x, floorY + 1.1, P.z);
        game.camHeading = Math.atan2(P.z - cam.position.z, P.x - cam.position.x);
        // The tags read the camera's matrices: bring them up to the room camera now (the chase camera
        // set them this frame, so a walker facing the door had the tags hung from a camera looking out).
        if (cam.updateMatrixWorld) cam.updateMatrixWorld();
        if (hud && mesh && mesh.counterPoint) hud.place(cam, mesh.counterPoint, atCounter, marks);
        return;
      }
      // First person: the eye stays inside the room.
      toLocal(inside.frame, cam.position.x, cam.position.z, C);
      C.y = cam.position.y - floorY;
      const u = C.u, v = C.v, y = C.y;
      clampInside(layout, C);
      if (C.u !== u || C.v !== v || C.y !== y) {
        toWorld(inside.frame, C.u, C.v, P);
        cam.position.set(P.x, C.y + floorY, P.z);
      }
      if (hud && mesh && mesh.counterPoint) hud.place(cam, mesh.counterPoint, atCounter, marks);
    },
  };
  game.interiors = sys;
  return sys;
}
