import test from 'node:test';
import assert from 'node:assert/strict';
import { applyDiscount, bestDiscount, bulkPct, lookupCode, memberDiscount, secretCodes, countCodeUse, BANNER_CODE, SECRET_KINDS, handleShopCode, codeReach } from '../worker/lib/shop-discount.js';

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

test('codes email: one-tap on/off switches and how far each code really goes; switched-off codes are refused (5 Dec 2026)', async () => {
  const mails = [], env = { RECORDS: r2(), RW_KV: kv(), WALLET_LINK_SECRET: 'k'.repeat(32) };
  let n = 0; const deps = { randomBytes: (k) => Uint8Array.from({ length: k }, () => (n++ * 7) % 251), sendMail: async (_e, m) => { mails.push(m); return { ok: true }; } };
  const codes = await secretCodes(env, deps);
  const best = Object.entries(codes).find(([, v]) => v.kind === 'bestfriend')[0];
  assert.match(mails[0].text, /Switch OFF: https:\/\/\S+\/shop\/code\?c=/); assert.match(mails[0].text, /Capped to keep 20% profit: .*Oversized graphic tee 33%/);
  assert.match(mails[0].text, /Send me this list again/);
  assert.ok(codeReach(0.5).every(([, p]) => p <= 50 && p >= 20));
  const off = mails[0].text.split('\n').find((l) => l.includes('/shop/code?c=' + best)).split(': ').pop();
  assert.match(await (await handleShopCode(new Request(off), env)).text(), /switched OFF/);
  assert.equal((await lookupCode(env, best, deps)).error, 'code_off');
  assert.equal((await handleShopCode(new Request(off.replace(/t=[^&]+/, 't=forged')), env)).status, 403);
  /* codes made before the switches existed get the new email once */
  const old = { RECORDS: r2(), RW_KV: kv(), WALLET_LINK_SECRET: 'k'.repeat(32) }; const m2 = [];
  await old.RECORDS.put('shop-engine/codes.json', JSON.stringify({ codes: { RWAAAAAAAA: { pct: 0.3, kind: 'friend', maxUses: 50 } } }));
  await secretCodes(old, { sendMail: async (_e, m) => { m2.push(m); return { ok: true }; } }); await secretCodes(old, { sendMail: async (_e, m) => { m2.push(m); return { ok: true }; } });
  assert.equal(m2.length, 1); assert.match(m2[0].text, /RWAAAAAAAA/);
});

test('codes: once per person (mobile and email), counted only when paid; gift codes for one friend with expiry, mobile lock and a WhatsApp message (5 Dec 2026)', async () => {
  const { handleShopGift, giftLink, giftMessage } = await import('../worker/lib/shop-discount.js');
  const env = { RECORDS: r2(), RW_KV: kv(), WALLET_LINK_SECRET: 'k'.repeat(32) };
  let n = 0; const deps = { randomBytes: (k) => Uint8Array.from({ length: k }, () => (n++ * 11) % 251), sendMail: async () => ({ ok: true }) };
  const codes = await secretCodes(env, deps);
  const friend = Object.entries(codes).find(([, v]) => v.kind === 'friend')[0];
  const asha = { phone: '98765 43210', email: 'asha@example.com' };
  assert.equal((await lookupCode(env, friend, deps, asha)).pct, 0.3);
  await countCodeUse(env, friend, asha);
  assert.equal((await lookupCode(env, friend, deps, asha)).error, 'code_used_by_you');
  assert.equal((await lookupCode(env, friend, deps, { phone: '9123456789', email: 'asha@example.com' })).error, 'code_used_by_you', 'same email, new number');
  assert.equal((await lookupCode(env, friend, deps, { phone: '9123456789' })).pct, 0.3, 'a different person can still use it');
  /* gift codes: made only through the admin API (10 Dec 2026); old signed links just point to the admin page */
  const { handleShopAdminCodes, GIFT_PAGE } = await import('../worker/lib/shop-discount.js');
  assert.equal(await giftLink(env), 'https://roamwise.co.in/admin/gift/'); assert.equal(GIFT_PAGE, await giftLink(env));
  assert.equal((await handleShopGift(new Request('https://w/shop/code/new?t=anything'), env, deps)).status, 410);
  const admin = async () => true, nobody = async () => false;
  const call = (body, who = admin) => handleShopAdminCodes(new Request('https://w/shop/admin/codes', body ? { method: 'POST', body: JSON.stringify(body) } : {}), env, who, deps);
  assert.equal((await call(null, nobody)).status, 403);
  assert.equal((await call({ action: 'gift', name: 'Riya' }, nobody)).status, 403);
  const made = await (await call({ action: 'gift', name: 'Riya Sharma', phone: '98123 45678', pct: '30', uses: '1', expires: '2099-01-15', occasion: 'birthday' })).json();
  const code = made.code;
  assert.match(code, /^RIYA30[A-Z2-9]{4}$/); assert.match(made.whatsapp, /wa\.me\/919812345678\?text=/); assert.match(made.message, /Happy birthday in advance/);
  assert.equal((await lookupCode(env, code, deps, { phone: '9000000000' })).error, 'code_not_yours');
  const ok = await lookupCode(env, code, deps, { phone: '9812345678' }); assert.equal(ok.pct, 0.3); assert.equal(ok.label, 'Gift for Riya Sharma');
  assert.equal((await lookupCode(env, code, deps, null)).pct, 0.3, 'quote before the mobile is typed still shows the price');
  /* one code off/on, then every gift code off at once */
  await call({ action: 'toggle', code, off: true }); assert.equal((await lookupCode(env, code, deps, null)).error, 'code_off');
  await call({ action: 'toggle', code, off: false }); assert.equal((await lookupCode(env, code, deps, null)).pct, 0.3);
  await call({ action: 'gifts', on: false }); assert.equal((await lookupCode(env, code, deps, null)).error, 'code_off');
  assert.equal((await lookupCode(env, friend, deps, { phone: '9111111111' })).pct, 0.3, 'master switch leaves non-gift codes alone');
  assert.equal((await call({ action: 'gift', name: 'Asha' })).status, 409, 'no new gift codes while switched off');
  const listed = await (await call(null)).json(); assert.equal(listed.giftsOn, false); assert.equal(listed.codes[0].code, code);
  await call({ action: 'gifts', on: true }); assert.equal((await lookupCode(env, code, deps, null)).pct, 0.3);
  await countCodeUse(env, code, { phone: '9812345678' });
  assert.equal((await lookupCode(env, code, deps, { phone: '9812345678' })).error, 'code_used_up');
  assert.equal((await call({ action: 'gift', name: 'x' })).status, 422);
  assert.match(giftMessage({ name: 'Riya', pct: 30, code: 'RIYA30ABCD', expires: '2027-01-15T18:29:59Z', occasion: 'birthday' }), /RIYA30ABCD[\s\S]*Valid till 15 Jan 2027[\s\S]*personal=birthday/);
});
