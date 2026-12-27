import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextBinDate, binDays, careNext, foodPlan, nextBirthdayDate, giftTotals, weekDates, splitIngredients, shoppingFromMeals, mealLibrary, budgetStatus, wifiQrText, returnByDate, warrantyFrom, buildNudges } from '../js/extras.js';
import { cleanNudges, nudgeDue, londonISO } from '../sync-worker/nudges.js';

test('bins: weekly and fortnightly collections line up', () => {
  const bins = [{ name: 'Rubbish', every: 2, from: '2026-12-01' }, { name: 'Recycling', every: 2, from: '2026-12-08' }, { name: 'Food', every: 1, from: '2026-12-01' }];
  assert.equal(nextBinDate(bins[0], '2026-12-27'), '2026-12-29');
  assert.equal(nextBinDate(bins[1], '2026-12-27'), '2027-01-05');
  assert.equal(nextBinDate(bins[0], '2026-12-29'), '2026-12-29'); // collection day itself
  const days = binDays(bins, '2026-12-27', 2);
  assert.deepEqual(days.map((d) => [d.date, d.bins.map((b) => b.name)]), [['2026-12-29', ['Rubbish', 'Food']], ['2027-01-05', ['Recycling', 'Food']]]);
});

test('pets: care due dates and when the food runs out', () => {
  assert.equal(careNext({ task: 'Flea', everyDays: 30, last: '2026-12-10' }), '2027-01-09');
  assert.equal(careNext({ task: 'Flea', everyDays: 30 }), null);
  const f = foodPlan({ bagKg: 12, gramsPerDay: 400, opened: '2026-12-01', warnDays: 7 }, '2026-12-27');
  assert.deepEqual(f, { days: 30, runsOut: '2026-12-31', reorder: '2026-12-24', left: 4 });
});

test('birthdays: next date, age turning, 29 February, unknown year', () => {
  assert.deepEqual(nextBirthdayDate('1989-01-11', '2026-12-27'), { date: '2027-01-11', turning: 38, days: 15 });
  assert.equal(nextBirthdayDate('2000-02-29', '2027-01-01').date, '2027-02-28');
  assert.deepEqual(nextBirthdayDate('--12-27', '2026-12-27'), { date: '2026-12-27', turning: null, days: 0 });
  assert.deepEqual(giftTotals({ ideas: [{ text: 'Book', price: 12, bought: true }, { text: 'Scarf', price: 30 }] }), { ideas: 2, bought: 1, spent: 12 });
});

