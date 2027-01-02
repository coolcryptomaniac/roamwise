import test from 'node:test';
import assert from 'node:assert/strict';
import { createCinemaHandler } from '../worker/handlers/cinema.js';
import { filmTicket, filmTime } from '../worker/lib/cinema-core.js';
import { mailFor } from '../worker/lib/cinema-mail.js';

const H = 3600000, D = 24 * H, NOW = Date.parse('2027-01-22T10:00:00Z'), F = 'lauh-mukut', B = { pack: 'film', name: 'Asha Rawat', phone: '9876543210' };
const MAN = JSON.stringify({ v: 1, seconds: 350, variants: [{ name: '480p', bandwidth: 9e5, width: 854, height: 480, segments: Array(35).fill(10) }] });
const bucket = (f) => ({ get: async (k) => (k in f ? { body: f[k], text: async () => String(f[k]) } : null) });
function rig() {
  const s = { now: NOW, seq: 0, cf: {}, refunds: {}, refundOk: true, sent: [], mails: [], docs: new Map([['admins/boss', {}], ['config/cinema', { enabled: true, environment: 'sandbox' }]]) };
  s.env = { CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'x'.repeat(32), CASHFREE_ENV: 'sandbox', WALLET_LINK_SECRET: 'w'.repeat(64), MEDIA: bucket({ ['cinema/' + F + '/manifest.json']: MAN }), RECORDS: bucket({ ['cinema-keys/' + F + '.txt']: 'ab'.repeat(32) }) };
  const all = (c) => [...s.docs].filter(([k]) => k.startsWith(c + '/')).map(([k, d]) => ({ id: k.split('/')[1], ...d })), ok = (d) => ({ ok: true, status: 200, json: async () => d });
  const h = createCinemaHandler({
    context: async () => ({ t: 't', p: 'p' }), now: () => s.now, webhookOk: async () => true, verify: async (t) => ({ uid: t, email: t + '@example.com' }),
    getDoc: async (_e, _t, _p, k) => (s.docs.has(k) ? { ...s.docs.get(k) } : null), deleteDocument: async (_e, _t, _p, k) => s.docs.delete(k),
    createDocIfAbsent: async (_e, _t, _p, c, id, v) => { await null; if (s.failCreate === c) { s.failCreate = ''; throw new Error('down'); } if (s.docs.has(c + '/' + id)) return false; s.docs.set(c + '/' + id, { ...v }); return true; },
    updateDoc: async (_e, _t, _p, k, v) => { s.docs.set(k, { ...s.docs.get(k), ...v }); },
    queryEqualsString: async (_e, _t, _p, c, f, v, n = 300) => all(c).filter((d) => d[f] === v).slice(0, n), countEquals: async () => 0,
    sendMail: async (_e, m) => { s.mails.push(m); return { ok: true }; }, randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    fetchImpl: async (url, o = {}) => {
      const r = /\/pg\/orders\/([^/]+)\/refunds$/.exec(url);
      if (r && o.method === 'POST') { if (!s.refundOk) return { ok: false, status: 400, json: async () => ({ message: 'insufficient balance' }) }; const b = JSON.parse(o.body); s.sent.push(b); (s.refunds[r[1]] ||= []).push({ refund_status: 'PENDING', refund_amount: b.refund_amount }); return ok({ refund_status: 'PENDING' }); }
      if (r) return ok(s.refunds[r[1]] || []);
      if (o.method === 'POST') { if (s.setupFails) return { ok: false, status: 500, json: async () => ({}) }; return ok({ payment_session_id: 'sess' }); }
      const id = url.split('/pg/orders/')[1]; return ok({ order_id: id, order_currency: 'INR', order_amount: s.docs.get('cinemaOrders/' + id).totalPaise / 100, order_status: s.cf[id] || 'ACTIVE' });
    },
  });
  s.cron = () => h.cron(s.env);
  s.call = async (path, as, body) => { const u = new URL('https://api.test/' + path), r = await h(new Request(u, { method: body ? 'POST' : 'GET', headers: as ? { authorization: 'Bearer ' + as } : {}, body: body ? JSON.stringify(body) : undefined }), s.env, u.pathname.slice(1)); return { status: r.status, j: await r.json().catch(() => null) }; };
  s.hook = (id, type = 'PAYMENT_SUCCESS_WEBHOOK') => s.call('cinema/cashfree/webhook', null, type[0] === 'P' ? { type, data: { order: { order_id: id } } } : { type, data: { refund: { order_id: id, refund_status: 'SUCCESS' } } });
  s.order = (as, b = {}) => s.call('cinema/order', as, { ...B, ...b });
  s.buy = async (as, b) => { const o = await s.order(as, b); assert.equal(o.status, 200, JSON.stringify(o.j)); s.cf[o.j.orderId] = 'PAID'; await s.hook(o.j.orderId); return o.j.orderId; };
  s.play = (as) => s.call('cinema/session', as, { asset: F }); s.me = async (as) => (await s.call('cinema/me', as)).j; s.doc = (k) => s.docs.get(k);
  s.make = (b) => s.call('cinema/admin/pass', 'boss', { pack: 'film', count: 1, days: 30, label: 'Ravi, WhatsApp', ...b }); s.redeem = (as, code) => s.call('cinema/redeem', as, { code }); s.act = (id, act) => s.call('cinema/admin/order', 'boss', { id, act });
  return s;
}

