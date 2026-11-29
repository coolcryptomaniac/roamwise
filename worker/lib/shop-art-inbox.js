/* Shop art inbox (founder only). Artwork made outside the engine, e.g. in ChatGPT, is uploaded from
 * /shop/art/ and queued here; .github/workflows/shop-art-inbox.yml turns it into a print file + mockup
 * with the engine's QC and registers it as a design. From there the normal engine takes over: the daily
 * cron makes it live (SHOP_ENGINE_AUTOPUBLISH), Cashfree takes payment, Qikink prints and ships.
 *   POST /shop/admin/art?title=&tagline=&type=&collection=&placement=   body: the image (png/jpeg/webp, <= 20 MB)
 *   GET  /shop/admin/art                                                 the last 60 uploads with status */
import { PRODUCT_TYPES } from './shop-engine-core.js';
import { json } from './http.js';

const TYPES = /^image\/(png|jpeg|webp)$/;
const MAX_BYTES = 20 * 1024 * 1024;
/* Same idea as tools/shop-engine/design.py: original art only, no third-party franchises or brands. */
export const BLOCKLIST = /\b(gta|grand theft|rockstar|vice city|marvel|disney|pokemon|naruto|nike|adidas|supreme|ferrari|lamborghini|lambo|bmw|porsche|coca|pepsi|netflix|bollywood)\b/i;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

export async function handleArtInbox(request, env, isAdmin, nowMs = Date.now()) {
  if (!env || !env.DB || !env.MEDIA) return json({ error: 'not_configured' }, 503);
  if (!(isAdmin && await isAdmin(request, env))) return json({ error: 'forbidden', message: 'Founder sign-in needed.' }, 403);
  if (request.method === 'GET') {
    const r = await env.DB.prepare('SELECT id, title, product_type, collection, status, design_id, note, created_at FROM shop_art_inbox ORDER BY created_at DESC LIMIT 60').all();
    return json({ items: r.results || [] });
  }
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  const u = new URL(request.url), q = (k) => u.searchParams.get(k);
  const title = clean(q('title'), 40), tagline = clean(q('tagline'), 120), collection = clean(q('collection') || 'kumaon', 20).toLowerCase();
  const type = q('type'), placement = q('placement') === 'front' ? 'front' : 'back';
  const ctype = String(request.headers.get('content-type') || '').split(';')[0].trim();
  if (title.length < 2) return json({ error: 'title', message: 'Give the design a short title (shown to buyers).' }, 400);
  if (!PRODUCT_TYPES[type] || PRODUCT_TYPES[type].extra) return json({ error: 'type', message: 'Pick T-shirt, hoodie or tote.' }, 400);
  if (!/^[a-z-]{2,20}$/.test(collection)) return json({ error: 'collection' }, 400);
  if (BLOCKLIST.test(title + ' ' + tagline)) return json({ error: 'rights', message: 'Use original names only: no film, game, car or clothing brands.' }, 400);
  if (!TYPES.test(ctype)) return json({ error: 'image', message: 'Upload a PNG, JPG or WebP image.' }, 415);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength < 20 * 1024 || bytes.byteLength > MAX_BYTES) return json({ error: 'size', message: 'The image should be between 20 KB and 20 MB.' }, 413);
  const day = new Date(nowMs + 5.5 * 3600000).toISOString().slice(0, 10).replace(/-/g, '');
  const id = 'art-' + day + '-' + crypto.randomUUID().replace(/-/g, '').slice(0, 6);
  const key = 'shop/inbox/' + id;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: ctype } });
  await env.DB.prepare('INSERT INTO shop_art_inbox (id, r2_key, title, tagline, product_type, collection, placement, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id, key, title, tagline, type, collection, placement, clean(q('source') || 'chatgpt', 20)).run();
  return json({ ok: true, id, message: 'Queued. It becomes a product within about 2 hours if it passes print checks.' });
}
