// "Leave now" train alerts. A phone asks to be told about its usual train
// (e.g. the 17:24 Euston → Berkhamsted on weekdays, 15 minutes before). Every
// five minutes the server checks whose train is coming up and sends that phone a
// notification with its status and platform. Only station codes, times and the
// phone's id are stored — nothing personal.
import { trainBoard, londonDayType } from './info.js';
import { pushList, sendPush } from './push.js';

const INDEX = 'talert-index';
const key = (hid) => 'talert:' + hid;
const crsOk = (s) => /^[A-Z]{3}$/.test(s);
const timeOk = (s) => /^([01]\d|2[0-3]):[0-5]\d$/.test(s);
const DAYS = ['wk', 'all', 'sat', 'sun', 'we'];
const LEADS = [5, 10, 15, 20, 30, 45, 60];

export function cleanAlerts(list) {
  return (Array.isArray(list) ? list : []).slice(0, 6).map((a) => ({
    from: String(a.from || '').toUpperCase(), to: String(a.to || '').toUpperCase(), time: String(a.time || ''),
    days: DAYS.includes(a.days) ? a.days : 'wk', lead: LEADS.includes(Number(a.lead)) ? Number(a.lead) : 15,
  })).filter((a) => crsOk(a.from) && crsOk(a.to) && timeOk(a.time));
}

/** GET/POST /trainalert?h=…  body {device, alerts:[…]} (caller checks the household key). */
export async function handleTrainAlert(request, env, hid) {
  const all = JSON.parse((await env.HOUSEHOLD.get(key(hid))) || '{}');
  if (request.method === 'GET') {
    const device = new URL(request.url).searchParams.get('d') || '';
    return { body: { alerts: all[device] || [] } };
  }
  let body;
  try { body = await request.json(); } catch { return { status: 400, body: { error: 'bad body' } }; }
  const device = String(body.device || '');
  if (!/^[a-z0-9]{6,40}$/.test(device)) return { status: 400, body: { error: 'bad device' } };
  const alerts = cleanAlerts(body.alerts);
  if (alerts.length) all[device] = alerts; else delete all[device];
  const index = new Set(JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]'));
  if (Object.keys(all).length) { await env.HOUSEHOLD.put(key(hid), JSON.stringify(all)); index.add(hid); } else { await env.HOUSEHOLD.delete(key(hid)); index.delete(hid); }
  await env.HOUSEHOLD.put(INDEX, JSON.stringify([...index]));
  return { body: { ok: true, alerts } };
}
export async function deleteTrainAlerts(env, hid) {
  await env.HOUSEHOLD.delete(key(hid));
  const index = new Set(JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]'));
  if (index.delete(hid)) await env.HOUSEHOLD.put(INDEX, JSON.stringify([...index]));
}

const londonHM = (date) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date);
const mins = (hm) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m; };
const dayMatches = (days, type) => days === 'all' || days === type || (days === 'we' && type !== 'wk');
/** Is this alert due in the 5-minute slot starting at `date`? */
export function alertDue(a, date = new Date()) {
  if (!dayMatches(a.days, londonDayType(date))) return false;
  const now = mins(londonHM(date));
  const at = (mins(a.time) - a.lead + 1440) % 1440;
  return ((now - at + 1440) % 1440) < 5;
}

const placeName = { EUS: 'Euston', BKM: 'Berkhamsted' };
/** The notification text for a train on a board. */
export function alertMessage(a, board) {
  const where = `${a.time} to ${placeName[a.to] || a.to}`;
  const list = board.services || [];
  const s = list.find((x) => x.due === a.time);
  if (!s) return { title: `🚆 ${where}`, body: board.error ? 'Couldn\'t check it just now — look at the board before you leave.' : 'Not on the departure board — it may not be running today. Check before you leave.' };
  const plat = s.platform ? `Platform ${s.platform}` : s.wp ? `Platform ${s.wp.platform}${s.wp.status && s.wp.status !== 'confirmed' ? ` (${s.wp.status})` : ''}` : s.likely ? `Likely platform ${s.likely.platform}` : 'Platform not shown yet';
  if (s.cancelled) {
    const next = list.find((x) => !x.cancelled && x.due > a.time);
    return { title: `⚠️ ${where} is cancelled`, body: (s.reason ? s.reason.charAt(0).toUpperCase() + s.reason.slice(1) + '. ' : '') + (next ? `Next: ${next.due}${next.platform ? ` from platform ${next.platform}` : ''}.` : 'No later train in the next two hours.') };
  }
  if (s.late) return { title: `🕒 ${where} is delayed`, body: `${/^\d/.test(s.expected) ? `Expected ${s.expected}` : 'Delayed'} · ${plat}` };
  return { title: `🚆 ${where}`, body: `${board.source === 'whatplatform' ? 'Running' : 'On time'} · ${plat} · leave in good time` };
}

/** Called by the 5-minute timer. */
export async function runTrainAlerts(env, date = new Date()) {
  const index = JSON.parse((await env.HOUSEHOLD.get(INDEX)) || '[]');
  const boards = new Map();
  for (const hid of index) {
    const all = JSON.parse((await env.HOUSEHOLD.get(key(hid))) || '{}');
    const due = Object.entries(all).flatMap(([device, list]) => list.filter((a) => alertDue(a, date)).map((a) => ({ device, a })));
    if (!due.length) continue;
    const subs = await pushList(env, hid);
    for (const { device, a } of due) {
      const p = subs.find((x) => x.device === device);
      if (!p) continue;
      const bk = a.from + a.to;
      if (!boards.has(bk)) boards.set(bk, await trainBoard(env, a.from, a.to).catch((e) => ({ error: e.message })));
      const board = boards.get(bk);
      if (board.configured === false) continue;
      try { await sendPush(env, p.sub, { ...alertMessage(a, board), tag: 'evergreen-train', url: './?go=trains' }); } catch { /* next time */ }
    }
  }
}
