/* ============================================================================
   worker/handlers/onboard-pay.js — plan payments, refunds and the daily lifecycle
   ============================================================================
   POST /onboard/pay                 signed-in: (re)start checkout for the chosen paid plan
   GET  /onboard/pay/status?order=   signed-in: confirm with Cashfree, activate the plan
   POST /onboard/refund              signed-in: { order, reason } → refund engine decides
   POST /onboard/cashfree/webhook    Cashfree: PAYMENT_SUCCESS / REFUND_STATUS (signature-verified)
   runOnboardingDaily(env)           cron: reminders, unpaid-order expiry, document deadline,
                                     plan expiry, "not delivered" refunds

   Money rules (all automatic, no founder tap):
   - The amount always comes from onboard/core.mjs priceFor(), never the browser.
   - A payment is activated only after GET /pg/orders confirms PAID with the same
     amount and currency (webhook or return-page, whichever arrives first; idempotent).
   - Duplicate payment, payment for a closed application → full automatic refund.
   - Cancel within 7 days before the benefit starts → full automatic refund.
   - Every paid plan writes payments/onb_<order> so the daily GST invoice sweep issues the invoice.
   ========================================================================= */
import { json } from '../lib/http.js';
import { cfBase, cfHeaders, cfConfigured, cfRefund } from '../lib/cashfree-pg.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { inclusiveTax, SELLER_STATE } from '../lib/principal-tax.js';
import { ROLES } from '../../onboard/roles.mjs';
import { refundDecision, orderExpired, reminderDue, DOCS_DEADLINE_DAYS } from '../../onboard/core.mjs';
import { checkMoney } from '../../compliance/engine.mjs';
import { realDeps, bearerUser, randomId, safeMail, FOUNDER, API, SITE } from '../lib/onboard-store.js';
import { receiptMail, refundMail, reminderMail, stageMail, founderAlert } from '../lib/onboard-mail.js';

const ORDER_RE = /^onb_[A-Z0-9]{16}$/;
const DAY = 86400000;
const SAC_LISTING = '998365';   // listing / promotional services on a platform: CA to confirm the exact SAC before first invoice

