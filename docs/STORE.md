# Google Play store paperwork for Palmjacked

Everything here is ready to copy into Play Console. Items in [SQUARE BRACKETS]
are for the owner to fill in. Policies change, so check each answer against
the live form before you submit.

Technical facts used below:
- Package name: `com.ssi18.palmjacked` (permanent once uploaded, see docs/PLAY.md).
- Built with `targetSdk` 36 (Android 16) and `compileSdk` 36. Google Play
  requires new apps and updates to target the newest Android release within
  about a year of its launch, and API 36 is the level that applies from the
  second half of 2026. Re-check the target API requirement page in Play
  Console help before every upload.
- Permissions: notifications only (POST_NOTIFICATIONS, plus RECEIVE_BOOT_COMPLETED so
  reminders survive a restart), for the come-back reminders a player turns on in the game
  (docs/REMINDERS.md). Android asks only after the player taps the offer. No INTERNET
  permission and no exact alarm permission (checked in the merged manifest, see
  docs/ANDROID.md). Reminders are made on the phone: nothing is collected or sent.
- The game is bundled inside the app and runs offline.
- Launch scope (docs/SOUTH_BEACH_LAUNCH.md 1, 2026-12): South Beach is the
  only player-facing map. The other Miami regions and the classic island stay
  in the source for later expansion but are hidden from menus and travel, so
  no listing text, screenshot or video may show or promise them.
- Before upload, recheck "NO ADS, NO PURCHASES" below against the rewarded
  video plan (owner monetization rule, Dec 2026): it must change in the same
  release that turns rewarded ads on, together with the Data Safety form.
- Cloud saves are built but off. The release that turns them on must change the
  Data safety answers and the privacy page (docs/CLOUD_SAVES.md, Turning it on).

## Listing text

**App name (30 characters max):** Palmjacked: Miami Open World

**Short description (80 characters max):**
Drive, sail and fly in South Beach, Miami. Stunts, chases, races. Offline play.

**Full description (4000 characters max):**

```
Palmjacked is an open-world sandbox set in South Beach, Miami, built for
phones. Climb into a car, take a boat out along the beach, fly a seaplane or a
helicopter, or roll a tank down Collins Avenue. There is no story to follow and nothing to buy.
Go where you like and chase your own best runs.

SOUTH BEACH
- Ocean Drive, Collins and Washington Avenues, from 5th to 17th Street, built
  from real map data.
- Real streets and places, with traffic, parked cars, the beach, Lummus Park,
  a pier and a helipad.

DRIVE, SAIL, FLY, FIGHT
- Cars, trucks and service vehicles, speedboats, planes, helicopters and a
  tank.
- Get out and fight on foot with a set of weapons and explosives. Take on the
  police, or try to lose them.
- Day, dusk, night, rain and fog.

THE FLOW METER
- Near misses, clean passes, drifts, jumps, smashes and takedowns fill the
  Flow meter and raise your multiplier. Stop to bank your run, or crash and
  lose it. Risk against reward, all the time.

STREET EVENTS AND RECORDS
- Street event gates across South Beach: speed traps, near-miss runs, jumps,
  rush drops, police escapes and wrecking sprees. Drive through a gate and the
  event starts at once, with a quick retry.
- Earn bronze, silver and gold medals and keep your best scores in Records.
- Daily Three: three fresh challenges a day from the date on your phone, each
  with a twist such as rain or a different vehicle. No streak is ever lost.

MAKE IT YOURS
- Free paint, finishes, wheels, window tint and decals for every vehicle.
- Four ways to steer: wheel, buttons, tilt or slider, and three steering feels:
  Standard, Relaxed or Sharp. Left-handed layout and adjustable sensitivity.

BUILT FOR PHONES
- Landscape touch controls designed for a phone held in both hands.
- Plays fully offline. No account, no sign-in, no network needed.
- Your progress saves automatically on your device.

NO ADS, NO PURCHASES, NO TRACKING
- No advertising, no in-app purchases, no analytics. The game collects nothing.

CONTENT
Action for teens and up: stylized shooting, explosions and car chases in a
low polygon world. Nobody dies. People and police get knocked out, see stars
and get back up or get carted off, and hits throw sparks. No blood, no sexual
content and no gambling. Vehicles can be wrecked and blown up.

The vehicles, characters, sounds and art were all made for this game. The Miami
map is built from OpenStreetMap data, (c) OpenStreetMap contributors, used
under the Open Database License (ODbL). Shops and signs are invented, and any
resemblance to real businesses is accidental.
```

