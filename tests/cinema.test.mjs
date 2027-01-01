import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, createCipheriv } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createCinemaHandler } from '../worker/handlers/cinema.js';
import { ASSETS, CALL_MONTHLY_MAX, FEST_ENDS_MS, KEY_EVERY, PACKS, accessFrom, callRequest, everBought, limitedSold, passCode, passUsable, pricePaise, reviewCheck, reviewName, reviewSummary, segmentIv, segmentKey, stampNotes } from '../worker/lib/cinema-core.js';
import { SCREENINGS } from '../worker/lib/screening-catalogue.js';
import { abuseGuard, routeKey } from '../worker/lib/rate-limit.js';

const H = 3600000, NOW = Date.parse('2027-01-22T10:00:00Z'), SEED = 'ab'.repeat(32), F = 'lauh-mukut';
const bucket = (files) => ({ get: async (k) => (k in files ? { body: files[k], text: async () => String(files[k]) } : null) });
const segs = Array(KEY_EVERY + 5).fill(10);
const man = JSON.stringify({ v: 1, seconds: 350, variants: [{ name: '480p', bandwidth: 900000, width: 854, height: 480, segments: segs }] });
async function rig(over = {}) {
  const enc = async (n) => { const c = createCipheriv('aes-128-cbc', await segmentKey(SEED, F, '480p', Math.floor(n / KEY_EVERY)), Buffer.from(segmentIv(n), 'hex')); return Buffer.concat([c.update('PIECE' + n), c.final()]); };
  const s = { now: NOW, docs: new Map([['config/cinema', { enabled: true, environment: 'sandbox' }]]), cf: { status: 'PAID', factor: 1 }, calls: 0, sign: true, seq: 0, ...over };
  s.media = { ['cinema/' + F + '/manifest.json']: man, ['cinema/' + F + '/480p/0.ts']: await enc(0), ['cinema/' + F + '/480p/31.ts']: await enc(31) };
  s.records = { ['cinema-keys/' + F + '.txt']: SEED };
  s.env = { CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'x'.repeat(32), CASHFREE_ENV: 'sandbox', WALLET_LINK_SECRET: 'w'.repeat(64), MEDIA: bucket(s.media), RECORDS: bucket(s.records) };
  const h = createCinemaHandler({
    context: async () => ({ t: 't', p: 'p' }), now: () => s.now, webhookOk: async () => s.sign,
    verify: async (t) => { if (!/^user-/.test(t)) throw new Error('bad'); return { uid: t, email: t + '@example.com' }; },
    getDoc: async (_e, _t, _p, k) => s.docs.get(k) ?? null,
    createDocIfAbsent: async (_e, _t, _p, c, id, v) => { if (s.docs.has(c + '/' + id)) return false; s.docs.set(c + '/' + id, v); return true; },
    updateDoc: async (_e, _t, _p, k, v) => { s.docs.set(k, { ...s.docs.get(k), ...v }); },
    queryEqualsString: async (_e, _t, _p, c, f, v) => [...s.docs].filter(([k, d]) => k.startsWith(c + '/') && d[f] === v).map(([, d]) => d),
    randomBytes: (n) => new Uint8Array(n).map((_, i) => (i * 13 + (s.seq += 1) * 7) % 251),
    fetchImpl: async (url, o = {}) => {
      if (o.method === 'POST') { s.calls++; s.sent = JSON.parse(o.body); return { ok: true, json: async () => ({ payment_session_id: 'sess' }) }; }
      const id = url.split('/pg/orders/')[1], d = s.docs.get('cinemaOrders/' + id);
      return { ok: true, json: async () => ({ order_id: id, order_currency: 'INR', order_amount: d.totalPaise / 100 * s.cf.factor, order_status: s.cf.status }) };
    },
  });
  s.call = async (path, { as, body } = {}) => {
    const u = new URL('https://api.test/' + path);
    const r = await h(new Request(u, { method: body ? 'POST' : 'GET', headers: as ? { authorization: 'Bearer ' + as } : {}, body: body ? JSON.stringify(body) : undefined }), s.env, u.pathname.slice(1));
    const buf = Buffer.from(await r.arrayBuffer()); let j = null; try { j = JSON.parse(buf); } catch { /* binary */ }
    return { status: r.status, buf, j, text: buf.toString(), headers: r.headers };
  };
  s.buy = async (as, pack = 'film') => { const o = await s.call('cinema/order', { as, body: { pack, name: 'Asha Rawat', phone: '9876543210' } }); assert.equal(o.status, 200, o.text); assert.equal((await s.call('cinema/order/' + o.j.orderId + '/status', { as })).j.status, 'paid'); return o.j.orderId; };
  return s;
}
const strip = (u) => u.replace(/^https:\/\/[^/]+\//, '');

test('prices: launch price until 31 January 2027 IST, then the later price; the browser cannot set one', async () => {
  assert.deepEqual(Object.values(PACKS).map((p) => [pricePaise(p, FEST_ENDS_MS), pricePaise(p, FEST_ENDS_MS + 1)]), [[4900, 9900], [14900, 24900], [29900, 49900], [999900, 999900]]);
  const s = await rig(), o = await s.call('cinema/order', { as: 'user-a', body: { pack: 'film', name: 'Asha Rawat', phone: '9876543210', totalPaise: 1, uid: 'user-z' } });
  assert.equal(o.j.totalPaise, 4900); assert.equal(s.sent.order_amount, 49);
  assert.equal(s.docs.get('cinemaOrders/' + o.j.orderId).uid, 'user-a', 'bought on the signed-in account');
});

test('no payment is taken when signed out, closed, not ready, wrong environment, or already owned', async () => {
  const s = await rig(), b = { pack: 'film', name: 'Asha Rawat', phone: '9876543210' };
  assert.equal((await s.call('cinema/order', { body: b })).status, 401);
  assert.equal((await s.call('cinema/order', { as: 'forged', body: b })).status, 401);
  assert.equal((await s.call('cinema/order', { as: 'user-a', body: { ...b, pack: 'learn' } })).j.error, 'not_ready', 'tutorial not uploaded');
  assert.equal((await s.call('cinema/order', { as: 'user-a', body: { ...b, pack: '__proto__' } })).status, 422);
  s.docs.set('config/cinema', { enabled: true, environment: 'live' }); assert.equal((await s.call('cinema/order', { as: 'user-a', body: b })).status, 503);
  s.docs.delete('config/cinema'); assert.equal((await s.call('cinema/order', { as: 'user-a', body: b })).status, 503);
  assert.equal(s.calls, 0);
  s.docs.set('config/cinema', { enabled: true, environment: 'sandbox' }); await s.buy('user-a');
  assert.equal((await s.call('cinema/order', { as: 'user-a', body: b })).j.error, 'already_yours'); assert.equal(s.calls, 1);
});

test('a paid order plays; pieces are encrypted and need the right key', async () => {
  const s = await rig(); await s.buy('user-a');
  const v = (await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).j;
  assert.equal(v.stamp, 'user-a@example.com');
  const master = await s.call(strip(v.src)); assert.equal(master.status, 200); assert.match(master.text, /RESOLUTION=854x480/);
  const t = v.src.split('?t=')[1], list = (await s.call('cinema/hls/' + F + '/480p.m3u8?t=' + t)).text;
  assert.equal((list.match(/#EXTINF/g) || []).length, segs.length); assert.match(list, /\/cinema\/key\/lauh-mukut\/480p\/1",IV=0x0+1f\n/);
  assert.doesNotMatch(list + master.text, new RegExp(SEED));
  for (const n of [0, 31]) {
    const piece = (await s.call('cinema/hls/' + F + '/480p/' + n + '.ts?t=' + t)).buf; assert.doesNotMatch(piece.toString('latin1'), /PIECE/);
    const k = await s.call('cinema/key/' + F + '/480p/' + Math.floor(n / KEY_EVERY) + '?sid=' + v.sid, { as: 'user-a' });
    assert.equal(k.buf.length, 16); assert.match(k.headers.get('cache-control'), /no-store/);
    const d = createDecipheriv('aes-128-cbc', k.buf, Buffer.from(segmentIv(n), 'hex')); assert.equal(Buffer.concat([d.update(piece), d.final()]).toString(), 'PIECE' + n);
  }
  assert.equal((await s.call('cinema/key/' + F + '/480p/9?sid=' + v.sid, { as: 'user-a' })).status, 404);
  assert.equal((await s.call('cinema/hls/' + F + '/480p/0.ts?t=nope')).status, 403);
});

test('a shared link gives nobody else a key; a second screen stops the first', async () => {
  const s = await rig(); await s.buy('user-a');
  const open = async () => (await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).j, one = await open(), k = (sid, as) => s.call('cinema/key/' + F + '/480p/0?sid=' + sid, { as });
  assert.equal((await k(one.sid)).status, 401); assert.equal((await k(one.sid, 'user-b')).status, 402); assert.equal((await k('', 'user-a')).status, 409);
  assert.equal((await s.call('cinema/session', { as: 'user-b', body: { asset: F } })).status, 402);
  assert.equal((await k(one.sid, 'user-a')).status, 200);
  const two = await open(); assert.notEqual(one.sid, two.sid);
  assert.equal((await k(one.sid, 'user-a')).status, 409); assert.equal((await k(two.sid, 'user-a')).status, 200);
  assert.equal((await s.call('cinema/beat', { as: 'user-a', body: { asset: F, sid: one.sid } })).status, 409);
  assert.equal((await s.call('cinema/beat', { as: 'user-a', body: { asset: F, sid: two.sid } })).status, 200);
});

test('access ends after 48 hours, and at once on a refund', async () => {
  const s = await rig(), id = await s.buy('user-a'), v = (await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).j;
  const key = () => s.call('cinema/key/' + F + '/480p/0?sid=' + v.sid, { as: 'user-a' });
  s.now = NOW + 48 * H - 1000; assert.equal((await key()).status, 200);
  s.now = NOW + 48 * H + 1; assert.equal((await key()).status, 402); assert.deepEqual((await s.call('cinema/me', { as: 'user-a' })).j.access, []);
  s.now = NOW + H; s.docs.get('cinemaOrders/' + id).status = 'refunded'; assert.equal((await key()).status, 402);
  const a = accessFrom([{ status: 'paid', pack: 'creator', paidAt: new Date(NOW).toISOString() }, { status: 'awaiting_payment', pack: 'film', paidAt: null }], NOW + 72 * H);
  assert.deepEqual(Object.keys(a).sort(), ['lauh-mukut-prompts', 'lauh-mukut-tutorial']);
});

test('payment: unpaid or wrong amounts open nothing; others cannot read an order; webhook must be signed', async () => {
  const s = await rig({ cf: { status: 'ACTIVE', factor: 1 } }), o = (await s.call('cinema/order', { as: 'user-a', body: { pack: 'film', name: 'Asha Rawat', phone: '9876543210' } })).j.orderId;
  const st = (as) => s.call('cinema/order/' + o + '/status', { as }), hook = () => s.call('cinema/cashfree/webhook', { body: { type: 'PAYMENT_SUCCESS_WEBHOOK', data: { order: { order_id: o } } } });
  assert.equal((await st('user-a')).j.status, 'awaiting_payment'); assert.equal((await st('user-b')).status, 404);
  s.cf = { status: 'PAID', factor: 0.5 }; assert.equal((await st('user-a')).status, 409); assert.deepEqual((await s.call('cinema/me', { as: 'user-a' })).j.access, []);
  s.cf.factor = 1; s.sign = false; assert.equal((await hook()).status, 401); assert.equal(s.docs.get('cinemaOrders/' + o).status, 'awaiting_payment');
  s.sign = true; assert.equal((await hook()).j.state, 'paid'); const at = s.docs.get('cinemaOrders/' + o).paidAt;
  s.now += H; await hook(); assert.equal(s.docs.get('cinemaOrders/' + o).paidAt, at, 'a repeat never extends the rental');
});

test('notes carry the buyer; the catalogue leaks nothing; plans do not include the film', async () => {
  const s = await rig();
  assert.equal((await s.call('cinema/notes', { as: 'user-a' })).status, 402);
  s.docs.set('cinemaOrders/x', { uid: 'user-a', status: 'paid', pack: 'creator', paidAt: new Date(NOW).toISOString() });
  s.records['cinema-notes/lauh-mukut.md'] = '# Shots\nA\n## Sound\nB';
  assert.equal((await s.call('cinema/notes', { as: 'user-a' })).j.text.match(/user-a@example\.com/g).length, 4);
  assert.match(stampNotes('x', 'me'), /Licensed to me/);
  const c = await s.call('cinema/catalogue'); assert.deepEqual(c.j.packs.map((p) => p.ready), [true, false, false, false]); assert.doesNotMatch(c.text, /cinema-keys|abab|assets/);
  assert.equal(c.j.premiereAt, '2027-01-15T12:30:00.000Z', 'Uttarayani, 6 pm IST by default'); s.docs.set('config/cinema', { enabled: false, environment: 'sandbox', premiereAt: '2027-01-16T18:00:00+05:30' });
  const c2 = await (await rig({ docs: s.docs })).call('cinema/catalogue'); assert.deepEqual([c2.j.open, c2.j.premiereAt], [false, '2027-01-16T12:30:00.000Z']);
  assert.ok(!SCREENINGS.some((x) => x.id === F));
  assert.ok(Object.values(PACKS).every((p) => p.assets.every((a) => ASSETS[a])));
});

test('wiring: routes, order limit and page files', async () => {
  const w = readFileSync('worker/worker.js', 'utf8'); assert.ok(w.indexOf("path.startsWith('cinema/hls/')") < w.indexOf('await abuseGuard('));
  assert.equal(routeKey('cinema/order', 'POST'), 'cinema-order'); assert.equal(routeKey('cinema/review', 'POST'), 'cinema-say'); assert.equal(routeKey('cinema/call', 'POST'), 'cinema-say'); assert.equal(routeKey('cinema/redeem', 'POST'), 'cinema-say'); assert.equal(await abuseGuard(new Request('https://a.test/', { method: 'POST' }), 'cinema/order', { match: async () => null, put: async () => {} }), null);
  const html = readFileSync('media-shop/cinema/index.html', 'utf8'), js = readFileSync('media-shop/cinema/cinema.js', 'utf8') + readFileSync('media-shop/cinema/player.js', 'utf8');
  for (const [, id] of js.matchAll(/\$\('([\w]+)'\)/g)) assert.match(html, new RegExp('id="' + id + '"'), id);
  assert.doesNotMatch(js, /innerHTML/);
});

test('reviews: buyers only, one per account, links wait for approval, full names never shown', async () => {
  assert.equal(reviewCheck(6, 'x'), null); assert.equal(reviewCheck('3.5', 'x'), null);
  assert.equal(reviewCheck(5, 'Loved the hudka scenes').status, 'published');
  for (const t of ['see www.spam.in', 'mail me a@b.co', 'call 98765 43210', 'http://x']) assert.equal(reviewCheck(4, t).status, 'pending', t);
  assert.equal(reviewCheck(4, 'a'.repeat(900)).text.length, 600); assert.doesNotMatch(reviewCheck(4, '<b>hi</b>').text, /[<>]/);
  assert.equal(reviewName('Asha Devi Rawat'), 'Asha R.'); assert.equal(reviewName(''), 'A viewer');
  const s = await rig();
  assert.equal((await s.call('cinema/review', { body: { stars: 5, text: 'x' } })).status, 401);
  assert.equal((await s.call('cinema/review', { as: 'user-a', body: { stars: 5, text: 'Great' } })).status, 403, 'has not bought');
  await s.buy('user-a'); s.now += 72 * H;   // viewing time is over, the right to review stays
  assert.equal((await s.call('cinema/review', { as: 'user-a', body: { stars: 9 } })).status, 422);
  assert.equal((await s.call('cinema/review', { as: 'user-a', body: { stars: 4, text: 'Beautiful songs', uid: 'user-z', status: 'published', name: 'Hacker' } })).j.status, 'published');
  await s.buy('user-b'); assert.equal((await s.call('cinema/review', { as: 'user-b', body: { stars: 1, text: 'visit www.bad.in' } })).j.status, 'pending');
  let r = (await s.call('cinema/reviews')).j;
  assert.deepEqual([r.count, r.average, r.reviews.length, r.reviews[0].name, r.reviews[0].text], [1, 4, 1, 'Asha R.', 'Beautiful songs']);
  assert.doesNotMatch(JSON.stringify(r), /user-a|example\.com|9876543210|bad\.in/);
  await s.call('cinema/review', { as: 'user-a', body: { stars: 2, text: 'Changed my mind' } });
  r = (await s.call('cinema/reviews')).j; assert.deepEqual([r.count, r.average], [1, 2], 'a second review replaces the first');
  assert.deepEqual(reviewSummary([{ status: 'pending', stars: 5 }, { status: 'published', stars: 0 }]), { count: 0, average: null, reviews: [] });
  assert.ok(everBought([{ status: 'paid', pack: 'learn' }], F)); assert.ok(!everBought([{ status: 'refunded', pack: 'film' }, { status: 'paid', pack: 'nope' }], F));
});

test('private call: high fixed price, monthly cap, one request per paid order, only for its buyers', async () => {
  assert.equal(PACKS.meet.festPaise, PACKS.meet.laterPaise); assert.ok(PACKS.meet.festPaise >= 500000);
  assert.equal(callRequest('', 'a long enough question'), null); assert.equal(callRequest('Sat 4pm', 'short'), null);
  assert.equal(limitedSold([{ status: 'paid', paidAt: new Date(NOW - 40 * 24 * H).toISOString() }, { status: 'paid', paidAt: new Date(NOW - H).toISOString() }, { status: 'awaiting_payment' }], NOW), 1);
  const s = await rig();
  s.media['cinema/lauh-mukut-tutorial/manifest.json'] = man; s.records['cinema-keys/lauh-mukut-tutorial.txt'] = SEED; s.records['cinema-notes/lauh-mukut.md'] = '# N';
  const ask = { times: 'Saturday after 4 pm IST', topic: 'How did you keep the faces consistent across shots?' };
  await s.buy('user-a', 'creator');
  assert.equal((await s.call('cinema/call', { as: 'user-a', body: ask })).status, 402, 'the cheaper packs carry no call');
  const id = await s.buy('user-b', 'meet'); assert.equal(s.sent.order_amount, 9999);
  assert.ok((await s.call('cinema/me', { as: 'user-b' })).j.access.some((a) => a.kind === 'call'));
  assert.equal((await s.call('cinema/session', { as: 'user-b', body: { asset: 'lauh-mukut-call' } })).status, 404, 'a call is not a video');
  assert.equal((await s.call('cinema/call', { as: 'user-b', body: { times: 'x', topic: 'y' } })).status, 422);
  const ok = await s.call('cinema/call', { as: 'user-b', body: ask }); assert.equal(ok.status, 200, ok.text);
  assert.deepEqual([s.docs.get('cinemaCalls/' + id).status, s.docs.get('cinemaCalls/' + id).uid], ['requested', 'user-b']);
  assert.equal((await s.call('cinema/call', { as: 'user-b', body: ask })).status, 409, 'one request per paid order');
  for (let i = 0; i < CALL_MONTHLY_MAX; i++) s.docs.set('cinemaOrders/m' + i, { uid: 'x' + i, status: 'paid', pack: 'meet', paidAt: new Date(NOW - H).toISOString() });
  const full = await s.call('cinema/order', { as: 'user-c', body: { pack: 'meet', name: 'Asha Rawat', phone: '9876543210' } });
  assert.deepEqual([full.status, full.j.error], [409, 'full']);
  s.docs.get('cinemaOrders/' + id).status = 'refunded';
  assert.ok(!(await s.call('cinema/me', { as: 'user-b' })).j.access.length, 'a refund closes everything');
});

test('advance booking: a ticket bought before the premiere cannot play early, and its 48 hours start at the premiere', async () => {
  const P = NOW + 5 * 24 * H, iso = new Date(P).toISOString();
  assert.equal(accessFrom([{ status: 'paid', pack: 'film', paidAt: new Date(NOW).toISOString() }], NOW, P)[F], P + 48 * H);
  assert.equal(accessFrom([{ status: 'paid', pack: 'film', paidAt: new Date(P + H).toISOString() }], P + H, P)[F], P + 49 * H, 'after the premiere the time starts at payment');
  const s = await rig(); s.docs.set('config/cinema', { enabled: true, environment: 'sandbox', premiereAt: iso });
  await s.buy('user-a');
  const me = (await s.call('cinema/me', { as: 'user-a' })).j.access[0]; assert.deepEqual([me.opensAt, me.endsAt], [iso, new Date(P + 48 * H).toISOString()]);
  const early = await s.call('cinema/session', { as: 'user-a', body: { asset: F } }); assert.deepEqual([early.status, early.j.error], [403, 'not_yet']);
  assert.equal((await s.call('cinema/order', { as: 'user-a', body: { pack: 'film', name: 'Asha Rawat', phone: '9876543210' } })).j.error, 'already_yours', 'no double booking');
  s.now = P + H; assert.equal((await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).status, 200);
  assert.equal((await s.call('cinema/me', { as: 'user-a' })).j.access[0].opensAt, null);
  s.now = P + 49 * H; assert.equal((await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).status, 402, '48 hours from the premiere, then closed');
});

test('group pass: valid code gives the film once per account, stops at its cap, and can be switched off', async () => {
  assert.equal(passCode(' kgp-fest 27 '), 'KGPFEST27'); assert.equal(passCode('ab'), ''); assert.equal(passCode('<script>'), 'SCRIPT');
  assert.ok(passUsable({ active: true, pack: 'film', max: 500 }, NOW)); assert.ok(!passUsable({ active: true, pack: 'meet', max: 5 }, NOW), 'a pass never gives a paid call');
  assert.ok(!passUsable({ active: true, pack: 'film', max: 500, expiresAt: new Date(NOW - 1).toISOString() }, NOW)); assert.ok(!passUsable({ active: false, pack: 'film', max: 5 }, NOW)); assert.ok(!passUsable({ active: true, pack: 'film', max: 99999 }, NOW));
  const s = await rig(); s.docs.set('cinemaPasses/KGPFEST27', { active: true, pack: 'film', max: 2, label: 'Fest pass' });
  assert.equal((await s.call('cinema/redeem', { body: { code: 'KGPFEST27' } })).status, 401);
  assert.equal((await s.call('cinema/redeem', { as: 'user-a', body: { code: 'NOSUCHCODE' } })).status, 404);
  assert.equal((await s.call('cinema/redeem', { as: 'user-a', body: { code: '!!' } })).status, 422);
  const ok = await s.call('cinema/redeem', { as: 'user-a', body: { code: 'kgpfest27', name: 'Asha Rawat', totalPaise: 1, pack: 'meet', status: 'x' } }); assert.equal(ok.status, 200, ok.text);
  const o = s.docs.get('cinemaOrders/' + ok.j.orderId); assert.deepEqual([o.pack, o.totalPaise, o.status, o.passCode, o.uid], ['film', 0, 'paid', 'KGPFEST27', 'user-a']);
  assert.deepEqual((await s.call('cinema/me', { as: 'user-a' })).j.access.map((a) => a.id), [F], 'the film only');
  assert.equal((await s.call('cinema/session', { as: 'user-a', body: { asset: F } })).status, 200);
  assert.equal((await s.call('cinema/redeem', { as: 'user-a', body: { code: 'KGPFEST27' } })).j.error, 'already_used');
  await s.buy('user-b'); assert.equal((await s.call('cinema/redeem', { as: 'user-b', body: { code: 'KGPFEST27' } })).j.error, 'already_yours');
  assert.equal((await s.call('cinema/redeem', { as: 'user-c', body: { code: 'KGPFEST27' } })).status, 200);
  assert.equal((await s.call('cinema/redeem', { as: 'user-d', body: { code: 'KGPFEST27' } })).j.error, 'full');
  s.docs.get('cinemaPasses/KGPFEST27').active = false; s.docs.get('cinemaPasses/KGPFEST27').max = 50;
  assert.equal((await s.call('cinema/redeem', { as: 'user-d', body: { code: 'KGPFEST27' } })).status, 404, 'switched off');
  s.docs.set('config/cinema', { enabled: false, environment: 'sandbox' }); s.docs.get('cinemaPasses/KGPFEST27').active = true;
  assert.equal((await s.call('cinema/redeem', { as: 'user-d', body: { code: 'KGPFEST27' } })).status, 503, 'closed cinema gives nothing');
});
