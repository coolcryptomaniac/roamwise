import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCreators, creatorSale, TERMS, cityKey } from '../worker/lib/shop-creators.js';
import { signLink, walletKey, spendableFor, spend, creditCreator, emptyWallet, expireCredit } from '../worker/lib/wallet-core.js';
import { lookupCode } from '../worker/lib/shop-discount.js';

function env() {
  const r2 = new Map(), kvm = new Map();
  return { WALLET_LINK_SECRET: 'test-secret-test-secret', r2, kvm,
    RECORDS: { get: async (k) => (r2.has(k) ? { text: async () => r2.get(k) } : null), put: async (k, v, opt = {}) => { if (opt.onlyIf?.get?.('If-None-Match') === '*' && r2.has(k)) return null; r2.set(k, String(v)); return { key: k }; }, delete: async k => { r2.delete(k); } },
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
  assert.equal((await call(e, 'shop/creators/approve', form({ a: id, t }), d)).status, 422);
  const ok = await call(e, 'shop/creators/approve', form({ a: id, t, ownershipReviewed: 'yes' }), d);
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

import { triage, followersNum, PILOT_CAP } from '../worker/lib/shop-creators.js';
test('screening: reads follower figures and gives a verdict with plain reasons', () => {
  assert.deepEqual(['12k', '3,040', '1.2M', '2 L', '', 'lots'].map(followersNum), [12000, 3040, 1200000, 200000, null, null]);
  const ok = { id: 'x1', name: 'A B', email: 'a@example.com', phone: '9876543210', city: 'Shimla', handle: 'a.b', followers: '3,040', about: 'I shoot and edit slow travel reels from small hill towns every month.' };
  assert.equal(triage(ok).verdict, 'review');
  assert.equal(triage(ok, { verified: 3100 }).reasons[0], 'Passed every check (followers confirmed on Instagram)');
  assert.deepEqual(triage({ ...ok, followers: '400' }).reasons, ['Under 1,000 followers (400)', 'Follower count is not independently verified']);
  assert.equal(triage({ ...ok, followers: '50k' }, { verified: 900 }).verdict, 'review', 'Instagram wins over their own figure');
  assert.equal(triage({ ...ok, about: 'hi' }).verdict, 'review');
  assert.equal(triage({ ...ok, email: 'a@mailinator.com' }).verdict, 'review');
  assert.equal(triage(ok, { earlier: [{ id: 'x0', email: 'other@example.com', phone: '+91 98765 43210', handle: 'zz' }] }).reasons[0], 'This person has applied before');
  assert.equal(triage(ok, { creators: [{ id: 'c', status: 'active', cityKey: cityKey('Shimla') }] }).verdict, 'waitlist');
});

test('screening remains advisory even with legacy auto enabled and verified metrics', async () => {
  const good = { ...APP, about: 'I paint and film small hill towns and post two reels every week for my followers.' };
  const e = env(), alerts = [], mails = [], d = { ...deps(alerts), igFollowers: async () => null, sendMail: async (_e, m) => { mails.push(m); return { ok: true }; } };
  e.RECORDS.list = async ({ prefix }) => ({ objects: [...e.r2.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })), truncated: false });
  let r = await (await post(e, 'shop/creators/apply', good, d)).json();
  assert.equal(r.approved, undefined);
  assert.match(alerts[0].text, /Follower count is not independently verified/);
  e.r2.set('shop-creators/config.json', JSON.stringify({ auto: true }));
  r = await (await post(e, 'shop/creators/apply', { ...good, email: 'new@example.com', phone: '90000 22222', handle: 'new.one', city: 'Kasauli' }, d)).json();
  assert.equal(r.approved, undefined);
  r = await (await post(e, 'shop/creators/apply', { ...good, email: 'third@example.com', phone: '90000 33333', handle: 'third.one', city: 'Manali' }, { ...d, igFollowers: async () => 12000 })).json();
  assert.equal(r.approved, undefined);
  assert.equal(Object.keys(JSON.parse(e.r2.get('shop-creators/creators.json') || '{"creators":{}}').creators).length, 0);
  assert.equal(mails.length, 0);
  assert.equal([...e.kvm.keys()].filter((k) => k.startsWith('wallet:')).length, 0);
});

