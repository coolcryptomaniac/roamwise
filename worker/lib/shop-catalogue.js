/* RoamWise shop catalogue: the ONLY source of prices for merchandise checkout.
 * The browser never sends a price; the Worker prices every order from this file.
 * Prices are integer paise. qikinkSku stays server-side and is never published.
 *
 * To add a Qikink product: append an entry (price = RoamWise retail price, not Qikink cost),
 * add its variants, and deploy the Worker. Only products listed here can be bought. */
export const SHOP_CATALOGUE = Object.freeze({
  version: 1,
  currency: 'INR',
  /* Delivery fee by PIN (founder decision, 8 Nov 2026): free from Rs 1,000; otherwise Rs 99, or Rs 149 for
   * zones couriers charge extra for. Cost basis: Qikink bills Rs 63.70 per 500 g incl. GST (air), and up to
   * Rs 127.40 per 500 g where India Post serves north-east PINs (qikink.com/shipping, checked 8 Nov 2026).
   * Rules are checked in order; first matching prefix wins.
   *   18, 19  Jammu & Kashmir, Ladakh        78, 79  Assam and the north-east states
   *   744     Andaman & Nicobar              6825    Lakshadweep (6825xx) */
  shipping: Object.freeze({
    rules: Object.freeze([Object.freeze({ pinPrefixes: Object.freeze(['18', '19', '78', '79', '744', '6825']), feePaise: 14900 })]),
    defaultFeePaise: 9900,
    freeAbovePaise: 100000,
  }),
  products: Object.freeze([
    Object.freeze({
      id: 'almora-after-dark-hoodie',
      name: 'Almora After Dark Oversized Hoodie',
      type: 'Unisex oversized hoodie',
      description: 'A geru-red Himalayan ridgeline across the back, a small mountain crest on the chest and an Aipan-inspired stripe on the right sleeve. 400 GSM, 90% cotton and 10% polyester.',
      image: 'https://roamwise.co.in/shop/img/hoodie.jpg',
      pricePaise: 239900, maxDiscount: 0.33, // max discount keeping >= 20% profit (shop-engine-core.js)
      maxQty: 50,
      fulfilment: 'qikink',
      variants: Object.freeze([
        Object.freeze({ id: 'black-s', label: 'Black · Size S', qikinkSku: 'v-9R6l3yaFaVZW1scJMRQqubfWrwza9XuZ' }),
      ]),
    }),
    Object.freeze({
      id: 'roamwise-mandala-headband',
      name: 'RoamWise Red Mandala Headband',
      type: 'All-over printed headband',
      description: 'A stretch headband with a cream mandala and floral border on geru red. All-over printed on demand, standard size.',
      image: 'https://roamwise.co.in/shop/img/headband.jpg',
      pricePaise: 34900, maxDiscount: 0.39, // max discount keeping >= 20% profit (shop-engine-core.js)
      maxQty: 50,
      fulfilment: 'qikink',
      variants: Object.freeze([
        Object.freeze({ id: 'standard', label: 'Red · Standard size', qikinkSku: 'v-9R6l3yaFaVZW1scJMxcpubfWrwzY-Xua' }),
      ]),
    }),
    Object.freeze({
      id: 'roamwise-mandala-tote',
      name: 'RoamWise Red Mandala Large Tote Bag',
      type: 'Unisex all-over printed large tote',
      description: 'A large tote with a cream mandala, floral corners and a mountain-ridge border on geru red. All-over printed on demand, standard size.',
      image: 'https://roamwise.co.in/shop/img/tote.jpg',
      pricePaise: 84900, maxDiscount: 0.36, // max discount keeping >= 20% profit (shop-engine-core.js)
      maxQty: 50,
      fulfilment: 'qikink',
      variants: Object.freeze([
        Object.freeze({ id: 'standard', label: 'Red · Standard size', qikinkSku: 'v-9R6l3yaFaVZW1scJMhArubfWrwzY9HWb' }),
      ]),
    }),
  ]),
});

/* What the browser may see: no SKUs, no supplier data. */
export function publicCatalogue(cat = SHOP_CATALOGUE) {
  return {
    version: cat.version,
    currency: cat.currency,
    products: cat.products.map((p) => ({
      id: p.id, name: p.name, type: p.type, description: p.description, image: p.image,
      pricePaise: p.pricePaise, maxQty: p.maxQty,
      ...(p.auto ? { auto: true, collection: p.collection || 'drops', ...(p.design && p.design !== p.id ? { design: p.design } : {}), ...(p.tier && p.tier !== 'standard' ? { tier: p.tier } : {}) } : {}),
      ...(Array.isArray(p.gallery) && p.gallery.length ? { gallery: p.gallery.filter((u) => /^https:\/\/[^\s"'<>]+$/.test(u)).slice(0, 6) } : {}),
      variants: p.variants.map((v) => ({ id: v.id, label: v.label })),
    })),
  };
}
