# Optional rewarded videos

What exists, how to test it, and what must happen before a real ad is ever
shown. Rules and limits: `src/core/rewarded.js`, `docs/ECONOMY.md`.

## Status
- The game rules (limits, cooldowns, one-time claims, atomic grant) and the
  offers (fuel, ammo, doubled job points, car and look unlocks) are in the game.
- The Android connection exists in a **test build only**, with Google's
  sample video. The website, the default app and the release bundle carry no ad
  library, ad permission or ad id, and never show a video button.
- A **live mode** is built but has never run: `-PpalmjackedAds=live` refuses to
  build without the owner's `PALMJACKED_ADMOB_APP_ID` and
  `PALMJACKED_ADMOB_UNIT_ID`. No owner id is in the repository, and nothing
  uses it until D says yes.

## The stand-in player (D, 2026-12-30)
`src/ui/sampleads.js`: on the web test site and lab builds a labeled sample
panel ("Sample video (test)", 15 s countdown, close early for nothing) plays
wherever a real video would, so every offer can be tried without an ad
network. No network, no ad library. Never in the store build
(`PALMJACKED_STORE=1`), never where the app carries the real plugin, never in
the testing profile. Off with `?sampleads=0` or About, Sample videos.

## Videos at the moment of need (D, 2026-12-30)
Offered where the player wants something now, each optional and paid only on the earned result:
| Offer | Where | Placement, a day | File |
|---|---|---|---|
| Double it | the job result card | `double-reward`, 5 | `systems/jobs.js` doubleOffer |
| Save your run | a card after a wreck took 500 points or more | `save-run`, 5 | `systems/needoffers.js` |
| Free fill up | a card when the tank runs dry | `fuel-refill`, 6 | `systems/needoffers.js` |
| Call a lawyer | the Busted prompt | `lawyer`, 3 | `systems/police.js` callLawyer |
The game stands still under every video (`adctx.js watchPaused`; the Busted prompt already holds it). Cards never
show while wanted, in the testing profile, without a provider or past the day's limit. Rewards are spendable
points only; the lifetime score, records and medals stay what play earned.

## How it works
| Part | File |
|---|---|
| Rules, ledger, fake provider for tests | `src/core/rewarded.js` |
| Provider over the app's plugin | `src/core/nativeads.js` |
| Plugin (consent, load, show) | `android/native/app/src/adson/` (test and live) |
| Default build, no plugin | `android/native/app/src/adsoff/` |
| Device check on GitHub | `.github/workflows/ads-lab.yml`, `scripts/ads-lab/` |

- Nothing is asked of Google until the player taps a video button. Then:
  consent where the law requires it, load (a few seconds; given up after 30), play.