test('a ticket waits 30 days for the first Play, then runs 48 hours; the running one counts before a spare one', async () => {
  const at = (ms) => new Date(ms).toISOString(), o = { status: 'paid', pack: 'film', paidAt: at(NOW) };
  assert.deepEqual([filmTime(o).end - NOW, filmTime({ ...o, startedAt: at(NOW + 9 * D) }).end - NOW], [30 * D, 9 * D + 48 * H]);
  assert.equal(filmTicket([o, { ...o, id: 'run', startedAt: at(NOW) }], NOW + H).order.id, 'run'); assert.equal(filmTicket([o], NOW + 31 * D), null); assert.equal(filmTicket([{ ...o, gift: true }], NOW), null);
  const s = rig(); await s.buy('a'); s.now += 29 * D; assert.equal((await s.me('a')).access[0].started, false);
  assert.equal((await s.play('a')).status, 200); s.now += 47 * H; assert.equal((await s.play('a')).status, 200); s.now += 2 * H; assert.equal((await s.play('a')).status, 402);
  const t = rig(); await t.buy('b'); t.now += 31 * D; assert.equal((await t.play('b')).status, 402, 'never started');
});

test('a second ticket does not run on by itself when the first one ends', async () => {
  const s = rig(); await s.buy('a'); const v = (await s.play('a')).j, code = (await s.make()).j.codes[0]; s.now += 30 * H;
  s.docs.set('cinemaOrders/RWC-AAAAAAAAAAAA', { orderId: 'RWC-AAAAAAAAAAAA', uid: 'a', status: 'paid', pack: 'film', paidAt: new Date(s.now).toISOString(), totalPaise: 0 }); assert.ok(code);
  s.now += 30 * H; assert.equal((await s.call('cinema/beat', 'a', { asset: F, sid: v.sid })).status, 402); assert.ok(!s.doc('cinemaOrders/RWC-AAAAAAAAAAAA').startedAt);
  assert.equal((await s.play('a')).status, 200); assert.ok(s.doc('cinemaOrders/RWC-AAAAAAAAAAAA').startedAt);
});

