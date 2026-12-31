/* Shop orders and the RoamWise wallet (same rules as stays, see stay-lifecycle.js and wallet.js):
 *   paid      -> founder gets the order with a one-tap "Refund to wallet" link; the guest gets an order email.
 *   refund    -> founder link, or Qikink could not take the order for 24 hours (fulfilmentState needs_attention):
 *                the full amount goes to the guest's wallet at once, then back to the original payment by itself.
 *   wallet    -> a signed-in guest with enough credit can pay for a shop order with it.
 * Shop orders live in Firestore shopOrders/<id>; money in the wallet is whole rupees, shop totals are paise. */
import { inviteLineFor } from './referrals.js';
import { sendMail } from '../lib/mailer.js';
import { signLink, verifyLink, walletKey, emptyWallet, creditCoins, voidCoins, normPhone } from '../lib/wallet-core.js';
import { campusCoins } from '../lib/shop-discount.js';
import { creditWallet, walletLinkFor, loadWallet, saveWallet } from './wallet.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const FOUNDER = 'founder@roamwise.co.in';
const AUTO_REFUND_AFTER_MS = 24 * 3600 * 1000;
const ORDER_RE = /^RWS-[A-HJKMNP-Z2-9]{10}$/;
const rs = (paise) => 'Rs ' + (paise / 100).toLocaleString('en-IN');
const itemsText = (o) => (o.lines || []).map((l) => l.qty + ' x ' + l.name + ' (' + l.variantLabel + ')').join(', ');

/* Campus offer: free Coins for a later stay, once per buyer (refId is fixed, so a second order adds nothing). */
export const CAMPUS_COINS_REF = 'campus-kgp27';
export async function giveCampusCoins(env, id, order, nowMs) {
  const c = (order && order.customer) || {}, coins = order && order.discount && order.discount.kind === 'campus' ? campusCoins(order.lines) : 0;
  if (!coins || !c.email || !env.RW_KV) return null;
  const key = await walletKey(c.email), w = (await loadWallet(env, key)) || emptyWallet(c.email);
  const r = creditCoins(w, { refId: CAMPUS_COINS_REF, coins, note: 'Campus offer, order ' + id }, nowMs);
  if (r.duplicate) return null;
  const p = normPhone(c.phone);
  await saveWallet(env, key, p && !(r.wallet.phones || []).includes(p) ? { ...r.wallet, phones: [...(r.wallet.phones || []), p] } : r.wallet);
  return { coins, expiresAt: r.expiresAt };
}

