// What the player did in this run, counted locally. Pure: no DOM, no storage,
// no network. It lives in memory for one run of the game and leaves the device
// only inside the report the player chooses to send (ui/feedback.js). Nothing
// here identifies anyone: counts and seconds of game time, nothing else.
//
// Director brief, first assignment 4 ("Measurement"): first drive, play time,
// controls, collisions, mission failures, replays and shares from what the
// game already knows, with no new SDK. What cannot be known here (whether a
// share was posted, day 1 and day 7 returns, installs) is not guessed.

// Events counted as they are, by name (core/events.js).
export const LOGGED = ['pause', 'fail', 'reward', 'vehicleImpact', 'vehicleCrash', 'replay', 'replaySaved', 'photoMode', 'checkpoint', 'bought', 'secret', 'stunt'];
const DRIVE_SPEED = 3; // m/s: the car is being driven, not nudged

export function createPlayLog(game) {
  const counts = {};
  for (const k of LOGGED) counts[k] = 0;
  const shares = {}; // 'clip share', 'photo save', ...: requests, never posts
  const log = { seconds: 0, driveSeconds: 0, footSeconds: 0, firstInputS: -1, firstDriveS: -1, counts, shares };
  const ev = game.events;
  if (ev && ev.on) {
    for (const k of LOGGED) ev.on(k, () => { counts[k]++; });
    ev.on('share', (kind, action) => {
      const key = String(kind || 'item').slice(0, 12) + ' ' + String(action || 'share').slice(0, 12);
      shares[key] = (shares[key] || 0) + 1;
    });
  }
  return {
    name: 'playlog',
    log,
    fixedUpdate(dt) {
      const p = game.player;
      if (!p) return;
      log.seconds += dt;
      const inp = game.input;
      if (log.firstInputS < 0 && inp && (inp.throttle > 0 || inp.brake > 0 || inp.steer !== 0)) log.firstInputS = log.seconds;
      const v = p.vehicle;
      if (v && p.mode !== 'foot') {
        const fast = (v.speed < 0 ? -v.speed : v.speed) > DRIVE_SPEED;
        if (fast) log.driveSeconds += dt;
        // A first drive is the player's own: input held and the car at speed.
        if (log.firstDriveS < 0 && fast && inp && inp.throttle > 0) log.firstDriveS = log.seconds;
      } else {
        log.footSeconds += dt;
      }
    },
    /** One block of text for the player's report. */
    text() {
      return formatPlayLog(log);
    },
  };
}

const s1 = (x) => (x < 0 ? 'not yet' : (Math.round(x * 10) / 10) + ' s');

export function formatPlayLog(log) {
  const c = log.counts;
  const named = LOGGED.filter((k) => c[k] > 0).map((k) => k + ' ' + c[k]);
  const sh = Object.keys(log.shares).sort().map((k) => k + ' ' + log.shares[k]);
  return [
    'This run (game time, counted on this device only)',
    `played ${Math.round(log.seconds)} s; driving ${Math.round(log.driveSeconds)} s; on foot ${Math.round(log.footSeconds)} s`,
    `first input ${s1(log.firstInputS)}; first drive ${s1(log.firstDriveS)} after play began`,
    'events: ' + (named.length ? named.join(', ') : 'none'),
    'share and save requests (a request is not a post): ' + (sh.length ? sh.join(', ') : 'none'),
  ].join('\n');
}
