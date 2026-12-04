import test from 'node:test';
import assert from 'node:assert/strict';
import { freeRooms, buildIcs, holdCounts } from '../worker/lib/availability.mjs';
import { handleStayAvailability, checkAvailability, addPendingHold, loadHolds, decideOnPayment, pruneHolds } from '../worker/handlers/stay-availability.js';

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }, async delete(k) { m.delete(k); } };
}
const NOW = Date.parse('2026-12-04T10:00:00Z');
const deps = (extra = {}) => ({ configured: () => true, now: () => NOW, verify: async () => ({ uid: 'Owner1', email: 'o@example.com' }), isAdmin: async () => true,
  get: async (p) => (p.startsWith('partners/') ? { name: 'Pine Homestay', phone: '+919800000000', roomCount: 3 } : null), patch: async () => {}, fetch: async () => new Response('x', { status: 404 }), ...extra });
const post = (path, b) => new Request('https://api.test/' + path, { method: 'POST', headers: { authorization: 'Bearer x', 'content-type': 'application/json' }, body: JSON.stringify(b) });
const getReq = (path) => new Request('https://api.test/' + path, { headers: { authorization: 'Bearer x' } });

test('holds: pending counts only until it expires; owner blocks count and go out in the feed', () => {
  const feed = [{ units: 1, ok: true, events: [] }];
  const pend = (exp) => ({ id: 'p', checkin: '2026-12-10', checkout: '2026-12-11', status: 'pending', expires: exp });
  assert.equal(freeRooms(feed, [pend('2026-12-04T10:10:00Z')], '2026-12-10', '2026-12-11', '', NOW).state, 'busy');
  assert.equal(freeRooms(feed, [pend('2026-12-04T09:59:00Z')], '2026-12-10', '2026-12-11', '', NOW).state, 'free');
  assert.equal(holdCounts({ status: 'unblocked' }), false);
  assert.equal(freeRooms(feed, [{ id: 'b', checkin: '2026-12-10', checkout: '2026-12-12', status: 'blocked' }], '2026-12-11', '2026-12-12', '', NOW).state, 'busy');
  const ics = buildIcs([{ id: 'blk_1', checkin: '2026-12-10', checkout: '2026-12-12', status: 'blocked' }, { id: 'blk_2', checkin: '2026-12-14', checkout: '2026-12-15', status: 'unblocked' }], 'Pine');
  assert.ok(ics.includes('SUMMARY:Not available') && ics.includes('UID:blk_1@') && !ics.includes('blk_2'));
  const pruned = pruneHolds([pend('2026-12-04T09:00:00Z'), { id: 'old', checkin: '2026-08-01', checkout: '2026-08-02', status: 'confirmed' }, { id: 'keep', checkin: '2026-12-20', checkout: '2026-12-21', status: 'held' }], NOW);
  assert.deepEqual(pruned.map((h) => h.id), ['keep']);
});

test('no software: RoamWise calendar with total rooms, owner blocks dates, instant booking works', async () => {
  const env = { RW_KV: kv() };
  const r = await (await handleStayAvailability(post('partner/calendar', { source: 'none', mode: 'instant', feeds: [], manual: { rooms: 2 } }), env, 'partner/calendar', deps())).json();
  assert.equal(r.ok, true); assert.equal(r.mode, 'instant'); assert.equal(r.rooms, 2);
  const blk = await (await handleStayAvailability(post('partner/calendar/block', { checkin: '2026-12-24', checkout: '2026-12-26', units: 2, note: 'Wedding <b>' }), env, 'partner/calendar/block', deps())).json();
  assert.equal(blk.ok, true); assert.match(blk.id, /^blk_[a-z0-9]{12}$/);
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-24', '2026-12-25')).state, 'busy');
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-20', '2026-12-21')).state, 'free');
  const view = await (await handleStayAvailability(getReq('partner/calendar'), env, 'partner/calendar', deps())).json();
  assert.equal(view.source, 'none'); assert.equal(view.blocks[0].note, 'Wedding b');
  const paid = await decideOnPayment(env, { id: 'rwstay_a', stay: 'p_owner1', checkin: '2026-12-20', checkout: '2026-12-21' });
  assert.equal(paid.path, 'instant');
  const un = await (await handleStayAvailability(post('partner/calendar/unblock', { id: blk.id }), env, 'partner/calendar/unblock', deps())).json();
  assert.equal(un.ok, true);
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-24', '2026-12-25')).state, 'free');
  const bad = await handleStayAvailability(post('partner/calendar/block', { checkin: '2026-12-01', checkout: '2026-12-02' }), env, 'partner/calendar/block', deps());
  assert.equal(bad.status, 422, 'past dates are refused');
});

test('channel manager: allotment required, demand counted for partnership order', async () => {
  const env = { RW_KV: kv() };
  const miss = await handleStayAvailability(post('partner/calendar', { source: 'cm', channelManager: 'STAAH', mode: 'ask', feeds: [] }), env, 'partner/calendar', deps());
  assert.equal(miss.status, 422);
  const ok = await (await handleStayAvailability(post('partner/calendar', { source: 'cm', channelManager: 'STAAH', mode: 'ask', feeds: [], manual: { rooms: 4 } }), env, 'partner/calendar', deps())).json();
  assert.equal(ok.mode, 'ask'); assert.equal(ok.channelManager, 'STAAH');
  await handleStayAvailability(post('partner/calendar', { source: 'cm', channelManager: 'AxisRooms', mode: 'ask', feeds: [], manual: { rooms: 4 } }), env, 'partner/calendar', deps());
  const demand = await (await handleStayAvailability(getReq('admin/channel-managers'), env, 'admin/channel-managers', deps())).json();
  assert.deepEqual(demand.channelManagers, [{ name: 'AxisRooms', properties: 1 }], 'switching channel manager moves the count');
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-20', '2026-12-21')).free, 4);
});

test('checkout hold: a second guest cannot pay for the last room; the same guest can retry', async () => {
  const env = { RW_KV: kv() };
  await handleStayAvailability(post('partner/calendar', { source: 'none', mode: 'instant', feeds: [], manual: { rooms: 1 } }), env, 'partner/calendar', deps());
  await addPendingHold(env, 'p_owner1', { id: 'rwstay_x', checkin: '2026-12-20', checkout: '2026-12-22', phone: '+91 98111 22233' });
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-21', '2026-12-22')).state, 'busy');
  assert.equal((await checkAvailability(env, 'p_owner1', '2026-12-21', '2026-12-22', { guest: '9811122233' })).state, 'free');
  const paid = await decideOnPayment(env, { id: 'rwstay_x', stay: 'p_owner1', checkin: '2026-12-20', checkout: '2026-12-22' });
  assert.equal(paid.path, 'instant', 'the guest’s own hold does not block their payment');
  assert.equal((await loadHolds(env, 'p_owner1')).find((h) => h.id === 'rwstay_x').status, 'held');
});
