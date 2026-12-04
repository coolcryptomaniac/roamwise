/* ============================================================================
   worker/handlers/partner-auto-approve.js — self-listed properties go live with no founder step
   ============================================================================
   GET  /partner/go-live           signed-in owner: what is done and what is left, in plain words
   GET  /admin/auto-approve        admin: latest decision per property (approve / wait / review / done)
   runPartnerAutoApprove(env)      hourly: every pending property is checked; rules in lib/partner-auto-approve-core.mjs

   Switches (Cloudflare Worker settings):
     PARTNER_AUTO_APPROVE=true     approve automatically and send the reminder / review emails.
                                   Off: decisions are still worked out and shown to owners and admins, nothing is changed.
     PARTNER_AI_CHECK=false        turn the AI listing check off (on by default; Workers AI free allowance, at most
                                   AI_CHECKS_PER_DAY a day, cached per listing text, never blocks when AI is unavailable).
   Bookings still need PARTNER_DIRECT_BOOKING=true (stay-cashfree.js) before any partner property takes payment.
   ========================================================================= */
import { json } from '../lib/http.js';
import { realDeps, bearerUser, FOUNDER } from '../lib/onboard-store.js';
import { stayIdFor } from './partner-payout.js';
import { autoTrust, approvalPatch, aiPrompt, parseAi, PROBATION_BOOKINGS, AUTO_VERSION } from '../lib/partner-auto-approve-core.mjs';

const AI_MODEL = '@cf/meta/llama-3.1-8b-instruct';
const AI_CHECKS_PER_DAY = 20;
const DAY = 86400000;
const REMIND_EVERY = 3 * DAY, MAX_REMINDERS = 3;

async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text)));
  return [...new Uint8Array(b)].slice(0, 12).map((x) => x.toString(16).padStart(2, '0')).join('');
}

/* AI listing check: cached by the text it looked at, capped per day, and silent (null) when unavailable. */
export async function aiListingCheck(env, p, nowMs = Date.now()) {
  if (env.PARTNER_AI_CHECK === 'false' || !env.RW_KV || !(env.AI && env.AI.run)) return null;
  const msgs = aiPrompt(p), key = 'aitrust:' + await sha(JSON.stringify(msgs));
  const cached = await env.RW_KV.get(key, 'json');
  if (cached) return cached;
  const dayKey = 'aitrust-count:' + new Date(nowMs).toISOString().slice(0, 10);
  const used = Number(await env.RW_KV.get(dayKey)) || 0;
  if (used >= AI_CHECKS_PER_DAY) return null;
  await env.RW_KV.put(dayKey, String(used + 1), { expirationTtl: 2 * 86400 });
  try {
    const r = await env.AI.run(AI_MODEL, { messages: msgs, max_tokens: 80 });
    const out = parseAi(r && (r.response || r.result || ''));
    if (out) await env.RW_KV.put(key, JSON.stringify(out), { expirationTtl: 90 * 86400 });
    return out;
  } catch (_) { return null; }
}

async function gather(env, deps, uid, p, opts = {}) {
  const stay = stayIdFor(uid);
  const [selfListing, payee, cal, strikes] = await Promise.all([
    deps.get('selfListing/' + uid).catch(() => null),
    env.RW_KV.get('payee:' + stay, 'json'),
    env.RW_KV.get('cal:' + stay, 'json'),
    env.RW_KV.get('strikes:' + stay, 'json'),
  ]);
  const ai = opts.ai === false ? null : await aiListingCheck(env, p, deps.now());
  return { stay, ctx: { selfListing, payee, cal, strikes: (strikes || []).filter((s) => Date.now() - Date.parse(s.at) < 365 * DAY).length, ai } };
}

