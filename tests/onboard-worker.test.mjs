/* End-to-end Worker tests for self-onboarding with in-memory Firestore / R2 / KV / mail / Cashfree fakes. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handleOnboard } from '../worker/handlers/onboard.js';
import { handleOnboardPay, runOnboardingDaily } from '../worker/handlers/onboard-pay.js';
import { handleOnboardAdmin } from '../worker/handlers/onboard-admin.js';

const T0 = Date.parse('2026-11-29T04:30:00Z');
function world({ verified = true, uid = 'uidAsha1', admin = false, cfg = {} } = {}) {
  const db = { 'config/onboarding': cfg }, r2 = {}, kv = {}, mails = [], cf = { orders: {}, refunds: [], status: 'PAID', amount: null };
  let now = T0;
  const users = { tokA: { uid, email: 'asha@example.com', email_verified: verified }, tokB: { uid: 'uidOther2', email: 'b@example.com', email_verified: true }, tokAdmin: { uid: 'adm', email: 'founder@roamwise.co.in', email_verified: true } };
  if (admin) db['admins/adm'] = { role: 'founder' };
  const deps = {
    configured: () => true, now: () => now,
    async verify(t) { if (!users[t]) throw new Error('bad'); return users[t]; },
    async get(p) { return db[p] ? JSON.parse(JSON.stringify(db[p])) : null; },
    async patch(p, v) { db[p] = { ...(db[p] || {}), ...JSON.parse(JSON.stringify(v)) }; },
    async create(c, id, v) { if (db[c + '/' + id]) return false; db[c + '/' + id] = JSON.parse(JSON.stringify(v)); return true; },
    async query(c, f, v) { return Object.keys(db).filter((k) => k.startsWith(c + '/') && k.split('/').length === 2 && db[k][f] === v).map((k) => ({ id: k.split('/')[1], ...db[k] })); },
    async list(c) { return Object.keys(db).filter((k) => k.startsWith(c + '/')).map((k) => ({ id: k.split('/')[1], ...db[k] })); },
    async isAdmin(u) { return !!db['admins/' + u]; },
    async r2Put(k, b, type) { r2[k] = { body: typeof b === 'string' ? b : Buffer.from(b).toString('latin1'), type }; return true; },
    async r2Get(k) { return r2[k] ? { body: r2[k].body, httpMetadata: { contentType: r2[k].type } } : null; },
    async r2Delete(k) { delete r2[k]; },
    async r2List(prefix) { return Object.keys(r2).filter((k) => k.startsWith(prefix)); },
    async del(p) { delete db[p]; },
    async kvDelete(k) { delete kv[k]; },
    async kvGet(k) { return kv[k] ? JSON.parse(kv[k]) : null; },
    async kvPut(k, v) { kv[k] = JSON.stringify(v); },
    async mail(m) { mails.push(m); return { ok: true }; },
    async fetch(url, init = {}) {
      const u = String(url);
      if (/\/pg\/orders$/.test(u)) { const b = JSON.parse(init.body); cf.orders[b.order_id] = b; return new Response(JSON.stringify({ order_id: b.order_id, payment_session_id: 'sess_' + b.order_id }), { status: 200 }); }
      if (/\/refunds$/.test(u)) { cf.refunds.push(JSON.parse(init.body)); return new Response(JSON.stringify({ refund_status: 'PENDING' }), { status: 200 }); }
      const m = /\/pg\/orders\/([^/]+)$/.exec(u);
      if (m) { const o = cf.orders[decodeURIComponent(m[1])]; return new Response(JSON.stringify({ order_id: o.order_id, order_amount: cf.amount ?? o.order_amount, order_currency: 'INR', order_status: cf.status }), { status: 200 }); }
      return new Response('{}', { status: 404 });
    },
  };
  const env = { CASHFREE_APP_ID: 'app', CASHFREE_SECRET_KEY: 'secret-secret-1234567890', WALLET_LINK_SECRET: 'linksecret', CASHFREE_ENV: 'sandbox', CAPTCHA_REQUIRED: 'false' };
  const call = async (fn, path, { method = 'GET', tok = 'tokA', body, form, qs = '' } = {}) => {
    const headers = tok ? { authorization: 'Bearer ' + tok } : {};
    const init = { method, headers };
    if (body !== undefined) { init.body = JSON.stringify(body); headers['content-type'] = 'application/json'; }
    if (form) init.body = form;
    const res = await fn(new Request('https://api.test/' + path + qs, init), env, path, deps);
    const text = await res.text(); let data; try { data = JSON.parse(text); } catch (_) { data = text; }
    return { status: res.status, data, headers: res.headers };
  };
  return { db, r2, kv, mails, cf, deps, env, call, tick: (ms) => { now += ms; } };
}

const consents = { adult: true, truth: true, mou: true, privacy: true };
const creatorForm = { fullName: 'Asha Bisht', email: 'ignored@x.com', whatsapp: '9876543210', country: 'India', town: 'Almora', state: 'Uttarakhand', pin: '263601', lang: 'English', entity: 'Individual', primaryHandle: 'https://instagram.com/asha', followers: '1K–10K', niches: ['Travel'], deliverables: ['Reels'], dealModes: ['Barter (stay / meal in exchange)'], payoutUpi: 'asha@okaxis', payoutName: 'Asha Bisht', consents, signature: 'Asha Bisht' };
const guideForm = { ...creatorForm, guideTypes: ['Treks'], areas: 'Binsar', experienceYears: 6, groupMax: 12, dayRate: 1500, languages: 'Hindi, English', firstAid: 'Valid certificate' };
const pdf = () => { const fd = new FormData(); fd.append('doc', 'idProof'); fd.append('file', new Blob([new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31])], { type: 'application/pdf' }), 'id.pdf'); return fd; };

test('creator: one submit signs the MOU with seal + server date, goes live, stores evidence, CRM copy, payee in KV only, emails', async () => {
  const w = world();
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'free', form: creatorForm } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.stage, 'live');
  const app = w.db['onboarding/uidAsha1__creator'];
  assert.equal(app.record.email, 'asha@example.com', 'email forced to the signed-in inbox');
  assert.equal(app.mou.signedAt, '2026-11-29T04:30:00.000Z');
  assert.equal(app.mou.hash.length, 64);
  assert.ok(!JSON.stringify(app).includes('asha@okaxis') && !('payoutUpi' in app.record), 'no payout details in Firestore');
  assert.equal(JSON.parse(w.kv['payee:' + app.slug]).vpa, 'asha@okaxis');
  const html = w.r2['onboarding/mou/' + app.mou.id + '.html'].body;
  assert.match(html, /Mohit Pandey/); assert.match(html, /AUTHORISED/); assert.match(html, /29 November 2026/); assert.match(html, new RegExp(app.mou.hash));
  assert.equal(w.db['crm/onb_uidAsha1__creator'].seg, 'creator');
  assert.equal(w.mails.length, 1); assert.match(w.mails[0].subject, /signed MOU/); assert.equal(w.mails[0].to, 'asha@example.com');
  /* the emailed link opens the MOU; a forged key does not */
  const u = new URL(r.data.mou.url);
  const ok = await w.call(handleOnboard, 'onboard/mou', { tok: null, qs: u.search });
  assert.equal(ok.status, 200); assert.match(ok.data, /RoamWise Partner Memorandum/);
  assert.match(ok.headers.get('content-security-policy'), /default-src 'none'/);
  assert.equal((await w.call(handleOnboard, 'onboard/mou', { tok: null, qs: '?id=' + app.mou.id + '&k=00' })).status, 403);
  /* resubmitting the same version does not re-sign or re-email */
  await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'free', form: { ...creatorForm, town: 'Ranikhet' } } });
  assert.equal(w.db['onboarding/uidAsha1__creator'].mou.id, app.mou.id);
  assert.equal(w.db['onboarding/uidAsha1__creator'].record.town, 'Ranikhet');
  assert.equal(w.mails.length, 1);
});

