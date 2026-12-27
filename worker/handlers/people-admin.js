/* People admin (27 Dec 2026). Founder/admin only (same Firebase admin check as the company ledger).
 *   GET  /admin/people/money      Creator Circle applications and seats + every money profile with what is missing
 *   POST /admin/people/circle-config   Creator Circle screening: { auto: true|false, minFollowers } (auto-approve is OFF until switched on)
 *   POST /admin/users/identity    look up profiles with no email in Firebase Authentication and fill in
 *                                 email / phone / name / sign-in method on users/{uid}. { dryRun: true } only counts.
 * Reads: R2 shop-creators/*, KV wallet: earn: earnpayee:. Writes: only the four identity fields above. */
import { json } from '../lib/http.js';
import { requireAdmin } from './company-ledger.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { listDocs, updateDoc } from '../lib/firestore-rest.js';
import { signLink } from '../lib/wallet-core.js';
import { deskLink, readConfig, writeConfig } from '../lib/shop-creators.js';
import { buildMoneyProfiles, circleView, missingEmail, identityPatch } from '../lib/money-profiles.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';

async function kvAll(env, prefix, max = 2000) {
  const out = []; let cursor;
  if (!env.RW_KV) return out;
  do {
    const page = await env.RW_KV.list({ prefix, cursor });
    for (const k of page.keys) { if (out.length >= max) break; const v = await env.RW_KV.get(k.name, 'json'); if (v) out.push(v); }
    cursor = page.list_complete || out.length >= max ? undefined : page.cursor;
  } while (cursor);
  return out;
}
async function r2Json(env, key) { try { const o = await env.RECORDS.get(key); return o ? JSON.parse(await o.text()) : null; } catch (_) { return null; } }
async function applications(env, max = 300) {
  const keys = []; let cursor;
  do {
    const page = await env.RECORDS.list({ prefix: 'shop-creators/applications/', cursor });
    for (const o of page.objects || []) keys.push(o.key);
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  const out = [];
  for (const k of keys.sort().slice(-max)) { const a = await r2Json(env, k); if (a && a.id) out.push(a); } // ids start with the timestamp
  return out;
}

async function lookupAuth(token, projectId, uids, fetcher) {
  const found = new Map();
  for (let i = 0; i < uids.length; i += 100) {
    const res = await fetcher('https://identitytoolkit.googleapis.com/v1/projects/' + encodeURIComponent(projectId) + '/accounts:lookup', {
      method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ localId: uids.slice(i, i + 100) }) });
    if (!res.ok) throw new Error('auth_lookup_' + res.status);
    for (const u of ((await res.json()).users || [])) found.set(u.localId, u);
  }
  return found;
}

export async function handlePeopleAdmin(request, env, path, deps = {}) {
  const auth = await requireAdmin(request, env, deps);
  if (auth.error) return auth.error;
  const nowMs = deps.nowMs || Date.now();

  if (path === 'admin/people/money' && request.method === 'GET') {
    if (!env.RECORDS) return json({ error: 'unavailable' }, 503);
    const store = (await r2Json(env, 'shop-creators/creators.json')) || { creators: {} };
    const circle = circleView({ applications: await applications(env), creators: store.creators || {} });
    for (const a of circle) {
      if (a.status === 'pending' && env.WALLET_LINK_SECRET) a.approveLink = API + '/shop/creators/approve?a=' + a.id + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-approve', a.id, nowMs + 7 * 86400000));
    }
    const money = buildMoneyProfiles({ creators: Object.values(store.creators || {}), wallets: await kvAll(env, 'wallet:'), earnings: await kvAll(env, 'earn:'), payees: await kvAll(env, 'earnpayee:'), nowMs });
    return json({ ok: true, at: new Date(nowMs).toISOString(), circle, screening: await readConfig(env), autoCashUsed: Number(((store.auto || {})[new Date(nowMs + 5.5 * 3600000).toISOString().slice(0, 7)]) || 0), desk: env.WALLET_LINK_SECRET ? await deskLink(env, nowMs) : '', ...money });
  }

  if (path === 'admin/people/circle-config' && request.method === 'POST') {
    if (!env.RECORDS) return json({ error: 'unavailable' }, 503);
    let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad' }, 400); }
    const cur = await readConfig(env);
    await writeConfig(env, { auto: typeof b.auto === 'boolean' ? b.auto : cur.auto, minFollowers: Number(b.minFollowers) >= 100 ? Math.round(Number(b.minFollowers)) : cur.minFollowers,
      autoCash: typeof b.autoCash === 'boolean' ? b.autoCash : cur.autoCash, cashCap: Number(b.cashCap) >= 0 && b.cashCap !== '' && b.cashCap != null ? Number(b.cashCap) : cur.cashCap });
    return json({ ok: true, screening: await readConfig(env) });
  }

  if (path === 'admin/users/identity' && request.method === 'POST') {
    let b = {}; try { b = await request.json(); } catch (_) { /* no body: a real run */ }
    try {
      const sa = deps.projectId ? { project_id: deps.projectId } : parseServiceAccount(env);
      const token = deps.token || await getServiceAccountAccessToken(env);
      const users = deps.listUsers ? await deps.listUsers() : await listDocs(env, token, sa.project_id, 'users', 2000);
      const need = users.filter(missingEmail);
      const found = await lookupAuth(token, sa.project_id, need.map((u) => u.id), deps.fetch || fetch);
      const out = { ok: true, dryRun: b.dryRun === true, profiles: users.length, missing: need.length, emailFound: 0, phoneOnly: 0, noEmailAnywhere: 0, noSignIn: 0, updated: 0, failed: 0 };
      for (const u of need) {
        const au = found.get(u.id);
        if (!au) { out.noSignIn++; continue; }
        const patch = identityPatch(u, au);
        if (patch && patch.email) out.emailFound++;
        else if ((patch && patch.phone) || u.phone) out.phoneOnly++;
        else out.noEmailAnywhere++;
        if (!patch || out.dryRun) continue;
        try { await (deps.updateDoc || updateDoc)(env, token, sa.project_id, 'users/' + u.id, patch); out.updated++; } catch (_) { out.failed++; }
      }
      return json(out);
    } catch (e) {
      const m = String((e && e.message) || '');
      return json({ error: 'lookup_failed', message: /^auth_lookup_403/.test(m) ? 'The server account is not allowed to read Firebase Authentication yet. Give it the "Firebase Authentication Viewer" role in Google Cloud IAM, then try again.' : 'Could not look up sign-in records right now.' }, 502);
    }
  }
  return json({ error: 'not_found' }, 404);
}
