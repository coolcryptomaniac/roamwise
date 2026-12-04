/* Deletion and deboarding: grace period, what is erased, what is kept, and what blocks erasure. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { canErase, tombstone, erasePlan, eraseAfterIso, retentionOver, ERASE_GRACE_DAYS, RETAIN_YEARS } from '../onboard/retention.mjs';
import { runOnboardingErasure } from '../worker/handlers/onboard-erase.js';

const DAY = 86400000, T0 = Date.parse('2026-12-04T05:00:00Z');
const app = (over = {}) => ({ id: 'uidQz7k1__guide', appId: 'uidQz7k1__guide', role: 'guide', slug: 'asha-bisht-uidas', stage: 'withdrawn', deletionRequested: true,
  withdrawnAt: new Date(T0).toISOString(), eraseAfter: eraseAfterIso(new Date(T0).toISOString()), signedAt: '2026-11-01T00:00:00.000Z',
  record: { fullName: 'Asha Bisht', email: 'asha@example.com', whatsapp: '+919876543210', pan: 'ABCDE1234F' },
  mou: { id: 'RW-OMOU-GUIDE-1', version: 'v', hash: 'h'.repeat(64), signedAt: '2026-11-01T00:00:00.000Z', ip: '1.2.3.4', email: 'asha@example.com' }, mouHistory: [], docs: { idProof: { at: 'x' } }, ...over });

test('erasure waits for the cooling-off period, then is allowed', () => {
  assert.equal(canErase(app(), [], T0 + DAY).reason, 'cooling_off');
  assert.equal(canErase(app(), [], T0 + ERASE_GRACE_DAYS * DAY + 1).ok, true);
});
test('erasure never happens without a deletion request, or while still listed, or on legal hold', () => {
  assert.equal(canErase(app({ deletionRequested: false }), [], T0 + 30 * DAY).reason, 'no_request');
  assert.equal(canErase(app({ stage: 'live' }), [], T0 + 30 * DAY).reason, 'not_withdrawn');
  assert.equal(canErase(app({ legalHold: true }), [], T0 + 30 * DAY).reason, 'legal_hold');
});
test('an unsettled payment or open refund blocks erasure', () => {
  const late = T0 + 30 * DAY;
  assert.equal(canErase(app(), [{ id: 'o1', status: 'created' }], late).reason, 'open_payment');
  assert.equal(canErase(app(), [{ id: 'o2', status: 'paid', refundPendingReason: 'withdrawn' }], late).reason, 'open_payment');
  assert.equal(canErase(app(), [{ id: 'o3', status: 'paid', refunds: [{ id: 'r', status: 'SUCCESS' }] }], late).ok, true);
});
test('the tombstone carries ids, dates, hash and order ids and nothing personal', () => {
  const t = tombstone(app(), [{ id: 'o3', status: 'paid' }, { id: 'o9', status: 'expired' }], T0 + 8 * DAY);
  const flat = JSON.stringify(t);
  for (const secret of ['Asha', 'asha@example.com', '9876543210', 'ABCDE1234F', '1.2.3.4', 'idProof', 'asha-bisht']) assert.ok(!flat.includes(secret), secret + ' must not survive');
  assert.equal(t.mou.id, 'RW-OMOU-GUIDE-1'); assert.equal(t.mou.hash.length, 64); assert.deepEqual(t.orderIds, ['o3']);
  assert.equal(t.stage, 'erased'); assert.ok(Date.parse(t.retainUntil) > T0 + (RETAIN_YEARS * 365 - 1) * DAY);
});
test('the erase plan removes personal stores and keeps the executed MOU', () => {
  const p = erasePlan(app());
  assert.ok(p.kv.includes('payee:asha-bisht-uidas') && p.kv.includes('payeehold:asha-bisht-uidas'));
  assert.ok(p.r2Prefixes.includes('onboarding/docs/uidQz7k1__guide/') && p.r2Prefixes.includes('onboard-media/uidQz7k1/guide/'));
  assert.deepEqual(p.r2Keep, ['onboarding/mou/RW-OMOU-GUIDE-1.html']);
  assert.ok(retentionOver({ retainUntil: new Date(T0).toISOString() }, T0 + 1) && !retentionOver({ retainUntil: new Date(T0 + DAY).toISOString() }, T0));
});

function world(a, orders = []) {
  const db = { ['onboarding/' + a.id]: a, 'meIndex/uidQz7k1': { roles: ['guide', 'creator'] }, ['crm/onb_' + a.id]: { name: 'Asha Bisht' } },
    r2 = { ['onboarding/mou/' + a.mou.id + '.html']: 'mou', ['onboarding/docs/' + a.id + '/idProof-1.pdf']: 'id', 'onboard-media/uidQz7k1/guide/p-AAAA.jpg': 'img', 'onboard-media/uidQz7k1/creator/p-BBBB.jpg': 'other role' },
    kv = { ['payee:' + a.slug]: '{}', 'onb:dir:guide': '{}' }, mails = []; let now = T0 + 8 * DAY;
  orders.forEach((o) => { db['onboardingOrders/' + o.id] = o; });
  const deps = { configured: () => true, now: () => now,
    async get(p) { return db[p] ? JSON.parse(JSON.stringify(db[p])) : null; },
    async patch(p, v) { db[p] = { ...(db[p] || {}), ...v }; },
    async create(c, id, v) { if (db[c + '/' + id]) return false; db[c + '/' + id] = JSON.parse(JSON.stringify(v)); return true; },
    async del(p) { delete db[p]; },
    async list(c) { return Object.keys(db).filter((k) => k.startsWith(c + '/')).map((k) => ({ id: k.split('/')[1], ...db[k] })); },
    async r2List(prefix) { return Object.keys(r2).filter((k) => k.startsWith(prefix)); }, async r2Delete(k) { delete r2[k]; },
    async kvDelete(k) { delete kv[k]; }, async mail(m) { mails.push(m); return { ok: true }; } };
  return { db, r2, kv, mails, deps, setNow: (n) => { now = n; } };
}

test('daily job: erases the profile, documents, media and payout; keeps the MOU file; mails the partner; other roles untouched', async () => {
  const a = app(), w = world(a, [{ id: 'o3', appId: a.id, status: 'paid' }]);
  const out = await runOnboardingErasure({}, w.deps);
  assert.equal(out.erased, 1);
  const t = w.db['onboarding/' + a.id];
  assert.equal(t.stage, 'erased'); assert.ok(!('record' in t) && !('docs' in t) && !JSON.stringify(t).includes('Asha'));
  assert.ok(!w.db['crm/onb_' + a.id], 'CRM copy gone');
  assert.deepEqual(w.db['meIndex/uidQz7k1'].roles, ['creator']);
  assert.deepEqual(Object.keys(w.kv), []);
  assert.deepEqual(Object.keys(w.r2).sort(), ['onboard-media/uidQz7k1/creator/p-BBBB.jpg', 'onboarding/mou/RW-OMOU-GUIDE-1.html']);
  assert.equal(w.mails.length, 1); assert.match(w.mails[0].text, /8 years/);
  const again = await runOnboardingErasure({}, w.deps);
  assert.equal(again.erased, 0, 'safe to run again');
});
test('daily job: nothing is erased inside the cooling-off period or with an open payment', async () => {
  const a = app(), early = world(a); early.setNow(T0 + 2 * DAY);
  assert.deepEqual(await runOnboardingErasure({}, early.deps), { erased: 0, waiting: 1, blocked: 0, expired: 0, failed: 0 });
  assert.ok(early.db['onboarding/' + a.id].record);
  const open = world(app(), [{ id: 'o1', appId: 'uidQz7k1__guide', status: 'created' }]);
  const out = await runOnboardingErasure({}, open.deps);
  assert.equal(out.blocked, 1); assert.ok(open.db['onboarding/uidQz7k1__guide'].record);
});
test('daily job: after the retention period the MOU file goes too and only a bare id remains', async () => {
  const a = app(), w = world(a); await runOnboardingErasure({}, w.deps);
  w.setNow(T0 + (RETAIN_YEARS * 365 + 30) * DAY);
  const out = await runOnboardingErasure({}, w.deps);
  assert.equal(out.expired, 1); assert.ok(!w.r2['onboarding/mou/RW-OMOU-GUIDE-1.html']);
  assert.deepEqual(Object.keys(w.db['onboarding/' + a.id]).sort(), ['appId', 'erasedAt', 'retentionEnded', 'role', 'stage']);
});

/* Google Drive vault copy of each executed MOU. */
import { uploadToVault, deleteFromVault, vaultFileName } from '../worker/lib/drive-vault.js';
test('vault: not configured means no call and no failure', async () => {
  let called = 0;
  assert.equal(await uploadToVault({}, { mouId: 'M1', role: 'guide', signedAt: '2026-12-04T00:00:00Z', hash: 'ab'.repeat(32) }, '<html>', async () => { called++; }, async () => 't'), null);
  assert.equal(called, 0);
});
test('vault: uploads into the folder with a name that holds no personal name, and survives failures', async () => {
  const seen = [];
  const env = { VAULT_DRIVE_FOLDER_ID: 'folderId1234567890' }, meta = { mouId: 'RW-OMOU-GUIDE-1', role: 'guide', signedAt: '2026-12-04T05:00:00Z', hash: 'cd'.repeat(32) };
  const ok = await uploadToVault(env, meta, '<html>mou</html>', async (url, init) => { seen.push({ url, init }); return new Response(JSON.stringify({ id: 'drvFile12345' }), { status: 200 }); }, async (_e, scope) => { assert.match(scope, /drive\.file$/); return 'tok'; });
  assert.deepEqual(ok, { id: 'drvFile12345' });
  assert.match(seen[0].init.body, /"parents":\["folderId1234567890"\]/); assert.match(seen[0].init.body, /2026-12-04_guide_RW-OMOU-GUIDE-1_cdcdcdcd\.html/);
  assert.equal(vaultFileName(meta), '2026-12-04_guide_RW-OMOU-GUIDE-1_cdcdcdcd.html');
  assert.equal(await uploadToVault(env, meta, 'x', async () => new Response('no', { status: 403 }), async () => 't'), null);
  assert.equal(await uploadToVault(env, meta, 'x', async () => { throw new Error('net'); }, async () => 't'), null);
  assert.equal(await deleteFromVault(env, 'drvFile12345', async () => new Response(null, { status: 204 }), async () => 't'), true);
});