export async function createPlanOrder(env, deps, app, plan, user) {
  if (!cfConfigured(env)) return { error: 'payments_off', message: 'Online payment is not switched on yet. You are on the free plan; nothing was charged.' };
  const gate = checkMoney({ cc: (app.record && app.record.countryCode) || 'IN', dir: 'in', town: app.record && app.record.town });
  if (gate.run !== 'auto') return { error: 'country_hold', message: 'Online payment for your country is checked by a person first (' + gate.why + ') You stay on the free plan; nothing was charged.' };
  const nowMs = deps.now(), id = 'onb_' + randomId(16), at = new Date(nowMs).toISOString();
  const order = { id, appId: app.appId, uid: app.uid, role: app.role, planId: plan.id, label: plan.label, amountPaise: plan.paise, days: plan.days, status: 'created', createdAt: at, email: app.record.email, name: app.record.fullName, refunds: [], refundDays: (app.compliance && app.compliance.refundDays) || 7, country: (app.record && app.record.countryCode) || 'IN', env: String(env.CASHFREE_ENV || 'sandbox') };
  await deps.create('onboardingOrders', id, order);
  const body = { order_id: id, order_amount: plan.paise / 100, order_currency: 'INR', order_note: 'RoamWise ' + plan.label,
    customer_details: { customer_id: app.uid.slice(0, 40), customer_name: app.record.fullName.slice(0, 100), customer_email: app.record.email, customer_phone: String(app.record.whatsapp || '').replace(/^\+91/, '').replace(/\D/g, '').slice(-10) },
    order_meta: { return_url: SITE + '/onboard/status/?order=' + id, notify_url: API + '/onboard/cashfree/webhook' } };
  let res, d = {};
  try { res = await deps.fetch(cfBase(env) + '/pg/orders', { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify(body) }); d = await res.json().catch(() => ({})); } catch (_) { res = null; }
  if (!res || !res.ok || !d.payment_session_id) { await deps.patch('onboardingOrders/' + id, { status: 'failed', updatedAt: at }); return { error: 'checkout_failed', message: 'Could not start the payment. Nothing was charged. Try again from your status page.' }; }
  await deps.patch('onboardingOrders/' + id, { cashfreeOrderId: d.order_id || id });
  await deps.patch('onboarding/' + app.appId, { pendingOrder: id });
  return { order: id, payment_session_id: d.payment_session_id, environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox', amountPaise: plan.paise, label: plan.label };
}

/* Confirm with Cashfree and activate. Idempotent; safe from webhook and return page at the same time. */
export async function settleOrder(env, deps, order) {
  if (order.status === 'paid' || order.status === 'refunded') return { state: order.status };
  let d;
  try { const r = await deps.fetch(cfBase(env) + '/pg/orders/' + encodeURIComponent(order.cashfreeOrderId || order.id), { headers: cfHeaders(env) }); if (!r.ok) return { state: 'unverified' }; d = await r.json(); } catch (_) { return { state: 'unverified' }; }
  if (d.order_id !== (order.cashfreeOrderId || order.id) || d.order_currency !== 'INR' || Math.round(Number(d.order_amount) * 100) !== order.amountPaise) {
    await deps.patch('onboardingOrders/' + order.id, { integrityFlag: true });
    await safeMail(deps, FOUNDER, { subject: 'Onboarding payment integrity check failed: ' + order.id, text: 'Cashfree returned an amount or id that does not match order ' + order.id + '. Nothing was activated.' });
    return { state: 'integrity_failed' };
  }
  if (d.order_status !== 'PAID') return { state: String(d.order_status || 'UNKNOWN') };
  const nowMs = deps.now(), at = new Date(nowMs).toISOString();
  const paid = { ...order, status: 'paid', paidAt: at };
  await deps.patch('onboardingOrders/' + order.id, { status: 'paid', paidAt: at, cashfreeStatus: 'PAID' });
  const app = await deps.get('onboarding/' + order.appId);
  /* Closed application or the same plan already paid by another order → straight back. */
  if (!app || app.stage === 'withdrawn' || app.stage === 'rejected') { await refundOrder(env, deps, paid, 'application_closed'); return { state: 'refunded' }; }
  if (app.plan && app.plan.orderId && app.plan.orderId !== order.id && app.plan.id === order.planId && Date.parse(app.plan.activeUntil || '2999') > nowMs) { await refundOrder(env, deps, paid, 'duplicate'); return { state: 'refunded' }; }
  const plan = { id: order.planId, label: order.label, inr: order.amountPaise / 100, days: order.days, orderId: order.id, activeFrom: at, activeUntil: order.days ? new Date(nowMs + order.days * DAY).toISOString() : '' };
  await deps.patch('onboarding/' + order.appId, { plan, pendingOrder: '', updatedAt: at });
  try {
    await deps.create('payments', order.id, { id: order.id, provider: 'cashfree', providerRef: order.cashfreeOrderId || order.id, amountINR: order.amountPaise / 100, paidAt: at, status: 'paid', currency: 'INR', email: order.email, customerName: order.name, customerState: SELLER_STATE, planId: 'onboarding_' + order.planId, planLabel: 'RoamWise partner plan: ' + order.label + ' (' + ROLES[order.role].label + ')',
      tax: inclusiveTax(order.amountPaise / 100, { rate: 0.18, sac: SAC_LISTING, service: 'platform_listing', label: 'Partner listing & promotion plan: ' + order.label }) });
  } catch (_) { /* invoice sweep can be re-run from admin */ }
  await safeMail(deps, order.email, receiptMail({ name: order.name, label: order.label, paise: order.amountPaise, orderId: order.id, days: order.days }));
  return { state: 'paid' };
}

/* The ONE place money goes back. Decision from core.refundDecision; Cashfree refund id is the idempotency key. */
export async function refundOrder(env, deps, order, reason) {
  const nowMs = deps.now(), dec = refundDecision(order, reason, nowMs);
  const app = await deps.get('onboarding/' + order.appId).catch(() => null);
  const name = order.name, label = order.label;
  if (dec.action === 'refund') {
    const n = (order.refunds || []).length + 1, refundId = ('onbrf_' + order.id.slice(4) + '_' + n).slice(0, 40);
    const r = await cfRefund(env, { orderId: order.cashfreeOrderId || order.id, amount: dec.paise / 100, refundId, note: 'RoamWise plan refund: ' + reason }, deps.fetch);
    if (!r.ok) { await deps.patch('onboardingOrders/' + order.id, { refundError: r.error, refundPendingReason: reason }); await safeMail(deps, FOUNDER, founderAlert({ kind: 'refund failed at Cashfree', name, roleLabel: (ROLES[order.role] || {}).label || '', appId: order.appId, reasons: [r.error, 'Order ' + order.id, 'Retried automatically tomorrow'] })); return { action: 'retry' }; }
    const refunds = [...(order.refunds || []), { id: refundId, paise: dec.paise, at: new Date(nowMs).toISOString(), reason, status: r.status }];
    await deps.patch('onboardingOrders/' + order.id, { status: 'refunded', refunds, refundPendingReason: '' });
    try { await deps.patch('payments/' + order.id, { refundedINR: dec.paise / 100, refundedAt: new Date(nowMs).toISOString(), refundReason: reason }); } catch (_) { /* no invoice record yet */ }
    if (app && app.plan && app.plan.orderId === order.id) await deps.patch('onboarding/' + order.appId, { plan: { id: 'free', label: 'Free', inr: 0, days: 0 } });
    await safeMail(deps, order.email, refundMail({ name, label, paise: dec.paise, outcome: 'refund', why: dec.why }));
    return { action: 'refund', paise: dec.paise };
  }
  if (dec.action === 'review') {
    await deps.patch('onboardingOrders/' + order.id, { refundReview: { reason, why: dec.why, at: new Date(nowMs).toISOString() } });
    await safeMail(deps, FOUNDER, founderAlert({ kind: 'refund decision', name, roleLabel: (ROLES[order.role] || {}).label || '', appId: order.appId, reasons: [dec.why, 'Order ' + order.id] }));
  }
  if (reason === 'requested' || reason === 'withdrawn') await safeMail(deps, order.email, refundMail({ name, label, paise: dec.paise, outcome: dec.action, why: dec.why }));
  return { action: dec.action, why: dec.why };
}

export async function handleOnboardPay(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (path === 'onboard/cashfree/webhook') return webhook(request, env, deps);
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  const url = new URL(request.url);

  if (path === 'onboard/pay/status' && request.method === 'GET') {
    const id = String(url.searchParams.get('order') || '');
    if (!ORDER_RE.test(id)) return json({ error: 'bad_order' }, 400);
    const order = await deps.get('onboardingOrders/' + id);
    if (!order || order.uid !== user.uid) return json({ error: 'not_found' }, 404);
    const r = await settleOrder(env, deps, { ...order, id });
    return json({ order: id, state: r.state });
  }
  let body = {}; try { body = JSON.parse((await request.text()).slice(0, 4000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }

  if (path === 'onboard/pay' && request.method === 'POST') {
    const { priceFor } = await import('../../onboard/core.mjs');
    const appId = String(body.appId || ''), app = /^[A-Za-z0-9]{1,40}__[a-z]{3,12}$/.test(appId) ? await deps.get('onboarding/' + appId) : null;
    if (!app || app.uid !== user.uid) return json({ error: 'not_found', message: 'Application not found.' }, 404);
    if (['withdrawn', 'rejected'].includes(app.stage)) return json({ error: 'closed', message: 'This application is closed.' }, 409);
    let cfg = {}; try { cfg = (await deps.get('config/onboarding')) || {}; } catch (_) { /* defaults */ }
    const plan = priceFor(app.role, String(body.plan || ''), cfg);
    if (!plan || plan.inr <= 0) return json({ error: 'invalid_plan', message: 'That plan is not available.' }, 422);
    if (app.plan && app.plan.id === plan.id && app.plan.orderId && Date.parse(app.plan.activeUntil || '2999') > deps.now()) return json({ error: 'already_active', message: 'This plan is already active.' }, 409);
    const r = await createPlanOrder(env, deps, app, plan, user);
    return json(r, r.error ? 503 : 200);
  }

  if (path === 'onboard/refund' && request.method === 'POST') {
    const id = String(body.order || '');
    if (!ORDER_RE.test(id)) return json({ error: 'bad_order' }, 400);
    const order = await deps.get('onboardingOrders/' + id);
    if (!order || order.uid !== user.uid) return json({ error: 'not_found' }, 404);
    const reason = body.reason === 'not_delivered' ? 'not_delivered' : 'requested';
    const r = await refundOrder(env, deps, { ...order, id }, reason);
    return json({ ok: r.action === 'refund', ...r });
  }
  return json({ error: 'not_found' }, 404);
}

async function webhook(request, env, deps) {
  if (request.method !== 'POST') return json({ ok: false }, 405);
  const secret = env.CASHFREE_SECRET_KEY;
  if (!secret || !deps.configured()) return json({ ok: false, reason: 'not_configured' }, 503);
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!raw.length || raw.length > 65536) return json({ ok: false }, 400);
  let ok = false; try { ok = await verifyCashfreeWorkerWebhook({ rawBody: raw, headers: request.headers, secret, now: () => deps.now() }); } catch (_) { return json({ ok: false }, 503); }
  if (!ok) return json({ ok: false, reason: 'invalid_signature' }, 401);
  let ev; try { ev = JSON.parse(new TextDecoder().decode(raw)); } catch (_) { return json({ ok: false }, 400); }
  const id = (ev && ev.data && ((ev.data.order && ev.data.order.order_id) || (ev.data.refund && ev.data.refund.order_id))) || '';
  if (!ORDER_RE.test(id)) return json({ ok: true, ignored: 'not_onboarding' });
  const order = await deps.get('onboardingOrders/' + id);
  if (!order) return json({ ok: true, ignored: 'unknown' });
  if (/REFUND/.test(String(ev.type || ''))) {
    const rid = ev.data.refund && ev.data.refund.refund_id, st = ev.data.refund && ev.data.refund.refund_status;
    await deps.patch('onboardingOrders/' + id, { refunds: (order.refunds || []).map((r) => (r.id === rid ? { ...r, status: st } : r)) });
    return json({ ok: true });
  }
  const r = await settleOrder(env, deps, { ...order, id });
  return json({ ok: r.state !== 'integrity_failed', state: r.state }, r.state === 'unverified' ? 503 : 200);
}

/* Daily cron. Bounded (300 applications, 300 orders) and best-effort per item. */
export async function runOnboardingDaily(env, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return { skipped: true };
  const nowMs = deps.now(), out = { reminders: 0, expired: 0, unlisted: 0, planEnded: 0, refunds: 0 };
  let apps = [], orders = [];
  try { apps = await deps.list('onboarding', 300); orders = await deps.list('onboardingOrders', 300); } catch (_) { return out; }
  for (const o of orders) {
    try {
      if (orderExpired(o, nowMs)) { const s = cfConfigured(env) ? await settleOrder(env, deps, o) : { state: 'x' }; if (s.state !== 'paid') { await deps.patch('onboardingOrders/' + o.id, { status: 'expired' }); out.expired++; } }
      if (o.status === 'paid' && o.refundPendingReason) { const r = await refundOrder(env, deps, o, o.refundPendingReason); if (r.action === 'refund') out.refunds++; }
      if (o.status === 'paid' && /premium|spotlight/.test(o.planId) && !o.benefitDeliveredAt && nowMs - Date.parse(o.paidAt) > 7 * DAY && !o.refundReview) { const r = await refundOrder(env, deps, o, 'not_delivered'); if (r.action === 'refund') out.refunds++; }
    } catch (_) { /* next item */ }
  }
  for (const a of apps) {
    if (a.stage === 'erased') continue;
    try {
      const at = new Date(nowMs).toISOString();
      if (a.pendingOrder) { const o = orders.find((x) => x.id === a.pendingOrder); if (o && o.status !== 'created') await deps.patch('onboarding/' + a.id, { pendingOrder: '' }); }
      if (a.plan && a.plan.activeUntil && Date.parse(a.plan.activeUntil) < nowMs) { await deps.patch('onboarding/' + a.id, { plan: { id: 'free', label: 'Free', inr: 0, days: 0, endedPlan: a.plan.label, endedAt: at } }); out.planEnded++; }
      if (ROLES[a.role] && ROLES[a.role].regulated && a.stage === 'live_unverified' && (a.missingDocs || []).length && nowMs - Date.parse(a.signedAt) > DOCS_DEADLINE_DAYS * DAY) {
        await deps.patch('onboarding/' + a.id, { stage: 'needs_docs', listedRole: '', updatedAt: at }); await safeMail(deps, a.record.email, stageMail({ name: a.record.fullName, stage: 'needs_docs', roleLabel: ROLES[a.role].label })); out.unlisted++; continue;
      }
      const due = reminderDue({ ...a, appId: a.id }, nowMs);
      if (due) {
        const sent = { ...(a.remindersSent || {}) }; sent[due.kind] = [...(sent[due.kind] || []), due.day];
        await deps.patch('onboarding/' + a.id, { remindersSent: sent });
        await safeMail(deps, a.record.email, reminderMail({ name: a.record.fullName, kind: due.kind, missing: a.missingDocs || [] })); out.reminders++;
      }
    } catch (_) { /* next item */ }
  }
  return out;
}