**Keywords.** Play Console has no keyword field. Search is driven by the title,
short description and full description, so these phrases are worked into the
text above: open world, driving, sandbox, offline, helicopter, plane, boat, tank,
car, Miami, stunts, races, action. Do not add a list of keywords to the
description; Google treats that as keyword stuffing.

**Category:** Game, then Action. (Racing also fits, but most of the play is
open-world action, and picking the one that matches the main activity is the
honest choice.)

**Tags (up to five from the list Play Console offers):** Action, Open world,
Sandbox, Driving, Offline (pick whichever the list offers).

**Map credit (shown in the game on the title screen, in Settings and here; keep
the same words everywhere):**

```
Map data (c) OpenStreetMap contributors, ODbL
```

The full description ends with: "The Miami map is built from OpenStreetMap data,
(c) OpenStreetMap contributors, used under the Open Database License (ODbL)."
Street and place names are real; everything else is invented.

**Contact details (required):**
- Email: play.google.com@solutionssquad.com (owner: replace with a public contact email)
- Website: https://palmjacked.com/
- Privacy policy URL: https://palmjacked.com/privacy.html
  (this page is `public/privacy.html`; it goes live when the site is published.
  Put the real contact address inside it first.)

## Privacy policy text

This is the text of `public/privacy.html`, for pasting into any other place
that asks for it. The one thing the owner supplies is the contact address.
Today `public/privacy.html` carries its own bracket placeholder instead of
`play.google.com@solutionssquad.com`; whoever next edits `public/` should use the literal
`play.google.com@solutionssquad.com` there too so a single search finds both.

```
Palmjacked privacy policy
Last updated: [DATE OF PUBLISHING]

Short version. Palmjacked does not collect, send, sell or share any personal
information. The game works entirely on your device.

What the game stores on your device. Your progress, scores, medals, records,
daily streak, paint and wheel choices and settings (steering style, steering
feel, sound and display options) are saved in the local storage of the app or
browser on your device. This stays on your device. We never receive it and
cannot see it. Clearing the app data, or uninstalling the app, deletes it.

What the game does not do. It has no accounts or sign-in. It contains no
advertising and no analytics or tracking tools. It has no in-app purchases. It
does not use your location, camera, microphone, contacts, photos or files. It
makes no network requests while you play. The only permission the Android app
asks for is notifications, and only if you turn on the optional reminders. It
works offline from the first launch.
It contains no code from advertising or social networks and sets no cookies.

Daily Three. The daily challenges use the date on your phone to pick the day's
events. The date is not sent anywhere.

Reminders (Android app). The Android app can show an optional reminder, for
example that a daily gift is ready. Reminders are off until you turn them on,
and you can turn them off again in Settings or in Android's notification
settings. They are scheduled on your phone from your own play times. No push
service is used and nothing is sent to us or anyone else.

Web version hosting. If you play the web version, the website host
(Cloudways behind Cloudflare for palmjacked.com, GitHub Pages for the test
site) delivers the files and, like any web host, may keep ordinary server logs
such as your IP address. We do not receive or use those logs. Each host's own
privacy statement applies to that hosting.

Map data. The map is built from OpenStreetMap data, (c) OpenStreetMap
contributors, used under the Open Database License (ODbL). It is bundled with
the game; nothing is fetched while you play.

Children. Palmjacked contains stylized action violence with no blood and is meant
for players 13 and over. It is not directed at children under 13, and we do not
knowingly collect information from anyone.

Changes. If this policy ever changes, the new version will be posted on this
page with a new date.

Contact. Questions about this policy: play.google.com@solutionssquad.com
```

## Graphics (in `store/`)

