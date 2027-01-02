import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinemaHandler } from '../worker/handlers/cinema.js';
import { KEY_EVERY, masterPlaylist, segmentKey } from '../worker/lib/cinema-core.js';
import { mailFor, phase } from '../worker/lib/cinema-mail.js';
import { isMacSafari, licenceCheck, screenMode } from '../worker/lib/screening-rules.js';

const H = 3600000, PREM = Date.parse('2027-01-15T12:30:00Z'), SEED = 'ab'.repeat(32), F = 'lauh-mukut';
const segments = Array(KEY_EVERY + 5).fill(10);
const MAN = { v: 1, seconds: 350, variants: [{ name: '480p', bandwidth: 9e5, width: 854, height: 480, segments }, { name: '1080p', bandwidth: 7e6, width: 1920, height: 1080, segments, screenOnly: true }] };
const bucket = (f) => ({ get: async (k) => (k in f ? { body: f[k], text: async () => String(f[k]) } : null) });
const SAFARI = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15', CHROME = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36';
function rig(now, film = true, conf = {}) {
  const s = { now, mails: [], mailOk: true, seq: 0, docs: new Map([['admins/boss', {}], ['config/cinema', { enabled: true, preorders: true, environment: 'sandbox', ...conf }]]), posted: [] };
  s.media = film ? { ['cinema/' + F + '/manifest.json']: JSON.stringify(MAN), ['cinema/' + F + '/1080p/0.ts']: 'x' } : {};
  s.env = { CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'x'.repeat(32), CASHFREE_ENV: 'sandbox', WALLET_LINK_SECRET: 'w'.repeat(64), MEDIA: bucket(s.media), RECORDS: bucket({ ['cinema-keys/' + F + '.txt']: SEED }) };
  const all = (c) => [...s.docs].filter(([k]) => k.startsWith(c + '/')).map(([k, d]) => ({ id: k.split('/')[1], ...d }));
  const h = createCinemaHandler({
    context: async () => ({ t: 't', p: 'p' }), now: () => s.now, webhookOk: async () => true,
    verify: async (t) => ({ uid: t, email: t === 'boss' ? 'founder@roamwise.co.in' : t + '@example.com' }),
    getDoc: async (_e, _t, _p, k) => s.docs.get(k) ?? null, deleteDocument: async (_e, _t, _p, k) => s.docs.delete(k),
    createDocIfAbsent: async (_e, _t, _p, c, id, v) => { if (s.docs.has(c + '/' + id)) return false; s.docs.set(c + '/' + id, v); return true; },
    updateDoc: async (_e, _t, _p, k, v) => { s.docs.set(k, { ...s.docs.get(k), ...v }); },
    queryEqualsString: async (_e, _t, _p, c, f, v, n = 300) => all(c).filter((d) => d[f] === v).slice(0, n),
    countEquals: async (_e, _t, _p, c, eq) => all(c).filter((d) => Object.entries(eq).every(([k, v]) => d[k] === v)).length,
    sendMail: async (_e, m) => { if (!s.mailOk) return { ok: false, reason: 'cap' }; s.mails.push(m); return { ok: true }; },
    randomBytes: (n) => new Uint8Array(n).map((_, i) => (i * 13 + (s.seq += 1) * 7) % 251),
    fetchImpl: async (url, o = {}) => {
      if (/vdocipher/.test(url)) { s.posted.push({ url, body: JSON.parse(o.body) }); return { ok: true, json: async () => ({ otp: 'o1', playbackInfo: 'p1' }) }; }
      if (o.method === 'POST') return { ok: true, json: async () => ({ payment_session_id: 'sess' }) };
      const id = url.split('/pg/orders/')[1]; return { ok: true, json: async () => ({ order_id: id, order_currency: 'INR', order_amount: s.docs.get('cinemaOrders/' + id).totalPaise / 100, order_status: 'PAID' }) };
    },
  });
  s.cron = () => h.cron(s.env);
  s.call = async (path, { as, body, ua } = {}) => {
    const u = new URL(/^https/.test(path) ? path : 'https://api.test/' + path), r = await h(new Request(u, { method: body ? 'POST' : 'GET', headers: { ...(as ? { authorization: 'Bearer ' + as } : {}), 'user-agent': ua || CHROME }, body: body ? JSON.stringify(body) : undefined }), s.env, u.pathname.slice(1));
    const buf = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(buf); } catch { /* binary */ } return { status: r.status, j, buf, text: buf.toString() };
  };
  s.buy = async (as, pack = 'film') => { const o = await s.call('cinema/order', { as, body: { pack, name: 'Asha Rawat', phone: '9876543210' } }); assert.equal(o.status, 200, o.text); await s.call('cinema/order/' + o.j.orderId + '/status', { as }); await new Promise((r) => setTimeout(r, 5)); return o.j.orderId; };
  return s;
}
async function computer(s) {
  const k = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign', 'verify']), { kty, crv, x, y } = await crypto.subtle.exportKey('jwk', k.publicKey);
  const sign = async (t, ts = s.now) => ({ ts, sig: Buffer.from(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, k.privateKey, new TextEncoder().encode(t + '|' + ts))).toString('base64url') });
  return { sign, open: async (code, ua) => s.call('cinema/screen/open', { ua, body: { code, key: { kty, crv, x, y }, ...(await sign('open|' + code)) } }),
    key: async (code, sid, n, ts) => { const g = await sign('key|' + code + '|' + sid + '|1080p|' + n, ts); return s.call('cinema/screen/key/' + F + '/1080p/' + n + '?' + new URLSearchParams({ code, sid, ...g })); } };
}
const LIC = { venue: 'Bageshwar Mela Ground', city: 'Bageshwar', contact: 'hall@example.com', from: '2027-01-16T18:00:00+05:30', to: '2027-01-16T20:30:00+05:30', permit: 'exemption', permitRef: 'MIB/123' };
const SHOW = Date.parse(LIC.from);