test('paid on WhatsApp: one payment reference makes one code, for one person; a stopped code opens nothing', async () => {
  const s = rig(), up = { method: 'upi', rupees: 49, ref: '4271 8890 1234', phone: '98765 43210' };
  assert.equal((await s.call('cinema/admin/pass', 'a', { ...up })).status, 403); assert.equal((await s.make({ ...up, ref: '' })).j.error, 'ref_needed'); assert.equal((await s.make({ ...up, rupees: 0 })).status, 422);
  const c = (await s.make(up)).j.codes[0], again = await s.make({ ...up, label: 'Someone else' }); assert.deepEqual([again.j.error, /Ravi/.test(again.j.message)], ['ref_used', true]);
  assert.deepEqual([s.doc('cinemaPasses/' + c).paise, s.doc('cinemaPasses/' + c).phone], [4900, '9876543210']);
  const r = await Promise.all(['a', 'b', 'c'].map((u) => s.redeem(u, c))); assert.equal(r.filter((x) => x.status === 200).length, 1, 'three at once: one gets in');
  const who = 'abc'[r.findIndex((x) => x.status === 200)]; assert.equal((await s.redeem(who, c)).j.error, 'already_used'); assert.equal((await s.play(who)).status, 200);
  const d = (await s.make()).j.codes[0]; await s.call('cinema/admin/pass', 'boss', { act: 'stop', code: d }); assert.equal((await s.redeem('d', d)).status, 404);
  const f = await s.call('cinema/admin/find?q=9876543210', 'boss'); assert.equal(f.j.codes[0].usedBy, who + '@example.com'); assert.equal((await s.call('cinema/admin/find?q=' + c, 'a')).status, 403);
});

test('a code is never lost when saving fails half way: the same person tries again and gets in', async () => {
  const s = rig(), c = (await s.make()).j.codes[0]; s.failCreate = 'cinemaOrders'; assert.equal((await s.redeem('a', c)).status, 503);
  assert.equal((await s.redeem('b', c)).j.error, 'full'); assert.equal((await s.redeem('a', c)).status, 200); assert.equal((await s.play('a')).status, 200);
});

test('group code: 60 students press at once for 25 places; exactly 25 get in, and a cancelled place is free again', async () => {
  const s = rig(); assert.equal((await s.make({ group: true, max: 25, code: 'FEST' })).status, 422); assert.equal((await s.make({ group: true, max: 25, pack: 'learn' })).status, 422);
  const c = (await s.make({ group: true, max: 25, code: 'HILLFEST27' })).j.codes[0], r = await Promise.all(Array.from({ length: 60 }, (_, i) => s.redeem('u' + i, c)));
  assert.equal(r.filter((x) => x.status === 200).length, 25); assert.equal((await s.redeem('late', c)).j.error, 'full');
  const first = r.find((x) => x.status === 200).j.orderId; await s.act(first, 'cancel'); assert.equal((await s.redeem('late', c)).status, 200);
});

test('gift: the buyer gets a code and no film; two payment messages make one code; a refund ends the gift', async () => {
  const s = rig(); await s.buy('a'); const id = await s.buy('a', { gift: true }); await s.hook(id); const code = s.doc('cinemaOrders/' + id).giftCode; assert.match(code, /^LG/);
  assert.equal((await s.call('cinema/order/' + id + '/status', 'a')).j.giftCode, code); assert.deepEqual((await s.me('a')).gifts.map((g) => [g.code, g.used]), [[code, false]]); assert.match(s.mails.at(-1).text, new RegExp('#code=' + code));
  assert.equal((await s.call('cinema/order', 'a', { ...B, pack: 'meet', gift: true })).j.error, 'no_gift');
  assert.equal((await s.redeem('b', code)).status, 200); assert.equal((await s.play('b')).status, 200); assert.equal((await s.me('a')).gifts[0].used, true);
  await s.act(id, 'refund'); assert.equal((await s.play('b')).status, 402); assert.equal(s.doc('cinemaPasses/' + code).active, false);
});

