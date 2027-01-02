/* ============================================================================
   worker/handlers/cinema.js — paid films on our own Cloudflare storage (rules: lib/cinema-core.js, guide: lauhmukut/LAUNCH.md)
   ============================================================================
   GET  /cinema/catalogue                      public: title, packs, price now and later, what is ready
   POST /cinema/order        {pack,name,phone,gift}  signed in → Cashfree payment session. The order belongs to that account; a gift gives its buyer a code.
   GET  /cinema/order/<id>/status              signed in, own order only; re-checks with Cashfree
   GET  /cinema/me                             signed in: what this account can open and until when
   POST /cinema/session      {asset}           opens the player on this screen; any other screen of the account stops
   POST /cinema/beat         {asset,sid}       is this still the active screen, and is access still valid?
   GET  /cinema/hls/<asset>/...?t=<signed>     playlists and ENCRYPTED segments; useless without the keys
   GET  /cinema/key/<asset>/<variant>/<n>?sid= the unlocking key: needs the buyer's own sign-in, valid access, active screen
   GET  /cinema/notes                          prompts text stamped with the buyer's email
   GET  /cinema/reviews                        public: published reviews, count and average
   POST /cinema/review       {stars,text,media} signed in, buyers of the film only; one per account (sending again replaces it)
   PUT  /cinema/review/media                   signed in, buyers only: one raw photo (5 MB) or clip (80 MB); returns its key for the review
   GET  /cinema/review/media/<file>[?t=]       a review's photo or clip: public once the review is approved, else an admin's signed link
   POST /cinema/chat/ticket                    signed in, ticket holders: a signed seat for the premiere chat; GET /cinema/chat?seat= opens the WebSocket
   /cinema/admin/pass, /find, /order           admins: codes, group codes, finding a buyer, refunds (handlers/cinema-desk.js)
   GET|POST /cinema/admin/reviews              admins: every review; {id,status} publishes or hides one (page: /admin/cinema/)
   POST /cinema/redeem       {code,name}       signed in: a group pass code (cinemaPasses/<CODE>) gives the film once per account, up to the code's cap
   POST /cinema/call         {times,topic}     signed in, holders of the private-call pack; one request per paid order
   POST /cinema/cashfree/webhook               signature-checked, then re-verified with Cashfree
   GET  /cinema/live                           public: people watching and chatting now, tickets booked (shown from config/cinema.showFrom, 10 if not set)
   /cinema/screen/* and /cinema/admin/screening  big-screen shows (handlers/cinema-screening.js)
   cron (every 5 minutes): payments whose message was lost, thank-you emails that could not go out, and premiere reminders (lib/cinema-mail.js)
   Off unless config/cinema.enabled === true. Never touches Pro, shop, stay or music orders.
   Storage: MEDIA cinema/<asset>/manifest.json + <variant>/<n>.ts; RECORDS cinema-keys/<asset>.txt, cinema-notes/lauh-mukut.md.
   Honest limit: a skilled buyer can still copy what their own browser plays, and any screen can be filmed.
   ========================================================================= */
import { CORS, json } from '../lib/http.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { countEquals, createDocIfAbsent, deleteDocument, getDoc, queryEqualsString, updateDoc } from '../lib/firestore-rest.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { hex, normalisePhone } from '../lib/music-core.js';
import { CHAT, abusive, chatWindow } from '../lib/cinema-chat.js';
import { STAGES, mailFor, nextStage, phase } from '../lib/cinema-mail.js';
import { sendMail } from '../lib/mailer.js';
import { createDesk } from './cinema-desk.js';
import { createScreenings } from './cinema-screening.js';
import { sniffImage, sniffVideo } from './partner-media.js';
import {
  ASSETS, CALL_MONTHLY_MAX, CINEMA_ORDER_RE, ENQUIRY_EMAIL, FEST_ENDS_MS, KEY_EVERY, PACKS, PREMIERE_AT, TITLE, PHOTO_KEYS, PHOTO_PROMPT, PREORDER_REFUND_DAYS, FINISH_MS, START_DAYS, filmTicket, lastFilmEnd, REVIEW_KEY_RE, REVIEW_PROMPT, REVIEW_MEDIA, accessFrom, aiJson, assetById, buyerPhone, callRequest, everBought, limitedSold,
  masterPlaylist, newCinemaOrderId, packById, passCode, passUsable, pricePaise, reviewCheck, reviewMedia, reviewName, reviewSummary, segmentKey, sellable, stampNotes, validManifest, variantPlaylist,
} from '../lib/cinema-core.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const PAGE = 'https://roamwise.co.in/lauhmukut/';
const LINK_MS = 6 * 3600000;
const MEDIA_TYPE = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp4: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm' };
/* R2 needs to know the length of a stream; Node (tests) has no FixedLengthStream, so a plain pass-through stands in there. */
const FixedLength = typeof FixedLengthStream === 'function' ? FixedLengthStream : class { constructor() { return new TransformStream(); } };
const isLive = (env) => String(env.CASHFREE_ENV || 'sandbox').toLowerCase() === 'live';
const cfUrl = (env, p) => (isLive(env) ? 'https://api.cashfree.com' : 'https://sandbox.cashfree.com') + p;
const cfHeaders = (env, extra) => ({ 'content-type': 'application/json', 'x-api-version': env.CASHFREE_API_VERSION || '2026-01-01', 'x-client-id': env.CASHFREE_APP_ID, 'x-client-secret': env.CASHFREE_SECRET_KEY, ...extra });
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const fail = (status, error, message) => json({ error, message }, status);
const PRIVATE = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff', ...CORS };

