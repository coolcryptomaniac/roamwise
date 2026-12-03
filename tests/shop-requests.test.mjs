import test from 'node:test';
import assert from 'node:assert/strict';
import { handleShopRequest, handleShopRequestArt, validateRequest, priceGuide } from '../worker/lib/shop-requests.js';

const r2 = () => { const m = new Map(); return { m, async get(k) { return m.has(k) ? { text: async () => m.get(k).v, body: m.get(k).v, httpMetadata: m.get(k).meta } : null; }, async put(k, v, o) { m.set(k, { v: typeof v === 'string' ? v : new Uint8Array(v), meta: o && o.httpMetadata }); } }; };
const base = { name: 'Asha Rawat', phone: '9876543210', email: 'asha@example.com', product: 'hoodie', qty: '12', sizes: '6 M, 6 L' };
const form = (fields, art) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); if (art) fd.set('art', art); return new Request('https://w/shop/request', { method: 'POST', body: fd }); };

test('validation: bulk needs 10+, custom needs art and a rights confirmation', () => {
  assert.match(validateRequest({ ...base, kind: 'bulk', qty: '9' }).error, /10 items/);
  assert.match(validateRequest({ ...base, kind: 'custom', qty: '1' }).error, /rights/);
  assert.match(validateRequest({ ...base, kind: 'bulk', phone: '123' }).error, /mobile/);
  assert.equal(validateRequest({ ...base, kind: 'bulk' }).value.qty, 12);
  assert.match(priceGuide('hoodie', 30), /Rs 2399 each; bulk price for 30: 2039 each \(15% off\)/);
});

test('custom request: art stored privately, founder and buyer emailed, art only via the signed link', async () => {
  const mails = [], env = { RECORDS: r2(), WALLET_LINK_SECRET: 's'.repeat(32) };
  const deps = { sendMail: async (_e, m) => { mails.push(m); return { ok: true }; }, now: () => new Date('2026-12-03T10:00:00Z'), randomBytes: (n) => new Uint8Array(n).map((_, i) => i * 3) };
  const png = new File([new Uint8Array([137, 80, 78, 71])], 'a.png', { type: 'image/png' });
  assert.equal((await handleShopRequest(form({ ...base, kind: 'custom', qty: '2' }, png), env, deps)).status, 422, 'no rights tick');
  const res = await handleShopRequest(form({ ...base, kind: 'custom', qty: '2', rights: 'yes' }, png), env, deps);
  const body = await res.json();
  assert.equal(res.status, 200); assert.match(body.id, /^RQ-/);
  assert.ok(env.RECORDS.m.has(`shop-requests/${body.id}/art.png`));
  assert.equal(mails[0].to, 'founder@roamwise.co.in'); assert.match(mails[0].text, /CUSTOM DESIGN/); assert.match(mails[1].text, /Mohit Pandey\nFounder, RoamWise/);
  const link = /https:\/\/\S+request-art\S+/.exec(mails[0].text)[0];
  const ok = await handleShopRequestArt(new Request(link), env, Date.parse('2026-12-04T00:00:00Z'));
  assert.equal(ok.status, 200); assert.equal(ok.headers.get('content-type'), 'image/png');
  assert.equal((await handleShopRequestArt(new Request(link.replace(/t=[^&]+/, 't=abc.123')), env)).status, 404);
  const svg = new File(['<svg/>'], 'x.svg', { type: 'image/svg+xml' });
  assert.equal((await handleShopRequest(form({ ...base, kind: 'custom', qty: '1', rights: 'yes' }, svg), env, deps)).status, 422, 'no SVG (could carry script)');
});

test('bulk request needs no art; rate limit applies', async () => {
  const env = { RECORDS: r2() };
  const ok = await handleShopRequest(form({ ...base, kind: 'bulk' }), env, { sendMail: async () => ({ ok: true }) });
  assert.equal(ok.status, 200);
  const limited = await handleShopRequest(form({ ...base, kind: 'bulk' }), env, { overLimit: async () => true, hash: async (x) => x });
  assert.equal(limited.status, 429);
});
