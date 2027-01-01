# Come-back reminders

D 2027-01-01: "We have the points and daily rewards but no way off the app
notifying the user to come back." Picks: ship in the first public release,
ask after the first gift, stop after 30 quiet days. Research and plan:
https://claude.ai/artifact/X2ri9CpthhWS9pC1r22Vqo

## What a player gets

- Android app only. A web page cannot leave a note for the time it is closed
  without a push server, and the game has none.
- Off until the player turns them on: a "Remind me tomorrow" button on the
  gift screen once a first gift was taken, or the "Gift reminders" switch in
  Settings, Game. Android's own question appears only after that tap, never at
  launch and never over play. A no is final for the offer; the switch stays.
- At most one a day, between 9 AM and 8:30 PM local time, at the hour the
  player plays most (learned on the phone; 6:30 PM until three sessions).
- On days 1, 3, 7, 14 and 30 after the last session, then silence. A player
  who played today hears nothing today.
- Each names a real reward: the ladder's next gift and its points, the day's
  first Daily Three, the weekly special, a new season, a season paint in
  reach. Tapping opens that screen once play runs.
- Two Android categories: "Daily gift and Daily Three", "Specials and seasons".
- The testing profile gets none.

## Rules that do not bend

- No loss or pressure wording ("lose", "last chance", "expires", "hurry",
  exclamation marks): `test/reminders.test.js` bans it. Nothing is lost by
  staying away, so nothing may say so.
- No advertising in a reminder and no mention of videos (Google Play: ads
  only inside the app, never through a system notification).
- No exact alarms: the manifest takes the plugin's SCHEDULE_EXACT_ALARM and
  WAKE_LOCK out, every reminder is sent with `isExactNotification: false`,
  and the Android build check fails if an exact alarm permission appears.
- Never schedule without the permission (the plugin would show Android's
  question by itself): `sync()` checks first.
- No server, no account, nothing collected. Four counts (offered, granted,
  scheduled, opened) stay in the save for the tester's report.

## Where

- `src/core/reminders.js`: the rules, pure (`planReminders`).
- `src/systems/reminders.js`: the Android bridge (`nativeReminders`) and the
  system (`game.reminders`); works the set out again at start, on leaving and
  when a gift is taken.
- `src/ui/giftscreen.js` (offer), `src/ui/menu.js` (switch).
- `android/`: `@capacitor/local-notifications` 8.3.2 (pinned), manifest,
  `res/drawable/ic_stat_palm.xml`, `capacitor.config.json` (icon).
- Proof: `test/reminders.test.js`; Play Lab core suite (none before opt-in,
  five after, alarms held, no exact alarm permission, one shown, none after
  off); Android build check (permissions in the merged manifest).

## Not proven by the lab

Delivery under a real phone's battery saver, and the look of the reminder in
the shade. One check on D's phone with an internal test build.
