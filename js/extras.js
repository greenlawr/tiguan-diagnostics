// Logic for the household extras: bin days, pets, birthdays & gifts, the meal
// planner, budgets, guest Wi-Fi and receipts. Pure functions (dates as
// YYYY-MM-DD strings, no time zones) so they're easy to test.

const pad = (n) => String(n).padStart(2, '0');
const parse = (s) => { const [y, m, d] = String(s).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const toISO = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
export const addDays = (iso, n) => { const d = parse(iso); d.setUTCDate(d.getUTCDate() + n); return toISO(d); };
export const daysBetween = (a, b) => Math.round((parse(b) - parse(a)) / 86400000);
const addMonths = (iso, n) => {
  const d = parse(iso), day = d.getUTCDate();
  const t = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1));
  const dim = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  t.setUTCDate(Math.min(day, dim));
  return toISO(t);
};
const money2 = (x) => Math.round(x * 100) / 100;

// ---------- bins ----------
// A bin: { name, colour, every (weeks: 1-4), from (a known collection date) }
export const BIN_COLOURS = { black: '#333', grey: '#8a8f98', green: '#2e8b57', blue: '#2a6fdb', brown: '#8b5a2b', purple: '#7b4bc4', red: '#c0392b', yellow: '#e0b000' };
/** Next collection on or after `today`. */
export function nextBinDate(bin, today) {
  const every = Math.min(4, Math.max(1, Number(bin.every) || 1)) * 7;
  if (!bin.from) return null;
  const diff = daysBetween(bin.from, today);
  if (diff <= 0) return bin.from;
  return addDays(bin.from, Math.ceil(diff / every) * every);
}
/** Upcoming collection days, each with the bins going out: [{date, bins:[…]}] */
export function binDays(bins, today, count = 4) {
  const map = new Map();
  for (const b of bins) {
    let d = nextBinDate(b, today);
    const step = Math.min(4, Math.max(1, Number(b.every) || 1)) * 7;
    for (let i = 0; d && i < 8; i++, d = addDays(d, step)) { if (!map.has(d)) map.set(d, []); map.get(d).push(b); }
  }
  return [...map.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).slice(0, count).map(([date, list]) => ({ date, bins: list }));
}

// ---------- pets ----------
// pet.care: [{ id, task, everyDays, last }]  pet.food: { bagKg, gramsPerDay, opened, warnDays }
export const CARE_PRESETS = [
  { task: 'Flea treatment', everyDays: 30 },
  { task: 'Worming', everyDays: 90 },
  { task: 'Annual booster vaccination', everyDays: 365 },
  { task: 'Kennel cough vaccine', everyDays: 365 },
  { task: 'Nail trim', everyDays: 42 },
  { task: 'Groomer', everyDays: 56 },
];
export function careNext(c) { return c && c.last && Number(c.everyDays) > 0 ? addDays(c.last, Number(c.everyDays)) : null; }
/** When the open bag runs out, and when to reorder. */
export function foodPlan(food, today) {
  if (!food || !(food.bagKg > 0) || !(food.gramsPerDay > 0) || !food.opened) return null;
  const days = Math.floor((food.bagKg * 1000) / food.gramsPerDay);
  const runsOut = addDays(food.opened, days);
  const reorder = addDays(runsOut, -(Number(food.warnDays) || 7));
  return { days, runsOut, reorder, left: daysBetween(today, runsOut) };
}

// ---------- birthdays ----------
/** Next birthday on or after today from 'YYYY-MM-DD' or '--MM-DD' (year unknown). 29 Feb → 28 Feb in other years. */
export function nextBirthdayDate(date, today) {
  const m = String(date || '').match(/^(\d{4}|--)-?(\d{2})-(\d{2})$/);
  if (!m) return null;
  const born = m[1] === '--' ? null : +m[1], mm = +m[2], dd = +m[3];
  let y = +today.slice(0, 4);
  const make = (yr) => { const dim = new Date(Date.UTC(yr, mm, 0)).getUTCDate(); return `${yr}-${pad(mm)}-${pad(Math.min(dd, dim))}`; };
  let d = make(y);
  if (d < today) d = make(++y);
  return { date: d, turning: born ? y - born : null, days: daysBetween(today, d) };
}
export function giftTotals(person) {
  const ideas = (person.ideas || []).filter((i) => i && i.text);
  return { ideas: ideas.length, bought: ideas.filter((i) => i.bought).length, spent: money2(ideas.filter((i) => i.bought).reduce((a, i) => a + (Number(i.price) || 0), 0)) };
}

// ---------- meals ----------
/** The seven dates of the week (Mon–Sun) containing `today`, shifted by `offset` weeks. */
export function weekDates(today, offset = 0) {
  const d = parse(today);
  const monday = addDays(today, -((d.getUTCDay() + 6) % 7) + offset * 7);
  return Array.from({ length: 7 }, (_, i) => addDays(monday, i));
}
/** Ingredient text → tidy list (commas or new lines, no blanks, no repeats). */
export function splitIngredients(text) {
  const out = [], seen = new Set();
  for (const raw of String(text || '').split(/[\n,;]+/)) {
    const t = raw.trim().replace(/^[-•*]\s*/, '');
    const k = t.toLowerCase();
    if (t && !seen.has(k)) { seen.add(k); out.push(t); }
  }
  return out;
}
/** Everything needed for a set of meals, with which meals need it: [{text, for:[titles]}] */
export function shoppingFromMeals(meals) {
  const map = new Map();
  for (const m of meals) for (const ing of m.ingredients || []) {
    const k = ing.trim().toLowerCase();
    if (!k) continue;
    if (!map.has(k)) map.set(k, { text: ing.trim(), for: [] });
    if (m.title && !map.get(k).for.includes(m.title)) map.get(k).for.push(m.title);
  }
  return [...map.values()];
}
/** Past meals as a reusable library, most used first: [{title, ingredients, count}] */
export function mealLibrary(meals) {
  const map = new Map();
  for (const m of meals) {
    const k = (m.title || '').trim().toLowerCase();
    if (!k) continue;
    const cur = map.get(k) || { title: m.title.trim(), ingredients: [], count: 0, last: '' };
    cur.count++;
    if ((m.date || '') >= cur.last) { cur.last = m.date || ''; if ((m.ingredients || []).length) cur.ingredients = m.ingredients; }
    map.set(k, cur);
  }
  return [...map.values()].sort((a, b) => b.count - a.count || a.title.localeCompare(b.title));
}

