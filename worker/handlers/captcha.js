/* ============================================================================
   worker/handlers/captcha.js — "are you a person?" for every join form, at no cost
   ============================================================================
   GET  /captcha/challenge   → { salt, ts, bits, sig, turnstileSiteKey? }
   POST /captcha/verify      { salt, ts, sig, nonce, hp, ms, turnstile? } → { pass }
   Two layers, both free:
   - Cloudflare Turnstile when TURNSTILE_SECRET (+ public site key in RW_CONFIG / TURNSTILE_SITE_KEY) is set.
   - Always: a small proof-of-work (the browser finds a nonce whose SHA-256 starts with `bits` zero bits, about
     1–3 s on a phone, done quietly while the person fills the form), a hidden honeypot field, a minimum fill
     time, and single use per challenge.
   The pass is an HMAC-signed, 6-hour token. The property go-live check (partner-self-list.js) and onboarding
   submit (onboard.js) require it, so a bot that writes straight to the database still never goes live.
   ========================================================================= */
import { json } from '../lib/http.js';
import { hmac } from '../lib/onboard-store.js';

export const BITS = 16;
const MIN_FILL_MS = 8000;
const PASS_TTL = 6 * 3600000;
const secret = (env) => env.CAPTCHA_SECRET || env.WALLET_LINK_SECRET || env.CASHFREE_SECRET_KEY || '';

async function sha(text) { return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))); }
export function leadingZeroBits(bytes) { let n = 0; for (const b of bytes) { if (b === 0) { n += 8; continue; } n += Math.clz32(b) - 24; break; } return n; }

export async function issuePass(env, nowMs = Date.now()) { const p = nowMs.toString(36) + '.' + crypto.randomUUID().slice(0, 8); return p + '.' + (await hmac(secret(env), 'pass|' + p)).slice(0, 32); }
export async function passOk(env, pass, nowMs = Date.now()) {
  const m = /^([a-z0-9]+)\.([a-f0-9-]{8})\.([a-f0-9]{32})$/.exec(String(pass || ''));
  if (!m || !secret(env)) return false;
  if ((await hmac(secret(env), 'pass|' + m[1] + '.' + m[2])).slice(0, 32) !== m[3]) return false;
  const t = parseInt(m[1], 36); return nowMs - t >= 0 && nowMs - t < PASS_TTL;
}

export async function handleCaptcha(request, env, path, deps = {}) {
  if (!secret(env)) return json({ error: 'not_configured' }, 501);
  const now = deps.now ? deps.now() : Date.now();
  if (path === 'captcha/challenge' && request.method === 'GET') {
    const salt = crypto.randomUUID().replace(/-/g, ''), ts = now;
    return json({ salt, ts, bits: BITS, sig: await hmac(secret(env), 'ch|' + salt + '|' + ts + '|' + BITS), turnstileSiteKey: env.TURNSTILE_SITE_KEY || '' });
  }
  if (path !== 'captcha/verify' || request.method !== 'POST') return json({ error: 'not_found' }, 404);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 4000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
  const no = (why) => json({ ok: false, error: why, message: 'Please wait a moment and try again. If this keeps happening, refresh the page.' }, 403);
  if (b.hp) return no('honeypot');
  if (!(Number(b.ms) >= MIN_FILL_MS)) return no('too_fast');
  const ts = Number(b.ts), salt = String(b.salt || '');
  if (!/^[a-f0-9]{32}$/.test(salt) || !(now - ts < 2 * 3600000 && now >= ts)) return no('expired');
  if (String(b.sig) !== await hmac(secret(env), 'ch|' + salt + '|' + ts + '|' + BITS)) return no('bad_sig');
  if (leadingZeroBits(await sha(salt + ':' + String(b.nonce || ''))) < BITS) return no('bad_work');
  if (env.RW_KV) { if (await env.RW_KV.get('cap:' + salt)) return no('reused'); await env.RW_KV.put('cap:' + salt, '1', { expirationTtl: 7200 }); }
  if (env.TURNSTILE_SECRET) {
    const fd = new FormData(); fd.append('secret', env.TURNSTILE_SECRET); fd.append('response', String(b.turnstile || ''));
    try { const r = await (deps.fetch || fetch)('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: fd }); const j = await r.json(); if (!j.success) return no('turnstile'); } catch (_) { return no('turnstile_unreachable'); }
  }
  return json({ ok: true, pass: await issuePass(env, now) });
}