test('a licence needs a venue, a sane window and a named permission; only an admin can make one', async () => {
  assert.ok(licenceCheck(LIC, PREM).value);
  for (const bad of [{ venue: '' }, { contact: 'x' }, { to: LIC.from }, { to: '2027-03-01T10:00:00Z' }, { permit: 'none' }, { permit: 'toString' }, { permitRef: '' }]) assert.ok(licenceCheck({ ...LIC, ...bad }, PREM).why, JSON.stringify(bad));
  assert.deepEqual([-16, -15, 150, 181].map((m) => screenMode({ ...LIC, active: true }, SHOW + m * 60000)), ['test', 'show', 'show', 'over']); assert.equal(screenMode({ ...LIC, active: false }, SHOW), 'off');
  const s = rig(PREM); assert.equal((await s.call('cinema/admin/screening', { as: 'user', body: LIC })).status, 403); assert.equal((await s.call('cinema/admin/screening', { body: LIC })).status, 401);
});

test('one computer: first five minutes before the doors, the whole film after, nothing for a copied code', async () => {
  const s = rig(SHOW - 5 * H), code = (await s.call('cinema/admin/screening', { as: 'boss', body: LIC })).j.code, a = await computer(s), b = await computer(s);
  const t = await a.open(code); assert.equal(t.j.mode, 'test', t.text); assert.match(t.j.mark, /Bageshwar/);
  assert.equal((await a.key(code, t.j.sid, 0)).status, 200); assert.equal((await a.key(code, t.j.sid, 1)).status, 403);
  assert.equal((await b.open(code)).status, 409); assert.equal((await b.key(code, t.j.sid, 0)).status, 403);
  s.now = SHOW; const v = await a.open(code); assert.equal(v.j.mode, 'show');
  const k = await a.key(code, v.j.sid, 1); assert.deepEqual(k.buf, Buffer.from(await segmentKey(SEED, F, '1080p', 1)));
  assert.equal((await a.key(code, t.j.sid, 1)).status, 409, 'an older window stops'); assert.equal((await a.key(code, v.j.sid, 1, SHOW - H)).status, 403, 'an old signature is refused');
  await s.call('cinema/admin/screening', { as: 'boss', body: { act: 'free', code } }); assert.equal((await b.open(code)).status, 200); assert.equal((await a.open(code)).status, 409);
  await s.call('cinema/admin/screening', { as: 'boss', body: { act: 'stop', code } }); assert.equal((await b.open(code)).status, 403);
  const list = (await s.call('cinema/admin/screening', { as: 'boss' })).j.screenings; assert.deepEqual([list.length, list[0].mode, list[0].permitRef], [1, 'off', 'MIB/123']);
});

test('the projector copy reaches a licensed screen only, and its link opens nothing for home viewers', async () => {
  const s = rig(SHOW), code = (await s.call('cinema/admin/screening', { as: 'boss', body: LIC })).j.code, v = (await (await computer(s)).open(code)).j;
  assert.match((await s.call(v.src)).text, /1080p/); assert.doesNotMatch(masterPlaylist(MAN, 'x'), /1080p/);
  const tok = new URL(v.src).searchParams.get('t'); assert.equal((await s.call('cinema/hls/' + F + '/1080p/0.ts?t=' + tok)).status, 200);
  assert.equal((await s.call('cinema/hls/' + F + '/master.m3u8?t=' + tok.slice(2))).status, 403);
  await s.buy('user-a'); const w = (await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).j, home = new URL(w.src).searchParams.get('t');
  assert.doesNotMatch((await s.call(w.src)).text, /1080p/); assert.equal((await s.call('cinema/hls/' + F + '/1080p/0.ts?t=' + home)).status, 404); assert.equal((await s.call('cinema/hls/' + F + '/master.m3u8?t=s.' + home)).status, 403);
  assert.equal((await s.call('cinema/key/' + F + '/1080p/0?sid=' + w.sid, { as: 'user-a' })).status, 404);
});

