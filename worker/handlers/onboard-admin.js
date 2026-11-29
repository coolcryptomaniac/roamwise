/* ============================================================================
   worker/handlers/onboard-admin.js — the founder's one-tap queue (admins/{uid} only)
   ============================================================================
   GET  /admin/onboarding             counts + only what needs a person:
                                      review flags · documents to verify · refund decisions · failed refunds
   GET  /admin/onboarding/doc?key=    stream one private document from R2
   POST /admin/onboarding/decide      { appId, action, note?, order? }
        approve | reject | verify | pause | unpause | deliver | refund | refuse_refund
   Everything else in onboarding runs without this page.
   ========================================================================= */
import { json } from '../lib/http.js';
import { ROLES } from '../../onboard/roles.mjs';
import { clip } from '../../onboard/core.mjs';
import { realDeps, bearerUser, safeMail } from '../lib/onboard-store.js';
import { stageMail, refundMail } from '../lib/onboard-mail.js';
import { applyDecision } from './onboard.js';
import { refundOrder } from './onboard-pay.js';

export async function handleOnboardAdmin(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user || !(await deps.isAdmin(user.uid))) return json({ error: 'forbidden' }, 403);
  const url = new URL(request.url), now = () => new Date(deps.now()).toISOString();

  if (path === 'admin/onboarding' && request.method === 'GET') {
    const [apps, orders] = await Promise.all([deps.list('onboarding', 2000), deps.list('onboardingOrders', 2000)]);
    const counts = {};
    apps.forEach((a) => { counts[a.role] = counts[a.role] || {}; counts[a.role][a.stage] = (counts[a.role][a.stage] || 0) + 1; });
    const card = (a) => ({ appId: a.id, role: a.role, roleLabel: (ROLES[a.role] || {}).label, name: a.record && a.record.fullName, business: a.record && a.record.businessName, town: a.record && a.record.town, email: a.email, phone: a.phone, stage: a.stage, badge: a.badge, reasons: a.reasons || [], warnings: a.warnings || [], docs: a.docs || {}, signedAt: a.signedAt, mouId: a.mou && a.mou.id, record: a.record, ai: a.ai || null, country: a.country || 'IN', payoutAbroad: !!(a.compliance && a.compliance.money === 'bank_transfer' && a.payoutReady) });
    return json({
      counts, total: apps.length,
      review: apps.filter((a) => a.stage === 'review').map(card),
      verifyDocs: apps.filter((a) => a.badge === 'pending' && /^live/.test(a.stage)).map(card),
      refunds: orders.filter((o) => o.status === 'paid' && (o.refundReview || o.refundError)).map((o) => ({ order: o.id, appId: o.appId, name: o.name, label: o.label, amountPaise: o.amountPaise, paidAt: o.paidAt, why: (o.refundReview && o.refundReview.why) || o.refundError })),
      payoutsAbroad: apps.filter((a) => a.compliance && a.compliance.money === 'bank_transfer' && a.payoutReady && a.stage !== 'withdrawn').map(card),
      deliveries: orders.filter((o) => o.status === 'paid' && /premium/.test(o.planId) && !o.benefitDeliveredAt).map((o) => ({ order: o.id, appId: o.appId, name: o.name, label: o.label, paidAt: o.paidAt })),
      recent: apps.sort((x, y) => String(y.signedAt).localeCompare(String(x.signedAt))).slice(0, 30).map(card),
    });
  }

  if (path === 'admin/onboarding/doc' && request.method === 'GET') {
    const key = String(url.searchParams.get('key') || '');
    if (!/^onboarding\/docs\/[A-Za-z0-9_]+\/[A-Za-z]+-\d+\.(pdf|jpg|png|webp)$/.test(key)) return json({ error: 'bad_key' }, 400);
    const obj = await deps.r2Get(key);
    if (!obj) return json({ error: 'not_found' }, 404);
    return new Response(obj.body, { headers: { 'content-type': obj.httpMetadata && obj.httpMetadata.contentType || 'application/octet-stream', 'cache-control': 'private, no-store', 'content-security-policy': "default-src 'none'" } });
  }

  if (path === 'admin/onboarding/decide' && request.method === 'POST') {
    let b; try { b = JSON.parse((await request.text()).slice(0, 4000)); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const action = String(b.action || ''), note = clip(b.note, 300);
    if (['deliver', 'refund', 'refuse_refund'].includes(action)) {
      const o = await deps.get('onboardingOrders/' + String(b.order || ''));
      if (!o) return json({ error: 'not_found' }, 404);
      const order = { ...o, id: String(b.order) };
      if (action === 'deliver') { await deps.patch('onboardingOrders/' + order.id, { benefitDeliveredAt: now(), deliveredNote: note }); return json({ ok: true }); }
      if (action === 'refund') return json(await refundOrder(env, deps, order, 'admin'));
      await deps.patch('onboardingOrders/' + order.id, { refundReview: null, refundRefusedAt: now(), refundRefusedNote: note });
      await safeMail(deps, order.email, refundMail({ name: order.name, label: order.label, paise: 0, outcome: 'refuse', why: note || 'After checking, this payment is not eligible for a refund under the plan terms.' }));
      return json({ ok: true });
    }
    const app = await deps.get('onboarding/' + String(b.appId || ''));
    if (!app) return json({ error: 'not_found' }, 404);
    const a = { ...app, appId: app.appId || String(b.appId) }, R = ROLES[a.role] || {}, mail = (stage, reason) => safeMail(deps, a.record.email, stageMail({ name: a.record.fullName, stage, roleLabel: R.label, reason }));
    const log = [...(a.adminLog || []), { at: now(), by: user.email, action, note }].slice(-20);
    if (action === 'approve') { const next = await applyDecision(deps, { ...a, stage: 'new', approvedOverride: true }, { emailVerified: a.emailVerified !== false }); await deps.patch('onboarding/' + a.appId, { approvedOverride: true, adminLog: log }); await mail(next.stage); return json({ ok: true, stage: next.stage }); }
    if (action === 'verify') { await deps.patch('onboarding/' + a.appId, { badge: 'verified', verifiedAt: now(), adminLog: log }); await mail('verified'); return json({ ok: true }); }
    if (action === 'pause' || action === 'reject') { await deps.patch('onboarding/' + a.appId, { stage: action === 'pause' ? 'paused' : 'rejected', listedRole: '', adminLog: log, updatedAt: now() }); await mail('paused', note); return json({ ok: true }); }
    if (action === 'unpause') { const next = await applyDecision(deps, { ...a, stage: 'new' }, { emailVerified: a.emailVerified !== false }); await deps.patch('onboarding/' + a.appId, { adminLog: log }); return json({ ok: true, stage: next.stage }); }
    return json({ error: 'bad_action' }, 400);
  }
  return json({ error: 'not_found' }, 404);
}
