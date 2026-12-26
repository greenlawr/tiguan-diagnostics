import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyPlatformHistory, londonDayType } from '../sync-worker/info.js';

const mon = (d) => new Date(`2027-01-${String(d).padStart(2, '0')}T08:00:00Z`); // 4, 11, 18 Jan 2027 are Mondays

test('day type follows London time', () => {
  assert.equal(londonDayType(new Date('2027-01-04T08:00:00Z')), 'wk');
  assert.equal(londonDayType(new Date('2027-01-09T08:00:00Z')), 'sat');
  assert.equal(londonDayType(new Date('2027-01-10T08:00:00Z')), 'sun');
});

test('learns platforms and forecasts the usual one', () => {
  const h = {};
  for (const [d, p] of [[4, '9'], [11, '9'], [18, '12']]) applyPlatformHistory(h, { services: [{ id: 'x' + d, due: '17:24', platform: p }] }, mon(d));
  const board = { services: [{ id: 'y', due: '17:24', platform: '' }, { id: 'z', due: '17:46', platform: '' }] };
  applyPlatformHistory(h, board, mon(25));
  assert.deepEqual(board.services[0].likely, { platform: '9', hits: 2, of: 3 });
  assert.equal(board.services[1].likely, undefined);
});

test('a platform change on the day counts once, as the final platform', () => {
  const h = {};
  applyPlatformHistory(h, { services: [{ id: 'a', due: '08:01', platform: '4' }] }, mon(4));
  assert.equal(applyPlatformHistory(h, { services: [{ id: 'a', due: '08:01', platform: '4' }] }, mon(4)), false);
  applyPlatformHistory(h, { services: [{ id: 'a', due: '08:01', platform: '5' }] }, mon(4));
  assert.deepEqual(h.slots['wk|08:01'], { 5: 1 });
});

test('weekends are kept apart from weekdays', () => {
  const h = {};
  applyPlatformHistory(h, { services: [{ id: 'a', due: '10:00', platform: '7' }] }, mon(4));
  const sat = { services: [{ id: 'b', due: '10:00', platform: '' }] };
  applyPlatformHistory(h, sat, new Date('2027-01-09T09:00:00Z'));
  assert.equal(sat.services[0].likely, undefined);
});
