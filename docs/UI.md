# On-screen UI

Touch controls live in `src/ui/touch.js`, the CSS in `src/ui/styles.js`,
the text HUD in `src/ui/hud.js`, the menus in `src/ui/menu.js`, the title
screen in `src/ui/title.js` (new in 0.4.0).

Status of this file: the layout and menu rules below are the approved
target for version 0.4.0. The exact rectangles, the menu map and the
tests are in docs/REVAMP.md sections 6.4 (menus), 6.5 (HUD grid) and 6.8
(title screen); that file wins where the two differ. 0.4.0 shipped that
layout.

Version 0.5.0 adds BOOST and its meter, SIREN, the EXTRA button of the
service vehicles and the top center stack: docs/REVAMP.md 6.12 (rects,
the one-line rule, tests HG-1 to HG-5) and 6.11 (what each EXTRA does).
U1 has built all of it (the lines marked "0.5.0" below are in the game);
where this file differs from 6.12 it says so under "Differences from
6.12" at the end of the HUD sections.

## Screens

- Title: a designed street view, "Start" and, when there is a saved
  place, "Continue". The map credit and the version are on it.
- Pause: four sections. Resume (titled "Paused": tiles for the Map, Stores,
  Travel, Garages, Adventures and the rest; see "Menus and panels"), Stats (the old Scores and Records in one page), Settings,
  Help.
- Settings: four groups, at most 6 rows each, none scrolls at 780x360.
  Controls (steering style, sensitivity, handling, left-handed, invert
  flying stick), Sound (master, mute all, music, sound effects, ambience,
  car radio), Game (police chases, hard mode, blood, street names (0.10.1),
  map, new game), Display
  (HUD, graphics quality, live day and night, time of day, Phone check).
- Phone check (0.5.0, `src/ui/phonecheck.js`): Settings, Display, Start.
  The menu closes and the game drives a test car by itself for 60 s along
  a fixed route (the node walk from the nearest crossing, always the edge
  that turns least) with a fight (a parked crew car shot with the car's
  own gun) and a real blast (`combat.explode`). A scripted input source
  steers; no game rule changes. Then eight numbered test sounds play, 3.2 s
  each, through the existing audio events: 1 engine, 2 tire squeal, 3
  gunshot, 4 blast, 5 siren, 6 music, 7 radio (station changed and put
  back), 8 boost whoosh. Numbered buttons (48 px) mark any that sound bad.
  The result card shows one line in a selectable box and a "Copy result"
  button (clipboard, else the text is selected for a long press):
  `RW 0.5.0 | 915x412 inset L40 R0 T0 B0 | median 16.7 ms worst 48.3 ms |
  over33 3 | res 0.85 | fullscreen yes | bad 2,5` (one line; `res` is the
  lowest adaptive resolution scale seen; later versions add start, map,
  mem, slowsys, and from 0.51.7 `split phys 1.5 traffic 1.2 peds 0.6
  tiles 0.5 draw 6.0 top police 0.9`, the average ms per drawn frame for
  craft physics, traffic, people, street tiles, the final draw and the
  costliest other system, then handling). The player and the car they were
  in are put back afterwards. Nothing leaves the phone. Tests:
  test/phonecheck.test.js (headless, shortened run and the line format).
- About (0.6.0, U2): Settings is unchanged; the Help tab starts with an
  "About Rustwater" row, and the title has an "About" button (top right,
  48 high). Both show the same content (`fillAbout` in `src/ui/title.js`):
  version (from the build), credits (original game, three.js MIT), the map
  credit "Map data (c) OpenStreetMap contributors, ODbL" with the
  ODbL line, a note that venue, shop and business names are invented, a
  privacy summary (no network requests while playing, saves stay on the
  phone) and a link to `privacy.html`. The privacy contact email lives on
  that page only; the About screen shows none.
- Sound test (0.6.0, U2): Settings, Display, Sound test. The eight
  numbered sounds of the Phone check, taken from `SOUNDS` in
  `src/ui/phonecheck.js` with a one-line note each (`SOUND_NOTES`) and a
  "Start the Phone check" button. It does not play sounds by itself:
  engine, tire squeal, boost and siren need the test car.
- Blood (0.6.0, U2): Settings, Game, "Blood", On by default (owner
  decision). `settings.blood` (boolean; anything else reads as On).
  `src/render/combatfx.js` should return early from `bloodHit` and
  `bloodDeath` when `settings.blood === false`, and `src/core/save.js`
  must keep the boolean (add `blood` to the boolean list and default).
  Both are outside U2's files and are reported to the coordinator.
- Menu text check (0.6.0, U2): New game said the starter car and that
  garages are kept; it now says favorite car (sedan if none), parked cars
  cleared, score, medals and found garages kept (`session.newSession`).
  The Phone check, Sound test and About texts take their numbers from
  `DRIVE_SECONDS`, `SOUND_SECONDS` and `SOUNDS`. Rows per Settings group
  are still at most 6: Controls 5, Sound 6, Game 5, Display 6.
- Own screens with a two-tap confirm: New game (new game, erase all
  progress), Map choice (Miami or the classic island; switching
  restarts). The first tap turns the button into "Cancel" in the same
  place and a red "Yes, ..." beside it, so a double tap cancels.
