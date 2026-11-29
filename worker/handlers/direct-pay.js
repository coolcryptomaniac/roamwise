/* ============================================================================
   worker/handlers/direct-pay.js — Cashfree checkout for the two pages that used to say "pay by UPI and email us"
   ============================================================================
   Featured slots (/feature/):
     POST /featured/order            { tier: 500|1000|2000, name, kind, town, desc, link, email, phone } → checkout
     PUT  /featured/photo?order=&k=  one photo (JPG/PNG/WebP ≤ 5 MB) for the card, before paying
     GET  /featured/status?order=    confirms with Cashfree; on PAID the slot is checked and goes live by itself
     GET  /featured                  public: live Featured cards for the home page strip (KV, no Firestore read)
     GET  /featured/decide?o=&a=&t=  founder's signed one-tap Approve / Refund for the rare slot that needs a look
   Agreed amounts (/pay/):
     POST /pay/agreed                { amount, purpose, name, email, phone } → checkout (₹100 – ₹2,00,000)
     GET  /pay/status?order=
   Both: POST /directpay/cashfree/webhook (signature-verified), receipts by email, payments/<order> for the GST sweep.

   Automatic go-live for Featured: paid amount matches, the link is a public https page that answers, and the text has
   no links, phone numbers or obvious spam. Anything else waits for the founder's one tap; with no answer in 72 h the
   payment is refunded automatically (runDirectPayDaily). Slots end on their own at the end date.
   ========================================================================= */
import { json } from '../lib/http.js';
import { cfBase, cfHeaders, cfConfigured, cfRefund } from '../lib/cashfree-pg.js';
import { verifyCashfreeWorkerWebhook } from '../lib/cashfree-booking-webhook-verify.js';
import { inclusiveTax } from '../lib/principal-tax.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { sendMail } from '../lib/mailer.js';
import { realDeps, randomId, hmac, FOUNDER, API, SITE } from '../lib/onboard-store.js';
import { sniffImage } from './partner-media.js';

export const TIERS = { 500: { days: 7, tier: 1, label: 'Spotlight' }, 1000: { days: 15, tier: 2, label: 'Prime' }, 2000: { days: 30, tier: 3, label: 'Top' } };
const KINDS = ['Stay', 'Painting artist', 'Creator', 'Music artist', 'Transport', 'College', 'Local business'];
const ID_RE = /^(fea|agr|rsc|con)_[A-Z0-9]{16}$/;
const DAY = 86400000;
const TTL = { expirationTtl: 60 * 60 * 24 * 400 };
const clip = (s, n) => String(s == null ? '' : s).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const istDate = (ms) => new Date(ms + 19800000).toISOString().slice(0, 10);

export function cleanFeatured(b) {
  const t = TIERS[Number(b.tier)], errors = [];
  const v = { tier: Number(b.tier), name: clip(b.name, 60), kind: KINDS.includes(b.kind) ? b.kind : '', town: clip(b.town, 40), desc: clip(b.desc, 110), link: clip(b.link, 300), email: clip(b.email, 120).toLowerCase(), phone: String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 15) };
  if (!t) errors.push('Choose a slot.');
  if (v.name.length < 2) errors.push('Add the name to show.');
  if (!v.kind) errors.push('Choose what you are.');
  if (v.town.length < 2) errors.push('Add your town.');
  if (v.desc.length < 10) errors.push('Add one line about what you offer.');
  if (!/^https:\/\/[^\s/]+\.[^\s]+$/.test(v.link)) errors.push('Add a public https link we can check (Instagram, website or Google Maps).');
  if (!/^\S+@\S+\.\S+$/.test(v.email)) errors.push('Add your email for the receipt.');
  if (!/^\+?\d{10,15}$/.test(v.phone)) errors.push('Add your phone number.');
  return { ok: !errors.length, errors, value: v, tier: t };
}
/* Text that should go to a person before it is shown on the home page. */
export function needsLook(v) {
  const text = [v.name, v.town, v.desc].join(' ');
  if (/https?:|www\.|\.com\b|@|\d{6,}|(\d[\s-]?){10}/i.test(text)) return 'contact details or links in the card text';
  if (/\b(casino|bet(ting)?|loan|crypto|forex|escort|xxx|adult|guaranteed returns?|lottery)\b/i.test(text)) return 'restricted category words';
  if (/(.)\1{5,}/.test(text) || (text.replace(/[^A-Z]/g, '').length > 25 && text === text.toUpperCase())) return 'looks like spam';
  return '';
}