import { runCreatorAutoCredit, AUTO_CASH } from '../worker/lib/shop-creators.js';
import { balance } from '../worker/lib/wallet-core.js';
test('automatic commission: matured paid orders only, once a month, within the monthly limit, never twice', async () => {
  const e = env(), alerts = [], mails = [], day = 86400000, t0 = Date.parse('2027-01-20T06:00:00Z');
  const mk = (id, name, sales) => ({ id, name, email: id + '@example.com', phone: '9000000000', city: name, cityKey: name.toLowerCase(), handle: id, code: id.toUpperCase() + '10', status: 'active', sales, months: {} });
  const at = (d) => new Date(t0 - d * day).toISOString();
  e.r2.set('shop-creators/creators.json', JSON.stringify({ creators: {
    a: mk('a', 'Almora', [{ order: 'o1', rupees: 3000, at: at(20) }, { order: 'o2', rupees: 2000, at: at(16) }, { order: 'o3', rupees: 9000, at: at(3) }, { order: 'o4', rupees: 5000, at: at(30), own: true }, { order: 'o5', rupees: 4000, at: at(25) }]),
    b: mk('b', 'Shimla', [{ order: 'o6', rupees: 1200000, at: at(40) }]),
    c: { ...mk('c', 'Manali', [{ order: 'o7', rupees: 1000, at: at(40) }]), status: 'ended' } } }));
  const d = { now: () => new Date(t0), alertFounder: async (_e, a) => { alerts.push(a); }, sendMail: async (_e, m) => { mails.push(m); return { ok: true }; },
    getOrder: async (id) => (id === 'o5' ? { status: 'refunded_to_wallet' } : { status: 'paid' }) };
  const r = await runCreatorAutoCredit(e, d);
  assert.deepEqual(r.credited.map((x) => [x.name, x.amount, x.orders]), [['Almora', 500, 2]], '10% of the two matured, paid, not-own orders');
  assert.deepEqual(r.held.map((x) => [x.name, x.amount]), [['Shimla', 120000]], 'over the ₹1,00,000 monthly limit: left for the founder');
  assert.equal(r.cap, AUTO_CASH.monthlyCap); assert.equal(r.used, 500);
  const store = JSON.parse(e.r2.get('shop-creators/creators.json'));
  assert.equal(store.creators.a.sales.find((s) => s.order === 'o5').void, 'refunded or cancelled');
  assert.equal(store.creators.a.sales.find((s) => s.order === 'o3').paid, undefined, 'a 3-day-old order waits');
  const wallets = [...e.kvm.keys()].filter((k) => k.startsWith('wallet:'));
  assert.equal(wallets.length, 1); assert.equal(balance(JSON.parse(e.kvm.get(wallets[0]))), 500);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'a@example.com'); assert.match(mails[0].text, /Mohit Pandey\nFounder, RoamWise$/);
  assert.match(alerts[0].text, /NOT credited/);
  const again = await runCreatorAutoCredit(e, d);
  assert.deepEqual([again.credited.length, again.held.length, alerts.length], [0, 0, 1], 'a second run the same month does nothing and stays quiet');
  assert.equal(balance(JSON.parse(e.kvm.get(wallets[0]))), 500);

  e.r2.set('shop-creators/config.json', JSON.stringify({ autoCash: false }));
  assert.equal((await runCreatorAutoCredit(e, { ...d, now: () => new Date(t0 + 31 * day) })).reason, 'off');
  const noCheck = env(); noCheck.r2.set('shop-creators/creators.json', JSON.stringify({ creators: { a: mk('a', 'Almora', [{ order: 'o1', rupees: 3000, at: at(20) }]) } }));
  assert.equal((await runCreatorAutoCredit(noCheck, { ...d, getOrder: async () => undefined })).credited.length, 0, 'an order that cannot be checked is not credited');
});

test('100-creator pilot: reservations serialized, overflow waitlisted, slots not silently recycled', async () => {
  const e = env(), alerts = [], d = deps(alerts), creators = {};
  for (let i = 0; i < 99; i++) creators['seed'+i] = { id: 'seed'+i, name: 'Synthetic '+i, status: 'active', city: 'Seed '+i, cityKey: 'seed' };
  e.r2.set('shop-creators/creators.json', JSON.stringify({ creators }));
  assert.equal(PILOT_CAP, 100);
  const apps = [{ ...APP, name: 'Pilot One', city:'Almora', handle:'pilot.one', email:'one@example.test' }, { ...APP, name:'Pilot Two', city:'Bageshwar', handle:'pilot.two', email:'two@example.test' }];
  for (const a of apps) assert.equal((await post(e, 'shop/creators/apply', a, d)).status, 200);
  const links = alerts.map(x => /approve\?a=([a-z0-9]+)&t=(\S+)/.exec(x.text)).map(m=>({a:m[1],t:decodeURIComponent(m[2]),ownershipReviewed:'yes'}));
  const results = await Promise.all(links.map(l=>call(e,'shop/creators/approve',form(l),d)));
  assert.equal(results.filter(r=>r.status===200).length,1);
  const store = JSON.parse(e.r2.get('shop-creators/creators.json'));
  assert.equal(Object.values(store.creators).filter(c=>c.status==='active').length,100);
  assert.equal(JSON.parse(e.r2.get('shop-creators/pilot-reservations.json')).reservedIds.length,100);
  const third = { ...APP, name:'Pilot Three', city:'Pithoragarh', handle:'pilot.three', email:'three@example.test' };
  assert.equal((await (await post(e,'shop/creators/apply',third,d)).json()).waitlist,true);
  const m = /approve\?a=([a-z0-9]+)&t=(\S+)/.exec(alerts.at(-1).text);
  const form3={a:m[1],t:decodeURIComponent(m[2]),ownershipReviewed:'yes'};
  assert.equal((await call(e,'shop/creators/approve',form(form3),d)).status,409);
  store.creators.seed0.status='ended';
  e.r2.set('shop-creators/creators.json',JSON.stringify(store));
  assert.equal((await call(e,'shop/creators/approve',form(form3),d)).status,409,'ended seats not automatically recycled during pilot');
  assert.equal((await (await call(e,'shop/creators/cities',{},d)).json()).pilot.remaining,0);
  assert.equal([...e.kvm.keys()].filter(k=>k.startsWith('wallet:')).length,0);
});

test('unreadable pilot capacity and existing approval lock fail closed without granting code', async () => {
  const e=env(),alerts=[],d=deps(alerts);
  await post(e,'shop/creators/apply',APP,d);
  const m=/approve\?a=([a-z0-9]+)&t=(\S+)/.exec(alerts[0].text),f={a:m[1],t:decodeURIComponent(m[2]),ownershipReviewed:'yes'};
  e.r2.set('shop-creators/pilot-approval.lock','stale');
  assert.equal((await call(e,'shop/creators/approve',form(f),d)).status,503);
  assert.equal(e.r2.get('shop-creators/pilot-approval.lock'),'stale');
  e.r2.delete('shop-creators/pilot-approval.lock');
  e.r2.set('shop-creators/pilot-reservations.json','not-json');
  assert.equal((await call(e,'shop/creators/approve',form(f),d)).status,503);
  assert.equal(e.r2.has('shop-creators/creators.json'),false);
});
