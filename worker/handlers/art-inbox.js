// Art inbox: hands high-detail images made in the founder's browser (ChatGPT etc.) to the build machine.
// PUT/GET /art/inbox/<name>?t=<token>. The token must be registered (sha256) in D1 table art_inbox_tokens
// with an expiry; nothing is public and the files sit in the private RECORDS bucket under art-inbox/.
import { CORS } from '../lib/http.js';

const MAX = 12 * 1024 * 1024;
const TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);

async function sha(s) {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const no = (s, m) => new Response(m, { status: s, headers: { 'content-type': 'text/plain', ...CORS } });

export async function tokenOk(env, t, now = Date.now()) {
  if (!t || t.length < 24 || !env.DB) return false;
  try {
    const row = await env.DB.prepare('SELECT expires FROM art_inbox_tokens WHERE token_hash = ?').bind(await sha(t)).first();
    return !!row && Number(row.expires) > now;
  } catch { return false; }
}

export async function handleArtInbox(request, env, path) {
  const name = path.slice('art/inbox/'.length);
  if (!/^[a-z0-9][a-z0-9-]{0,60}$/.test(name)) return no(400, 'bad name');
  const t = new URL(request.url).searchParams.get('t') || '';
  if (!(await tokenOk(env, t))) return no(403, 'forbidden');
  const key = `art-inbox/${name}`;
  if (request.method === 'PUT' || request.method === 'POST') {
    const type = (request.headers.get('content-type') || '').split(';')[0].trim();
    if (!TYPES.has(type)) return no(415, 'image only');
    const buf = await request.arrayBuffer();
    if (!buf.byteLength || buf.byteLength > MAX) return no(413, 'too large');
    await env.RECORDS.put(key, buf, { httpMetadata: { contentType: type } });
    return no(200, `ok ${buf.byteLength}`);
  }
  if (request.method === 'GET') {
    const o = await env.RECORDS.get(key);
    if (!o) return no(404, 'none');
    return new Response(o.body, { headers: { 'content-type': o.httpMetadata?.contentType || 'application/octet-stream', 'cache-control': 'no-store', ...CORS } });
  }
  return no(405, 'method');
}
