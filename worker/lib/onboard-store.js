/* ============================================================================
   worker/lib/onboard-store.js — I/O used by the onboarding handlers, behind one
   injectable `deps` object so every handler is unit-testable with fakes.
   ============================================================================
   Storage map (all server-only; firestore.rules default-deny covers both
   collections, so no client can read or write them):
     Firestore onboarding/{uid__role}     application, stage, MOU evidence, docs index
     Firestore onboardingOrders/{order}   plan payments and refunds
     Firestore crm/onb_{uid__role}        a copy for the existing People Hub / CRM
     Firestore payments/onb_{order}       read by the daily GST invoice sweep
     R2 RECORDS onboarding/mou/{mouId}.html   the executed MOU (immutable)
     R2 RECORDS onboarding/docs/{appId}/...   uploaded documents (private)
     KV payee:{slug}                      payout details, same shape the payout engine reads
   ========================================================================= */
import { getServiceAccountAccessToken, parseServiceAccount } from './service-account.js';
import { verifyFirebaseIdToken } from './firebase-verify.js';
import { getDoc, updateDoc, createDocIfAbsent, queryEqualsString, listDocs, deleteDocument } from './firestore-rest.js';
import { sendMail } from './mailer.js';
import { uploadToVault, deleteFromVault } from './drive-vault.js';

export const FOUNDER = 'founder@roamwise.co.in';
export const API = 'https://roamwise-api.founder-f53.workers.dev';
export const SITE = 'https://roamwise.co.in';

export async function sha256(text) {
  const b = await crypto.subtle.digest('SHA-256', typeof text === 'string' ? new TextEncoder().encode(text) : text);
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
}
export async function hmac(secret, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(secret)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const s = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return [...new Uint8Array(s)].slice(0, 16).map((x) => x.toString(16).padStart(2, '0')).join('');
}
export const randomId = (n = 8) => [...crypto.getRandomValues(new Uint8Array(n))].map((x) => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join('');

export function realDeps(env) {
  let sa = null, tokenP = null;
  const project = () => (sa = sa || parseServiceAccount(env)).project_id;
  const token = () => (tokenP = tokenP || getServiceAccountAccessToken(env));
  return {
    env,
    configured: () => !!env.FIREBASE_SERVICE_ACCOUNT_JSON,
    now: () => Date.now(),
    async verify(idToken) { return verifyFirebaseIdToken(idToken, project()); },
    async get(path) { return getDoc(env, await token(), project(), path); },
    async patch(path, values) { return updateDoc(env, await token(), project(), path, values); },
    async create(coll, id, values) { return createDocIfAbsent(env, await token(), project(), coll, id, values); },
    async query(coll, field, value, limit = 20) { return queryEqualsString(env, await token(), project(), coll, field, value, limit); },
    async list(coll, max = 2000) { return listDocs(env, await token(), project(), coll, max); },
    async isAdmin(uid) { try { return !!(await getDoc(env, await token(), project(), 'admins/' + uid)); } catch (_) { return false; } },
    async r2Put(key, body, type) { if (!env.RECORDS) return false; await env.RECORDS.put(key, body, { httpMetadata: { contentType: type } }); return true; },
    async r2Get(key) { if (!env.RECORDS) return null; return env.RECORDS.get(key); },
    async r2Delete(key) { if (env.RECORDS) await env.RECORDS.delete(key); },
    async r2List(prefix) { if (!env.RECORDS) return []; const out = []; let cursor; do { const r = await env.RECORDS.list({ prefix, cursor, limit: 500 }); (r.objects || []).forEach((o) => out.push(o.key)); cursor = r.truncated ? r.cursor : undefined; } while (cursor); return out; },
    async del(path) { return deleteDocument(env, await token(), project(), path); },
    async driveUpload(meta, html) { return uploadToVault(env, meta, html); },
    async driveDelete(fileId) { return deleteFromVault(env, fileId); },
    async kvDelete(key) { if (env.RW_KV) await env.RW_KV.delete(key); },
    async kvGet(key) { return env.RW_KV ? env.RW_KV.get(key, 'json') : null; },
    async kvPut(key, val) { if (env.RW_KV) await env.RW_KV.put(key, JSON.stringify(val)); },
    async mail(msg) { return sendMail(env, { channel: 'automation', ...msg }); },
    fetch: (...a) => fetch(...a),
  };
}

export async function bearerUser(request, deps) {
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if (!m) return null;
  try { const c = await deps.verify(m[1]); return { uid: c.uid, email: String(c.email || '').toLowerCase(), emailVerified: c.email_verified === true, name: c.name || '' }; } catch (_) { return null; }
}

/* Signed MOU download link that works from the email without signing in. */
export async function mouLink(env, mouId) {
  const k = await hmac(env.WALLET_LINK_SECRET || env.CASHFREE_SECRET_KEY || 'rw-onboard', 'mou|' + mouId);
  return API + '/onboard/mou?id=' + encodeURIComponent(mouId) + '&k=' + k;
}
export async function mouKeyOk(env, mouId, k) { return !!k && k === await hmac(env.WALLET_LINK_SECRET || env.CASHFREE_SECRET_KEY || 'rw-onboard', 'mou|' + mouId); }

/* Never throws: an email that fails must not undo a signed MOU or a payment. */
export async function safeMail(deps, to, msg) { try { if (to) return await deps.mail({ to, ...msg }); } catch (_) { /* best effort */ } return { ok: false }; }
