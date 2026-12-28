import test from 'node:test';
import assert from 'node:assert/strict';
import { handleCreators } from '../worker/lib/shop-creators.js';
import { postUrl, monthCounts, shareCaption } from '../worker/lib/creator-space.js';
import { signLink } from '../worker/lib/wallet-core.js';

const NOW = new Date('2026-12-29T06:00:00Z');
function env() {
  const r2 = new Map();
  const creator = { id: 'c1', name: 'Vishal Dhiman', email: 'v@example.com', phone: '7015800000', city: 'Ambala City, Haryana', cityKey: 'ambalacityharyana', handle: 'travelwithvishii', code: 'VISHAL10', status: 'active', sales: [{ rupees: 1000 }], months: {} };
  r2.set('shop-creators/creators.json', JSON.stringify({ creators: { c1: creator } }));
  return { WALLET_LINK_SECRET: 'test-secret-test-secret', r2,
    RECORDS: { get: async (k) => (r2.has(k) ? { text: async () => r2.get(k) } : null), put: async (k, v) => { r2.set(k, String(v)); } },
    RW_KV: { get: async () => null, put: async () => {} } };
}
const store = (e) => JSON.parse(e.r2.get('shop-creators/creators.json'));
const deps = (extra = {}) => ({ overLimit: async () => false, alertFounder: async () => {}, now: () => NOW, ...extra });
const call = (e, path, init, d = deps()) => handleCreators(new Request('https://x/' + path, init), e, path.split('?')[0], d);
const form = (o) => { const f = new FormData(); for (const k in o) f.set(k, String(o[k])); return { method: 'POST', body: f }; };
const tok = (id = 'c1', ms = NOW.getTime() + 86400000) => signLink('test-secret-test-secret', 'creator-space', id, ms);

test('post links: only full links to social posts are kept', () => {
  assert.equal(postUrl('https://www.instagram.com/reel/abc/'), 'https://www.instagram.com/reel/abc/');
  assert.equal(postUrl('https://youtu.be/xyz#t=3'), 'https://youtu.be/xyz');
  assert.equal(postUrl('instagram.com/reel/abc'), '');
  assert.equal(postUrl('https://evil.example/instagram.com/'), '');
  assert.equal(postUrl('https://instagram.com/"><script>'), '');
  assert.deepEqual(monthCounts({ posts: [{ kind: 'reel' }, { kind: 'story' }, { kind: 'story' }] }), { reels: 1, stories: 2 });
  assert.match(shareCaption({ code: 'VISHAL10', city: 'Ambala City, Haryana' }), /@roamwise_ai.*VISHAL10.*#Collaboration/s);
});

test('a valid link opens the creator page; a wrong or expired one does not', async () => {
  const e = env();
  let r = await call(e, 'shop/creators/space?c=c1&t=' + encodeURIComponent(await tok()), {});
  assert.equal(r.status, 200);
  const html = await r.text();
  assert.match(html, /VISHAL10/); assert.match(html, /Reels: 0 of 2/); assert.match(html, /@roamwise_ai/);
  r = await call(e, 'shop/creators/space?c=c1&t=' + encodeURIComponent(await tok('c2')), {});
  assert.equal(r.status, 403);
  r = await call(e, 'shop/creators/space?c=c1&t=' + encodeURIComponent(await tok('c1', NOW.getTime() - 1000)), {});
  assert.equal(r.status, 403);
});

test('creator adds posts and edits the profile; nothing is credited', async () => {
  const e = env(), t = await tok();
  await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'post', kind: 'reel', url: 'https://www.instagram.com/reel/one/' }));
  await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'post', kind: 'reel', url: 'https://www.instagram.com/reel/one/' }));
  await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'post', kind: 'story', url: 'not a link' }));
  let c = store(e).creators.c1;
  assert.equal(c.months['2026-12'].posts.length, 1);
  assert.equal(c.months['2026-12'].credited, undefined);
  await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'profile', handle: '@new.handle<', about: 'Solo hills' }));
  c = store(e).creators.c1;
  assert.equal(c.handle, 'new.handle'); assert.equal(c.about, 'Solo hills');
});

test('leaving needs the box ticked, turns the code off and tells the founder', async () => {
  const e = env(), t = await tok(), alerts = [];
  await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'leave' }), deps({ alertFounder: async (_e, a) => alerts.push(a) }));
  assert.equal(store(e).creators.c1.status, 'active');
  const r = await call(e, 'shop/creators/space', form({ c: 'c1', t, act: 'leave', sure: 'on' }), deps({ alertFounder: async (_e, a) => alerts.push(a) }));
  assert.match(await r.text(), /left the Creator Circle/);
  assert.equal(store(e).creators.c1.status, 'ended');
  assert.equal(alerts.length, 1);
  assert.equal((await call(e, 'shop/creators/space?c=c1&t=' + encodeURIComponent(t), {})).status, 410);
});

test('link by email: sent only to an active creator, same answer either way', async () => {
  const e = env(), mails = [];
  const ask = async (email) => (await call(e, 'shop/creators/space-link', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email }) }, deps({ sendMail: async (_e, m) => { mails.push(m); return { ok: true }; } }))).json();
  const a = await ask('V@Example.com'), b = await ask('nobody@example.com');
  assert.equal(a.message, b.message);
  assert.equal(mails.length, 1); assert.equal(mails[0].to, 'v@example.com');
  assert.match(mails[0].text, /shop\/creators\/space\?c=c1&t=/);
});
