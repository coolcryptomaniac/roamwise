/* Qikink autosetup: finds and proves the blank-garment SKUs the shop engine prints on, with no dashboard work.
 * Daily (Worker cron) until done, against Qikink SANDBOX only:
 *   1. gets a sandbox token (QIKINK_SANDBOX_CLIENT_SECRET, else QIKINK_CLIENT_SECRET if that is the sandbox one);
 *   2. for each product type with no verified blank, places sandbox test orders (a real engine design printed
 *      on a candidate catalogue SKU) until one is accepted, then proves every size of that pattern;
 *   3. saves the proven blanks to R2 (shop-engine/qikink-blanks.json). The shop engine uses them, so designs
 *      become buyable automatically; static entries in shop-engine-blanks.js still win when present.
 * Sandbox orders cost nothing and also satisfy Qikink's "3 sandbox orders before live API" rule.
 * Public summary (no secrets): GET /shop/qikink/status. */
import { qikinkDesignCode } from './qikink-core.js';

const SANDBOX = 'https://sandbox.qikink.com';
const STATUS_KEY = 'shop-engine/qikink-probe.json';
const BLANKS_KEY = 'shop-engine/qikink-blanks.json';
const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];
/* Exact Qikink catalogue codes, from Qikink's own SKU sheet (sku_descriptions.xlsx, shared by the founder on
 * 29 Nov 2026). SKU = <code>-Bk-<size>. Print types are tried in order until the sandbox accepts one. */
const APPAREL_PT = ['1', '17'];
/* Qikink's own print_type_id list (Open API docs, Postman, Sep 2026): 1 DTG (also plain products), 2 All Over
 * Printed, 3 Embroidery, 5 Accessories, 6 Puff, 7 Glow-in-dark, 12-15 vinyl, 17 DTF, 23 Sublimation; anything
 * else is rejected. We only try the ones that print our art as designed (no vinyl/puff/glow/embroidery look).
 * A (SKU, print type) pair Qikink rejected is remembered (status.ptFailed). */
