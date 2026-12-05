// Writing events into your Google Calendars.
//
// Google lets a "service account" (a robot Google user) edit a calendar once the
// calendar's owner shares it with the robot's email address, ticking "Make
// changes to events". The robot's key is a JSON file from Google Cloud; it lives
// only here, as the Cloudflare secret GOOGLE_SERVICE_ACCOUNT (the whole file).
// Nothing is stored: each request carries the event, and the reply is Google's
// event id so the phone can delete it again later.

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const API = 'https://www.googleapis.com/calendar/v3/calendars/';
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const ZONE = 'Europe/London';

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const b64urlText = (s) => b64url(new TextEncoder().encode(s));

/** The service account from the secret, or null if it isn't set (or isn't the JSON key file). */
export function serviceAccount(env) {
  try {
    const j = JSON.parse(env.GOOGLE_SERVICE_ACCOUNT || '');
    if (j && typeof j.client_email === 'string' && typeof j.private_key === 'string') return j;
  } catch { /* not set, or not JSON */ }
  return null;
}

async function signingKey(pem) {
  const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----/g, '').replace(/\\n/g, '').replace(/\s+/g, '')), (c) => c.charCodeAt(0));
  return crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
}

/** A signed sign-in request (JWT) for Google's token endpoint. */
export async function signedJwt(sa, nowSec = Math.floor(Date.now() / 1000)) {
  const head = b64urlText(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64urlText(JSON.stringify({ iss: sa.client_email, scope: SCOPE, aud: TOKEN_URL, iat: nowSec, exp: nowSec + 3600 }));
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', await signingKey(sa.private_key), new TextEncoder().encode(`${head}.${claims}`));
  return `${head}.${claims}.${b64url(sig)}`;
}

let cachedToken = null; // reused while this server instance is warm
async function accessToken(sa, fetchImpl) {
  if (cachedToken && cachedToken.email === sa.client_email && cachedToken.until > Date.now() + 60000) return cachedToken.value;
  const body = new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: await signedJwt(sa) });
  const r = await fetchImpl(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body });
  if (!r.ok) throw Object.assign(new Error('Google refused the service account key — check GOOGLE_SERVICE_ACCOUNT, and that the Google Calendar API is turned on'), { status: 502 });
  const j = await r.json();
  cachedToken = { email: sa.client_email, value: j.access_token, until: Date.now() + (j.expires_in || 3600) * 1000 };
  return cachedToken.value;
}
export function resetTokenCache() { cachedToken = null; }

const pad = (n) => String(n).padStart(2, '0');
/** Wall-clock arithmetic (no time zones involved): "2026-12-05" + "09:30" + 90 min. */
function addMinutes(date, time, minutes) {
  const [y, m, d] = date.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d, hh, mm) + minutes * 60000);
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}:00`;
}

/** Google's event shape for an Evergreen event (UK time; no time = all day). */
export function eventBody(e) {
  const title = String(e.title || '').trim().slice(0, 300);
  const date = String(e.date || '');
  const time = String(e.time || '').trim();
  if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const body = { summary: title, description: 'Added in Evergreen' };
  if (e.where) body.location = String(e.where).slice(0, 300);
  if (/^\d{1,2}:\d{2}$/.test(time)) {
    const t = time.length === 4 ? '0' + time : time;
    const mins = Math.min(24 * 60, Math.max(5, Number(e.minutes) || 60));
    body.start = { dateTime: `${date}T${t}:00`, timeZone: ZONE };
    body.end = { dateTime: addMinutes(date, t, mins), timeZone: ZONE };
  } else {
    body.start = { date };
    body.end = { date: addMinutes(date, '00:00', 24 * 60).slice(0, 10) };
  }
  return body;
}

// Personal calendars are the owner's email; extra calendars end in group.calendar.google.com.
const calendarIdOk = (id) => typeof id === 'string' && id.length <= 200 && /^[^\s/@]+@[^\s/@]+\.[a-z]{2,}$/i.test(id);

/**
 * POST /gcal?h=<household>  { action: 'status' | 'check' | 'insert' | 'delete', calendarId, event, eventId }
 * Returns { status, body }.
 */
export async function handleGcal(request, env, fetchImpl = fetch) {
  const sa = serviceAccount(env);
  let req;
  try { req = await request.json(); } catch { return { status: 400, body: { error: 'bad body' } }; }
  const action = req && req.action;
  if (action === 'status') return { body: { configured: Boolean(sa), email: sa ? sa.client_email : '' } };
  if (!sa) return { body: { configured: false } };
  if (!calendarIdOk(req.calendarId)) return { status: 400, body: { error: "that doesn't look like a Google Calendar" } };
  const base = API + encodeURIComponent(req.calendarId) + '/events';
  const shareHint = `Evergreen can't change this calendar yet. In Google Calendar's settings for it, under "Share with specific people", add ${sa.client_email} with "Make changes to events".`;
  try {
    const auth = { Authorization: `Bearer ${await accessToken(sa, fetchImpl)}` };
    if (action === 'insert' || action === 'check') {
      const ev = action === 'check' ? eventBody({ title: 'Evergreen test (deleted straight away)', date: new Date().toISOString().slice(0, 10) }) : eventBody(req.event || {});
      if (!ev) return { status: 400, body: { error: 'the event needs a name and a date' } };
      const r = await fetchImpl(`${base}?sendUpdates=none`, { method: 'POST', headers: { ...auth, 'Content-Type': 'application/json' }, body: JSON.stringify(ev) });
      if (r.status === 403 || r.status === 404) return { body: { configured: true, needsShare: true, email: sa.client_email, error: shareHint } };
      if (!r.ok) return { status: 502, body: { error: `Google Calendar returned ${r.status}` } };
      const made = await r.json();
      if (action === 'check') {
        await fetchImpl(`${base}/${encodeURIComponent(made.id)}?sendUpdates=none`, { method: 'DELETE', headers: auth });
        return { body: { configured: true, ok: true } };
      }
      return { body: { configured: true, ok: true, eventId: made.id } };
    }
    if (action === 'delete') {
      if (typeof req.eventId !== 'string' || !/^[a-z0-9_]{5,1024}$/i.test(req.eventId)) return { status: 400, body: { error: 'bad event id' } };
      const r = await fetchImpl(`${base}/${encodeURIComponent(req.eventId)}?sendUpdates=none`, { method: 'DELETE', headers: auth });
      if (r.ok || r.status === 404 || r.status === 410) return { body: { configured: true, ok: true } }; // already gone is fine
      if (r.status === 403) return { body: { configured: true, needsShare: true, email: sa.client_email, error: shareHint } };
      return { status: 502, body: { error: `Google Calendar returned ${r.status}` } };
    }
    return { status: 400, body: { error: 'unknown action' } };
  } catch (e) {
    return { status: e.status || 502, body: { error: e.status ? e.message : 'Google Calendar could not be reached' } };
  }
}
