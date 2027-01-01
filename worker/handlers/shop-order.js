/* Merchandise checkout (Qikink print-on-demand shop). SEPARATE from Pro, Bhakti and stay payments:
 * it never touches entitlements, users/{uid} or roomBookings.
 *
 * Trust model
 *  - The browser sends item ids, variant ids and quantities. Prices and shipping are computed here.
 *  - Guest checkout: each order gets a random token. Only its SHA-256 hash is stored; the buyer's
 *    browser keeps the token and presents it to read the order status.
 *  - An order becomes `paid` ONLY from a Cashfree lookup that matches order id, amount and INR
 *    (reached from the status poll or the signed webhook). Direct UPI orders stay
 *    `awaiting_upi_payment` until an authorised person reconciles the bank record and sets
 *    status to `paid` in Firestore. A screenshot, UTR or app return is never proof of payment.
 *  - Paid orders are queued (fulfilmentState: 'queued') and sent to Qikink by lib/shop-fulfil.js, but only when
 *    config/shop.qikinkEnabled is true and the Qikink Worker secrets exist; an hourly cron retries failures.
 *  - Checkout is OFF unless config/shop.enabled === true (admin-written, public-read, flags only). */
import { creatorSale } from '../lib/shop-creators.js';
import { trailSale } from '../lib/shop-atelier-quests.js';
import { viaFor, referrerSale, handleReferrerReport } from '../lib/shop-referrers.js';
import { pendingClaimFor } from './referrals.js';
const REFERRAL_WELCOME_PCT = 0.10; // a referred friend's welcome price on shop orders (capped per product by maxDiscount)
import { onWalletShort, onWalletCleared, retryLinkOk, alertFounder } from '../lib/qikink-wallet-alert.js';
import { CORS, json } from '../lib/http.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { createDocIfAbsent, getDoc, queryEqualsString, updateDoc } from '../lib/firestore-rest.js';
import { createFulfilment } from '../lib/shop-fulfil.js';
import { createShopWallet } from './shop-wallet.js';
import { issueShopDoc } from '../lib/shop-invoice.js';
import { withPersonal, isPersonal, REVIEW_MS, FLAGGED_REVIEW_MS } from '../lib/shop-personal.js';
import { blanksFor } from '../lib/qikink-autosetup.js';
import { SHOP_ENGINE_BLANKS } from '../lib/shop-engine-blanks.js';
import { archive } from '../lib/records.js';
import { uploadToVault } from '../lib/drive-vault.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { lookupCode, memberDiscount, bestDiscount, countCodeUse, secretCodes, campusVia } from '../lib/shop-discount.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { ROLE_IDS } from '../../onboard/roles.mjs';
import { walletKeyFromRequest, spendWallet, loadWallet, saveWallet } from './wallet.js';
import { coinsUsable, spendCoins } from '../lib/wallet-core.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { SHOP_CATALOGUE, publicCatalogue } from '../lib/shop-catalogue.js';
import { liveProducts, mergeCatalogue } from '../lib/shop-d1-catalogue.js';
import { staffOf, withoutStaff, staffOnly, printTitles } from '../lib/shop-staff.js';
import { MEDIA_PRODUCTS } from '../lib/media-catalogue.js';
import { catalogueFor as engineCatalogue, recordShippedOrder, popularFor, heroOrdersFor } from '../lib/shop-engine.js';
import {
  ORDER_ID_RE, hex, newOrderId, priceCart, sha256Hex, timingSafeEqualHex, upiIntent,
  validateCustomer, validateShipTo,
} from '../lib/shop-core.js';

const SANDBOX_BASE = 'https://sandbox.cashfree.com';
const LIVE_BASE = 'https://api.cashfree.com';
const isLive = (env) => String(env.CASHFREE_ENV || 'sandbox').toLowerCase() === 'live';
const cfBase = (env) => (isLive(env) ? LIVE_BASE : SANDBOX_BASE);
const cfHeaders = (env, extra) => Object.assign({
  'content-type': 'application/json',
  'x-api-version': env.CASHFREE_API_VERSION || '2026-01-01',
  'x-client-id': env.CASHFREE_APP_ID,
  'x-client-secret': env.CASHFREE_SECRET_KEY,
}, extra || {});

const DEFAULT_WEBHOOK_URL = 'https://roamwise-api.founder-f53.workers.dev/shop/cashfree/webhook';
const API_BASE = 'https://roamwise-api.founder-f53.workers.dev';
const RETURN_BASE = 'https://www.roamwise.co.in/shop/';
/* An order placed on the campus page comes back to it after payment. Two fixed addresses: nothing from the request is copied in. */
export const returnBase = (body) => (body && body.page === 'campus' ? 'https://roamwise.co.in/campus/' : RETURN_BASE);

async function serviceContext(env) {
  if (!env.FIREBASE_SERVICE_ACCOUNT_JSON) return { error: json({ error: 'not_configured', message: 'Shop checkout is not configured yet.' }, 501) };
  try {
    const sa = parseServiceAccount(env);
    if (sa.project_id !== 'roamwisepro') throw new Error('wrong project');
    return { accessToken: await getServiceAccountAccessToken(env), projectId: sa.project_id };
  } catch (_) {
    return { error: json({ error: 'shop_backend_unavailable', message: 'Checkout is temporarily unavailable. No payment was taken.' }, 503) };
  }
}

/* Which payment methods may be offered right now, from config/shop plus Worker secrets. */
export function paymentMethods(cfg, env) {
  const on = !!cfg && cfg.enabled === true;
  const envMatches = !!cfg && String(cfg.environment || 'sandbox').toLowerCase() === (isLive(env) ? 'live' : 'sandbox');
  return {
    enabled: on,
    cashfree: on && cfg.cashfreeEnabled === true && envMatches && !!env.CASHFREE_APP_ID && !!env.CASHFREE_SECRET_KEY,
    upi: on && cfg.upiEnabled === true,
  };
}

const readJson = async (request) => { try { return await request.json(); } catch (_) { return null; } };
/* What the buyer sees: confirmed -> printing -> shipped -> delivered (no internal notes). */
export function stageOf(o) {
  if (!o || o.status !== 'paid') return o && o.status === 'refunded_to_wallet' ? 'refunded' : 'unpaid';
  if (o.fulfilmentState === 'delivered') return 'delivered';
  if (o.awb || /ship|dispatch|transit|out for delivery|picked/i.test(o.qikinkStatus || '')) return 'shipped';
  if (o.fulfilmentState === 'submitted' || o.fulfilmentState === 'manual') return 'printing';
  return 'confirmed';
}
const bearer = (request) => { const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || ''); return m ? m[1] : ''; };