const MORE_PT = ['2', '5', '23', '17', '1'];
const PT = (...first) => [...new Set([...first, ...APPAREL_PT, ...MORE_PT])];
const W6 = ['XS', 'S', 'M', 'L', 'XL', 'XXL'];
const POCKETS = ['lp', 'rp', 'pk', 'fr']; // pocket placement codes to try for bottomwear, most likely first
export const CANDIDATES = Object.freeze({
  'oversized-tee': [{ code: 'UOsMRnHs', label: 'Black', printTypes: APPAREL_PT }],           // Oversized Classic T-Shirt | UC22
  'hoodie': [{ code: 'UOsHd', label: 'Black', printTypes: APPAREL_PT }],                     // TriLayer Comfort Oversized Hoodie | UH32
  'sweatshirt': [{ code: 'USs', label: 'Black', printTypes: APPAREL_PT }],                   // TriLayer Comfort Sweatshirt | UH26
  'classic-tee': [{ code: 'MRnHs', label: 'Black', printTypes: APPAREL_PT }],                // Classic Crew T-Shirt (male cut)
  'tote': [{ code: 'ULargeTb', label: 'Black', sizes: ['NA'], printTypes: PT('1', '17'), placement: 'fr' }], // Everyday Large Tote bag
  'mug': [{ code: 'UBCM', label: 'Black · 11 oz', sizes: ['11 OZ'], printTypes: ['23', '5', '1', '17'], placement: 'fr', extra: 'mug' }],        // Black Coffee Mug
  'framed-poster': [{ code: 'UFPos', label: 'Black frame · A3', sizes: ['A3 Frame poster'], printTypes: ['5', '1', '23', '17'], placement: 'fr', extra: 'poster' }], // Framed Poster
  /* 30 Nov 2026 (founder: mobile covers and caps), exact codes from the SKU sheet (project doc claude/qikink-sku-sheet.md):
   * iPhone Glass Case = UiPhGlCs-Wh-<model> (base 159), Classic Snapback Cap SB30 = USbcap-Bk-NA (224),
   * Classic baseball Cap BC33 = UBsCap-Bk-NA (224). Caps take the KumAIonyX badge on the front. */
  'phone-case': [{ code: 'UiPhGlCs', label: 'Glass case', colour: 'Wh', sizes: ['iPhone 15', 'iPhone 17', 'iPhone 17 Pro', 'iPhone 17 Pro Max', 'iPhone 17 Air', 'Iphone16', 'Iphone16Pro', 'Iphone16ProMax', 'Iphone16Plus', 'iPhone15Pro', 'iPhone15ProMax', 'iPhone14', 'iPhone14Pro', 'Iphone13', 'Iphone13Pro', 'Iphone12', 'iPhone 11'], printTypes: PT('2', '5', '23'), placement: 'fr', extra: 'case' },
    { code: 'UClrCs', label: 'Clear case', colour: 'Wh', sizes: ['iPhone 15', 'Iphone16', 'Iphone16Pro', 'iPhone15Pro', 'iPhone14', 'iPhone14Pro', 'Iphone13', 'Iphone13Pro'], printTypes: PT('2', '23', '5'), placement: 'fr', extra: 'case' }], // iPhone Glass Case (clear hard case as fallback)
  /* Batch A (3 Dec 2026): women's tops (front print), all-over printed accessories (white base), hats. */
  'womens-tee': [{ code: 'FRnHs', label: 'Black', sizes: W6, printTypes: APPAREL_PT, placement: 'fr' }],        // Female Classic Crew T-Shirt
  'crop-top': [{ code: 'FCpTp', label: 'Black', sizes: W6, printTypes: APPAREL_PT, placement: 'fr' }],          // Crop Top | FC39
  'crop-tank': [{ code: 'FFCpTnk', label: 'Black', sizes: W6, printTypes: APPAREL_PT, placement: 'fr' }],       // Crop Tank | FC40
  'baby-tee': [{ code: 'FBbyTrnHs', label: 'Black', sizes: W6, printTypes: APPAREL_PT, placement: 'fr' }],      // Baby Tee | FT47
  'cropped-hoodie': [{ code: 'FCpHd', label: 'Black', sizes: W6, printTypes: APPAREL_PT, placement: 'fr' }],    // TriLayer Cropped Hoodie | FC32
  'scarf': [{ code: 'UScarf', label: 'Scarf · 55 cm', colour: 'Wh', sizes: ['55x55cm'], printTypes: PT('2'), placement: 'fr', extra: 'scarf' }],   // AOP Scarf
  'stole': [{ code: 'UStole', label: 'Stole · 20 x 70 in', colour: 'Wh', sizes: ['20x70in'], printTypes: PT('2'), placement: 'fr', extra: 'stole' }], // AOP Stole
  'bandana': [{ code: 'UFcBndna', label: 'Bandana', colour: 'Wh', sizes: ['NA'], printTypes: PT('2'), placement: 'fr', extra: 'bandana' }],       // Face Bandana
  'headband': [{ code: 'UAOPHdBnd', label: 'Headband', colour: 'Wh', sizes: ['NA'], printTypes: PT('2'), placement: 'fr', also: ['bk'], extra: 'headband' }], // Front + Back   // Headband
  'scrunchie': [{ code: 'UAOPScrn', label: 'Scrunchie', colour: 'Wh', sizes: ['NA'], printTypes: PT('2'), placement: 'fr', extra: 'scrunchie' }], // AOP Womens Scrunchies
  'bucket-hat': [{ code: 'UBktht', label: 'Black bucket hat', sizes: ['NA'], printTypes: PT('1', '17'), placement: 'fr', extra: 'hat' }],        // Classic Bucket Hat | BH35
  /* Beanie | UB08: embroidery only, up to 5 x 2 in (Qikink product page, 8 Dec 2026). The SKU sheet lists it in Off White
   * and White only (no Black), which is why the Black SKU was refused; the wordmark is stitched in dark thread. */
  'beanie': [{ code: 'UUBneCap', colour: 'OFw', label: 'Off-white beanie', sizes: ['Onesize'], printTypes: ['3'], placement: 'fr', extra: 'beanie' },
    { code: 'UUBneCap', colour: 'Wh', label: 'White beanie', sizes: ['Onesize'], printTypes: ['3'], placement: 'fr', extra: 'beanie' }],
  /* Batch B (3 Dec 2026), codes from the SKU sheet */
  'kids-tee': [{ code: 'BRnHs', label: 'Black', sizes: ['5Yrs', '7Yrs', '9Yrs', '11Yrs', '13Yrs'], printTypes: APPAREL_PT, placement: 'fr' }],     // Boy Classic Crew T-Shirt
  'kids-hoodie': [{ code: 'KHd', label: 'Black', sizes: ['5Yrs', '7Yrs', '9Yrs', '11Yrs', '13Yrs'], printTypes: APPAREL_PT, placement: 'fr' }],    // Kids TriLayer Comfort Hoodie
  'polo': [{ code: 'MPHs', label: 'Black', sizes: ['S', 'M', 'L', 'XL', 'XXL', '3XL'], printTypes: APPAREL_PT, placement: 'fr' }],                 // Polo | MP25
  'full-sleeve-tee': [{ code: 'MRnFs', label: 'Black', sizes: ['S', 'M', 'L', 'XL', 'XXL', '3XL'], printTypes: APPAREL_PT }],                       // Full Sleeve T-Shirt
  'varsity': [{ code: 'UVarJac', label: 'Black', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'], printTypes: APPAREL_PT }],                       // TriLayer Varsity Jacket | UJ31
  'womens-tank': [{ code: 'FTt', label: 'Black', sizes: ['S', 'M', 'L', 'XL'], printTypes: APPAREL_PT, placement: 'fr' }],                          // Womens Tank Top | FT37
  'dog-tee': [{ code: 'UDogtnk', label: 'Black', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], printTypes: APPAREL_PT }],                              // Dog T-Shirts | DT59
  'pet-bandana': [{ code: 'UPtBndna', label: 'Pet bandana', colour: 'Wh', sizes: ['S', 'M', 'L'], printTypes: PT('2', '23'), placement: 'fr', extra: 'petbandana' }],
  'cushion': [{ code: 'UAopCuCvr', label: 'Cushion cover · 16 in', colour: 'Wh', sizes: ['16x16'], printTypes: PT('2', '23'), placement: 'fr', extra: 'cushion' }],
  'canvas': [{ code: 'UCanvas', label: 'Canvas · 8 x 12 in', colour: 'Wh', sizes: ['8X12'], printTypes: PT('5', '23', '2'), placement: 'fr', extra: 'canvas' }],
  'white-mug': [{ code: 'UWCM', label: 'White · 11 oz', colour: 'Wh', sizes: ['11 OZ'], printTypes: PT('23', '5'), placement: 'fr', extra: 'wmug' }],
  /* Batch C (7 Dec 2026): codes from sku_descriptions.xlsx. */
  'girls-tee': [{ code: 'GRnHs', label: 'Black', sizes: ['5Yrs', '7Yrs', '9Yrs', '11Yrs', '13Yrs'], printTypes: APPAREL_PT, placement: 'fr' }],          // Girl Classic Crew T-Shirt
  'romper': [{ code: 'KRp', label: 'Black', sizes: ['0_5M', '6_12M'], printTypes: APPAREL_PT, placement: 'fr' }],                                     // Kids Rompers | KR23
  'acid-wash-tee': [{ code: 'UAOsMrnhs', label: 'Black acid wash', sizes: ['XS', 'S', 'M', 'L', 'XL', 'XXL'], printTypes: APPAREL_PT }],             // Acid Wash Oversized Tee | UC61
  'trucker-cap': [{ code: 'UTrkCap', label: 'Black trucker', sizes: ['NA'], printTypes: ['1', '17', '5', '23'], placement: 'fr', extra: 'tcap' }],   // Classic Trucker Cap | TC55
  'tumbler': [{ code: 'UTumb', label: 'White · 20 oz', colour: 'Wh', sizes: ['20oz'], printTypes: PT('5', '23'), placement: 'fr', extra: 'tumbler' }], // Tumbler Bottle
  'sipper': [{ code: 'USSBl', label: 'White · 750 ml', colour: 'Wh', sizes: ['750ml'], printTypes: PT('5', '23'), placement: 'fr', extra: 'sipper' }], // Sipper Bottle
  'enamel-mug': [{ code: 'UWECM', label: 'White enamel · 11 oz', colour: 'Wh', sizes: ['11oz'], printTypes: PT('23', '5'), placement: 'fr', extra: 'emug' }], // White Enamel Mugs
  /* Bottomwear (7 Dec 2026): Qikink prints on the pockets only ("Left Pocket, Right Pocket" in its product sheet). The pocket's
   * placement code is not in the sheet, so each likely code is tried in turn and the one the sandbox accepts is saved with the blank.
   * Qikink's product pages (8 Dec 2026) confirm DTG and DTF on a 4 x 4 in pocket for all three. */

  'joggers': POCKETS.map((placement) => ({ code: 'UJog', label: 'Black', sizes: ['S', 'M', 'L', 'XL', 'XXL'], printTypes: APPAREL_PT, placement, extra: 'legpocket' })),       // TriLayer Comfort Joggers | UJ29
  'sweatpants': POCKETS.map((placement) => ({ code: 'USwtpt', label: 'Black', sizes: ['S', 'M', 'L', 'XL', 'XXL'], printTypes: APPAREL_PT, placement, extra: 'legpocket' })), // TriLayer Comfort Sweatpants | US52
  'terry-shorts': POCKETS.map((placement) => ({ code: 'UTShorts', label: 'Black', sizes: ['S', 'M', 'L', 'XL', 'XXL'], printTypes: APPAREL_PT, placement, extra: 'legpocket' })), // Terry Shorts | MT45
  'steel-bottle': [{ code: 'UWtrbtl', label: 'Black · 750 ml', sizes: ['750ml'], printTypes: PT('5', '23'), placement: 'fr', extra: 'bottle' }],
  'notebook': [{ code: 'UNotebook', label: 'Unruled', colour: 'Wh', sizes: ['Notebook Unruled'], printTypes: PT('5', '23'), placement: 'fr', extra: 'notebook' }],
  'cap': [{ code: 'USbcap', label: 'Black snapback', sizes: ['NA'], printTypes: ['1', '17', '5', '23'], placement: 'fr', extra: 'cap' }, { code: 'UBsCap', label: 'Black baseball cap', sizes: ['NA'], printTypes: ['1', '17', '5', '23'], placement: 'fr', extra: 'cap' }],
});
const EXTRA_FILES = { mug: ['mug.png', 'mug-mockup.jpg', 9, 3.5], poster: ['poster.png', 'poster-mockup.jpg', 11.7, 16.5], case: ['case.png', 'case-mockup.jpg', 3.2, 6.6], cap: ['cap.png', 'cap-mockup.jpg', 4, 2.5],
  scarf: ['scarf.png', 'mockup-sf.jpg', 21.65, 21.65], stole: ['stole.png', 'mockup-st.jpg', 20, 70], bandana: ['bandana.png', 'mockup-bd.jpg', 20, 20], headband: ['headband.png', 'mockup-hb.jpg', 20, 4],
  scrunchie: ['scrunchie.png', 'mockup-sc.jpg', 20, 4], hat: ['hat.png', 'mockup-bh.jpg', 4, 2.5], beanie: ['beanie.png', 'mockup-bn.jpg', 3, 2],
  petbandana: ['petbandana.png', 'mockup-pb.jpg', 10, 10], cushion: ['cushion.png', 'mockup-cu.jpg', 16, 16], canvas: ['canvas.png', 'mockup-cv.jpg', 8, 12],
  wmug: ['wmug.png', 'mockup-wm.jpg', 9, 3.5], bottle: ['bottle.png', 'mockup-sb.jpg', 2.5, 7], notebook: ['notebook.png', 'mockup-nb.jpg', 5.8, 8.3],
  tcap: ['tcap.png', 'mockup-tc.jpg', 4, 2.5], tumbler: ['tumbler.png', 'mockup-tu.jpg', 2.5, 7], sipper: ['sipper.png', 'mockup-sp.jpg', 2.5, 7], emug: ['emug.png', 'mockup-em.jpg', 9, 3.5],
  legpocket: ['legpocket.png', 'mockup-jg.jpg', 3.5, 3.5] };
/* Women's tops print the design's big art on the front, scaled to the garment. */
const APPAREL_DIMS = { 'womens-tee': [10, 11.7], 'crop-top': [9, 10.5], 'crop-tank': [9, 10.5], 'baby-tee': [9, 10.5], 'cropped-hoodie': [9, 10.5],
  'kids-tee': [8, 9.3], 'kids-hoodie': [8, 9.3], 'polo': [9, 10.5], 'full-sleeve-tee': [12, 14], 'varsity': [12, 14], 'womens-tank': [9, 10.5], 'dog-tee': [6, 7],
  'girls-tee': [8, 9.3], 'romper': [5, 5.8], 'acid-wash-tee': [12, 14] };
/* 'Iphone13Pro' -> 'iPhone 13 Pro' for the size picker */
const pretty = (s) => String(s).replace(/^i?phone\s?/i, 'iPhone ').replace(/(Pro|Plus|Max|Mini)/g, ' $1').replace(/\s+/g, ' ').trim();
const skuOf = (c, size) => c.code + '-' + (/^[A-Za-z]{1,4}$/.test(c.colour || '') ? c.colour : 'Bk') + '-' + size;
const slug = (t) => String(t).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 18);
/* Extra codes copied from Qikink's catalogue can be added without a deploy: R2 shop-engine/qikink-candidates.json
 * = { "<type>": [{ "code": "UH26", "label": "Black", "sizes": ["S","M"] }] }. They are tried first. */
