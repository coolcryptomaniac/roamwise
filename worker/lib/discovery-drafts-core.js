/* worker/lib/discovery-drafts-core.js — turns REAL RoamWise content into notification DRAFTS (pure).

   Sources, all server-owned: the shop catalogue (code + live D1 products, with their real prices),
   the reviewed public discovery catalogue (signed stays, itineraries, packages) and verified offers
   in config/notificationOffers. Nothing here invents a discount, a price or availability.

   Output is only ever a notificationQueue draft with status 'queued' and source 'auto'. A draft is
   NEVER sent until an admin taps "Review & approve" (that tap is the content review), and even then
   only to users who switched the matching topic on (shop / travel / offers are all opt-in). */

const SITE = 'https://www.roamwise.co.in';
export const MAX_QUEUED_AUTO = 3;          // never pile up more unapproved auto drafts than this
export const NEW_PRODUCT_DAYS = 30;        // "New in the shop" only if D1 says it was added this recently
const DAY = 86400000;

const clip = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
export const safeId = (v) => String(v || '').toLowerCase().replace(/[^a-z0-9_-]/g, '-').slice(0, 90);
const rupees = (paise) => '₹' + Math.round(paise / 100).toLocaleString('en-IN');

/* FCM big-picture images must be https JPEG/PNG (SVG and WebP are not reliable on every device). */
export function imageOk(url) {
  try {
    const u = new URL(String(url || ''));
    return u.protocol === 'https:' && /\.(jpe?g|png)$/i.test(u.pathname) && !u.username && !u.password;
  } catch (_) { return false; }
}

function firstSentence(text, max) {
  const t = clip(text, 400);
  const m = t.match(/^(.+?[.!?])(\s|$)/);
  return clip(m ? m[1] : t, max);
}

function siteUrl(u) {
  const s = String(u || '');
  if (/^\/[^/\\]/.test(s)) return SITE + s;
  return /^https:\/\/(www\.)?roamwise\.co\.in\//.test(s) ? s.replace('://roamwise.co.in/', '://www.roamwise.co.in/') : '';
}

export function isNewProduct(p, nowMs) {
  const t = Date.parse(String(p && p.createdAt || '').replace(' ', 'T') + (/Z$|[+-]\d\d:?\d\d$/.test(String(p && p.createdAt || '')) ? '' : 'Z'));
  return Number.isFinite(t) && t <= nowMs + 60000 && nowMs - t <= NEW_PRODUCT_DAYS * DAY;
}

export function shopDraft(p, nowMs) {
  if (!p || !p.id || !p.name || !Number.isInteger(p.pricePaise) || p.pricePaise < 100) return null;
  const fresh = isNewProduct(p, nowMs);
  const title = clip((fresh ? 'New in the RoamWise shop: ' : 'From the RoamWise shop: ') + p.name, 100);
  const desc = firstSentence(p.description, 300);
  const body = clip((desc ? desc + ' ' : '') + rupees(p.pricePaise) + ', printed on demand and delivered across India.', 500);
  return {
    id: 'auto-shop-' + safeId(p.id), kind: 'shop', itemId: String(p.id), category: 'shop',
    title, body, url: SITE + '/shop/?buy=' + encodeURIComponent(p.id),
    image: imageOk(p.image) ? String(p.image) : '', fresh,
  };
}

const PLACE_TYPES = { stay: 'Stay', itinerary: 'Trip idea', package: 'Package' };
export function placeDraft(item) {
  if (!item || !PLACE_TYPES[item.type] || !item.title) return null;
  const url = siteUrl(item.url);
  if (!url) return null;
  const where = clip(item.subtitle || item.region, 60);
  const title = clip(PLACE_TYPES[item.type] + ': ' + item.title + (where ? ' · ' + where : ''), 100);
  return {
    id: 'auto-place-' + safeId(item.id), kind: 'destination', itemId: String(item.id), category: 'travel',
    title, body: firstSentence(item.description, 300) || clip(item.description, 300), url,
    image: imageOk(item.image_url) ? String(item.image_url) : '', fresh: false,
  };
}

/* Verified offers: the copy is used EXACTLY as verified (the dispatcher re-checks it), never rewritten. */
export function offerDraft(o, nowMs) {
  if (!o || o.status !== 'verified' || o.active !== true || !o.id) return null;
  const exp = Date.parse(String(o.expiresAt || ''));
  if (!Number.isFinite(exp) || exp <= nowMs) return null;
  if (typeof o.title !== 'string' || typeof o.body !== 'string' || !o.title || !o.body) return null;
  if (!/^https:\/\/(www\.)?roamwise\.co\.in\//.test(String(o.url || ''))) return null;
  return {
    id: 'auto-offer-' + safeId(o.id), kind: 'offer', itemId: String(o.id), category: 'offers',
    title: o.title, body: o.body, url: o.url, verifiedOfferId: String(o.id),
    image: imageOk(o.image) ? String(o.image) : '', fresh: true,
  };
}

/* Order of preference: a live verified offer, then genuinely new shop items, then one place pick,
   then any other shop item. Within the shop, items with a photo first, then by name for a stable rotation. */
export function candidateDrafts({ products = [], places = [], offers = [], nowMs = Date.now() } = {}) {
  const shop = products.map((p) => shopDraft(p, nowMs)).filter(Boolean)
    .sort((a, b) => (b.fresh - a.fresh) || ((b.image ? 1 : 0) - (a.image ? 1 : 0)) || a.title.localeCompare(b.title));
  return [
    ...offers.map((o) => offerDraft(o, nowMs)).filter(Boolean),
    ...shop.filter((d) => d.fresh),
    ...places.map(placeDraft).filter(Boolean),
    ...shop.filter((d) => !d.fresh),
  ];
}

/* The Firestore document the drafter creates. status 'queued' = a draft; reviewedContent stays false
   until an admin approves it (approval is the review). */
export function queueDoc(d, nowIso) {
  return {
    title: d.title, body: d.body, url: d.url, category: d.category, image: d.image || '',
    target: { type: 'all' }, status: 'queued', source: 'auto', kind: d.kind, itemId: d.itemId,
    reviewedContent: false, verifiedOfferId: d.verifiedOfferId || '', createdAt: nowIso, createdBy: 'discovery-drafter',
  };
}

const KIND_LABEL = { shop: 'shop', destination: 'destination', offer: 'offer' };
/* What is waiting for the founder, for the daily ops push: "3 to approve (2 shop, 1 offer)". */
export function pendingSummary(queue) {
  const waiting = (queue || []).filter((n) => n && n.status === 'queued');
  const by = {};
  for (const n of waiting) { const k = KIND_LABEL[n.kind] || 'manual'; by[k] = (by[k] || 0) + 1; }
  const parts = Object.entries(by).map(([k, v]) => v + ' ' + k);
  return { count: waiting.length, autoCount: waiting.filter((n) => n.source === 'auto').length, by, text: parts.join(', ') };
}
