/* ============================================================================
   worker/handlers/partner-plan.js — paid plans for stay partners (properties)
   ============================================================================
   POST /partner/plan/pay               signed-in owner: { plan } → Cashfree checkout session
   GET  /partner/plan/status?order=     signed-in owner: confirm with Cashfree, activate the plan
   POST /partner/plan/refund            signed-in owner: { order } → refund within 7 days, before any paid booking
   POST /partner/plan/cashfree/webhook  Cashfree: PAYMENT_SUCCESS / REFUND_STATUS (signature-verified)
   runPartnerPlansDaily(env)            cron: expired plans fall back to Partner Free (7%)

   Money rules (automatic, no founder tap):
   - Prices and commission come from PLANS below (mirrors partner/config.js and the MOU schedule), never the browser.
   - A plan is activated only after GET /pg/orders confirms PAID with the same amount (webhook or return page,
     idempotent). The plan is written by this service account to partners/{uid}: commercialPlan, commissionPct,
     planPaid, planTier. Firestore rules keep those fields admin-only, so an owner can never grant themselves a plan.
   - Paying for the same plan twice, or paying for a closed/rejected property → automatic full refund.
   - Refund on request within 7 days of payment if no paid booking has happened since.
   - Every paid plan writes payments/<order> so the daily GST invoice sweep issues the invoice.
   ========================================================================= */
import { json } from '../lib/http.js';
import { cfBase, cfHeaders, cfConfigured, cfRefund } from '../lib/cashfree-pg.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { inclusiveTax } from '../lib/principal-tax.js';
import { realDeps, bearerUser, randomId, safeMail, FOUNDER, API, SITE } from '../lib/onboard-store.js';

const DAY = 86400000;
const ORDER_RE = /^ppl_[A-Z0-9]{16}$/;
const SAC_LISTING = '998365';
const REFUND_DAYS = 7;

/* tier: higher = more valuable partner; used by admin to sort and focus. */
export const PLANS = {
  free:       { id: 'free',       label: 'Partner Free',   inr: 0,    days: 0,    commissionPct: 7, tier: 0 },
  desk:       { id: 'desk',       label: 'Partner Desk',   inr: 249,  days: 30,   commissionPct: 5, tier: 1 },
  annual:     { id: 'annual',     label: 'Partner Annual', inr: 2499, days: 365,  commissionPct: 5, tier: 2 },
  three_year: { id: 'three_year', label: 'Partner 3 Year', inr: 5999, days: 1095, commissionPct: 5, tier: 3 },
};
export const planFor = (id) => (Object.prototype.hasOwnProperty.call(PLANS, id) ? PLANS[id] : null);
export const FREE_FIELDS = () => ({ commercialPlan: 'free', commissionPct: 7, planTier: 0 });

/* The plan a partner record is on right now (an expired paid plan counts as free). */
export function activePlan(p, nowMs = Date.now()) {
  const paid = p && p.planPaid;
  if (paid && paid.id && planFor(paid.id) && Date.parse(paid.activeUntil || 0) > nowMs) return planFor(paid.id);
  return PLANS.free;
}

export function refundAllowed(order, partner, nowMs) {
  if (!order || order.status !== 'paid') return { ok: false, why: 'Only a paid plan can be refunded.' };
  if (nowMs - Date.parse(order.paidAt) > REFUND_DAYS * DAY) return { ok: false, why: 'Refunds are available within ' + REFUND_DAYS + ' days of payment.' };
  const lastBooking = partner && partner.lastPaidBookingAt ? Date.parse(partner.lastPaidBookingAt) : 0;
  if (lastBooking && lastBooking > Date.parse(order.paidAt)) return { ok: false, why: 'A booking has already used the lower commission on this plan.' };
  return { ok: true };
}