const EXTRA_KEY = 'shop-engine/qikink-candidates.json';
/* Garment colours (founder decision, 5 Dec 2026), codes from Qikink's SKU sheet (sku_descriptions.xlsx: <code>-<colour>-<size>).
 * dark: shop designs (art made for dark garments) may be sold on them; light: personalised designs only (dark ink).
 * Each colour is proven with one sandbox order (size M, the black blank's print type) before it is sold. */
export const COLOURS = Object.freeze({
  'oversized-tee': ['Nb', 'Mn', 'Gn', 'pb', 'Pu', 'Wh', 'OFw', 'Lv', 'LBp', 'Gm', 'BB', 'Mnt'],
  'classic-tee': ['Nb', 'Mn', 'Gn', 'Cm', 'pb', 'Rb', 'Wh', 'Gm', 'Yl', 'Lv', 'LBp', 'Be', 'BB'],
  'hoodie': ['Nb', 'Mn', 'Gn', 'Wh', 'Lv', 'LBp'],
  'sweatshirt': ['Nb', 'Mn', 'Wh', 'Gm', 'Lv', 'LBp', 'BB'],
  'womens-tee': ['Nb', 'Mn', 'Wh', 'Lv', 'LBp', 'Pk', 'Gm'],
  'crop-top': ['Nb', 'Wh', 'Lv', 'LBp', 'Gm', 'Be'],
  'kids-tee': ['Nb', 'Mn', 'Rd', 'Wh', 'Yl', 'Gm', 'Rb'],
  'beanie': ['OFw', 'Wh'],
});
export const COLOUR_NAMES = Object.freeze({ Bk: ['Black', 0], Nb: ['Navy Blue', 0], Mn: ['Maroon', 0], Gn: ['Bottle Green', 0], pb: ['Petrol Blue', 0], Pu: ['Purple', 0],
  Cm: ['Charcoal', 0], Rb: ['Royal Blue', 0], Rd: ['Red', 0], Wh: ['White', 1], OFw: ['Off White', 1], Lv: ['Lavender', 1], LBp: ['Baby Pink', 1], Gm: ['Grey Melange', 1],
  BB: ['Baby Blue', 1], Mnt: ['Mint', 1], Yl: ['Yellow', 1], Be: ['Beige', 1], Pk: ['Pink', 1] });