| Play field | File | Size |
| --- | --- | --- |
| App icon | `store/icon-512.png` | 512 x 512 |
| Feature graphic | `store/feature-graphic-1024x500.png` | 1024 x 500 |
| Phone screenshots (8) | `store/screenshot-1.png` to `screenshot-8.png`, or the same names in `store/captioned/` | 1920 x 1080, landscape |

Play accepts screenshots from 320 to 3840 pixels on a side with the long side
at most twice the short side, so 16:9 landscape is valid. For tablet slots you
may reuse the same screenshots, or leave those slots empty.

### Screenshots (8 shots, 1920 x 1080, landscape, HUD visible)

All eight show South Beach, the only launch region, and only things a player
can do there today. Two sets of the same moments: `store/screenshot-N.png` is
the game alone, `store/captioned/screenshot-N.png` has a brand caption bar on
top (brand kit: Outfit ExtraBold, yellow on deep purple). The captioned
set is the default for the listing (D can still switch to the plain set).

| # | Scene id | Caption | Cars up close |
| --- | --- | --- | --- |
| 1 | `police-chase` | Outrun the police | vesper, police |
| 2 | `helicopter` | Fly over South Beach | heli |
| 3 | `stunt-jump` | Hit the stunt ramps | solstice |
| 4 | `ocean-drive` | Cruise Ocean Drive | baywood-grand |
| 5 | `speedboat` | Take a boat out to sea | speedboat |
| 6 | `coral-motors` | Pick your next ride | crossover |
| 7 | `tuning` | Tune it your way | baywood-grand |
| 8 | `beach-on-foot` | Step out and explore | none |

**Retaking them.** One command, about 3 minutes for all eight:

```
node scripts/store-shots.mjs                      # all eight
node scripts/store-shots.mjs --cars crossover     # only the pictures with a rebuilt car
node scripts/store-shots.mjs --only police-chase,3
node scripts/store-shots.mjs --draft --out /tmp/x # quick look at half size
```