- Going back to driving while a video loads gives it up: no form or video can
  open over play (`tick()`, called from the fuel system's step).
- Only the SDK's earned-reward callback pays, once. Closed early, failed, offline
  or no consent: nothing given, nothing charged, nothing counted.
- Grants, counts and claims are written to `progress.ads` in one step, so one save
  holds all of them. The testing profile never sees or counts a video.
- Defaults chosen for players from 13: ads rated for teens at most, personalized ads
  off, location off, SDK crash reports off.
- SDK: Google Mobile Ads Next-Gen 1.7.0 (the older `play-services-ads` is in
  maintenance mode) and User Messaging Platform 4.0.0.

## Make the test app
In `android/`: `npm run sync`, then in `android/native`:
`./gradlew assembleDebug -PpalmjackedAds=test`. Every video says "Test Ad".
Test mode disables the release variant. Omit `-PpalmjackedAds=test` to build
the ad-free release bundle with `./gradlew bundleRelease`. Never upload the
test APK to a store.

## A Play test track bundle that cannot show a real ad (D, 2026-12-31)
D's household tests through the Play internal track, and tapping a real ad in
your own app can close the AdMob account. `./gradlew bundleRelease
-PpalmjackedAds=sample` makes a signed release bundle that plays Google's
sample ads only. It never reads `PALMJACKED_ADMOB_*`, the build fails if any
other id reaches it, and the app calls itself a test version under About. Use
it for every internal or closed test upload; `live` is for the public build
only. A sample bundle must never be promoted to production: it earns nothing.
Ads Lab proves the ids on every run. Second guard: D registers each household
phone under AdMob, Settings, Test devices.

## Before going live (all need D's explicit approval)
1. D: an AdMob account, the app registered there, one rewarded ad unit (all
   placements share it), and a consent message under Privacy and messaging (without one,
   players in Europe and the UK are never shown a video).
2. Decided (D, 2026-12-31, "ok, A"): ad content capped at Teen, personalized ads off
   for everyone, no age question. This is what the plugin already does
   (`RewardedAdsPlugin.java`), so nothing changes. Google's under age of consent
   setting switches personalized ads off on every request it covers and hides the
   consent form, so it cannot be combined with personalized ads unless the game
   asks a player's age; D chose not to ask.
3. Build with the two ids in the environment and `-PpalmjackedAds=live`
   (`./gradlew bundleRelease -PpalmjackedAds=live`). Register test phones in
   AdMob first: tapping live ads can close the account.
4. Publish `app-ads.txt` on the developer website named in the store listing.
5. In the same release, change every place that says "no ads":
   `public/privacy.html`, `docs/STORE.md` (listing, Ads: Yes, Data safety, Advertising ID: Yes,
   content rating answers) and the About text (its ads wording is in `src/ui/title.js`).
6. Recheck Google's current Data safety guidance for both SDKs, then run Ads Lab
   and one check on a real phone.

### Draft for the privacy policy (not published; have it checked before use)
> Palmjacked offers optional videos. If you choose to watch one, the ad is served by
> Google AdMob. Google then receives data from your device, such as its IP
> address, device identifiers including the advertising ID, how you interact with the ad,
> and diagnostic information, and uses it to deliver and measure ads and prevent fraud. If you never choose a video, the ad
> service is not contacted. Where the law requires it we ask for your choice
> first, and you can change it under About, Ad privacy choices.

### Draft Data safety answers (verify against Google's page on the day)
| Data type | Collected | Shared | Purpose |
|---|---|---|---|
| Approximate location (from the IP address) | Yes | Yes | Advertising, analytics, fraud prevention |
| App interactions | Yes | Yes | Advertising, analytics, fraud prevention |
| Diagnostics | Yes | Yes | Advertising, analytics, fraud prevention |
| Device or other IDs | Yes | Yes | Advertising, analytics, fraud prevention |
Encrypted in transit: yes. Optional: yes, only when the player asks for a video.

## The seven day gift (D 2026-12-30)

`core/gift.js`, `systems/gift.js`, `ui/giftscreen.js`. One gift per calendar day played, taken in the pause menu (Gift tile, You column): 300, 400, 500, 650, 800, 1,000, then 1,500 points and the Seven Day shirt (`outfit-sevenday`, grant only: never priced, never a video unlock, never a promo reward). A missed day pauses the ladder, it never starts over; after day seven it goes around again. One optional video (placement `daily-gift`, once a day, claim `gift-<day>`) adds the day's points again, only from the earned callback. Gifts are spendable points, never lifetime score. The testing profile gets none.

## The game's own ad board (D 2026-12-30)

Not paid advertising: `core/housead.js`, `systems/housesign.js`, `render/housesign.js`. One board on the roof edge of Coral Motors (beside the fin, two readable faces, one draw call, no collision needed) takes turns every 8 s of game time between the weekly special (`core/special.js`) and the waiting gift, and redraws only when its words change. Real ad network billboards wait until after launch (D agreed). `?day=yyyymmdd` (web test builds only) fixes the calendar day the gift, the special and the video limits read; the picture harness uses it so scenes do not change with the date.

## Four week seasons (D 2026-12-30)

`core/season.js`, `systems/season.js`, `ui/seasonscreen.js`. A free track every player walks by playing: it counts the lifetime score's growth since the season began (no new currency, nothing to buy, no videos) and pays spendable points at 5,000, 15,000, 30,000, 50,000, 80,000 and 120,000 points played (500 to 5,000); the last step hands over the season's car paint (`core/custom.js SEASON_PAINTS`, six in turn, look index after the brand paints, never sold). Steps pay themselves with a short note during play. A new season starts the count again; points and paints stay. The pause menu has one Rewards tile for the gift and the season (the hub keeps four rows). The testing profile has no season.
