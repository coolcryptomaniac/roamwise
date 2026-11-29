/* worker/lib/push-notify.js — one server-side way to push a notification to ONE signed-in person.

   Used by event senders (a guest paid for a partner's stay, a trek enquiry, a creator's property match,
   a "near you" pick). Rules, the same as every other RoamWise push:
     - the device tokens are always read from users/{uid} on the server, never taken from a request;
     - the person's own category switch (notification-policy.js) is checked first; no switch = no push;
     - at most 4 devices, dead tokens are pruned, nothing is written to KV (free plan: 1,000 writes a day);
     - FCM itself is free, so a push never costs money; callers decide how often (D1 for "near you").
   Best effort: returns {sent, reason} and never throws, so a push can never break a booking or a payment. */
import { getServiceAccountAccessToken, parseServiceAccount } from './service-account.js';
import { getDoc, deleteFields } from './firestore-rest.js';
import { preferenceAllows } from './notification-policy.js';
import { pushTokensOf } from './reminder-core.js';
import { sendOne, isDeadToken } from '../handlers/push.js';

const SITE = 'https://www.roamwise.co.in';
const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);

/* Only our own site, so a push can never open somewhere else. */
export function safeLink(url){
  const u = String(url || '');
  if(/^\/[^/\\]/.test(u)) return SITE + u;
  return /^https:\/\/(www\.)?roamwise\.co\.in(\/|$)/.test(u) ? u : SITE + '/';
}

export function pushMessage(msg){
  return { category: msg.category, title: clip(msg.title, 100), body: clip(msg.body, 300), url: safeLink(msg.url), tag: clip(msg.tag, 60) };
}

export function pushDeps(env){
  let auth = null;
  const ctx = async () => { if(!auth){ auth = { projectId: parseServiceAccount(env).project_id, token: await getServiceAccountAccessToken(env) }; } return auth; };
  return {
    ctx,
    user: async (uid) => { const a = await ctx(); return getDoc(env, a.token, a.projectId, 'users/' + uid); },
    send: async (token, m) => { const a = await ctx(); return sendOne(a.token, a.projectId, token, { title: m.title, body: m.body }, { rw_category: m.category, rw_url: m.url, rw_tag: m.tag || '' }, m.url); },
    prune: async (uid, paths) => { const a = await ctx(); return deleteFields(env, a.token, a.projectId, 'users/' + uid, paths); },
  };
}

export async function pushToUid(env, uid, msg, deps){
  try{
    if(!uid || typeof uid !== 'string' || uid.length > 128 || !/^[A-Za-z0-9_-]+$/.test(uid)) return { sent: 0, reason: 'no_uid' };
    if(!deps && !env.FIREBASE_SERVICE_ACCOUNT_JSON) return { sent: 0, reason: 'not_configured' };
    const d = deps || pushDeps(env), m = pushMessage(msg);
    if(!m.title || !m.body) return { sent: 0, reason: 'empty' };
    const user = await d.user(uid);
    if(!user) return { sent: 0, reason: 'no_user' };
    if(!preferenceAllows(m.category, user.notificationPrefs)) return { sent: 0, reason: 'no_consent' };
    const tokens = pushTokensOf(user).slice(0, 4);
    if(!tokens.length) return { sent: 0, reason: 'no_device' };
    let sent = 0; const dead = [];
    for(const t of tokens){
      let r; try{ r = await d.send(t.token, m); }catch(_){ r = { ok: false, status: 503, body: {} }; }
      if(r.ok) sent++; else if(isDeadToken(r)) dead.push('pushTokens.' + t.deviceId);
    }
    if(dead.length) await d.prune(uid, dead).catch(() => null);
    return { sent: sent ? 1 : 0, reason: sent ? 'sent' : 'failed', user };
  }catch(_){ return { sent: 0, reason: 'error' }; }
}

/* A creator applied by email (crm), not by account. Firebase Auth tells us which account owns that email;
   only a VERIFIED email counts, so nobody can receive someone else's match by typing their address. */
export async function uidForVerifiedEmail(env, email, deps){
  try{
    const e = String(email || '').trim().toLowerCase();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) return null;
    if(deps && deps.lookup) return await deps.lookup(e);
    if(!env.FIREBASE_SERVICE_ACCOUNT_JSON) return null;
    const projectId = parseServiceAccount(env).project_id, token = await getServiceAccountAccessToken(env);
    const r = await fetch('https://identitytoolkit.googleapis.com/v1/projects/' + projectId + '/accounts:lookup', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ email: [e] }) });
    if(!r.ok) return null;
    const u = ((await r.json()).users || [])[0];
    return u && u.emailVerified === true && String(u.email || '').toLowerCase() === e ? u.localId : null;
  }catch(_){ return null; }
}
