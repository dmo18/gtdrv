// The chase report as a system (core/chasereport.js holds the rules): keeps
// a log of each police chase and, when it ends, shows how it went (time,
// most stars, top speed, cops wiped out, roadblocks run) a moment after the police's own
// line, plus any personal record it set (Records page). No DOM of its own:
// it speaks through the HUD's toast, so it runs in node tests too.
import { createChaseLog, stepChase, noteWipe, noteRun, endChase, reportLine, noteChaseRecords } from '../core/chasereport.js';
import { loopOf } from '../core/records.js';

export const REPORT_DELAY = 2.6; // s after the chase ends (the "You lost them!" toast shows first)
const RECORD_DELAY = 3.4; // s after the report

export function createChaseReport(game) {
  const log = createChaseLog();
  const ev = game.events;
  let wait = -1, line = '', recWait = -1, rec = '';
  const stats = { reports: [], records: [] };
  function finish(how) {
    const sum = endChase(log, how);
    if (!sum) return;
    line = reportLine(sum);
    if (!line) return;
    stats.reports.push(line);
    rec = game.progress ? noteChaseRecords(loopOf(game.progress), sum) : '';
    if (rec) stats.records.push(rec);
    wait = REPORT_DELAY;
    if (ev && ev.emit) {
      ev.emit('chaseReport', line);
      if (rec) ev.emit('progress');
    }
  }
  if (ev && ev.on) {
    ev.on('copWipe', () => noteWipe(log));
    ev.on('roadblockRun', () => noteRun(log));
    ev.on('policeEscaped', () => finish('escaped'));
    ev.on('hideout', () => finish('escaped'));
    ev.on('busted', () => finish('busted'));
    ev.on('progressReset', () => { endChase(log, ''); wait = recWait = -1; });
  }
  const toast = (text, s, kind) => { if (text && game.hud && game.hud.toast) game.hud.toast(text, s, kind); };
  const sys = {
    name: 'chasereport',
    log,
    stats,
    fixedUpdate(dt) {
      const pol = game.police;
      const stars = pol && Number.isFinite(pol.stars) ? pol.stars : 0;
      const p = game.player;
      const v = p && p.vehicle;
      const speed = v ? Math.abs(v.speed || 0) : p && p.walker ? Math.hypot(p.walker.vx || 0, p.walker.vz || 0) : 0;
      stepChase(log, dt, stars, speed);
      // Stars gone with no escape or arrest said (the police switched off,
      // a mission reset): no report.
      if (log.on && stars === 0 && !(pol && pol.enabled === false) && wait < 0) endChase(log, '');
      if (wait >= 0) {
        wait -= dt;
        if (wait < 0) {
          toast(line, 4, 'score');
          if (rec) recWait = RECORD_DELAY;
        }
      }
      if (recWait >= 0) {
        recWait -= dt;
        if (recWait < 0) toast(rec, 3, 'score');
      }
    },
  };
  game.chaseReport = sys;
  return sys;
}
