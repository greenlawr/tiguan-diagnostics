// Reminder notifications ("nudges") for bins, pet care, birthdays and so on.
// Privacy first: the server is told only WHEN to nudge a phone and WHAT KIND of
// nudge it is — never names, items or notes. The notification says e.g.
// "Bins go out tonight — open Evergreen to see which", and the detail is shown
// from the phone's own encrypted data when it's opened.
import { pushList, sendPush } from './push.js';

const INDEX = 'nudge-index';
const key = (hid) => 'nudge:' + hid;
export const NUDGE_TEXT = {
  bins: { title: '🗑️ Bins go out tonight', body: 'Open Evergreen to see which ones.', go: 'bins' },
  pet: { title: '🐾 Pet care due', body: 'Something for your pet is due today — open Evergreen.', go: 'pets' },
  petfood: { title: '🦴 Pet food running low', body: 'Time to reorder — open Evergreen for the details.', go: 'pets' },
  birthday: { title: '🎁 Birthday coming up', body: 'Two weeks to go — time to sort a present.', go: 'birthdays' },
  returnby: { title: '🧾 Last chance to return', body: 'A return window ends soon — open Evergreen.', go: 'home' },
  bill: { title: '💷 Bill due tomorrow', body: 'Open Evergreen to see which.', go: 'recurring' },
  meals: { title: '🍽️ Plan next week\'s dinners', body: 'Pick the meals and send the ingredients to the shopping list.', go: 'meals' },
};
const atOk = (s) => /^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/.test(s);

export function cleanNudges(list, now = new Date()) {
  const today = londonISO(now).slice(0, 10);
  const seen = new Set();
  return (Array.isArray(list) ? list : [])
    .map((n) => ({ at: String(n.at || ''), kind: String(n.kind || '') }))
    .filter((n) => atOk(n.at) && NUDGE_TEXT[n.kind] && n.at.slice(0, 10) >= today)
    .filter((n) => { const k = n.at + n.kind; if (seen.has(k)) return false; seen.add(k); return true; })
    .sort((a, b) => (a.at < b.at ? -1 : 1))
    .slice(0, 60);
}

/** GET/POST /nudges?h=…  body {device, nudges:[{at, kind}]} (caller checks the household key). */
export async function handleNudges(request, env, hid) {
  const all = JSON.parse((await env.HOUSEHOLD.get(key(hid))) || '{}');
  if (request.method === 'GET') {
    const device = new URL(request.url).searchParams.get('d') || '';
    return { body: { nudges: all[device] || [] } };
  }
  let body;
  try { body = await request.json(); } catch { return { status: 400, body: { error: 'bad body' } }; }
  const device = String(body.device || '');
  if (!/^[a-z0-9]{6,40}$/.test(device)) return { status: 400, body: { error: 'bad device' } };
  const nudges = cleanNudges(body.nudges);
  if (nudges.length) all[device] = nudges; else delete all[device];
  const index = new Set(JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]'));
  if (Object.keys(all).length) { await env.HOUSEHOLD.put(key(hid), JSON.stringify(all)); index.add(hid); } else { await env.HOUSEHOLD.delete(key(hid)); index.delete(hid); }
  await env.HOUSEHOLD.put(INDEX, JSON.stringify([...index]));
  return { body: { ok: true, count: nudges.length } };
}
export async function deleteNudges(env, hid) {
  await env.HOUSEHOLD.delete(key(hid));
  const index = new Set(JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]'));
  if (index.delete(hid)) await env.HOUSEHOLD.put(INDEX, JSON.stringify([...index]));
}

/** "YYYY-MM-DDTHH:MM" in London time. */
export function londonISO(date) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}
const toMin = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10), +iso.slice(11, 13), +iso.slice(14, 16)) / 60000;
/** Due in the 5-minute slot starting at `date` (London wall-clock time). */
export function nudgeDue(n, date = new Date()) {
  const d = toMin(londonISO(date)) - toMin(n.at);
  return d >= 0 && d < 5;
}

/** Called by the 5-minute timer. Sends due nudges and drops past ones. */
export async function runNudges(env, date = new Date()) {
  const index = JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]');
  const nowMin = toMin(londonISO(date));
  for (const hid of index) {
    const all = JSON.parse((await env.HOUSEHOLD.get(key(hid))) || '{}');
    let subs = null, changed = false;
    for (const [device, list] of Object.entries(all)) {
      const due = list.filter((n) => nudgeDue(n, date));
      // collapse several of the same kind into one notification
      for (const kind of [...new Set(due.map((n) => n.kind))]) {
        subs = subs || (await pushList(env, hid));
        const p = subs.find((x) => x.device === device);
        if (!p) continue;
        const t = NUDGE_TEXT[kind];
        try { await sendPush(env, p.sub, { title: t.title, body: t.body, tag: 'evergreen-' + kind, url: './?go=' + t.go }); } catch { /* next time */ }
      }
      const keep = list.filter((n) => toMin(n.at) + 5 > nowMin);
      if (keep.length !== list.length) { changed = true; if (keep.length) all[device] = keep; else delete all[device]; }
    }
    if (changed) await env.HOUSEHOLD.put(key(hid), JSON.stringify(all));
  }
}
