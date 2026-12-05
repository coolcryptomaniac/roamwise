import test from 'node:test';
import assert from 'node:assert/strict';
import { handleArtInbox } from '../worker/handlers/art-inbox.js';

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function env(hash, expires) {
  const store = new Map();
  return {
    DB: { prepare: () => ({ bind: (h) => ({ first: async () => (h === hash ? { expires } : null) }) }) },
    RECORDS: {
      put: async (k, v, o) => store.set(k, { v, o }),
      get: async (k) => store.has(k) ? { body: store.get(k).v, httpMetadata: store.get(k).o.httpMetadata } : null,
    },
    store,
  };
}

test('art inbox needs a registered, unexpired token', async () => {
  const t = 'a'.repeat(40);
  const e = env(await sha(t), Date.now() + 60000);
  const put = (tok, type = 'image/png') => handleArtInbox(new Request(`https://x/art/inbox/out-of-office?t=${tok}`, { method: 'PUT', headers: { 'content-type': type }, body: new Uint8Array([1, 2, 3]) }), e, 'art/inbox/out-of-office');
  assert.equal((await put('b'.repeat(40))).status, 403);
  assert.equal((await put(t, 'text/html')).status, 415);
  assert.equal((await put(t)).status, 200);
  const g = await handleArtInbox(new Request(`https://x/art/inbox/out-of-office?t=${t}`), e, 'art/inbox/out-of-office');
  assert.equal(g.status, 200);
  const old = env(await sha(t), Date.now() - 1);
  assert.equal((await handleArtInbox(new Request(`https://x/art/inbox/x?t=${t}`), old, 'art/inbox/x')).status, 403);
  assert.equal((await handleArtInbox(new Request(`https://x/art/inbox/../x?t=${t}`), e, 'art/inbox/../x')).status, 400);
});
