# Cloud saves (Google Play Games saved games)

State (2026-12-22): built and tested with a pretend Google Play, compiled into
the Android app, and switched off: `android/native/playgames.properties` has no
project id. Never run against the real service (that needs Play Console).
Players see nothing of it until the id is set. The web version never has it.

## Rules
- Optional. Off until the player turns it on (Settings, Game, Cloud save, or
  Restore save on the title of a phone with no saved place). Play Games does not start
  before that. The game never waits for it and plays the same without it.
- A snapshot is the whole save: progress (points, purchases, fuel, ammo, the
  rewarded video record, settings, garage), explore record, hidden spots. It
  is loaded whole or not at all. Nothing is merged field by field.
- Never in a snapshot: the testing profile, purchases (`ent.` keys), photos,
  developer flags. Picture quality stays with the phone.
- Newer is decided by lineage, not clocks: each snapshot lists the ids it was
  built on. A descendant wins without a question. If both sides hold play the
  other lacks, the player picks. The save that a load replaces is kept as a
  backup that can be brought back.
- Writes are compare-and-swap: the app writes only while the cloud holds
  exactly what the game last read.
- A cloud save from a newer game version, or one that cannot be read, is never
  replaced on its own.
- Erasing progress or a full reset turns cloud saves off on that phone and
  leaves the cloud save. Deleting the cloud save keeps the progress on every
  phone and turns the others off at their next start.
- Another Google account turns it off until the player turns it on again.
- Work happens behind the title, on pause and when the app is left, never
  while driving. A restore reloads the page; it waits while a rewarded video
  is open (`game.adLedger.pending`).

## Files
| File | What |
| --- | --- |
| `src/core/cloudsave.js` | snapshot format, decision, restore, backup (pure) |
| `src/systems/cloudsave.js` | when to sync, the native provider |
| `src/ui/cloudsync.js` | the Cloud save screen |
| `android/.../PlayGamesSavesPlugin.java`, `SaveTags.java` | carries text to and from Play Games |
| `test/cloudsave.test.js` | two phones against a pretend cloud |
| `scripts/cloud-check.mjs` | the same in the built game, with pictures |
| `.github/workflows/android-build.yml` | compiles the app, checks the merged manifest |

Any new progress must live inside the progress save, the explore record or the
spots record, or it will not travel.

One choice differs from Google's advice, which is to start Play Games with
the app every time. Doing so shows Google's welcome banner in the first
seconds and signs in players who never asked, against the launch plan
(opt-in, no registration). To change it: call `start()` always in the plugin's `load()`.

## Turning it on
In Play Console (owner):
1. Grow users, Play Games Services, Setup and management, Configuration: create the
   project for Palmjacked ("my game doesn't use Google APIs" is right).
2. Same page, Edit properties: turn Saved Games on, save. Google says it can
   take up to 24 hours.
3. Credentials: set up the consent screen, then add an Android credential for
   `com.ssi18.palmjacked` with the App signing key SHA-1 from Test and
   release, Setup, App signing. A second one with the debug SHA-1 is needed for debug builds.
4. Testers: add the Google accounts that will test.
5. Give the project id (digits, shown on the Configuration page, public).
6. Before public release: publish the Play Games Services settings.

In the repository, in the same release (a test fails until the first two are done):
1. `PROJECT_ID=` in `android/native/playgames.properties`.
2. `public/privacy.html` and the About text (`src/ui/title.js`), with this wording:
   "Cloud saves are optional and off until you turn them on. In the Android app
   you can keep your progress in your own Google Play Games account. Google
   then stores your game progress and handles your Google Play Games profile
   under its own privacy policy. We do not receive it. You can delete the cloud
   save in Settings, Game, Cloud save, or in your Google Play Games profile."
   Also correct "no accounts or sign-in", "no network requests" and "on this phone only".
3. `docs/STORE.md`, Data safety: no longer "No". Google's Play Games page lists saved
   game progress, gamer identity, analytics and diagnostics, sent encrypted, deletable by
   the user. Check the live form when filling it in.

Then test on two phones: turn on, reinstall and restore, play apart offline,
pick a save, delete, change account. Only this shows the real service works.
Sources: developer.android.com/games/pgs (android/saved-games,
android/android-signin, console/setup, console/enable-features, data-collection).
