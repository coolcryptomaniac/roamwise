/* Personalised products (founder decision, 5 Dec 2026): the buyer makes a one-off design in the shop's "Make it
 * personal" studio (shop/personal.js): their photo, names, a date and a wish (birthday, wedding, anniversary,
 * family / couple / squad sets, festivals, promotions, friendship ...). The browser draws the print file at full
 * print size, so nothing is generated here and no AI is involved.
 *
 *   POST /shop/personal (multipart): type, occasion, title, text, print (PNG), mockup (JPEG), rights=yes
 *        -> stores print + preview in R2 MEDIA shop/designs/<id>/ (served like every other design), a private record
 *           in R2 RECORDS shop-personal/<id>.json, and answers the sellable product (server price).
 *   The product id is a design id (auto-YYYYMMDD-pz-<10>), so pricing, cost floors, discounts, Qikink order
 *   building and invoices work exactly as for shop designs (shop-engine-core.js productFromDesign).
 *   Orders with a personal line wait in fulfilmentState 'review' for REVIEW_MS: the founder gets the preview with
 *   one-tap Approve / Refund links; with no answer the order goes to Qikink on its own (handled in shop-order.js).
 * Words are checked against a short blocklist; photos are seen by the founder before printing (review window). */
import { productFromDesign, PRODUCT_TYPES, DESIGN_ID, priceFor, STAFF_MAX_QTY } from './shop-engine-core.js';
import { titleAllowed } from './shop-staff.js';

export const REVIEW_MS = 2 * 3600 * 1000;
export const FLAGGED_REVIEW_MS = 48 * 3600 * 1000; // flagged designs never print on their own: no answer in 48 h = refund
/* Personalisation convenience fee (founder decision, 5 Dec 2026: Rs 50-100 on custom orders), on top of the shop price. */
export const PERSONAL_FEE_PAISE = 10000; // Rs 100: keeps prices ending in 49 / 99
export const PERSONAL_MAX_DISCOUNT = 0.15;
const VISION_MODEL = '@cf/meta/llama-3.2-11b-vision-instruct';
const CHECK_PROMPT = 'You are a strict content checker for a t-shirt print shop. Look at this design and answer ONLY with JSON: '
  + '{"nudity":bool,"sexual":bool,"gore_or_violence":bool,"hate_or_extremist_symbol":bool,"drugs_or_weapons":bool,'
  + '"famous_person":bool,"brand_logo":bool,"cartoon_or_movie_character":bool,"movie_still_or_poster":bool}. '
  + 'famous_person means a recognisable celebrity, film star, cricketer or politician (ordinary people in family photos are false).';
export const PERSONAL_RE = /^auto-\d{8}-pz-[a-z2-9]{10}$/;
export const isPersonal = (id) => PERSONAL_RE.test(String(id || ''));
/* front-printed garments and mugs (each needs proven Qikink blanks to be sellable) */
export const PERSONAL_TYPES = Object.freeze(['oversized-tee', 'classic-tee', 'hoodie', 'sweatshirt', 'womens-tee', 'crop-top', 'kids-tee', 'kids-hoodie', 'baby-tee', 'mug', 'white-mug']);
export const OCCASIONS = Object.freeze(['birthday', 'anniversary', 'wedding', 'squad', 'couple', 'family', 'baby', 'diwali', 'holi', 'rakhi', 'ghughutiya', 'christmas', 'newyear', 'eid',
  'friendship', 'promotion', 'farewell', 'graduation', 'pet', 'trip', 'fest', 'custom', 'team']);
/* 'team': a RoamWise team member's own team tee (shop/STAFF-MERCH.md): team design + their name, role line and photo.
 * Only an active team member can make one (idToken), it is sold only to the team, at the staff price + the fee. */
