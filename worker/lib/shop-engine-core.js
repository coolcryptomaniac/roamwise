/* Shop engine: pure rules for auto-designed print-on-demand products. No network, no storage.
 *
 * Flow: the daily design workflow (tools/shop-engine/design.py) writes design rows to D1 `shop_designs`.
 * A row is sellable only when it is `live`, the engine is enabled and its product type has Qikink blank
 * SKUs configured. Prices come ONLY from PRODUCT_TYPES below (server side), never from the design row or
 * the browser. The daily cron scores products on real shipped sales, retires designs that never sold and
 * promotes products ON THE SITE ONLY: the shop page features what gets the most clicks and purchases.
 *
 * Founder decisions encoded here (change in a reviewed PR): retail prices per type, how many auto
 * designs may be live at once, when an unsold design retires, and (27 Nov 2026) no paid ads: promotion
 * is in-house on roamwise.co.in, ranked by on-site clicks and purchases. */

/* ---------- Pricing (founder decision, 3 Dec 2026) ----------
 * Every price comes from the real unit cost, so a discount can never sell at a loss:
 *   cost = (Qikink base for the largest size + print charge) x 1.05 GST + Qikink air shipping (Rs 54 + 18% per
 *          500 g of the sheet's shipping weight). Print: DTG on a dark garment Rs 0.9/sq in (min 100; Qikink
 *          charges 0.75, so this is a safety margin), one side only (5 Dec 2026); DTF min 80; sublimation Rs 0.3/sq in (min 50), counted even where Qikink may include it.
 *   net(price) = price / (1 + output GST) - 2.36% payment fee.
 *   standard price: still >= 25% profit on cost after a 30% discount (safeDiscount / minMarginAtSafe);
 *   premium designs x1.15, this week's best sellers x1.30; never above 300% profit (maxMarkup 4 = net <= 4 x cost);
 *   maxDiscountFor(): the largest discount that keeps >= 20% profit (floorMargin), for coupons and sales.
 * Costs from Qikink's SKU sheet + printing/shipping pages (Google Drive "RoamWise Shop – Qikink catalogue (keep)").
 * Change a number here in a reviewed PR; prices everywhere follow. */
/* Founder decision (5 Dec 2026, updated the same day): back print + chest-pocket badge stays (both sides is fine), and
 * its cost is counted: Qikink bills the badge as a second full print (Rs 126 at 12x14 + 5% GST). */
export const CHEST_BADGE = true;
export const PRICING = Object.freeze({ safeDiscount: 0.30, minMarginAtSafe: 0.25, floorMargin: 0.20, premium: 1.15, hot: 1.30, maxMarkup: 4, paymentFee: 0.0236 });
/* Cost model (founder decision, 5 Dec 2026, from Qikink's Dec 2026 price sheet "New Price" column + printing / shipping pages):
 *   cost = (blank for the largest size we sell + print + chest badge) x 1.05 GST + 500 g courier slabs (heaviest size: hoodie
 *          1,012 g = 3, varsity 1,218 g = 3, kids hoodie 873 g = 2) x Rs 63.72 (air, incl.
 *          18% GST) + Rs 40 buffer (the first live order cost Rs 39 more than the sum of its parts: packing / handling).
 *   print: DTG on a coloured garment area x Rs 0.90/sq in, min Rs 100 (Qikink bills 0.75; 0.90 is the safety margin), DTF min
 *          Rs 80; printing is included in the blank price for mugs, posters, cases, AOP and home items.
 *   badge: Rs 126 second print on back-print garments (CHEST_BADGE).
 * COST below is never lower than this model (COST_MODEL / modelCost), and never lower than the hand-set figure it replaced.
 * The hourly margin watch (shop-fulfil.js) compares every real Qikink bill with this and emails the founder if profit < 10%. */
