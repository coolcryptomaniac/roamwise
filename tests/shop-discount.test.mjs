import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDiscount, bestDiscount, bulkPct, lookupCode, memberDiscount, secretCodes, countCodeUse, BANNER_CODE, SECRET_KINDS } from '../worker/lib/shop-discount.js';

const r2 = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k) } : null; }, async put(k, v) { m.set(k, v); } }; };
const kv = () => { const m = new Map(); return { async get(k) { return m.has(k) ? m.get(k) : null; }, async put(k, v) { m.set(k, v); } }; };
const cat = { products: [{ id: 'tee', maxDiscount: 0.34 }, { id: 'mug', maxDiscount: 0.32 }, { id: 'unknown-cost' }] };
const priced = { lines: [{ id: 'tee', linePaise: 109900 }, { id: 'mug', linePaise: 64900 }, { id: 'unknown-cost', linePaise: 10000 }], subtotalPaise: 184800, shippingPaise: 0, totalPaise: 184800 };

test('a discount is capped per product by its profit floor; unknown-cost items are never discounted; delivery untouched', () => {
  const r = applyDiscount({ ...priced, shippingPaise: 9900, totalPaise: 194700 }, cat, { pct: 0.5, kind: 'bestfriend' });
  assert.deepEqual(r.lines.map((l) => l.discountPaise), [37300, 20700, 0]); // 34% and 32%, whole rupees, rounded down
  assert.equal(r.discountPaise, 58000); assert.equal(r.totalPaise, 184800 - 58000 + 9900);
  assert.equal(applyDiscount(priced, cat, { pct: 0.1 }).lines[0].discountPaise, 10900);
});

test('bulk price tiers and best-of (no stacking)', () => {
  assert.equal(bulkPct([{ qty: 9 }]), 0); assert.equal(bulkPct([{ qty: 6 }, { qty: 4 }]), 0.10); assert.equal(bulkPct([{ qty: 25 }]), 0.15); assert.equal(bulkPct([{ qty: 50 }]), 0.20);
  const best = bestDiscount(priced, cat, [{ qty: 30 }], [{ pct: 0.10, kind: 'banner', code: BANNER_CODE }, null]);
  assert.equal(best.discount.kind, 'bulk'); assert.equal(best.discount.pct, 0.15); assert.equal(best.code, undefined);
  const code = bestDiscount(priced, cat, [{ qty: 1 }], [{ pct: 0.3, kind: 'friend', code: 'RWABCDEFGH' }]);
  assert.equal(code.code, 'RWABCDEFGH'); assert.equal(code.discountPaise, 32900 + 19400);
});

test('secret codes: made once, emailed once, private, with use limits; banner code is public', async () => {
  const mails = [], env = { RECORDS: r2(), RW_KV: kv() };
  let n = 0; const deps = { randomBytes: (k) => Uint8Array.from({ length: k }, () => (n++ * 7) % 251), sendMail: async (_e, m) => { mails.push(m); return { ok: true }; } };
  const codes = await secretCodes(env, deps);
  assert.equal(Object.keys(codes).length, Object.values(SECRET_KINDS).reduce((s, k) => s + k.count, 0));
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'founder@roamwise.co.in');
  for (const c of Object.keys(codes)) { assert.match(c, /^RW[A-HJKMNP-Z2-9]{8}$/); assert.ok(mails[0].text.includes(c)); }
  await secretCodes(env, deps); assert.equal(mails.length, 1, 'never re-sent or regenerated');
  const best = Object.entries(codes).find(([, v]) => v.kind === 'bestfriend')[0];
  assert.deepEqual((await lookupCode(env, best.toLowerCase(), deps)).pct, 0.5);
  assert.equal((await lookupCode(env, 'roamwise-10', deps)).pct, 0.1);
  assert.equal((await lookupCode(env, 'NOPE1234', deps)).error, 'code_invalid');
  for (let i = 0; i < SECRET_KINDS.bestfriend.maxUses; i++) await countCodeUse(env, best);
  assert.equal((await lookupCode(env, best, deps)).error, 'code_used_up');
});

test('member price: Pro (not expired) or a live partner; anything else gets nothing', async () => {
  const users = { pro: { pro: true }, lapsed: { pro: true, proUntil: Date.now() - 1000 }, artist: {} };
  const apps = { artist__artist: { stage: 'live' }, lapsed__creator: { stage: 'review' } };
  const deps = { verifyIdToken: async (t) => (t.startsWith('ok:') ? { uid: t.slice(3) } : null), getUser: async (u) => users[u] || null, getApp: async (id) => apps[id] || null, roles: ['creator', 'artist'] };
  assert.equal((await memberDiscount('ok:pro', deps)).pct, 0.1);
  assert.equal((await memberDiscount('ok:artist', deps)).label, 'RoamWise partner price');
  assert.equal(await memberDiscount('ok:lapsed', deps), null);
  assert.equal(await memberDiscount('forged', deps), null);
  assert.equal(await memberDiscount('', deps), null);
});