export const STAFF_PERSONAL_TYPES = Object.freeze(['oversized-tee', 'classic-tee', 'hoodie', 'sweatshirt']);
const MEDIA = 'https://roamwise-api.founder-f53.workers.dev/media/r2';
const ALPHA = 'abcdefghjkmnpqrstuvwxyz23456789';
const MAX_PNG = 14 * 1024 * 1024, MAX_JPG = 3 * 1024 * 1024;
const clean = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
/* A short, deliberately conservative list (English, Hindi in Latin script and Devanagari). The review window catches the rest. */
const BLOCK = /\b(f+u+c+k|sh[i1]t|b[i1]tch|bastard|c+u+n+t|d[i1]ck|porn|nude|sex|rape|nazi|hitler|isis|terror|kill\s+(all|them)|madarchod|behenchod|bhenchod|chutiya|chutia|gaand|gandu|randi|harami|kamina|bhosdi|lund|lavda|lauda)\b|मादरचोद|बहनचोद|चूतिया|गांडू|रंडी|हरामी|भोसड़ी|लौड़ा/i;
export const textOk = (s) => !BLOCK.test(String(s || '').normalize('NFKC'));

export function pngSize(bytes) {
  if (bytes.length < 24 || bytes[0] !== 0x89 || bytes[1] !== 0x50 || bytes[2] !== 0x4e || bytes[3] !== 0x47) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { w: v.getUint32(16), h: v.getUint32(20) };
}
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

/* The synthetic design row a personal record stands for (files named the way productFromDesign expects). */
export function personalRow(id, rec) {
  const type = PRODUCT_TYPES[rec.type];
  if (!type || !PERSONAL_TYPES.includes(rec.type)) return null;
  const base = MEDIA + '/shop/designs/' + id + '/';
  return { id, product_type: rec.type, title: rec.title || 'Personalised', tagline: rec.tagline || 'Made just for you.', collection: 'personal', status: 'live',
    print_url: base + (type.file || 'print.png'), mockup_url: base + (type.mockup || 'mockup.jpg'), placement: 'front', extras: type.extra || '', source: 'personal:' + (rec.occasion || 'custom'),
    print_w_in: type.printW, print_h_in: type.printH };
}
export function personalProduct(id, rec, blanks) {
  const row = personalRow(id, rec);
  const p = row && productFromDesign(row, blanks, { includeRetired: true });
  if (!p) return null;
  if (rec.staff) {
    const sp = (priceFor(rec.type, 'staff') || p.pricePaise) + PERSONAL_FEE_PAISE; // staff price (20% floor) + the personalisation fee
    return { ...p, pricePaise: sp, maxDiscount: 0, maxQty: Math.min(p.maxQty, STAFF_MAX_QTY), personal: true, staff: true, collection: 'staff', ...(rec.flag ? { pzFlag: rec.flag } : {}) };
  }
  const price = p.pricePaise + PERSONAL_FEE_PAISE;
  /* the fee is pure margin: the discount cap is re-worked on the higher price so the profit floor still holds */
  /* personalised pieces keep a fat margin (founder, 5 Dec 2026): discounts and Coins stop at 15% here (the 3+ set price is 10%) */
  const maxDiscount = Math.min(PERSONAL_MAX_DISCOUNT, Math.max(0, Math.floor((1 - (1 - (p.maxDiscount || 0)) * p.pricePaise / price) * 100) / 100));
  return { ...p, pricePaise: price, maxDiscount, personal: true, collection: 'personal', ...(rec.flag ? { pzFlag: rec.flag } : {}) };
}

/* Workers AI vision check of the design (a small JPEG of the print). Returns { block: reason } for nudity / sexual /
 * gore / hate / drugs-weapons, { flag: reason } for possible celebrities, logos, characters or film stills (the
 * founder decides; never auto-printed), or {} when clean or when the check cannot run (the review window still applies). */
