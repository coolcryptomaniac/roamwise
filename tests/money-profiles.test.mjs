import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMoneyProfiles, circleView, missingEmail, identityPatch } from '../worker/lib/money-profiles.js';
import { handlePeopleAdmin } from '../worker/handlers/people-admin.js';
import { emptyWallet, creditCreator } from '../worker/lib/wallet-core.js';

const NOW = Date.parse('2026-12-27T08:00:00Z');
const wallet = (email, amount) => creditCreator(emptyWallet(email), { refId: 'creator:t:2026-12:1', amount }, NOW).wallet;
const earn = (email, role, name, amount) => ({ email, role, name, entries: amount ? [{ id: 'e-0001', amount, status: 'available', at: '2026-12-20T00:00:00Z' }] : [] });

test('one row per person, keyed by email, however many money records they hold', () => {
  const r = buildMoneyProfiles({ nowMs: NOW,
    creators: [{ id: 'c1', name: 'Asha Rawat', email: 'Asha@Example.com', phone: '98765 43210', city: 'Nainital', handle: 'asha', code: 'ASHA10', status: 'active' }],
    wallets: [wallet('asha@example.com', 2000), emptyWallet('nobody@example.com')],
    earnings: [earn('asha@example.com', 'creator', '', 500)],
    payees: [{ email: 'asha@example.com', holder: 'Asha Rawat', verified: true }] });
  assert.equal(r.profiles.length, 1, 'an empty wallet with no other role is not listed');
  const p = r.profiles[0];
  assert.equal(p.email, 'asha@example.com');
  assert.deepEqual(p.roles, ['Creator Circle · Nainital', 'Earnings · creator', 'RoamWise Cash']);
  assert.equal(p.cash, 2000); assert.equal(p.earningsAvailable, 500); assert.equal(p.payout, 'verified'); assert.equal(p.phone, '919876543210');
  assert.deepEqual(p.issues, []);
  assert.deepEqual(r.counts, { profiles: 1, complete: 1, incomplete: 0, orphans: 0 });
});

test('flags what is missing before money can move safely', () => {
  const r = buildMoneyProfiles({ nowMs: NOW,
    earnings: [earn('stay@example.com', 'property', '', 24000), earn('ok@example.com', 'artist', 'Ok Artist', 300), earn('not-an-email', 'creator', 'X', 100)],
    payees: [{ email: 'ok@example.com', holder: 'Ok Artist', verified: false }],
    creators: [{ id: 'a', name: 'A', email: 'a@example.com', phone: '9000000001', city: 'Almora', code: 'A10', status: 'active' }, { id: 'b', name: 'B', email: 'b@example.com', phone: '+91 90000 00001', city: 'Shimla', code: 'B10', status: 'active' }] });
  const by = Object.fromEntries(r.profiles.map((p) => [p.email, p.issues]));
  assert.deepEqual(by['stay@example.com'], ['No name', 'No phone number', 'Money waiting but no bank or UPI details']);
  assert.deepEqual(by['ok@example.com'], ['No phone number', 'Payout details not verified yet']);
  assert.deepEqual(by['a@example.com'], ['Phone number is on more than one profile']);
  assert.equal(r.orphans.length, 1, 'a record with no usable email is reported, never dropped silently');
  assert.equal(r.profiles[0].email, 'stay@example.com', 'most to fix comes first');
});

test('Creator Circle view shows every application with its status and contact details', () => {
  const v = circleView({ applications: [
    { id: '20261227a', name: 'New Person', email: 'New@Example.com', phone: '9000000002', city: 'Sample Town', handle: 'new.person', followers: '3000', about: 'hello', at: '2026-12-27T05:00:00Z' },
    { id: '20261210b', name: 'Old Person', email: 'old@example.com', phone: '9000000003', city: 'Shimla', handle: 'old', at: '2026-12-10T06:00:00Z' },
    { id: '20261211c', name: 'Late Person', email: 'late@example.com', phone: '9000000004', city: 'Shimla', handle: 'late', at: '2026-12-11T06:00:00Z', waitlist: true }],
    creators: { '20261210b': { status: 'active', code: 'OLD10' } } });
  assert.deepEqual(v.map((a) => [a.name, a.status, a.code]), [['New Person', 'pending', ''], ['Late Person', 'waitlist', ''], ['Old Person', 'approved', 'OLD10']]);
  assert.equal(v[0].email, 'new@example.com'); assert.equal(v[0].phone, '9000000002');
});

