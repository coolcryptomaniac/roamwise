import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { handleArtInbox } from '../worker/lib/shop-art-inbox.js';

function d1() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('../worker/migrations/0003_shop_art_inbox.sql', import.meta.url), 'utf8'));
  const stmt = (sql, args = []) => ({ bind: (...a) => stmt(sql, a), async run() { db.prepare(sql).run(...args); }, async all() { return { results: db.prepare(sql).all(...args) }; } });
  return { prepare: (sql) => stmt(sql) };
}
const r2 = () => { const m = new Map(); return { m, async put(k, v, o) { m.set(k, { v, o }); } }; };
const img = (n = 30 * 1024) => new Uint8Array(n).fill(7);
const up = (qs, body = img(), type = 'image/png') => new Request('https://x/shop/admin/art?' + qs, { method: 'POST', headers: { 'content-type': type }, body });
const admin = async () => true;

test('only founders can upload or list', async () => {
  const env = { DB: d1(), MEDIA: r2() };
  assert.equal((await handleArtInbox(up('title=Kafal&type=hoodie'), env, async () => false)).status, 403);
  assert.equal((await handleArtInbox(new Request('https://x/'), env, null)).status, 403);
});

test('a valid upload is stored in R2 and queued in D1', async () => {
  const env = { DB: d1(), MEDIA: r2() };
  const r = await handleArtInbox(up('title=Kafal%20Season&tagline=Red%20berries&type=oversized-tee&collection=kumaon'), env, admin);
  const d = await r.json();
  assert.equal(r.status, 200); assert.match(d.id, /^art-\d{8}-[a-f0-9]{6}$/);
  assert.ok(env.MEDIA.m.has('shop/inbox/' + d.id));
  assert.equal(env.MEDIA.m.get('shop/inbox/' + d.id).o.httpMetadata.contentType, 'image/png');
  const list = await (await handleArtInbox(new Request('https://x/'), env, admin)).json();
  assert.equal(list.items.length, 1); assert.equal(list.items[0].status, 'new'); assert.equal(list.items[0].title, 'Kafal Season');
});

test('rejects brands, bad types, tiny or non-image files', async () => {
  const env = { DB: d1(), MEDIA: r2() };
  const st = async (req) => (await handleArtInbox(req, env, admin)).status;
  assert.equal(await st(up('title=Lambo%20Night&type=hoodie')), 400);
  assert.equal(await st(up('title=Night&type=mug')), 400);
  assert.equal(await st(up('title=Night&type=hoodie', img(100))), 413);
  assert.equal(await st(up('title=Night&type=hoodie', img(), 'application/pdf')), 415);
  assert.equal(env.MEDIA.m.size, 0);
});

test('prompt pack has both lines and never names brands', () => {
  const p = JSON.parse(readFileSync(new URL('../shop/engine/chatgpt-prompts.json', import.meta.url), 'utf8'));
  const lines = new Set(p.prompts.map((x) => x.line));
  assert.ok(lines.has('cultural') && lines.has('modern'));
  assert.ok(p.prompts.length >= 50);
  for (const x of p.prompts) {
    assert.ok(['oversized-tee', 'hoodie', 'tote'].includes(x.type), x.key);
    assert.doesNotMatch(JSON.stringify(x), /\b(gta|rockstar|lamborghini|lambo|ferrari|nike|adidas|disney|marvel|pokemon|naruto)\b/i);
  }
});
