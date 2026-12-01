# South Beach plan (2026-12-01, proposal, nothing started)

Owner direction: start with South Beach; make it feel like the video the
owner sent (a living street, walk-in places, a phone, first-person view);
no long dialogue, no adult content; money exists but is only earned in
play, never bought; Android phones under 4 years old of any size; later an
app, maybe iOS. Each item below is approved or refused by the owner.

## Assessment

What the video has that Rustwater lacks:
1. Modeled cars and people (smooth shapes, animation). Rustwater draws
   boxes built in code.
2. Street fronts with shops, signs, awnings, neon. Rustwater has plain
   boxes on real footprints.
3. Places to walk into with someone inside and something to choose.
4. A phone, a wallet, a radio strip: the frame that makes it feel like a
   game and not a tech demo.
5. One small area done fully, not a whole city done thinly.

What Rustwater has that the video may not: the real street map, a real
phone target with a measured frame budget, offline play, saves, police,
boats, aircraft, events, an Android wrapper (Capacitor 8), 1422 tests and
a gate. Unknown about the video: the hardware, what happens after 45
seconds, how much is hand-placed.

Hard limits that shape every item:
- Phone budget. Today: at most 210 draw calls and 295k triangles on an S24
  Ultra. A 2022 budget phone has about a quarter of that graphics power,
  so every item needs a Low tier that still runs at 30 frames a second.
- Download size. The game is 2.1 MB of code today. Models, textures and
  music add size; target under 40 MB installed for the slice.
- Offline. No video or web content inside the game (the video's in-game
  YouTube is out; an in-game phone with map, jobs, radio and camera is in).
- Original. Real street and landmark names are fine; no names, logos,
  characters or art from other games; real car brands are not used.

Estimates: tokens and hours come from what similar jobs cost in this
project (parked cars 0.44M, a region 0.50M, three landmarks 0.30M, police
0.29M, a review 0.10M, each gate 25 min). Earlier jobs ran up to 2 times
over my figure, so each row gives a range. Hours are machine time; one job
runs at a time.

## Items for approval

| # | Item | What you get | Tokens | Hours |
|---|------|--------------|--------|-------|
| A1 | South Beach slice | The default map becomes Ocean Dr, Collins Ave and Washington Ave from 5th to 17th St with Lummus Park and the beach. Other regions stay in the picker marked "preview". Every street in the slice is checked by hand-picked pictures: lanes, turn lanes, crossings, parking | 0.9 to 1.4M | 7 to 10 |
| A2 | Any Android phone | Three quality tiers picked automatically (Low, Normal, High), layout checked at five screen sizes from small to tall and folding, 30 fps floor proven on a slow-phone profile | 0.4 to 0.7M | 3 to 5 |
| A3 | "Seen in the game" gate | Every later item ships only after a scripted play in a real browser with a number and a picture (car audit, walk tests). Built once, used by all | 0.2 to 0.3M | 2 |
| B1 | Modeled cars | 8 to 10 real-looking cars (free CC0 model packs, no brands) replace the box cars for the player, traffic and police, with a Low tier | 0.6 to 1.0M | 5 to 8 |
| B2 | Modeled people | Player and pedestrians as animated figures (CC0 rigged models): walk, run, idle, sit, get in a car | 0.7 to 1.1M | 6 to 9 |
| B3 | Ocean Drive street fronts | Art Deco hotel faces, awnings, neon signs, cafe tables, shop windows for the slice, real hotel names where the map has them | 0.8 to 1.2M | 6 to 9 |
| B4 | Light and night | Sunset and neon night that read well on a phone, soft shadows on Normal and High | 0.3 to 0.5M | 3 to 4 |
| C1 | Pedestrians with sense | Wait at curbs, cross at crossings, sit, chat in pairs, run from danger, never stand in a lane (recovery step 5) | 0.4 to 0.6M | 3 to 5 |
| C2 | Traffic and siren | Cars keep lanes, stop at lights, pull over for a siren (recovery step 4) | 0.3 to 0.5M | 3 to 4 |
| C3 | Police finish | No cars left on sidewalks, first contact under 25 s, nobody stuck, officers reach a player on foot | 0.3 to 0.5M | 3 to 4 |
| D1 | First-person view | A view button: through the windshield in a car with a dashboard and hands, eye level on foot. Third person stays | 0.4 to 0.6M | 3 to 5 |
| D2 | Walk-in places | Three interiors you walk into through a door: a car showroom (pick a car and paint), a gear shop (weapons and armor), a clothing shop (outfits). One short greeting line each, a buy panel, no long talk | 1.0 to 1.5M | 8 to 12 |
| D3 | Wallet | Money earned from jobs, races and stunts, shown top right, saved. Prices on everything, set so normal play affords it. No real money, no ads, nothing bought outside the game | 0.2 to 0.3M | 2 |
| D4 | In-game phone | Pull out a phone: map, jobs list, radio, camera with photo save, settings. No web content | 0.4 to 0.6M | 4 to 5 |
| D5 | South Beach jobs | Six short jobs that pay: valet, delivery, taxi fare, street race, photo hunt, getaway. Each under 3 minutes | 0.5 to 0.8M | 4 to 6 |
| D6 | Radio music | Three stations of free-license music with a station strip. Adds download size | 0.2 to 0.4M | 2 to 3 |
| E1 | Android app build | The existing Capacitor wrapper produces an installable test app (APK) from each release, with icon, splash and offline start. Play Store listing stays a later step | 0.3 to 0.5M | 3 |
| R | Gates, reviews, fixes | One independent review and gate per release, plus fixes for what they find (about 15 percent of the work) | 1.0 to 1.5M | 10 |

