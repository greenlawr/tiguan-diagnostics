// Recurring bills: what each regular payment actually cost, what it tends to
// be, and what the next twelve months will cost — including the lumpy yearly
// ones (insurance, car tax) that catch people out.
//
// A bill: { name, category, amount, freq, next (YYYY-MM-DD), payments: [{date, amount}] }

export const FREQS = {
  weekly: { label: 'Weekly', perYear: 52 },
  monthly: { label: 'Monthly', perYear: 12 },
  quarterly: { label: 'Every 3 months', perYear: 4 },
  annual: { label: 'Yearly', perYear: 1 },
  tenmonthly: { label: '10 monthly instalments (Apr–Jan)', perYear: 10 },
};
export const CATEGORIES = ['Home', 'Energy & water', 'Phone & internet', 'Insurance', 'Tax', 'Car', 'Subscriptions', 'Childcare & school', 'Health & fitness', 'Other'];

const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const money2 = (x) => Math.round(x * 100) / 100;

/** The bill's next date after one payment period. */
export function stepDate(iso, freq) {
  const d = parse(iso);
  if (freq === 'weekly') { d.setUTCDate(d.getUTCDate() + 7); return toISO(d); }
  const months = freq === 'quarterly' ? 3 : freq === 'annual' ? 12 : 1;
  const day = d.getUTCDate();
  let y = d.getUTCFullYear(), m = d.getUTCMonth() + months;
  y += Math.floor(m / 12); m %= 12;
  // Council tax style: ten instalments April to January, nothing in February or March.
  if (freq === 'tenmonthly' && (m === 1 || m === 2)) { m = 3; }
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return `${y}-${pad(m + 1)}-${pad(Math.min(day, dim))}`;
}

/** Next due date on or after `today`, rolling the stored date forward. */
export function nextDueDate(bill, today) {
  if (!bill.next || !FREQS[bill.freq]) return null;
  let d = bill.next;
  for (let i = 0; d < today && i < 600; i++) d = stepDate(d, bill.freq);
  return d;
}

/** What the payments say: last, typical, range, last-12-months total and trend. */
export function billStats(bill, today) {
  const pays = (bill.payments || []).filter((p) => p && p.date && Number(p.amount) > 0).sort((a, b) => (a.date < b.date ? -1 : 1));
  if (!pays.length) return { count: 0 };
  const yearAgo = toISO(new Date(parse(today).getTime() - 365 * 86400000));
  const recent = pays.filter((p) => p.date > yearAgo);
  const amounts = pays.map((p) => Number(p.amount));
  const lastN = amounts.slice(-6);
  const avg = lastN.reduce((a, b) => a + b, 0) / lastN.length;
  let trend = null;
  if (amounts.length >= 2) {
    const half = Math.min(3, Math.floor(amounts.length / 2));
    const newer = amounts.slice(-half), older = amounts.slice(-half * 2, -half);
    const a = newer.reduce((x, y) => x + y, 0) / newer.length, b = older.reduce((x, y) => x + y, 0) / older.length;
    if (b > 0) trend = Math.round(((a - b) / b) * 100);
  }
  return {
    count: pays.length,
    last: pays[pays.length - 1],
    avg: money2(avg),
    min: Math.min(...amounts),
    max: Math.max(...amounts),
    last12: money2(recent.reduce((s, p) => s + Number(p.amount), 0)),
    trend,
  };
}

/** The amount to plan with: the latest payment if there is one (prices change), else the expected amount. */
export function planAmount(bill, today) {
  const s = billStats(bill, today);
  return Number(s.count ? s.last.amount : bill.amount) || 0;
}
export function yearlyCost(bill, today) { return money2(planAmount(bill, today) * (FREQS[bill.freq]?.perYear || 0)); }
export function monthlyCost(bill, today) { return money2(yearlyCost(bill, today) / 12); }

/** Every payment expected in the next `months` months, by calendar month: [{month:'2027-01', total, items:[{name, date, amount}]}]. */
export function forecastMonths(bills, today, months = 12) {
  const start = parse(today.slice(0, 7) + '-01');
  const out = [];
  for (let i = 0; i < months; i++) {
    const d = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + i, 1));
    out.push({ month: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}`, total: 0, items: [] });
  }
  const endMonth = out[out.length - 1].month;
  for (const b of bills) {
    const amount = planAmount(b, today);
    let d = nextDueDate(b, today);
    if (!d || !amount) continue;
    for (let i = 0; d && d.slice(0, 7) <= endMonth && i < 400; i++) {
      const slot = out.find((x) => x.month === d.slice(0, 7));
      if (slot) { slot.total = money2(slot.total + amount); slot.items.push({ name: b.name, date: d, amount }); }
      d = stepDate(d, b.freq);
    }
  }
  return out;
}

/** Bills due within `days` days, soonest first. */
export function dueSoon(bills, today, days = 30) {
  const end = toISO(new Date(parse(today).getTime() + days * 86400000));
  return bills.map((b) => ({ bill: b, date: nextDueDate(b, today), amount: planAmount(b, today) }))
    .filter((x) => x.date && x.date <= end).sort((a, b) => (a.date < b.date ? -1 : 1));
}

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
/**
 * Everything that goes out regularly, without counting anything twice: recurring
 * bills first, then subscriptions / bills & suppliers / insurance policies that
 * aren't already listed as a recurring bill (matched by name).
 */
export function combinedOutgoings(bills, { subs = [], utils = [], policies = [] } = {}, today) {
  const rows = bills.map((b) => ({ name: b.name, category: b.category || 'Other', monthly: monthlyCost(b, today), yearly: yearlyCost(b, today), source: 'recurring' }));
  const have = new Set(bills.map((b) => norm(b.name)));
  const extra = (name, category, monthly, source) => {
    const k = norm(name);
    if (!monthly || !k || [...have].some((h) => h && (h.includes(k) || k.includes(h)))) return;
    have.add(k);
    rows.push({ name, category, monthly: money2(monthly), yearly: money2(monthly * 12), source });
  };
  for (const s of subs) extra(s.name, 'Subscriptions', s.cycle === 'yearly' ? (Number(s.cost) || 0) / 12 : s.cycle === 'weekly' ? (Number(s.cost) || 0) * 52 / 12 : Number(s.cost) || 0, 'subscriptions');
  for (const u of utils) extra([u.provider, u.type].filter(Boolean).join(' ') || u.type, u.type === 'Council tax' ? 'Tax' : 'Home', Number(u.cost) || 0, 'utilities');
  for (const p of policies) extra([p.insurer, p.kind || 'insurance'].filter(Boolean).join(' '), 'Insurance', (Number(p.premium) || 0) / 12, 'insurance');
  rows.sort((a, b) => b.monthly - a.monthly);
  const monthly = money2(rows.reduce((s, r) => s + r.monthly, 0));
  const byCat = {};
  for (const r of rows) byCat[r.category] = money2((byCat[r.category] || 0) + r.monthly);
  return { rows, monthly, yearly: money2(monthly * 12), byCat };
}

/** Tidy a frequency word from an import line. */
export function freqFrom(word) {
  const w = String(word || '').toLowerCase();
  if (/10|ten|instal/.test(w)) return 'tenmonthly';
  if (/week/.test(w)) return 'weekly';
  if (/quarter|3 ?month/.test(w)) return 'quarterly';
  if (/year|annual|yr/.test(w)) return 'annual';
  return 'monthly';
}