- Garage (opens at a garage in the world), Garages and Adventures (from
  the Resume tiles): docs/REVAMP.md section 6.6.

## The look: Holo Pop (2026-12-22)

D picked Holo Pop from ten options. `src/ui/skin.js` repaints every menu,
store, the Tuning screen and the driving buttons: violet panels, pill
buttons with a holographic rim, a holographic fill on the one main action,
white for what is selected. It changes colors, corners and shadows only;
no control moves or changes size. Its rules start with `html` so they win
over a screen's own sheet. Only the main action of a menu shimmers, never
the driving controls, and not with reduced motion or the calm setting.
Where the sections below name orange or Art Deco shapes, the skin replaces
them.

Press feedback (2026-12-23, `src/ui/press.js`): every tap on a menu, store,
Tuning, phone, map or prompt button gives a short buzz (6 ms, 12 ms for the
main action) and a quiet tick (`audio.uiTap`), also while paused. Mute all
and the master and sound effects levels apply. Disabled buttons and the
driving controls give none (the driving controls buzz by themselves).

## Menus and panels: one look (2026-12-04, after 0.16.0)

Every menu and panel (pause menu and all its screens, the Stores list, the
weapons and store buy panels, the phone, the full map) is drawn from one
token set. The numbers live in `src/core/uikit.js` (`TOKENS`, checked by
`checkTokens` in `test/uikit.test.js`); `src/ui/tokens.js` turns them into
CSS custom properties on `:root` and adds the shared pieces.

- Spacing: 4, 8, 12, 16, 24, 32 px (`--ui-s1` to `--ui-s6`).
- Type: 16 px body and the smallest size of any line in a menu, 18 lead, 22
  title, 26 hero (`--ui-t-*`). Small labels (`TOKENS.label.min`, 12 px,
  `.rw-ui-label`): the region picker's Preview tag, the About section
  kickers on the title, the map credit and the version. Names drawn on the
  full map canvas (streets, places, events, store plates, GO HERE, YOU) are
  14 px or more (`TOKENS.label.map`; 15 px for store plates). The round HUD
  minimap keeps its own small text.
- Touch targets: 48 px or more, 56 for the map's close button (`--ui-hit`,
  `--ui-hit-lg`).
