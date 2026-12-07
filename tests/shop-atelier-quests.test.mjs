import test from 'node:test';
import assert from 'node:assert/strict';
import { PIECES, publicPieces, handleAtelier, priceNow } from '../worker/lib/shop-atelier.js';
import { QUESTS, TRACKS, SPEND_MULTIPLE, EARN_PURPOSE, publicQuests } from '../worker/lib/shop-atelier-quests.js';
import { signLink } from '../worker/lib/wallet-core.js';

function env() {
  const store = new Map();
  return { WALLET_LINK_SECRET: 'test-secret-test-secret', store,
    RECORDS: { get: async (k) => (store.has(k) ? { text: async () => store.get(k) } : null), put: async (k, v) => { store.set(k, String(v)); } } };
}
const NOW = new Date('2026-12-08T06:00:00Z');
const deps = (alerts) => ({ overLimit: async () => false, alertFounder: async (_e, a) => { alerts.push(a); }, now: () => NOW });
const call = (e, path, init, d) => handleAtelier(new Request('https://x/' + path, init), e, path.split('?')[0], d);
const post = (e, alerts, b) => call(e, 'shop/atelier/quest', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }, deps(alerts));
const form = (o) => { const f = new FormData(); for (const [k, v] of Object.entries(o)) f.set(k, v); return f; };

test('founder rules: only limited pieces are earned, a minority of each edition, every trail asks for more than the piece is worth and brings someone in', () => {
  const perPiece = {};
  for (const q of QUESTS) {
    const p = PIECES.find((x) => x.id === q.piece);
    assert.ok(p, q.id + ' names a real piece');
    assert.equal(p.tier, 'limited', q.id + ': reserve, luxury and patron pieces are never earned');
    assert.ok(TRACKS[q.track], q.id + ' track');
    perPiece[p.id] = (perPiece[p.id] || 0) + q.slots;
    assert.ok(q.steps.length >= 3 && q.days >= 90, q.id + ' is real work over real time');
    /* value: a spend trail is >= 5x the piece; a creator trail brings >= 10 first orders; a partner trail hosts >= 5 creators */
    assert.ok((q.spend || 0) >= SPEND_MULTIPLE * p.price || (q.refs || 0) >= 10 || (q.stays || 0) >= 5, q.id + ' delivers more than the piece is worth');
    if (q.cash) assert.ok(q.cash >= p.price, q.id + ' cash to creators covers the piece');
    assert.ok(q.steps.some((s) => /friends?|introduce|code/i.test(s)), q.id + ' has a milestone that brings other people in');
    if (q.track !== 'traveller') assert.ok(q.rules.some((r) => /paid-partnership label/.test(r)), q.id + ' posts are labelled as partnerships');
    assert.ok(!/\b(win|lucky|draw|lottery|free)\b/i.test([q.title, q.line, ...q.steps].join(' ')), q.id + ' is earned, never a draw');
  }
  for (const [pid, slots] of Object.entries(perPiece)) assert.ok(slots * 2 <= PIECES.find((p) => p.id === pid).edition + 1, pid + ': most of the edition stays for buyers');
  assert.deepEqual([...new Set(QUESTS.map((q) => q.track))].sort(), ['creator', 'partner', 'traveller']);
});

test('pieces endpoint lists the trails with places left; starting a trail is counted once per person and needs no payment', async () => {
  const e = env(), alerts = [];
  const d0 = await (await call(e, 'shop/atelier/pieces', {}, deps(alerts))).json();
  assert.equal(d0.quests.length, QUESTS.length);
  const q0 = d0.quests.find((q) => q.id === 'reel-maker');
  assert.equal(q0.left, q0.slots); assert.equal(q0.walking, 0); assert.match(q0.pieceTitle, /Buransh/);
  assert.equal((await post(e, alerts, { quest: 'nope', name: 'Asha', phone: '9876543210' })).status, 404);
  assert.equal((await post(e, alerts, { quest: 'reel-maker', name: 'A' })).status, 422);
  const ok = await post(e, alerts, { quest: 'reel-maker', name: 'Asha <b>', phone: '98765 43210', city: 'Delhi', handle: '@asha' });
  assert.equal(ok.status, 200); assert.match((await ok.json()).message, /90 days/);
  await post(e, alerts, { quest: 'reel-maker', name: 'Asha', phone: '+91 9876543210' });
  assert.equal(alerts.length, 1, 'the founder hears about a new walker once');
  const d1 = await (await call(e, 'shop/atelier/pieces', {}, deps(alerts))).json();
  assert.equal(d1.quests.find((q) => q.id === 'reel-maker').walking, 1);
  const stored = [...e.store.keys()].filter((k) => k.startsWith('shop-atelier/claims/'));
  assert.equal(stored.length, 2); assert.ok(!e.store.get(stored[0]).includes('<b>'));
  assert.ok(!e.store.get('shop-atelier/quests.json').includes('9876543210'), 'the public count keeps no phone number');
});

