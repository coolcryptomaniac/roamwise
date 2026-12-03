import { sendMail } from './mailer.js';
/* Sends PAID merchandise orders to Qikink. Off unless config/shop.qikinkEnabled === true AND the Worker has
 * QIKINK_CLIENT_ID / QIKINK_CLIENT_SECRET AND config/shop.qikinkEnvironment matches QIKINK_ENV (default sandbox).
 * A sandbox-paid order is never sent to live Qikink. Qikink's unique order_number is the duplicate guard:
 * if a submission is ever interrupted we do NOT blindly resend; the order goes to `needs_attention`.
 *
 * fulfilmentState: not_started -> queued (paid) -> submitting -> submitted | queued (retry) | needs_attention */
import { createQikinkClient, qikinkConfigured, qikinkEnvName } from './qikink-client.js';
import { buildQikinkOrder } from './qikink-core.js';

export const MAX_ATTEMPTS = 24;
export const STALE_SUBMIT_MS = 15 * 60 * 1000;

export function createFulfilment(deps) {
  const { getDoc, updateDoc, queryEqualsString, fetchImpl, now, catalogue } = deps;
  /* Shop-engine products live in D1; resolve them (including retired designs) at fulfilment time. */
  const catalogueFor = deps.catalogueFor || (async () => catalogue);
  const onSubmitted = deps.onSubmitted || (async () => {});
  const onWalletShort = deps.onWalletShort || (async () => {}); /* founder alert: Qikink wallet too low for a paid order */

  /* My Products SKU (string) for static products; { sku, design } for engine products on a blank. */
  function skuResolver(cat) {
    return function skuFor(line) {
      const p = cat.products.find((x) => x.id === line.id);
      const v = p && p.variants.find((x) => x.id === line.variant);
      if (!v || !v.qikinkSku) return null;
      return v.design ? { sku: v.qikinkSku, design: v.design } : v.qikinkSku;
    };
  }

  const tokenStore = (env, ctx) => {
    const path = `shopSecrets/qikinkToken_${qikinkEnvName(env)}`;
    return {
      read: () => getDoc(env, ctx.accessToken, ctx.projectId, path),
      write: (entry) => updateDoc(env, ctx.accessToken, ctx.projectId, path, entry),
    };
  };

  async function patch(env, ctx, id, values) {
    await updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { ...values, updatedAt: now().toISOString() });
  }

  /* One email to the founder per order with everything needed to place the publisher order for the buyer. */
  async function routeManual(env, id, order, lines, cat) {
    const c = order.customer || {}, s = order.ship || {};
    const rows = lines.map((l) => { const p = cat.products.find((x) => x.id === l.id) || {}; return `• ${l.qty} × ${l.name} (${l.variantLabel})\n   Order it here, shipping to the buyer: ${p.route || '(no link)'}`; });
    const text = [`Paid RoamWise order ${id}: please route ${lines.length === order.lines.length ? 'it' : 'these items'} to the publisher.`, '', ...rows, '',
      'Ship to:', `${c.name || ''} · ${c.phone || ''} · ${c.email || ''}`, [s.line1, s.line2, s.city, s.state, s.pin].filter(Boolean).join(', '), '',
      'Tip: order as author copies where the publisher allows it (lower cost). Reply to the buyer with the tracking link.'].join('\n');
    try { await (deps.sendMail || sendMail)(env, { to: 'founder@roamwise.co.in', subject: `Route order ${id} to the publisher · ${lines.map((l) => l.qty + ' × ' + String(l.name).split(' · ')[0]).join(', ')}`, text }); } catch (_) { /* order stays marked; resend by hand */ }
  }

  /* A paid order Qikink could not take: tell the founder at once (one email per order), with the reason and what
   * happens next. shop-wallet.js refunds the buyer automatically if it is still stuck after 24 hours. */
  async function attention(env, ctx, id, order, note) {
    if (order && order.attentionAlerted) return;
    const c = (order && order.customer) || {};
    const text = [`Paid order ${id} could not be sent to Qikink.`, '', 'Reason: ' + note, '',
      'Items: ' + ((order && order.lines) || []).map((l) => `${l.qty} × ${l.name} (${l.variantLabel})`).join('; '),
      `Buyer: ${c.name || ''} · ${c.phone || ''} · ${c.email || ''}`, '',
      'What to do: check the Qikink dashboard (wallet balance, the SKU, the design file). Fix it and the hourly retry or your retry link sends it;',
      'if it is still stuck after 24 hours the buyer is refunded automatically and told.'].join('\n');
    try { await (deps.sendMail || sendMail)(env, { to: 'founder@roamwise.co.in', subject: `Action needed: order ${id} not sent to Qikink`, text }); } catch (_) { /* refund cron still protects the buyer */ }
    try { await patch(env, ctx, id, { attentionAlerted: true }); } catch (_) { /* best effort */ }
  }

  /* Returns { state }: submitted | queued | needs_attention | skipped. Never throws. */
  async function fulfilOrder(env, ctx, id, order) {
    try {
      if (!order || order.status !== 'paid' || order.fulfilmentState !== 'queued') return { state: 'skipped', reason: 'not_queued' };
      /* Lines fulfilled by hand (books via the publisher): email the founder once, then send only the rest to Qikink. */
      const cat = await catalogueFor(env);
      const manual = (order.lines || []).filter((l) => { const p = cat.products.find((x) => x.id === l.id); return p && p.fulfilment === 'manual'; });
      if (manual.length && !order.manualRouted) {
        await routeManual(env, id, order, manual, cat);
        await patch(env, ctx, id, { manualRouted: true, manualLines: manual.map((l) => l.id) });
      }
      if (manual.length) {
        const rest = order.lines.filter((l) => !manual.includes(l));
        if (!rest.length) { await patch(env, ctx, id, { fulfilmentState: 'manual', fulfilmentNote: 'Route to the publisher (emailed to the founder).' }); return { state: 'manual' }; }
        order = { ...order, lines: rest };
      }
      if (!qikinkConfigured(env)) return { state: 'skipped', reason: 'not_configured' };
      const cfg = await getDoc(env, ctx.accessToken, ctx.projectId, 'config/shop');
      const envName = qikinkEnvName(env);
      if (!cfg || cfg.qikinkEnabled !== true || String(cfg.qikinkEnvironment || 'sandbox').toLowerCase() !== envName) return { state: 'skipped', reason: 'disabled' };
      if (envName === 'live' && order.environment !== 'live') {
        await patch(env, ctx, id, { fulfilmentState: 'needs_attention', fulfilmentNote: 'Paid in sandbox; not sent to live Qikink.' });

        await attention(env, ctx, id, order, 'Paid in sandbox; not sent to live Qikink.');
        return { state: 'needs_attention' };
      }
      const built = buildQikinkOrder(order, skuResolver(cat));
      if (built.error === 'missing_sku') return { state: 'skipped', reason: 'missing_sku' };
      if (built.error) {
        await patch(env, ctx, id, { fulfilmentState: 'needs_attention', fulfilmentNote: 'Cannot build Qikink order: ' + built.error });

        await attention(env, ctx, id, order, 'Cannot build Qikink order: ' + built.error);
        return { state: 'needs_attention' };
      }
      const attempts = (Number(order.fulfilmentAttempts) || 0) + 1;
      await patch(env, ctx, id, { fulfilmentState: 'submitting', fulfilmentAttempts: attempts, fulfilmentAt: now().toISOString() });
      const client = createQikinkClient({ env, fetchImpl, now: () => now().getTime(), store: tokenStore(env, ctx) });
      const r = await client.createOrder(built.body);
      if (r.ok) {
        await patch(env, ctx, id, { fulfilmentState: 'submitted', qikinkOrderId: r.qikinkOrderId, qikinkEnvironment: envName, qikinkOrderNumber: built.body.order_number, fulfilmentNote: '' });
        try { await onSubmitted(env, { ...order, orderId: order.orderId || id }); } catch (_) { /* stats only */ }
        return { state: 'submitted' };
      }
      if (r.retryable && /^wallet:/.test(String(r.reason || ''))) { try { await onWalletShort(env, { ...order, orderId: order.orderId || id }, r.reason, ctx); } catch (_) { /* alert is best effort */ } }
      if (r.retryable && attempts < MAX_ATTEMPTS) {
        await patch(env, ctx, id, { fulfilmentState: 'queued', fulfilmentNote: 'Will retry: ' + r.reason });
        return { state: 'queued' };
      }
      await patch(env, ctx, id, { fulfilmentState: 'needs_attention', fulfilmentNote: (r.retryable ? 'Gave up retrying: ' : 'Qikink rejected: ') + r.reason });

      await attention(env, ctx, id, order, (r.retryable ? 'Gave up retrying: ' : 'Qikink rejected: ') + r.reason);
      return { state: 'needs_attention' };
    } catch (_) {
      return { state: 'skipped', reason: 'error' };
    }
  }

  /* Hourly cron: retry queued paid orders; park interrupted submissions for a human. */
  async function runFulfilmentCron(env, ctx) {
    const out = { submitted: 0, queued: 0, needsAttention: 0, skipped: 0 };
    const stale = await queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'fulfilmentState', 'submitting', 20);
    for (const o of stale) {
      if (now().getTime() - Date.parse(o.fulfilmentAt || 0) < STALE_SUBMIT_MS) continue;
      await patch(env, ctx, o.id, { fulfilmentState: 'needs_attention', fulfilmentNote: 'Submission was interrupted. Check the Qikink dashboard for this order number before resubmitting.' });
      out.needsAttention += 1;
    }
    const queued = await queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'fulfilmentState', 'queued', 20);
    for (const o of queued) {
      const r = await fulfilOrder(env, ctx, o.id, o);
      if (r.state === 'submitted') out.submitted += 1;
      else if (r.state === 'queued') out.queued += 1;
      else if (r.state === 'needs_attention') out.needsAttention += 1;
      else out.skipped += 1;
    }
    return out;
  }

  return { fulfilOrder, runFulfilmentCron };
}