async function createOrder(env, deps, uid, partner, plan, user) {
  if (!cfConfigured(env)) return { error: 'payments_off', message: 'Online payment is not switched on yet. You stay on Partner Free; nothing was charged.' };
  const nowMs = deps.now(), id = 'ppl_' + randomId(16), at = new Date(nowMs).toISOString();
  const email = user.email || partner.email || '', name = String(partner.ownerName || partner.name || 'RoamWise partner').slice(0, 100);
  const order = { id, uid, planId: plan.id, label: plan.label, amountPaise: plan.inr * 100, days: plan.days, status: 'created', createdAt: at, email, name, property: String(partner.name || '').slice(0, 110), refunds: [] };
  await deps.create('partnerPlanOrders', id, order);
  const body = { order_id: id, order_amount: plan.inr, order_currency: 'INR', order_note: 'RoamWise ' + plan.label + ' · ' + order.property,
    customer_details: { customer_id: uid.slice(0, 40), customer_name: name, customer_email: email, customer_phone: String(partner.phone || partner.ownerWa || '').replace(/^\+?91/, '').replace(/\D/g, '').slice(-10) || '9999999999' },
    order_meta: { return_url: SITE + '/partner/join/?plan_order=' + id, notify_url: API + '/partner/plan/cashfree/webhook' } };
  let res, d = {};
  try { res = await deps.fetch(cfBase(env) + '/pg/orders', { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify(body) }); d = await res.json().catch(() => ({})); } catch (_) { res = null; }
  if (!res || !res.ok || !d.payment_session_id) { await deps.patch('partnerPlanOrders/' + id, { status: 'failed' }); return { error: 'checkout_failed', message: 'Could not start the payment. Nothing was charged. You can try again from your partner hub.' }; }
  await deps.patch('partners/' + uid, { requestedPlan: plan.id, pendingPlanOrder: id, updatedAt: at });
  return { order: id, payment_session_id: d.payment_session_id, environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox', amountINR: plan.inr, label: plan.label };
}

/* Confirm with Cashfree and activate. Idempotent; safe from webhook and return page at the same time. */
export async function settlePlanOrder(env, deps, order) {
  if (order.status === 'paid' || order.status === 'refunded') return { state: order.status };
  let d;
  try { const r = await deps.fetch(cfBase(env) + '/pg/orders/' + encodeURIComponent(order.id), { headers: cfHeaders(env) }); if (!r.ok) return { state: 'unverified' }; d = await r.json(); } catch (_) { return { state: 'unverified' }; }
  if (d.order_id !== order.id || d.order_currency !== 'INR' || Math.round(Number(d.order_amount) * 100) !== order.amountPaise) {
    await deps.patch('partnerPlanOrders/' + order.id, { integrityFlag: true });
    await safeMail(deps, FOUNDER, { subject: 'Partner plan payment check failed: ' + order.id, text: 'Cashfree returned an amount or id that does not match ' + order.id + '. Nothing was activated.' });
    return { state: 'integrity_failed' };
  }
  if (d.order_status !== 'PAID') return { state: String(d.order_status || 'UNKNOWN') };
  const nowMs = deps.now(), at = new Date(nowMs).toISOString();
  const paid = { ...order, status: 'paid', paidAt: at };
  await deps.patch('partnerPlanOrders/' + order.id, { status: 'paid', paidAt: at, cashfreeStatus: 'PAID' });
  const partner = await deps.get('partners/' + order.uid).catch(() => null);
  if (!partner || ['rejected', 'offboarded'].includes(partner.status)) { await refundPlanOrder(env, deps, paid, 'property_closed', true); return { state: 'refunded' }; }
  const cur = partner.planPaid;
  if (cur && cur.orderId !== order.id && cur.id === order.planId && Date.parse(cur.activeUntil || 0) > nowMs) { await refundPlanOrder(env, deps, paid, 'duplicate', true); return { state: 'refunded' }; }
  const plan = planFor(order.planId);
  /* A renewal or upgrade starts when the current paid plan ends, so no paid day is lost. */
  const from = cur && Date.parse(cur.activeUntil || 0) > nowMs ? Date.parse(cur.activeUntil) : nowMs;
  const planPaid = { id: plan.id, label: plan.label, inr: plan.inr, orderId: order.id, paidAt: at, activeFrom: new Date(from).toISOString(), activeUntil: new Date(from + plan.days * DAY).toISOString() };
  await deps.patch('partners/' + order.uid, { planPaid, commercialPlan: plan.id, commissionPct: plan.commissionPct, planTier: plan.tier, paidPartner: 'yes', pendingPlanOrder: '', updatedAt: at });
  try {
    await deps.create('payments', order.id, { id: order.id, provider: 'cashfree', providerRef: order.id, amountINR: plan.inr, paidAt: at, status: 'paid', currency: 'INR', email: order.email, customerName: order.name, product: 'partner_plan', planId: plan.id,
      tax: inclusiveTax(plan.inr, { rate: 0.18, sac: SAC_LISTING, service: 'platform_listing', label: 'Stay partner plan: ' + plan.label }) });
  } catch (_) { /* invoice sweep can be re-run from admin */ }
  await safeMail(deps, order.email, { subject: 'Your ' + plan.label + ' is active', text: [
    'Namaste ' + order.name + ',', '',
    'Thank you. ' + plan.label + ' is active for ' + order.property + ' until ' + planPaid.activeUntil.slice(0, 10) + '.',
    'Your commission on completed stays is now ' + plan.commissionPct + '% instead of 7%.',
    'Payment reference: ' + order.id + '. Your GST invoice follows by email.',
    'Changed your mind? You can ask for a full refund within ' + REFUND_DAYS + ' days from your partner hub, as long as no booking has used the lower commission yet.',
    '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
  await safeMail(deps, FOUNDER, { subject: 'New paid stay partner: ' + order.property + ' (' + plan.label + ')', text: order.property + ' paid ₹' + plan.inr + ' for ' + plan.label + '. Order ' + order.id + '.' });
  return { state: 'paid' };
}

export async function refundPlanOrder(env, deps, order, reason, automatic) {
  const nowMs = deps.now(), partner = await deps.get('partners/' + order.uid).catch(() => null);
  if (!automatic) { const ok = refundAllowed(order, partner, nowMs); if (!ok.ok) return { action: 'refused', why: ok.why }; }
  const refundId = ('pplrf_' + order.id.slice(4)).slice(0, 40);
  const r = await cfRefund(env, { orderId: order.id, amount: order.amountPaise / 100, refundId, note: 'RoamWise partner plan refund: ' + reason }, deps.fetch);
  if (!r.ok) { await deps.patch('partnerPlanOrders/' + order.id, { refundError: r.error, refundPendingReason: reason }); return { action: 'retry', why: 'The refund will be retried automatically.' }; }
  await deps.patch('partnerPlanOrders/' + order.id, { status: 'refunded', refunds: [{ id: refundId, paise: order.amountPaise, at: new Date(nowMs).toISOString(), reason, status: r.status }], refundPendingReason: '' });
  try { await deps.patch('payments/' + order.id, { refundedINR: order.amountPaise / 100, refundedAt: new Date(nowMs).toISOString(), refundReason: reason }); } catch (_) { /* no invoice yet */ }
  if (partner && partner.planPaid && partner.planPaid.orderId === order.id) await deps.patch('partners/' + order.uid, { ...FREE_FIELDS(), planPaid: null, paidPartner: 'no', updatedAt: new Date(nowMs).toISOString() });
  await safeMail(deps, order.email, { subject: 'Refund started: ' + order.label, text: 'Namaste ' + order.name + ',\n\nWe have refunded ₹' + order.amountPaise / 100 + ' for ' + order.label + ' (order ' + order.id + '). It reaches the way you paid in 5–7 working days. Your property stays on Partner Free (7%).\n\nWarm regards,\nMohit Pandey\nFounder, RoamWise' });
  return { action: 'refund', paise: order.amountPaise };
}

export async function handlePartnerPlan(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (path === 'partner/plan/cashfree/webhook') return webhook(request, env, deps);
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  const url = new URL(request.url);
  if (path === 'partner/plan/status' && request.method === 'GET') {
    const id = String(url.searchParams.get('order') || '');
    if (!ORDER_RE.test(id)) return json({ error: 'bad_order' }, 400);
    const order = await deps.get('partnerPlanOrders/' + id);
    if (!order || order.uid !== user.uid) return json({ error: 'not_found' }, 404);
    const r = await settlePlanOrder(env, deps, { ...order, id });
    return json({ order: id, state: r.state, label: order.label });
  }
  let body = {}; try { body = JSON.parse((await request.text()).slice(0, 2000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
  if (path === 'partner/plan/pay' && request.method === 'POST') {
    const plan = planFor(String(body.plan || ''));
    if (!plan || plan.inr <= 0) return json({ error: 'invalid_plan', message: 'That plan is not available.' }, 422);
    const partner = await deps.get('partners/' + user.uid).catch(() => null);
    if (!partner) return json({ error: 'not_found', message: 'Save your property application first.' }, 404);
    if (['rejected', 'offboarded'].includes(partner.status)) return json({ error: 'closed', message: 'This property is closed.' }, 409);
    const r = await createOrder(env, deps, user.uid, partner, plan, user);
    return json(r, r.error ? 503 : 200);
  }
  if (path === 'partner/plan/refund' && request.method === 'POST') {
    const id = String(body.order || '');
    if (!ORDER_RE.test(id)) return json({ error: 'bad_order' }, 400);
    const order = await deps.get('partnerPlanOrders/' + id);
    if (!order || order.uid !== user.uid) return json({ error: 'not_found' }, 404);
    const r = await refundPlanOrder(env, deps, { ...order, id }, 'requested', false);
    return json({ ok: r.action === 'refund', ...r }, r.action === 'refund' ? 200 : 409);
  }
  return json({ error: 'not_found' }, 404);
}

async function webhook(request, env, deps) {
  if (request.method !== 'POST') return json({ ok: false }, 405);
  if (!env.CASHFREE_SECRET_KEY || !deps.configured()) return json({ ok: false, reason: 'not_configured' }, 503);
  const raw = new Uint8Array(await request.arrayBuffer());
  if (!raw.length || raw.length > 65536) return json({ ok: false }, 400);
  let ok = false; try { ok = await verifyCashfreeWorkerWebhook({ rawBody: raw, headers: request.headers, secret: env.CASHFREE_SECRET_KEY, now: () => deps.now() }); } catch (_) { return json({ ok: false }, 503); }
  if (!ok) return json({ ok: false, reason: 'invalid_signature' }, 401);
  let ev; try { ev = JSON.parse(new TextDecoder().decode(raw)); } catch (_) { return json({ ok: false }, 400); }
  const id = (ev && ev.data && ((ev.data.order && ev.data.order.order_id) || (ev.data.refund && ev.data.refund.order_id))) || '';
  if (!ORDER_RE.test(id)) return json({ ok: true, ignored: 'not_partner_plan' });
  const order = await deps.get('partnerPlanOrders/' + id);
  if (!order) return json({ ok: true, ignored: 'unknown' });
  if (/REFUND/.test(String(ev.type || ''))) return json({ ok: true });
  const r = await settlePlanOrder(env, deps, { ...order, id });
  return json({ ok: r.state !== 'integrity_failed', state: r.state }, r.state === 'unverified' ? 503 : 200);
}

/* Daily: paid plans past their end go back to Partner Free, with a renewal email 7 days before. Bounded to 500. */
export async function runPartnerPlansDaily(env, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return { skipped: true };
  const nowMs = deps.now(), out = { ended: 0, reminded: 0, retried: 0 };
  let rows = [];
  try { rows = await deps.query('partners', 'paidPartner', 'yes', 500); } catch (_) { return out; }
  for (const p of rows) {
    try {
      const paid = p.planPaid; if (!paid) continue;
      const end = Date.parse(paid.activeUntil || 0);
      if (end <= nowMs) { await deps.patch('partners/' + p.id, { ...FREE_FIELDS(), paidPartner: 'no', planPaid: null, planEnded: { ...paid, endedAt: new Date(nowMs).toISOString() } }); out.ended++; continue; }
      if (end - nowMs < 7 * DAY && !paid.renewalMailAt && p.email) {
        await deps.patch('partners/' + p.id, { planPaid: { ...paid, renewalMailAt: new Date(nowMs).toISOString() } });
        await safeMail(deps, p.email, { subject: paid.label + ' ends on ' + paid.activeUntil.slice(0, 10), text: 'Namaste,\n\n' + paid.label + ' for ' + (p.name || 'your property') + ' ends on ' + paid.activeUntil.slice(0, 10) + '. After that, new bookings use Partner Free (7%). Renew in one tap: ' + SITE + '/partner/join/?renew=' + paid.id + '\n\nWarm regards,\nMohit Pandey\nFounder, RoamWise' });
        out.reminded++;
      }
    } catch (_) { /* next partner */ }
  }
  try { for (const o of await deps.query('partnerPlanOrders', 'status', 'paid', 100)) if (o.refundPendingReason) { await refundPlanOrder(env, deps, o, o.refundPendingReason, true); out.retried++; } } catch (_) { /* tomorrow */ }
  return out;
}
