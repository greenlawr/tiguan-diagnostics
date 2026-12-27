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

import { skipMonths, paymentsPerYear, savingsTips } from '../js/recurring.js';
test('any monthly bill can skip chosen months (council tax style)', () => {
  const ct = { name: 'Council tax', amount: 200, freq: 'monthly', skip: [2, 3], next: '2027-01-01' };
  assert.deepEqual(skipMonths(ct), [2, 3]);
  assert.equal(paymentsPerYear(ct), 10);
  assert.equal(yearlyCost(ct, '2026-12-27'), 2000);
  const f = forecastMonths([ct], '2026-12-27', 12);
  assert.deepEqual(f.map((m) => m.total), [0, 200, 0, 0, 200, 200, 200, 200, 200, 200, 200, 200]);
  // a stored date in a skipped month moves to the next paid month
  assert.equal(nextDueDate({ ...ct, next: '2027-02-15' }, '2027-01-20'), '2027-04-15');
  assert.equal(stepDate('2027-01-31', 'monthly', [2, 3]), '2027-04-30');
});

test('savings tips: streaming overlap, insurance renewals, deals ending, price rises', () => {
  const today = '2026-12-27';
  const bills = [
    { id: 1, kind: 'video', name: 'Netflix', amount: 12.99, freq: 'monthly', next: '2027-01-05' },
    { id: 2, kind: 'video', name: 'Disney+', amount: 149.9, freq: 'annual', next: '2027-02-20' },
    { id: 3, kind: 'video', name: 'NOW', amount: 9.99, freq: 'monthly', next: '2027-01-09' },
    { id: 4, kind: 'music', name: 'Spotify', amount: 12.99, freq: 'monthly', next: '2027-01-26' },
    { id: 5, kind: 'music', name: 'Apple Music', amount: 10.99, freq: 'monthly', next: '2027-01-02' },
    { id: 6, kind: 'carins', name: 'Car insurance', provider: 'Admiral', amount: 640, freq: 'annual', next: '2027-01-20' },
    { id: 7, kind: 'mortgage', name: 'Mortgage', amount: 1400, freq: 'monthly', next: '2027-01-01', endDate: '2026-06-01' },
    { id: 8, kind: 'energy', name: 'Octopus', amount: 150, freq: 'monthly', next: '2027-01-10', payments: [{ date: '2026-10-10', amount: 120 }, { date: '2026-11-10', amount: 120 }, { date: '2026-12-10', amount: 150 }] },
  ];
  const { tips, streamYear } = savingsTips(bills, today);
  const ids = tips.map((t) => t.id);
  assert.ok(ids.includes('rotate') && ids.includes('music') && ids.includes('annual'));
  assert.ok(ids.includes('ins-6') && ids.includes('end-7') && ids.includes('rise-8') && ids.includes('dates'));
  assert.equal(tips[0].level, 'urgent');
  assert.equal(streamYear, Math.round((12.99 * 12 + 149.9 + 9.99 * 12 + 12.99 * 12 + 10.99 * 12) * 100) / 100);
  // rotating keeps the two dearest (Netflix £155.88, Disney+ £149.90) and halves NOW
  assert.equal(tips.find((t) => t.id === 'rotate').saving, 59.94);
  // nothing to say about a tidy set of bills
  assert.equal(savingsTips([{ kind: 'water', name: 'Affinity', amount: 40, freq: 'monthly', next: '2027-01-05' }], today).tips.length, 0);
});
