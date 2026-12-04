import test from 'node:test';
import assert from 'node:assert/strict';
import { autoTrust, holderMatches, priceBand, nightlyPrice, approvalPatch, parseAi, PROBATION_BOOKINGS } from '../worker/lib/partner-auto-approve-core.mjs';
import { autoApproveOne, runPartnerAutoApprove, handlePartnerAutoApprove, aiListingCheck } from '../worker/handlers/partner-auto-approve.js';
import { decideOnPayment } from '../worker/handlers/stay-availability.js';

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }, async delete(k) { m.delete(k); } };
}
const NOW = Date.parse('2026-12-04T10:00:00Z');
const photos = (n) => ({ photos: Array.from({ length: n }, (_, i) => ({ key: 'k' + i, url: 'https://x/' + i })) });
const good = () => ({ id: 'Owner1', status: 'pending', name: 'Pine Crest Cottages', ownerName: 'Asha Bisht', email: 'asha@example.com', phone: '+919800000000', zone: 'Almora', type: 'Family homestay',
  hook: 'Two quiet rooms above the pine forest with a view of the Himalaya.', rateCard: [{ name: 'Valley room', price: 2800, rooms: 2 }], media: photos(5) });
const ctxGood = () => ({ selfListing: { listed: true }, payee: { name: 'BISHT ASHA', account: '1234567890' }, cal: { feeds: [], manual: { rooms: 2 }, source: 'none' }, strikes: 0, ai: { ok: true } });

test('rules: a complete, ordinary homestay is approved; fixable gaps wait; real risks go to a person', () => {
  assert.equal(autoTrust(good(), ctxGood()).decision, 'approve');
  assert.equal(autoTrust({ ...good(), media: photos(2) }, ctxGood()).decision, 'wait');
  assert.equal(autoTrust(good(), { ...ctxGood(), cal: null }).decision, 'wait');
  assert.equal(autoTrust(good(), { ...ctxGood(), payee: null }).decision, 'wait');
  assert.equal(autoTrust(good(), { ...ctxGood(), payee: { name: 'Ramesh Kumar', account: '1' } }).decision, 'review', 'payout in a stranger’s name');
  assert.equal(autoTrust({ ...good(), rateCard: [{ name: 'Room', price: 95000, rooms: 1 }] }, ctxGood()).decision, 'review', 'price far outside a homestay range');
  assert.equal(autoTrust(good(), { ...ctxGood(), ai: { ok: false, reason: 'asks for UPI payment directly' } }).decision, 'review');
  assert.equal(autoTrust(good(), { ...ctxGood(), ai: null }).decision, 'approve', 'AI unavailable never blocks');
  assert.equal(autoTrust(good(), { ...ctxGood(), strikes: 1 }).decision, 'review');
  assert.equal(autoTrust(good(), { ...ctxGood(), selfListing: { listed: false, hold: true } }).decision, 'review');
  assert.equal(autoTrust({ ...good(), status: 'active', verified: true }, ctxGood()).decision, 'done');
  assert.equal(holderMatches('PINE CREST STAYS PVT LTD', 'Asha Bisht', 'Pine Crest Cottages'), true);
  assert.equal(holderMatches('Homestay', 'Asha Bisht', 'Pine Homestay'), false, 'generic words alone do not match');
  assert.deepEqual(priceBand('Backpacker hostel'), [250, 8000]);
  assert.equal(nightlyPrice({ commissionPct: 7, rateCard: [{ price: 931, rooms: 1, basis: 'net' }] }), 1002);
  const patch = approvalPatch(good(), '2026-12-04T10:00:00.000Z', 2800);
  assert.equal(patch.status, 'active'); assert.equal(patch.verified, true); assert.equal(patch.pricingAudit.status, 'passed'); assert.equal(patch.approvedBy, 'auto'); assert.equal(patch.commissionPct, 7);
  assert.deepEqual(parseAi('Sure: {"ok":false,"reason":"has a phone number"}'), { ok: false, reason: 'has a phone number' });
  assert.equal(parseAi('no json'), null);
});

function world(switchOn = true) {
  const docs = { 'selfListing/Owner1': { listed: true } }, patches = [], mails = [], created = [];
  const env = { RW_KV: kv(), FIREBASE_SERVICE_ACCOUNT_JSON: '{}', PARTNER_AUTO_APPROVE: switchOn ? 'true' : 'false', PARTNER_AI_CHECK: 'false' };
  const deps = { configured: () => true, now: () => NOW, verify: async () => ({ uid: 'Owner1', email: 'asha@example.com' }), isAdmin: async () => true,
    get: async (path) => docs[path] || null, patch: async (path, v) => { patches.push([path, v]); docs[path] = { ...(docs[path] || {}), ...v }; }, create: async (c, id, v) => created.push([c, id, v]),
    query: async () => [good()], mail: async (m) => mails.push(m) };
  return { env, deps, docs, patches, mails, created };
}