// ---------- budgets ----------
/**
 * This month against each category's target. expected = forecast for the month;
 * paid = payments logged so far this month. over when expected > target.
 * forecastMonth: one entry from recurring.forecastMonths ({items:[{name, amount}]}),
 * billsByName: name → category.
 */
export function budgetStatus(targets, forecastMonth, bills, today) {
  const month = today.slice(0, 7);
  const catOf = new Map(bills.map((b) => [b.name, b.category || 'Other']));
  const expected = {}, paid = {};
  for (const it of forecastMonth?.items || []) { const c = catOf.get(it.name) || 'Other'; expected[c] = money2((expected[c] || 0) + it.amount); }
  for (const b of bills) for (const p of b.payments || []) if (String(p.date).slice(0, 7) === month) { const c = b.category || 'Other'; paid[c] = money2((paid[c] || 0) + Number(p.amount || 0)); }
  // a payment already made this month replaces its forecast entry, so use whichever is bigger per category
  const cats = new Set([...Object.keys(targets || {}).filter((c) => targets[c] > 0), ...Object.keys(expected), ...Object.keys(paid)]);
  const rows = [...cats].map((c) => {
    const target = Number(targets?.[c]) || 0;
    const exp = Math.max(expected[c] || 0, paid[c] || 0);
    return { category: c, target, expected: money2(exp), paid: paid[c] || 0, over: target > 0 && exp > target, diff: money2(exp - target) };
  }).sort((a, b) => (b.over - a.over) || b.expected - a.expected);
  const totalTarget = money2(rows.reduce((a, r) => a + r.target, 0));
  const totalExpected = money2(rows.reduce((a, r) => a + r.expected, 0));
  return { rows, totalTarget, totalExpected, overBy: money2(rows.filter((r) => r.over).reduce((a, r) => a + r.diff, 0)) };
}

// ---------- guest Wi-Fi ----------
const wifiEscape = (s) => String(s || '').replace(/([\\;,:"])/g, '\\$1');
/** The standard Wi-Fi QR text phones understand (camera app → "Join network"). */
export function wifiQrText({ ssid, password, security = 'WPA', hidden = false }) {
  const T = security === 'nopass' || !password ? 'nopass' : security === 'WEP' ? 'WEP' : 'WPA';
  return `WIFI:T:${T};S:${wifiEscape(ssid)};${T === 'nopass' ? '' : `P:${wifiEscape(password)};`}${hidden ? 'H:true;' : ''};`;
}

// ---------- receipts ----------
/** Return window: the date to return by from bought + days (UK shops: usually 28–30 days). */
export function returnByDate(bought, days) { return bought && Number(days) > 0 ? addDays(bought, Number(days)) : ''; }
/** Default warranty end: UK manufacturer warranties are often 1–2 years. */
export function warrantyFrom(bought, years) { return bought && Number(years) > 0 ? addMonths(bought, Number(years) * 12) : ''; }

// ---------- nudges for the server (when + what kind only — no names) ----------
/**
 * Upcoming reminder times for this phone. `hour` values are London wall-clock.
 * Returns [{at:'YYYY-MM-DDTHH:MM', kind}] within the next `horizon` days.
 */
export function buildNudges({ bins = [], pets = [], people = [], receipts = [], meals = null }, today, horizon = 35) {
  const end = addDays(today, horizon);
  const out = [];
  const push = (date, time, kind) => { if (date >= today && date <= end) out.push({ at: `${date}T${time}`, kind }); };
  for (const d of binDays(bins, today, 10)) push(addDays(d.date, -1), '19:00', 'bins');
  for (const p of pets) {
    for (const c of p.care || []) { const n = careNext(c); if (n) push(n < today ? today : n, '09:00', 'pet'); }
    const f = foodPlan(p.food, today);
    if (f) push(f.reorder < today ? today : f.reorder, '10:00', 'petfood');
  }
  for (const person of people) { const nb = nextBirthdayDate(person.date, today); if (nb) push(addDays(nb.date, -14), '10:00', 'birthday'); }
  for (const r of receipts) if (r.returnBy) push(addDays(r.returnBy, -3), '10:00', 'returnby');
  if (meals && meals.remind) { // Sunday-evening nudge to plan the coming week, if it's empty
    for (let i = 0; i <= horizon; i++) {
      const d = addDays(today, i);
      if (parse(d).getUTCDay() === 0 && !meals.planned.has(addDays(d, 1))) push(d, '17:00', 'meals');
    }
  }
  return out.sort((a, b) => (a.at < b.at ? -1 : 1)).slice(0, 60);
}
