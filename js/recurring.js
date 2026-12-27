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
export const CATEGORIES = ['Home', 'Energy & water', 'Phone & internet', 'Insurance', 'Tax', 'Car', 'Streaming', 'Subscriptions', 'Childcare & school', 'Health & fitness', 'Other'];

// Ready-made bill types: sensible defaults plus the extra details worth keeping for each.
// end = what the "ends" date means for this kind of bill (when the deal/contract runs out).
export const KINDS = {
  mortgage: { label: 'Mortgage', icon: '🏠', category: 'Home', freq: 'monthly', provider: 'Lender', end: 'Fixed rate ends', rate: true },
  energy: { label: 'Energy (gas & electric)', icon: '⚡', category: 'Energy & water', freq: 'monthly', provider: 'Supplier', end: 'Fixed tariff ends' },
  water: { label: 'Water', icon: '💧', category: 'Energy & water', freq: 'monthly', provider: 'Water company' },
  counciltax: { label: 'Council tax', icon: '🏛️', category: 'Tax', freq: 'monthly', provider: 'Council', skip: [2, 3] },
  houseins: { label: 'House insurance', icon: '🛡️', category: 'Insurance', freq: 'annual', provider: 'Insurer' },
  carins: { label: 'Car insurance', icon: '🚗', category: 'Insurance', freq: 'annual', provider: 'Insurer' },
  internet: { label: 'Internet / broadband', icon: '📶', category: 'Phone & internet', freq: 'monthly', provider: 'Provider', end: 'Contract ends' },
  mobile: { label: 'Mobile phone', icon: '📱', category: 'Phone & internet', freq: 'monthly', provider: 'Network', end: 'Contract ends' },
  video: { label: 'Video streaming', icon: '📺', category: 'Streaming', freq: 'monthly', services: ['Netflix', 'Disney+', 'Amazon Prime', 'Apple TV+', 'NOW', 'Paramount+', 'Discovery+', 'YouTube Premium', 'Sky', 'MUTV', 'TV Licence'] },
  music: { label: 'Music streaming', icon: '🎵', category: 'Streaming', freq: 'monthly', services: ['Spotify', 'Apple Music', 'YouTube Music', 'Amazon Music Unlimited', 'Tidal', 'Deezer', 'Audible'] },
  other: { label: 'Something else', icon: '🧾', category: 'Other', freq: 'monthly' },
};
export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** Months (1-12) in which nothing is paid. The old "10 instalments" frequency means Feb & Mar off. */
export function skipMonths(bill) {
  if (bill.freq === 'tenmonthly') return [2, 3];
  return bill.freq === 'monthly' && Array.isArray(bill.skip) ? bill.skip.filter((m) => m >= 1 && m <= 12) : [];
}
export function paymentsPerYear(bill) {
  if (bill.freq === 'tenmonthly') return 10;
  return Math.max(0, (FREQS[bill.freq]?.perYear || 0) - (bill.freq === 'monthly' ? Math.min(11, skipMonths(bill).length) : 0));
}

const pad = (n) => String(n).padStart(2, '0');
const toISO = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const money2 = (x) => Math.round(x * 100) / 100;

/** The bill's next date after one payment period, jumping over months with no payment. */
export function stepDate(iso, freq, skip = []) {
  if (skip.length && skip.length < 12 && (freq === 'monthly' || freq === 'tenmonthly')) {
    let d = stepDate(iso, 'monthly');
    for (let i = 0; i < 12 && skip.includes(+d.slice(5, 7)); i++) d = stepDate(d, 'monthly');
    // keep the original day of month where the month allows it
    const day = +iso.slice(8, 10), [y, m] = d.split('-').map(Number), dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return `${y}-${pad(m)}-${pad(Math.min(day, dim))}`;
  }
  if (freq === 'tenmonthly') return stepDate(iso, freq, [2, 3]);
  return stepOnce(iso, freq);
}
function stepOnce(iso, freq) {
  const d = parse(iso);
  if (freq === 'weekly') { d.setUTCDate(d.getUTCDate() + 7); return toISO(d); }
  const months = freq === 'quarterly' ? 3 : freq === 'annual' ? 12 : 1;
  const day = d.getUTCDate();
  let y = d.getUTCFullYear(), m = d.getUTCMonth() + months;
  y += Math.floor(m / 12); m %= 12;
  const dim = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return `${y}-${pad(m + 1)}-${pad(Math.min(day, dim))}`;
}