All items: 8.9M to 13.5M tokens, about 75 to 105 machine hours, 5 to 8
days with the owner's phone checks between releases.

Recommended first batch (the smallest set that changes how it feels):
A3, A1, B1, C3, C2, D1: 2.9M to 4.5M tokens, about 3 days. Then B3, B2,
C1; then D2, D3, D4, D5; then A2, B4, D6, E1.
A2 moves first if phones other than the S24 Ultra must work from day one.

## Decisions for the owner

1. CC0 model packs for cars and people (B1, B2). Recommended: yes. Free
   for commercial use, no credit required, committed into the project so
   the game stays offline. Without them cars and people stay boxes.
2. Gear shop sells weapons (D2). The game already has weapons and
   sandbox violence by the owner's earlier rule. Recommended: yes, as a
   plain counter with no gore and no talk.
3. Other regions (A1). Recommended: keep them in the map picker marked
   "preview", no work on them until the slice is done.
4. Slow-phone floor (A2). Recommended: a 2022 budget phone class (4 GB
   memory, entry graphics chip) at 30 frames a second on Low.
5. Run cap. Recommended: approve batch by batch; first batch cap 4.5M.

## Working rules (from docs/RECOVERY.md, unchanged)

One item at a time. A number and a picture from the running game before
and after. "Still wrong" listed first in every release note. Nothing
ships unverified. The owner checks each release on the phone.

## Owner answers (2026-12-01)

Decisions 1 to 5: yes to all. Scope asked for costing: all of A, B, C and D; B1 widened to basic, luxury and sport cars that are almost recognizable (shapes that suggest a class of real car, no badges or names); D3 is points, not a wallet (the existing score buys things); E1 and R left out of the owner's total. Design by Fable; helpers of different models in parallel where files do not overlap. Not yet told to start.

## Go (2026-12-01)

Owner: "Go cap 14m, only spawn multiple if Fable sees fit, and yes to R. Time, travel and city blocks driven need to feel real." Approved: A1 A2 A3, B1 to B4, C1 to C3, D1 to D6 (D3 as points), R. Not approved: E1. New requirement added to the design: real block lengths, true speedometer, real travel times, a day clock that feels right. First step: Fable design in docs/DESIGN_SB.md, then builders in waves.

## Owner decision (2026-12-01): weapons and starting points

Weapons are locked until bought in the gear shop (D2). For now a new game starts with 1,000,000,000 points in the player's account (D3), so everything can be bought; the starting amount is one constant to lower later. Existing saves get the same balance once.

## Owner decision (2026-12-01): cars

The CC0 low-poly car pack (Quaternius) was built into the game for two cars and shown to the owner beside today's code-built sedan. It looked worse. Owner chose: drop the pack, keep the code-built cars and give them ten distinct basic, luxury and sport shapes. The pack work stays unmerged on branch worktree-agent-a06e559783df885b1 (its model pipeline may be reused for people, B2).
