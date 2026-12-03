/* Custom-design and bulk-order requests (founder decision, 3 Dec 2026).
 *   POST /shop/request (multipart form): kind = custom | bulk, name, phone, email, product, qty, sizes, notes,
 *        art (image, custom only; PNG / JPG / WEBP, <= 15 MB). The buyer confirms they own the art.
 *   Stored privately in R2 RECORDS shop-requests/<id>.json (+ the art file). The founder gets one email with
 *   everything, a signed 30-day link to the art, a one-tap WhatsApp reply to the buyer, and the price guide.
 *   GET /shop/request-art?id=&t=: the art, only with that signed link.
 * Nothing is charged here: the founder (or a later automated step) sends the quote. Max 5 requests per hour
 * per visitor. No art is shown publicly or sold before the founder approves it. */
import { sendMail } from './mailer.js';
import { signLink, verifyLink } from './wallet-core.js';
import { PRODUCT_TYPES, maxDiscountFor } from './shop-engine-core.js';
import { BULK } from './shop-discount.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const ART = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const MAX_ART = 15 * 1024 * 1024;
const ID = /^RQ-[A-HJKMNP-Z2-9]{10}$/;
const ALPHA = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const cors = { 'Access-Control-Allow-Origin': '*' };
const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...cors } });
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, n);

export function validateRequest(f) {
  const kind = f.kind === 'bulk' ? 'bulk' : f.kind === 'custom' ? 'custom' : null;
  if (!kind) return { error: 'Choose custom design or bulk order.' };
  const r = { kind, name: clean(f.name, 80), phone: clean(f.phone, 16).replace(/[^\d+]/g, ''), email: clean(f.email, 120).toLowerCase(),
    product: clean(f.product, 40), qty: Math.floor(Number(f.qty) || 0), sizes: clean(f.sizes, 200), notes: clean(f.notes, 1500),
    org: clean(f.org, 120), deadline: clean(f.deadline, 40) };
  if (r.name.length < 2) return { error: 'Please enter your name.' };
  if (!/^(\+?91)?[6-9]\d{9}$/.test(r.phone)) return { error: 'Please enter a valid Indian mobile number.' };
  if (!/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(r.email)) return { error: 'Please enter a valid email.' };
  if (!(r.qty >= 1 && r.qty <= 5000)) return { error: 'Quantity must be between 1 and 5,000.' };
  if (kind === 'bulk' && r.qty < 10) return { error: 'Bulk orders start at 10 items. For fewer, just add them to your bag.' };
  if (kind === 'custom' && f.rights !== 'yes') return { error: 'Please confirm you own the rights to this artwork.' };
  return { value: r };
}

/* Price guide for the founder's quote: standard price, bulk price for this quantity, and the floor. */
export function priceGuide(product, qty) {
  const key = Object.keys(PRODUCT_TYPES).find((k) => k === product || PRODUCT_TYPES[k].label.toLowerCase() === String(product).toLowerCase());
  if (!key) return 'Pick the product in the reply; prices follow the shop price list.';
  const p = PRODUCT_TYPES[key].pricePaise / 100;
  const bulk = (BULK.find(([min]) => qty >= min) || [0, 0])[1];
  const floor = Math.round(p * (1 - maxDiscountFor(key, PRODUCT_TYPES[key].pricePaise)));
  return `${PRODUCT_TYPES[key].label}: Rs ${p} each; bulk price for ${qty}: ${bulk ? Math.round(p * (1 - bulk)) + ' each (' + Math.round(bulk * 100) + '% off)' : 'n/a (under 10)'}; lowest price that keeps 20% profit: Rs ${floor} each. Custom art: add Rs 99 per order for file preparation if needed.`;
}

