// The chase report (fun loop, personal records): from the first star to
// the end of a chase it keeps the time, the most stars, the top speed and
// the police cars wiped out. At the end (lost them, or busted) it gives a
// short report line and notes the records: the longest getaway (a chase
// that ended with the player losing them) and the most police cars wiped
// out in one chase. Pure: no DOM, no three.js, nothing allocated per step.

export const REPORT_MIN_S = 10; // a chase shorter than this gets no report
export const MAX_CHASE_S = 1e6;

export function createChaseLog() {
  return { on: false, t: 0, top: 0, mph: 0, wipes: 0, runs: 0 };
}

/** One fixed step: stars now (0 = no chase), the player's speed in m/s. */
export function stepChase(log, dt, stars, speed) {
  if (!(stars > 0)) return;
  if (!log.on) {
    log.on = true;
    log.t = 0;
    log.top = 0;
    log.mph = 0;
    log.wipes = 0;
    log.runs = 0;
  }
  log.t = Math.min(MAX_CHASE_S, log.t + dt);
  if (stars > log.top) log.top = stars;
  const mph = (speed || 0) * 2.23694;
  if (mph > log.mph) log.mph = mph;
}

/** A roadblock run through at speed during the chase. */
export function noteRun(log) {
  if (log.on) log.runs++;
}

/** A police car wiped out by the player during the chase. */
export function noteWipe(log) {
  if (log.on) log.wipes++;
}

const SUM = { how: '', seconds: 0, top: 0, mph: 0, wipes: 0, runs: 0 };
/**
 * The chase is over: 'escaped' or 'busted'. Returns the summary (a shared
 * object, read it at once) or null when there was no chase. Resets the log.
 */
export function endChase(log, how) {
  if (!log.on) return null;
  log.on = false;
  SUM.how = how;
  SUM.seconds = Math.round(log.t * 10) / 10;
  SUM.top = log.top;
  SUM.mph = Math.round(log.mph);
  SUM.wipes = log.wipes;
  SUM.runs = log.runs;
  return SUM;
}

/** "1:42" from seconds. */
export const clockText = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');

const STAR = '★';
/** The report line shown at the end, or '' for a short chase. */
export function reportLine(sum) {
  if (!sum || sum.seconds < REPORT_MIN_S) return '';
  const head = (sum.how === 'escaped' ? 'Getaway ' : 'Chase ') + clockText(sum.seconds) + '  ' + STAR.repeat(Math.max(1, Math.min(5, sum.top)));
  const bits = [head, 'top ' + sum.mph + ' mph'];
  if (sum.wipes > 0) bits.push(sum.wipes + (sum.wipes === 1 ? ' cop' : ' cops') + ' wiped out');
  if (sum.runs > 0) bits.push(sum.runs + (sum.runs === 1 ? ' roadblock' : ' roadblocks') + ' run');
  return bits.join('  ·  ');
}

/**
 * Notes the records in the loop record (core/records.js loopOf): the
 * longest getaway (escapes only) and the most police cars wiped out in one
 * chase. Returns the record line ('' when no record fell).
 */
export function noteChaseRecords(loop, sum) {
  if (!loop || !sum || sum.seconds < REPORT_MIN_S) return '';
  const lines = [];
  if (sum.how === 'escaped' && sum.seconds > (loop.getaway || 0)) {
    const first = !(loop.getaway > 0);
    loop.getaway = Math.min(MAX_CHASE_S, sum.seconds);
    if (!first) lines.push('longest getaway');
  }
  if (sum.wipes > (loop.chaseWipes || 0)) {
    const first = !(loop.chaseWipes > 0);
    loop.chaseWipes = Math.min(9999, sum.wipes);
    if (!first || sum.wipes >= 2) lines.push('most cops wiped out');
  }
  return lines.length ? 'New record: ' + lines.join(', ') + '!' : '';
}