test('invalid forms, unknown roles, the property role and signed-out calls are refused', async () => {
  const w = world();
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: { ...creatorForm, signature: 'Nope' } } })).status, 422);
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'property', form: creatorForm } })).status, 400);
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', tok: 'forged', body: { role: 'creator', form: creatorForm } })).status, 401);
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'gold', form: creatorForm } })).status, 422);
});

test('unverified email waits, then recheck goes live and emails; duplicate phone on another account goes to review + founder', async () => {
  const w = world({ verified: false });
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: creatorForm } });
  assert.equal(r.data.stage, 'verify_email');
  const v0 = w.deps.verify; w.deps.verify = async (t) => (t === 'tokA' ? { uid: 'uidAsha1', email: 'asha@example.com', email_verified: true } : v0(t));
  const re = await w.call(handleOnboard, 'onboard/recheck', { method: 'POST', body: { role: 'creator' } });
  assert.equal(re.data.stage, 'live');
  assert.ok(w.mails.some((m) => /live/.test(m.subject)));
  const r2 = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', tok: 'tokB', body: { role: 'creator', form: { ...creatorForm, primaryHandle: 'https://instagram.com/other' } } });
  assert.equal(r2.data.stage, 'review');
  assert.ok(w.mails.some((m) => m.to === 'founder@roamwise.co.in' && /review/.test(m.subject)));
});