export function createCinemaHandler(overrides) {
  const deps = {
    context: async (env) => { const sa = parseServiceAccount(env); return { t: await getServiceAccountAccessToken(env), p: sa.project_id }; },
    verify: (token, env) => verifyFirebaseIdToken(token, parseServiceAccount(env).project_id),
    getDoc, createDocIfAbsent, updateDoc, queryEqualsString, deleteDocument, countEquals, sendMail, webhookOk: verifyCashfreeWorkerWebhook,
    fetchImpl: (...a) => fetch(...a), now: () => Date.now(), randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)), ...overrides,
  };
  /* Small per-isolate cache: manifests and key seeds change only when a film is replaced. */
  const memo = new Map();
  async function cached(key, load, ms = 300000, fresh) {
    const hit = memo.get(key), now = deps.now();
    if (!fresh && hit && hit.until > now) return hit.v;
    const v = await load();
    if (v) memo.set(key, { v, until: now + (ms || 20000) });
    return v;
  }
  const text = async (bucket, key) => { const o = bucket ? await bucket.get(key) : null; return o ? o.text() : ''; };
  const manifest = (env, id) => cached('m:' + id, async () => {
    try { const m = JSON.parse(await text(env.MEDIA, 'cinema/' + id + '/manifest.json')); return validManifest(m) ? m : null; } catch (_) { return null; }
  });
  const seed = (env, id) => cached('s:' + id, async () => { const s = (await text(env.RECORDS, 'cinema-keys/' + id + '.txt')).trim(); return /^[0-9a-f]{64}$/.test(s) ? s : ''; });
  const notes = (env) => text(env.RECORDS, 'cinema-notes/' + TITLE.id + '.md');
  async function ready(env, id) {
    try { const k = ASSETS[id].kind; return k === 'call' ? true : k === 'notes' ? !!(await notes(env)) : !!(await manifest(env, id)) && !!(await seed(env, id)); } catch (_) { return false; }
  }
  async function readiness(env) { const o = {}; await Promise.all(Object.keys(ASSETS).map(async (id) => { o[id] = await ready(env, id); })); return o; }

  /* config/cinema changes rarely and every viewer needs it, so each server copy reads it at most every 20 seconds. Money is never taken on a stale "open": order() reads it fresh. */
  const config = async (env, ctx, fresh) => { const c = await cached('config', async () => ({ v: await deps.getDoc(env, ctx.t, ctx.p, 'config/cinema') }), fresh ? 0 : 20000, fresh); return c.v || {}; };
  async function isOpen(env, ctx, fresh) {
    const c = await config(env, ctx, fresh);
    return !!c && c.enabled === true && String(c.environment || 'sandbox').toLowerCase() === (isLive(env) ? 'live' : 'sandbox')
      && !!env.CASHFREE_APP_ID && !!env.CASHFREE_SECRET_KEY && !!env.WALLET_LINK_SECRET;
  }
  async function viewer(request, env) {
    const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
    if (!m) return null;
    try { const c = await deps.verify(m[1], env); return c && c.uid ? { uid: c.uid, email: clean(c.email, 160) } : null; } catch (_) { return null; }
  }
  const ordersOf = (env, ctx, uid) => deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'uid', uid, 300);
  const screenPath = (uid) => 'cinemaScreens/' + encodeURIComponent(uid);
  const body = async (request) => { try { return JSON.parse((await request.text()).slice(0, 2000)) || {}; } catch (_) { return {}; } };

  async function settle(env, ctx, id, order) {
    let res, d;
    try { res = await deps.fetchImpl(cfUrl(env, '/pg/orders/' + encodeURIComponent(order.cashfreeOrderId || id)), { headers: cfHeaders(env) }); d = await res.json(); } catch (_) { return 'unverified'; }
    if (!res.ok) return 'unverified';
    if (d.order_id !== (order.cashfreeOrderId || id) || d.order_currency !== 'INR' || Math.round(Number(d.order_amount) * 100) !== order.totalPaise) {
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { integrityFlag: true, attention: 'amount' }).catch(() => {});
      return 'integrity_failed';
    }
    if (d.order_status !== 'PAID') return 'awaiting_payment';
    const at = new Date(deps.now()).toISOString(), giftCode = order.gift ? await makeGift(env, ctx, id, order) : '';
    /* Paid for the same ticket twice (two phones, two windows): say so at the desk, so the second payment goes back. */
    const twin = !order.gift && order.uid && (await ordersOf(env, ctx, order.uid)).some((o) => o.orderId !== id && o.status === 'paid' && !o.gift && !o.passCode && o.pack === order.pack && !o.startedAt);
    const paid = { status: 'paid', paidAt: at, updatedAt: at, sold: true, ...(giftCode ? { giftCode } : {}), ...(twin ? { attention: 'paid_twice' } : {}), ...(order.preorder && !order.gift ? { remind: 'day' } : {}) };
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, paid);
    later(env, mailOnce(env, ctx, { ...order, orderId: id, ...paid }, 'thanks'));
    return 'paid';
  }

  /* A payment can still arrive after its window closed or the set-up seemed to fail, so these three are never treated as final. */
  const OPEN = ['awaiting_payment', 'expired', 'payment_setup_failed'];
  /* The gift code is worked out from the order, so two payment messages at once still make one code. */
  async function makeGift(env, ctx, id, order) {
    const abc = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', h = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('gift|' + id + '|' + env.WALLET_LINK_SECRET))), code = 'LG' + Array.from(h.slice(0, 11), (x) => abc[x % abc.length]).join(''), now = deps.now();
    await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPasses', code, { active: true, kind: 'gift', code, pack: order.pack, max: 1, used: 0, label: clean('Gift from ' + String(order.name).split(' ')[0], 60), fromOrder: id, expiresAt: new Date(now + 180 * 86400000).toISOString(), createdBy: 'gift', createdAt: new Date(now).toISOString() });
    return code;
  }
  /* Payments nobody came back to check: ask Cashfree once the 45-minute window has closed, then file them as expired. */
  async function sweep(env, ctx) {
    const list = (await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'status', 'awaiting_payment', 100)).filter((o) => deps.now() - Date.parse(o.createdAt) > 50 * 60000).slice(0, 25);
    for (const o of list) { const r = await settle(env, ctx, o.orderId, o).catch(() => 'unverified'); if (r !== 'paid' && (r !== 'unverified' || deps.now() - Date.parse(o.createdAt) > 72 * 3600000)) await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + o.orderId, { status: 'expired' }); }
  }

  /* ---- Emails about a ticket. The note in cinemaMail/<who>-<which> is written first, so the same email can never go twice, whoever asks for it. ---- */
  const later = (env, p) => { const q = p.catch(() => {}); if (env.__wait) env.__wait(q); else return q; };
  async function mailOnce(env, ctx, o, kind, again) {
    if (!o.email) return 'none';
    const id = (kind === 'thanks' || kind === 'refund' ? o.orderId : (await mediaPrefix(o.uid)).slice(15, 39)) + '-' + kind, at = new Date(deps.now()).toISOString();
    if (!again && !(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaMail', id, { kind, orderId: o.orderId, state: 'sending', at }))) return 'done';
    const m = mailFor(kind, o, await opens(env, ctx)), r = await deps.sendMail(env, { to: o.email, ...m });
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaMail/' + id, { state: r.ok ? 'sent' : 'retry', why: r.ok ? '' : String(r.reason || ''), tries: (again || 0) + 1, at });
    return r.ok ? 'sent' : 'retry';
  }
  const PER_RUN = 40;
  async function cron(env) {
    const ctx = await deps.context(env), c = await config(env, ctx, true);
    await sweep(env, ctx).catch(() => {});
    if (c.enabled !== true) return { off: true };
    const out = { sent: 0, retry: 0 }, tally = (x) => { if (x === 'sent') out.sent++; if (x === 'retry') out.retry++; return x; };
    /* Emails the provider refused earlier: three more tries, and none at all once today's limit is reached. */
    for (const m of (await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaMail', 'state', 'retry', 20))) {
      if ((m.tries || 1) >= 4) { await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaMail/' + m.id, { state: 'failed' }); continue; }
      const o = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + m.orderId); if (!o || (o.status !== 'paid' && m.kind !== 'refund')) { await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaMail/' + m.id, { state: 'void' }); continue; }
      if (tally(await mailOnce(env, ctx, o, m.kind, m.tries || 1)) === 'retry') return out;
    }
    const at = await opens(env, ctx), which = phase(at, deps.now(), !!(await manifest(env, TITLE.id)));
    if (!which) return out;
    for (const st of STAGES[which]) {
      for (const o of await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'remind', st, PER_RUN)) {
        if (out.sent + out.retry >= PER_RUN) return out;
        await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + o.orderId, { remind: nextStage[which] });
        /* No "it is open" email to someone who is already watching, and none for a refunded ticket. */
        if (o.status !== 'paid' || (which === 'now' && o.startedAt)) continue;
        tally(await mailOnce(env, ctx, o, which));
      }
    }
    return out;
  }

  /* ---- Live numbers. Real counts only; small ones are left out rather than dressed up. ---- */
  const counterObj = (env) => env.CINEMA_CHAT.get(env.CINEMA_CHAT.idFromName('counter'));
  const seen = (env, uid) => { if (env.CINEMA_CHAT && env.CINEMA_CHAT.get) return later(env, mediaPrefix(uid).then((p) => counterObj(env).fetch('https://chat/seen?id=' + p.slice(15, 39)))); };
  const numbers = (env, ctx) => cached('numbers', async () => {
    const n = { watching: 0, chatting: 0, tickets: 0, first: 0 };
    try { if (env.CINEMA_CHAT && env.CINEMA_CHAT.get) Object.assign(n, await (await counterObj(env).fetch('https://chat/live')).json()); } catch (_) { /* shown as nothing */ }
    Object.assign(n, await cached('tickets', async () => { const [tickets, first] = await Promise.all([{}, { preorder: true }].map((x) => deps.countEquals(env, ctx.t, ctx.p, 'cinemaOrders', { sold: true, status: 'paid', ...x }))); return { tickets, first }; }, 60000).catch(() => ({})));
    return n;
  }, 10000);
  async function live(env) {
    const ctx = await deps.context(env), n = await numbers(env, ctx), from = Math.max(1, Number((await config(env, ctx)).showFrom) || 10);
    return new Response(JSON.stringify(Object.fromEntries(Object.entries(n).filter(([, v]) => v >= from))), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=10', ...CORS } });
  }

  /* Someone paid, then lost the page or the signal, and the payment message from Cashfree never reached us: ask Cashfree again about their newest open orders. */
  async function recheck(env, ctx, orders) {
    const open = orders.filter((o) => OPEN.includes(o.status) && deps.now() - Date.parse(o.createdAt) < 72 * 3600000).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 3);
    for (const o of open) if (await settle(env, ctx, o.orderId, o) === 'paid') { Object.assign(o, await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + o.orderId)); o.status = 'paid'; o.paidAt = new Date(deps.now()).toISOString(); }
    return orders;
  }
  /* The premiere time in ms: config/cinema.premiereAt if set, else PREMIERE_AT. The film cannot play before it; tickets bought earlier start then. */
  async function scheduled(env, ctx) {
    let c = {}; try { c = await config(env, ctx); } catch (_) { /* default */ }
    const t = Date.parse(c.premiereAt || ''); return Number.isFinite(t) ? t : Date.parse(PREMIERE_AT);
  }
  async function opens(env, ctx) {
    const at = await scheduled(env, ctx), now = deps.now();
    if (now < at) return at;
    /* Safety net: if the film is not uploaded when the clock reaches zero, nothing opens and no ticket starts running. If it arrives up to 14 days late, the 48 hours start then. */
    if (!(await manifest(env, TITLE.id))) return now + 3600000;
    const up = await cached('uploaded', async () => { const o = env.MEDIA.head ? await env.MEDIA.head('cinema/' + TITLE.id + '/manifest.json') : null; return { ms: o && o.uploaded ? new Date(o.uploaded).getTime() : 0 }; });
    return up.ms > at && up.ms < at + PREORDER_REFUND_DAYS * 86400000 ? up.ms : at;
  }
  async function catalogue(env) {
    /* The busiest public call on premiere night: one copy is kept for 15 seconds per server copy. */
    const body = await cached('catalogue', () => catalogueBody(env), 15000);
    return new Response(body, { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=30', ...CORS } });
  }
  async function catalogueBody(env) {
    let open = false, at = Date.parse(PREMIERE_AT), plan = at, c = {};
    try { const ctx = await deps.context(env); open = await isOpen(env, ctx); plan = await scheduled(env, ctx); at = await opens(env, ctx); c = await config(env, ctx); } catch (_) { /* closed */ }
    const now = deps.now(), have = await readiness(env), premiereAt = new Date(plan).toISOString(), preorders = c.preorders === true;
    const packs = Object.entries(PACKS).map(([id, p]) => ({ id, label: p.label, pricePaise: pricePaise(p, now, plan), launchPaise: pricePaise(p, now), festPaise: p.festPaise, prePaise: p.prePaise || p.festPaise, laterPaise: p.laterPaise, limited: !!p.limited, ready: p.assets.every((a) => have[a]), sellable: sellable(p, have, now, plan, preorders),
      items: p.assets.map((a) => ({ id: a, kind: ASSETS[a].kind, label: ASSETS[a].label, hours: ASSETS[a].hours })) }));
    return JSON.stringify({ title: TITLE, open, premiereAt, preorder: now < plan, late: now >= plan && now < at, refundDays: PREORDER_REFUND_DAYS, startDays: START_DAYS, international: c.international === true, chat: chatWindow(plan, now, c.chat), chatFrom: new Date(plan - CHAT.opensBeforeMs).toISOString(), enquiries: ENQUIRY_EMAIL, festEndsAt: now <= FEST_ENDS_MS ? new Date(FEST_ENDS_MS).toISOString() : null, packs });
  }

  async function order(request, env, ctx, who) {
    const b = await body(request), pack = packById(b.pack), gift = b.gift === true, name = clean(b.name, 80), phone = buyerPhone(b.phone, normalisePhone);
    if (!pack) return fail(422, 'unknown_pack', 'Choose one of the packs.');
    if (gift && pack.limited) return fail(422, 'no_gift', 'The private call cannot be a gift. Write to ' + ENQUIRY_EMAIL + ' and we will arrange it.');
    if (!who.email) return fail(422, 'email_needed', 'Please sign in with an account that has an email address.');
    if (name.length < 2) return fail(422, 'invalid_name', 'Enter your full name.');
    if (!phone) return fail(422, 'invalid_phone', 'Enter a 10-digit Indian mobile number, or a number abroad starting with + and the country code.');
    if (!(await isOpen(env, ctx, true))) return fail(503, 'closed', 'The cinema is not open yet. No payment was taken.');
    const [have, plan, at, conf] = await Promise.all([readiness(env), scheduled(env, ctx), opens(env, ctx), config(env, ctx)]), now = deps.now();
    if (phone[0] === '+' && conf.international !== true) return fail(422, 'india_only', 'Payments from outside India are not open yet. Write to ' + ENQUIRY_EMAIL + ' and we will tell you when they are.');
    if (!sellable(pack, have, now, plan, conf.preorders === true)) return fail(409, 'not_ready', 'This pack is not out yet. No payment was taken.');
    const orders = await recheck(env, ctx, await ordersOf(env, ctx, who.uid)), mine = accessFrom(orders, now, at);
    if (!gift && pack.assets.every((a) => mine[a])) return fail(409, 'already_yours', 'You already have this. Nothing more to pay. To buy it for someone else, tick "This is a gift".');
    /* Pressed twice, or came back from the payment window: hand back the same open payment, so the same ticket can never be paid for twice. */
    const price = pricePaise(pack, now, plan), again = orders.find((o) => o.status === 'awaiting_payment' && o.pack === b.pack && !!o.gift === gift && o.totalPaise === price && o.phone === phone && o.paySession && now - Date.parse(o.createdAt) < 20 * 60000);
    if (again) return json({ orderId: again.orderId, totalPaise: price, payment_session_id: again.paySession, environment: isLive(env) ? 'production' : 'sandbox' });
    if (pack.limited && limitedSold(await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'pack', b.pack, 300), now) >= CALL_MONTHLY_MAX) return fail(409, 'full', 'All private calls for this month are taken. No payment was taken. Please try again next month.');
    const id = newCinemaOrderId(deps.randomBytes(12)), made = new Date(now).toISOString(), totalPaise = price;
    const doc = { orderId: id, uid: who.uid, email: who.email, name, phone, pack: b.pack, label: TITLE.name + ' · ' + pack.label, totalPaise, currency: 'INR', status: 'awaiting_payment', cashfreeOrderId: id, environment: isLive(env) ? 'live' : 'sandbox', ...(now < plan ? { preorder: true } : {}), ...(gift ? { gift: true } : {}), createdAt: made, updatedAt: made };
    if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaOrders', id, doc))) return fail(503, 'not_saved', 'Please try again. No payment was taken.');
    let res, d = {};
    try {
      res = await deps.fetchImpl(cfUrl(env, '/pg/orders'), { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify({
        order_id: id, order_amount: totalPaise / 100, order_currency: 'INR', order_expiry_time: new Date(now + 45 * 60000).toISOString(), customer_details: { customer_id: id, customer_name: name, customer_phone: phone, customer_email: who.email },
        order_meta: { return_url: PAGE + '?order_id=' + id, notify_url: API + '/cinema/cashfree/webhook' }, order_note: 'RoamWise cinema ' + id }) });
      d = await res.json();
    } catch (_) { res = null; }
    if (!res || !res.ok || !d.payment_session_id) {
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { status: 'payment_setup_failed' }).catch(() => {});
      return fail(502, 'payment_failed', 'Could not start the payment. No money was taken. Please try again.');
    }
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { paySession: String(d.payment_session_id) }).catch(() => {});
    return json({ orderId: id, totalPaise, payment_session_id: d.payment_session_id, environment: isLive(env) ? 'production' : 'sandbox' });
  }

  /* A group pass: no payment. It writes a paid order at Rs 0 that carries the code, so access, refunds and reviews work as for any other order. */
  async function redeem(request, env, ctx, who) {
    const b = await body(request), code = passCode(b.code), name = clean(b.name, 80) || 'Guest';
    if (!code) return fail(422, 'invalid_code', 'Enter the pass code as it was given to you.');
    if (!who.email) return fail(422, 'email_needed', 'Please sign in with an account that has an email address.');
    if (!(await isOpen(env, ctx, true))) return fail(503, 'closed', 'The cinema is not open yet.');
    const now = deps.now(), at0 = await opens(env, ctx), pass = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaPasses/' + code);
    if (!passUsable(pass, now)) return fail(404, 'invalid_code', 'That pass code is not valid, or it has ended.');
    const orders = await ordersOf(env, ctx, who.uid);
    if (orders.some((o) => o.passCode === code)) return fail(409, 'already_used', 'This ticket is already on your account, under "Yours to watch".');
    const pk = packById(pass.pack);
    if (pk.assets.every((x) => accessFrom(orders, now, at0)[x])) return fail(409, 'already_yours', 'You already have this. Keep the code for a friend.');
    const max = Number(pass.max), at = new Date(now).toISOString(), hold = max === 1 ? code : code + '-' + (await mediaPrefix(who.uid)).slice(15, 39);
    /* Claim first, in one step, so a code can never serve two people or one person twice. If the last step failed earlier, the same person simply carries on. */
    let claim = { uid: who.uid, orderId: newCinemaOrderId(deps.randomBytes(12)), at };
    if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPassUse', hold, claim))) claim = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaPassUse/' + hold);
    if (!claim || claim.uid !== who.uid) return fail(409, 'full', 'This code has already been used.');
    const id = claim.orderId; let seat = '', used = 0;
    if (max > 1) {
      used = (await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'passCode', code, Math.min(max + 20, 5020))).filter((o) => o.status === 'paid').length;
      /* Every seat is its own record, so a crowd pressing at once cannot go over the limit. */
      for (let i = 0, from = used + Math.floor((deps.randomBytes(1)[0] / 256) * Math.min(20, max - used)); used < max && i < Math.min(max, 40) && !seat; i++) { const k = code + '-' + ((from + i) % max); if (await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPassSeats', k, { uid: who.uid, at })) seat = k; }
      if (!seat) { await deps.deleteDocument(env, ctx.t, ctx.p, 'cinemaPassUse/' + hold); return fail(409, 'full', 'All the tickets on this code have been used.'); }
    }
    const doc = { orderId: id, uid: who.uid, email: who.email, name, phone: '', pack: pass.pack, label: TITLE.name + ' · ' + pk.label, passLabel: clean(pass.label, 60), totalPaise: 0, currency: 'INR', status: 'paid', paidAt: at, ...(now < at0 ? { preorder: true, remind: 'day' } : {}),
      passCode: code, via: 'pass', ...(seat ? { seat } : {}), environment: isLive(env) ? 'live' : 'sandbox', createdAt: at, updatedAt: at };
    if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaOrders', id, doc))) return fail(409, 'already_used', 'This code is already on your account.');
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaPasses/' + code, { used: used + 1, usedAt: at, ...(max === 1 ? { usedBy: who.email } : {}) }).catch(() => {});
    later(env, mailOnce(env, ctx, doc, 'thanks'));
    return json({ ok: true, orderId: id, message: now < at0 ? 'Your ticket is booked. The film opens at the premiere, under "Yours to watch".' : 'Your ticket is added. Press Play under "Yours to watch" when you are ready.' });
  }

  async function status(env, ctx, who, id) {
    const o = CINEMA_ORDER_RE.test(id) ? await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id) : null;
    if (!o || o.uid !== who.uid) return fail(404, 'not_found', 'We could not find this order on your account.');
    const r = OPEN.includes(o.status) ? await settle(env, ctx, id, o) : o.status, s = r === 'awaiting_payment' || r === 'unverified' ? o.status : r;
    if (s === 'integrity_failed') return fail(409, s, 'We could not match this payment to your order. Please contact us with order ' + id + '.');
    const giftCode = s === 'paid' && o.gift ? o.giftCode || ((await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id)) || {}).giftCode : '';
    return json({ orderId: id, status: s, label: o.label, ...(giftCode ? { giftCode } : {}) });
  }

  /* Valid access plus the active screen. Returns the end time in ms, or a refusal Response. */
  async function gate(env, ctx, who, asset, sid) {
    const [orders, screen] = await Promise.all([ordersOf(env, ctx, who.uid), sid == null ? null : deps.getDoc(env, ctx.t, ctx.p, screenPath(who.uid))]);
    const now = deps.now(), at = await opens(env, ctx), film = asset === TITLE.id, ticket = film ? filmTicket(orders, now, at) : null;
    let end = film ? (ticket && ticket.end) : accessFrom(orders, now, at)[asset];
    if (film && sid != null && !(ticket && ticket.started)) { const last = lastFilmEnd(orders); end = screen && Date.parse(screen.at) < last && now < last + FINISH_MS ? last : 0; }   // pressed Play in time: let them finish
    if (!end) return { refuse: fail(402, 'no_access', 'This account does not have access, or the time has ended.') };
    if (film && now < at) return { refuse: fail(403, 'not_yet', 'Your ticket is booked. The film opens at the premiere, and your 48 hours start when you press Play.') };
    if (sid != null && (!screen || !sid || screen.sid !== sid || screen.asset !== asset)) return { refuse: fail(409, 'other_screen', 'This is now playing on another screen. Press play to watch here.') };
    return { end, ticket };
  }

  async function session(request, env, ctx, who) {
    const asset = String((await body(request)).asset || '');
    if (!assetById(asset) || ASSETS[asset].kind !== 'video') return fail(404, 'not_found', 'That title is not available.');
    const g = await gate(env, ctx, who, asset, null);
    if (g.refuse) return g.refuse;
    if (!env.WALLET_LINK_SECRET || !(await ready(env, asset))) return fail(409, 'not_ready', 'This is not available yet.');
    const sid = hex(deps.randomBytes(12)), now = deps.now();
    if (g.ticket && !g.ticket.started) { const startedAt = new Date(now).toISOString(); await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + g.ticket.order.orderId, { startedAt }); g.end = now + ASSETS[TITLE.id].hours * 3600000; }
    await deps.updateDoc(env, ctx.t, ctx.p, screenPath(who.uid), { sid, asset, at: new Date(now).toISOString() });
    if (asset === TITLE.id) await seen(env, who.uid);
    const t = await signLink(env.WALLET_LINK_SECRET, 'cinema', asset, Math.min(now + LINK_MS, g.end + (asset === TITLE.id ? FINISH_MS : 0)));
    return json({ sid, src: API + '/cinema/hls/' + asset + '/master.m3u8?t=' + t, stamp: who.email || who.uid.slice(0, 10), endsAt: new Date(g.end).toISOString() });
  }

  async function hls(request, env, path) {
    const m = /^cinema\/hls\/([a-z0-9-]+)\/(?:(master)\.m3u8|(\d{3,4}p)\.m3u8|(\d{3,4}p)\/(\d{1,5})\.ts)$/.exec(path);
    if (!m || !assetById(m[1])) return fail(404, 'not_found');
    const t = new URL(request.url).searchParams.get('t') || '';
    const screen = t.startsWith('s.');   // a licensed big-screen show
    if (!(await verifyLink(env.WALLET_LINK_SECRET, screen ? 'cinema-screen' : 'cinema', m[1], screen ? t.slice(2) : t, deps.now()))) return fail(403, 'link_expired', 'Press play again.');
    const man = await manifest(env, m[1]);
    if (!man) return fail(404, 'not_found');
    const list = (s) => new Response(s, { headers: { 'content-type': 'application/vnd.apple.mpegurl', ...PRIVATE } });
    if (m[2]) return list(masterPlaylist(man, t, screen));
    const v = man.variants.find((x) => x.name === (m[3] || m[4]));
    if (!v || (v.screenOnly && !screen)) return fail(404, 'not_found');
    if (m[3]) return list(variantPlaylist(v, m[1], t, API + '/cinema/key/'));
    const o = Number(m[5]) < v.segments.length ? await env.MEDIA.get('cinema/' + m[1] + '/' + v.name + '/' + Number(m[5]) + '.ts') : null;
    return o ? new Response(o.body, { headers: { 'content-type': 'application/octet-stream', ...PRIVATE, 'cache-control': 'private, max-age=600' } }) : fail(404, 'not_found');
  }

  async function key(request, env, ctx, who, path) {
    const m = /^cinema\/key\/([a-z0-9-]+)\/(\d{3,4}p)\/(\d{1,4})$/.exec(path);
    const man = m && assetById(m[1]) ? await manifest(env, m[1]) : null, v = man && man.variants.find((x) => x.name === m[2]);
    if (!v || v.screenOnly || Number(m[3]) * KEY_EVERY >= v.segments.length) return fail(404, 'not_found');
    const g = await gate(env, ctx, who, m[1], new URL(request.url).searchParams.get('sid') || '');
    if (g.refuse) return g.refuse;
    return new Response(await segmentKey(await seed(env, m[1]), m[1], v.name, Number(m[3])), { headers: { 'content-type': 'application/octet-stream', ...PRIVATE } });
  }

  async function reviews(env) {
    const ctx = await deps.context(env);
    const sum = await cached('reviews', async () => reviewSummary(await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaReviews', 'status', 'published', 300)));
    return new Response(JSON.stringify(sum), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=120', ...CORS } });
  }
  async function review(request, env, ctx, who) {
    const b = await body(request), r = reviewCheck(b.stars, b.text), orders = await ordersOf(env, ctx, who.uid), prefix = await mediaPrefix(who.uid), media = reviewMedia(b.media, prefix);
    if (!r) return fail(422, 'invalid_review', 'Choose 1 to 5 stars.');
    if (!media) return fail(422, 'invalid_media', 'Add up to ' + REVIEW_MEDIA.photos + ' photos and one video.');
    if (!everBought(orders, TITLE.id)) return fail(403, 'buyers_only', 'Only people who bought the film can review it.');
    const stored = media.length || env.RECORDS.list ? await myFiles(env, prefix) : [];
    if (!media.every((k) => stored.some((f) => f.key === k))) return fail(409, 'media_missing', 'A photo or video did not finish uploading. Please add it again.');
    const paid = orders.filter((o) => o.status === 'paid').sort((x, y) => String(y.paidAt).localeCompare(String(x.paidAt)))[0], state = await reviewState(env, r, media), first = orders.some((o) => o.status === 'paid' && o.preorder === true);
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + encodeURIComponent(who.uid), { uid: who.uid, name: reviewName(paid && paid.name), stars: r.stars, text: r.text, media: media.map((k) => k.slice(15)), status: state, first, reply: '', at: new Date(deps.now()).toISOString() });
    await drop(env, stored.filter((f) => !media.includes(f.key)));
    memo.delete('reviews');
    return json({ ok: true, status: state, message: state === 'published' ? 'Thank you. Your review is up.' : 'Thank you. Your review will appear after we check it.' });
  }

  /* Goes up by itself unless something should not be there. The star rating and the opinion play no part in this. Photos need a clear "nothing wrong" from the
   * image check; a video, or any check that could not run, waits for a person. */
  async function reviewState(env, r, media) {
    if (r.status === 'pending' || abusive(r.text)) return 'pending';
    const ask = env.AI && env.AI.run && env.CINEMA_AI_CHECK !== 'false' ? (m, i) => env.AI.run(m, i) : null;
    if (r.text && ask) { try { const j = aiJson(await ask('@cf/meta/llama-3.1-8b-instruct', { messages: [{ role: 'system', content: REVIEW_PROMPT }, { role: 'user', content: 'Review: ' + JSON.stringify(r.text) }], max_tokens: 80 })); if (j && j.ok === false) return 'pending'; } catch (_) { /* the plain rules above already passed */ } }
    if (media.some((k) => /\/v-/.test(k)) || (media.length && !ask)) return 'pending';
    for (const k of media) {
      try {
        const o = await env.RECORDS.get(k); if (!o || o.size > 1500000) return 'pending';
        const j = aiJson(await ask('@cf/meta/llama-3.2-11b-vision-instruct', { messages: [{ role: 'user', content: PHOTO_PROMPT }], image: [...new Uint8Array(await new Response(o.body).arrayBuffer())], max_tokens: 160 }));
        if (!j || !PHOTO_KEYS.every((x) => j[x] === false)) return 'pending';
      } catch (_) { return 'pending'; }
    }
    return 'published';
  }

  /* ---- Photos and clips with a review: private bucket, hashed account folder, shown only once a person has approved the review. ---- */
  const MEDIA_BYTES = 'media:cinema-reviews:bytes';
  const mediaPrefix = async (uid) => 'cinema-reviews/' + hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode('review|' + uid)))).slice(0, 24) + '/';
  const myFiles = async (env, prefix) => ((await env.RECORDS.list({ prefix, limit: 50 })).objects || []);
  const usedBytes = async (env) => Number((env.RW_KV && await env.RW_KV.get(MEDIA_BYTES)) || 0);
  const addBytes = async (env, n) => { if (env.RW_KV && n) await env.RW_KV.put(MEDIA_BYTES, String(Math.max(0, (await usedBytes(env)) + n))); };
  async function drop(env, files) { for (const f of files) await env.RECORDS.delete(f.key); await addBytes(env, -files.reduce((n, f) => n + (f.size || 0), 0)); }
  async function upload(request, env, ctx, who) {
    const video = /^video\//.test(request.headers.get('content-type') || ''), max = video ? REVIEW_MEDIA.videoBytes : REVIEW_MEDIA.photoBytes, size = Number(request.headers.get('content-length') || 0);
    const big = () => fail(413, 'too_large', video ? 'Keep the video under 80 MB, about 30 to 60 seconds from a phone.' : 'Each photo must be 5 MB or smaller.');
    if (!(size > 0) || !request.body) return fail(411, 'no_file', 'Choose a photo or a video.');
    if (size > max) return big();
    if (!env.RECORDS || !env.RECORDS.put) return fail(503, 'uploads_closed', 'Uploads are not available right now. You can still post a written review.');
    if (!everBought(await ordersOf(env, ctx, who.uid), TITLE.id)) return fail(403, 'buyers_only', 'Only people who bought the film can review it.');
    if (await usedBytes(env) + size > REVIEW_MEDIA.totalBytes) return fail(507, 'uploads_closed', 'Uploads are full right now. You can still post a written review.');
    /* Files left over from an unfinished try are cleared, so one account can never hold more than two full sets. */
    const prefix = await mediaPrefix(who.uid), doc = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + encodeURIComponent(who.uid)), live = ((doc && doc.media) || []).map((k) => 'cinema-reviews/' + k);
    const spare = (await myFiles(env, prefix)).filter((f) => !live.includes(f.key));
    if (spare.length >= REVIEW_MEDIA.photos + REVIEW_MEDIA.videos) await drop(env, spare.slice().sort((a, b) => new Date(a.uploaded) - new Date(b.uploaded)).slice(0, spare.length - REVIEW_MEDIA.photos - REVIEW_MEDIA.videos + 1));
    const tmp = prefix + 'tmp-' + hex(deps.randomBytes(12));
    /* Read the first bytes to learn the real type, then pass the rest through without holding it in memory. */
    const reader = request.body.getReader(); let head = new Uint8Array(0);
    while (head.length < 16) { const { value, done } = await reader.read(); if (done) break; const j = new Uint8Array(head.length + value.length); j.set(head); j.set(value, head.length); head = j; }
    const ext = video ? sniffVideo(head) : sniffImage(head);
    if (!ext) { await reader.cancel().catch(() => {}); return fail(415, 'bad_type', video ? 'Use an MP4, MOV or WebM video.' : 'Use a JPG, PNG or WebP photo.'); }
    const key = prefix + (video ? 'v-' : 'p-') + tmp.slice(-24) + '.' + ext, fixed = new FixedLength(size);
    const pump = (async () => { const w = fixed.writable.getWriter(); try { await w.write(head); for (;;) { const { value, done } = await reader.read(); if (done) break; await w.write(value); } await w.close(); } catch (e) { await w.abort(e).catch(() => {}); throw e; } })();
    try { await Promise.all([env.RECORDS.put(key, fixed.readable, { httpMetadata: { contentType: MEDIA_TYPE[ext] } }), pump]); } catch (_) { return fail(400, 'upload_failed', 'The upload did not finish. Please try again.'); }
    await addBytes(env, size);
    return json({ ok: true, key });
  }
  async function showMedia(request, env, file) {
    const key = 'cinema-reviews/' + file, t = new URL(request.url).searchParams.get('t');
    if (!REVIEW_KEY_RE.test(key) || !env.RECORDS) return fail(404, 'not_found');
    const signed = t && await verifyLink(env.WALLET_LINK_SECRET, 'cinema-review-media', key, t, deps.now());
    if (!signed) {
      const sum = await (await reviews(env)).json();
      if (!sum.reviews.some((r) => r.media.includes(file))) return fail(404, 'not_found');
    }
    const m = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('range') || ''), from = m ? Number(m[1]) : 0;
    const obj = await env.RECORDS.get(key, m ? { range: m[2] ? { offset: from, length: Math.max(1, Number(m[2]) - from + 1) } : { offset: from } } : undefined);
    if (!obj) return fail(404, 'not_found');
    const h = { 'content-type': MEDIA_TYPE[key.split('.').pop()], 'accept-ranges': 'bytes', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'none'; sandbox", 'cache-control': signed ? 'private, no-store' : 'public, max-age=3600', ...CORS };
    if (!m) return new Response(obj.body, { headers: { ...h, 'content-length': String(obj.size) } });
    const end = m[2] ? Math.min(Number(m[2]), obj.size - 1) : obj.size - 1;
    return new Response(obj.body, { status: 206, headers: { ...h, 'content-range': 'bytes ' + from + '-' + end + '/' + obj.size, 'content-length': String(end - from + 1) } });
  }
  /* Admins (admins/<uid>) see every review, with links to its files that work for one hour, and publish or hide it. */
  async function moderate(request, env, ctx, who) {
    if (!(await deps.getDoc(env, ctx.t, ctx.p, 'admins/' + encodeURIComponent(who.uid)))) return fail(403, 'forbidden', 'Founder or admin sign-in needed.');
    if (request.method === 'POST') {
      const b = await body(request), id = String(b.id || '');
      if (!/^[\w-]{1,128}$/.test(id) || (b.reply == null && !['published', 'hidden'].includes(b.status))) return fail(422, 'invalid', 'Choose publish or hide.');
      if (!(await deps.getDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + id))) return fail(404, 'not_found', 'That review is gone.');
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + id, { ...(b.reply == null ? { status: b.status } : { reply: clean(b.reply, 400) }), checkedBy: who.email, checkedAt: new Date(deps.now()).toISOString() });
      memo.delete('reviews');
      return json({ ok: true });
    }
    const list = []; for (const st of ['pending', 'published', 'hidden']) list.push(...await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaReviews', 'status', st, 100));
    return json({ reviews: await Promise.all(list.map(async (r) => ({ id: r.uid, name: r.name, stars: r.stars, text: r.text, status: r.status, at: r.at, reply: r.reply || '',
      media: await Promise.all((r.media || []).map(async (f) => ({ video: /\/v-/.test(f), url: API + '/cinema/review/media/' + f + '?t=' + await signLink(env.WALLET_LINK_SECRET, 'cinema-review-media', 'cinema-reviews/' + f, deps.now() + 3600000) }))) }))) });
  }
  const isAdmin = async (env, ctx, who) => !!(await deps.getDoc(env, ctx.t, ctx.p, 'admins/' + encodeURIComponent(who.uid)));
  /* ---- Premiere chat: people with a ticket (or an admin as host) get a signed seat; the seat opens the WebSocket. ---- */
  async function seat(env, ctx, who) {
    const [c, at, orders, host] = [await config(env, ctx), await scheduled(env, ctx), await ordersOf(env, ctx, who.uid), await isAdmin(env, ctx, who)], now = deps.now();
    if (!env.CINEMA_CHAT || !env.WALLET_LINK_SECRET) return fail(503, 'chat_off', 'The chat is not available right now.');
    if (!host && !everBought(orders, TITLE.id)) return fail(402, 'ticket_needed', 'The premiere chat is for people with a ticket.');
    if (!host && !chatWindow(at, now, c.chat)) return fail(409, 'chat_closed', 'The chat opens half an hour before the premiere.');
    const paid = orders.filter((o) => o.status === 'paid'), id = (await mediaPrefix(who.uid)).slice(15, 31);
    const d = btoa(JSON.stringify([id, encodeURIComponent(host ? (who.email === 'founder@roamwise.co.in' ? 'Mohit Pandey' : 'RoamWise') : reviewName((paid[0] || {}).name)), paid.some((o) => o.preorder === true) ? 'first' : '', host ? 1 : 0])).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    return json({ seat: d + '~' + await signLink(env.WALLET_LINK_SECRET, 'cinema-chat', d, now + CHAT.closesAfterMs + 3600000) });
  }
  async function chat(request, env) {
    if (request.headers.get('upgrade') !== 'websocket') return fail(426, 'websocket_only');
    const [d, sig] = String(new URL(request.url).searchParams.get('seat') || '').split('~');
    if (!env.CINEMA_CHAT || !sig || !(await verifyLink(env.WALLET_LINK_SECRET, 'cinema-chat', d, sig, deps.now()))) return fail(403, 'bad_seat', 'Please open the chat again.');
    const ctx = await deps.context(env);
    const [id, name, badge, host] = JSON.parse(atob(d.replace(/-/g, '+').replace(/_/g, '/')));
    if (!host && !chatWindow(await scheduled(env, ctx), deps.now(), (await config(env, ctx)).chat)) return fail(409, 'chat_closed', 'The chat is closed.');
    /* Halls fill one after another. The host picks the hall to look after with ?hall=. */
    const from = Math.min(CHAT.halls, Math.max(1, Number(new URL(request.url).searchParams.get('hall')) || 1));
    for (let n = host ? from : 1; n <= CHAT.halls; n++) {
      const u = new URL('https://chat/'); u.search = new URLSearchParams({ id, name: decodeURIComponent(name), badge, host: String(host), max: String(CHAT.hallMax) }).toString();
      const res = await env.CINEMA_CHAT.get(env.CINEMA_CHAT.idFromName(TITLE.id + '-hall-' + n)).fetch(new Request(u, { headers: request.headers }));
      if (res.status !== 503) return res;
    }
    return fail(503, 'full', 'Every chat hall is full. The film still plays.');
  }
  async function call(request, env, ctx, who) {
    const b = await body(request), c = callRequest(b.times, b.topic);
    if (!c) return fail(422, 'invalid_request', 'Tell us when you are free and what you would like to ask.');
    const now = deps.now(), paid = (await ordersOf(env, ctx, who.uid)).filter((o) => o.status === 'paid' && packById(o.pack) && packById(o.pack).assets.includes(TITLE.id + '-call') && accessFrom([o], now)[TITLE.id + '-call']);
    if (!paid.length) return fail(402, 'no_access', 'This account does not have a private call to book.');
    const at = new Date(now).toISOString();
    for (const o of paid) {
      if (await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaCalls', o.orderId, { orderId: o.orderId, uid: who.uid, email: who.email, name: o.name, phone: o.phone, times: c.times, topic: c.topic, status: 'requested', createdAt: at }))
        return json({ ok: true, message: 'Request received. We will write to ' + who.email + ' within 3 working days to fix the time. Order ' + o.orderId + '.' });
    }
    return fail(409, 'already_requested', 'Your call request is already with us. We will write to ' + who.email + ' to fix the time.');
  }

  async function webhook(request, env) {
    if (request.method !== 'POST') return Response.json({ ok: false }, { status: 405 });
    if (!env.CASHFREE_APP_ID || String(env.CASHFREE_SECRET_KEY || '').length < 16) return Response.json({ ok: false }, { status: 503 });
    const raw = new Uint8Array(await request.arrayBuffer());
    if (!raw.length || raw.length > 65536) return Response.json({ ok: false }, { status: 400 });
    if (!(await deps.webhookOk({ rawBody: raw, headers: request.headers, secret: env.CASHFREE_SECRET_KEY, now: deps.now }))) return Response.json({ ok: false, reason: 'invalid_signature' }, { status: 401 });
    let e; try { e = JSON.parse(new TextDecoder().decode(raw)); } catch (_) { return Response.json({ ok: false }, { status: 400 }); }
    const id = String((e && e.data && e.data.order && e.data.order.order_id) || '');
    const rid = String((e && e.data && e.data.refund && e.data.refund.order_id) || '');
    if (e.type === 'REFUND_STATUS_WEBHOOK' && CINEMA_ORDER_RE.test(rid)) { const r = await desk.refundNotice(env, await deps.context(env), rid); return Response.json({ ok: r !== 'unverified', state: r }, { status: r === 'unverified' ? 503 : 200 }); }
    if (e.type !== 'PAYMENT_SUCCESS_WEBHOOK' || !CINEMA_ORDER_RE.test(id)) return Response.json({ ok: true, ignored: true });
    const ctx = await deps.context(env), o = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id);
    if (!o || !OPEN.includes(o.status)) return Response.json({ ok: true, ignored: true });
    const s = await settle(env, ctx, id, o);
    return Response.json({ ok: s === 'paid', state: s }, { status: s === 'unverified' ? 503 : s === 'integrity_failed' ? 409 : 200 });
  }

  const screens = createScreenings({ deps, api: API, config, manifest, seed, ready, isAdmin: (...a) => isAdmin(...a), body, fail, json, hex, clean, PRIVATE, linkMs: LINK_MS });
  const desk = createDesk({ deps, isAdmin: (...a) => isAdmin(...a), body, fail, json, clean, opens, readiness, mailOnce, later });
  const handle = async function handleCinema(request, env0, path, exec) {
    const env = exec && exec.waitUntil ? Object.assign(Object.create(env0), { __wait: (p) => exec.waitUntil(p) }) : env0;
    const get = request.method === 'GET', post = request.method === 'POST';
    try {
      if (path === 'cinema/cashfree/webhook') return await webhook(request, env);
      if (path === 'cinema/catalogue' && get) return await catalogue(env);
      if (path.startsWith('cinema/hls/') && get) return await hls(request, env, path);
      if (path === 'cinema/reviews' && get) return await reviews(env);
      if (path.startsWith('cinema/review/media/') && get) return await showMedia(request, env, path.slice(20));
      if (path === 'cinema/live' && get) return await live(env);
      if (path === 'cinema/screen/open' && post) return await screens.open(request, env, await deps.context(env));
      if (path.startsWith('cinema/screen/key/') && get) return await screens.key(request, env, await deps.context(env), path);
      if (path === 'cinema/chat' && get) return await chat(request, env);
      const who = await viewer(request, env);
      if (!who) return fail(401, 'unauthorized', 'Please sign in.');
      const ctx = await deps.context(env);
      if (path === 'cinema/order' && post) return await order(request, env, ctx, who);
      if (path === 'cinema/redeem' && post) return await redeem(request, env, ctx, who);
      const st = /^cinema\/order\/([^/]+)\/status$/.exec(path);
      if (st && get) return await status(env, ctx, who, st[1]);
      if (path === 'cinema/me' && get) {
        const now = deps.now(), at = await opens(env, ctx), all = await recheck(env, ctx, await ordersOf(env, ctx, who.uid)), a = accessFrom(all, now, at), film = filmTicket(all, now, at), iso = (ms) => new Date(ms).toISOString();
        const gifts = await Promise.all(all.filter((o) => o.gift && o.status === 'paid' && o.giftCode).slice(0, 20).map(async (o) => ({ code: o.giftCode, label: o.label, used: !!(await deps.getDoc(env, ctx.t, ctx.p, 'cinemaPassUse/' + o.giftCode)) })));
        return json({ email: who.email, gifts, access: Object.entries(a).map(([id, end]) => ({ id, kind: ASSETS[id].kind, label: ASSETS[id].label, endsAt: iso(end), opensAt: id === TITLE.id && now < at ? iso(at) : null, ...(id === TITLE.id ? { started: film.started } : {}) })) });
      }
      if (path === 'cinema/session' && post) return await session(request, env, ctx, who);
      if (path === 'cinema/review' && post) return await review(request, env, ctx, who);
      if (path === 'cinema/review/media' && request.method === 'PUT') return await upload(request, env, ctx, who);
      if (path === 'cinema/chat/ticket' && post) return await seat(env, ctx, who);
      if (path === 'cinema/admin/screening' && (get || post)) return await screens.admin(request, env, ctx, who);
      if (path === 'cinema/admin/numbers' && get) return (await isAdmin(env, ctx, who)) ? json(await numbers(env, ctx)) : fail(403, 'forbidden', 'Founder or admin sign-in needed.');
      if (path === 'cinema/admin/pass' && (get || post)) return await desk.passes(request, env, ctx, who);
      if (path === 'cinema/admin/find' && get) return await desk.find(request, env, ctx, who);
      if (path === 'cinema/admin/order' && post) return await desk.act(request, env, ctx, who);
      if (path === 'cinema/admin/reviews' && (get || post)) return await moderate(request, env, ctx, who);
      if (path === 'cinema/call' && post) return await call(request, env, ctx, who);
      if (path === 'cinema/beat' && post) { const b = await body(request), g = await gate(env, ctx, who, String(b.asset || ''), String(b.sid || '')); if (!g.refuse && b.asset === TITLE.id) await seen(env, who.uid); return g.refuse || json({ ok: true }); }
      if (path.startsWith('cinema/key/') && get) return await key(request, env, ctx, who, path);
      if (path === 'cinema/notes' && get) {
        const g = await gate(env, ctx, who, TITLE.id + '-prompts', null), n = g.refuse ? '' : await notes(env);
        return g.refuse || (n ? json({ text: stampNotes(n, who.email || who.uid) }) : fail(409, 'not_ready', 'The notes are not available yet.'));
      }
    } catch (_) { return fail(503, 'unavailable', 'The cinema is temporarily unavailable. Please try again.'); }
    return fail(404, 'not_found');
  };
  handle.cron = cron;
  return handle;
}
export const handleCinema = createCinemaHandler();