const mailOwner = (p, subject, lines) => ({ to: p.email, subject, text: ['Namaste ' + (String(p.ownerName || '').split(' ')[0] || 'there') + ',', '', ...lines, '', 'Your calendar and go-live checklist: https://roamwise.co.in/partner/calendar/', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise', 'support@roamwise.co.in'].join('\n') });

/* One property: decide, record, and (when the switch is on) act. */
export async function autoApproveOne(env, deps, uid, p, nowMs = Date.now()) {
  const { stay, ctx } = await gather(env, deps, uid, p);
  const r = autoTrust(p, ctx);
  const on = env.PARTNER_AUTO_APPROVE === 'true';
  const recKey = 'autotrust:' + uid, prev = (await env.RW_KV.get(recKey, 'json')) || {};
  const rec = { uid, stay, name: String(p.name || '').slice(0, 110), decision: r.decision, failed: r.checks.filter((c) => !c.ok).map((c) => c.id), at: new Date(nowMs).toISOString(),
    reminders: prev.reminders || 0, lastReminder: prev.lastReminder || null, founderAlerted: prev.founderAlerted || null, acted: false };
  if (on && r.decision === 'approve') {
    const nowIso = new Date(nowMs).toISOString();
    await deps.patch('partners/' + uid, approvalPatch(p, nowIso, r.nightly));
    try { await deps.create('adminAuditLog', 'auto_' + uid + '_' + nowMs, { action: 'partner.approved', partnerUid: uid, at: nowIso, adminUid: 'auto', version: AUTO_VERSION }); } catch (_) { /* the partner doc carries autoApproval too */ }
    if (ctx.cal) await env.RW_KV.put('cal:' + stay, JSON.stringify({ ...ctx.cal, probationLeft: PROBATION_BOOKINGS }));
    await env.RW_KV.delete('stayrate:' + stay);
    if (p.email) await deps.mail(mailOwner(p, 'You are live on RoamWise: ' + rec.name, [
      rec.name + ' is now bookable on RoamWise. Guests pay RoamWise, and your share is paid after each guest checks in.',
      'For your first ' + PROBATION_BOOKINGS + ' bookings we will ask you to confirm on WhatsApp within 20 minutes. After that, bookings follow the setting you chose.',
      'Keep your calendar current so a room is never sold twice: close dates for phone or walk-in bookings in a few taps.']));
    rec.decision = 'done'; rec.acted = true;
  } else if (on && r.decision === 'wait' && p.email && rec.reminders < MAX_REMINDERS && (!rec.lastReminder || nowMs - Date.parse(rec.lastReminder) >= REMIND_EVERY)) {
    const todo = r.checks.filter((c) => !c.ok).map((c) => '• ' + c.fix);
    await deps.mail(mailOwner(p, 'A few steps left to go live: ' + rec.name, ['You are almost ready to take bookings on RoamWise. Still to do:', ...todo, '', 'As soon as these are done, your property goes live by itself. No call needed.']));
    rec.reminders += 1; rec.lastReminder = rec.at;
  } else if (on && r.decision === 'review' && !rec.founderAlerted) {
    const why = r.checks.filter((c) => !c.ok && c.kind === 'review').map((c) => '• ' + c.label + ': ' + c.fix);
    await deps.mail({ to: FOUNDER, subject: 'Property needs a look before going live: ' + rec.name, text: ['Automatic go-live stopped for ' + rec.name + ' (' + (p.zone || '') + ').', ...why, '', 'Owner: ' + (p.ownerName || '') + ' · ' + (p.phone || '') + ' · ' + (p.email || ''), 'Approve or reject in the partner admin. Everything else was checked automatically.'].join('\n') });
    rec.founderAlerted = rec.at;
  }
  await env.RW_KV.put(recKey, JSON.stringify(rec), { expirationTtl: 400 * 86400 });
  const idx = ((await env.RW_KV.get('autotrust:index', 'json')) || []).filter((x) => x !== uid);
  idx.push(uid); await env.RW_KV.put('autotrust:index', JSON.stringify(idx.slice(-1000)));
  return { ...r, decision: rec.decision, acted: rec.acted };
}

/* Hourly. Only properties still pending; a few at a time so one slow Firestore call never stalls the cron. */
export async function runPartnerAutoApprove(env, deps) {
  if (!env.RW_KV || !env.FIREBASE_SERVICE_ACCOUNT_JSON) return { checked: 0 };
  deps = deps || realDeps(env);
  let rows = [];
  try { rows = await deps.query('partners', 'status', 'pending', 40); } catch (_) { return { checked: 0 }; }
  let checked = 0, approved = 0;
  for (const p of rows) {
    try { const r = await autoApproveOne(env, deps, p.id, p, deps.now()); checked += 1; if (r.acted) approved += 1; } catch (_) { /* next hour */ }
  }
  return { checked, approved };
}

export async function handlePartnerAutoApprove(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (!env.RW_KV || !deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  if (path === 'admin/auto-approve' && request.method === 'GET') {
    if (!(await deps.isAdmin(user.uid))) return json({ error: 'forbidden' }, 403);
    const idx = (await env.RW_KV.get('autotrust:index', 'json')) || [];
    const recs = (await Promise.all(idx.slice(-200).map((u) => env.RW_KV.get('autotrust:' + u, 'json')))).filter(Boolean);
    return json({ switchOn: env.PARTNER_AUTO_APPROVE === 'true', properties: recs.reverse() });
  }
  if (path === 'partner/go-live' && request.method === 'GET') {
    const p = await deps.get('partners/' + user.uid).catch(() => null);
    if (!p) return json({ error: 'not_found', message: 'List your property first.' }, 404);
    const { ctx } = await gather(env, deps, user.uid, p, { ai: false });
    const prev = await env.RW_KV.get('autotrust:' + user.uid, 'json');
    if (prev && prev.failed && prev.failed.includes('ai')) ctx.ai = { ok: false, reason: 'flagged for a quick look' };
    const r = autoTrust(p, ctx);
    return json({ decision: r.decision, automatic: env.PARTNER_AUTO_APPROVE === 'true', bookable: env.PARTNER_DIRECT_BOOKING === 'true',
      checks: r.checks.map((c) => ({ id: c.id, ok: c.ok, label: c.label, fix: c.fix, needsRoamWise: !c.ok && c.kind === 'review' })) });
  }
  return json({ error: 'not_found' }, 404);
}