test('hardware DRM: only Safari on a Mac, the test clip before the doors, the venue on the picture', async () => {
  const s = rig(SHOW - 5 * H, true, { drmVideo: 'a'.repeat(32), drmTestVideo: 'b'.repeat(32) }); s.env.VDOCIPHER_API_SECRET = 'k';
  const code = (await s.call('cinema/admin/screening', { as: 'boss', body: LIC })).j.code, a = await computer(s);
  assert.ok(isMacSafari(SAFARI) && !isMacSafari(CHROME)); assert.equal((await a.open(code)).j.error, 'browser');
  const t = await a.open(code, SAFARI); assert.deepEqual([t.j.drm, t.j.src], [{ otp: 'o1', playbackInfo: 'p1' }, undefined]); assert.match(s.posted.at(-1).url, /b{32}/);
  s.now = SHOW; await a.open(code, SAFARI); assert.match(s.posted.at(-1).url, /a{32}/); assert.match(s.posted.at(-1).body.annotate, /Bageshwar/);
});

test('emails: one thank-you, each reminder once, none after a refund, and a refused one is tried again', async () => {
  const s = rig(PREM - 72 * H, false); await s.buy('user-a'); const gone = await s.buy('user-b'); await s.call('cinema/order/' + gone + '/status', { as: 'user-b' });
  assert.deepEqual(s.mails.map((m) => m.to), ['user-a@example.com', 'user-b@example.com']); assert.match(s.mails[0].text, /15 January.*IST/); assert.match(s.mails[0].text, /Rs 39/); assert.match(s.mails[0].html, /Dear Asha/);
  s.docs.get('cinemaOrders/' + gone).status = 'refunded'; s.mails.length = 0;
  await s.cron(); assert.equal(s.mails.length, 0, 'too early');
  s.now = PREM - 24 * H; await s.cron(); await s.cron(); assert.deepEqual(s.mails.map((m) => m.subject), ['Lauh-Mukut opens tomorrow']);
  s.now = PREM - 3 * H; s.mailOk = false; await s.cron(); assert.equal(s.mails.length, 1); s.mailOk = true; await s.cron(); await s.cron(); assert.match(s.mails[1].subject, /^Tonight/); assert.equal(s.mails.length, 2);
  s.now = PREM + 60000; await s.cron(); assert.equal(s.mails.length, 2, 'no film on the server: nobody is told it is open');
  const r = rig(PREM - 72 * H, true); await r.buy('user-a'); r.now = PREM + 60000; r.mails.length = 0; await r.cron(); await r.cron(); assert.deepEqual(r.mails.map((m) => m.subject), ['Lauh-Mukut is open. Press play']);
  const w = rig(PREM - 72 * H, true); await w.buy('user-a'); w.now = PREM + 60000; await w.call('cinema/session', { as: 'user-a', body: { asset: F } }); w.mails.length = 0; await w.cron(); assert.equal(w.mails.length, 0, 'already watching');
  assert.deepEqual([40, 24, 2, -1, -5].map((h) => phase(PREM, PREM - h * H, true)), [null, 'day', 'soon', 'now', null]);
  assert.doesNotMatch(mailFor('thanks', { name: '<b>x', email: 'a@b.in', orderId: '1', label: '<i>', totalPaise: 3900, preorder: true }, PREM).html, /<b>x|<i>/);
});

test('live numbers: real paid tickets only, small numbers hidden from the public, all shown to the founder', async () => {
  const s = rig(PREM - 72 * H, false, { showFrom: 3 }); await s.buy('user-a'); await s.buy('user-b'); s.docs.set('cinemaOrders/free', { uid: 'z', status: 'paid', pack: 'film', totalPaise: 0 });
  assert.deepEqual((await s.call('cinema/live')).j, {}); assert.deepEqual((await s.call('cinema/admin/numbers', { as: 'boss' })).j, { watching: 0, chatting: 0, tickets: 2, first: 2 }); assert.equal((await s.call('cinema/admin/numbers', { as: 'user-a' })).status, 403);
  const t = rig(PREM - 72 * H, false, { showFrom: 2 }); await t.buy('user-a'); await t.buy('user-b'); assert.deepEqual((await t.call('cinema/live')).j, { tickets: 2, first: 2 });
});
