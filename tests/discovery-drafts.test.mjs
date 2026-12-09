import test from 'node:test';
import assert from 'node:assert/strict';
import * as core from '../worker/lib/discovery-drafts-core.js';
import { runDiscoveryDrafts } from '../worker/handlers/discovery-drafts.js';
import { buildTeamDigest } from '../worker/lib/advisory-alerts-core.js';
import { campaignValidation } from '../worker/lib/notification-campaign-core.js';
import { preferenceAllows, throttleSeconds } from '../worker/lib/notification-policy.js';

const NOW = Date.parse('2026-11-30T06:00:00Z');
const tee = { id: 'kumaon-tee', name: 'Kumaon Peaks Tee', description: 'A soft cotton tee with the Panchachuli range. Printed on demand.', image: 'https://roamwise.co.in/shop/img/tee.jpg', pricePaise: 79900, createdAt: '2026-11-25 10:00:00' };
const oldCap = { id: 'old-cap', name: 'Old Cap', description: 'A cap.', image: 'https://www.roamwise.co.in/media/merch/cap.svg', pricePaise: 59900 };
const stay = { id: 'milan-heights', type: 'stay', title: 'Milan Heights', subtitle: 'Milan Chowk · Almora', description: 'Signed RoamWise hotel partner in Almora. Room stock must be confirmed.', url: 'https://roamwise.co.in/stays/almora/', image_url: 'https://roamwise.co.in/assets/property-photos/milan-heights-front.jpg' };
const artist = { id: 'natasha', type: 'artist', title: 'Natasha', url: 'https://roamwise.co.in/creators/natasha.html' };
const offer = { id: 'winter10', status: 'verified', active: true, title: 'Winter stay perk', body: 'Members get a free breakfast at Milan Heights.', url: 'https://www.roamwise.co.in/stays/almora/', reviewedAt: '2026-11-29T00:00:00Z', expiresAt: '2026-12-20T00:00:00Z' };

test('shop drafts use the real catalogue price and only call recent D1 items "new"', () => {
  const d = core.shopDraft(tee, NOW);
  assert.match(d.title, /^New in the RoamWise shop: Kumaon Peaks Tee/);
  assert.match(d.body, /₹799/);
  assert.equal(d.category, 'shop');
  assert.equal(d.image, tee.image);
  const c = core.shopDraft(oldCap, NOW);
  assert.match(c.title, /^From the RoamWise shop/);
  assert.equal(c.image, '', 'SVG is not sent as a notification picture');
  assert.equal(core.shopDraft({ ...tee, pricePaise: undefined }, NOW), null, 'no price, no draft');
});