const COLOURS_KEY = 'shop-engine/qikink-colours.json';
/* black entries + every proven colour of the same blank (same sizes and print type; Qikink prices colours the same) */
export function withColours(list, proven, pts = {}) {
  if (!Array.isArray(list) || !list.length || !proven || !proven.length) return list;
  const out = [...list];
  for (const code of proven) {
    const nm = COLOUR_NAMES[code]; if (!nm) continue;
    for (const b of list) {
      if (!/-Bk-/.test(b.sku)) continue;
      out.push({ ...b, id: slug(nm[0]) + '-' + String(b.id).replace(/^black-/, ''), label: nm[0] + ' · ' + String(b.label).split('·').pop().trim(), sku: b.sku.replace('-Bk-', '-' + code + '-'), colour: code, ...(pts[code] ? { printTypeId: pts[code] } : {}), ...(nm[1] ? { light: true } : {}) });
    }
  }
  return out;
}
const VERSION = 10; // bump when the probe changes, so a fixed probe re-runs without waiting a day
const MAX_ORDERS_PER_RUN = 45;

let cache = null;
const text = (v) => String(v == null ? '' : v).replace(/[\u0000-\u001f]/g, ' ').slice(0, 160);

async function readJson(env, key) {
  try { const o = await env.RECORDS.get(key); return o ? JSON.parse(await o.text()) : null; } catch (_) { return null; }
}
async function writeJson(env, key, v) {
  await env.RECORDS.put(key, JSON.stringify(v, null, 1), { httpMetadata: { contentType: 'application/json' } });
}