export async function handleShopRequest(request, env, deps = {}) {
  if (request.method !== 'POST') return out({ error: 'method_not_allowed' }, 405);
  if (!env.RECORDS) return out({ error: 'not_configured', message: 'Requests are not open yet. Please message us on WhatsApp.' }, 503);
  const ip = request.headers.get('cf-connecting-ip') || 'anon';
  if (deps.overLimit && await deps.overLimit('shopreq', await deps.hash(ip), 5, 3600)) return out({ error: 'too_many', message: 'Too many requests. Please try again in an hour or message us on WhatsApp.' }, 429);
  let form;
  try { form = await request.formData(); } catch (_) { return out({ error: 'invalid_form', message: 'Could not read the form.' }, 400); }
  const f = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === 'string'));
  const v = validateRequest(f);
  if (v.error) return out({ error: 'invalid', message: v.error }, 422);
  const r = v.value;
  const rnd = deps.randomBytes || ((n) => crypto.getRandomValues(new Uint8Array(n)));
  const b = rnd(10); let id = 'RQ-'; for (let i = 0; i < 10; i++) id += ALPHA[b[i] % ALPHA.length];
  const art = form.get('art');
  let artKey = null;
  if (r.kind === 'custom') {
    if (!art || typeof art === 'string' || !ART[art.type]) return out({ error: 'art_missing', message: 'Please attach your design as PNG, JPG or WEBP.' }, 422);
    if (art.size > MAX_ART) return out({ error: 'art_too_big', message: 'Your design is over 15 MB. Please send a smaller file.' }, 413);
    artKey = `shop-requests/${id}/art.${ART[art.type]}`;
    await env.RECORDS.put(artKey, await art.arrayBuffer(), { httpMetadata: { contentType: art.type } });
  }
  const now = deps.now ? deps.now() : new Date();
  const rec = { id, ...r, artKey, status: 'new', createdAt: now.toISOString() };
  await env.RECORDS.put(`shop-requests/${id}.json`, JSON.stringify(rec), { httpMetadata: { contentType: 'application/json' } });
  const secret = env.WALLET_LINK_SECRET;
  const artLink = artKey && secret ? `${API}/shop/request-art?id=${id}&t=${await signLink(secret, 'shopart', id, now.getTime() + 30 * 86400000)}` : '';
  const wa = 'https://wa.me/' + (r.phone.length === 10 ? '91' + r.phone : r.phone.replace('+', '')) + '?text=' + encodeURIComponent(`Namaste ${r.name}! Thank you for your RoamWise ${r.kind === 'bulk' ? 'bulk order' : 'custom design'} request ${id}. `);
  const text = [`New ${r.kind === 'bulk' ? 'BULK ORDER' : 'CUSTOM DESIGN'} request ${id}`, '',
    `Name: ${r.name}${r.org ? ' (' + r.org + ')' : ''}`, `Phone: ${r.phone}`, `Email: ${r.email}`,
    `Product: ${r.product || '-'}   Quantity: ${r.qty}   Sizes: ${r.sizes || '-'}`, `Needed by: ${r.deadline || '-'}`, `Notes: ${r.notes || '-'}`,
    artLink ? `Artwork (private, 30 days): ${artLink}` : '', '', 'Price guide: ' + priceGuide(r.product, r.qty), '',
    `Reply on WhatsApp: ${wa}`, `Or reply to ${r.email}.`, '',
    'Check custom art before quoting: no logos, characters or photos the buyer does not own, nothing hateful or adult.'].filter((x) => x !== null).join('\n');
  try { await (deps.sendMail || sendMail)(env, { to: 'founder@roamwise.co.in', subject: `RoamWise ${r.kind === 'bulk' ? 'bulk order' : 'custom design'} request ${id} · ${r.qty} × ${r.product || 'item'}`, text, html: '<pre style="font:14px/1.5 system-ui;white-space:pre-wrap">' + text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/(https:\/\/[^\s]+)/g, '<a href="$1">$1</a>') + '</pre>' }); } catch (_) { /* stored anyway */ }
  try { await (deps.sendMail || sendMail)(env, { to: r.email, subject: `We got your RoamWise request ${id}`, text: `Namaste ${r.name},\n\nThank you! We have your ${r.kind === 'bulk' ? 'bulk order' : 'custom design'} request (${id}: ${r.qty} × ${r.product || 'item'}). We will send your price and a mockup on WhatsApp or email, usually within a day. Nothing is charged until you approve and pay.\n\nWarm regards,\nMohit Pandey\nFounder, RoamWise\nroamwise.co.in`, html: '<p>Namaste ' + r.name.replace(/&/g, '&amp;').replace(/</g, '&lt;') + ',</p><p>Thank you! We have your ' + (r.kind === 'bulk' ? 'bulk order' : 'custom design') + ' request <b>' + id + '</b> (' + r.qty + ' &times; ' + (r.product || 'item').replace(/&/g, '&amp;').replace(/</g, '&lt;') + '). We will send your price' + (r.kind === 'custom' ? ' and a mockup' : '') + ' on WhatsApp or email, usually within a day. Nothing is charged until you approve and pay.</p><p>Warm regards,<br><b>Mohit Pandey</b><br>Founder, RoamWise<br><a href="https://www.roamwise.co.in/shop/">roamwise.co.in/shop</a></p>' }); } catch (_) { /* fine */ }
  return out({ ok: true, id, message: `Thank you! Request ${id} is with us. We will send your price${r.kind === 'custom' ? ' and a mockup' : ''} on WhatsApp or email, usually within a day.` });
}

export async function handleShopRequestArt(request, env, nowMs = Date.now()) {
  const u = new URL(request.url); const id = u.searchParams.get('id') || '';
  if (!ID.test(id) || !env.RECORDS || !await verifyLink(env.WALLET_LINK_SECRET, 'shopart', id, u.searchParams.get('t'), nowMs)) return new Response('Not found', { status: 404 });
  const rec = await env.RECORDS.get(`shop-requests/${id}.json`);
  const key = rec && JSON.parse(await rec.text()).artKey;
  const o = key && await env.RECORDS.get(key);
  if (!o) return new Response('Not found', { status: 404 });
  return new Response(o.body, { headers: { 'Content-Type': (o.httpMetadata && o.httpMetadata.contentType) || 'application/octet-stream', 'Cache-Control': 'private, no-store', 'Content-Disposition': `inline; filename="${id}-art"`, 'X-Content-Type-Options': 'nosniff' } });
}