- Radii 10, 14 (cards), 20 (sheets). Dark glass sheets with a lighter top,
  raised cards with a soft two-layer shadow (`--ui-shadow-card`), sheets with
  `--ui-shadow`. Two accents (0.19 polish): coral (`--ui-accent`, its light
  `--ui-accent-hi` #ff8f6b) for the chosen and the main action, Art Deco teal
  (`--ui-teal` #3fd3c4) for structure: icons on tiles and rows, section
  heads, the hint card, the head rule (`--ui-deco-rule`, a teal line that
  fades at both ends) and pressed map tools. Green for owned, amber for
  locked and for the Preview tag.
- Motion (0.19 polish, `TOKENS.motion`): a menu, the phone, the buy panels,
  the tuning panes, the full map and the title's panels fade in over 180 ms
  (the backdrop first, the sheet a moment later); the pause menu fades out
  over 120 ms and takes no taps while it does. Opacity only: no transform,
  so every box has its final place and size from the first frame (a tap or
  a layout check right after opening lands where the control is), and the
  compositor does it without a repaint. None under reduced motion.
- Title (0.19 polish): the name is a neon Art Deco sign (coral tubes as
  layered text shadow, a teal double rule, a faint teal sunburst fan behind
  it) that lights with a short flicker once (opacity only); the street view
  is framed with dusk bands top and bottom and four thin teal corner
  brackets; Start glows coral, Continue has a teal ring; the credit and
  version sit on the bottom edge below the buttons' line, so Start and
  Continue never cover them. The places and sizes the ui-test pins (name at
  24, 20, 40 high; Start and Continue 180 by 56, bottom 24 up) are unchanged.
- Region picker (title and pause): two columns of 54 px cards, 16 px name
  and line, the Preview tag at the start of the line (it used to cover the
  end of the name), a teal chevron, the current map in coral. Fits a 360 px
  high screen without scrolling.
- Shared classes: `rw-ui-sheet`, `rw-ui-head`, `rw-ui-title`, `rw-ui-chip`
  (the points pill), `rw-ui-btn` (`rw-ui-primary`), `rw-ui-row` (a list card
  with `rw-ui-dot`, text and a button), `rw-ui-note`. Icons: `uiIcon(name)`.
- Checked by `node scripts/seen.mjs ui` at 915x412, 780x360 with a 40 px
  notch (and left-handed for the map, phone, photo and replay), 690x280,
  640x360 and 1080x480: every visible button 48 px or more, every text 16 px
  or more (12 for a label), nothing outside the screen or under the notch,
  no scrolling on the pages listed in `MUST_FIT` at 360 px high or more, and
  the title screen (parts apart, buttons 48 px, picker without scrolling);
  one picture per screen in `docs/preview/ui-after-*.jpg`
  (`ui-before-*.jpg` is 0.16.0).
  The garage screens need a region with garages:
  `node scripts/seen.mjs ui --map=miami-downtown --only=garage,garages,adventures`.

Short screens (300 px high or less: 748x285 and 690x280, Chrome's bars
showing): every target stays on screen or in a list that scrolls to it.
- Pause menu: the rail's tabs are 48 px rows with the icon beside the name,
  so Back and the four sections fit; Resume is 48 high and the page scrolls.
- Weapons panel: the seven weapons in two rows of four, the line, the car key
  and CLOSE in one row under them (no scrolling).
- Store panel: the colors in two rows of six with BUY and CLOSE under them,
  the cars in two columns that scroll. At 360 high and 740 wide or more the
  fourteen cars sit in four columns without scrolling. A store without
  colors uses two columns under 680 wide.
- Phone: the radio stations are 48 high so the five fit. Full map: the six
  tools in two columns (key and compass left of zoom out and center).
- Tuning (0.19 polish): the part name line goes (the picked tile names it)
  and the note under the figures is one line, so DONE, the level bar, the
  figures, the balance and BUY / FITTED stay on screen (FITTED was cut off).
- Tuning (Art Deco pass, 2026-12-21, D: "a lot like" a public car customizer):
  stepped double frames in turquoise and yellow (clip paths; the page policy
  allows no `data:` pictures), level bars that climb like a setback tower, a
  sunset fill on the chosen part and BUY, porthole paints. The controls kept
  their places. Between the panes, low: minus, REV, plus. A finger on the car
  turns it, two fingers zoom; picking a part swings the view to the side that
  shows it (`src/core/tunecam.js`; in the showroom `interiors.turnCar` and
  `zoomCar`). REV is held: only the engine bus sounds over the pause, and a
  stronger engine climbs sooner. Locked story paints show a lock, explained
  as "Story reward" where the balance stands. Lists scroll on screens too
  short for them. The HUD and its messages are hidden while it is open.
- Codes (2026-12-25): five taps on About's version line show one code box
  (`src/ui/title.js` `addCodeBox`; D: "put all this in the about, revealed
  after 5 taps on version"). In the pause menu's About (Pause, Help, About) it
  takes a promo code (`src/core/promo.js`: points, a sold car, outfit or
  weapon, a full tank, full ammo; once per save, the used list is in the save
  and so in every cloud snapshot), a place code (`game.spots.tryCode`) or the
  developer code, which shows the developer section (teleport, testing
  profile, full reset) right under it. The taps alone open no tools. On the
  title's About, before a game runs, only the developer code is taken. A car
  look code typed there is pointed to Tuning. `?code=WORD` in the address
  redeems a promo code with no taps (never the developer code). The table
  holds only SHA-256 ids; rows are made with `node scripts/promo-code.mjs`.
  Limits: a code works for anyone who learns it, a new or removed code needs
  an update, an end date trusts the phone's date, and the developer flag is
  plain local storage like before.
- Look codes (2026-12-22): the Look code tile of Tuning shows this car's look as
  a code (`PJ-XXXXX-XXXXX`) with copy and share, and a box for a friend's code
  (typed, or a whole pasted message). The look is in the code itself
  (`src/core/lookcode.js`: paint, finish, wheels, tint, decal, spoiler,
  bumpers, the car it was made on and a check that notices a typing slip), so
  it works offline. A good code is shown on the car at once and saved only by
  Load look. Loading never unlocks, buys or spends: a paint, finish or wheel
  not opened yet and a kit part not bought stay off, named with what they
  need, and no vehicle or performance level is in a code. The look and kit
  tables are append only, or old codes would change. `scripts/tune-shots.mjs`
  types and loads one at each phone size.
- Spot codes (2026-12-25): the full map's Share spot button sends the place the player is at (or
  the pin whose card is up) as a link and a code, `GO-XXXX-XXXX` (`core/spotcode.js`: map, x and z
  in 2 m steps, facing, a check). Nothing is uploaded. A friend who opens the link
  (`?go=`, read once and taken out of the address) starts there on Play or Continue, behind a short
  fade; one already playing types the code in the code box of About (hidden until five taps on the version line; `game.spots.tryCode`,
  `systems/spots.js`). The landing is `game.teleportPlayer`'s: the nearest road, sidewalk or open
  water, never in a building, the player's own car coming along. A code never opens a map and never
  reaches past the played map's edge. Refused while wanted, in a mission, job, race or street
  event, and indoors. A new game's opening plays first as always: the spot is then the GPS pin
  ("Shared spot"), said once the mission ends.
- Coral Motors (2026-12-21, D: "you see a different kind of car"): one car
  everywhere. The tile, the picture, the turntable, the car at the door and
  Tuning all take it from `showColorOf` and `dressOf` (`src/systems/interiors.js`);
  an owned car wears its own paint, finish, wheels and kit, and a paint picked
  on it goes on at once, free. While a car's own model loads its picture stays
  empty (at most 2.5 s), never the stand-in body of another shape
  (`vehicleModelState`). One Back, top left: card to grid, grid to room. Tune
  names its car and its Back returns to that car. ENTER beside the turntable
  opens the car on it. In Tuning the turntable stands still and a drag turns
  the car all the way round. Driving hints and street news wait outside.
  The room is modeled and lit in Blender (`scripts/blender-room/`, workflow
  "Blender room", GitHub only) and packed to `src/render/rooms/showroom.gen.js`
  as one plain mesh with baked day and night light; the room keeps its 15,000
  triangle limit. To change it: edit `showroom.py`, push, look at the artifact,
  pack it with `pack.mjs`, look at it in the game, commit the module.
- Stores page at 360 px high (0.19 polish): a one-line hint ("ROUTE sets
  the GPS. Inside, tap ENTER at the counter.") and 52 px rows, so the three
  stores and the weapons row fit without scrolling. The page used to be
  drawn twice on its first visit (its first-visit flag redrew it while it
  was being drawn), which also made it scroll at 915x412.
- Checked by `node scripts/seen.mjs d3` (weapons panel and Weapons tile) and
  `d4` (every phone screen) at 780x360, 748x285 and 690x280.

Pause menu: a rail on the left (Back with the word "Play" or "Back", then
Resume, Stats, Settings, Help, an icon over each name) and one sheet. The
first page is titled "Paused": Resume, then tiles in three columns (four
from 880 px wide), Map and Stores first.

Stores (how to find a store):
- Pause, Stores: one card per walk-in store with what it sells and the
  distance in feet or miles, and ROUTE, which sets the GPS line to the door
  and closes the menu. A last card buys weapons on the spot.
- Map: the orange Stores button (bottom left) opens the same list. Store
  pins always carry their name on a dark plate.
- Phone: the home screen shows the nearest store with ROUTE; Jobs lists all.
- Once, 45 s into play on a map with stores, one hint line: "Stores: pause,
  STORES, then ROUTE" (`hint_stores`; opening the Stores page also sets it).
  Until then the Stores tile carries a dot.

Full map:
- Top center: the GPS line ("Coral Motors: 0.3 mi, 2 min", feet under 1,000
  ft). With no destination the line "Tap a pin or the map to set your GPS"
  shows for 4.5 s as the map opens.
- A tap on a pin (store within 30 px, race start, job or landmark within 18,
  a fixed place on its icon) opens a card at the bottom left: name, what it
  is, distance, SET GPS. A tap anywhere else drops the GPS pin there at once,
  as before, with a line saying a tap on the pin clears it (no card, so the
  map stays free for the next tap). A tap on the GPS pin or a long press
  still clears it; reopening the map with a trip set shows its card with
  CLEAR GPS.
- Right column: close (56), zoom in, zoom out, center on you, the key and the
  compass (the minimap's north-up switch, lit when on; a line says which). The
  key (legend) is up the first time the map is opened (`hint_mapkey`), after
  that only when its button is tapped; it steps aside while a card is up.
- You: the cyan arrow in a ring with "YOU" and a soft beam the way you face.
  Scrolled away, a ring with the arrow sits on the edge of the view pointing
  back at you.
- Bottom left: Stores and Travel. A pin's card sits just above this row.

## HUD grid

One grid for every mode, checked at 915x412 and 780x360 with a left
safe-area inset of 0 and 40 px. Rectangles are in docs/REVAMP.md 6.5. 748x360 (the owner's phone) is
checked too, without exact rectangles: overlap, gaps, sizes, keep-out and
edges only.

- The canvas covers the whole viewport, under the camera cut-out too.
  Only HUD items move in by the safe-area insets.
- Top left: minimap, with the speed readout (in craft only) to its
  right, the health meter (hard mode) under the speed and the boost
  meter (6 px high) under those. Top center: the stack (below). Top
  right: score and combo, then pause in the corner.
- Bottom left: the steering slot (wheel, arrow buttons, slider bar or
  tilt bar; the foot and flight sticks use it too). Bottom right: GAS
  and BRAKE, with EXIT or ENTER above GAS, HAND above BRAKE, FIRE and
  LOCK in a third column, MORE above EXIT, BOOST above MORE (car, boat,
  plane, heli). LOCK is a foot-only button. 0.5.0: in a service vehicle
  EXTRA takes the LOCK rect; in a vehicle with a siren SIREN sits 8 px
  beside the steering slot, on the side toward the screen center. The
  cluster never grows a fourth column and nothing ever sits above BOOST
  (GARAGE and TALK take the BOOST cell; BOOST hides while they are
  offered, which in a craft is only under 3 m/s).
- Keep-out rect: x 36 to 64 percent of the width, y 40 to 90 percent of
  the height. That is where the player's craft is drawn. Nothing
  permanent may touch it; the speed and score are never over the craft.
- Every hit box is at least 48 by 48 px (primaries 56 or more), with at
  least 8 px between hit boxes and to the safe edge. 0.5.0: at 780x360
  the fan cells are 48 px (columns at x 660, 604, 548, rows at y 156 and
  100) so the third column clears the keep-out rect when left-handed
  with a 40 px inset.
- BOOST cell and the offers: GARAGE and TALK (any unslotted primary) take
  the BOOST cell and BOOST hides while one shows (`hideWhen` in
  `registerAction`); a second offer waits (`rw-spare`). EXTRA is
  `touch.setExtra({ can, text, fill, weak })`: caption WATER, TREAT, LIFT,
  HOOK or DROP, a 4 px fill bar, dim at 40 percent when it cannot act.
  SIREN is `touch.setSiren(can, on)` (car only).

Differences from 6.12 (U1 decisions, reported to the coordinator):
- The objective distance uses the game's units (`formatDistance`:
  "820 ft", "0.4 mi"), not meters and kilometers.
- 6.12 says the stack box never overlaps the speed readout with the
  minimap grown. With a 40 px inset the grown readout ends at x 314
  (276 at 780x360) and the box starts at 290 (240), so the box itself
  cannot clear it. Instead the message pills
  get a `max-width` that keeps them centered and clear of the readout
  (`.rw-mapbig .rw-msg`); the test checks the pills, and the box only at
  inset 0.
- Left-handed at 780x360 the BOOST cell (x 8, y 88) is 4 px under the
  76 px minimap (ends y 84): the contract rects cannot give 8 px and the
  column has no slack. Not resolved here; `scripts/ui-test.mjs` reports
  it (50 states). One fix is a 72 px minimap at 780x360 (gap 8).
- `hud.toast(text, seconds, kind)` infers a kind from the text for
  callers that pass none (police lines, "... +250" score lines, else
  info), because police.js and score.js are not U1 files.
- `hud.tick(dt)`, `hud.canHint()` and `hud.setObjective(on, angle, text)`
  are new; the stack timers run on UI time at 10 Hz, never in the
  simulation. The tutorial asks `canHint()` first and keeps its queue.
- Hint texts are one line each (about 36 characters fit the narrowest
  row); the tutorial hints were cut into short lines.
- All HUD text is white on a dark pill (`rgba(0, 0, 0, 0.55)` or
  darker), contrast at least 4.5 to 1.
- Left-handed mirrors the steering slot (with SIREN) and the button
  cluster; the minimap, speed, score, stack and pause stay where they
  are.

## Top center stack (0.5.0)

One box, 335 by 92 px at 915x412 and 300 by 92 at 780x360, centered, top
at 8 px. The one-line rule: every item is one line in one pill of fixed
height, nothing wraps (ellipsis), each row shows one item at a time,
rows never move, and the stack never passes y = 100.

- Status row (24 px): wanted stars in the center (150 px, only while
  wanted) and, to their right, the objective arrow and distance (only
  while an objective is tracked). The escape bar (150 by 4) is right
  under the stars.
- Message row 1 (28 px, y 40): police toast, else objective text, else
  the district banner. Higher replaces lower at once; a lower one waits
  at most 3 s and is then dropped (a banner never waits). No district
  banner while wanted. Old class names `.rw-toasts`, `.rw-toast` and
  `.rw-title` (the banner) still exist for the screenshot scripts.
- Message row 2 (28 px, y 72): tutorial hint, else score toast or any
  other toast. While a hint shows, score toasts are dropped and other
  toasts wait (one, the newest). No hint starts while wanted.
- Callers use `hud.toast(text, seconds, kind)` with kind `'police'`,
  `'objective'`, `'district'`, `'hint'`, `'score'` or `'info'`; nobody
  places their own text in the top center.

## Out of the view (0.10.1)

The owner: "OSD kills the display". The road ahead stays clear:
- Turn by turn is one compact pill in the top center stack's second row
  (y 40, 28 high): arrow icon, distance, street ("200 ft · SW 1st Ave";
  "Turn right · SW 1st Ave" at the turn; "U-turn · S Miami Ave"). While it
  shows, row 1's message (police, objective, district) uses row 2 and
  row 2's own waits. It never reaches the middle half of the screen.
- It shows only for a goal the player chose or accepted: a destination
  set on the map, a running activity or mission. A merely tracked
  adventure shows the small distance pill only (a map destination now
  comes before it), and the Phone check never shows turn by turn. A route
  that asks for a U-turn is searched again every second while the car
  drives on; the pill asks for the U-turn only after 3 s of the route still
  wanting one (`UTURN_WAIT_S`, `src/systems/objective.js`).
- The street name is a small label under the minimap (11 px text, 16
  high; hidden while the minimap is grown). Settings, Game, "Street names"
  switches it (on by default; `settings.streetLabel`). The "next: cross
  street" text is gone.
- Short screens (300 px high or less: Chrome's bars showing, 748x285 and
  690x280): pedals and FIRE are 56 high, EXIT, HAND and the LOCK rect sit
  above them, MORE above EXIT with the fan in two rows of 48 px cells left
  of it, and BOOST (with the GARAGE and TALK offers) moves to a fourth column
  beside the LOCK rect, 48 wide, clear of the keep-out rect down to 690 wide.
  The stack narrows to end 8 px left of the fan (`min(300px, 100vw - 464px)`),
  the stars move to its left end, the objective distance merges into the turn
  pill, the score is 24 high and the combo line and the Full ammo panel are
  dropped, the prompt strip is 190 by 20 (it ends at 90 percent of the height)
  and the steering slot is 120 (wheel 116, arrow pads 56, stick 112, SIREN 8 px
  beside it). Left-handed, MORE and its fan stay at the top right (the top left
  holds the minimap and speed), and in a service vehicle SWAP waits (its cell
  above SIREN would be under that fan). Below 780 wide the score pill is 120
  wide.
- Left-handed (every size) the cell under the minimap is BOOST's, so the
  street label sits under the speed readout (no wider than it, below the
  boost and health meters); in Full, where the fan stays open there, it is
  not shown.
- The Phone check's bottom bar owns the bottom edge while it runs (the
  prompt strip waits); the touch controls are hidden then, as before.
- What was removed from the always-on display (Minimal): the two-line turn
  strip in the middle of the view, the bottom center street line and its
  "next:" cross street, turn by turn for adventures and during the Phone
  check, the U-turn nag, and on short screens the combo line, the ammo
  panel and the separate objective distance. Kept, each for a reason:
  minimap (where am I), speed with the craft health bar, the boost meter
  (only where BOOST shows), score and pause (top right), the street label
  (small, switchable), and the controls of the mode.

## Inside a shop (2026-12-07)

While the player is inside a walk-in place (systems/interiors.js) the UI
root carries `rw-inshop` (ui/shop.js `createShopHud`, `SHOP_HUD_HIDES`).
Hidden: FIRE (both), LOCK, SWAP (both), RUN, RELOAD, the "more" fan and
its items, unslotted extras, the flag (mark) and photo buttons, the
minimap with its clock and health (`.rw-tl`), the objective cell, the GPS
pill, the street label, speed, boost, radio caption, combat panel,
wanted and combo. Kept: the move stick, ENTER, pause, the points (top
right), the toast stack and the prompt strip (larger: 360 x 38 px, 18 px
text, gold edge). Added: an EXIT door button (48 px, top left, leaves
through the door at once) with the shop's name beside it, and a tag hung
over the counter in the world ("Counter: choose a car"; at the counter it
turns gold and reads the ENTER line). ENTER is lit only at the counter
and pulses there (lit without the pulse when reduced motion is asked for). The tag is held
on screen near the edge it would leave by, below the top bar. No button
cap or slot of the street HUD changed.

## HUD size (0.49.0)

Setting: Pause, Settings, Display, HUD size (`settings.hudSize`: `'small'`,
`'medium'` (the default since 0.50.1), `'large'`; `src/core/hudsize.js`), applied by
`touch.setHudSize`. Owner, 2026-12-11: the buttons, overlays and text took
over the screen on a small phone.

- Large is the layout below, unchanged: every rectangle in this file and in
  docs/REVAMP.md 6.5 is the Large layout, and `scripts/ui-test.mjs` checks
  it there (`UI_HUD_SIZE=small` runs it smaller).
- Small and Medium zoom each placed piece (CSS `zoom`, styles.js "HUD
  size"): the controls by k (0.75, 0.87), the HUD pills (minimap, speed,
  score, top center stack, prompt strip, SKIP, photo camera) by t (0.86,
  0.93). A zoom scales a piece's size and its offset from its anchored edge
  together, so the layout keeps its shape; the safe-area insets are divided
  back out. Button labels never draw under 8.5 px.
- At Small and Medium HAND and the drive-by SWAP fold into the More fan
  (`fold: true` on their actions); the fan grows to 4 columns by 2 rows.
- The pedals keep a larger hit box than their face (`.rw-pedal::before`).
- The steering wheel's drag reads rotation about the Large wheel center at
  every size, so the tuned feel (`src/ui/wheel.js`) does not change; only
  the drawing shrinks.
- A top message row that repeats the prompt strip (`repeatsStrip`,
  hud.js) is hidden: the stage line used to show at the top and the bottom.
- `scripts/hud-size-shots.mjs` measures the painted share of the screen
  (`--audit` also lists each control's face and hit box and each text's drawn size).
  568x320 in the A1 parking stage: 40.9 percent at Large, 32.1 at Medium, 30.0 at Small.

### Sizing rules (0.50.1)

Owner, 2026-12-11: the 0.49.0 Small was "a little overkill", some buttons and
text too small. Sizes in CSS px, which on an Android phone are about 1 dp.

- Touch targets: Material asks for 48 by 48 dp, Apple for 44 by 44 pt; the
  visible face may be smaller than the target. Every control keeps a hit box
  of 48 px or more at every size (`MIN_TARGET_PX`); the margin past the face is
  4 px at Medium, 5 px at Small. Faces never draw under 40 px.
- Medium (k 0.9, t 0.95, w 0.94): 48 cells draw 43 (hit 50), the pedals 50 by
  65 at 568x320 (hit 58 by 79), 58 by 65 at 844x390.
- Small (k 0.84, t 0.94, w 0.9): 48 cells draw 40 (hit 49).
- Text: button labels and counts on buttons never draw under 10 px
  (`MIN_LABEL_PX`, bold caps); street name, distance left, mph, combo and clock
  never under 11 px (`MIN_TEXT_PX`, Material's smallest label size). Fan cell
  labels set with no letter spacing so RESPAWN and RELOAD fit a 40 px face.
- A save from 0.49.0 to 0.50.0 on Small (the old default) moves to Medium once
  (`settings.hudSizeV` 2); a size picked later is kept.

## HUD modes

Setting: Pause, Settings, Display, HUD (`settings.hud`: `'minimal'`
default, or `'full'`), applied by `touch.setHudMode`, `hud.setHudMode`
and `combatHud.setHudMode`.

Minimal (default):
- Primary, always on screen: steering, foot or flight stick, GAS and
  BRAKE (THRUST, UP, DOWN), HAND (car), BOOST (car, boat, plane, heli),
  FIRE, LOCK (on foot), ENTER or EXIT, pause; SIREN in a car with a
  siren, EXTRA in a service vehicle. Idle they draw at 85% size and 70% opacity and grow to
  full within 120 ms under a finger. Only the inner `.rw-face` scales;
  the hit box never shrinks.
- Secondary, folded behind the round MORE button (`aria-expanded`):
  VIEW, HORN, RELOAD, MAP, RADIO, RESPAWN as the mode needs, and SIREN
  in a police helicopter, plane or tank only; at most 6 per mode. (SWAP
  and RUN are primaries with their own slots.) A tap opens a fan of 3 columns by 2 rows to
  the left of MORE; 160 ms ease, none under `prefers-reduced-motion`.
  It folds 4 s after the last use, right after using one, or on a touch
  elsewhere. A held fan button (RUN, RELOAD) keeps it open until release.
- Reload chip on foot, only when the magazine is low or empty.
- Mini-map 84 px (76 on short screens); tap grows it to 170 (140), it
  shrinks after 5 s. No clock. District name: a one-line banner in
  message row 1 for 3 s. Score, combo and heat fade to 35% after 4 s
  unchanged.

Full: the fan stays open (no MORE button), ammo panel, clock, bigger
text.

## Steering styles

Four styles, all kept: wheel, buttons, tilt, slider. The maths
(`wheelCurve`, `steerTravel`, `rawFromTravel` in `src/core/input.js`)
and the acceptance test for each style are in docs/REVAMP.md 6.3. The
sensitivity setting changes how far the thumb or phone must move for
full lock; it never changes the curve.

0.10.1 (owner round 3, "still impossible to steer"): touch steering that
a thumb can use.
- The steering zone is the whole left 40 percent of the screen below the
  minimap (from y 100; right 40 percent when left-handed). A thumb may start
  anywhere in it; the drawn wheel, bar or arrow pads only show it.
- Wheel: a RELATIVE drag (`createDragSteer` in `src/ui/wheel.js`). Touching
  down never steers. Each move adds the larger of its horizontal travel
  (55 px is full input at sensitivity 1, divided by the sensitivity 0.5 to
  1.5) and its rotation about the drawn wheel's center (60 degrees is full,
  counted only outside 40 px of the center). Rotation only counts when it
  turns the same way as the travel, or when the move is mostly up or down,
  so a thumb below the center that slides right steers right. The sum is
  clamped at full input, so turning back answers at once. The drawn wheel
  turns with the input (100 degrees at full) and springs back on release.
- Slider: also relative: where the thumb lands is the center, 90 px of
  travel from there is full input; the knob shows the value.
- Buttons: the two arrow pads ramp as before; a thumb anywhere else in the
  zone steers by its side of the slot center and may slide across.
- Every control ends its finger on a pointerup or pointercancel seen
  anywhere in the document (capture phase), so nothing stays held.
- Bugs found in 0.10.0 with real two-finger touches
  (`node scripts/touch-test.mjs`): the wheel read the thumb's angle about
  the center, so a thumb below the center sliding right steered left; a
  drag across the center flipped the angle by 180 degrees (a jump to the
  other full lock); a drag sideways at 3 o'clock gave nothing, then jumped;
  inside 16 px of the center nothing moved; 110 degrees of rotation was
  full lock, so a thumb far from the wheel barely steered; the zone began
  at 35 percent of the height (dead space under the minimap); the slider
  was absolute (a touch at the bar's end was full lock at once); the
  buttons style ignored the zone. A second finger (GAS, BRAKE, FIRE, the
  look area, a third finger in the zone) never stole the steering finger,
  and touchcancel already cleared everything.
- `scripts/touch-test.mjs` (a gate step) holds GAS with one finger and
  steers with another in all four styles (tilt falls back to the wheel in
  headless Chromium), BRAKE plus steer, FIRE plus steer, a look drag and a
  third finger beside the steering, a finger past the screen edge,
  touchcancel, left-handed, the sensitivity range and SWAP while driving, at
  748x360, 748x285 and 915x412. It fails on any lost, stolen, reversed,
  jumping or stuck steer.

## Layout slots

CSS custom properties `--x` (from the thumb-side edge) and `--y` (from the
bottom) place each control; left-handed swaps the edge and sets
`--dir: -1`. Fan items get `--c` and `--r` from `layoutActions()`.
A primary with `slot: 'name'` takes the fixed position `.rw-slot-name`
from styles.js (the armed-craft arc, src/ui/armsctl.js; docs/ARMS.md
section 8). Arc slots stay in the bottom 220 px and within 352 px of the
thumb edge and must not cover EXIT, MORE or BOOST. Other fixed slots:
`boost` (the cell above MORE), `siren` (beside the steering slot from
0.5.0) and `extra` (the LOCK rect, car mode, service vehicles).

## Armed craft and explosives

Mode `tank` joins foot car boat plane heli. Minimal shows at most 6
buttons at once, except the armed-aircraft arc (GUN, MSL, BOMB, LOCK: up
to 9 with pedals, EXIT, more and pause) and DETONATE (+1, pulsing) while
the player owns placed charges. VIEW stays in the fan, and so does SIREN
in a police helicopter, plane or tank; in a car SIREN is a primary. With
thrown weapons FIRE aims on hold (arc preview) and throws on release;
lifting the finger over the more button or SWAP cancels.

## View button and ring

Tap VIEW: back to the view you were on before this one, so a tap goes back
and forth between your last two views (`chase.swapView`; with none before,
Chase and the first-person view). It was a seven-step cycle in a car.
Hold VIEW (about 250 ms, the weapon wheel's time) to open a ring of all the
camera views of the craft now (seven in a car, three elsewhere). Drag to a
slice and lift to pick it; the middle spells the name out, the view on now
has an outline. Inside 24 px of the center or past 128 px the lift changes
nothing. It is the weapon wheel's ring (`.rw-ww`, plus `.rw-vw` for its
wider slices), so one restyle covers both. `touch.setViewPicker({ names,
current, pick })` is its source; `game.js` hands it `chase.viewNames`,
`chase.getView` and `chase.pickView`, and saves the pick (`settings.carView`,
`settings.firstPerson`). The first two taps of a session say "Hold VIEW for
all views" in the toast.

Where (D's place, 2026-12-23): in a car or boat VIEW stands under the photo
button, in an arc with the photo and glitch-mark buttons, about 40 px above
the drawn wheel. It was the rect above HORN, right beside the wheel, where a
thumb coming back to the wheel landed on it. While the ring is open the
photo button, the mark button and the radio line hide (`.rw-vw-on`).
Where that spot is taken VIEW goes elsewhere: left-handed, and on screens up
to 380 px tall, it sits on the pedal side beside MORE, a row above HAND, and
the fan opens one column further out (`--c0` in `styles.js`); left-handed on
such a small screen it keeps the old rect above HORN. On foot, in aircraft
and the tank it stays in the fan. Tests: `test/viewpick.test.js`.

## Weapon wheel

0.10.1: SWAP works while driving (car and boat). It takes the LOCK rect,
the free cell above the drive-by FIRE (docs/REVAMP.md 6.12 "CONTROLS"); in
a service vehicle EXTRA keeps that rect and SWAP sits 8 px above SIREN. Its
wheel holds only the drive-by weapons (`WEAPONS[id].driveBy`: the pistol
and the SMG), a tap switches to the next one, and the pick sets the gun the
drive-by fires (`arms.lastGun`, `pickWeapon` in `src/ui/combathud.js`) with
the same `weaponSwitch` event, so the name toasts. The weapon on foot is
kept.

Hold SWAP (about 250 ms) to open a ring of the seven weapons around the
button; tapping SWAP under 250 ms still cycles. While the same finger stays
down, dragging highlights the slice nearest the drag angle (slice 0 is up,
clockwise) and shows its name in the middle; lifting picks it
(`game.combat.pickWeapon`, the same `weaponSwitch` event as a tap, so the
name toasts). Inside 24 px of the center or past 128 px the lift changes
nothing. The ring (216 px) is clamped on screen and slid clear of FIRE and
pause. A throw being aimed is canceled when the wheel opens. `releaseAll`
(blur, hidden, mode change, pause) closes it without a change. Maths in
`src/ui/wheel.js`, tests in `test/wheel.test.js`, check with
`node scripts/wheel-shots.mjs`. The slices carry aria-labels and the ring is
aria-hidden while closed. Left-handed layouts mirror automatically.

## Adding a control

```js
const h = game.touch.registerAction({
  id: 'grenade', label: 'Throw grenade',   // aria-label
  icon: 'fire',                            // built-in name or '<path d=".."/>'
  text: 'NADE',                            // short caption
  group: 'secondary',                      // or 'primary' (default 'secondary')
  modes: ['foot'],                         // foot car boat plane heli tank; default all
  slot: 'gun',                             // optional fixed slot (primary only): an arc slot, 'boost', 'siren', 'extra'
  press() {}, release() {},                // or input: 'inputButtonName'
  visible: () => true,                     // optional, polled every step
  pointer: { down(e) {}, move(e) {}, up(e) {} }, // optional finger path (SWAP wheel)
});
h.remove();
```

`scripts/ui-test.mjs` runs against the built game (0.4.0): no overlaps, gaps of
at least 8 px, a 48 px floor, nothing permanent in the keep-out rect, in
every mode at 915x412 and 780x360, left inset 0 and 40 px, fan open and
closed, Minimal and Full, right and left handed. From 0.5.0 it also runs
HG-1 to HG-5 of docs/REVAMP.md 6.12: BOOST, the meter, SIREN and EXTRA
in place, GARAGE never over pause, and the top center stack with every
item forced on at once.
