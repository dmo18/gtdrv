import test from 'node:test';
import assert from 'node:assert/strict';
import { menuPic, MENU_PICS } from '../src/ui/menupics.js';

test('every everyday pause menu entry has a full color picture', () => {
  for (const id of ['jobs', 'daily', 'adventures', 'records', 'stores', 'weapons', 'customize', 'garages', 'gift', 'fuel', 'stats', 'respawn', 'bonus', 'ammo']) {
    assert.ok(MENU_PICS.includes(id), id);
    const svg = menuPic(id);
    assert.match(svg, /^<svg class="rw-pic" viewBox="0 0 48 48" aria-hidden="true">/);
    assert.ok((svg.match(/fill="#/g) || []).length >= 3, id + ' uses several colors');
    assert.ok(!/NaN|undefined|<script/i.test(svg), id);
  }
});

test('an unknown entry has no picture, so the menu keeps its line icon', () => {
  assert.equal(menuPic('nope'), '');
  assert.equal(menuPic('constructor'), '');
});
