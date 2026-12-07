import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCreators, creatorSale, TERMS, cityKey } from '../worker/lib/shop-creators.js';
import { signLink, walletKey, spendableFor, spend, creditCreator, emptyWallet, expireCredit } from '../worker/lib/wallet-core.js';
import { lookupCode } from '../worker/lib/shop-discount.js';

function env() {
  const r2 = new Map(), kvm = new Map();
  return { WALLET_LINK_SECRET: 'test-secret-test-secret', r2, kvm,
    RECORDS: { get: async (k) => (r2.has(k) ? { text: async () => r2.get(k) } : null), put: async (k, v) => { r2.set(k, String(v)); } },
    RW_KV: { get: async (k, t) => (kvm.has(k) ? (t === 'json' ? JSON.parse(kvm.get(k)) : kvm.get(k)) : null), put: async (k, v) => { kvm.set(k, String(v)); }, delete: async (k) => { kvm.delete(k); } } };
}
const NOW = new Date('2026-12-10T06:00:00Z');
const deps = (alerts = []) => ({ overLimit: async () => false, alertFounder: async (_e, a) => { alerts.push(a); }, now: () => NOW });
const call = (e, path, init, d) => handleCreators(new Request('https://x/' + path, init), e, path.split('?')[0], d);
const post = (e, path, b, d) => call(e, path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }, d);
const form = (o) => { const f = new FormData(); for (const k in o) f.set(k, String(o[k])); return { method: 'POST', body: f }; };
const APP = { name: 'Natasha Guleria', email: 'N@Example.com', phone: '98765 43210', city: 'Shimla', handle: '@natasha.art', followers: '12k', agree: true };

test('terms: free to join, fixed deal, shop-only credit that lapses', () => {
  assert.deepEqual({ ...TERMS }, { base: 2000, minReels: 2, minStories: 4, commission: 0.10, followerPct: 0.10, creditDays: 60 });
  const t0 = Date.parse('2026-12-10T00:00:00Z');
  const w = creditCreator(emptyWallet('a@b.co'), { refId: 'creator:x:2026-12:1', amount: 2000 }, t0).wallet;
  assert.equal(spendableFor(w, 1500, 'shop', t0), 2000);          // not a coin: no 10% cap
  assert.equal(spendableFor(w, 1500, 'stay', t0), 0);             // never on stays
  assert.equal(spendableFor(w, 1500, 'shop', t0 + 61 * 86400000), 0); // gone after 60 days
  assert.equal(spend(w, 1500, 'o1', t0, 'shop').used[0].amount, 1500);
  assert.throws(() => spend(w, 500, 'o2', t0, 'stay'));
  const ex = expireCredit(w, t0 + 61 * 86400000); assert.equal(ex.lapsed, 2000); assert.equal(ex.refunding, 0); // never cashed
  assert.equal(creditCreator(w, { refId: 'creator:x:2026-12:1', amount: 2000 }, t0).duplicate, true);
});

test('apply -> approve (one ambassador per city, personal 10% code) -> monthly credit from the desk', async () => {
  const e = env(), alerts = [], d = deps(alerts);
  assert.equal((await post(e, 'shop/creators/apply', { ...APP, agree: false }, d)).status, 422);
  assert.equal((await post(e, 'shop/creators/apply', { ...APP, email: 'nope' }, d)).status, 422);
  assert.equal((await post(e, 'shop/creators/apply', APP, d)).status, 200);
  const approve = /approve\?a=([a-z0-9]+)&t=(\S+)/.exec(alerts[0].text), id = approve[1], t = decodeURIComponent(approve[2]);
  assert.equal((await call(e, 'shop/creators/approve?a=' + id + '&t=bad', {}, d)).status, 403);
  assert.equal((await call(e, 'shop/creators/approve?a=' + id + '&t=' + encodeURIComponent(t), {}, d)).status, 200);
  const ok = await call(e, 'shop/creators/approve', form({ a: id, t }), d);
  assert.equal(ok.status, 200); assert.match(await ok.text(), /NATASHA10/);
  assert.deepEqual((await (await call(e, 'shop/creators/cities', {}, d)).json()).taken, ['Shimla']);
  // the code works for followers: 10%, once per person
  const c = await lookupCode(e, 'natasha10', {}, { phone: '9000000001' });
  assert.equal(c.pct, 0.10); assert.equal(c.kind, 'creator');
  // a second creator for the same city goes to the waiting list and cannot be approved
  const again = await (await post(e, 'shop/creators/apply', { ...APP, name: 'Other Person', email: 'o@example.com', city: ' shimla ' }, d)).json();
  assert.equal(again.waitlist, true);
  const a2 = /approve\?a=([a-z0-9]+)&t=(\S+)/.exec(alerts[1].text);
  assert.equal((await call(e, 'shop/creators/approve', form({ a: a2[1], t: decodeURIComponent(a2[2]) }), d)).status, 409);
  assert.equal(cityKey('  Shim-la '), 'shimla');

  // two follower orders and one of her own on the code
  assert.equal(await creatorSale(e, { id: 'o1', totalPaise: 129900, discount: { code: 'NATASHA10' }, customer: { email: 'fan@example.com' } }, d), true);
  assert.equal(await creatorSale(e, { id: 'o1', totalPaise: 129900, discount: { code: 'NATASHA10' }, customer: { email: 'fan@example.com' } }, d), false); // once per order
  await creatorSale(e, { id: 'o2', totalPaise: 250100, discount: { code: 'NATASHA10' }, customer: { email: 'fan2@example.com' } }, d);
  await creatorSale(e, { id: 'o3', totalPaise: 500000, discount: { code: 'NATASHA10' }, customer: { email: 'n@example.com' } }, d); // her own: no commission
  assert.equal(await creatorSale(e, { id: 'o4', totalPaise: 99900, discount: { code: 'ROAMWISE10' } }, d), false);

  const desk = await signLink(e.WALLET_LINK_SECRET, 'creator-desk', 'desk', NOW.getTime() + 86400000);
  assert.equal((await call(e, 'shop/creators/desk?t=nope', {}, d)).status, 403);
  // too few posts: commission only (10% of 1,299 + 2,501 = 380), no base
  let r = await (await call(e, 'shop/creators/desk', form({ t: desk, id, act: 'credit', reels: 1, stories: 4 }), d)).text();
  assert.match(r, /Credited ₹380 RoamWise Cash/);
  const key = 'wallet:' + await walletKey('n@example.com');
  assert.equal(JSON.parse(e.kvm.get(key)).lots[0].amount, 380);
  // posts done: the base, once
  r = await (await call(e, 'shop/creators/desk', form({ t: desk, id, act: 'credit', reels: 2, stories: 5 }), d)).text();
  assert.match(r, /Credited ₹2,000 RoamWise Cash/);
  r = await (await call(e, 'shop/creators/desk', form({ t: desk, id, act: 'credit', reels: 3, stories: 9 }), d)).text();
  assert.match(r, /Nothing to credit/);
  const w = JSON.parse(e.kvm.get(key));
  assert.equal(w.lots.reduce((s, l) => s + l.amount, 0), 2380); assert.ok(w.lots.every((l) => l.scope === 'shop' && l.source === 'bonus'));
  // ending frees the city and switches the code off
  await call(e, 'shop/creators/desk', form({ t: desk, id, act: 'end' }), d);
  assert.deepEqual((await (await call(e, 'shop/creators/cities', {}, d)).json()).taken, []);
  assert.equal((await lookupCode(e, 'NATASHA10', {}, { phone: '9000000002' })).error, 'code_off');
});