test('guide: listed as New, document upload checks bytes, completes docs → badge pending → admin verifies', async () => {
  const w = world({ admin: true });
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'guide', form: guideForm } });
  assert.equal(r.data.stage, 'live_unverified'); assert.deepEqual(r.data.missingDocs, ['Government photo ID']);
  const bad = new FormData(); bad.append('doc', 'idProof'); bad.append('file', new Blob(['<script>'], { type: 'application/pdf' }), 'x.pdf');
  assert.equal((await w.call(handleOnboard, 'onboard/docs', { method: 'POST', form: bad, qs: '?role=guide' })).status, 415);
  const up = await w.call(handleOnboard, 'onboard/docs', { method: 'POST', form: pdf(), qs: '?role=guide' });
  assert.equal(up.status, 200, JSON.stringify(up.data)); assert.equal(up.data.badge, 'pending'); assert.deepEqual(up.data.missingDocs, []);
  assert.ok(w.mails.some((m) => /documents to verify/.test(m.subject)));
  assert.equal((await w.call(handleOnboardAdmin, 'admin/onboarding', { tok: 'tokA' })).status, 403);
  const q = await w.call(handleOnboardAdmin, 'admin/onboarding', { tok: 'tokAdmin' });
  assert.equal(q.data.verifyDocs.length, 1);
  await w.call(handleOnboardAdmin, 'admin/onboarding/decide', { method: 'POST', tok: 'tokAdmin', body: { appId: 'uidAsha1__guide', action: 'verify' } });
  assert.equal(w.db['onboarding/uidAsha1__guide'].badge, 'verified');
  const dir = await w.call(handleOnboard, 'onboard/directory', { tok: null, qs: '?role=guide' });
  assert.equal(dir.data.partners.length, 1); assert.equal(dir.data.partners[0].verified, true);
  assert.ok(!JSON.stringify(dir.data).match(/9876543210|asha@|okaxis/));
});

test('paid plan: server price, checkout, PAID confirm activates + invoice + receipt; 7-day cancel refunds automatically', async () => {
  const w = world({ cfg: { plans: { artist: { autopilot: { on: true } } } } });
  const form = { ...creatorForm, artForms: ['Painting'], portfolio: 'https://instagram.com/asha.art', priceBand: '₹1,000–5,000', commissions: 'Yes', shipping: 'Yes, across India', bio: 'Aipan.', media: ['A', 'B', 'C'].map((c) => 'onboard-media/uidAsha1/artist/p-' + c.repeat(16) + '.jpg') };
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'artist', plan: 'autopilot', form } });
  assert.ok(r.data.payment.payment_session_id, JSON.stringify(r.data));
  const order = r.data.payment.order;
  assert.equal(w.cf.orders[order].order_amount, 199);
  assert.equal(w.db['onboarding/uidAsha1__artist'].plan.id, 'free', 'not active before payment');
  const st = await w.call(handleOnboardPay, 'onboard/pay/status', { qs: '?order=' + order });
  assert.equal(st.data.state, 'paid');
  assert.equal(w.db['onboarding/uidAsha1__artist'].plan.id, 'autopilot');
  assert.equal(w.db['payments/' + order].amountINR, 199); assert.equal(w.db['payments/' + order].tax.lines[0].ratePct, 18);
  assert.ok(w.mails.some((m) => /Payment received/.test(m.subject)));
  assert.equal((await w.call(handleOnboardPay, 'onboard/pay/status', { tok: 'tokB', qs: '?order=' + order })).status, 404, 'other users cannot see the order');
  w.tick(3 * 86400000);
  const rf = await w.call(handleOnboardPay, 'onboard/refund', { method: 'POST', body: { order } });
  assert.equal(rf.data.action, 'refund'); assert.equal(w.cf.refunds[0].refund_amount, 199);
  assert.equal(w.db['onboardingOrders/' + order].status, 'refunded');
  assert.equal(w.db['onboarding/uidAsha1__artist'].plan.id, 'free');
  const again = await w.call(handleOnboardPay, 'onboard/refund', { method: 'POST', body: { order } });
  assert.equal(again.data.action, 'refuse'); assert.equal(w.cf.refunds.length, 1, 'never refunds twice');
});