export function createShopWallet(deps) {
  const send = (env, m) => (deps.sendMail || sendMail)(env, m);
  const patch = (env, ctx, id, v) => deps.updateDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id, { ...v, updatedAt: deps.now().toISOString() });

  /* Called right after an order becomes paid (Cashfree verified, or paid from the wallet). Never throws.
   * Founder: email + app push (deps.alertFounder) with a one-tap refund link. Buyer: a Myntra-style order confirmation
   * (what, how much, what happens next, invoice and tracking). Results are stored on the order (paidAlert, confirmMail)
   * so a delivery problem shows up in the order report instead of disappearing (5 Dec 2026: the first live order's
   * emails never arrived and nobody could tell why). */
  async function notifyPaid(env, id, order) {
    const v = {};
    try {
      const refund = env.WALLET_LINK_SECRET ? API + '/shop/decide?o=' + id + '&a=refund&t=' + await signLink(env.WALLET_LINK_SECRET, 'shop', id + ':refund', deps.now().getTime() + 14 * 24 * 3600 * 1000) : '';
      const subject = 'New order ' + id + ' · ' + rs(order.totalPaise);
      const text = [
        itemsText(order), 'Paid: ' + rs(order.totalPaise) + ' by ' + (order.method === 'wallet' ? 'wallet credit' : order.method),
        'Buyer: ' + (order.customer && order.customer.name) + ' · ' + (order.customer && order.customer.email) + ' · ' + (order.customer && order.customer.phone),
        'Ships to PIN ' + (order.ship && order.ship.pin) + '. It goes to Qikink automatically (prepaid orders auto-process there).',
        refund ? '\nRefund to the buyer\'s wallet (cancel): ' + refund : '',
        'If Qikink cannot take the order for 24 hours, the buyer is refunded to the wallet automatically.',
      ].join('\n');
      let ch = [];
      if (deps.alertFounder) ch = await deps.alertFounder(env, { subject, text, short: itemsText(order).slice(0, 170) }).catch(() => []);
      else { const r = await send(env, { to: FOUNDER, subject, text }); ch = r && r.ok !== false ? ['email'] : []; }
      v.paidAlert = ch.length ? ch.join('+') : 'failed';
    } catch (_) { v.paidAlert = 'failed'; }
    const c = order.customer || {};
    let gift = null;
    try { gift = await giveCampusCoins(env, id, order, deps.now().getTime()); if (gift) v.campusCoins = gift.coins; } catch (_) { v.campusCoins = 'failed'; }
    if (c.email) {
      try {
        const inv = deps.invoiceLink ? await deps.invoiceLink(env, id).catch(() => '') : '';
        const invite = await inviteLineFor(env, c.email);
        const wl = gift ? await walletLinkFor(env, c.email, deps.now().getTime()).catch(() => null) : null;
        const r = await send(env, { to: c.email, subject: 'Order confirmed: RoamWise ' + id, text: [
          'Namaste ' + (String(c.name || '').split(' ')[0] || 'there') + ',', '',
          'Thank you for shopping with RoamWise! We have your payment of ' + rs(order.totalPaise) + ' and your order ' + id + ' is confirmed.', '',
          'Items: ' + itemsText(order), '',
          'What happens next:', '  1. Printing: each piece is printed just for you (usually 2 to 4 working days).',
          '  2. Shipped: we email you the courier and tracking link the moment it leaves.', '  3. Delivered: usually 3 to 7 days after shipping.', '',
          'Track it any time under "My orders" at https://roamwise.co.in/shop (sign in, or use your order number and mobile).',
          gift ? 'A gift for your next trip: ' + gift.coins + ' free RoamWise Coins are in your wallet. Each Coin takes Rs 1 off a RoamWise stay, for up to 10% of the booking, till ' + new Date(gift.expiresAt).toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' }) + '.' + (wl ? ' Your wallet: ' + wl.url : '') : '',
          inv ? 'Your invoice: ' + inv : '',
          'If we cannot fulfil it, the full amount goes straight back to the way you paid. Questions? Just reply to this email.', '',
          invite, invite ? '' : null,
          '— Mohit Pandey, Founder, RoamWise'].filter((x) => x !== '' && x !== null).join('\n') });
        v.confirmMail = r && r.ok ? 'sent' : 'failed: ' + ((r && r.reason) || 'error');
      } catch (_) { v.confirmMail = 'failed: error'; }
    }
    try { const ctx = deps.context ? await deps.context(env) : null; if (ctx && !ctx.error) await patch(env, ctx, id, v); } catch (_) { /* best effort */ }
  }

  /* Full amount to the buyer's wallet. Idempotent (wallet refId = order id). */
  async function refundToWallet(env, ctx, id, order, reason) {
    if (order.status === 'refunded_to_wallet') return { ok: true, duplicate: true };
    if (order.status !== 'paid') return { ok: false, error: 'not_paid' };
    const email = order.customer && order.customer.email;
    if (!email) return { ok: false, error: 'no_email' };
    const origins = Array.isArray(order.paidFromLots) && order.paidFromLots.length
      ? order.paidFromLots.map((l) => ({ orderId: l.orderId, amount: l.amount, method: l.method || 'cashfree', source: l.source, expiresAt: l.expiresAt, paidLot: l.paidLot, paidAt: l.paidAt }))
      : [{ orderId: order.cashfreeOrderId || id, amount: Math.round(order.totalPaise / 100), method: order.method === 'upi' ? 'upi' : 'cashfree' }];
    /* Coins used on the order come back as Coins (same expiry), never as money. */
    for (const c of Array.isArray(order.coinsUsed) ? order.coinsUsed : []) if (c && c.amount > 0) origins.push({ orderId: null, amount: c.amount, method: 'bonus', source: 'bonus', expiresAt: c.expiresAt, paidLot: c.paidLot || null });
    const nowMs = deps.now().getTime();
    const r = await creditWallet(env, { email, phone: order.customer.phone, refId: id, origins, note: 'Refund: shop order ' + id }, nowMs);
    if (Number(order.campusCoins) > 0) { try { const key = await walletKey(email), w = await loadWallet(env, key); if (w) await saveWallet(env, key, voidCoins(w, CAMPUS_COINS_REF)); } catch (_) { /* the refund stands */ } }
    const shipped = order.fulfilmentState === 'submitted';
    await patch(env, ctx, id, { status: 'refunded_to_wallet', refundReason: reason, refundedAt: new Date(nowMs).toISOString(), fulfilmentState: shipped ? 'submitted' : 'cancelled' });
    if (deps.creditNote) { try { await deps.creditNote(env, ctx, id, { ...order, orderId: id, status: 'refunded_to_wallet' }); } catch (_) { /* the refund stands; the note is retried by hand */ } }
    const wl = await walletLinkFor(env, email, nowMs);
    await send(env, { to: email, subject: 'Refund on its way: ' + rs(order.totalPaise), text: [
      'We could not complete your shop order ' + id + '. Sorry about that.', rs(order.totalPaise) + ' '+'is on its way back to the way you paid. Card and UPI refunds usually show within 5 to 7 working days. Anything you paid with RoamWise credit is back in your wallet.',
      wl ? 'Your wallet: ' + wl.url : '', '— RoamWise'].join('\n') });
    if (shipped) await send(env, { to: FOUNDER, subject: 'Cancel at Qikink: ' + id, text: 'Order ' + id + ' was refunded to the buyer wallet but had already been sent to Qikink (' + (order.qikinkOrderId || '') + '). Cancel it in the Qikink dashboard if it has not shipped.' });
    return { ok: true, releaseAt: r.releaseAt };
  }

  /* GET /shop/decide?o=&a=refund&t= */
  async function handleShopDecide(request, env) {
    const u = new URL(request.url), id = u.searchParams.get('o') || '', t = u.searchParams.get('t') || '';
    const html = (title, msg) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:17px system-ui;background:#100c1c;color:#fff0dc;padding:28px;max-width:560px;margin:auto"><h1 style="color:#f8c985">' + title + '</h1><p>' + msg + '</p>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (!ORDER_RE.test(id) || u.searchParams.get('a') !== 'refund' || !(await verifyLink(env.WALLET_LINK_SECRET, 'shop', id + ':refund', t, deps.now().getTime()))) return html('Link not valid', 'This link has expired or is not valid.');
    const ctx = await deps.context(env);
    if (ctx.error) return html('Try again', 'The shop is unavailable for a moment. Try the link again shortly.');
    const order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id);
    if (!order) return html('Not found', 'No such order.');
    const r = await refundToWallet(env, ctx, id, order, 'founder_refund');
    return r.ok ? html('Refunded', rs(order.totalPaise) + ' is in the buyer\'s RoamWise wallet and they have been told.') : html('Not refunded', 'This order is ' + order.status + '.');
  }

  /* Hourly: paid orders Qikink could not take for 24 hours go to the buyer's wallet. */
  async function runShopRefundCron(env) {
    const ctx = await deps.context(env);
    if (ctx.error) return { skipped: 'backend_unavailable' };
    let rows = [];
    try { rows = await deps.queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'fulfilmentState', 'needs_attention', 100); } catch (_) { return { skipped: 'query_failed' }; }
    let refunded = 0;
    for (const row of rows) {
      const o = row.data || row, id = row.id || o.orderId;
      if (o.status !== 'paid' || deps.now().getTime() - Date.parse(o.paidAt || o.updatedAt) < AUTO_REFUND_AFTER_MS) continue;
      const r = await refundToWallet(env, ctx, id, o, 'not_fulfilled');
      if (r.ok && !r.duplicate) refunded++;
    }
    return { refunded };
  }

  return { notifyPaid, refundToWallet, handleShopDecide, runShopRefundCron };
}