export async function visionCheck(env, bytes, deps = {}) {
  const run = deps.run || (env.AI && env.AI.run ? (m, i) => env.AI.run(m, i) : null);
  if (!run || !bytes || !bytes.length || env.SHOP_IMAGE_CHECK === 'false') return {};
  const ask = () => run(VISION_MODEL, { messages: [{ role: 'user', content: CHECK_PROMPT }], image: [...bytes], max_tokens: 160 });
  let r;
  try { r = await ask(); } catch (e) {
    if (/agree|license/i.test(String(e && e.message))) { try { await run(VISION_MODEL, { prompt: 'agree' }); r = await ask(); } catch (_) { return {}; } } else return {};
  }
  const txt = String((r && (r.response || r.result || r.description)) || '');
  const m = /\{[\s\S]*\}/.exec(txt); let j = null;
  try { j = m ? JSON.parse(m[0]) : null; } catch (_) { j = null; }
  if (!j || typeof j !== 'object') return /can.?t|cannot|unable|inappropriate|explicit|not able/i.test(txt) ? { flag: 'checker_refused' } : {};
  const hard = ['nudity', 'sexual', 'gore_or_violence', 'hate_or_extremist_symbol', 'drugs_or_weapons'].filter((k) => j[k] === true);
  if (hard.length) return { block: hard.join(',') };
  const soft = ['famous_person', 'brand_logo', 'cartoon_or_movie_character', 'movie_still_or_poster'].filter((k) => j[k] === true);
  return soft.length ? { flag: soft.join(',') } : {};
}

/* Adds the personal products named in a cart / order's lines to a catalogue. */
export async function withPersonal(env, cat, items, blanks, opts = {}) {
  const ids = [...new Set((Array.isArray(items) ? items : []).map((l) => l && l.id).filter(isPersonal))].slice(0, 20);
  if (!ids.length || !env || !env.RECORDS || !cat) return cat;
  const extra = [];
  for (const id of ids) {
    if (cat.products.some((p) => p.id === id)) continue;
    try {
      const o = await env.RECORDS.get('shop-personal/' + id + '.json');
      const rec = o ? JSON.parse(await o.text()) : null;
      if (rec && rec.staff && !opts.staff && !opts.includeRetired) continue; // team tees: team carts and placed orders only
      if (opts.owner && !(rec && rec.staff && rec.staffUid === opts.owner)) continue; // "Order again": only your own team tees
      const p = rec && personalProduct(id, rec, blanks);
      if (p) extra.push(p);
    } catch (_) { /* that line then reads as unavailable */ }
  }
  return extra.length ? { ...cat, products: [...cat.products, ...extra] } : cat;
}

const out = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'access-control-allow-origin': '*' } });