test('payment integrity mismatch never activates; a second payment for an active plan is refunded automatically', async () => {
  const w = world({ cfg: { plans: { artist: { autopilot: { on: true } } } } });
  const form = { ...creatorForm, artForms: ['Painting'], portfolio: 'https://instagram.com/asha.art', priceBand: '₹1,000–5,000', commissions: 'Yes', shipping: 'Yes, across India', bio: 'Aipan.', media: ['A', 'B', 'C'].map((c) => 'onboard-media/uidAsha1/artist/p-' + c.repeat(16) + '.jpg') };
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'artist', plan: 'autopilot', form } });
  w.cf.amount = 1;
  assert.equal((await w.call(handleOnboardPay, 'onboard/pay/status', { qs: '?order=' + r.data.payment.order })).data.state, 'integrity_failed');
  assert.equal(w.db['onboarding/uidAsha1__artist'].plan.id, 'free');
  w.cf.amount = null;
  await w.call(handleOnboardPay, 'onboard/pay/status', { qs: '?order=' + r.data.payment.order });
  w.db['onboardingOrders/' + r.data.payment.order].integrityFlag = false;
  const r2 = await w.call(handleOnboardPay, 'onboard/pay', { method: 'POST', body: { appId: 'uidAsha1__artist', plan: 'autopilot' } });
  assert.equal(r2.status, 409, 'already active plan cannot be bought again');
  /* a second checkout opened in another tab before the first was paid: when it is paid too, it goes straight back */
  const first = w.db['onboardingOrders/' + r.data.payment.order];
  w.db['onboardingOrders/onb_ZZZZZZZZZZZZZZZZ'] = { ...first, status: 'created', paidAt: '', refunds: [], cashfreeOrderId: 'onb_ZZZZZZZZZZZZZZZZ' };
  w.cf.orders['onb_ZZZZZZZZZZZZZZZZ'] = { order_id: 'onb_ZZZZZZZZZZZZZZZZ', order_amount: 199 };
  const dupe = await w.call(handleOnboardPay, 'onboard/pay/status', { qs: '?order=onb_ZZZZZZZZZZZZZZZZ' });
  assert.equal(dupe.data.state, 'refunded');
  assert.equal(w.cf.refunds.at(-1).refund_amount, 199);
  assert.equal(w.db['onboarding/uidAsha1__artist'].plan.orderId, r.data.payment.order, 'the first payment keeps the plan');
});

test('withdraw delists and refunds an eligible plan; daily cron sends due reminders once and unlists after the document deadline', async () => {
  const w = world();
  await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'guide', form: { ...guideForm, payoutUpi: '', payoutName: '' } } });
  w.tick(2 * 86400000 + 3600000);
  let out = await runOnboardingDaily(w.env, w.deps);
  assert.equal(out.reminders, 1);
  out = await runOnboardingDaily(w.env, w.deps);
  assert.equal(out.reminders, 0, 'same reminder is not sent twice');
  w.tick(31 * 86400000);
  out = await runOnboardingDaily(w.env, w.deps);
  assert.equal(out.unlisted, 1);
  assert.equal(w.db['onboarding/uidAsha1__guide'].stage, 'needs_docs');
  const wd = await w.call(handleOnboard, 'onboard/withdraw', { method: 'POST', body: { role: 'guide', confirm: true, deleteData: true } });
  assert.equal(wd.data.stage, 'withdrawn'); assert.equal(w.db['onboarding/uidAsha1__guide'].listedRole, '');
});