/* Blanks the engine may sell on: static ones per type when filled, else the sandbox-proven ones. */
export async function blanksFor(env, staticBlanks, nowMs = Date.now()) {
  let proven = {}, colours = {};
  if (env && env.RECORDS) {
    if (cache && nowMs - cache.at < 10 * 60 * 1000) ({ proven, colours } = cache.v);
    else { proven = (await readJson(env, BLANKS_KEY)) || {}; colours = (await readJson(env, COLOURS_KEY)) || {}; cache = { at: nowMs, v: { proven, colours } }; }
  }
  const out = {};
  for (const type of new Set([...Object.keys(staticBlanks || {}), ...Object.keys(proven)])) {
    const s = (staticBlanks || {})[type];
    const base = Array.isArray(s) && s.length ? s : (Array.isArray(proven[type]) ? proven[type] : []);
    const ct = colours[type] || {};
    out[type] = withColours(base, Object.keys(ct).filter((c) => ct[c] && ct[c].ok), Object.fromEntries(Object.entries(ct).filter(([, v]) => v && v.pt).map(([c, v]) => [c, v.pt])));
  }
  return out;
}

/* Proves garment colours in the sandbox (one order per colour, size M), after the black blanks are proven. */
async function proveColours(env, proven, place, status, setCur) {
  const done = (await readJson(env, COLOURS_KEY)) || {};
  const summarise = () => { status.colours = Object.fromEntries(Object.entries(done).map(([k, v]) => [k, Object.keys(v).filter((c) => v[c].ok).map((c) => (COLOUR_NAMES[c] || [c])[0])])); };
  for (const [type, codes] of Object.entries(COLOURS)) {
    const list = proven[type]; if (!Array.isArray(list) || !list.length) continue;
    const ref = list.find((b) => /-Bk-M$/i.test(b.sku)) || list.find((b) => /-Bk-/.test(b.sku)); if (!ref) continue;
    const design = await sampleDesign(env, 'oversized-tee'); if (!design) continue;
    const dims = APPAREL_DIMS[type];
    setCur(type);
    for (const code of codes) {
      const t = done[type] && done[type][code];
      if (t && (t.ok || (t.tries || 0) >= 2.5)) continue;
      /* some colours take only the other apparel print type (Qikink: "Invalid Print Type ID for This SKU") */
      const pts = [...new Set([(t && t.nextPt) || ref.printTypeId, ...APPAREL_PT])];
      const pt = pts[0];
      const r = await place(ref.sku.replace('-Bk-', '-' + code + '-'), dims ? { ...design, w: dims[0], h: dims[1] } : design, pt, CANDIDATES[type][0].placement || 'bk');
      if (r.stop) { await writeJson(env, COLOURS_KEY, done); summarise(); return false; }
      done[type] = done[type] || {};
      const ptErr = !r.ok && /print.?type/i.test(r.err);
      done[type][code] = { ok: !!r.ok, tries: ((t && t.tries) || 0) + (ptErr ? 0.5 : 1), ...(r.ok ? { pt } : { error: r.err, ...(ptErr ? { nextPt: pts.find((x) => x !== pt) || pt } : {}) }) };
    }
  }
  await writeJson(env, COLOURS_KEY, done);
  summarise();
  return true;
}

