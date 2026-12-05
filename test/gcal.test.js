import { test } from 'node:test';
import assert from 'node:assert/strict';
import { eventBody, signedJwt, handleGcal, serviceAccount, resetTokenCache } from '../sync-worker/gcal.js';
import { calendarIdFromIcs, googleEventLink } from '../js/ical.js';

async function fakeAccount() {
  const kp = await crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
  const der = Buffer.from(await crypto.subtle.exportKey('pkcs8', kp.privateKey)).toString('base64');
  const pem = `-----BEGIN PRIVATE KEY-----\n${der.match(/.{1,64}/g).join('\n')}\n-----END PRIVATE KEY-----\n`;
  return { sa: { client_email: 'evergreen@family-123.iam.gserviceaccount.com', private_key: pem }, publicKey: kp.publicKey };
}
const req = (body) => new Request('https://x/gcal', { method: 'POST', body: JSON.stringify(body) });

test('events in UK time, all-day when there is no time', () => {
  assert.deepEqual(eventBody({ title: 'Dentist', date: '2026-12-08', time: '9:30', where: 'High St' }), {
    summary: 'Dentist', description: 'Added in Evergreen', location: 'High St',
    start: { dateTime: '2026-12-08T09:30:00', timeZone: 'Europe/London' }, end: { dateTime: '2026-12-08T10:30:00', timeZone: 'Europe/London' },
  });
  assert.equal(eventBody({ title: 'Late', date: '2026-12-31', time: '23:30' }).end.dateTime, '2027-01-01T00:30:00');
  const allDay = eventBody({ title: 'Inset day', date: '2026-02-28' });
  assert.deepEqual([allDay.start, allDay.end], [{ date: '2026-02-28' }, { date: '2026-03-01' }]);
  assert.equal(eventBody({ title: '', date: '2026-12-08' }), null);
});

test('the sign-in request is a valid RS256 token for the calendar scope', async () => {
  const { sa, publicKey } = await fakeAccount();
  const jwt = await signedJwt(sa, 1_800_000_000);
  const [h, c, s] = jwt.split('.');
  const dec = (x) => JSON.parse(Buffer.from(x, 'base64url').toString());
  assert.equal(dec(h).alg, 'RS256');
  assert.equal(dec(c).iss, sa.client_email);
  assert.match(dec(c).scope, /calendar\.events/);
  assert.ok(await crypto.subtle.verify('RSASSA-PKCS1-v1_5', publicKey, Buffer.from(s, 'base64url'), new TextEncoder().encode(`${h}.${c}`)));
});

test('insert, delete, and a clear message when the calendar is not shared', async () => {
  resetTokenCache();
  const { sa } = await fakeAccount();
  const env = { GOOGLE_SERVICE_ACCOUNT: JSON.stringify(sa) };
  const calls = [];
  let shared = true;
  const fetchImpl = async (url, opts) => {
    calls.push([opts.method, String(url)]);
    if (String(url).includes('oauth2')) return Response.json({ access_token: 'tok', expires_in: 3600 });
    assert.equal(opts.headers.Authorization, 'Bearer tok');
    if (!shared) return new Response('', { status: 404 });
    return opts.method === 'POST' ? Response.json({ id: 'abc123def' }) : new Response(null, { status: 204 });
  };
  assert.deepEqual((await handleGcal(req({ action: 'status' }), env, fetchImpl)).body, { configured: true, email: sa.client_email });
  assert.deepEqual((await handleGcal(req({ action: 'status' }), {}, fetchImpl)).body, { configured: false, email: '' });

  const ins = await handleGcal(req({ action: 'insert', calendarId: 'someone@gmail.com', event: { title: 'Parents evening', date: '2026-12-10', time: '18:00' } }), env, fetchImpl);
  assert.equal(ins.body.eventId, 'abc123def');
  assert.ok(calls.some(([m, u]) => m === 'POST' && u.includes('/calendars/someone%40gmail.com/events?sendUpdates=none')));

  assert.equal((await handleGcal(req({ action: 'delete', calendarId: 'someone@gmail.com', eventId: 'abc123def' }), env, fetchImpl)).body.ok, true);
  assert.equal((await handleGcal(req({ action: 'check', calendarId: 'someone@gmail.com' }), env, fetchImpl)).body.ok, true);

  shared = false;
  const no = await handleGcal(req({ action: 'insert', calendarId: 'someone@gmail.com', event: { title: 'X', date: '2026-12-10' } }), env, fetchImpl);
  assert.equal(no.body.needsShare, true);
  assert.match(no.body.error, /evergreen@family-123\.iam\.gserviceaccount\.com/);
  assert.equal((await handleGcal(req({ action: 'insert', calendarId: 'https://evil.example/x', event: {} }), env, fetchImpl)).status, 400);
  assert.equal(serviceAccount({ GOOGLE_SERVICE_ACCOUNT: 'not json' }), null);
});

test('calendar id from the secret iCal address, and a one-tap Google link', () => {
  assert.equal(calendarIdFromIcs('https://calendar.google.com/calendar/ical/jo.bloggs%40gmail.com/private-abc123/basic.ics'), 'jo.bloggs@gmail.com');
  assert.equal(calendarIdFromIcs('https://outlook.live.com/owa/calendar/x/calendar.ics'), '');
  const timed = new URL(googleEventLink({ title: 'Swimming', date: '2026-12-09', time: '17:15', where: 'Leisure centre' }));
  assert.equal(timed.searchParams.get('dates'), '20261209T171500/20261209T181500');
  assert.equal(timed.searchParams.get('ctz'), 'Europe/London');
  assert.equal(new URL(googleEventLink({ title: 'Inset day', date: '2026-12-31' })).searchParams.get('dates'), '20261231/20270101');
});