/** Next due date on or after `today`, rolling the stored date forward. */
export function nextDueDate(bill, today) {
  if (!bill.next || !FREQS[bill.freq]) return null;
  const skip = skipMonths(bill);
  let d = bill.next;
  if (skip.includes(+d.slice(5, 7))) d = stepDate(d, bill.freq, skip);
  for (let i = 0; d < today && i < 600; i++) d = stepDate(d, bill.freq, skip);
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
export function yearlyCost(bill, today) { return money2(planAmount(bill, today) * paymentsPerYear(bill)); }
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
      d = stepDate(d, b.freq, skipMonths(b));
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

const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const isKind = (b, k) => b.kind === k;
/**
 * Ideas for spending less, most valuable first. Each: {id, title, text, saving (£/yr, 0 if unknown), level}.
 * Conservative: only says what the data supports; savings are rough estimates and labelled as such.
 */
export function savingsTips(bills, today) {
  const tips = [];
  const yr = (b) => yearlyCost(b, today);
  const video = bills.filter((b) => isKind(b, 'video') && !/licen[cs]e/i.test(b.name || ''));
  const music = bills.filter((b) => isKind(b, 'music'));
  const streamYear = [...video, ...music].reduce((a, b) => a + yr(b), 0);
  if (video.length >= 3) {
    const sorted = [...video].sort((a, b) => yr(b) - yr(a));
    const keep = sorted.slice(0, 2), drop = sorted.slice(2);
    const saving = money2(drop.reduce((a, b) => a + yr(b), 0) / 2); // rotating: paying for each about half the year
    tips.push({ id: 'rotate', level: 'soon', saving, title: `${video.length} video services — ${'£' + Math.round(video.reduce((a, b) => a + yr(b), 0))} a year`, text: `Try rotating: keep ${keep.map((b) => b.name).join(' and ')}, and switch the others (${drop.map((b) => b.name).join(', ')}) on only for the months you're watching something. Rough saving: £${Math.round(saving)} a year.` });
  }
  if (music.length >= 2) {
    const cheap = [...music].sort((a, b) => yr(a) - yr(b));
    const saving = money2(cheap.slice(0, -1).reduce((a, b) => a + yr(b), 0));
    tips.push({ id: 'music', level: 'soon', saving, title: `${music.length} music services`, text: `${music.map((b) => b.name).join(', ')} overlap. A family plan on one of them is usually cheaper than two singles — up to £${Math.round(saving)} a year.` });
  }
  const monthlyStreams = [...video, ...music].filter((b) => b.freq === 'monthly' && planAmount(b, today) >= 5);
  if (monthlyStreams.length) {
    const saving = money2(monthlyStreams.reduce((a, b) => a + yr(b), 0) * 0.15);
    tips.push({ id: 'annual', level: 'info', saving, title: 'Pay yearly for the ones you keep', text: `${monthlyStreams.map((b) => b.name).join(', ')} ${monthlyStreams.length === 1 ? 'is' : 'are'} paid monthly. Services that offer a yearly plan usually knock off about two months' worth — roughly £${Math.round(saving)} a year across these.` });
  }
  for (const b of bills) {
    const due = nextDueDate(b, today);
    if ((isKind(b, 'houseins') || isKind(b, 'carins') || (b.category === 'Insurance' && b.freq === 'annual')) && due) {
      const d = daysBetween(today, due);
      if (d >= 0 && d <= 45) tips.push({ id: 'ins-' + (b.id || b.name), level: d <= 21 ? 'urgent' : 'soon', saving: money2(yr(b) * 0.2), title: `${b.name} renews in ${d} day${d === 1 ? '' : 's'}`, text: `Don't let it auto-renew. Quotes are usually cheapest 3–4 weeks before the renewal date — compare, then ask ${b.provider || 'your insurer'} to match. People often save around a fifth (≈ £${Math.round(yr(b) * 0.2)}).` });
    }
    if (b.endDate && (isKind(b, 'mortgage') || isKind(b, 'energy') || isKind(b, 'internet') || isKind(b, 'mobile'))) {
      const d = daysBetween(today, b.endDate);
      const what = isKind(b, 'mortgage') ? 'fixed rate' : isKind(b, 'energy') ? 'fixed tariff' : 'contract';
      if (d < 0) tips.push({ id: 'end-' + (b.id || b.name), level: 'urgent', saving: 0, title: `${b.name}: ${what} ended ${-d} days ago`, text: isKind(b, 'mortgage') ? 'You may now be on the lender\'s standard variable rate, which is usually much higher. Talk to your broker or lender about a new deal now.' : `Out-of-contract prices are usually higher. Ring ${b.provider || 'them'} to re-contract or switch.` });
      else if (d <= (isKind(b, 'mortgage') ? 180 : 60)) tips.push({ id: 'end-' + (b.id || b.name), level: d <= 30 ? 'urgent' : 'soon', saving: 0, title: `${b.name}: ${what} ends in ${d} days`, text: isKind(b, 'mortgage') ? 'You can usually lock in a new deal up to six months early — worth starting now.' : `Compare deals now so you're not moved onto a pricier rate.` });
    }
    const st = billStats(b, today);
    if (st.trend != null && st.trend >= 5 && st.count >= 2) tips.push({ id: 'rise-' + (b.id || b.name), level: 'soon', saving: money2(yr(b) * st.trend / (100 + st.trend)), title: `${b.name} has gone up ${st.trend}%`, text: `Worth a call to ${b.provider || 'them'} — a price rise is the best moment to haggle or switch.` });
  }
  const contracts = bills.filter((b) => (KINDS[b.kind]?.end) && !b.endDate);
  if (contracts.length) tips.push({ id: 'dates', level: 'info', saving: 0, title: 'Add end dates', text: `Add when the deal ends for ${contracts.map((b) => b.name).join(', ')} and Evergreen will warn you before you drop onto a pricier rate.` });
  const order = { urgent: 0, soon: 1, info: 2 };
  tips.sort((a, b) => order[a.level] - order[b.level] || b.saving - a.saving);
  return { tips, streamYear: money2(streamYear), potential: money2(tips.reduce((a, t) => a + (t.saving || 0), 0)) };
}
