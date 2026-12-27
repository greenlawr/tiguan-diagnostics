import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stepDate, nextDueDate, billStats, forecastMonths, yearlyCost, monthlyCost, dueSoon, combinedOutgoings, freqFrom } from '../js/recurring.js';
import { parseImport } from '../js/import.js';

test('stepDate handles month ends, quarters, years and council-tax instalments', () => {
  assert.equal(stepDate('2027-01-31', 'monthly'), '2027-02-28');
  assert.equal(stepDate('2026-12-15', 'quarterly'), '2027-03-15');
  assert.equal(stepDate('2027-01-10', 'annual'), '2028-01-10');
  assert.equal(stepDate('2027-01-01', 'tenmonthly'), '2027-04-01'); // Feb & Mar skipped
  assert.equal(stepDate('2027-04-01', 'tenmonthly'), '2027-05-01');
  assert.equal(stepDate('2026-12-27', 'weekly'), '2027-01-03');
});

test('nextDueDate rolls an old date forward', () => {
  assert.equal(nextDueDate({ next: '2026-10-26', freq: 'monthly' }, '2026-12-27'), '2027-01-26');
  assert.equal(nextDueDate({ next: '2027-01-10', freq: 'annual' }, '2026-12-27'), '2027-01-10');
  assert.equal(nextDueDate({ freq: 'monthly' }, '2026-12-27'), null);
});

test('billStats: typical amount, range, last year and trend', () => {
  const b = { amount: 11.99, payments: [
    { date: '2025-09-26', amount: 11.99 }, { date: '2025-10-26', amount: 11.99 }, { date: '2025-11-26', amount: 11.99 },
    { date: '2025-12-26', amount: 12.99 }, { date: '2026-01-26', amount: 12.99 }, { date: '2026-02-26', amount: 12.99 }] };
  const s = billStats(b, '2026-03-01');
  assert.equal(s.count, 6);
  assert.equal(s.last.amount, 12.99);
  assert.equal(s.min, 11.99);
  assert.equal(s.max, 12.99);
  assert.equal(s.trend, 8);
  assert.equal(s.last12, 74.94);
  // plans with the latest real price, not the old expected amount
  assert.equal(yearlyCost({ ...b, freq: 'monthly' }, '2026-03-01'), 155.88);
});

test('forecast puts yearly bills in their month and monthly bills in every month', () => {
  const bills = [
    { name: 'Spotify', amount: 12.99, freq: 'monthly', next: '2027-01-26' },
    { name: 'NordVPN', amount: 96.99, freq: 'annual', next: '2027-01-10' },
    { name: 'Car insurance', amount: 600, freq: 'annual', next: '2026-06-01' },
  ];
  const f = forecastMonths(bills, '2026-12-27', 12);
  assert.equal(f.length, 12);
  assert.equal(f[0].month, '2026-12');
  assert.equal(f[0].total, 0); // Spotify's December payment already gone
  assert.equal(f[1].total, 109.98);
  assert.equal(f[6].month, '2027-06');
  assert.equal(f[6].total, 612.99);
  assert.equal(f.reduce((a, m) => a + m.total, 0).toFixed(2), (12.99 * 11 + 96.99 + 600).toFixed(2));
  assert.equal(monthlyCost(bills[1], '2026-12-27'), 8.08);
});

test('dueSoon lists the next 30 days in order', () => {
  const d = dueSoon([{ name: 'A', amount: 1, freq: 'monthly', next: '2027-01-20' }, { name: 'B', amount: 2, freq: 'annual', next: '2027-01-02' }, { name: 'C', amount: 3, freq: 'annual', next: '2027-05-01' }], '2026-12-27', 30);
  assert.deepEqual(d.map((x) => x.bill.name), ['B', 'A']);
});

test('combinedOutgoings does not count a bill twice', () => {
  const c = combinedOutgoings([{ name: 'Spotify Premium', amount: 12.99, freq: 'monthly', category: 'Subscriptions' }],
    { subs: [{ name: 'Spotify', cost: 12.99, cycle: 'monthly' }, { name: 'Netflix', cost: 120, cycle: 'yearly' }], policies: [{ insurer: 'Admiral', kind: 'Car', premium: 600 }] }, '2026-12-27');
  assert.deepEqual(c.rows.map((r) => r.name).sort(), ['Admiral Car', 'Netflix', 'Spotify Premium']);
  assert.equal(c.monthly, 72.99);
  assert.equal(c.byCat.Insurance, 50);
});

test('import lines become recurring bills', () => {
  const r = parseImport('recurring: Council tax | Tax | £2,100.00 | 10 monthly instalments | 1/4/2027\nrecurring: NordVPN | Subscriptions | 96.99 | yearly | 10 Jan 2027');
  assert.equal(r.recurring.length, 2);
  assert.deepEqual(r.recurring[0], { name: 'Council tax', category: 'Tax', amount: 2100, freq: 'tenmonthly', next: '2027-04-01', notes: '' });
  assert.equal(r.recurring[1].freq, 'annual');
  assert.equal(freqFrom('quarterly'), 'quarterly');
});
