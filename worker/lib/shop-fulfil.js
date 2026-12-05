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
  /* Founder alert on every channel we have: email + a push on the RoamWise admin app (qikink-wallet-alert.js alertFounder).
   * Returns the channels that took it, e.g. ['email', 'push']. Without the injected alert: email only. */
  const alertFounder = deps.alertFounder || (async (env, m) => {
    const r = await (deps.sendMail || sendMail)(env, { to: 'founder@roamwise.co.in', subject: m.subject, text: m.text });
    return r && r.ok !== false ? ['email'] : [];
  });
  const rs = (p) => '₹' + Math.round((Number(p) || 0) / 100).toLocaleString('en-IN');
  const itemsOf = (o) => ((o && o.lines) || []).map((l) => `${l.qty} × ${l.name} (${l.variantLabel})`).join('; ');

  /* 5 Dec 2026 (first live order): nobody was told a paid order had gone to Qikink. Now, once per order:
   * the founder gets email + app push, and the buyer gets an order confirmation (Myntra-style: what, how much,
   * what happens next, where to track). Results are stored on the order (newOrderAlert / confirmMail). */
  async function announce(env, ctx, id, order) {
    const v = {};
    if (!order.newOrderAlerted) {
      let ch = [];
      try {
        ch = await alertFounder(env, {
          subject: `New order ${id} · ${rs(order.totalPaise)} · sent to Qikink`,
          short: `${rs(order.totalPaise)} · ${itemsOf(order)}`.slice(0, 180),
          text: [`Paid order ${id} (${rs(order.totalPaise)}) has been sent to Qikink for printing.`, '', 'Items: ' + itemsOf(order), '',
            'Prepaid store orders are processed automatically at Qikink (Settings → Updates → "Automatically process prepaid',
            'Store orders"). If it still lands "On Hold" you get another alert within the hour. The buyer gets the tracking',
            'link by email as soon as it ships.'].join('\n'),
        }, ctx);
      } catch (_) { /* best effort */ }
      Object.assign(v, { newOrderAlerted: true, newOrderAlert: ch.length ? ch.join('+') : 'failed' });
    }
    const c = order.customer || {};
    if (!order.confirmEmailed && c.email) {
      let r = null;
      try {
        r = await (deps.sendMail || sendMail)(env, { to: c.email, subject: `Order confirmed: RoamWise ${id}`, text: [
          `Namaste ${String(c.name || '').split(' ')[0] || 'there'},`, '',
          `Thank you for shopping with RoamWise. We have your payment of ${rs(order.totalPaise)} and your order ${id} is confirmed.`, '',
          'Items: ' + itemsOf(order), '',
          'What happens next:', '  1. Printing: each piece is printed to order (usually 2–4 working days).',
          '  2. Shipped: we email you the courier and tracking link the moment it leaves.', '  3. Delivered: usually 3–7 days after shipping.', '',
          'Track it any time under "My orders" at https://roamwise.co.in/shop (sign in, or use your order number and mobile).',
          'Questions? Just reply to this email.', '', '— Mohit Pandey, Founder, RoamWise'].join('\n') });
      } catch (_) { /* best effort */ }
      Object.assign(v, { confirmEmailed: !!(r && r.ok), confirmMail: r && r.ok ? 'sent' : 'failed: ' + (r && r.reason) });
    }
    if (Object.keys(v).length) { try { await patch(env, ctx, id, v); } catch (_) { /* best effort */ } }
  }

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
        await announce(env, ctx, id, order);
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

  /* After Qikink takes an order: follow it hourly (5 Dec 2026, first live order sat "On Hold" unseen).
   *  - On Hold for 20+ minutes: one email to the founder (usually the Qikink wallet, sometimes a design check).
   *  - Shipped with an AWB: the buyer gets the tracking details once.
   *  - Delivered: stop following. Cancelled at Qikink: needs attention (the refund cron protects the buyer). */
  const SHIPPED = /ship|dispatch|transit|out for delivery|picked/i, DELIVERED = /deliver(ed)?$/i, HELD = /hold/i, CANCELLED = /cancel|reject|rto/i;
  const mail = (env, m) => (deps.sendMail || sendMail)(env, m);
  async function trackSubmitted(env, ctx) {
    const out = { tracked: 0, held: 0, shipped: 0, delivered: 0 };
    if (!qikinkConfigured(env)) return out;
    const list = await queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'fulfilmentState', 'submitted', 20);
    if (!list.length) return out;
    const client = createQikinkClient({ env, fetchImpl, now: () => now().getTime(), store: tokenStore(env, ctx) });
    for (const o of list) {
      if (!o.qikinkOrderId) continue;
      const t = await client.getOrder(o.qikinkOrderId);
      if (!t.ok) continue;
      out.tracked += 1;
      const id = o.orderId || o.id;
      const v = { qikinkStatus: t.status, qikinkCheckedAt: now().toISOString(), ...(t.awb ? { awb: t.awb } : {}), ...(t.courier ? { courier: t.courier } : {}), ...(t.trackingUrl ? { trackingUrl: t.trackingUrl } : {}) };
      if (t.costRs && !o.qikinkCostRs) {
        /* Margin watch: GST on the goods + about Rs 64 courier, against what we keep after GST and the gateway fee */
        const landed = Math.round(t.costRs * 1.12 + 64), net = Math.round((o.totalPaise || 0) / 100 / 1.05 * (1 - 0.0236));
        Object.assign(v, { qikinkCostRs: t.costRs, landedCostRs: landed, netRs: net, profitRs: net - landed });
        if (net - landed < 0.1 * net && !o.marginAlerted) {
          v.marginAlerted = true;
          await alertFounder(env, { subject: `Thin margin on order ${id}: ₹${net - landed}`, short: `Profit ≈ ₹${net - landed} on ${rs(o.totalPaise)}. Check COST in shop-engine-core.js.`, text: [
            `Order ${id}: Qikink goods ₹${t.costRs} (≈ ₹${landed} with GST and courier); we keep ≈ ₹${net} after GST and the gateway fee.`,
            'Profit ≈ ₹' + (net - landed) + '. Check the product cost in worker/lib/shop-engine-core.js (COST) so prices and discount caps follow.',
          ].join('\n') }, ctx);
        }
      }
      const age = now().getTime() - Date.parse(o.fulfilmentAt || o.paidAt || 0);
      if (HELD.test(t.status) && !o.holdAlerted && age > 20 * 60 * 1000) {
        out.held += 1;
        const ch = await alertFounder(env, { subject: `Order ${id} is On Hold at Qikink`, short: 'Open Qikink → Orders → On Hold and move it to Live (check the wallet).', text: [
          `Paid order ${id} (Qikink order ${o.qikinkOrderId}) is "${t.status}" at Qikink, so it is not being printed yet.`, '',
          'Items: ' + (o.lines || []).map((l) => `${l.qty} × ${l.name} (${l.variantLabel})`).join('; '),
          'Customer paid: ₹' + Math.round((o.totalPaise || 0) / 100), '',
          'What to do: open dashboard.qikink.com → Orders → On Hold. The usual reason is the wallet balance: top it up and',
          'confirm the order there. If it is a design or address check, fix it there. We check again every hour and',
          'email the buyer the tracking link as soon as it ships.',
        ].join('\n') }, ctx).catch(() => []);
        Object.assign(v, { holdAlerted: true, holdAlertMail: ch.length ? 'sent: ' + ch.join('+') : 'failed' });
      }
      if ((SHIPPED.test(t.status) || t.awb) && !o.trackingEmailed && o.customer && o.customer.email) {
        out.shipped += 1;
        const link = t.trackingUrl || (t.awb ? 'https://www.shiprocket.in/shipment-tracking/?awb=' + encodeURIComponent(t.awb) : '');
        const r = await mail(env, { to: o.customer.email, subject: `Your RoamWise order ${id} has shipped`, text: [
          'Good news: your order is on its way!', '',
          'Items: ' + (o.lines || []).map((l) => `${l.qty} × ${l.name} (${l.variantLabel})`).join('; '),
          ...(t.courier ? ['Courier: ' + t.courier] : []), ...(t.awb ? ['AWB / tracking number: ' + t.awb] : []), ...(link ? ['Track it: ' + link] : []),
          '', 'You can also see it under "My orders" on roamwise.co.in/shop on the device you ordered from.', '', '— Mohit Pandey, Founder, RoamWise',
        ].join('\n') });
        Object.assign(v, { trackingEmailed: !!(r && r.ok), trackingMail: r && r.ok ? 'sent' : 'failed: ' + (r && r.reason) });
      }
      if (DELIVERED.test(t.status)) { v.fulfilmentState = 'delivered'; out.delivered += 1; }
      else if (CANCELLED.test(t.status)) { v.fulfilmentState = 'needs_attention'; v.fulfilmentNote = 'Qikink status: ' + t.status; await attention(env, ctx, id, o, 'Qikink status: ' + t.status); }
      try { await patch(env, ctx, id, v); } catch (_) { /* next hour */ }
    }
    return out;
  }

  return { fulfilOrder, runFulfilmentCron, trackSubmitted };
}