export const COST_MODEL = Object.freeze({
  air: 63.72, buffer: 40, dtgRate: 0.9, dtgMin: 100, dtfMin: 80, badge: 126, emb: 100, // emb: Qikink embroidery up to 5 x 2 in (UB08 beanie, Dec 2026)
  // type: [Qikink blank price (largest size), print kind dtg|dtf|inc, courier slabs, chest badge 1/0]
  blanks: Object.freeze({ 'oversized-tee': [260, 'dtg', 1, 1], 'hoodie': [740, 'dtg', 3, 1], 'sweatshirt': [390, 'dtg', 2, 1], 'classic-tee': [180, 'dtg', 1, 1],
    'womens-tee': [160, 'dtg', 1, 0], 'crop-top': [150, 'dtg', 1, 0], 'crop-tank': [137, 'dtg', 1, 0], 'baby-tee': [150, 'dtg', 1, 0], 'cropped-hoodie': [345, 'dtg', 2, 0],
    'mug': [174, 'inc', 1, 0], 'framed-poster': [326, 'inc', 2, 0], 'phone-case': [159, 'inc', 1, 0], 'cap': [224, 'dtf', 1, 0], 'tote': [190, 'dtg', 1, 0], 'tote-bag': [190, 'dtg', 1, 0],
    'scarf': [74, 'inc', 1, 0], 'stole': [197, 'inc', 1, 0], 'bandana': [88, 'inc', 1, 0], 'headband': [60, 'inc', 1, 0], 'scrunchie': [38, 'inc', 1, 0], 'bucket-hat': [291, 'dtf', 1, 0],
    'beanie': [137, 'emb', 1, 0], 'kids-tee': [150, 'dtg', 1, 0], 'kids-hoodie': [310, 'dtg', 2, 0], 'polo': [320, 'dtg', 1, 0], 'full-sleeve-tee': [270, 'dtg', 1, 1], 'varsity': [690, 'dtg', 3, 1],
    'womens-tank': [160, 'dtg', 1, 0], 'dog-tee': [180, 'dtg', 1, 0], 'pet-bandana': [88, 'inc', 1, 0], 'cushion': [156, 'inc', 1, 0], 'canvas': [245, 'inc', 2, 0], 'white-mug': [115, 'inc', 1, 0],
    'steel-bottle': [213, 'inc', 1, 0], 'notebook': [162, 'inc', 1, 0],
    // 7 Dec 2026 batch C (Qikink sku_descriptions.xlsx base prices): girls' tee, baby romper, acid-wash tee, trucker cap, tumbler, sipper, enamel mug
    'girls-tee': [100, 'dtg', 1, 0], 'romper': [105, 'dtg', 1, 0], 'acid-wash-tee': [430, 'dtg', 1, 1], 'trucker-cap': [224, 'dtf', 1, 0],
    'tumbler': [408, 'inc', 1, 0], 'sipper': [216, 'inc', 1, 0], 'enamel-mug': [254, 'inc', 1, 0],
    // 7 Dec 2026 bottomwear (Qikink prints these on the pocket only: one small print, billed at the DTG minimum)
    'joggers': [440, 'dtg', 2, 0], 'sweatpants': [480, 'dtg', 2, 0], 'terry-shorts': [360, 'dtg', 1, 0] }),
});
/* printW x printH come from PRODUCT_TYPES (defined below); called lazily. */
export function modelCost(type, dims) {
  const m = COST_MODEL.blanks[type];
  if (!m || !dims) return 0;
  const [blank, kind, slabs, badge] = m, area = dims.printW * dims.printH;
  const print = kind === 'dtg' ? Math.max(COST_MODEL.dtgMin, area * COST_MODEL.dtgRate) : kind === 'dtf' ? Math.max(COST_MODEL.dtfMin, area * COST_MODEL.dtgRate) : kind === 'emb' ? COST_MODEL.emb : 0;
  return Math.ceil((blank + print + (badge && CHEST_BADGE ? COST_MODEL.badge : 0)) * 1.05 + slabs * COST_MODEL.air + COST_MODEL.buffer);
}
const COST = Object.freeze({ // unit cost in rupees (>= modelCost, see above), output GST
  'oversized-tee': [668, 0.05], 'hoodie': [1300, 0.05], 'sweatshirt': [868, 0.05], 'classic-tee': [590, 0.05],
  'womens-tee': [383, 0.05], 'crop-top': [367, 0.05], 'crop-tank': [353, 0.05], 'baby-tee': [367, 0.05], 'cropped-hoodie': [635, 0.05],
  'mug': [299, 0.18], 'framed-poster': [722, 0.18], 'phone-case': [283, 0.18], 'cap': [447, 0.05], 'tote': [409, 0.05], 'tote-bag': [409, 0.05],
  'scarf': [418, 0.05], 'stole': [712, 0.05], 'bandana': [282, 0.05], 'headband': [167, 0.05], 'scrunchie': [156, 0.05],
  'bucket-hat': [494, 0.05], 'beanie': [360, 0.05],
  'kids-tee': [367, 0.05], 'kids-hoodie': [598, 0.05], 'polo': [545, 0.05], 'full-sleeve-tee': [679, 0.05], 'varsity': [1247, 0.05],
  'womens-tank': [377, 0.05], 'dog-tee': [398, 0.05], 'pet-bandana': [222, 0.05],
  'cushion': [309, 0.18], 'canvas': [437, 0.18], 'white-mug': [237, 0.18], 'steel-bottle': [340, 0.18], 'notebook': [287, 0.18],
  'girls-tee': [320, 0.05], 'romper': [325, 0.05], 'acid-wash-tee': [860, 0.05], 'trucker-cap': [447, 0.05],
  'tumbler': [545, 0.18], 'sipper': [343, 0.18], 'enamel-mug': [383, 0.18],
  'joggers': [735, 0.05], 'sweatpants': [777, 0.05], 'terry-shorts': [587, 0.05],
});
export const costOf = (type) => (COST[type] ? COST[type][0] : null);
const netOf = (rupees, gst) => rupees * (1 / (1 + gst) - PRICING.paymentFee);
/* Up to the next Rs ..49 or ..99 */
const tidy = (r) => { const c = Math.ceil(r), h = Math.floor(c / 100) * 100; return c <= h + 49 ? h + 49 : h + 99; };
export function priceFor(type, tier = 'standard') {
  const c = COST[type];
  if (!c) return null;
  const [cost, gst] = c;
  /* Staff range (founder, 15 Dec 2026): the team's own price, the lowest that still keeps the 20% profit floor after
   * printing, GST, courier and the payment fee. No code, member price or Coins can take it lower (maxDiscount 0). */
  if (tier === 'staff') return tidy((1 + PRICING.floorMargin) * cost / (1 / (1 + gst) - PRICING.paymentFee)) * 100;
  const std = tidy((1 + PRICING.minMarginAtSafe) * cost / ((1 - PRICING.safeDiscount) * (1 / (1 + gst) - PRICING.paymentFee)));
  const want = tier === 'hot' ? tidy(std * PRICING.hot) : tier === 'premium' ? tidy(std * PRICING.premium) : std;
  const ceiling = Math.floor(PRICING.maxMarkup * cost / (1 / (1 + gst) - PRICING.paymentFee));
  return Math.min(want, ceiling) * 100; // paise
}
/* Largest discount (0..1, whole percent) on this price that still leaves floorMargin profit. Server-side only. */
export function maxDiscountFor(type, pricePaise) {
  const c = COST[type];
  if (!c || !(pricePaise > 0)) return 0;
  const [cost, gst] = c;
  const d = 1 - (1 + PRICING.floorMargin) * cost / netOf(pricePaise / 100, gst);
  return Math.max(0, Math.floor(d * 100) / 100);
}

