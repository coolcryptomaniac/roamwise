/* Shop KPIs: revenue, GST set aside, gateway fee, product cost and profit for every paid merchandise order.
 * Pure (no I/O), so the admin endpoint and the tests share one calculation.
 *
 * Per order:
 *   revenue   what the buyer paid (totalPaise; RoamWise Coins are a discount, so they are not revenue)
 *   gst       GST inside that price (lib/shop-invoice.js taxLines, as if registered): kept aside even while
 *             RoamWise is under the GST threshold, per the founder's decision to collect and record it
 *   fee       payment gateway fee (PRICING.paymentFee) on Cashfree/UPI; none on wallet orders
 *   cost      the real Qikink bill when tracking has fetched it (qikinkCostRs, plus GST on goods and courier,
 *             the same formula as the hourly margin watch in shop-fulfil.js), otherwise the cost model per
 *             product type (COST in shop-engine-core.js), which already includes GST, courier and a buffer
 *   profit    revenue - gst - fee - cost
 * costSource says which one was used ('qikink' | 'model' | 'unknown') so estimates are never shown as actuals. */
import { costOf, PRICING } from './shop-engine-core.js';
import { taxLines } from './shop-invoice.js';

const REFUNDED = /refund|cancel/i;
const rs = (paise) => Math.round((Number(paise) || 0) / 100);

/* Product type key from a catalogue product type label or a line name ("Almora After Dark · Oversized hoodie"). */
const TYPE_HINTS = [
  [/cropped hoodie/i, 'cropped-hoodie'], [/kids? hoodie/i, 'kids-hoodie'], [/hoodie/i, 'hoodie'], [/sweatshirt/i, 'sweatshirt'],
  [/varsity/i, 'varsity'], [/polo/i, 'polo'], [/full[- ]sleeve/i, 'full-sleeve-tee'], [/kids? tee/i, 'kids-tee'], [/girls'? tee/i, 'girls-tee'], [/romper/i, 'romper'], [/joggers/i, 'joggers'], [/sweatpants/i, 'sweatpants'], [/terry shorts/i, 'terry-shorts'], [/acid[- ]wash/i, 'acid-wash-tee'], [/trucker/i, 'trucker-cap'], [/enamel/i, 'enamel-mug'], [/dog tee/i, 'dog-tee'],
  [/baby tee/i, 'baby-tee'], [/crop tank/i, 'crop-tank'], [/crop top/i, 'crop-top'], [/women'?s tank/i, 'womens-tank'], [/women'?s tee/i, 'womens-tee'],
  [/oversized/i, 'oversized-tee'], [/round[- ]neck|classic tee/i, 'classic-tee'], [/\btee\b|t-shirt/i, 'oversized-tee'],
  [/white mug/i, 'white-mug'], [/mug/i, 'mug'], [/poster/i, 'framed-poster'], [/phone case/i, 'phone-case'], [/bucket hat/i, 'bucket-hat'],
  [/\bcap\b/i, 'cap'], [/beanie/i, 'beanie'], [/tote/i, 'tote-bag'], [/pet bandana/i, 'pet-bandana'], [/bandana/i, 'bandana'],
  [/headband/i, 'headband'], [/scrunchie/i, 'scrunchie'], [/stole/i, 'stole'], [/scarf/i, 'scarf'], [/cushion/i, 'cushion'],
  [/canvas/i, 'canvas'], [/sipper/i, 'sipper'], [/tumbler/i, 'tumbler'], [/bottle/i, 'steel-bottle'], [/notebook/i, 'notebook'],
];
export function typeKeyOf(text) {
  const t = String(text || '');
  for (const [re, key] of TYPE_HINTS) if (re.test(t)) return key;
  return null;
}

export function isPaidOrder(o) {
  if (!o || o.environment === 'sandbox') return false;
  if (REFUNDED.test(String(o.status || '')) || o.refundedAt) return false;
  return o.status === 'paid' || !!o.paidAt;
}

export function orderEconomics(o, types = {}) {
  const revenue = rs(o.totalPaise);
  const gst = rs(taxLines(o, true).lines.reduce((s, l) => s + l.taxPaise, 0));
  const fee = o.method === 'wallet' || o.paymentProvider === 'wallet' ? 0 : Math.round(revenue * PRICING.paymentFee);
  let cost = 0, costSource = 'model';
  if (Number(o.qikinkCostRs) > 0) {
    cost = Number(o.landedCostRs) > 0 ? Number(o.landedCostRs) : Math.round(Number(o.qikinkCostRs) * 1.12 + 64);
    costSource = 'qikink';
  } else {
    for (const l of o.lines || []) {
      const c = costOf(typeKeyOf(types[l.id]) || typeKeyOf(l.name));
      if (!c) { costSource = 'unknown'; continue; }
      cost += c * (Number(l.qty) || 1);
    }
    if (costSource === 'unknown' && !cost) cost = 0;
  }
  const profit = revenue - gst - fee - cost;
  return {
    id: o.orderId || o.id || '', at: o.paidAt || o.createdAt || '', status: o.status || '', fulfilment: o.fulfilmentState || '',
    items: (o.lines || []).map((l) => ({ name: String(l.name || '').slice(0, 80), variant: String(l.variantLabel || '').slice(0, 40), qty: Number(l.qty) || 0 })),
    revenue, gst, fee, cost, costSource, profit, marginPct: revenue > 0 ? Math.round(profit / revenue * 1000) / 10 : null,
  };
}

function sum(rows) {
  const t = rows.reduce((a, r) => ({ orders: a.orders + 1, units: a.units + r.items.reduce((n, i) => n + i.qty, 0), revenue: a.revenue + r.revenue, gst: a.gst + r.gst, fee: a.fee + r.fee, cost: a.cost + r.cost, profit: a.profit + r.profit }),
    { orders: 0, units: 0, revenue: 0, gst: 0, fee: 0, cost: 0, profit: 0 });
  t.marginPct = t.revenue > 0 ? Math.round(t.profit / t.revenue * 1000) / 10 : null;
  t.estimated = rows.some((r) => r.costSource !== 'qikink');
  return t;
}

/* orders: shopOrders docs. types: optional {productId: type label} from the catalogue. */
export function shopKpis(orders, { nowMs = Date.now(), types = {} } = {}) {
  const all = (orders || []).filter(Boolean);
  const paid = all.filter(isPaidOrder).map((o) => orderEconomics(o, types)).sort((a, b) => String(b.at).localeCompare(String(a.at)));
  const month = new Date(nowMs + 5.5 * 3600e3).toISOString().slice(0, 7); // IST month
  const inMonth = paid.filter((r) => new Date(Date.parse(r.at) + 5.5 * 3600e3).toISOString().slice(0, 7) === month);
  return {
    at: new Date(nowMs).toISOString(), month,
    total: sum(paid), thisMonth: sum(inMonth),
    refunded: all.filter((o) => o.environment !== 'sandbox' && REFUNDED.test(String(o.status || ''))).length,
    unpaid: all.filter((o) => o.environment !== 'sandbox' && !isPaidOrder(o) && !REFUNDED.test(String(o.status || ''))).length,
    orders: paid.slice(0, 100),
  };
}