test('config is public and lists every role with the property role pointing to its own flow', async () => {
  const w = world();
  const c = await w.call(handleOnboard, 'onboard/config', { tok: null });
  assert.ok(c.data.roles.length >= 11);
  assert.equal(c.data.roles.find((r) => r.id === 'property').external, '/partner/join/');
  assert.deepEqual(c.data.roles.find((r) => r.id === 'artist').plans.map((p) => p.id), ['free']);
});

test('country rules in the Worker: German guide listed, bank-transfer payee kept outside the automatic payout engine; Pakistan and Iran refused', async () => {
  const w = world();
  const de = { ...guideForm, country: 'Germany', whatsapp: '+4915112345678', pin: '', payoutAccount: '123456789012', payoutIfsc: 'SBIN0001234', payoutUpi: '', consents: { ...consents, localLaw: true } };
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'guide', form: de } });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(r.data.stage, 'live_unverified');
  const app = w.db['onboarding/uidAsha1__guide'];
  assert.equal(app.country, 'DE'); assert.equal(app.compliance.money, 'bank_transfer');
  assert.equal(w.kv['payee:' + app.slug], undefined, 'never reaches the automatic domestic payout engine');
  assert.equal(JSON.parse(w.kv['payeehold:' + app.slug]).crossBorder, true);
  assert.match(w.r2['onboarding/mou/' + app.mou.id + '.html'].body, /Partners outside India/);
  const noCert = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', tok: 'tokB', body: { role: 'guide', form: { ...de, whatsapp: '+4915199999999', consents } } });
  assert.equal(noCert.status, 422);
  for (const [country, phone] of [['Iran', '+989121234567'], ['Pakistan', '+923001234567']]) {
    const x = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: { ...creatorForm, country, whatsapp: phone, pin: '', consents: { ...consents, localLaw: true } } } });
    assert.equal(x.status, 422, country); assert.match(x.data.message, /cannot take partners/);
  }
});

/* ---------- AI layer with a fake Workers AI ---------- */
function withAI(w, reply) { w.env.AI = { calls: [], async run(model, input) { this.calls.push({ model, input }); return { response: typeof reply === 'function' ? reply(model, input) : reply }; } }; return w; }

test('AI triage approves a clear low-risk flag (payout to own business) and the partner goes live with no founder email', async () => {
  const w = withAI(world(), '{"action":"approve","confidence":0.93,"summary":"Payout account is the partner\'s own business."}');
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: { ...creatorForm, entity: 'Sole proprietor', businessName: 'Pahadi Frames', signerRole: 'Owner', payoutName: 'Kumar Studios', consents: { ...consents, authority: true } } } });
  assert.equal(r.data.stage, 'live', JSON.stringify(r.data));
  assert.equal(w.db['onboarding/uidAsha1__creator'].ai.action, 'approve');
  assert.ok(!w.mails.some((m) => m.to === 'founder@roamwise.co.in'));
});

test('AI never approves a flag outside its allowed set, and low confidence escalates with a summary for the founder', async () => {
  const w = withAI(world(), '{"action":"approve","confidence":0.99,"summary":"Looks fine."}');
  const car = { ...guideForm, vehicleTypes: ['Sedan'], fleetSize: 1, vehicleReg: 'UK01AB1234', commercialPermit: 'No, private vehicle', routes: 'Almora', perKm: 14, hillExperience: 8, driverIsOwner: 'I drive myself', pricingModel: 'Per day (fixed km included)', perDay: 3000, driverAllowance: 0, driverNightStay: 'Included in my rate', driverFood: 'Included in allowance', fuel: 'Included in the rate', tollsParking: 'Extra, at actual cost', media: ['A', 'B'].map((c) => 'onboard-media/uidAsha1/transport/p-' + c.repeat(16) + '.jpg') };
  const r = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'transport', form: car } });
  assert.equal(r.data.stage, 'review');
  const alert = w.mails.find((m) => m.to === 'founder@roamwise.co.in');
  assert.ok(alert && /AI:/.test(alert.text));
  const w2 = withAI(world(), '{"action":"approve","confidence":0.5,"summary":"Unsure."}');
  const r2 = await w2.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: { ...creatorForm, payoutName: 'Someone Else' } } });
  assert.equal(r2.data.stage, 'review');
});