test('hourly run: approves, starts probation, emails the owner; switch off changes nothing', async () => {
  const w = world(true);
  await w.env.RW_KV.put('payee:p_owner1', JSON.stringify({ name: 'Asha Bisht', account: '1234567890' }));
  await w.env.RW_KV.put('cal:p_owner1', JSON.stringify({ stay: 'p_owner1', mode: 'instant', feeds: [], manual: { rooms: 2 }, source: 'none', token: 't'.repeat(24) }));
  w.docs['partners/Owner1'] = good();
  const r = await runPartnerAutoApprove(w.env, w.deps);
  assert.deepEqual(r, { checked: 1, approved: 1 });
  assert.equal(w.patches[0][0], 'partners/Owner1'); assert.equal(w.patches[0][1].verified, true);
  assert.equal(w.created[0][2].adminUid, 'auto');
  assert.match(w.mails[0].subject, /You are live/);
  assert.equal((await w.env.RW_KV.get('cal:p_owner1', 'json')).probationLeft, PROBATION_BOOKINGS);
  const first = await decideOnPayment(w.env, { id: 'rwstay_1', stay: 'p_owner1', checkin: '2026-12-20', checkout: '2026-12-21' });
  assert.equal(first.path, 'fast', 'first bookings ask the host even in instant mode'); assert.equal(first.probation, true);
  assert.equal((await w.env.RW_KV.get('cal:p_owner1', 'json')).probationLeft, PROBATION_BOOKINGS - 1);

  const off = world(false);
  await off.env.RW_KV.put('payee:p_owner1', JSON.stringify({ name: 'Asha Bisht', account: '1' }));
  await off.env.RW_KV.put('cal:p_owner1', JSON.stringify({ manual: { rooms: 2 } }));
  await runPartnerAutoApprove(off.env, off.deps);
  assert.equal(off.patches.length, 0); assert.equal(off.mails.length, 0);
  assert.equal((await off.env.RW_KV.get('autotrust:Owner1', 'json')).decision, 'approve', 'decision recorded for the admin view');
});

test('reminders are spaced and capped; review alerts the founder once', async () => {
  const w = world(true);
  const p = { ...good(), media: photos(1) };
  await w.env.RW_KV.put('cal:p_owner1', JSON.stringify({ manual: { rooms: 2 } }));
  await w.env.RW_KV.put('payee:p_owner1', JSON.stringify({ name: 'Asha Bisht', account: '1' }));
  await autoApproveOne(w.env, w.deps, 'Owner1', p, NOW);
  await autoApproveOne(w.env, w.deps, 'Owner1', p, NOW + 3600000);
  assert.equal(w.mails.length, 1, 'no second reminder within 3 days');
  assert.match(w.mails[0].text, /Upload at least 4 photos/);
  await autoApproveOne(w.env, w.deps, 'Owner1', p, NOW + 4 * 86400000);
  assert.equal(w.mails.length, 2);
  const r = world(true);
  await r.env.RW_KV.put('cal:p_owner1', JSON.stringify({ manual: { rooms: 2 } }));
  await r.env.RW_KV.put('payee:p_owner1', JSON.stringify({ name: 'Someone Else', account: '1' }));
  await autoApproveOne(r.env, r.deps, 'Owner1', good(), NOW);
  await autoApproveOne(r.env, r.deps, 'Owner1', good(), NOW + 86400000);
  assert.equal(r.mails.length, 1); assert.equal(r.mails[0].to, 'founder@roamwise.co.in');
});

test('owner checklist and admin list', async () => {
  const w = world(false);
  w.docs['partners/Owner1'] = { ...good(), media: photos(0) };
  const req = (path) => new Request('https://api.test/' + path, { headers: { authorization: 'Bearer x' } });
  const g = await (await handlePartnerAutoApprove(req('partner/go-live'), w.env, 'partner/go-live', w.deps)).json();
  assert.equal(g.decision, 'wait'); assert.ok(g.checks.find((c) => c.id === 'photos' && !c.ok)); assert.equal(g.automatic, false);
  await runPartnerAutoApprove(w.env, w.deps);
  const a = await (await handlePartnerAutoApprove(req('admin/auto-approve'), w.env, 'admin/auto-approve', w.deps)).json();
  assert.equal(a.properties.length, 1); assert.equal(a.switchOn, false);
});

test('AI check: cached, capped, silent when unavailable', async () => {
  let calls = 0;
  const env = { RW_KV: kv(), AI: { run: async () => { calls += 1; return { response: '{"ok":true}' }; } } };
  assert.equal((await aiListingCheck(env, good(), NOW)).ok, true);
  assert.equal((await aiListingCheck(env, good(), NOW)).ok, true);
  assert.equal(calls, 1, 'cached');
  assert.equal(await aiListingCheck({ RW_KV: kv(), AI: { run: async () => { throw new Error('down'); } } }, good(), NOW), null);
  assert.equal(await aiListingCheck({ ...env, PARTNER_AI_CHECK: 'false' }, { ...good(), name: 'Other' }, NOW), null);
});
