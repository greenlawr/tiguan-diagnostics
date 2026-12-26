import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseWhatPlatform, mergeWhatPlatform } from '../sync-worker/info.js';
import { alertDue, alertMessage, cleanAlerts } from '../sync-worker/trainalert.js';

// Shape of a What Platform? service row (Dec 2026).
const row = (id, hhmm, dest, op, plat, status) => `<li class="relative cursor-pointer rounded-lg border"><a rel="nofollow" class="block w-full touch-manipulation" id="${id}" href="/service/${id}?origin=EUS&amp;runDate=2027-01-04"><div class="flex items-center"><div class="min-w-16"><p class="font-mono text-base">${hhmm}</p></div><div class="duration text-left"><p class="text-sm font-medium">${dest}</p><p class="text-xs text-neutral-400">${op}</p></div><div class="ml-auto"><span aria-hidden="true">${plat}</span><span class="sr-only">Platform <!-- -->${plat}<!-- -->, <!-- -->${status}</span></div></div></a></li>`;
const legend = '<li class="flex items-center gap-2"><div></div><p class="text-xs text-neutral-500">Planned</p></li>';

test('reads What Platform? rows', () => {
  const html = `<ul>${legend}${row('W1', '1724', 'Tring', 'London Northwestern Railway', '9', 'confirmed')}${row('W2', '1746', 'Milton Keynes Central', 'London Northwestern Railway', '12', 'planned')}</ul>`;
  const r = parseWhatPlatform(html);
  assert.equal(r.length, 2);
  assert.deepEqual(r[0], { due: '17:24', to: 'Tring', operator: 'London Northwestern Railway', platform: '9', status: 'confirmed', id: 'W1' });
  assert.equal(r[1].status, 'planned');
});

test('merges What Platform? into the National Rail board by time', () => {
  const board = { services: [{ due: '17:24', platform: '' }, { due: '17:30', platform: '' }] };
  mergeWhatPlatform(board, [{ due: '17:24', platform: '9', status: 'confirmed' }]);
  assert.deepEqual(board.services[0].wp, { platform: '9', status: 'confirmed' });
  assert.equal(board.services[1].wp, undefined);
});

test('alerts are cleaned and fire in the right 5-minute slot', () => {
  const [a] = cleanAlerts([{ from: 'eus', to: 'bkm', time: '17:24', days: 'wk', lead: 15 }, { from: 'X', to: 'BKM', time: '25:00' }]);
  assert.deepEqual(a, { from: 'EUS', to: 'BKM', time: '17:24', days: 'wk', lead: 15 });
  // Monday 4 Jan 2027 (GMT): 17:09 is 15 minutes before.
  assert.equal(alertDue(a, new Date('2027-01-04T17:05:00Z')), false);
  assert.equal(alertDue(a, new Date('2027-01-04T17:10:00Z')), true);
  assert.equal(alertDue(a, new Date('2027-01-04T17:13:00Z')), true);
  assert.equal(alertDue(a, new Date('2027-01-04T17:14:00Z')), false);
  assert.equal(alertDue(a, new Date('2027-01-09T17:10:00Z')), false); // Saturday
  // Summer time: 17:10 BST is 16:10 UTC.
  assert.equal(alertDue(a, new Date('2027-07-05T16:10:00Z')), true);
});

test('alert text gives status and best platform', () => {
  const a = { from: 'EUS', to: 'BKM', time: '17:24', days: 'wk', lead: 15 };
  assert.match(alertMessage(a, { services: [{ due: '17:24', expected: 'On time', platform: '', wp: { platform: '9', status: 'confirmed' } }] }).body, /On time · Platform 9/);
  const c = alertMessage(a, { services: [{ due: '17:24', cancelled: true, reason: 'a signalling fault' }, { due: '17:46', platform: '12' }] });
  assert.match(c.title, /cancelled/);
  assert.match(c.body, /Next: 17:46 from platform 12/);
  assert.match(alertMessage(a, { services: [{ due: '17:24', late: true, expected: '17:38', likely: { platform: '8' } }] }).body, /Expected 17:38 · Likely platform 8/);
});