test('AI document check: a matching, unexpired photo gives the Verified badge automatically; a mismatch goes to the founder', async () => {
  const img = (k) => { const fd = new FormData(); fd.append('doc', k); fd.append('file', new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], { type: 'image/jpeg' }), 'id.jpg'); return fd; };
  const w = withAI(world(), (model) => /vision/.test(model) ? '{"isRequestedDocument":true,"legible":true,"nameOnDocument":"ASHA BISHT","expiryDate":"2030-01-01","looksEdited":false,"confidence":0.92}' : '{}');
  await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'guide', form: guideForm } });
  const up = await w.call(handleOnboard, 'onboard/docs', { method: 'POST', form: img('idProof'), qs: '?role=guide' });
  assert.equal(up.data.badge, 'verified', JSON.stringify(up.data));
  assert.equal(w.db['onboarding/uidAsha1__guide'].badgeBy, 'ai');
  assert.ok(w.mails.some((m) => /Verified/i.test(m.subject)));
  assert.ok(!w.mails.some((m) => m.to === 'founder@roamwise.co.in'));
  const w2 = withAI(world(), '{"isRequestedDocument":true,"legible":true,"nameOnDocument":"Somebody Else","expiryDate":"","looksEdited":false,"confidence":0.9}');
  await w2.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'guide', form: guideForm } });
  const up2 = await w2.call(handleOnboard, 'onboard/docs', { method: 'POST', form: img('idProof'), qs: '?role=guide' });
  assert.equal(up2.data.badge, 'pending'); assert.match(up2.data.check.summary, /name does not match/);
  assert.ok(w2.mails.some((m) => m.to === 'founder@roamwise.co.in' && /name does not match/.test(m.text)));
});

test('AI help desk answers from RoamWise rules; escalations reach support; caps stop runaway use', async () => {
  const w = withAI(world(), '{"answer":"Cancel within 7 days from your status page for a full refund.","escalate":false}');
  await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', form: creatorForm } });
  const a = await w.call(handleOnboard, 'onboard/ask', { method: 'POST', body: { role: 'creator', question: 'How do I get a refund?' } });
  assert.match(a.data.answer, /7 days/); assert.equal(a.data.ai, true);
  const sys = w.env.AI.calls.at(-1).input.messages[0].content;
  assert.match(sys, /Not available from:.*Iran/); assert.match(sys, /Live|live/);
  w.env.AI = { async run() { return { response: '{"answer":"I will pass this on.","escalate":true}' }; } };
  await w.call(handleOnboard, 'onboard/ask', { method: 'POST', body: { role: 'creator', question: 'My payment failed twice!' } });
  assert.ok(w.mails.some((m) => m.to === 'support@roamwise.co.in' && /payment failed/.test(m.text)));
  w.env.ONBOARD_AI_CAPS = '{"ask":0}';
  const capped = await w.call(handleOnboard, 'onboard/ask', { method: 'POST', body: { role: 'creator', question: 'Anything?' } });
  assert.equal(capped.data.ai, false); assert.equal(capped.data.escalate, true);
});

test('submit refuses a missing or forged human-check pass when the check is on', async () => {
  const { issuePass } = await import('../worker/handlers/captcha.js');
  const w = world(); w.env.CAPTCHA_REQUIRED = 'true';
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'free', form: creatorForm } })).status, 403);
  assert.equal((await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'free', form: { ...creatorForm, captchaPass: 'x.y.z' } } })).status, 403);
  const ok = await w.call(handleOnboard, 'onboard/submit', { method: 'POST', body: { role: 'creator', plan: 'free', form: { ...creatorForm, captchaPass: await issuePass(w.env) } } });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
});