/* POST /shop/personal. deps: { blanks(env), overLimit, hash, now, randomBytes } */
export async function handleShopPersonal(request, env, deps = {}) {
  if (request.method !== 'POST') return out({ error: 'method_not_allowed' }, 405);
  if (!env.MEDIA || !env.RECORDS) return out({ error: 'not_configured', message: 'Personalised orders open soon. Message us on WhatsApp meanwhile.' }, 503);
  const ip = request.headers.get('cf-connecting-ip') || 'anon';
  if (deps.overLimit && deps.hash && await deps.overLimit('shoppz', await deps.hash(ip), 30, 3600)) return out({ error: 'too_many', message: 'That is a lot of designs in an hour. Please try again a little later.' }, 429);
  let form;
  try { form = await request.formData(); } catch (_) { return out({ error: 'invalid_form', message: 'Could not read your design. Please try again.' }, 400); }
  const type = clean(form.get('type'), 30), occasion = clean(form.get('occasion'), 20);
  const title = clean(form.get('title'), 60), text = clean(form.get('text'), 400);
  if (!PERSONAL_TYPES.includes(type)) return out({ error: 'type', message: 'Pick a product for your design.' }, 422);
  if (!OCCASIONS.includes(occasion)) return out({ error: 'occasion', message: 'Pick an occasion.' }, 422);
  let staff = null, role = '';
  if (occasion === 'team') {
    staff = deps.staffOf ? await deps.staffOf(env, String(form.get('idToken') || '')).catch(() => null) : null;
    if (!staff) return out({ error: 'not_staff', message: 'Team tees are only for signed-in RoamWise team members.' }, 403);
    if (!STAFF_PERSONAL_TYPES.includes(type)) return out({ error: 'type', message: 'Pick a tee, hoodie or sweatshirt for your team design.' }, 422);
    role = clean(form.get('role'), 30);
    if (!titleAllowed(staff, role)) return out({ error: 'role', message: 'Pick one of your own role lines.' }, 422);
  }
  if (form.get('rights') !== 'yes') return out({ error: 'rights', message: 'Please confirm the photo and words are yours to use.' }, 422);
  if (!textOk(title + ' ' + text)) return out({ error: 'words', message: 'Some words in your design cannot be printed. Please change them.' }, 422);
  const print = form.get('print'), mock = form.get('mockup');
  if (!print || typeof print === 'string' || !mock || typeof mock === 'string') return out({ error: 'files', message: 'Your design did not upload. Please try again.' }, 400);
  if (print.size > MAX_PNG || mock.size > MAX_JPG) return out({ error: 'too_big', message: 'The design is too large. Try a smaller photo.' }, 413);
  const pb = new Uint8Array(await print.arrayBuffer()), mb = new Uint8Array(await mock.arrayBuffer());
  const dim = pngSize(pb);
  const t = PRODUCT_TYPES[type];
  if (!dim || dim.w < 1500 || dim.w > 6000 || dim.h < 500 || dim.h > 7000) return out({ error: 'print', message: 'The print file is not right. Please try again.' }, 422);
  if (Math.abs(dim.w / dim.h - t.printW / t.printH) > 0.08) return out({ error: 'shape', message: 'The print file does not fit this product. Please try again.' }, 422);
  if (!isJpeg(mb)) return out({ error: 'preview', message: 'The preview is not right. Please try again.' }, 422);
  const ck = form.get('check');
  const cb = ck && typeof ck !== 'string' && ck.size <= MAX_JPG ? new Uint8Array(await ck.arrayBuffer()) : null;
  const vision = cb && isJpeg(cb) ? await visionCheck(env, cb, deps) : {};
  if (vision.block) return out({ error: 'image', message: 'This photo cannot be printed (it looks unsafe for a family shop). Please use a different photo.' }, 422);
  const now = deps.now ? deps.now() : new Date();
  const rnd = (deps.randomBytes || ((n) => crypto.getRandomValues(new Uint8Array(n))))(10);
  let tail = ''; for (let i = 0; i < 10; i++) tail += ALPHA[rnd[i] % ALPHA.length];
  const ymd = new Date(now.getTime() + 5.5 * 3600 * 1000).toISOString().slice(0, 10).replace(/-/g, '');
  const id = 'auto-' + ymd + '-pz-' + tail;
  if (!DESIGN_ID.test(id)) return out({ error: 'id' }, 500);
  const rec = { type, occasion, title: title || 'Personalised design', tagline: 'Made just for you: ' + (text || occasion).slice(0, 120), text, createdAt: now.toISOString(), width: dim.w, height: dim.h, ...(vision.flag ? { flag: vision.flag } : {}),
    ...(staff ? { staff: true, staffUid: staff.uid, role, tagline: 'Your own RoamWise team design: ' + (text || role).slice(0, 110) } : {}) };
  const base = 'shop/designs/' + id + '/';
  try {
    await env.MEDIA.put(base + (t.file || 'print.png'), pb, { httpMetadata: { contentType: 'image/png', cacheControl: 'public, max-age=31536000, immutable' } });
    await env.MEDIA.put(base + (t.mockup || 'mockup.jpg'), mb, { httpMetadata: { contentType: 'image/jpeg', cacheControl: 'public, max-age=31536000, immutable' } });
    await env.RECORDS.put('shop-personal/' + id + '.json', JSON.stringify(rec), { httpMetadata: { contentType: 'application/json' } });
  } catch (_) { return out({ error: 'store', message: 'Could not save your design. Please try again.' }, 503); }
  const blanks = deps.blanks ? await deps.blanks(env).catch(() => null) : null;
  const p = personalProduct(id, rec, blanks || {});
  if (!p) return out({ error: 'unavailable', message: 'This product cannot be personalised right now. Pick another one.' }, 422);
  return out({ ...(vision.flag ? { notice: 'Heads up: if your design uses a famous person, a brand logo or a film character, we cannot print it and you get a full refund.' } : {}), product: { id: p.id, name: p.name, type: p.type, image: p.image, pricePaise: p.pricePaise, maxQty: p.maxQty, collection: staff ? 'staff' : 'personal', personal: true,
    description: rec.tagline + ' (includes a Rs ' + PERSONAL_FEE_PAISE / 100 + ' personalisation fee)', variants: p.variants.map((v) => ({ id: v.id, label: v.label })) } });
}