Or run the `Store screenshots` workflow by hand and commit its artifact. The
scenes are in `scripts/store-scenes.mjs`: each one loads the built game fresh,
plays to its moment (the police, traffic, ramp and shops are the game's own)
and fails if the moment does not come, the place is outside South Beach, a car
is still on its stand-in body or the page raises an error. The files are
checked for size, alpha, 8 MB and metadata. `store/screenshots.json` records
the version and commit each picture was taken from. The scenes use High
graphics, a save with some points, a held wanted level (picture 1) and craft
moved to where the picture is taken. Look at every new picture before it is
committed: no real brand, plate or personal data, and nothing calmer or more
violent than normal play. The script uploads nothing to Google Play.

## Content rating (IARC questionnaire)

Play Console, Policy, App content, Content rating. Choose the category
"Game". Answer honestly. The answers that describe Palmjacked:

| Question area | Answer |
| --- | --- |
| Violence | Yes. Stylized violence against human characters (realistic looking guns, explosions, being hit by vehicles and tanks, police chases and takedowns) in a low polygon 3D world. Characters are knocked out (they lie with dizzy stars, then get up or fade away), never shown dying. Violence against animals: no. |
| Blood and gore | No. Hits show sparks and stars only. |
| Sexual content or nudity | No |
| Profanity or crude humour | Answer for what is actually in the game (check the in-game text and shop signs). |
| Controlled substances (drugs, alcohol, tobacco) | No. (The one bar sign became a cafe for this answer.) |
| Gambling or simulated gambling | No |
| Fear or horror | No |
| User interaction | No chat, no user generated content, no sharing of location, no sharing of personal info |
| In-app purchases | No |
| Ads | No |
| Does the app let users buy digital goods | No |
| Unrestricted web access | No |

**Expected rating.** Target ESRB Teen (PEGI 12 and similar levels elsewhere):
stylized violence, realistic looking guns, no blood, nobody shown dying. PEGI
may still say 16 because the guns look real; the result comes from the
answers, and you should never answer down to get a lower rating. Wrong answers
can get the app removed.

## Target audience and content

- Target age groups: **13 to 15, 16 to 17, and 18 and over** (do not tick any group under 13, which would bring in the Families policy).
- Appeals to children: **No.** Not designed for children, no child-appealing
  art direction, so the Families policy does not apply.
- The Play Console "Teacher Approved" and Designed for Families programs: not applicable.

## Ads

Contains ads: **No.** The release app has no advertising SDK (a separate test
build does, never uploaded). What changes when ads go live: `docs/ADS.md`.

## App access

All functionality is available without login, special access or an account.
Select "All functionality is available without restrictions".

## Data safety form

Play Console, Policy, App content, Data safety. The app has no network
requests at runtime and no third party code that collects anything.

| Question | Answer |
| --- | --- |
| Does your app collect or share any of the required user data types? | **No** |
| Is all of the user data collected by your app encrypted in transit? | Not applicable, nothing is sent |
| Do you provide a way for users to request that their data be deleted? | Not applicable. Data stays on the device only and is deleted by clearing app data or uninstalling. |
| Data types (location, personal info, financial info, health, messages, photos, audio, files, calendar, contacts, app activity, web browsing, app info and performance, device or other IDs) | None collected, none shared |

What the app does keep: game progress, scores, medals, records, daily streak, paint and wheel choices and settings are saved on the
device in WebView local storage (`localStorage`). This data never leaves the
device, so under Google's definition it is not "collected". Declare nothing for
it, and mention it in the privacy policy (already done).

The Daily Three reads the phone's local date to pick the day's challenges. The date stays on the device, so nothing is declared for it.

The privacy policy URL is required even when you collect nothing.

## Other App content declarations

- Government apps: No. News app: No. COVID-19 app: No. Health features: No.
- Financial features: None. Advertising ID: the app does not use it (answer
  "No"). The only permission a player sees is notifications (optional reminders,
  docs/REMINDERS.md); it is not a sensitive permission and needs no declaration form.
- Does the app use sensitive permissions (SMS, call log, location in the
  background, all files access): No.

## Policies to check before you publish

1. **Violence.** Google's policy allows realistic violence in games when it is
   not gratuitous and when the rating reflects it. It does not allow depictions
   of real-world violence presented as fact, content that encourages real
   violence, or violence against real people. Palmjacked is fictional, in a
   stylized low polygon style, with no dismemberment. Describe it plainly in
   the listing (done above) and use the screenshots that show gameplay, not
   only the calmest scenes. Do not use screenshots that look more or less violent
   than the game really is.
2. **Metadata.** No misleading claims, no "best" or "number 1" claims, no
   emojis in the title, no keyword stuffing, no mentions of other apps or
   brands.
3. **Intellectual property and impersonation.** The listing and the game must
   use no real brands, logos, characters, vehicles, maps or music. See the
   statement below.
4. **Restricted content: gambling, real money, user generated content.** None
   in the game.
5. **Minimum functionality and stability.** Test on a real phone before
   release (see docs/PLAY.md). Crashes, blank screens and a game that does not
   start are the usual reasons for rejection.
6. **Target API level.** Must meet the current requirement (see top of this file).
7. **Developer account verification.** Personal accounts need identity
   verification and, for new personal accounts, a closed test. See docs/PLAY.md.
8. **Developer contact and address.** Play shows a contact email, and for
   some accounts a public address, on the listing. Use details you are happy to
   publish.

## Originality statement

All the content in Palmjacked is original work made for this project, with one
exception that is credited: the Miami street layout and place names come from
OpenStreetMap data, (c) OpenStreetMap contributors, used under the Open
Database License (ODbL), and the credit shows in the game and in the listing.
The classic island, the building models, signs and shop names, vehicles,
characters, weapons, user interface, icons, the feature graphic, the
screenshots and the audio were created for this game, either drawn in code or
generated procedurally at runtime or build time. The game does not use art,
audio, names, characters, other maps, logos or trademarks from any existing game,
film, brand or real organization, and no third party game assets were
copied. The only third party code is the open source three.js library (MIT
license) used for 3D rendering, bundled into the app. Names of shops and
signs in the game are invented, and any resemblance to real
businesses is accidental.