test('destination and offer drafts: artists skipped, offer copy kept verbatim, expired offers dropped', () => {
  assert.equal(core.placeDraft(artist), null);
  const p = core.placeDraft(stay);
  assert.equal(p.category, 'travel');
  assert.match(p.url, /^https:\/\/www\.roamwise\.co\.in\/stays\/almora\//);
  const o = core.offerDraft(offer, NOW);
  assert.equal(o.title, offer.title); assert.equal(o.body, offer.body); assert.equal(o.verifiedOfferId, 'winter10');
  assert.equal(core.offerDraft({ ...offer, expiresAt: '2026-11-01T00:00:00Z' }, NOW), null);
  assert.equal(core.offerDraft({ ...offer, status: 'draft' }, NOW), null);
  const order = core.candidateDrafts({ products: [oldCap, tee], places: [stay, artist], offers: [offer], nowMs: NOW }).map((x) => x.kind + ':' + x.itemId);
  assert.deepEqual(order, ['offer:winter10', 'shop:kumaon-tee', 'destination:milan-heights', 'shop:old-cap']);
});

test('an auto draft cannot be delivered until an admin approval marks it reviewed', () => {
  const doc = core.queueDoc(core.shopDraft(tee, NOW), new Date(NOW).toISOString());
  assert.equal(doc.status, 'queued'); assert.equal(doc.source, 'auto'); assert.equal(doc.reviewedContent, false);
  const approved = { ...doc, status: 'approved', approvedBy: 'boss', approvedAt: new Date(NOW).toISOString() };
  assert.equal(campaignValidation(approved, NOW, []), 'review_required');
  assert.equal(campaignValidation({ ...approved, reviewedContent: true }, NOW, []), null);
  assert.equal(campaignValidation({ ...approved, reviewedContent: true, image: 'http://x.example/a.jpg' }, NOW, []), 'unsafe_image');
  assert.equal(preferenceAllows('shop', {}), false, 'shop picks are opt-in');
  assert.equal(preferenceAllows('shop', { shop: true }), true);
  assert.equal(throttleSeconds('shop'), 3 * 86400);
});

function fakeDeps(queued = []) {
  const kv = new Map(), created = [];
  return { created, kv, deps: {
    queued: async () => queued, offers: async () => [offer], products: async () => [oldCap, tee],
    places: async () => [stay], create: async (id, doc) => { created.push({ id, doc }); return true; },
    kv: { get: async (k) => kv.get(k) || null, put: async (k, v) => { kv.set(k, v); } },
  } };
}

test('daily drafter: at most 2 a day, a mix, each item once, and stops when approvals back up', async () => {
  const f = fakeDeps();
  const r1 = await runDiscoveryDrafts({}, { deps: f.deps, now: NOW });
  assert.deepEqual(r1.drafted.map((x) => x.kind), ['offer', 'shop']);
  assert.equal(f.created.length, 2);
  const r2 = await runDiscoveryDrafts({}, { deps: { ...f.deps, queued: async () => f.created.map((c) => c.doc) }, now: NOW + 86400000 });
  assert.deepEqual(r2.drafted.map((x) => x.kind), ['destination'], 'never re-drafts the offer or tee; room for 1 more');
  const backlog = await runDiscoveryDrafts({}, { deps: { ...f.deps, queued: async () => [{ source: 'auto' }, { source: 'auto' }, { source: 'auto' }] }, now: NOW });
  assert.equal(backlog.skipped, 'approvals_backlog');
  assert.equal((await runDiscoveryDrafts({ DISCOVERY_DRAFTS: 'false' }, { deps: f.deps })).skipped, 'switched_off');
});

test('founder morning push mentions what is ready to approve', () => {
  const feed = { checked: '2026-11-29', advisories: [] };
  const pending = core.pendingSummary([{ status: 'queued', source: 'auto', kind: 'shop' }, { status: 'queued', source: 'auto', kind: 'offer' }, { status: 'approved', kind: 'shop' }]);
  assert.equal(pending.count, 2);
  const d = buildTeamDigest(feed, '2026-11-30', { affectedBookings: 0, newLeads: 1, pending });
  assert.match(d.push.title, /^RoamWise today: 0 advisories · 2 to approve$/);
  assert.match(d.push.body, /ready to send: 1 shop, 1 offer/);
  assert.match(d.push.body, /1 new stay request/);
  assert.ok(d.lines.some((l) => /Notifications ready to approve: 2/.test(l)));
});

test('every push carries the RoamWise brand: Android logo silhouette + crimson, web full-colour logo, safe picture only', async () => {
  const { sendOne } = await import('../worker/handlers/push.js');
  const sent = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (_u, init) => { sent.push(JSON.parse(init.body).message); return new Response('{}', { status: 200 }); };
  try {
    await sendOne('t', 'p', 'TOKEN', { title: 'Hi', body: 'There', image: 'https://roamwise.co.in/shop/img/tee.jpg' }, { rw_category: 'shop' }, 'https://www.roamwise.co.in/shop/');
    await sendOne('t', 'p', 'TOKEN', { title: 'Hi', body: 'There', image: 'javascript:alert(1)' }, null, null);
  } finally { globalThis.fetch = orig; }
  assert.equal(sent[0].android.notification.icon, 'ic_stat_roamwise');
  assert.equal(sent[0].android.notification.color, '#C8102E');
  assert.equal(sent[0].android.notification.channel_id, 'rw_shop');
  assert.equal(sent[0].notification.image, 'https://roamwise.co.in/shop/img/tee.jpg');
  assert.match(sent[0].webpush.notification.icon, /icons\/icon-192\.png$/);
  assert.equal(sent[0].webpush.fcm_options.link, 'https://www.roamwise.co.in/shop/');
  assert.equal(sent[1].notification.image, undefined, 'unsafe picture dropped');
  assert.equal(sent[1].android.notification.icon, 'ic_stat_roamwise', 'brand even without a category');
});