async function cfOrder(env, id, amount, note, customer, returnUrl) {
  const body = { order_id: id, order_amount: amount, order_currency: 'INR', order_note: note.slice(0, 200),
    customer_details: { customer_id: id, customer_name: customer.name.slice(0, 100) || 'RoamWise customer', customer_email: customer.email, customer_phone: customer.phone.replace(/^\+?91/, '').slice(-10) },
    order_meta: { return_url: returnUrl, notify_url: API + '/directpay/cashfree/webhook' } };
  let res, d = {};
  try { res = await fetch(cfBase(env) + '/pg/orders', { method: 'POST', headers: cfHeaders(env, { 'x-request-id': id, 'x-idempotency-key': id }), body: JSON.stringify(body) }); d = await res.json().catch(() => ({})); } catch (_) { res = null; }
  return res && res.ok && d.payment_session_id ? d.payment_session_id : '';
}
const getRec = (env, id) => env.RW_KV.get('dpay:' + id, 'json');
const putRec = (env, r) => env.RW_KV.put('dpay:' + r.id, JSON.stringify(r), TTL);

async function settle(env, rec, deps = {}) {
  if (['paid', 'live', 'held', 'refunded', 'ended'].includes(rec.status)) return rec;
  let d; try { const r = await (deps.fetch || fetch)(cfBase(env) + '/pg/orders/' + rec.id, { headers: cfHeaders(env) }); if (!r.ok) return rec; d = await r.json(); } catch (_) { return rec; }
  if (d.order_id !== rec.id || d.order_currency !== 'INR' || Math.round(Number(d.order_amount) * 100) !== rec.amount * 100) { rec.integrityFlag = true; await putRec(env, rec); return rec; }
  if (d.order_status !== 'PAID') return rec;
  const send = deps.sendMail || sendMail, nowMs = Date.now();
  rec.status = 'paid'; rec.paidAt = new Date(nowMs).toISOString();
  await putRec(env, rec);
  if (rec.kind !== 'rescue') try {
    const fs = realDeps(env); if (fs.configured()) await fs.create('payments', rec.id, { id: rec.id, provider: 'cashfree', providerRef: rec.id, amountINR: rec.amount, paidAt: rec.paidAt, status: 'paid', currency: 'INR', email: rec.email, customerName: rec.name, product: { featured: 'featured_slot', agreed: 'agreed_payment', rescue: 'stay_topup', contribution: 'voluntary_contribution' }[rec.kind] || 'agreed_payment',
      tax: inclusiveTax(rec.amount, { rate: 0.18, sac: '998365', service: 'platform_listing', label: rec.kind === 'featured' ? 'Featured placement: ' + rec.label + ' (' + rec.days + ' days)' : rec.kind === 'contribution' ? 'Voluntary contribution (no service in return)' : rec.kind === 'rescue' ? 'Stay upgrade top-up: ' + rec.purpose : 'Agreed payment: ' + rec.purpose }) });
  } catch (_) { /* invoice sweep can be re-run from admin */ }
  if (rec.kind === 'rescue') {
    const { performSwitch } = await import('./stay-rescue.js');
    const parent = await env.RW_KV.get('stayorder:' + rec.parentId, 'json');
    const s = parent ? await performSwitch(env, parent, rec.alt, rec.amount, deps) : { ok: false };
    if (!s.ok) { await refund(env, rec, 'switch no longer possible', deps); return rec; }
    rec.status = 'live'; await putRec(env, rec);
    return rec;
  }
  if (rec.kind === 'contribution') {
    await send(env, { to: rec.email, subject: 'Thank you for supporting RoamWise', text: ['Namaste ' + rec.name + ',', '', 'Thank you for your voluntary contribution of ₹' + rec.amount.toLocaleString('en-IN') + '. It helps keep RoamWise running and supports our community work in the hills.', 'It is a voluntary payment to RoamWise (a business, not a charity), so it is not tax-deductible and does not change your plan or ranking.', 'Reference: ' + rec.id + '. Your GST invoice follows by email.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
    return rec;
  }
  if (rec.kind === 'agreed') {
    await send(env, { to: rec.email, subject: 'Payment received: ₹' + rec.amount.toLocaleString('en-IN'), text: ['Namaste ' + rec.name + ',', '', 'We have received ₹' + rec.amount.toLocaleString('en-IN') + ' for: ' + rec.purpose + '.', 'Reference: ' + rec.id + '. Your GST invoice follows by email.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
    await send(env, { to: FOUNDER, subject: 'Agreed payment ₹' + rec.amount + ': ' + rec.purpose.slice(0, 60), text: rec.name + ' · ' + rec.email + ' · ' + rec.phone + '\n' + rec.purpose + '\nOrder ' + rec.id });
    return rec;
  }
  /* Featured: automatic go-live when nothing needs a look. */
  let why = needsLook(rec.card);
  if (!why) { try { const r = await (deps.fetch || fetch)(rec.card.link, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'RoamWise-LinkCheck/1.0' } }); if (r.status >= 400 && r.status !== 403 && r.status !== 429) why = 'the link did not open (HTTP ' + r.status + ')'; } catch (_) { why = 'the link did not open'; } }
  if (why) {
    rec.status = 'held'; rec.heldWhy = why; rec.heldAt = rec.paidAt; await putRec(env, rec);
    const L = async (a) => API + '/featured/decide?o=' + rec.id + '&a=' + a + '&t=' + await signLink(env.WALLET_LINK_SECRET, 'decide', rec.id + ':' + a, nowMs + 4 * DAY);
    await send(env, { to: FOUNDER, subject: 'Featured slot needs one look: ' + rec.card.name, text: [rec.label + ' · ₹' + rec.amount + ' · ' + rec.days + ' days', 'Card: ' + rec.card.name + ' · ' + rec.card.kind + ' · ' + rec.card.town, rec.card.desc, 'Link: ' + rec.card.link, rec.photo ? 'Photo: ' + rec.photo : 'No photo', 'Why held: ' + why, '', 'Approve (goes live now): ' + await L('approve'), 'Refund: ' + await L('refund'), '', 'No answer in 72 hours refunds the buyer automatically.'].join('\n') });
    await send(env, { to: rec.email, subject: 'Payment received: Featured ' + rec.label, text: ['Namaste ' + rec.name + ',', '', 'Thank you. We received ₹' + rec.amount + ' for a ' + rec.days + '-day ' + rec.label + ' slot.', 'Your card needs a quick check (' + why + '). It goes live within 72 hours, or your money comes back automatically.', 'Reference: ' + rec.id + '.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
    return rec;
  }
  return publish(env, rec, deps);
}

async function publish(env, rec, deps = {}) {
  const nowMs = Date.now(), from = istDate(nowMs), until = istDate(nowMs + (rec.days - 1) * DAY);
  rec.status = 'live'; rec.liveFrom = from; rec.until = until; await putRec(env, rec);
  const live = ((await env.RW_KV.get('featured:live', 'json')) || []).filter((x) => x.until >= istDate(nowMs) && x.id !== rec.id);
  live.push({ id: rec.id, name: rec.card.name, kind: rec.card.kind, town: rec.card.town, desc: rec.card.desc, href: rec.card.link, photo: rec.photo || '', tier: rec.tier, until });
  await env.RW_KV.put('featured:live', JSON.stringify(live.slice(-60)));
  await (deps.sendMail || sendMail)(env, { to: rec.email, subject: 'You are featured on RoamWise until ' + until, text: ['Namaste ' + rec.name + ',', '', 'Your ' + rec.label + ' card is live on the RoamWise home page from today until ' + until + ': ' + SITE + '/', 'It ends on its own on the end date. Reference: ' + rec.id + '. Your GST invoice follows by email.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
  return rec;
}

async function refund(env, rec, reason, deps = {}) {
  if (rec.status === 'refunded') return rec;
  const r = await cfRefund(env, { orderId: rec.id, amount: rec.amount, refundId: ('dprf_' + rec.id.slice(4)).slice(0, 40), note: 'RoamWise refund: ' + reason }, deps.fetch);
  if (!r.ok) { rec.refundError = r.error; await putRec(env, rec); return rec; }
  rec.status = 'refunded'; rec.refundedAt = new Date().toISOString(); rec.refundReason = reason; await putRec(env, rec);
  try { const fs = realDeps(env); if (fs.configured()) await fs.patch('payments/' + rec.id, { refundedINR: rec.amount, refundedAt: rec.refundedAt, refundReason: reason }); } catch (_) { /* no invoice yet */ }
  await (deps.sendMail || sendMail)(env, { to: rec.email, subject: 'Refund started: ₹' + rec.amount, text: 'Namaste ' + rec.name + ',\n\nWe have refunded ₹' + rec.amount + ' (reference ' + rec.id + '). It reaches the way you paid in 5–7 working days.\n\nWarm regards,\nMohit Pandey\nFounder, RoamWise' });
  return rec;
}

const page = (title, msg) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + '</title><body style="font:17px system-ui;background:#080B18;color:#F2EEF7;padding:28px;max-width:560px;margin:auto"><h1 style="color:#E8BA6C">' + title + '</h1><p>' + msg + '</p>', { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function handleDirectPay(request, env, path, deps = {}) {
  if (!env.RW_KV) return json({ error: 'not_configured' }, 501);
  const url = new URL(request.url);
  if (path === 'featured' && request.method === 'GET') {
    const today = istDate(Date.now()), live = ((await env.RW_KV.get('featured:live', 'json')) || []).filter((x) => x.until >= today);
    return new Response(JSON.stringify({ items: live }), { headers: { 'content-type': 'application/json', 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*' } });
  }
  if (path === 'directpay/cashfree/webhook') {
    if (request.method !== 'POST' || !env.CASHFREE_SECRET_KEY) return json({ ok: false }, 405);
    const raw = new Uint8Array(await request.arrayBuffer());
    let ok = false; try { ok = await verifyCashfreeWorkerWebhook({ rawBody: raw, headers: request.headers, secret: env.CASHFREE_SECRET_KEY, now: () => Date.now() }); } catch (_) { return json({ ok: false }, 503); }
    if (!ok) return json({ ok: false }, 401);
    let ev; try { ev = JSON.parse(new TextDecoder().decode(raw)); } catch (_) { return json({ ok: false }, 400); }
    const id = ev && ev.data && ev.data.order && ev.data.order.order_id;
    if (!ID_RE.test(id || '') || /REFUND/.test(String(ev.type || ''))) return json({ ok: true });
    const rec = await getRec(env, id); if (rec) await settle(env, rec, deps);
    return json({ ok: true });
  }
  if (path === 'featured/decide' && request.method === 'GET') {
    const id = url.searchParams.get('o') || '', a = url.searchParams.get('a') || '', t = url.searchParams.get('t') || '';
    if (!ID_RE.test(id) || !['approve', 'refund'].includes(a) || !(await verifyLink(env.WALLET_LINK_SECRET, 'decide', id + ':' + a, t, Date.now()))) return page('Link not valid', 'This link has expired.');
    const rec = await getRec(env, id);
    if (!rec || rec.status !== 'held') return page('Already handled', 'This slot is ' + (rec ? rec.status : 'unknown') + '.');
    if (a === 'approve') { await publish(env, rec, deps); return page('Live', rec.card.name + ' is featured until ' + rec.until + '.'); }
    await refund(env, rec, 'not approved', deps); return page('Refunded', 'The buyer has been refunded and told.');
  }
  if (path === 'directpay/return' && request.method === 'GET') {
    const id = url.searchParams.get('order') || ''; if (!ID_RE.test(id)) return page('Not found', 'We could not find this payment.');
    const rec = await getRec(env, id); if (!rec) return page('Not found', 'We could not find this payment.');
    const r = await settle(env, rec, deps);
    return r.status === 'live' ? page('Switched and confirmed', 'Your stay is booked. Details are in your email.') : r.status === 'refunded' ? page('Refunded', 'That stay was just taken, so your top-up was refunded. Check your email for your other options.') : page('Payment pending', 'If money left your account it is confirmed automatically within an hour, or refunded.');
  }
  if ((path === 'featured/status' || path === 'pay/status' || path === 'contribute/status') && request.method === 'GET') {
    const id = url.searchParams.get('order') || ''; if (!ID_RE.test(id)) return json({ error: 'bad_order' }, 400);
    const rec = await getRec(env, id); if (!rec) return json({ error: 'not_found' }, 404);
    const r = await settle(env, rec, deps);
    return json({ order: id, status: r.status, until: r.until || '', heldWhy: r.heldWhy || '' });
  }
  if (path === 'featured/photo' && request.method === 'PUT') {
    const id = url.searchParams.get('order') || '', k = url.searchParams.get('k') || '';
    if (!ID_RE.test(id) || k !== await hmac(env.WALLET_LINK_SECRET || env.CASHFREE_SECRET_KEY || 'rw', 'fphoto|' + id)) return json({ error: 'not_found' }, 404);
    const rec = await getRec(env, id); if (!rec || rec.status !== 'created' || !env.MEDIA) return json({ error: 'closed' }, 409);
    const buf = new Uint8Array(await request.arrayBuffer());
    if (!buf.length || buf.length > 5 * 1024 * 1024) return json({ error: 'too_large', message: 'The photo must be 5 MB or smaller.' }, 413);
    const ext = sniffImage(buf); if (!ext) return json({ error: 'bad_type', message: 'Use a JPG, PNG or WebP photo.' }, 415);
    const key = 'featured/' + id + '.' + ext;
    await env.MEDIA.put(key, buf, { httpMetadata: { contentType: { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp' }[ext], cacheControl: 'public, max-age=31536000, immutable' } });
    rec.photo = API + '/media/f/' + key.slice(9); await putRec(env, rec);
    return json({ ok: true, photo: rec.photo });
  }
  if (path.startsWith('media/f/') && request.method === 'GET') {
    const key = 'featured/' + path.slice(8);
    if (!/^featured\/fea_[A-Z0-9]{16}\.(jpg|png|webp)$/.test(key) || !env.MEDIA) return new Response('Not found', { status: 404 });
    const o = await env.MEDIA.get(key); if (!o) return new Response('Not found', { status: 404 });
    return new Response(o.body, { headers: { 'content-type': o.httpMetadata.contentType, 'cache-control': 'public, max-age=31536000, immutable', 'access-control-allow-origin': '*' } });
  }
  if (request.method !== 'POST' || !['featured/order', 'pay/agreed', 'contribute'].includes(path)) return json({ error: 'not_found' }, 404);
  if (!cfConfigured(env)) return json({ error: 'payments_off', message: 'Online payment is not switched on yet. Nothing was charged.' }, 503);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 4000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
  if (path === 'featured/order') {
    const c = cleanFeatured(b); if (!c.ok) return json({ error: 'invalid', message: c.errors.join(' ') }, 422);
    const id = 'fea_' + randomId(16), v = c.value;
    const rec = { id, kind: 'featured', status: 'created', amount: v.tier, days: c.tier.days, tier: c.tier.tier, label: c.tier.label, name: v.name, email: v.email, phone: v.phone, card: { name: v.name, kind: v.kind, town: v.town, desc: v.desc, link: v.link }, createdAt: new Date().toISOString() };
    await putRec(env, rec);
    const sid = await cfOrder(env, id, v.tier, 'RoamWise Featured ' + c.tier.label + ' ' + c.tier.days + 'd', v, SITE + '/feature/?order=' + id);
    if (!sid) return json({ error: 'checkout_failed', message: 'Could not start the payment. Nothing was charged. Please try again.' }, 502);
    return json({ order: id, payment_session_id: sid, photoKey: await hmac(env.WALLET_LINK_SECRET || env.CASHFREE_SECRET_KEY || 'rw', 'fphoto|' + id), environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox' });
  }
  if (path === 'contribute') {
    const amount = Math.round(Number(b.amount)), name = clip(b.name, 80), email = clip(b.email, 120).toLowerCase(), phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 15), from = clip(b.from, 40);
    const errs = [];
    if (!Number.isInteger(amount) || amount < 10 || amount > 100000) errs.push('Choose an amount from ₹10 to ₹1,00,000.');
    if (name.length < 2) errs.push('Add your name.'); if (!/^\S+@\S+\.\S+$/.test(email)) errs.push('Add your email for the receipt.'); if (!/^\+?\d{10,15}$/.test(phone)) errs.push('Add your phone number.');
    if (b.voluntary !== true) errs.push('Please confirm this is a voluntary contribution.');
    if (errs.length) return json({ error: 'invalid', message: errs.join(' ') }, 422);
    const id = 'con_' + randomId(16), back = /^\/[a-z0-9/_-]{0,60}$/i.test(String(b.back || '')) ? b.back : '/';
    await putRec(env, { id, kind: 'contribution', status: 'created', amount, purpose: 'Voluntary contribution' + (from ? ' (' + from + ')' : ''), name, email, phone, createdAt: new Date().toISOString() });
    const sid = await cfOrder(env, id, amount, 'Voluntary contribution to RoamWise', { name, email, phone }, SITE + back + (back.includes('?') ? '&' : '?') + 'contribution=' + id);
    if (!sid) return json({ error: 'checkout_failed', message: 'Could not start the payment. Nothing was charged.' }, 502);
    return json({ order: id, payment_session_id: sid, environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox' });
  }
  const amount = Math.round(Number(b.amount)), purpose = clip(b.purpose, 140), name = clip(b.name, 80), email = clip(b.email, 120).toLowerCase(), phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 15);
  const errs = [];
  if (!Number.isInteger(amount) || amount < 100 || amount > 200000) errs.push('Enter the agreed amount (₹100 to ₹2,00,000).');
  if (purpose.length < 5) errs.push('Say what the payment is for (as agreed with RoamWise).');
  if (name.length < 2) errs.push('Add your name.'); if (!/^\S+@\S+\.\S+$/.test(email)) errs.push('Add your email for the receipt.'); if (!/^\+?\d{10,15}$/.test(phone)) errs.push('Add your phone number.');
  if (errs.length) return json({ error: 'invalid', message: errs.join(' ') }, 422);
  const id = 'agr_' + randomId(16);
  await putRec(env, { id, kind: 'agreed', status: 'created', amount, purpose, name, email, phone, createdAt: new Date().toISOString() });
  const sid = await cfOrder(env, id, amount, 'RoamWise: ' + purpose, { name, email, phone }, SITE + '/pay/?order=' + id);
  if (!sid) return json({ error: 'checkout_failed', message: 'Could not start the payment. Nothing was charged. Please try again.' }, 502);
  return json({ order: id, payment_session_id: sid, environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox' });
}

/* Daily: held Featured slots unanswered for 72 h are refunded; ended slots leave the live list. */
export async function runDirectPayDaily(env, deps = {}) {
  if (!env.RW_KV) return { refunded: 0 };
  let cursor, refunded = 0; const nowMs = Date.now();
  do {
    const pg = await env.RW_KV.list({ prefix: 'dpay:fea_', cursor });
    for (const k of pg.keys) {
      const rec = await env.RW_KV.get(k.name, 'json');
      if (rec && rec.status === 'held' && nowMs - Date.parse(rec.heldAt) > 72 * 3600000) { await refund(env, rec, 'not checked within 72 hours', deps); refunded++; }
      if (rec && rec.status === 'live' && rec.until < istDate(nowMs)) { rec.status = 'ended'; await putRec(env, rec); }
    }
    cursor = pg.list_complete ? undefined : pg.cursor;
  } while (cursor);
  const live = ((await env.RW_KV.get('featured:live', 'json')) || []).filter((x) => x.until >= istDate(nowMs));
  await env.RW_KV.put('featured:live', JSON.stringify(live));
  return { refunded };
}

/* Top-up for a rescued stay (stay-rescue.js): the guest pays only the part above RoamWise's 10% cover. */
export async function createTopUp(env, parent, opt) {
  if (!cfConfigured(env)) return { error: 'payments_off' };
  const id = 'rsc_' + randomId(16);
  const rec = { id, kind: 'rescue', status: 'created', amount: opt.guestPays, purpose: opt.property + ' ' + parent.checkin, parentId: parent.id, alt: opt.stay, name: String(parent.email || '').split('@')[0], email: parent.email, phone: String(parent.phone || ''), createdAt: new Date().toISOString() };
  await putRec(env, rec);
  const sid = await cfOrder(env, id, opt.guestPays, 'RoamWise stay switch: ' + opt.property, { name: rec.name, email: rec.email, phone: rec.phone }, API + '/directpay/return?order=' + id);
  return sid ? { order: id, payment_session_id: sid, environment: String(env.CASHFREE_ENV) === 'live' ? 'production' : 'sandbox' } : { error: 'checkout_failed' };
}
