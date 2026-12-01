// What a person is doing (docs/DESIGN_SB.md 2.3). Logic sets `ped.act` to one
// of these; drawing maps it to a clip. Pure: no three.js, no DOM.

export const PED_ACTS = Object.freeze({
  walk: 'walk',
  run: 'run',
  idle: 'idle',
  wait: 'wait',
  sit: 'sit',
  chat: 'chat',
  flee: 'flee',
  down: 'down',
});

export const PED_ACT_LIST = Object.freeze(Object.keys(PED_ACTS));

/** True when `act` is one of the eight acts. */
export function isPedAct(act) {
  return Object.prototype.hasOwnProperty.call(PED_ACTS, act);
}