const TYPE_DEFS = Object.freeze({
  'oversized-tee': Object.freeze({ label: 'Oversized graphic tee', pricePaise: 89900, maxQty: 50, printW: 12, printH: 14 }),
  'hoodie': Object.freeze({ label: 'Oversized hoodie', pricePaise: 199900, maxQty: 50, printW: 12, printH: 14 }),
  'tote': Object.freeze({ label: 'Everyday tote bag', pricePaise: 59900, maxQty: 50, printW: 10, printH: 10 }),
  /* Added 29 Nov 2026 (Qikink's most-ordered apparel after oversized tees): same 12x14 print file. */
  'sweatshirt': Object.freeze({ label: 'Crewneck sweatshirt', pricePaise: 149900, maxQty: 50, printW: 12, printH: 14 }),
  'classic-tee': Object.freeze({ label: 'Classic round-neck tee', pricePaise: 69900, maxQty: 50, printW: 12, printH: 14 }),
  /* Added 29 Nov 2026 from Qikink's catalogue: the same art as a black 11 oz mug and a black-framed A3 poster.
   * They use their own print files (mug.png, poster.png) made by tools/shop-engine/extras.py. */
  'mug': Object.freeze({ label: 'Black coffee mug (11 oz)', pricePaise: 54900, maxQty: 50, printW: 9, printH: 3.5, file: 'mug.png', mockup: 'mug-mockup.jpg', placement: 'front', extra: 'mug' }),
  'framed-poster': Object.freeze({ label: 'Framed A3 poster', pricePaise: 149900, maxQty: 20, printW: 11.7, printH: 16.5, file: 'poster.png', mockup: 'poster-mockup.jpg', placement: 'front', extra: 'poster' }),
  /* Added 30 Nov 2026 (founder: tees, hoodies, mugs, mobile covers, caps and other in-demand items). Own print
   * files made by tools/shop-engine/curated.py; sold only once Qikink accepts the SKU (qikink-autosetup.js).
   * tote-bag reuses the proven 'tote' blank with art made for it. */
  'phone-case': Object.freeze({ label: 'Glass phone case', pricePaise: 49900, maxQty: 50, printW: 3.2, printH: 6.6, file: 'case.png', mockup: 'case-mockup.jpg', placement: 'front', extra: 'case' }),
  'cap': Object.freeze({ label: 'Black cap', pricePaise: 59900, maxQty: 50, printW: 4, printH: 2.5, file: 'cap.png', mockup: 'cap-mockup.jpg', placement: 'front', extra: 'cap' }),
  'tote-bag': Object.freeze({ label: 'Black tote bag', pricePaise: 59900, maxQty: 50, printW: 10, printH: 10, file: 'tote.png', mockup: 'tote-mockup.jpg', placement: 'front', extra: 'tote', blanksFrom: 'tote' }),
  /* Batch A, 3 Dec 2026 (founder: carry every Qikink category, women's items, scarves, bandanas), codes from
   * Qikink's SKU sheet (Google Drive "RoamWise Shop – Qikink catalogue (keep)"). Women's tops are apparel
   * companions: the design's big art printed on the FRONT (no pocket badge), scaled to the smaller garment. */
  'womens-tee': Object.freeze({ label: "Women's classic tee", pricePaise: 64900, maxQty: 50, printW: 10, printH: 11.7, placement: 'front' }),
  'crop-top': Object.freeze({ label: "Women's crop top", pricePaise: 64900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  'crop-tank': Object.freeze({ label: "Women's crop tank", pricePaise: 59900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  'baby-tee': Object.freeze({ label: "Women's baby tee", pricePaise: 64900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  'cropped-hoodie': Object.freeze({ label: "Women's cropped hoodie", pricePaise: 129900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  /* All-over printed (sublimation, white base) accessories and hats: own print files from curated.py. */
  'scarf': Object.freeze({ label: 'All-over printed scarf (55 cm)', pricePaise: 44900, maxQty: 50, printW: 21.65, printH: 21.65, file: 'scarf.png', mockup: 'scarf-mockup.jpg', placement: 'front', extra: 'scarf' }),
  'stole': Object.freeze({ label: 'All-over printed stole', pricePaise: 79900, maxQty: 50, printW: 20, printH: 70, file: 'stole.png', mockup: 'stole-mockup.jpg', placement: 'front', extra: 'stole' }),
  'bandana': Object.freeze({ label: 'Printed bandana', pricePaise: 34900, maxQty: 50, printW: 20, printH: 20, file: 'bandana.png', mockup: 'bandana-mockup.jpg', placement: 'front', extra: 'bandana' }),
  'headband': Object.freeze({ label: 'Printed headband', pricePaise: 19900, maxQty: 50, printW: 20, printH: 4, file: 'headband.png', mockup: 'headband-mockup.jpg', placement: 'front', extra: 'headband', also: Object.freeze(['bk']) }), // Qikink: Front + Back required
  'scrunchie': Object.freeze({ label: 'Printed scrunchie', pricePaise: 19900, maxQty: 50, printW: 20, printH: 4, file: 'scrunchie.png', mockup: 'scrunchie-mockup.jpg', placement: 'front', extra: 'scrunchie' }),
  'bucket-hat': Object.freeze({ label: 'Black bucket hat', pricePaise: 74900, maxQty: 50, printW: 4, printH: 2.5, file: 'hat.png', mockup: 'hat-mockup.jpg', placement: 'front', extra: 'hat' }),
  /* Batch B (3 Dec 2026): kids, more men's and women's wear, home, drinkware, stationery and pets. */
  'kids-tee': Object.freeze({ label: "Kids' tee", pricePaise: 64900, maxQty: 50, printW: 8, printH: 9.3, placement: 'front' }),
  'kids-hoodie': Object.freeze({ label: "Kids' hoodie", pricePaise: 109900, maxQty: 50, printW: 8, printH: 9.3, placement: 'front' }),
  'polo': Object.freeze({ label: 'Polo T-shirt', pricePaise: 99900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  'full-sleeve-tee': Object.freeze({ label: 'Full-sleeve tee', pricePaise: 109900, maxQty: 50, printW: 12, printH: 14 }),
  'varsity': Object.freeze({ label: 'Varsity jacket', pricePaise: 209900, maxQty: 50, printW: 12, printH: 14 }),
  'womens-tank': Object.freeze({ label: "Women's tank top", pricePaise: 64900, maxQty: 50, printW: 9, printH: 10.5, placement: 'front' }),
  'dog-tee': Object.freeze({ label: 'Dog T-shirt', pricePaise: 74900, maxQty: 20, printW: 6, printH: 7, placement: 'back', noPocket: true }),
  'pet-bandana': Object.freeze({ label: 'Pet bandana', pricePaise: 44900, maxQty: 20, printW: 10, printH: 10, file: 'petbandana.png', mockup: 'petbandana-mockup.jpg', placement: 'front', extra: 'petbandana' }),
  'cushion': Object.freeze({ label: 'Cushion cover (16 in)', pricePaise: 64900, maxQty: 20, printW: 16, printH: 16, file: 'cushion.png', mockup: 'cushion-mockup.jpg', placement: 'front', extra: 'cushion' }),
  'canvas': Object.freeze({ label: 'Canvas print (8 x 12 in)', pricePaise: 99900, maxQty: 10, printW: 8, printH: 12, file: 'canvas.png', mockup: 'canvas-mockup.jpg', placement: 'front', extra: 'canvas' }),
  'white-mug': Object.freeze({ label: 'White coffee mug (11 oz)', pricePaise: 49900, maxQty: 50, printW: 9, printH: 3.5, file: 'wmug.png', mockup: 'wmug-mockup.jpg', placement: 'front', extra: 'wmug' }),
  'steel-bottle': Object.freeze({ label: 'Steel water bottle (750 ml)', pricePaise: 74900, maxQty: 50, printW: 2.5, printH: 7, file: 'bottle.png', mockup: 'bottle-mockup.jpg', placement: 'front', extra: 'bottle' }),
  'notebook': Object.freeze({ label: 'A5 notebook', pricePaise: 59900, maxQty: 50, printW: 5.8, printH: 8.3, file: 'notebook.png', mockup: 'notebook-mockup.jpg', placement: 'front', extra: 'notebook' }),
  /* Batch C (7 Dec 2026, founder: carry Qikink's full range, kids first). */
  'girls-tee': Object.freeze({ label: "Girls' tee", pricePaise: 59900, maxQty: 50, printW: 8, printH: 9.3, placement: 'front' }),
  'romper': Object.freeze({ label: 'Baby romper (0 to 12 months)', pricePaise: 59900, maxQty: 50, printW: 5, printH: 5.8, placement: 'front' }),
  'acid-wash-tee': Object.freeze({ label: 'Acid-wash oversized tee', pricePaise: 129900, maxQty: 50, printW: 12, printH: 14 }),
  'trucker-cap': Object.freeze({ label: 'Trucker cap', pricePaise: 69900, maxQty: 50, printW: 4, printH: 2.5, file: 'tcap.png', mockup: 'tcap-mockup.jpg', placement: 'front', extra: 'tcap' }),
  'tumbler': Object.freeze({ label: 'Insulated tumbler (20 oz)', pricePaise: 109900, maxQty: 50, printW: 2.5, printH: 7, file: 'tumbler.png', mockup: 'tumbler-mockup.jpg', placement: 'front', extra: 'tumbler' }),
  'sipper': Object.freeze({ label: 'Sipper bottle (750 ml)', pricePaise: 74900, maxQty: 50, printW: 2.5, printH: 7, file: 'sipper.png', mockup: 'sipper-mockup.jpg', placement: 'front', extra: 'sipper' }),
  /* Bottomwear (7 Dec 2026, founder: "if it only prints in the pocket then create pocket friendly designs"). Qikink prints
   * joggers, sweatpants and shorts on the pocket only, so these carry their own small emblem (legpocket.png, 3.5 in) and are
   * listed only on the pocket designs (tools/shop-engine/pockets.py). placementSku is whichever pocket code Qikink's sandbox accepts. */
  'joggers': Object.freeze({ label: 'Joggers (pocket print)', pricePaise: 139900, maxQty: 50, printW: 3.5, printH: 3.5, file: 'legpocket.png', mockup: 'legpocket-mockup.jpg', placement: 'front', extra: 'legpocket' }),
  'sweatpants': Object.freeze({ label: 'Sweatpants (pocket print)', pricePaise: 149900, maxQty: 50, printW: 3.5, printH: 3.5, file: 'legpocket.png', mockup: 'legpocket-mockup.jpg', placement: 'front', extra: 'legpocket' }),
  'terry-shorts': Object.freeze({ label: 'Terry shorts (pocket print)', pricePaise: 109900, maxQty: 50, printW: 3.5, printH: 3.5, file: 'legpocket.png', mockup: 'legpocket-mockup.jpg', placement: 'front', extra: 'legpocket' }),
  'enamel-mug': Object.freeze({ label: 'Enamel camping mug', pricePaise: 69900, maxQty: 50, printW: 9, printH: 3.5, file: 'emug.png', mockup: 'emug-mockup.jpg', placement: 'front', extra: 'emug' }),
  'beanie': Object.freeze({ label: 'Embroidered beanie', pricePaise: 59900, maxQty: 50, printW: 5, printH: 2, file: 'beanie.png', mockup: 'beanie-mockup.jpg', placement: 'front', extra: 'beanie' }),
});
/* Standard prices from the cost model above (premium / best-seller prices: productFromDesign). */
export const PRODUCT_TYPES = Object.freeze(Object.fromEntries(Object.entries(TYPE_DEFS).map(([k, v]) => [k, Object.freeze({ ...v, pricePaise: priceFor(k) || v.pricePaise })])));
export const EXTRAS = Object.freeze(['mug', 'framed-poster', 'phone-case', 'cap', 'tote-bag', 'scarf', 'stole', 'bandana', 'headband', 'scrunchie', 'bucket-hat', 'beanie',
  'pet-bandana', 'cushion', 'canvas', 'white-mug', 'steel-bottle', 'notebook', 'trucker-cap', 'tumbler', 'sipper', 'enamel-mug',
  'joggers', 'sweatpants', 'terry-shorts']);

/* One apparel design is offered on every apparel blank that has proven SKUs (same print file), so each
 * design becomes up to 4 products. Companion product id = <design id>--<short>. Totes keep their own art. */
export const APPAREL = Object.freeze(['oversized-tee', 'hoodie', 'sweatshirt', 'classic-tee', 'womens-tee', 'crop-top', 'crop-tank', 'baby-tee', 'cropped-hoodie',
  'kids-tee', 'kids-hoodie', 'polo', 'full-sleeve-tee', 'varsity', 'womens-tank', 'dog-tee', 'girls-tee', 'romper', 'acid-wash-tee']);
const SHORT = Object.freeze({ 'oversized-tee': 'ot', 'hoodie': 'hd', 'sweatshirt': 'sw', 'classic-tee': 'ct', 'mug': 'mg', 'framed-poster': 'fp', 'phone-case': 'pc', 'cap': 'cp', 'tote-bag': 'tb',
  'womens-tee': 'wt', 'crop-top': 'cr', 'crop-tank': 'ck', 'baby-tee': 'bt', 'cropped-hoodie': 'ch', 'scarf': 'sf', 'stole': 'st', 'bandana': 'bd', 'headband': 'hb', 'scrunchie': 'sc', 'bucket-hat': 'bh', 'beanie': 'bn',
  'kids-tee': 'kt', 'kids-hoodie': 'kh', 'polo': 'po', 'full-sleeve-tee': 'fs', 'varsity': 'vj', 'womens-tank': 'tk', 'dog-tee': 'dg', 'pet-bandana': 'pb',
  'cushion': 'cu', 'canvas': 'cv', 'white-mug': 'wm', 'steel-bottle': 'sb', 'notebook': 'nb',
  'girls-tee': 'gt', 'romper': 'rp', 'acid-wash-tee': 'aw', 'trucker-cap': 'tc', 'tumbler': 'tu', 'sipper': 'sp', 'enamel-mug': 'em',
  'joggers': 'jg', 'sweatpants': 'pt', 'terry-shorts': 'ts' });
export const shortOf = (type) => SHORT[type] || '';
/* Lifestyle photos (curated.py + shop/curated-src/lifestyle.json): key -> product types it shows. */
const LIFESTYLE = Object.freeze({ tm: ['oversized-tee', 'classic-tee'], tf: ['oversized-tee', 'womens-tee'], hd: ['hoodie', 'sweatshirt'],
  cr: ['crop-top', 'baby-tee', 'crop-tank'], mg: ['mug'], cp: ['cap', 'bucket-hat'],
  /* 4 Dec 2026 fashion poses */ ms: ['oversized-tee', 'classic-tee'], fs: ['oversized-tee', 'womens-tee'], hr: ['hoodie', 'sweatshirt'], hc: ['hoodie', 'sweatshirt'], cb: ['oversized-tee', 'classic-tee', 'womens-tee'], dh: ['hoodie', 'sweatshirt'], sq: ['oversized-tee', 'classic-tee'], cs: ['crop-top', 'baby-tee'], cm: ['crop-top', 'baby-tee', 'crop-tank'], tb: ['tote-bag'], sc: ['cap', 'bucket-hat'], bd: ['oversized-tee', 'womens-tee'] });
/* A curated row lists a product only if curated.py made a photo mockup for it ('ph-<short>' in extras). */
const hasPhoto = (row, typeKey) => String(row.extras || '').split(',').includes('ph-' + SHORT[typeKey]);
/* Same folder, another file; keeps a ?v= cache-busting version (curated publish) so new art shows at once. */
const sibling = (u, f) => { const s = String(u || ''), q = s.indexOf('?'); return (q < 0 ? s : s.slice(0, q)).replace(/[^/]+$/, f) + (q < 0 ? '' : s.slice(q)); };
export const designOf = (productId) => String(productId || '').split('--')[0];
/* Staff range (founder, 15 Dec 2026): designs with collection 'staff' are sold only to signed-in, active RoamWise team
 * members (worker/lib/shop-staff.js). They never appear in the public catalogue, feed, search, clicks or Popular now. */
export const STAFF_COLLECTION = 'staff';
export const STAFF_MAX_QTY = 3; // per product per order: team kit, not stock for resale
export const isStaffRow = (row) => String((row && row.collection) || '') === STAFF_COLLECTION;
export const isCurated = (row) => /^curated:/.test(String((row && row.source) || ''));

export const LIMITS = Object.freeze({
  maxLive: 200,           // designs on sale at once; the oldest drop off past this (150 until 31 Dec 2026, when 171 were listed)
  maxNewPerDay: 100,      // designs the cron may promote from review to live per day (founder: 100 sellable items, 29 Nov 2026)
  retireUnsoldDays: 45,   // live this long with zero sales -> retired (kept for fulfilment of old orders)
  retireColdDays: 90,     // had sales but none in this many days -> retired
  popular: 4,             // products featured in "Popular now" on the shop page
});

export const DESIGN_ID = /^auto-\d{8}-[a-z0-9-]{2,40}$/;
const DAY = 86400000;

export function istDay(ms) {
  return new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
}

const httpsUrl = (u) => typeof u === 'string' && /^https:\/\/[^\s"'<>]+$/.test(u) && u.length <= 500;

/* A D1 row -> a checkout product, or null when it must not be sold (bad data, type off, no blanks). */
export function productFromDesign(row, blanks, opts = {}) {
  if (!row || !DESIGN_ID.test(String(row.id || ''))) return null;
  const typeKey = opts.type || row.product_type;
  const companion = typeKey !== row.product_type;
  const type = PRODUCT_TYPES[typeKey];
  const isExtra = !!(type && type.extra);
  if (isExtra && !String(row.extras || '').split(',').includes(type.extra)) return null;
  if (companion && !isExtra && !(APPAREL.includes(typeKey) && APPAREL.includes(row.product_type))) return null;
  const typeBlanks = blanks && type && blanks[type.blanksFrom || typeKey];
  if (!type || !Array.isArray(typeBlanks) || !typeBlanks.length) return null;
  if (!httpsUrl(row.print_url) || !httpsUrl(row.mockup_url)) return null;
  /* Founder decision (29 Nov 2026): the shop lists only designs with proper art AND a real photo of the garment
   * they are sold on. curatedOnly lists founder-made art (source 'curated:...') on its own garment only: no
   * companion hoodie/sweatshirt/mug that would show a tee picture. Old orders still resolve (includeRetired). */
  /* 30 Nov 2026: a curated design may also be sold on another product when curated.py photographed it on that
   * product (photo of the real blank, 'ph-<short>' in extras); its listing image is then mockup-<short>.jpg. */
  const photo = (companion || isExtra) && isCurated(row) && hasPhoto(row, typeKey);
  if (opts.curatedOnly && !opts.includeRetired && (!isCurated(row) || ((companion || isExtra) && !photo))) return null;
  const sellable = row.status === 'live' || (opts.includeRetired && row.status === 'retired');
  if (!sellable) return null;
  const placement = type.placement || (row.placement === 'front' ? 'front' : 'back');
  const swap = (u, f) => (isExtra ? sibling(u, f) : u);
  const artVersion = (/[?&]v=([a-z0-9]{1,20})/.exec(String(row.print_url || '')) || [])[1] || '';
  const link = swap(row.print_url, type.file);
  const mockup = photo ? sibling(row.mockup_url, 'mockup-' + SHORT[typeKey] + '.jpg') : swap(row.mockup_url, type.mockup);
  /* Back print + chest-pocket badge (founder decision, 30 Nov 2026): rows with 'pocket' in extras carry a second
   * file, pocket.png, a full 12x14 in front canvas with the small badge at the pocket position, printed on the
   * front. The big art is the back print. Mockups: back.jpg / front.jpg beside mockup.jpg (the listing image). */
  const pocket = CHEST_BADGE && !isExtra && !type.noPocket && placement === 'back' && String(row.extras || '').split(',').includes('pocket')
    ? Object.freeze({ link: sibling(row.print_url, 'pocket.png'), mockup: sibling(row.mockup_url, 'front.jpg'), widthIn: 12, heightIn: 14 })
    : null;
  /* a back-print curated design has back.jpg (the back view) beside its listing image: Qikink gets that as the mockup */
  const backView = !isExtra && !photo && placement === 'back' && (pocket || isCurated(row) || String(row.extras || '').split(',').includes('pocket'));
  const designMockup = backView ? sibling(row.mockup_url, 'back.jpg') : mockup;
  const variants = typeBlanks
    .filter((b) => b && /^[a-z0-9-]{1,24}$/.test(b.id || '') && typeof b.sku === 'string' && b.sku.length > 0 && b.sku.length <= 50)
    /* light garments only for buyer-made (personalised) designs: shop art is made for dark garments (5 Dec 2026) */
    .filter((b) => !b.light || /^personal:/.test(String(row.source || '')))
    .map((b) => Object.freeze({
      id: b.id, label: String(b.label || b.id).slice(0, 60), qikinkSku: b.sku, ...(b.colour ? { colour: b.colour } : {}),
      design: Object.freeze({
        /* the art version is part of the code: Qikink reuses a known design_code's stored file, so redrawn art must get a new code */
        code: ((isExtra ? row.id + '-' + SHORT[typeKey] : row.id) + (artVersion ? '~' + artVersion : '')).slice(0, 60), placement, link, mockup: designMockup,
        ...(pocket ? { pocket } : {}),
        widthIn: (companion ? type.printW : Number(row.print_w_in)) || type.printW, heightIn: (companion ? type.printH : Number(row.print_h_in)) || type.printH,
        ...(/^\d{1,2}$/.test(String(b.printTypeId || '')) ? { printTypeId: String(b.printTypeId) } : {}),
        ...(type.also ? { also: type.also } : {}),
        /* pocket-only garments: the panel code the sandbox proved for this blank (qikink-autosetup.js), e.g. a pocket */
        ...(/^[a-z]{2,5}$/.test(String(b.placementSku || '')) ? { placementSku: b.placementSku } : {}),
      }),
    }));
  if (!variants.length) return null;
  const productId = companion ? row.id + '--' + SHORT[typeKey] : row.id;
  /* Price tier: this week's best sellers (opts.hot, from real sales and clicks) > premium designs ('premium' in
   * extras, set by the founder in designs.json) > standard. */
  /* Staff range rows (collection 'staff', shop-staff.js): always the staff price, never hot or premium. */
  const staff = isStaffRow(row);
  const tier = staff ? 'staff' : opts.hot && opts.hot.has && opts.hot.has(productId) ? 'hot' : String(row.extras || '').split(',').includes('premium') ? 'premium' : 'standard';
  return Object.freeze({
    id: productId,
    design: row.id,
    name: String(row.title || '').slice(0, 80) + ' · ' + type.label,
    type: type.label,
    description: String(row.tagline || '').slice(0, 240) || 'An original RoamWise design, printed on demand for you.',
    image: mockup,
    pricePaise: priceFor(typeKey, tier) || type.pricePaise,
    tier,
    gallery: Object.freeze(String(row.extras || '').split(',').filter((t) => /^ls-[a-z]{2}$/.test(t) && (LIFESTYLE[t.slice(3)] || []).includes(typeKey))
      .map((t) => sibling(row.mockup_url, 'lifestyle-' + t.slice(3) + '.jpg'))),
    maxDiscount: staff ? 0 : maxDiscountFor(typeKey, priceFor(typeKey, tier) || type.pricePaise), // server-side only (not in publicCatalogue)
    gstRate: (COST[typeKey] || [0, 0.05])[1], // server-side only: the invoice works GST out of the price at this rate
    maxQty: staff ? Math.min(type.maxQty, STAFF_MAX_QTY) : type.maxQty,
    ...(staff ? { staff: true } : {}),
    fulfilment: 'qikink',
    auto: true,
    collection: String(row.collection || 'drops').slice(0, 20),
    variants: Object.freeze(variants),
  });
}

/* Static catalogue + engine products. Static ids always win; at most LIMITS.maxLive live auto products. */
export function mergeCatalogue(base, rows, blanks, opts = {}) {
  const ids = new Set(base.products.map((p) => p.id));
  const extra = [];
  let designs = 0;
  for (const r of rows || []) {
    if (ids.has(r && r.id)) continue;
    if (isStaffRow(r) && !opts.staff && !opts.includeRetired) continue; // team-only range (shop-staff.js)
    if (!opts.includeRetired && designs >= LIMITS.maxLive) break;
    const types = [...(APPAREL.includes(r && r.product_type) ? [r.product_type, ...APPAREL.filter((t) => t !== r.product_type)] : [r && r.product_type]), ...EXTRAS];
    let any = false;
    for (const t of types) {
      const p = productFromDesign(r, blanks, { ...opts, type: t });
      if (!p || ids.has(p.id)) continue;
      ids.add(p.id); extra.push(p); any = true;
    }
    if (any) designs += 1;
  }
  if (!extra.length) return base;
  return Object.freeze({ ...base, products: Object.freeze([...base.products, ...extra]) });
}

/* Sales lines -> per product {units, revenuePaise, orders, last, recentUnits(14d)}. */
export function salesStats(lines, nowMs) {
  const since14 = istDay(nowMs - 14 * DAY);
  const out = {};
  for (const l of lines || []) {
    const s = out[l.product_id] || (out[l.product_id] = { units: 0, revenuePaise: 0, orders: 0, last: null, recentUnits: 0, recentRevenuePaise: 0 });
    s.units += Number(l.units) || 0;
    s.revenuePaise += Number(l.revenue_paise) || 0;
    s.orders += 1;
    if (!s.last || l.day > s.last) s.last = l.day;
    if (l.day >= since14) { s.recentUnits += Number(l.units) || 0; s.recentRevenuePaise += Number(l.revenue_paise) || 0; }
  }
  return out;
}

const ageDays = (iso, nowMs) => (iso ? (nowMs - Date.parse(String(iso).replace(' ', 'T') + (String(iso).endsWith('Z') ? '' : 'Z'))) / DAY : 0);

/* Daily lifecycle decisions. Returns { promote: [ids], retire: [{id, reason}] }. */
export function lifecycle(designs, stats, nowMs, opts = {}) {
  const has = (t) => !opts.blanks || (Array.isArray(opts.blanks[t]) && opts.blanks[t].length > 0);
  const sellableType = (t) => has(t) || (APPAREL.includes(t) && APPAREL.some(has));
  const live = designs.filter((d) => d.status === 'live' && sellableType(d.product_type));
  /* A design's sales include its companion products (same design on other apparel blanks). */
  const byDesign = {};
  for (const [id, s] of Object.entries(stats || {})) {
    const k = designOf(id), t = byDesign[k] || (byDesign[k] = { units: 0, last: null, recentUnits: 0 });
    t.units += s.units || 0; t.recentUnits += s.recentUnits || 0; if (s.last && (!t.last || s.last > t.last)) t.last = s.last;
  }
  const retire = [];
  for (const d of live) {
    const s = byDesign[d.id];
    const age = ageDays(d.live_at || d.created_at, nowMs);
    if (!s && age >= LIMITS.retireUnsoldDays) retire.push({ id: d.id, reason: 'no sales in ' + LIMITS.retireUnsoldDays + ' days' });
    else if (s && s.last && (nowMs - Date.parse(s.last + 'T00:00:00Z')) / DAY >= LIMITS.retireColdDays) retire.push({ id: d.id, reason: 'no sales in ' + LIMITS.retireColdDays + ' days' });
  }
  const promote = [];
  if (opts.autopublish) {
    let room = LIMITS.maxLive - (live.length - retire.length);
    const queue = designs.filter((d) => d.status === 'review' && qcPassed(d) && sellableType(d.product_type)).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    for (const d of queue) {
      if (room <= 0 || promote.length >= LIMITS.maxNewPerDay) break;
      promote.push(d.id); room -= 1;
    }
  }
  return { promote, retire };
}

export function qcPassed(d) {
  try { const q = JSON.parse(d.qc_json || '{}'); return q && q.passed === true; } catch (_) { return false; }
}

/* On-site popularity: purchases count far more than clicks; recent activity (14 days) leads.
 * clicks: [{product_id, day, clicks}] (30 days), stats: salesStats(). Returns ids with score > 0, best first. */
/* Best sellers for the 'hot' price tier, decided once a day so a price never changes mid-checkout. Needs real
 * demand: >= 3 units sold in 14 days, or >= 40 product clicks in 14 days. At most 12 products. */
export function hotProducts(clicks, stats, nowMs, limit = 12) {
  const since14 = istDay(nowMs - 14 * DAY);
  const cl = {};
  for (const c of clicks || []) if (c.day >= since14) cl[c.product_id] = (cl[c.product_id] || 0) + (Number(c.clicks) || 0);
  const ids = new Set([...Object.keys(cl), ...Object.keys(stats || {})]);
  return [...ids].map((id) => ({ id, units: (stats && stats[id] && stats[id].recentUnits) || 0, clicks: cl[id] || 0 }))
    .filter((x) => x.units >= 3 || x.clicks >= 40)
    .sort((a, b) => b.units - a.units || b.clicks - a.clicks || a.id.localeCompare(b.id))
    .slice(0, limit).map((x) => x.id);
}

export function popularity(clicks, stats, nowMs, limit = LIMITS.popular) {
  const since14 = istDay(nowMs - 14 * DAY);
  const score = {};
  for (const c of clicks || []) {
    const n = Number(c.clicks) || 0;
    score[c.product_id] = (score[c.product_id] || 0) + (c.day >= since14 ? n : n / 2);
  }
  for (const [id, s] of Object.entries(stats || {})) score[id] = (score[id] || 0) + s.recentUnits * 40 + s.units * 10;
  return Object.entries(score).filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit).map(([id]) => id);
}
