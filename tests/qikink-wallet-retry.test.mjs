import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQikinkClient } from '../worker/lib/qikink-client.js';

const env = { QIKINK_CLIENT_ID: 'id', QIKINK_CLIENT_SECRET: 's', QIKINK_ENV: 'live' };
const store = { get: async () => null, set: async () => {} };
const client = (status, body) => createQikinkClient({ env, now: () => Date.now(), store, fetchImpl: async (url) => (url.endsWith('/api/token')
  ? new Response(JSON.stringify({ Accesstoken: 't', expires_in: 3600 }), { status: 200 })
  : new Response(JSON.stringify(body), { status })) });

test('an empty Qikink wallet is retried (order goes out once topped up); other refusals stay permanent', async () => {
  const w = await client(400, { error: 'Insufficient wallet balance' }).createOrder({ order_number: 'x' });
  assert.equal(w.retryable, true); assert.match(w.reason, /wallet/);
  const p = await client(400, { error: 'Invalid sku' }).createOrder({ order_number: 'x' });
  assert.equal(p.permanent, true);
  const ok = await client(200, { order_id: 77 }).createOrder({ order_number: 'x' });
  assert.equal(ok.qikinkOrderId, '77');
});
