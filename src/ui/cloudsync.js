// The Cloud save screen (pause menu, Settings, Game) and its words. Only
// there when the app has cloud saves (systems/cloudsave.js); never in a browser.
const n = (v) => Number(v || 0).toLocaleString('en-US');

export const STATUS_TEXT = {
  idle: '',
  busy: 'Working...',
  synced: 'Up to date.',
  offline: 'No connection. Your progress is safe on this phone and is sent when you are back online.',
  signedout: 'Not signed in to Google Play Games. Your progress is safe on this phone.',
  failed: 'That did not work. Your progress is safe on this phone. Try again later.',
  ask: 'Two saves have different progress. Pick the one to go on with.',
  ready: 'A newer cloud save is ready.',
  newer: 'The cloud save is from a newer version of the game. Update the game to use it.',
  damaged: 'The cloud save cannot be read. You can replace it with the save on this phone.',
  deleted: 'The cloud save was deleted, so cloud saves are off. Your progress is safe on this phone.',
  other: 'A different Google account is signed in, so cloud saves are off. Turn them on to use this account.',
  off: 'This save cannot be sent from here.',
};
const NOTE_TEXT = {
  restored: 'Cloud save loaded.',
  failed: 'The cloud save could not be loaded (storage is full). Nothing changed, and cloud saves are off.',
  reset: 'Progress was erased on this phone, so cloud saves are off. The cloud save is still there.',
  erased: 'Cloud save deleted. Your progress is still on this phone.',
  deleted: STATUS_TEXT.deleted,
  other: STATUS_TEXT.other,
};

/** '12,300 points to spend, 45,000 lifetime, 3 cars bought, 12 medals, 50 miles driven' */
export function saveLine(s) {
  return `${n(s.points)} points to spend, ${n(s.score)} lifetime, ${n(s.cars)} ${s.cars === 1 ? 'car' : 'cars'} bought, ${n(s.medals)} ${s.medals === 1 ? 'medal' : 'medals'}, ${n(s.miles)} ${s.miles === 1 ? 'mile' : 'miles'} driven`;
}
export function statusLine(cloud) {
  if (cloud.status !== 'idle') return STATUS_TEXT[cloud.status] || '';
  return NOTE_TEXT[cloud.note] || '';
}
const dateText = (ms) => (ms > 0 ? new Date(ms).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : '');

export function registerCloudScreen(game) {
  const menu = game.menu, cloud = game.cloud;
  if (!menu || !menu.registerScreen || !cloud || !cloud.available || typeof document === 'undefined') return false;
  let live = null; // re-render only while this screen shows
  menu.registerScreen({ id: 'cloud', title: 'Cloud save', render(body, api) {
    live = api;
    const { h, button, confirmRow } = api;
    const add = (e) => body.appendChild(e);
    const act = (text, role, fn) => { const b = button(text, 'rw-menu-btn', fn, text); b.dataset.role = role; b.disabled = cloud.status === 'busy'; return b; };
    if (!cloud.on) {
      add(h('p', '', 'Keep your progress in your Google Play Games account and pick it up on another phone. The game stays fully playable without it.'));
    }
    const line = statusLine(cloud);
    const st = add(h('p', cloud.on ? '' : 'rw-menu-dim', line));
    st.dataset.role = 'cloud-status';
    st.setAttribute('role', 'status');
    if (!line) st.style.display = 'none';
    const list = cloud.choices;
    if (list) {
      for (const c of list) {
        const mine = c.id === 'local';
        const name = mine ? 'This phone' : 'Cloud save' + (c.device ? ' from ' + c.device : '');
        add(confirmRow(name, mine ? 'Yes, keep this phone' : 'Yes, load it', () => cloud.choose(c.id), {
          id: 'cloud-' + c.id, role: 'cloud-pick-' + c.id, button: mine ? 'Keep this one' : 'Load this one',
          text: name + (dateText(c.savedAt) ? ', ' + dateText(c.savedAt) : '') + ': ' + saveLine(c.sum) + '.' + (mine ? ' The cloud save is replaced.' : ' This phone\u2019s save is kept as a backup.'),
        }));
      }
    } else if (cloud.on) {
      if (dateText(cloud.savedAt)) add(h('p', 'rw-menu-dim', 'Last cloud save: ' + dateText(cloud.savedAt)));
      add(act('Sync now', 'cloud-sync', () => cloud.syncNow()));
      if (cloud.status === 'damaged') {
        add(confirmRow('Replace the cloud save', 'Yes, replace it', () => cloud.replaceDamaged(), { id: 'cloud-replace', role: 'cloud-replace', danger: true, text: 'Put this phone\u2019s save over the one that cannot be read.', button: 'Replace' }));
      }
    } else add(act('Turn on cloud saves', 'cloud-on', () => cloud.turnOn()));
    const b = cloud.backup;
    if (b && !list) {
      add(confirmRow('Backup', 'Yes, bring it back', () => cloud.useBackup(), { id: 'cloud-backup', role: 'cloud-backup', button: 'Bring back', text: 'The save this phone had before the last cloud save was loaded: ' + saveLine(b) + '.' }));
    }
    if (cloud.on && cloud.status !== 'busy') {
      add(confirmRow('Turn off', 'Yes, turn off', () => cloud.turnOff(), { id: 'cloud-off', role: 'cloud-off', text: 'Stop using cloud saves on this phone. The cloud save stays.' }));
      add(confirmRow('Delete cloud save', 'Yes, delete it', () => cloud.erase(), { id: 'cloud-erase', role: 'cloud-erase', danger: true, text: 'Delete the save in your Google account. The progress on this phone stays.' }));
    }
  } });
  if (game.events) game.events.on('cloud', () => { if (live && menu.isOpen() && menu.screen() === 'cloud') live.rerender(); });
  return true;
}