export function testOrder(sku, design, printTypeId, n, placement = 'bk', also = []) {
  const stamp = Date.now().toString(36).slice(-6);
  return {
    order_number: ('rwt' + stamp + n).replace(/[^a-z0-9_]/gi, '').slice(0, 15),
    qikink_shipping: '1', gateway: 'Prepaid', total_order_value: '899',
    line_items: [{
      search_from_my_products: 0, quantity: '1', price: '899', sku,
      ...(printTypeId ? { print_type_id: printTypeId } : {}),
      designs: [{ design_code: qikinkDesignCode(design.id), width_inches: String(design.w), height_inches: String(design.h),
        placement_sku: placement, design_link: design.print, mockup_link: design.mockup }].concat(also.map((pl) => ({
        design_code: qikinkDesignCode(design.id + '-' + pl), width_inches: String(design.w), height_inches: String(design.h), placement_sku: pl, design_link: design.print, mockup_link: design.mockup }))),
    }],
    shipping_address: { first_name: 'RoamWise', last_name: 'Sandbox', address1: 'Mall Road', phone: '9876543210',
      email: 'founder@roamwise.co.in', city: 'Almora', zip: '263601', province: 'Uttarakhand', country_code: 'IN' },
  };
}

async function sampleDesign(env, type, extra) {
  const r = extra
    ? await env.DB.prepare("SELECT id, print_url, mockup_url FROM shop_designs WHERE extras LIKE ? AND status IN ('review','live') ORDER BY created_at DESC LIMIT 1").bind('%' + extra + '%').first()
    : await env.DB.prepare("SELECT id, print_url, mockup_url, print_w_in, print_h_in FROM shop_designs WHERE product_type = ? AND status IN ('review','live') ORDER BY created_at DESC LIMIT 1").bind(type).first();
  if (!r) return null;
  if (extra) { const [f, m, w, h] = EXTRA_FILES[extra]; return { id: r.id, print: r.print_url.replace(/[^/]+$/, f), mockup: r.mockup_url.replace(/[^/]+$/, m), w, h }; }
  return { id: r.id, print: r.print_url, mockup: r.mockup_url, w: r.print_w_in || 12, h: r.print_h_in || 14 };
}