test('meals: week dates, ingredients to a shopping list, library', () => {
  assert.deepEqual(weekDates('2026-12-27'), ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27']);
  assert.equal(weekDates('2026-12-27', 1)[0], '2026-12-28');
  assert.deepEqual(splitIngredients('Mince, onions\n- spaghetti\nonions;  '), ['Mince', 'onions', 'spaghetti']);
  const meals = [{ title: 'Bolognese', date: '2026-12-28', ingredients: ['Mince', 'Onions', 'Spaghetti'] }, { title: 'Chilli', date: '2026-12-29', ingredients: ['mince', 'Kidney beans'] }, { title: 'Bolognese', date: '2027-01-04', ingredients: ['Mince', 'Onions', 'Spaghetti', 'Parmesan'] }];
  assert.deepEqual(shoppingFromMeals(meals.slice(0, 2)), [{ text: 'Mince', for: ['Bolognese', 'Chilli'] }, { text: 'Onions', for: ['Bolognese'] }, { text: 'Spaghetti', for: ['Bolognese'] }, { text: 'Kidney beans', for: ['Chilli'] }]);
  const lib = mealLibrary(meals);
  assert.equal(lib[0].title, 'Bolognese');
  assert.equal(lib[0].count, 2);
  assert.ok(lib[0].ingredients.includes('Parmesan'));
});

test('budgets: this month against targets', () => {
  const bills = [{ name: 'Netflix', category: 'Streaming', payments: [] }, { name: 'Disney+', category: 'Streaming', payments: [] }, { name: 'Octopus', category: 'Energy & water', payments: [{ date: '2027-01-10', amount: 160 }] }];
  const month = { items: [{ name: 'Netflix', amount: 12.99 }, { name: 'Disney+', amount: 149.9 }, { name: 'Octopus', amount: 150 }] };
  const s = budgetStatus({ Streaming: 30, 'Energy & water': 200 }, month, bills, '2027-01-15');
  assert.equal(s.rows[0].category, 'Streaming');
  assert.equal(s.rows[0].over, true);
  assert.equal(s.rows[0].diff, 132.89);
  const ew = s.rows.find((r) => r.category === 'Energy & water');
  assert.equal(ew.expected, 160); // the real payment beats the forecast
  assert.equal(ew.over, false);
  assert.equal(s.overBy, 132.89);
});

test('Wi-Fi QR text escapes special characters', () => {
  assert.equal(wifiQrText({ ssid: 'Green Guest', password: 'a;b:c"d\\e' }), 'WIFI:T:WPA;S:Green Guest;P:a\\;b\\:c\\"d\\\\e;;');
  assert.equal(wifiQrText({ ssid: 'Open', password: '' }), 'WIFI:T:nopass;S:Open;;');
  assert.equal(wifiQrText({ ssid: 'H', password: 'p', hidden: true }), 'WIFI:T:WPA;S:H;P:p;H:true;;');
});

test('receipts: return-by and warranty dates', () => {
  assert.equal(returnByDate('2026-12-27', 30), '2027-01-26');
  assert.equal(warrantyFrom('2024-02-29', 1), '2025-02-28');
  assert.equal(warrantyFrom('2026-12-27', 2), '2028-12-27');
});

test('nudges: built on the phone with no names, and the server only keeps valid ones', () => {
  const n = buildNudges({
    bins: [{ name: 'Rubbish', every: 2, from: '2026-12-29' }],
    pets: [{ care: [{ task: 'Flea', everyDays: 30, last: '2026-12-10' }], food: { bagKg: 12, gramsPerDay: 400, opened: '2026-12-01', warnDays: 7 } }],
    people: [{ name: 'Mum', date: '--01-20' }],
    receipts: [{ returnBy: '2027-01-05' }],
    meals: { remind: true, planned: new Set(['2026-12-28']) },
  }, '2026-12-27', 14);
  assert.ok(n.every((x) => Object.keys(x).join() === 'at,kind'));
  assert.deepEqual(n.filter((x) => x.kind === 'bins').map((x) => x.at), ['2026-12-28T19:00']); // the next one (eve of 12 Jan) is past the 14-day window
  assert.ok(n.some((x) => x.kind === 'petfood' && x.at === '2026-12-27T10:00')); // reorder date already passed → today
  assert.ok(n.some((x) => x.kind === 'pet' && x.at === '2027-01-09T09:00'));
  assert.ok(n.some((x) => x.kind === 'birthday' && x.at === '2027-01-06T10:00'));
  assert.ok(n.some((x) => x.kind === 'returnby' && x.at === '2027-01-02T10:00'));
  assert.deepEqual(n.filter((x) => x.kind === 'meals').map((x) => x.at), ['2027-01-03T17:00', '2027-01-10T17:00']); // 27 Dec skipped: next week planned
  const now = new Date('2026-12-27T12:00:00Z');
  const clean = cleanNudges([...n, { at: '2026-12-26T10:00', kind: 'bins' }, { at: 'x', kind: 'bins' }, { at: '2027-01-01T10:00', kind: 'steal-data' }, n[0]], now);
  assert.equal(clean.length, n.length);
});

test('nudges fire in their London 5-minute slot, in winter and summer', () => {
  assert.equal(londonISO(new Date('2027-07-01T18:00:00Z')), '2027-07-01T19:00');
  assert.equal(nudgeDue({ at: '2026-12-28T19:00' }, new Date('2026-12-28T19:00:00Z')), true);
  assert.equal(nudgeDue({ at: '2026-12-28T19:00' }, new Date('2026-12-28T19:04:00Z')), true);
  assert.equal(nudgeDue({ at: '2026-12-28T19:00' }, new Date('2026-12-28T19:05:00Z')), false);
  assert.equal(nudgeDue({ at: '2027-07-01T19:00' }, new Date('2027-07-01T18:02:00Z')), true); // BST
});