test('refund: sent once to the payment method, closes the ticket, tells the buyer; a refusal changes nothing', async () => {
  const s = rig(), id = await s.buy('a'); s.refundOk = false; assert.equal((await s.act(id, 'refund')).j.error, 'refund_failed'); assert.equal((await s.play('a')).status, 200);
  s.refundOk = true; assert.equal((await s.act(id, 'cancel')).j.error, 'use_refund'); assert.equal((await s.act(id, 'refund')).status, 200); assert.deepEqual([s.sent.length, s.sent[0].refund_amount], [1, 49]); assert.equal((await s.play('a')).status, 402); assert.match(s.mails.at(-1).subject, /refund/);
  assert.equal((await s.act(id, 'refund')).status, 409); assert.equal(s.sent.length, 1); assert.equal((await s.hook(id)).j.ignored, true, 'a late payment message does not open it again');
  const b = await s.buy('b'); s.refunds[b] = [{ refund_status: 'SUCCESS', refund_amount: 20 }]; await s.hook(b, 'REFUND_STATUS_WEBHOOK'); assert.equal(s.doc('cinemaOrders/' + b).status, 'paid', 'part of the money is not the whole ticket');
  s.refunds[b].push({ refund_status: 'SUCCESS', refund_amount: 29 }); await s.hook(b, 'REFUND_STATUS_WEBHOOK'); assert.equal(s.doc('cinemaOrders/' + b).status, 'refunded', 'refunds made in the Cashfree dashboard count too');
  const c = (await s.make()).j.codes[0], o = (await s.redeem('c', c)).j.orderId; assert.equal((await s.act(o, 'refund')).j.error, 'no_refund'); assert.equal((await s.act(o, 'cancel')).status, 200); assert.equal((await s.play('c')).status, 402);
});

test('support: a fresh 48 hours, and moving a ticket to another account', async () => {
  const s = rig(), id = await s.buy('a'); await s.play('a'); s.now += 60 * H; assert.equal((await s.play('a')).status, 402); await s.act(id, 'again'); assert.equal((await s.play('a')).status, 200);
  const t = rig(), x = await t.buy('wrong'), m = (await t.act(x, 'switch')).j.code; assert.equal((await t.play('wrong')).status, 402); assert.equal((await t.redeem('right', m)).status, 200); assert.equal((await t.play('right')).status, 200);
  await t.act(x, 'refund'); assert.equal((await t.play('right')).status, 402, 'a refund after moving closes the moved ticket');
  assert.equal((await t.call('cinema/admin/order', 'wrong', { id: x, act: 'again' })).status, 403);
});

test('payments nobody came back for: found by the timer; late money still opens the ticket; paying twice is flagged', async () => {
  const s = rig(), a = (await s.order('a')).j.orderId, b = (await s.order('b')).j.orderId; s.cf[a] = 'PAID'; s.now += H; await s.cron();
  assert.deepEqual([s.doc('cinemaOrders/' + a).status, s.doc('cinemaOrders/' + b).status], ['paid', 'expired']); assert.equal(s.mails.length, 1);
  s.cf[b] = 'PAID'; await s.hook(b); assert.equal((await s.play('b')).status, 200);
  s.setupFails = true; assert.equal((await s.order('c')).status, 502); const c = [...s.docs.values()].find((o) => o.uid === 'c'); s.cf[c.orderId] = 'PAID'; assert.equal((await s.me('c')).access.length, 1, 'set-up seemed to fail, money came anyway'); s.setupFails = false;
  const one = (await s.order('d')).j.orderId; s.now += 21 * 60000; const two = (await s.order('d')).j.orderId; s.cf[one] = s.cf[two] = 'PAID'; await s.hook(one); await s.hook(two);
  const f = (await s.call('cinema/admin/find?q=attention', 'boss')).j.orders; assert.deepEqual(f.map((o) => [o.id, o.attention]), [[two, 'paid_twice']]); await s.act(two, 'refund'); assert.equal((await s.play('d')).status, 200, 'the first one still plays');
});

test('emails say how the time works and never call a receipt a GST invoice', () => {
  const o = { name: 'Asha', email: 'a@b.in', orderId: 'RWC-1', label: 'Film', totalPaise: 4900 };
  for (const x of [o, { ...o, preorder: true }, { ...o, passCode: 'LM1' }]) { const t = mailFor('thanks', x, NOW).text; assert.match(t, /30 days/); assert.match(t, /press Play/); assert.doesNotMatch(t, /from your payment|start then/); }
  assert.match(mailFor('thanks', o, NOW).text, /not a GST invoice/); assert.match(mailFor('refund', o, NOW).text, /Rs 49/);
});