export function createShopHandlers(overrides) {
  const deps = Object.assign({
    catalogue: SHOP_CATALOGUE, context: serviceContext,
    /* Static catalogue plus live shop-engine designs (identical to `catalogue` while the engine is off). */
    /* Code catalogue + founder-managed D1 products (shop/manage) + shop-engine designs. Prices are server-side only. */
    loadCatalogue: async (env, opts) => {
      let base = deps.catalogue;
      if (base === SHOP_CATALOGUE) base = mergeCatalogue(base, MEDIA_PRODUCTS); // books (media shop), fulfilled by hand via the publisher
      if (base === SHOP_CATALOGUE && env && env.DB) { try { base = mergeCatalogue(base, await liveProducts(env)); } catch (_) { /* keep books */ } }
      /* the team-only range (lib/shop-staff.js) is in the catalogue only for an active team member's cart, or for
       * fulfilment / order lookups of orders already placed (includeRetired) */
      const all = await engineCatalogue(env, base, opts);
      const cat = opts && (opts.staff === true || opts.includeRetired) ? all : withoutStaff(all);
      /* personalised one-offs (lib/shop-personal.js) are added only for the cart / order that holds them */
      if (opts && opts.items && opts.items.some((l) => l && isPersonal(l.id))) { try { return await withPersonal(env, cat, opts.items, await deps.personalBlanks(env), { staff: opts.staff === true, includeRetired: !!opts.includeRetired, ...(opts.owner ? { owner: opts.owner } : {}) }); } catch (_) { return cat; } }
      return cat;
    },
    personalBlanks: (env) => blanksFor(env, SHOP_ENGINE_BLANKS),
    recordShipped: (env, order) => recordShippedOrder(env, order),
    walletShort: (env, order, reason, ctx) => onWalletShort(env, order, reason, { ctx }),
    founderAlert: (env, m, ctx) => alertFounder(env, m, { ctx, sendMail: deps.sendMail }),
    archive: (...a) => archive(...a), vault: (env, meta, html) => uploadToVault(env, meta, html),
    popular: (env) => popularFor(env), heroOrders: (env) => heroOrdersFor(env), getDoc, createDocIfAbsent, updateDoc, queryEqualsString,
    qikinkFetch: (...a) => fetch(...a),
    fetchImpl: (...a) => fetch(...a),
    now: () => new Date(),
    randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)),
    verifyIdToken: (t, env) => verifyFirebaseIdToken(t, 'roamwisepro'),
  }, overrides || {});

  /* Code / member / bulk price, best one wins, capped per product (lib/shop-discount.js). */
  async function discounted(env, ctx, body, priced, cat) {
    const who = body.customer && typeof body.customer === 'object' ? { phone: body.customer.phone, email: body.customer.email } : { phone: body.phone, email: body.email };
    const code = body.code ? await lookupCode(env, body.code, { randomBytes: deps.randomBytes, sendMail: deps.sendMail, now: deps.now }, who) : null;
    if (code && code.error) return { error: code.error, message: code.message };
    const member = body.idToken ? await memberDiscount(body.idToken, {
      verifyIdToken: (t) => deps.verifyIdToken(t, env),
      getUser: (uid) => deps.getDoc(env, ctx.accessToken, ctx.projectId, 'users/' + uid),
      getApp: (id) => deps.getDoc(env, ctx.accessToken, ctx.projectId, 'onboarding/' + id),
      roles: ROLE_IDS,
    }) : null;
    /* family / couple / squad sets: 3+ personalised pieces in one order (still capped per product at the profit floor) */
    const pz = (body.items || []).filter((l) => l && isPersonal(l.id)).reduce((n, l) => n + (Number(l.qty) || 0), 0);
    const combo = pz >= 3 ? { pct: 0.10, kind: 'combo', label: 'Family / squad set price' } : null;
    /* referred friend (pending claim, signed in with that email): welcome price, still capped per product at the profit floor */
    const friend = body.idToken ? await referralWelcome(env, body.idToken) : null;
    const best = bestDiscount(priced, cat, body.items, [code, member, combo, friend]);
    return body.useCoins ? withCoins(env, body, best, cat) : best;
  }

  /* { staff: true, idToken } -> the active team member, or null (lib/shop-staff.js). */
  async function staffFor(env, ctx, body) {
    if (!body || body.staff !== true) return null;
    return staffOf(body.idToken, {
      verifyIdToken: (t) => deps.verifyIdToken(t, env),
      getStaff: (uid) => deps.getDoc(env, ctx.accessToken, ctx.projectId, 'staff/' + uid),
      getAdmin: (uid) => deps.getDoc(env, ctx.accessToken, ctx.projectId, 'admins/' + uid),
      /* team portal (interns, employees): the newest row for this verified email */
      getMember: (email) => (deps.teamMember ? deps.teamMember(env, email)
        : env.DB ? env.DB.prepare('SELECT name, kind, track, role_title, status FROM team_members WHERE lower(email) = ? ORDER BY updated_at DESC LIMIT 1').bind(email).first() : null),
    });
  }
  const NOT_STAFF = { error: 'not_staff', message: 'Team merch is only for signed-in RoamWise team members.' };
  /* idToken -> active team member or null, for routes outside this file (team tees in lib/shop-personal.js). */
  async function staffFromToken(env, idToken) {
    const ctx = await deps.context(env);
    if (ctx.error) return null;
    return staffFor(env, ctx, { staff: true, idToken });
  }

  async function referralWelcome(env, idToken) {
    try {
      const t = await deps.verifyIdToken(String(idToken).slice(0, 4096), env);
      if (!t || !t.email || t.email_verified !== true) return null;
      const claim = await (deps.pendingReferral || pendingClaimFor)(env, t.email);
      return claim ? { pct: REFERRAL_WELCOME_PCT, kind: 'referral', label: "Friend's welcome price" } : null;
    } catch (_) { return null; }
  }

  /* RoamWise Coins (free reward credit) as a discount on Cashfree orders: at most 10% of the order (wallet-core
   * COIN_CAP_PCT) AND never past what each product's profit floor still allows after the other discount. Spent only
   * when the payment is confirmed (verifyAndMarkPaid); returned as Coins on refund. Not for direct UPI (no hook). */
  async function withCoins(env, body, priced, cat) {
    if (body.method && body.method !== 'cashfree') return priced;
    let key = null;
    try { key = await walletKeyFromRequest(new Request('https://x/', { headers: body.idToken ? { authorization: 'Bearer ' + String(body.idToken).slice(0, 4096) } : {} }), env, String(body.wallet || ''), deps.now().getTime(), { verifyIdToken: deps.verifyIdToken }); } catch (_) { key = null; }
    if (!key) return { ...priced, coinsNote: 'Open your wallet link or sign in to use Coins.' };
    const w = await loadWallet(env, key);
    const lines = priced.lines;
    const room = lines.reduce((s, l) => { const p = cat.products.find((x) => x.id === l.id); return s + Math.max(0, Math.floor(l.linePaise * (Number(p && p.maxDiscount) || 0) / 100) * 100 - (l.discountPaise || 0)); }, 0);
    const coins = Math.min(w ? coinsUsable(w, Math.floor((priced.totalPaise - priced.shippingPaise) / 100), deps.now().getTime()) : 0, Math.floor(room / 100));
    if (!(coins > 0)) return { ...priced, coinsNote: w ? 'No Coins to use on this order.' : 'No Coins in this wallet yet.' };
    return { ...priced, coinsPaise: coins * 100, coinWalletKey: key, totalPaise: priced.totalPaise - coins * 100 };
  }

  const fulfil = createFulfilment({
    getDoc: (...a) => deps.getDoc(...a), updateDoc: (...a) => deps.updateDoc(...a), queryEqualsString: (...a) => deps.queryEqualsString(...a),
    fetchImpl: (...a) => deps.qikinkFetch(...a), now: () => deps.now(), catalogue: deps.catalogue,
    catalogueFor: (env, order) => deps.loadCatalogue(env, { includeRetired: true, ...(order && order.lines ? { items: order.lines } : {}) }),
    onReview: (env, ctx, id, order) => personalReview(env, ctx, id, order),
    onSubmitted: async (env, order) => { await onWalletCleared(env, order.orderId); return deps.recordShipped(env, order); },
    onWalletShort: (env, order, reason, ctx) => deps.walletShort(env, order, reason, ctx),
    alertFounder: (env, m, ctx) => deps.founderAlert(env, m, ctx), sendMail: deps.sendMail,
  });

  const shopWallet = createShopWallet({
    getDoc: (...a) => deps.getDoc(...a), updateDoc: (...a) => deps.updateDoc(...a), queryEqualsString: (...a) => deps.queryEqualsString(...a),
    context: (...a) => deps.context(...a), now: () => deps.now(), sendMail: deps.sendMail,
    alertFounder: async (env, m) => { const ctx = await deps.context(env).catch(() => null); return deps.founderAlert(env, m, ctx && !ctx.error ? ctx : undefined); },
    invoiceLink: (env, id, order) => invoiceLink(env, id, order),
    creditNote: (env, ctx, id, order) => issueShopDoc(env, ctx, id, order, 'credit', docDeps),
  });

  /* Invoices and credit notes (lib/shop-invoice.js): issued once, stored in R2 + the Drive vault. */
  const docDeps = { getDoc: (...a) => deps.getDoc(...a), updateDoc: (...a) => deps.updateDoc(...a), createDocIfAbsent: (...a) => deps.createDocIfAbsent(...a),
    archive: (...a) => deps.archive(...a), vault: (...a) => deps.vault(...a), now: () => deps.now() };
  const INVOICE_TTL_MS = 3 * 365 * 24 * 3600 * 1000;
  async function invoiceUrlFor(env, id, kind = 'invoice') {
    if (!env.WALLET_LINK_SECRET) return '';
    const t = await signLink(env.WALLET_LINK_SECRET, 'shopdoc', id + ':' + kind, deps.now().getTime() + INVOICE_TTL_MS);
    return 'https://roamwise.co.in/shop/invoice.html?o=' + id + '&k=' + kind + '&t=' + encodeURIComponent(t); // our domain; the page fetches the document
  }
  async function invoiceLink(env, id, order) {
    const ctx = await deps.context(env);
    if (ctx.error) return '';
    const r = await issueShopDoc(env, ctx, id, { ...order, orderId: id, status: 'paid' }, 'invoice', docDeps);
    return r ? invoiceUrlFor(env, id) : '';
  }

  /* GET /shop/invoice?o=&k=invoice|credit&t=<signed>: the buyer's invoice / credit note (link from the email and My orders). */
  async function handleShopInvoice(request, env) {
    const u = new URL(request.url), id = String(u.searchParams.get('o') || ''), kind = u.searchParams.get('k') === 'credit' ? 'credit' : 'invoice';
    const page = (title, msg, status = 200) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:16px system-ui;padding:28px;max-width:560px;margin:auto"><h1>' + title + '</h1><p>' + msg + '</p>', { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': 'https://roamwise.co.in' } });
    if (!ORDER_ID_RE.test(id) || !(await verifyLink(env.WALLET_LINK_SECRET, 'shopdoc', id + ':' + kind, u.searchParams.get('t') || '', deps.now().getTime()))) return page('Link not valid', 'This invoice link has expired. Open My orders at roamwise.co.in/shop for a fresh one.', 403);
    const ctx = await deps.context(env);
    if (ctx.error) return page('Try again', 'Invoices are unavailable for a moment.', 503);
    const order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id).catch(() => null);
    if (!order) return page('Not found', 'No such order.', 404);
    let key = kind === 'credit' ? order.creditNoteKey : order.invoiceKey;
    if (!key && kind === 'invoice' && order.status === 'paid') key = ((await issueShopDoc(env, ctx, id, { ...order, orderId: id }, 'invoice', docDeps)) || {}).key;
    const obj = key && env.RECORDS ? await env.RECORDS.get(key).catch(() => null) : null;
    if (!obj) return page('Not ready yet', 'Your ' + (kind === 'credit' ? 'credit note' : 'invoice') + ' is being prepared. Please try again in a few minutes.', 404);
    return new Response(await obj.text(), { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'private, no-store', 'x-robots-tag': 'noindex', 'access-control-allow-origin': 'https://roamwise.co.in' } });
  }

  async function loadMethods(env, ctx) {
    let cfg;
    try { cfg = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'config/shop'); }
    catch (_) { return { error: json({ error: 'shop_config_unavailable', message: 'Checkout is temporarily unavailable. No payment was taken.' }, 503) }; }
    const methods = paymentMethods(cfg, env);
    if (!methods.enabled) return { error: json({ error: 'checkout_disabled', message: 'Online checkout is not open yet. Please order on WhatsApp.' }, 503) };
    return { cfg, methods };
  }

  async function cfGetOrder(env, cashfreeOrderId) {
    const res = await deps.fetchImpl(`${cfBase(env)}/pg/orders/${encodeURIComponent(cashfreeOrderId)}`, { headers: cfHeaders(env) });
    return { res, data: await res.json().catch(() => ({})) };
  }

  /* Looks the order up at Cashfree and marks it paid only if id, amount and currency all match. */
  async function verifyAndMarkPaid(env, ctx, id, order) {
    let got;
    try { got = await cfGetOrder(env, order.cashfreeOrderId); }
    catch (_) { return { state: 'unverified' }; }
    if (!got.res.ok) return { state: 'unverified' };
    const d = got.data;
    const amountMatches = Math.round(Number(d.order_amount) * 100) === order.totalPaise;
    if (d.order_id !== order.cashfreeOrderId || d.order_currency !== 'INR' || !amountMatches) {
      try { await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { integrityFlag: true, updatedAt: deps.now().toISOString() }); } catch (_) { /* best effort */ }
      return { state: 'integrity_failed' };
    }
    if (d.order_status !== 'PAID') return { state: String(d.order_status || 'UNKNOWN') };
    const at = deps.now().toISOString();
    await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, {
      status: 'paid', paidAt: at, updatedAt: at, paymentProvider: 'cashfree', cashfreeStatus: 'PAID', fulfilmentState: 'queued',
    });
    if (order.coinsPaise && order.coinWalletKey && !order.coinsUsed) { // spend the Coins now that the money is in
      try {
        const w = await loadWallet(env, order.coinWalletKey);
        const r = w ? spendCoins(w, order.coinsPaise / 100, id, deps.now().getTime()) : { total: 0, used: [] };
        if (r.total) await saveWallet(env, order.coinWalletKey, r.wallet);
        await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { coinsUsed: r.used, ...(r.total * 100 < order.coinsPaise ? { coinsShortPaise: order.coinsPaise - r.total * 100 } : {}) });
        order = { ...order, coinsUsed: r.used };
      } catch (_) { /* the discount stays within the profit floor either way */ }
    }
    if (order.discount && order.discount.code) await countCodeUse(env, order.discount.code, order.customer); // codes count once paid, per person
    if (order.discount && order.discount.code) await creatorSale(env, { ...order, id }); // Creator Circle: tallied for the monthly credit
    await trailSale(env, { ...order, id }); // Atelier trails: a walker's own spend and friends' orders on their code (never throws)
    if (order.via) await referrerSale(env, { ...order, id }, { now: deps.now, alertFounder: (e, m) => deps.founderAlert(e, m) }); // referral link (never throws)
    await shopWallet.notifyPaid(env, id, { ...order, status: 'paid', paidAt: at });
    /* Never throws; when Qikink is off or fails the order simply stays queued for the hourly retry. */
    await fulfil.fulfilOrder(env, ctx, id, { ...order, status: 'paid', fulfilmentState: 'queued' });
    return { state: 'paid' };
  }

  /* GET /shop/catalogue: public, no prices from the client are ever trusted. `checkoutOpen` lets the page
   * show the order form only when config/shop and the Worker secrets can actually take an order. */
  async function handleShopCatalogue(request, env) {
    let checkoutOpen = false;
    try {
      const ctx = await deps.context(env);
      if (!ctx.error) {
        const m = paymentMethods(await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'config/shop'), env);
        checkoutOpen = m.cashfree || m.upi;
      }
    } catch (_) { checkoutOpen = false; }
    const [popular, heroOrders, catalogue] = await Promise.all([deps.popular(env).catch(() => []), deps.heroOrders(env).catch(() => []), deps.loadCatalogue(env)]);
    const liveIds = new Set(catalogue.products.map(p => p.id));
    return new Response(JSON.stringify({ ...publicCatalogue(catalogue), popular: popular.filter(id => liveIds.has(id)), heroOrders: heroOrders.filter(id => liveIds.has(id)), checkoutOpen }), {
      status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60', ...CORS },
    });
  }

  /* POST /shop/staff/catalogue {idToken}: the team-only range for an active team member (lib/shop-staff.js).
   * Never cached by a CDN; anyone else gets 403 and no product data. */
  async function handleShopStaffCatalogue(request, env) {
    const nostore = (o, status) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
    const body = await readJson(request);
    if (!body || typeof body.idToken !== 'string' || !body.idToken) return nostore({ error: 'sign_in', message: 'Sign in with your RoamWise team account.' }, 401);
    const ctx = await deps.context(env);
    if (ctx.error) return ctx.error;
    const staff = await staffFor(env, ctx, { ...body, staff: true });
    if (!staff) return nostore(NOT_STAFF, 403);
    let checkoutOpen = false;
    try { const m = paymentMethods(await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'config/shop'), env); checkoutOpen = m.cashfree || m.upi; } catch (_) { checkoutOpen = false; }
    /* "Order again": the buyer's own team tees, by the ids their device remembers (at most 6, checked against staffUid) */
    const mine = (Array.isArray(body.mine) ? body.mine : []).filter(isPersonal).slice(0, 6).map((id) => ({ id }));
    const cat = staffOnly(await deps.loadCatalogue(env, mine.length ? { staff: true, items: mine, owner: staff.uid } : { staff: true }));
    return nostore({ ...publicCatalogue(cat), checkoutOpen, staff: { firstName: staff.firstName, role: staff.role, kind: staff.kind || '', titles: printTitles(staff) } }, 200);
  }

  /* POST /shop/quote {items, pin}: price + delivery for a PIN, and which methods are open. */
  async function handleShopQuote(request, env) {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const ctx = await deps.context(env);
    if (ctx.error) return ctx.error;
    const state = await loadMethods(env, ctx);
    if (state.error) return state.error;
    const staff = await staffFor(env, ctx, body);
    if (body.staff === true && !staff) return json(NOT_STAFF, 403);
    const cat = await deps.loadCatalogue(env, { items: body.items, staff: !!staff });
    const base = priceCart(body.items, body.pin, cat);
    if (base.error) return json({ error: base.error, message: base.message }, 422);
    const priced = await discounted(env, ctx, body, base, cat);
    if (priced.error) return json({ ok: true, currency: 'INR', ...base, discountPaise: 0, codeError: priced.message, methods: { cashfree: state.methods.cashfree, upi: state.methods.upi } });
    const { code: _c, coinWalletKey: _k, ...out } = priced;
    return json({ ok: true, currency: 'INR', ...out, methods: { cashfree: state.methods.cashfree, upi: state.methods.upi } });
  }

  /* POST /shop/order {items, customer, ship, method}: writes the order, then starts payment. */
  async function handleShopOrder(request, env) {
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    const ctx = await deps.context(env);
    if (ctx.error) return ctx.error;
    const state = await loadMethods(env, ctx);
    if (state.error) return state.error;
    const method = body.method === 'upi' ? 'upi' : body.method === 'cashfree' ? 'cashfree' : body.method === 'wallet' ? 'wallet' : null;
    if (!method || (method !== 'wallet' && !state.methods[method])) return json({ error: 'method_unavailable', message: 'That payment method is not available right now.' }, 409);
    const walletKey = method === 'wallet' ? await walletKeyFromRequest(request, env, String(body.wallet || '')) : null;
    if (method === 'wallet' && !walletKey) return json({ error: 'wallet_sign_in', message: 'Open your wallet link again to pay with credit.' }, 401);
    const customer = validateCustomer(body.customer);
    if (customer.error) return json({ error: customer.error, message: customer.message }, 422);
    const ship = validateShipTo(body.ship);
    if (ship.error) return json({ error: ship.error, message: ship.message }, 422);
    const staff = await staffFor(env, ctx, body);
    if (body.staff === true && !staff) return json(NOT_STAFF, 403);
    const cat = await deps.loadCatalogue(env, { items: body.items, staff: !!staff });
    const base = priceCart(body.items, ship.value.pin, cat);
    if (base.error) return json({ error: base.error, message: base.message }, 422);
    const priced = await discounted(env, ctx, body, base, cat);
    if (priced.error) return json({ error: priced.error, message: priced.message }, 422);

    if(Object.prototype.hasOwnProperty.call(body,'expectedAmountPaise')&&(!Number.isSafeInteger(body.expectedAmountPaise)||body.expectedAmountPaise!==priced.totalPaise))return json({error:'quote_changed',message:'Price changed. Review a fresh quote before paying.'},409);
    let uid = null; /* signed-in buyers see every order under "My orders" on any device */
    if (body.idToken && typeof body.idToken === 'string' && body.idToken.length <= 4096) {
      try { const t = await deps.verifyIdToken(body.idToken, env); uid = t && (t.uid || t.user_id || t.sub) || null; } catch (_) { uid = null; }
    }
    const id = newOrderId(deps.randomBytes(10));
    const token = hex(deps.randomBytes(24));
    const at = deps.now().toISOString();
    const via = staff ? '' : (await viaFor(env, body.via)) || (await viaFor(env, campusVia(priced.code))); // a campus-code order with no sales link counts for the campus partner
    const order = {
      orderId: id, status: method === 'upi' ? 'awaiting_upi_payment' : 'awaiting_payment', method, currency: 'INR',
      lines: priced.lines.map((l) => { const p = cat.products.find((x) => x.id === l.id) || {}; return { ...l, ...(typeof p.gstRate === 'number' ? { gstRate: p.gstRate } : {}), ...(/^https:\/\/\S+$/.test(p.image || '') ? { image: p.image } : {}), ...(p.pzFlag ? { pzFlag: p.pzFlag } : {}) }; }),
      subtotalPaise: priced.subtotalPaise, shippingPaise: priced.shippingPaise, totalPaise: priced.totalPaise,
      ...(priced.discountPaise ? { discountPaise: priced.discountPaise, discount: { ...priced.discount, ...(priced.code ? { code: priced.code } : {}) } } : {}),
      ...(priced.coinsPaise ? { coinsPaise: priced.coinsPaise, coinWalletKey: priced.coinWalletKey } : {}),
      customer: customer.value, ship: ship.value, tokenHash: await sha256Hex(token),
      environment: isLive(env) ? 'live' : 'sandbox', fulfilmentState: 'not_started', createdAt: at, updatedAt: at, ...(uid ? { uid } : {}),
      ...(via ? { via } : {}), // shop referral link: tags the sale, never changes the price (team orders are never commissioned)
      ...(staff ? { staffUid: staff.uid } : {}),
    };
    let created;
    try { created = await deps.createDocIfAbsent(env, ctx.accessToken, ctx.projectId, 'shopOrders', id, order); }
    catch (_) { return json({ error: 'order_not_saved', message: 'Could not save your order. No payment was taken.' }, 503); }
    if (!created) return json({ error: 'order_not_saved', message: 'Please try again. No payment was taken.' }, 503);

    const summary = { orderId: id, token, method, status: order.status, subtotalPaise: priced.subtotalPaise, shippingPaise: priced.shippingPaise, ...(priced.discountPaise ? { discountPaise: priced.discountPaise } : {}), ...(priced.coinsPaise ? { coinsPaise: priced.coinsPaise } : {}), totalPaise: priced.totalPaise };
    if (method === 'upi') return json({ ...summary, upi: upiIntent(id, priced.totalPaise) });
    if (method === 'wallet') {
      /* The order exists first, so credit is only spent on a saved order. Wallet credit is whole rupees. */
      let used;
      try {
        if (priced.totalPaise % 100) throw new Error('paise');
        used = await spendWallet(env, walletKey, priced.totalPaise / 100, id, Date.now(), 'shop');
      } catch (_) {
        try { await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { status: 'payment_setup_failed', updatedAt: deps.now().toISOString() }); } catch (__) { /* best effort */ }
        return json({ error: 'wallet_low', message: 'Your wallet credit is not enough for this order. No credit was used.' }, 409);
      }
      const paidAt = deps.now().toISOString();
      const paid = { ...order, status: 'paid', paidAt, paymentProvider: 'wallet', paidFromLots: used, fulfilmentState: 'queued' };
      await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { status: 'paid', paidAt, updatedAt: paidAt, paymentProvider: 'wallet', paidFromLots: used, fulfilmentState: 'queued' });
      if (order.discount && order.discount.code) await countCodeUse(env, order.discount.code, order.customer);
      if (order.discount && order.discount.code) await creatorSale(env, { ...order, id });
      await trailSale(env, { ...order, id });
      if (order.via) await referrerSale(env, { ...order, id }, { now: deps.now, alertFounder: (e, m) => deps.founderAlert(e, m) });
      await shopWallet.notifyPaid(env, id, paid);
      await fulfil.fulfilOrder(env, ctx, id, paid);
      return json({ ...summary, status: 'paid' });
    }

    const notifyUrl = String(env.SHOP_WEBHOOK_URL || DEFAULT_WEBHOOK_URL);
    const cfBody = {
      order_id: id, order_amount: priced.totalPaise / 100, order_currency: 'INR',
      customer_details: { /* one stable id per mobile (5 Dec 2026): lets Cashfree offer the buyer's saved cards / UPI on repeat orders; we never see or store them */
        customer_id: 'rw_' + (await sha256Hex(String(customer.value.phone).replace(/\D/g, '').slice(-10))).slice(0, 24), customer_name: customer.value.name.slice(0, 100), customer_phone: customer.value.phone, ...(customer.value.email ? { customer_email: customer.value.email } : {}) },
      order_meta: { return_url: `${returnBase(body)}?order_id=${encodeURIComponent(id)}`, ...(/^https:\/\//.test(notifyUrl) ? { notify_url: notifyUrl } : {}) },
      order_note: `RoamWise shop ${id}`,
    };
    let res; let data;
    try {
      res = await deps.fetchImpl(`${cfBase(env)}/pg/orders`, { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify(cfBody) });
      data = await res.json().catch(() => ({}));
    } catch (_) { res = null; data = {}; }
    if (!res || !res.ok || !data.payment_session_id) {
      try { await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { status: 'payment_setup_failed', updatedAt: deps.now().toISOString() }); } catch (_) { /* best effort */ }
      return json({ error: 'cashfree_order_failed', message: 'Could not start the payment. No money was taken. Please try again or pay by UPI.' }, 502);
    }
    try { await deps.updateDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${id}`, { cashfreeOrderId: data.order_id || id, updatedAt: deps.now().toISOString() }); }
    catch (_) { return json({ error: 'order_not_saved', message: 'Could not record the payment. Please do not pay; contact support.' }, 503); }
    return json({ ...summary, payment_session_id: data.payment_session_id, environment: isLive(env) ? 'production' : 'sandbox' });
  }

  /* What a buyer may see about an order (no address, phone or internal notes). */
  function publicView(orderId, order, status) {
    const imgOk = (u) => /^https:\/\/[^\s"'<>]+$/.test(String(u || ''));
    return {
      orderId, status: status || order.status, method: order.method, subtotalPaise: order.subtotalPaise, shippingPaise: order.shippingPaise, totalPaise: order.totalPaise,
      ...(order.discountPaise ? { discountPaise: order.discountPaise } : {}), ...(order.coinsPaise ? { coinsPaise: order.coinsPaise } : {}),
      items: (order.lines || []).map((l) => ({ id: l.id, name: l.name, variant: l.variantLabel, qty: l.qty, unitPaise: l.unitPaise, ...(imgOk(l.image) ? { image: l.image } : {}) })), createdAt: order.createdAt,
      ...(order.paidAt ? { paidAt: order.paidAt } : {}), stage: stageOf({ ...order, status: status || order.status }),
      ...(order.fulfilmentAt && (order.fulfilmentState === 'submitted' || order.fulfilmentState === 'delivered') ? { printingAt: order.fulfilmentAt } : {}),
      ...(order.shippedAt ? { shippedAt: order.shippedAt } : {}), ...(order.deliveredAt ? { deliveredAt: order.deliveredAt } : {}), ...(order.refundedAt ? { refundedAt: order.refundedAt } : {}),
      ...(order.awb ? { awb: order.awb } : {}), ...(order.courier ? { courier: order.courier } : {}), ...(order.trackingUrl ? { trackingUrl: order.trackingUrl } : {}),
      ...(order.ship && order.ship.city ? { shipTo: [order.ship.city, order.ship.pin].filter(Boolean).join(' ') } : {}),
    };
  }
  /* publicView + product photos for orders placed before lines carried their image, and signed invoice links. */
  async function fullView(env, orderId, order, status) {
    const v = publicView(orderId, order, status);
    if (v.items.some((i) => !i.image)) {
      try {
        const cat = await deps.loadCatalogue(env, { includeRetired: true });
        v.items = v.items.map((i) => { if (i.image) return i; const p = cat.products.find((x) => x.id === i.id); return p && /^https:\/\/\S+$/.test(p.image || '') ? { ...i, image: p.image } : i; });
      } catch (_) { /* photos are a nicety */ }
    }
    try {
      if (order.status === 'paid' || order.invoiceNo) v.invoiceUrl = await invoiceUrlFor(env, orderId, 'invoice');
      if (order.creditNoteNo) v.creditNoteUrl = await invoiceUrlFor(env, orderId, 'credit');
    } catch (_) { /* links are a nicety */ }
    return v;
  }
  const digits = (v) => String(v || '').replace(/\D/g, '').slice(-10);

  /* POST /shop/orders/mine: { idToken } -> every order placed while signed in; or { orderId, phone } -> that order
   * (the order number plus the mobile it was placed with, like any courier lookup). 20 lookups an hour per IP. */
  async function handleShopMyOrders(request, env) {
    if (request.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);
    const body = await readJson(request);
    if (!body) return json({ error: 'invalid_json' }, 400);
    if (env.RW_KV) {
      const ip = request.headers.get('cf-connecting-ip') || 'x';
      const k = 'shoplookup:' + ip + ':' + Math.floor(deps.now().getTime() / 3600000);
      const n = Number(await env.RW_KV.get(k)) || 0;
      if (n >= 20) return json({ error: 'rate_limited', message: 'Too many lookups. Please try again in an hour.' }, 429);
      await env.RW_KV.put(k, String(n + 1), { expirationTtl: 3700 });
    }
    const ctx = await deps.context(env);
    if (ctx.error) return ctx.error;
    if (body.idToken) {
      let uid = null, email = '';
      try {
        const t = await deps.verifyIdToken(String(body.idToken).slice(0, 4096), env);
        uid = t && (t.uid || t.user_id || t.sub);
        if (t && t.email && t.email_verified !== false) email = String(t.email);
      } catch (_) { uid = null; }
      if (!uid) return json({ error: 'sign_in', message: 'Please sign in again.' }, 401);
      /* orders placed while signed in, plus guest orders placed with this account's verified email */
      const seen = new Map();
      for (const o of await deps.queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'uid', uid, 50)) seen.set(o.orderId || o.id, o);
      for (const e of email ? [...new Set([email, email.toLowerCase()])] : []) {
        try { for (const o of await deps.queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'customer.email', e, 50)) seen.set(o.orderId || o.id, o); } catch (_) { /* uid list still stands */ }
      }
      const list = [...seen.values()];
      const orders = (await Promise.all(list.filter((o) => o.status !== 'payment_setup_failed').map((o) => fullView(env, o.orderId || o.id, o))))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return json({ orders });
    }
    const orderId = String(body.orderId || '').trim().toUpperCase();
    if (!ORDER_ID_RE.test(orderId) || digits(body.phone).length !== 10) return json({ error: 'invalid', message: 'Enter the order number (RWS-…) and the mobile number used for it.' }, 422);
    let order;
    try { order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${orderId}`); } catch (_) { return json({ error: 'status_unavailable' }, 503); }
    if (!order || digits(order.customer && order.customer.phone) !== digits(body.phone)) return json({ error: 'not_found', message: 'No order matches that number and mobile.' }, 404);
    return json({ orders: [await fullView(env, orderId, order)] });
  }

  /* GET /shop/order/:id/status, Authorization: Bearer <order token>. */
  async function handleShopStatus(request, env, orderId) {
    if (!ORDER_ID_RE.test(String(orderId))) return json({ error: 'not_found' }, 404);
    const token = bearer(request);
    if (!token) return json({ error: 'unauthorized' }, 401);
    const ctx = await deps.context(env);
    if (ctx.error) return ctx.error;
    let order;
    try { order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${orderId}`); }
    catch (_) { return json({ error: 'status_unavailable' }, 503); }
    if (!order || !timingSafeEqualHex(await sha256Hex(token), order.tokenHash || '')) return json({ error: 'not_found' }, 404);
    let status = order.status;
    if (status === 'awaiting_payment' && order.method === 'cashfree' && order.cashfreeOrderId && env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY) {
      const r = await verifyAndMarkPaid(env, ctx, orderId, order);
      if (r.state === 'paid') status = 'paid';
      if (r.state === 'integrity_failed') return json({ error: 'payment_integrity_failed', message: 'We could not match this payment to your order. Please contact support with your order ID.' }, 409);
    }
    return json(await fullView(env, orderId, status === 'paid' && order.status !== 'paid' ? { ...order, status: 'paid' } : order, status));
  }

  /* POST /shop/cashfree/webhook: signature-checked, then the order is re-verified with Cashfree. */
  async function handleShopWebhook(request, env) {
    if (request.method !== 'POST') return Response.json({ ok: false, reason: 'method_not_allowed' }, { status: 405 });
    const secret = env.CASHFREE_SECRET_KEY;
    if (typeof secret !== 'string' || secret.length < 16 || !env.CASHFREE_APP_ID) return Response.json({ ok: false, reason: 'webhook_not_configured' }, { status: 503 });
    let raw;
    try { raw = new Uint8Array(await request.arrayBuffer()); } catch (_) { return Response.json({ ok: false, reason: 'invalid_body' }, { status: 400 }); }
    if (raw.length === 0 || raw.length > 65536) return Response.json({ ok: false, reason: 'invalid_body' }, { status: 400 });
    let valid = false;
    try { valid = await verifyCashfreeWorkerWebhook({ rawBody: raw, headers: request.headers, secret, now: () => deps.now().getTime() }); }
    catch (_) { return Response.json({ ok: false, reason: 'verification_unavailable' }, { status: 503 }); }
    if (!valid) return Response.json({ ok: false, reason: 'invalid_signature' }, { status: 401 });
    let event;
    try { event = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)); } catch (_) { return Response.json({ ok: false, reason: 'invalid_json' }, { status: 400 }); }
    const orderId = event && event.data && event.data.order && event.data.order.order_id;
    if (!event || event.type !== 'PAYMENT_SUCCESS_WEBHOOK' || typeof orderId !== 'string' || !ORDER_ID_RE.test(orderId)) {
      return Response.json({ ok: true, ignored: 'not_a_shop_payment' });
    }
    const ctx = await deps.context(env);
    if (ctx.error) return Response.json({ ok: false, reason: 'backend_unavailable' }, { status: 503 });
    let order;
    try { order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, `shopOrders/${orderId}`); }
    catch (_) { return Response.json({ ok: false, reason: 'backend_unavailable' }, { status: 503 }); }
    if (!order) return Response.json({ ok: true, ignored: 'unknown_order' });
    if (order.status === 'paid') return Response.json({ ok: true, duplicate: true });
    if (order.method !== 'cashfree' || !order.cashfreeOrderId) return Response.json({ ok: true, ignored: 'not_a_cashfree_order' });
    let result;
    try { result = await verifyAndMarkPaid(env, ctx, orderId, order); }
    catch (_) { return Response.json({ ok: false, reason: 'backend_unavailable' }, { status: 503 }); }
    if (result.state === 'unverified') return Response.json({ ok: false, reason: 'verification_unavailable' }, { status: 503 });
    if (result.state === 'integrity_failed') return Response.json({ ok: false, reason: 'payment_integrity_failed' }, { status: 409 });
    return Response.json({ ok: true, state: result.state });
  }

  /* Hourly cron entry (worker.js): retry queued paid orders. No-op without the service account. */
  async function runShopFulfilmentCron(env) {
    const ctx = await deps.context(env);
    if (ctx.error) return { skipped: 'backend_unavailable' };
    /* Safety net (5 Dec 2026): a Cashfree payment whose webhook never arrived and whose buyer closed the tab
     * before the return page checked it. Ask Cashfree about every recent unpaid card/UPI order. */
    let reconciled = 0;
    try {
      if (env.CASHFREE_APP_ID && env.CASHFREE_SECRET_KEY) {
        const waiting = await deps.queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'status', 'awaiting_payment', 30);
        for (const o of waiting) {
          const age = deps.now().getTime() - Date.parse(o.createdAt || 0);
          if (o.method !== 'cashfree' || !o.cashfreeOrderId || age < 3 * 60 * 1000 || age > 7 * 24 * 3600 * 1000) continue;
          const r = await verifyAndMarkPaid(env, ctx, o.orderId || o.id, o);
          if (r.state === 'paid') reconciled += 1;
        }
      }
    } catch (_) { /* next hour */ }
    try { await secretCodes(env, { sendMail: deps.sendMail }); } catch (_) { /* makes the codes / sends the founder's codes email once */ }
    try { // personalised orders whose review window has passed
      for (const o of await deps.queryEqualsString(env, ctx.accessToken, ctx.projectId, 'shopOrders', 'fulfilmentState', 'review', 20)) {
        if (Date.parse(o.reviewUntil || 0) > deps.now().getTime()) continue;
        if ((o.lines || []).some((l) => l.pzFlag)) await shopWallet.refundToWallet(env, ctx, o.orderId || o.id, o, 'personal_flagged_no_answer'); // flagged: never printed unasked
        else await releasePersonal(env, ctx, o.orderId || o.id, o);
      }
    } catch (_) { /* next hour */ }
    const fulfilment = await fulfil.runFulfilmentCron(env, ctx);
    let tracking = {};
    try { tracking = await fulfil.trackSubmitted(env, ctx); } catch (_) { /* next hour */ }
    return { reconciled, ...fulfilment, tracking };
  }

  /* Personalised orders: the founder sees the buyer's design before printing (email + app push, one-tap links).
   * No answer within REVIEW_MS: the hourly cron sends it to Qikink anyway. */
  async function personalReview(env, ctx, id, order) {
    const now = deps.now().getTime(), exp = now + 14 * 24 * 3600 * 1000;
    const link = async (a) => env.WALLET_LINK_SECRET ? API_BASE + '/shop/personal/decide?o=' + id + '&a=' + a + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'shoppz', id + ':' + a, exp)) : '';
    const designs = (order.lines || []).filter((l) => isPersonal(l.id)).map((l) => l.qty + ' × ' + l.name + ' (' + l.variantLabel + '): ' + (l.image || '') + (l.pzFlag ? '\n   ⚠ AI check: possible ' + l.pzFlag.replace(/_/g, ' ') + '. It will NOT print unless you approve.' : ''));
    const flagged = (order.lines || []).some((l) => l.pzFlag);
    try {
      await deps.founderAlert(env, { subject: (flagged ? '⚠ Flagged: ' : '') + 'Check personalised order ' + id + ' before printing', short: flagged ? 'Flagged design: approve or it is refunded in 48 hours.' : 'Personalised design to check. Prints automatically in 2 hours.',
        text: ['A buyer made their own design. Please look before it prints:', '', ...designs, '', 'Print now: ' + await link('approve'), 'Refund (do not print): ' + await link('refund'), '',
          flagged ? 'Flagged: with no answer within 48 hours the buyer is refunded automatically.' : 'With no answer it goes to Qikink automatically ' + Math.round(REVIEW_MS / 3600000) + ' hours after payment.'].join('\n') }, ctx);
    } catch (_) { /* the timer still releases it */ }
  }
  async function releasePersonal(env, ctx, id, order) {
    await deps.updateDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id, { personalApproved: true, fulfilmentState: 'queued', updatedAt: deps.now().toISOString() });
    return fulfil.fulfilOrder(env, ctx, id, { ...order, personalApproved: true, fulfilmentState: 'queued' });
  }
  /* GET /shop/personal/decide?o=&a=approve|refund&t= */
  async function handleShopPersonalDecide(request, env) {
    const u = new URL(request.url), id = String(u.searchParams.get('o') || ''), a = u.searchParams.get('a') === 'refund' ? 'refund' : 'approve';
    const page = (title, msg) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:17px system-ui;background:#100c1c;color:#fff0dc;padding:28px;max-width:560px;margin:auto"><h1>' + title + '</h1><p>' + msg + '</p>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (!ORDER_ID_RE.test(id) || !(await verifyLink(env.WALLET_LINK_SECRET, 'shoppz', id + ':' + a, u.searchParams.get('t') || '', deps.now().getTime()))) return page('Link not valid', 'This link has expired.');
    const ctx = await deps.context(env);
    if (ctx.error) return page('Try again', 'The shop is busy. Try the link again shortly.');
    const order = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id).catch(() => null);
    if (!order) return page('Not found', 'No such order.');
    if (a === 'refund') { const r = await shopWallet.refundToWallet(env, ctx, id, order, 'founder_refused_personal'); return page(r.ok ? 'Refunded' : 'Not refunded', r.ok ? 'The buyer gets the full amount back and has been told.' : 'This order is ' + order.status + '.'); }
    if (order.fulfilmentState !== 'review') return page('Already on its way', 'This order is ' + (order.fulfilmentState || order.status) + '.');
    const r = await releasePersonal(env, ctx, id, order);
    return page(r.state === 'submitted' ? 'Sent to print' : 'Approved', r.state === 'submitted' ? 'Sent to Qikink for printing.' : 'Approved; it goes to Qikink with the next hourly run.');
  }

  /* GET /shop/qikink/retry?t=<signed> — the "send now" link in the wallet alert: retries waiting orders at once. */
  async function handleShopQikinkRetry(request, env) {
    const t = new URL(request.url).searchParams.get('t') || '';
    const page = (title, msg) => new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:16px system-ui;background:#0b0a14;color:#f2eef7;padding:28px;max-width:560px;margin:auto"><h1 style="color:#e8ba6c">' + title + '</h1><p>' + msg + '</p>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
    if (!(await retryLinkOk(env, t, deps.now().getTime()))) return page('Link expired', 'This link is no longer valid. Waiting orders are still retried every hour.');
    if (env.RW_KV) { if (await env.RW_KV.get('qkwallet:retryLock')) return page('Already sending', 'Orders were sent a moment ago. Check again in two minutes.'); await env.RW_KV.put('qkwallet:retryLock', '1', { expirationTtl: 120 }); }
    const r = await runShopFulfilmentCron(env);
    if (r.skipped) return page('Try again shortly', 'The shop backend is busy. Waiting orders are still retried every hour.');
    return page(r.submitted ? 'Sent to Qikink' : 'Nothing sent yet', r.submitted ? r.submitted + ' order(s) sent to Qikink. ' + (r.queued ? r.queued + ' still waiting (wallet may still be low).' : 'All caught up.') : (r.queued ? r.queued + ' order(s) still waiting. If you just topped up, give Qikink a minute and tap the link again.' : 'No orders are waiting.'));
  }

  /* GET /shop/referrers/report?r=&t=&m= : founder's signed monthly report for a shop referral link (lib/shop-referrers.js).
   * Reads each tagged order's live status, so an order refunded after the sale drops out. */
  async function handleShopReferrerReport(request, env) {
    const ctx = await deps.context(env).catch(() => null);
    const status = async (id) => {
      if (!ctx || ctx.error) return null;
      const o = await deps.getDoc(env, ctx.accessToken, ctx.projectId, 'shopOrders/' + id).catch(() => null);
      return o ? o.status : null;
    };
    return handleReferrerReport(request, env, { now: deps.now, status });
  }

  return { staffFromToken, handleShopCatalogue, handleShopStaffCatalogue, handleShopQuote, handleShopOrder, handleShopStatus, handleShopWebhook, runShopFulfilmentCron, handleShopQikinkRetry, handleShopMyOrders, handleShopInvoice, handleShopPersonalDecide, handleShopReferrerReport,
    handleShopDecide: shopWallet.handleShopDecide, runShopRefundCron: shopWallet.runShopRefundCron };
}

const defaults = createShopHandlers();
export const handleShopCatalogue = defaults.handleShopCatalogue;
export const handleShopStaffCatalogue = defaults.handleShopStaffCatalogue;
export const handleShopQuote = defaults.handleShopQuote;
export const handleShopOrder = defaults.handleShopOrder;
export const handleShopStatus = defaults.handleShopStatus;
export const handleShopWebhook = defaults.handleShopWebhook;
export const runShopFulfilmentCron = defaults.runShopFulfilmentCron;
export const handleShopQikinkRetry = defaults.handleShopQikinkRetry;
export const handleShopInvoice = defaults.handleShopInvoice;
export const handleShopPersonalDecide = defaults.handleShopPersonalDecide;
export const handleShopReferrerReport = defaults.handleShopReferrerReport;
export const handleShopDecide = defaults.handleShopDecide;
export const runShopRefundCron = defaults.runShopRefundCron;
