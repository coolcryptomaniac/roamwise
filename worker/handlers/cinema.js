/* ============================================================================
   worker/handlers/cinema.js — paid films on our own Cloudflare storage (rules: lib/cinema-core.js, guide: lauhmukut/LAUNCH.md)
   ============================================================================
   GET  /cinema/catalogue                      public: title, packs, price now and later, what is ready
   POST /cinema/order        {pack,name,phone}  signed in → Cashfree payment session. The order belongs to that account.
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
   GET|POST /cinema/admin/reviews              admins: every review; {id,status} publishes or hides one (page: /admin/cinema/)
   POST /cinema/redeem       {code,name}       signed in: a group pass code (cinemaPasses/<CODE>) gives the film once per account, up to the code's cap
   POST /cinema/call         {times,topic}     signed in, holders of the private-call pack; one request per paid order
   POST /cinema/cashfree/webhook               signature-checked, then re-verified with Cashfree
   Off unless config/cinema.enabled === true. Never touches Pro, shop, stay or music orders.
   Storage: MEDIA cinema/<asset>/manifest.json + <variant>/<n>.ts; RECORDS cinema-keys/<asset>.txt, cinema-notes/lauh-mukut.md.
   Honest limit: a skilled buyer can still copy what their own browser plays, and any screen can be filmed.
   ========================================================================= */