export async function runQikinkAutosetup(env, deps = {}) {
  const f = deps.fetchImpl || fetch;
  if (!env || !env.RECORDS || !env.DB) return { skipped: 'no_storage' };
  const status = (await readJson(env, STATUS_KEY)) || { orders: [], sandboxOk: 0 };
  const proven = (await readJson(env, BLANKS_KEY)) || {};
  const lastTry = (t) => Math.max(0, ...(status.orders || []).filter((o) => o.type === t).map((o) => Date.parse(o.at) || 0));
  const todo = Object.keys(CANDIDATES).filter((t) => !(proven[t] && proven[t].length)).sort((a, b) => lastTry(a) - lastTry(b));
  const colourDone = status.coloursV === 1 && status.coloursAt && Date.now() - Date.parse(status.coloursAt) < 20 * 3600 * 1000;
  if (!todo.length && status.sandboxOk >= 3 && colourDone) return { done: true };
  /* Hourly runs only retry setup problems (credentials); SKU searching runs at most once a day. */
  const recent = deps.hourly && status.v === VERSION && status.at && ['partial', 'done'].includes(status.state) && Date.now() - Date.parse(status.at) < 20 * 3600 * 1000;
  if (recent && status.coloursV === 1) return { skipped: 'daily' };
  if (recent) todo.length = 0; // hourly: SKU search stays daily; only garment colours keep being proven
  status.at = new Date().toISOString(); status.v = VERSION;
  const secret = env.QIKINK_SANDBOX_CLIENT_SECRET || env.QIKINK_CLIENT_SECRET;
  if (!env.QIKINK_CLIENT_ID || !secret) { status.state = 'needs_credentials'; await writeJson(env, STATUS_KEY, status); return status; }
  let token;
  try {
    const r = await f(SANDBOX + '/api/token', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ ClientId: String(env.QIKINK_CLIENT_ID), client_secret: String(secret) }).toString() });
    const d = await r.json().catch(() => ({}));
    token = r.ok && d.Accesstoken;
  } catch (_) { token = null; }
  if (!token) { status.state = 'needs_sandbox_secret'; await writeJson(env, STATUS_KEY, status); return status; }
  let sent = 0, cur = '';
  let curAlso = [];
  async function place(sku, design, pt, placement) {
    if (sent >= MAX_ORDERS_PER_RUN) return { stop: true };
    sent++;
    const body = testOrder(sku, design, pt, sent, placement || 'bk', curAlso);
    let ok = false, err = '', id = null;
    try {
      const r = await f(SANDBOX + '/api/order/create', { method: 'POST', headers: { 'content-type': 'application/json', ClientId: String(env.QIKINK_CLIENT_ID), Accesstoken: token }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      ok = r.ok && d.order_id != null; id = ok ? String(d.order_id) : null; err = ok ? '' : text(d.error || d.message || 'http_' + r.status);
    } catch (e) { err = text(e && e.message || 'network'); }
    status.orders.push({ at: new Date().toISOString(), v: VERSION, type: cur, sku, printTypeId: pt, ok, error: err, sandboxOrderId: id });
    status.orders = status.orders.slice(-80);
    if (ok) status.sandboxOk = (status.sandboxOk || 0) + 1;
    return { ok, err };
  }
  const extra = (await readJson(env, EXTRA_KEY)) || {};
  for (const type of todo) {
    cur = type;
    const first = CANDIDATES[type][0];
    /* sweatshirt / classic tee borrow an apparel design; mug and poster need a design with those files */
    let design = (await sampleDesign(env, type, first.extra)) || (!first.extra && ['sweatshirt', 'classic-tee', 'oversized-tee', ...Object.keys(APPAREL_DIMS)].includes(type)
      ? (await sampleDesign(env, 'oversized-tee')) || (await sampleDesign(env, 'hoodie')) : null);
    if (design && APPAREL_DIMS[type]) design = { ...design, w: APPAREL_DIMS[type][0], h: APPAREL_DIMS[type][1] };
    if (!design) { status['missing_design_' + type] = true; continue; }
    let found = null;
    const tried = new Set((status.orders || []).filter((o) => !o.ok && o.v === VERSION && /invalid.*sku|sku.*invalid/i.test(o.error) && !/print.?type|placement/i.test(o.error)).map((o) => o.sku));
    const ptFailed = status.ptFailed || (status.ptFailed = {});
    /* 'Invalid value for print_type_id' = Qikink has no such print type at all: never try it again for anything. */
    const badPt = new Set(status.badPt || []);
    let budget = 6; // sandbox orders this type may use this run, so one stubborn product never starves the others
    const cands = [...(Array.isArray(extra[type]) ? extra[type].filter((c) => c && /^[A-Za-z0-9]{2,20}$/.test(c.code)) : []), ...CANDIDATES[type]];
    outer: for (const c of cands) {
      const sizes = c.sizes || SIZES, place_ = c.placement || 'bk';
      if (tried.has(skuOf(c, sizes[0]))) continue; // Qikink already said this SKU does not exist
      curAlso = Array.isArray(c.also) ? c.also : [];
      const sku0 = skuOf(c, sizes[0]), failed = new Set(ptFailed[sku0] || []);
      for (const pt of (c.printTypes || APPAREL_PT)) {
        if (failed.has(pt) || badPt.has(pt)) continue; // Qikink already rejected this print type
        if (budget-- <= 0) break outer;
        const r = await place(sku0, design, pt, place_);
        if (r.stop) break outer;
        if (r.ok) { found = { c, pt, sizes }; break outer; }
        if (!/print.?type/i.test(r.err)) break; // only retry print types when Qikink complains about them
        ptFailed[sku0] = [...failed.add(pt)].slice(-40);
        if (/invalid value for print.?type/i.test(r.err)) { badPt.add(pt); status.badPt = [...badPt]; }
      }
    }
    if (!found) continue;
    const entry = (s) => ({ id: 'black-' + slug(s), label: found.sizes.length > 1 ? found.c.label + ' · ' + (found.c.extra === 'case' ? pretty(s) : s) : found.c.label, sku: skuOf(found.c, s), printTypeId: found.pt,
      ...(found.c.placement && !['fr', 'bk'].includes(found.c.placement) ? { placementSku: found.c.placement } : {}) });
    let list = [entry(found.sizes[0])];
    for (const sz of found.sizes.slice(1)) {
      const r = await place(skuOf(found.c, sz), design, found.pt, found.c.placement || 'bk');
      if (r.stop) { list = null; break; } // out of sandbox orders this run: prove every size next run, never save half a list
      if (r.ok) list.push(entry(sz));
    }
    if (list) proven[type] = list;
  }
  await writeJson(env, BLANKS_KEY, proven);
  try { if (await proveColours(env, proven, place, status, (t) => { cur = t; curAlso = []; })) { status.coloursV = 1; status.coloursAt = new Date().toISOString(); } } catch (_) { /* next run */ }
  cache = null;
  const left = Object.keys(CANDIDATES).filter((t) => !(proven[t] && proven[t].length));
  status.state = left.length ? 'partial' : (status.sandboxOk >= 3 ? 'done' : 'partial');
  status.proven = Object.fromEntries(Object.entries(proven).map(([k, v]) => [k, v.map((b) => b.label)]));
  status.missing = left;
  await writeJson(env, STATUS_KEY, status);
  return status;
}

/* GET /shop/qikink/status: what is proven, what is missing, and the next human step. No secrets, no addresses. */
export async function qikinkStatus(env) {
  const s = (env && env.RECORDS && await readJson(env, STATUS_KEY)) || { state: 'not_run' };
  const next = {
    not_run: 'Waiting for the daily setup run.',
    needs_credentials: 'Add the Qikink Client ID and sandbox secret as GitHub secrets QIKINK_CLIENT_ID and QIKINK_SANDBOX_CLIENT_SECRET, then run "Deploy Worker".',
    needs_sandbox_secret: 'The stored Qikink secret is not the sandbox one. Add GitHub secret QIKINK_SANDBOX_CLIENT_SECRET (Qikink → Integrations → Open API) and run "Deploy Worker".',
    partial: 'Still finding SKUs for: ' + (s.missing || []).join(', ') + '. Retries daily.',
    done: (s.sandboxOk || 0) >= 3 ? 'Sandbox proven. In Qikink, tap "Request Live API Credentials"; when approved, add GitHub secret QIKINK_LIVE_CLIENT_SECRET and run "Deploy Worker".' : 'Done.',
  }[s.state] || '';
  return { state: s.state, at: s.at || null, sandboxOrdersAccepted: s.sandboxOk || 0, proven: s.proven || {}, colours: s.colours || {}, missing: s.missing || [],
    lastErrors: (s.orders || []).filter((o) => !o.ok).slice(-6).map((o) => ({ sku: o.sku, error: o.error })), next };
}

export const _test = { reset: () => { cache = null; } };