test('a finished trail: proof needed, founder gets a signed link, the earned piece takes an edition number, raises the price and shows on the roll', async () => {
  const e = env(), alerts = [];
  assert.equal((await post(e, alerts, { quest: 'reel-maker', stage: 'claim', name: 'Asha', phone: '9876543210', proof: 'short' })).status, 422);
  const r = await post(e, alerts, { quest: 'reel-maker', stage: 'claim', name: 'Asha', phone: '9876543210', proof: 'reels: instagram.com/reel/1 … orders on code ASHA10: #1201 #1207' });
  assert.equal(r.status, 200);
  const link = new URL(alerts[0].link);
  assert.equal(link.searchParams.get('q'), 'reel-maker'); assert.equal(link.searchParams.get('p'), 'buransh-collector');
  const t = link.searchParams.get('t');
  /* a buy link cannot issue an earned piece, and an earn link cannot be moved to another trail or piece */
  const buy = await signLink(e.WALLET_LINK_SECRET, 'atelier-issue', 'buransh-collector', NOW.getTime() + 1e6);
  assert.equal((await call(e, 'shop/atelier/issue?p=buransh-collector&q=reel-maker&t=' + encodeURIComponent(buy), {}, deps(alerts))).status, 403);
  assert.equal((await call(e, 'shop/atelier/issue?p=buransh-collector&q=pahadi-regular&t=' + encodeURIComponent(t), {}, deps(alerts))).status, 403);
  assert.equal((await call(e, 'shop/atelier/issue?p=out-of-office-studio&q=reel-maker&t=' + encodeURIComponent(t), {}, deps(alerts))).status, 403);
  assert.equal((await call(e, 'shop/atelier/issue?p=buransh-collector&t=' + encodeURIComponent(t), {}, deps(alerts))).status, 403);
  const page = await call(e, 'shop/atelier/issue?p=buransh-collector&q=reel-maker&t=' + encodeURIComponent(t), {}, deps(alerts));
  assert.equal(page.status, 200); assert.match(await page.text(), /earned on the trail/);
  const done = await call(e, 'shop/atelier/issue', { method: 'POST', body: form({ p: 'buransh-collector', q: 'reel-maker', t, owner: 'Asha Bisht', city: 'Delhi' }) }, deps(alerts));
  assert.equal(done.status, 200);
  const cert = /RW-BURANSH-COLLECTOR-1-[0-9A-F]{20}/.exec(await done.text())[0];
  const v = await (await call(e, 'shop/atelier/verify?c=' + cert, {}, deps(alerts))).json();
  assert.equal(v.genuine, true); assert.equal(v.earned, 'The Reel Maker'); assert.equal(v.inChain, true);
  const d = await (await call(e, 'shop/atelier/pieces', {}, deps(alerts))).json();
  const piece = d.pieces.find((p) => p.id === 'buransh-collector'), p0 = PIECES.find((p) => p.id === 'buransh-collector');
  assert.equal(piece.sold, 1); assert.equal(piece.price, priceNow(p0, 1)); assert.ok(piece.price > p0.price, 'an earned piece raises the next price like a sale');
  const q = d.quests.find((x) => x.id === 'reel-maker');
  assert.equal(q.earned, 1); assert.equal(q.left, q.slots - 1);
  assert.deepEqual(d.roll.map((x) => [x.name, x.city, x.trail, x.piece, x.number]), [['Asha Bisht', 'Delhi', 'The Reel Maker', 'Buransh, First Light', 1]]);
});

test('places run out: when a trail\'s slots are earned, or the edition is placed, nobody new can start or be issued', async () => {
  const e = env(), alerts = [];
  const q = QUESTS.find((x) => x.id === 'patron-of-the-circle');
  e.store.set('shop-atelier/ledger.json', JSON.stringify({ sold: { 'founders-box': [{ n: 1, issuedAt: '2026-12-01T00:00:00.000Z', owner: 'A', city: '', earned: q.id }] } }));
  assert.equal((await post(e, alerts, { quest: q.id, name: 'Late Host', phone: '9876543210' })).status, 409);
  const t = await signLink(e.WALLET_LINK_SECRET, EARN_PURPOSE, 'founders-box:' + q.id, NOW.getTime() + 1e6);
  assert.equal((await call(e, 'shop/atelier/issue?p=founders-box&q=' + q.id + '&t=' + encodeURIComponent(t), {}, deps(alerts))).status, 409);
  const full = { sold: { 'out-of-office-studio': Array.from({ length: 10 }, (_, i) => ({ n: i + 1, issuedAt: '2026-12-01T00:00:00.000Z', owner: 'B', city: '' })) } };
  const view = publicQuests(full, { on: {} }, publicPieces(full));
  assert.equal(view.quests.find((x) => x.id === 'open-door').left, 0, 'a fully placed edition leaves nothing to earn');
  assert.equal(view.roll.length, 0, 'bought pieces are not on the roll of honour');
});
