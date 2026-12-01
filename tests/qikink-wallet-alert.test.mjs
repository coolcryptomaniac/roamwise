import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onWalletShort, onWalletCleared, topUpEstimate, retryLinkOk, REMIND_MS } from '../worker/lib/qikink-wallet-alert.js';
import { createFulfilment } from '../worker/lib/shop-fulfil.js';

const kv = () => { const m = new Map(); return { get: async (k) => (m.has(k) ? m.get(k) : null), put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, m }; };
const baseEnv = () => ({ RW_KV: kv(), WALLET_LINK_SECRET: 'sek', FOUNDER_WHATSAPP: '9987379730', CALLMEBOT_APIKEY: 'cmb', TELEGRAM_BOT_TOKEN: 'tg', FOUNDER_TELEGRAM_CHAT_ID: '12345' });

test('wallet short: email + WhatsApp + Telegram with waiting orders, estimate and a signed send-now link; no customer details', async () => {
  const env = baseEnv(), mails = [], hits = [];
  let t = 1_000_000_000_000;
  const deps = { now: () => t, sendMail: async (e, m) => { mails.push(m); return { ok: true }; }, fetch: async (u, o) => { hits.push({ u, o }); return { ok: true }; } };
  const order = { orderId: 'RWS-ABCDEFGHJK', subtotalPaise: 199900, totalPaise: 199900, lines: [{ qty: 1 }], customer: { name: 'Asha Rawat', phone: '9876543210' }, ship: { line1: '12 Mall Road' } };
  const r = await onWalletShort(env, order, 'wallet: Insufficient wallet balance', deps);
  assert.deepEqual(r.channels, ['email', 'whatsapp', 'telegram']);
  assert.equal(mails[0].to, 'founder@roamwise.co.in');
  assert.match(mails[0].subject, /Qikink wallet low: 1 paid order waiting/);
  assert.match(mails[0].text, /RWS-ABCDEFGHJK/); assert.match(mails[0].text, /₹1,999/);
  assert.doesNotMatch(JSON.stringify([mails, hits]), /Asha|9876543210|Mall Road/, 'no customer details in alerts');
  const wa = hits.find((h) => h.u.startsWith('https://api.callmebot.com/'));
  assert.match(wa.u, /phone=%2B919987379730/);
  const link = /https:\/\/roamwise-api\.founder-f53\.workers\.dev\/shop\/qikink\/retry\?t=([0-9a-z.]+)/.exec(mails[0].text);
  assert.ok(await retryLinkOk(env, link[1], t), 'signed link verifies');
  assert.equal(await retryLinkOk(env, link[1] + 'x', t), false);
  // same order retried within 6h: no repeat; a second order: alert at once
  t += 3600_000; assert.equal((await onWalletShort(env, order, 'wallet: x', deps)).alerted, false);
  assert.equal((await onWalletShort(env, { ...order, orderId: 'RWS-ZZZZZZZZZZ' }, 'wallet: x', deps)).alerted, true);
  assert.match(mails[1].subject, /2 paid orders waiting/);
  t += REMIND_MS + 1; assert.equal((await onWalletShort(env, order, 'wallet: x', deps)).alerted, true, 'reminder after 6h');
  await onWalletCleared(env, 'RWS-ABCDEFGHJK'); await onWalletCleared(env, 'RWS-ZZZZZZZZZZ');
  assert.equal(env.RW_KV.m.size, 0, 'cleared once every order reached Qikink');
  assert.equal(topUpEstimate([{ subtotalPaise: 89900 }]), 500);
});

test('without WhatsApp/Telegram secrets the email still goes; fulfilment calls the alert only for wallet refusals', async () => {
  const env = { RW_KV: kv() }, mails = [];
  const r = await onWalletShort(env, { orderId: 'RWS-A', totalPaise: 100 }, 'wallet: low', { sendMail: async (e, m) => { mails.push(m); return { ok: true }; }, fetch: async () => { throw new Error('no network'); } });
  assert.deepEqual(r.channels, ['email']);
  const seen = [];
  const order = { orderId: 'RWS-ABCDEFGHJK', status: 'paid', fulfilmentState: 'queued', environment: 'sandbox', lines: [{ id: 'p', variant: 'v', qty: 1, pricePaise: 89900 }], ship: { line1: '12 Mall Road', city: 'Almora', state: 'Uttarakhand', pin: '263601' }, customer: { name: 'Asha Rawat', phone: '9876543210', email: 'a@example.com' }, totalPaise: 89900 };
  const mk = (body, status) => createFulfilment({
    getDoc: async () => ({ qikinkEnabled: true, qikinkEnvironment: 'sandbox' }), updateDoc: async () => {}, queryEqualsString: async () => [], now: () => new Date(),
    catalogue: { products: [{ id: 'p', variants: [{ id: 'v', qikinkSku: 'S-Bk-M' }] }] },
    fetchImpl: async (u) => (u.endsWith('/api/token') ? new Response(JSON.stringify({ Accesstoken: 't', expires_in: 3600 })) : new Response(JSON.stringify(body), { status })),
    onWalletShort: async (e, o, reason) => { seen.push([o.orderId, reason]); },
  });
  const env2 = { QIKINK_CLIENT_ID: 'i', QIKINK_CLIENT_SECRET: 's', QIKINK_ENV: 'sandbox' };
  await mk({ error: 'Insufficient wallet balance' }, 400).fulfilOrder(env2, { accessToken: 'a', projectId: 'p' }, 'RWS-ABCDEFGHJK', order);
  await mk({ error: 'Invalid sku' }, 400).fulfilOrder(env2, { accessToken: 'a', projectId: 'p' }, 'RWS-ABCDEFGHJK', order);
  assert.equal(seen.length, 1); assert.equal(seen[0][0], 'RWS-ABCDEFGHJK'); assert.match(seen[0][1], /wallet/);
});