test('identity patch fills only empty identity fields and never entitlement', () => {
  assert.equal(missingEmail({ email: '' }), true); assert.equal(missingEmail({ email: 'uid123' }), true); assert.equal(missingEmail({ email: 'a@b.co' }), false);
  const p = identityPatch({ id: 'u1', email: '', name: 'Kept Name', pro: true }, { localId: 'u1', email: 'Found@Example.com', displayName: 'Other', providerUserInfo: [{ providerId: 'google.com', email: 'found@example.com' }] });
  assert.deepEqual(p, { email: 'found@example.com', authProvider: 'google.com' });
  assert.deepEqual(identityPatch({ id: 'u2' }, { localId: 'u2', phoneNumber: '+919000000005', providerUserInfo: [{ providerId: 'phone', phoneNumber: '+919000000005' }] }), { phone: '+919000000005', authProvider: 'phone' });
  assert.equal(identityPatch({ id: 'u3', email: 'a@b.co', authProvider: 'password' }, { localId: 'u3', email: 'a@b.co', providerUserInfo: [{ providerId: 'password', email: 'a@b.co' }] }), null);
  assert.equal(identityPatch({ id: 'u4' }, null), null);
});

function env(apps, store, kv = {}) {
  const r2 = new Map(apps.map((a) => ['shop-creators/applications/' + a.id + '.json', JSON.stringify(a)]));
  r2.set('shop-creators/creators.json', JSON.stringify(store));
  return { WALLET_LINK_SECRET: 'test-secret-test-secret',
    RECORDS: { get: async (k) => (r2.has(k) ? { text: async () => r2.get(k) } : null), list: async ({ prefix }) => ({ objects: [...r2.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false }) },
    RW_KV: { list: async ({ prefix }) => ({ keys: Object.keys(kv).filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }), get: async (k) => kv[k] || null } };
}
const admin = { requireAdmin: async () => ({ uid: 'founder' }), nowMs: NOW };

test('admin endpoint: needs an admin, lists a new applicant with an approve link, and builds money profiles', async () => {
  const e = env([{ id: '20261227a', name: 'New Person', email: 'new@example.com', phone: '9000000002', city: 'Sample Town', handle: 'new.person', at: '2026-12-27T05:00:00Z' }],
    { creators: { c1: { id: 'c1', name: 'Asha', email: 'asha@example.com', phone: '9876543210', city: 'Nainital', code: 'ASHA10', status: 'active' } } },
    { 'wallet:w1': wallet('asha@example.com', 2000) });
  const denied = await handlePeopleAdmin(new Request('https://x/admin/people/money'), e, 'admin/people/money', { requireAdmin: async () => ({ error: new Response('{}', { status: 401 }) }) });
  assert.equal(denied.status, 401);
  const d = await (await handlePeopleAdmin(new Request('https://x/admin/people/money'), e, 'admin/people/money', admin)).json();
  assert.equal(d.circle[0].email, 'new@example.com'); assert.equal(d.circle[0].status, 'pending');
  assert.match(d.circle[0].approveLink, /\/shop\/creators\/approve\?a=20261227a&t=/);
  assert.equal(d.profiles[0].email, 'asha@example.com'); assert.equal(d.profiles[0].cash, 2000);
  assert.match(d.desk, /\/shop\/creators\/desk\?t=/);
});

test('missing-email lookup: dry run counts only; a real run writes identity fields for those profiles alone', async () => {
  const users = [{ id: 'u1', email: '', pro: true }, { id: 'u2' }, { id: 'u3', email: 'fine@example.com' }, { id: 'u4', email: '' }];
  const writes = [], asked = [];
  const deps = { ...admin, projectId: 'p', token: 't', listUsers: async () => users, updateDoc: async (_e, _t, _p, path, patch) => { writes.push([path, patch]); },
    fetch: async (_u, init) => { asked.push(...JSON.parse(init.body).localId); return new Response(JSON.stringify({ users: [{ localId: 'u1', email: 'one@example.com', providerUserInfo: [{ providerId: 'google.com', email: 'one@example.com' }] }, { localId: 'u2', phoneNumber: '+919000000006', providerUserInfo: [{ providerId: 'phone', phoneNumber: '+919000000006' }] }] })); } };
  const run = async (body) => (await handlePeopleAdmin(new Request('https://x/admin/users/identity', { method: 'POST', body: JSON.stringify(body) }), {}, 'admin/users/identity', deps)).json();
  const dry = await run({ dryRun: true });
  assert.deepEqual([dry.missing, dry.emailFound, dry.phoneOnly, dry.noSignIn, dry.updated], [3, 1, 1, 1, 0]); assert.equal(writes.length, 0);
  assert.deepEqual(asked.sort(), ['u1', 'u2', 'u4'], 'profiles that already have an email are never looked up');
  const real = await run({});
  assert.equal(real.updated, 2);
  assert.deepEqual(writes, [['users/u1', { email: 'one@example.com', authProvider: 'google.com' }], ['users/u2', { phone: '+919000000006', authProvider: 'phone' }]]);
  assert.ok(writes.every(([, p]) => Object.keys(p).every((k) => ['email', 'phone', 'name', 'authProvider'].includes(k))));
});