import { CORS, json } from '../lib/http.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { createDocIfAbsent, getDoc, queryEqualsString, updateDoc } from '../lib/firestore-rest.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { hex, normalisePhone } from '../lib/music-core.js';
import { sniffImage, sniffVideo } from './partner-media.js';
import {
  ASSETS, CALL_MONTHLY_MAX, CINEMA_ORDER_RE, ENQUIRY_EMAIL, FEST_ENDS_MS, KEY_EVERY, PACKS, PREMIERE_AT, TITLE, PREORDER_REFUND_DAYS, REVIEW_KEY_RE, REVIEW_MEDIA, accessFrom, assetById, buyerPhone, callRequest, everBought, limitedSold,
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
    getDoc, createDocIfAbsent, updateDoc, queryEqualsString, webhookOk: verifyCashfreeWorkerWebhook,
    fetchImpl: (...a) => fetch(...a), now: () => Date.now(), randomBytes: (n) => crypto.getRandomValues(new Uint8Array(n)), ...overrides,
  };
  /* Small per-isolate cache: manifests and key seeds change only when a film is replaced. */
  const memo = new Map();
  async function cached(key, load) {
    const hit = memo.get(key), now = deps.now();
    if (hit && hit.until > now) return hit.v;
    const v = await load();
    if (v) memo.set(key, { v, until: now + 300000 });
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

  async function isOpen(env, ctx) {
    const c = await deps.getDoc(env, ctx.t, ctx.p, 'config/cinema');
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
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { integrityFlag: true }).catch(() => {});
      return 'integrity_failed';
    }
    if (d.order_status !== 'PAID') return 'awaiting_payment';
    const at = new Date(deps.now()).toISOString();
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { status: 'paid', paidAt: at, updatedAt: at });
    return 'paid';
  }

  /* The premiere time in ms: config/cinema.premiereAt if set, else PREMIERE_AT. The film cannot play before it; tickets bought earlier start then. */
  async function opens(env, ctx) {
    let c = null; try { c = await deps.getDoc(env, ctx.t, ctx.p, 'config/cinema'); } catch (_) { /* default */ }
    const t = Date.parse((c && c.premiereAt) || ''); return Number.isFinite(t) ? t : Date.parse(PREMIERE_AT);
  }
  async function catalogue(env) {
    let open = false, at = Date.parse(PREMIERE_AT), c = null;
    try { const ctx = await deps.context(env); open = await isOpen(env, ctx); at = await opens(env, ctx); c = await deps.getDoc(env, ctx.t, ctx.p, 'config/cinema'); } catch (_) { /* closed */ }
    const now = deps.now(), have = await readiness(env), premiereAt = new Date(at).toISOString(), preorders = !!c && c.preorders === true;
    const packs = Object.entries(PACKS).map(([id, p]) => ({ id, label: p.label, pricePaise: pricePaise(p, now, at), launchPaise: pricePaise(p, now), laterPaise: p.laterPaise, limited: !!p.limited, ready: p.assets.every((a) => have[a]), sellable: sellable(p, have, now, at, preorders),
      items: p.assets.map((a) => ({ id: a, kind: ASSETS[a].kind, label: ASSETS[a].label, hours: ASSETS[a].hours })) }));
    return new Response(JSON.stringify({ title: TITLE, open, premiereAt, preorder: now < at, refundDays: PREORDER_REFUND_DAYS, international: !!c && c.international === true, enquiries: ENQUIRY_EMAIL, festEndsAt: now <= FEST_ENDS_MS ? new Date(FEST_ENDS_MS).toISOString() : null, packs }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=60', ...CORS } });
  }

  async function order(request, env, ctx, who) {
    const b = await body(request), pack = packById(b.pack), name = clean(b.name, 80), phone = buyerPhone(b.phone, normalisePhone);
    if (!pack) return fail(422, 'unknown_pack', 'Choose one of the packs.');
    if (!who.email) return fail(422, 'email_needed', 'Please sign in with an account that has an email address.');
    if (name.length < 2) return fail(422, 'invalid_name', 'Enter your full name.');
    if (!phone) return fail(422, 'invalid_phone', 'Enter a 10-digit Indian mobile number, or a number abroad starting with + and the country code.');
    if (!(await isOpen(env, ctx))) return fail(503, 'closed', 'The cinema is not open yet. No payment was taken.');
    const [have, at, conf] = await Promise.all([readiness(env), opens(env, ctx), deps.getDoc(env, ctx.t, ctx.p, 'config/cinema')]), now = deps.now();
    if (phone[0] === '+' && conf.international !== true) return fail(422, 'india_only', 'Payments from outside India are not open yet. Write to ' + ENQUIRY_EMAIL + ' and we will tell you when they are.');
    if (!sellable(pack, have, now, at, conf.preorders === true)) return fail(409, 'not_ready', 'This pack is not out yet. No payment was taken.');
    const mine = accessFrom(await ordersOf(env, ctx, who.uid), now, at);
    if (pack.assets.every((a) => mine[a])) return fail(409, 'already_yours', 'You already have this. Press play below.');
    if (pack.limited && limitedSold(await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'pack', b.pack, 300), now) >= CALL_MONTHLY_MAX) return fail(409, 'full', 'All private calls for this month are taken. No payment was taken. Please try again next month.');
    const id = newCinemaOrderId(deps.randomBytes(12)), made = new Date(now).toISOString(), totalPaise = pricePaise(pack, now, at);
    const doc = { orderId: id, uid: who.uid, email: who.email, name, phone, pack: b.pack, label: TITLE.name + ' · ' + pack.label, totalPaise, currency: 'INR', status: 'awaiting_payment', cashfreeOrderId: id, environment: isLive(env) ? 'live' : 'sandbox', ...(now < at ? { preorder: true } : {}), createdAt: made, updatedAt: made };
    if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaOrders', id, doc))) return fail(503, 'not_saved', 'Please try again. No payment was taken.');
    let res, d = {};
    try {
      res = await deps.fetchImpl(cfUrl(env, '/pg/orders'), { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify({
        order_id: id, order_amount: totalPaise / 100, order_currency: 'INR', customer_details: { customer_id: id, customer_name: name, customer_phone: phone, customer_email: who.email },
        order_meta: { return_url: PAGE + '?order_id=' + id, notify_url: API + '/cinema/cashfree/webhook' }, order_note: 'RoamWise cinema ' + id }) });
      d = await res.json();
    } catch (_) { res = null; }
    if (!res || !res.ok || !d.payment_session_id) {
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id, { status: 'payment_setup_failed' }).catch(() => {});
      return fail(502, 'payment_failed', 'Could not start the payment. No money was taken. Please try again.');
    }
    return json({ orderId: id, totalPaise, payment_session_id: d.payment_session_id, environment: isLive(env) ? 'production' : 'sandbox' });
  }

  /* A group pass: no payment. It writes a paid order at Rs 0 that carries the code, so access, refunds and reviews work as for any other order. */
  async function redeem(request, env, ctx, who) {
    const b = await body(request), code = passCode(b.code), name = clean(b.name, 80) || 'Guest';
    if (!code) return fail(422, 'invalid_code', 'Enter the pass code as it was given to you.');
    if (!who.email) return fail(422, 'email_needed', 'Please sign in with an account that has an email address.');
    if (!(await isOpen(env, ctx))) return fail(503, 'closed', 'The cinema is not open yet.');
    const now = deps.now(), pass = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaPasses/' + code);
    if (!passUsable(pass, now)) return fail(404, 'invalid_code', 'That pass code is not valid, or it has ended.');
    const orders = await ordersOf(env, ctx, who.uid);
    if (orders.some((o) => o.passCode === code)) return fail(409, 'already_used', 'This account has already used that pass.');
    if (accessFrom(orders, now, await opens(env, ctx))[TITLE.id]) return fail(409, 'already_yours', 'You already have the film. Keep the pass for a friend.');
    const used = (await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaOrders', 'passCode', code, Math.min(Number(pass.max) + 20, 1000))).filter((o) => o.status === 'paid').length;
    if (used >= Number(pass.max)) return fail(409, 'full', 'All the passes on this code have been used.');
    const id = newCinemaOrderId(deps.randomBytes(12)), at = new Date(now).toISOString();
    const doc = { orderId: id, uid: who.uid, email: who.email, name, phone: '', pack: 'film', label: TITLE.name + ' · ' + clean(pass.label, 60), totalPaise: 0, currency: 'INR', status: 'paid', paidAt: at,
      passCode: code, via: 'pass', environment: isLive(env) ? 'live' : 'sandbox', createdAt: at, updatedAt: at };
    if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaOrders', id, doc))) return fail(503, 'not_saved', 'Please try again.');
    return json({ ok: true, orderId: id, message: 'Your pass is added. The film is under "Yours to watch".' });
  }

  async function status(env, ctx, who, id) {
    const o = CINEMA_ORDER_RE.test(id) ? await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id) : null;
    if (!o || o.uid !== who.uid) return fail(404, 'not_found', 'We could not find this order on your account.');
    const s = o.status === 'awaiting_payment' ? await settle(env, ctx, id, o) : o.status;
    if (s === 'integrity_failed') return fail(409, s, 'We could not match this payment to your order. Please contact us with order ' + id + '.');
    return json({ orderId: id, status: s === 'unverified' ? 'awaiting_payment' : s, label: o.label });
  }

  /* Valid access plus the active screen. Returns the end time in ms, or a refusal Response. */
  async function gate(env, ctx, who, asset, sid) {
    const [orders, screen] = await Promise.all([ordersOf(env, ctx, who.uid), sid == null ? null : deps.getDoc(env, ctx.t, ctx.p, screenPath(who.uid))]);
    const now = deps.now(), at = await opens(env, ctx), end = accessFrom(orders, now, at)[asset];
    if (!end) return { refuse: fail(402, 'no_access', 'This account does not have access, or the time has ended.') };
    if (asset === TITLE.id && now < at) return { refuse: fail(403, 'not_yet', 'Your ticket is booked. The film opens at the premiere, and your 48 hours start then.') };
    if (sid != null && (!screen || !sid || screen.sid !== sid || screen.asset !== asset)) return { refuse: fail(409, 'other_screen', 'This is now playing on another screen. Press play to watch here.') };
    return { end };
  }

  async function session(request, env, ctx, who) {
    const asset = String((await body(request)).asset || '');
    if (!assetById(asset) || ASSETS[asset].kind !== 'video') return fail(404, 'not_found', 'That title is not available.');
    const g = await gate(env, ctx, who, asset, null);
    if (g.refuse) return g.refuse;
    if (!env.WALLET_LINK_SECRET || !(await ready(env, asset))) return fail(409, 'not_ready', 'This is not available yet.');
    const sid = hex(deps.randomBytes(12)), now = deps.now();
    await deps.updateDoc(env, ctx.t, ctx.p, screenPath(who.uid), { sid, asset, at: new Date(now).toISOString() });
    const t = await signLink(env.WALLET_LINK_SECRET, 'cinema', asset, Math.min(now + LINK_MS, g.end));
    return json({ sid, src: API + '/cinema/hls/' + asset + '/master.m3u8?t=' + t, stamp: who.email || who.uid.slice(0, 10), endsAt: new Date(g.end).toISOString() });
  }

  async function hls(request, env, path) {
    const m = /^cinema\/hls\/([a-z0-9-]+)\/(?:(master)\.m3u8|(\d{3,4}p)\.m3u8|(\d{3,4}p)\/(\d{1,5})\.ts)$/.exec(path);
    if (!m || !assetById(m[1])) return fail(404, 'not_found');
    const t = new URL(request.url).searchParams.get('t') || '';
    if (!(await verifyLink(env.WALLET_LINK_SECRET, 'cinema', m[1], t, deps.now()))) return fail(403, 'link_expired', 'Press play again.');
    const man = await manifest(env, m[1]);
    if (!man) return fail(404, 'not_found');
    const list = (s) => new Response(s, { headers: { 'content-type': 'application/vnd.apple.mpegurl', ...PRIVATE } });
    if (m[2]) return list(masterPlaylist(man, t));
    const v = man.variants.find((x) => x.name === (m[3] || m[4]));
    if (!v) return fail(404, 'not_found');
    if (m[3]) return list(variantPlaylist(v, m[1], t, API + '/cinema/key/'));
    const o = Number(m[5]) < v.segments.length ? await env.MEDIA.get('cinema/' + m[1] + '/' + v.name + '/' + Number(m[5]) + '.ts') : null;
    return o ? new Response(o.body, { headers: { 'content-type': 'application/octet-stream', ...PRIVATE, 'cache-control': 'private, max-age=600' } }) : fail(404, 'not_found');
  }

  async function key(request, env, ctx, who, path) {
    const m = /^cinema\/key\/([a-z0-9-]+)\/(\d{3,4}p)\/(\d{1,4})$/.exec(path);
    const man = m && assetById(m[1]) ? await manifest(env, m[1]) : null, v = man && man.variants.find((x) => x.name === m[2]);
    if (!v || Number(m[3]) * KEY_EVERY >= v.segments.length) return fail(404, 'not_found');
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
    const paid = orders.filter((o) => o.status === 'paid').sort((x, y) => String(y.paidAt).localeCompare(String(x.paidAt)))[0], state = media.length ? 'pending' : r.status;
    await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + encodeURIComponent(who.uid), { uid: who.uid, name: reviewName(paid && paid.name), stars: r.stars, text: r.text, media: media.map((k) => k.slice(15)), status: state, at: new Date(deps.now()).toISOString() });
    await drop(env, stored.filter((f) => !media.includes(f.key)));
    memo.delete('reviews');
    return json({ ok: true, status: state, message: state === 'published' ? 'Thank you. Your review is up.' : 'Thank you. Your review will appear after we check it.' });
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
      if (!/^[\w-]{1,128}$/.test(id) || !['published', 'hidden'].includes(b.status)) return fail(422, 'invalid', 'Choose publish or hide.');
      if (!(await deps.getDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + id))) return fail(404, 'not_found', 'That review is gone.');
      await deps.updateDoc(env, ctx.t, ctx.p, 'cinemaReviews/' + id, { status: b.status, checkedBy: who.email, checkedAt: new Date(deps.now()).toISOString() });
      memo.delete('reviews');
      return json({ ok: true });
    }
    const list = []; for (const st of ['pending', 'published', 'hidden']) list.push(...await deps.queryEqualsString(env, ctx.t, ctx.p, 'cinemaReviews', 'status', st, 100));
    return json({ reviews: await Promise.all(list.map(async (r) => ({ id: r.uid, name: r.name, stars: r.stars, text: r.text, status: r.status, at: r.at,
      media: await Promise.all((r.media || []).map(async (f) => ({ video: /\/v-/.test(f), url: API + '/cinema/review/media/' + f + '?t=' + await signLink(env.WALLET_LINK_SECRET, 'cinema-review-media', 'cinema-reviews/' + f, deps.now() + 3600000) }))) }))) });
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
    if (e.type !== 'PAYMENT_SUCCESS_WEBHOOK' || !CINEMA_ORDER_RE.test(id)) return Response.json({ ok: true, ignored: true });
    const ctx = await deps.context(env), o = await deps.getDoc(env, ctx.t, ctx.p, 'cinemaOrders/' + id);
    if (!o || o.status !== 'awaiting_payment') return Response.json({ ok: true, ignored: true });
    const s = await settle(env, ctx, id, o);
    return Response.json({ ok: s === 'paid', state: s }, { status: s === 'unverified' ? 503 : s === 'integrity_failed' ? 409 : 200 });
  }

  return async function handleCinema(request, env, path) {
    const get = request.method === 'GET', post = request.method === 'POST';
    try {
      if (path === 'cinema/cashfree/webhook') return await webhook(request, env);
      if (path === 'cinema/catalogue' && get) return await catalogue(env);
      if (path.startsWith('cinema/hls/') && get) return await hls(request, env, path);
      if (path === 'cinema/reviews' && get) return await reviews(env);
      if (path.startsWith('cinema/review/media/') && get) return await showMedia(request, env, path.slice(20));
      const who = await viewer(request, env);
      if (!who) return fail(401, 'unauthorized', 'Please sign in.');
      const ctx = await deps.context(env);
      if (path === 'cinema/order' && post) return await order(request, env, ctx, who);
      if (path === 'cinema/redeem' && post) return await redeem(request, env, ctx, who);
      const st = /^cinema\/order\/([^/]+)\/status$/.exec(path);
      if (st && get) return await status(env, ctx, who, st[1]);
      if (path === 'cinema/me' && get) {
        const now = deps.now(), at = await opens(env, ctx), a = accessFrom(await ordersOf(env, ctx, who.uid), now, at);
        return json({ email: who.email, access: Object.entries(a).map(([id, end]) => ({ id, kind: ASSETS[id].kind, label: ASSETS[id].label, endsAt: new Date(end).toISOString(), opensAt: id === TITLE.id && now < at ? new Date(at).toISOString() : null })) });
      }
      if (path === 'cinema/session' && post) return await session(request, env, ctx, who);
      if (path === 'cinema/review' && post) return await review(request, env, ctx, who);
      if (path === 'cinema/review/media' && request.method === 'PUT') return await upload(request, env, ctx, who);
      if (path === 'cinema/admin/reviews' && (get || post)) return await moderate(request, env, ctx, who);
      if (path === 'cinema/call' && post) return await call(request, env, ctx, who);
      if (path === 'cinema/beat' && post) { const b = await body(request), g = await gate(env, ctx, who, String(b.asset || ''), String(b.sid || '')); return g.refuse || json({ ok: true }); }
      if (path.startsWith('cinema/key/') && get) return await key(request, env, ctx, who, path);
      if (path === 'cinema/notes' && get) {
        const g = await gate(env, ctx, who, TITLE.id + '-prompts', null), n = g.refuse ? '' : await notes(env);
        return g.refuse || (n ? json({ text: stampNotes(n, who.email || who.uid) }) : fail(409, 'not_ready', 'The notes are not available yet.'));
      }
    } catch (_) { return fail(503, 'unavailable', 'The cinema is temporarily unavailable. Please try again.'); }
    return fail(404, 'not_found');
  };
}
export const handleCinema = createCinemaHandler();
