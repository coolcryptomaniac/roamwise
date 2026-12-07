/* Pure Qikink order rules: canonical states, name/address splitting, order numbers and the create-order payload.
 * No network and no storage here. Money is integer paise in, rupees (numbers) out, as Qikink expects. */
import { rupees } from './shop-core.js';
import { canonicalState } from './india-states.js';

export { INDIA_STATES, canonicalState } from './india-states.js';

/* Qikink order_number: max 15 chars, a-z 0-9 _ only, unique. 'rws_' + the 10 id characters, lower-cased = 14 chars. */
export function qikinkOrderNumber(orderId) {
  const n = 'rws_' + String(orderId).replace(/^RWS-/, '').toLowerCase();
  return /^[a-z0-9_]{1,15}$/.test(n) ? n : null;
}

export function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return { first_name: parts[0] || '', last_name: '' };
  return { first_name: parts[0], last_name: parts.slice(1).join(' ') };
}

/* address1 may not exceed 90 chars; overflow moves to address2 at a word boundary. */
export function splitAddress(line1, line2) {
  let a1 = String(line1 || '').trim();
  let a2 = String(line2 || '').trim();
  if (a1.length > 90) {
    let cut = a1.lastIndexOf(' ', 90);
    if (cut < 30) cut = 90;
    a2 = (a1.slice(cut).trim() + (a2 ? ', ' + a2 : '')).trim();
    a1 = a1.slice(0, cut).trim();
  }
  return { address1: a1, address2: a2 };
}

/* Builds the create-order body from a paid shopOrders document. Returns { body } or { error }.
 * `skuFor(line)` maps a stored order line to its Qikink My Products SKU (null when not configured), or to
 * { sku, design } for a shop-engine design printed on a blank (search_from_my_products = 0): Qikink then
 * prints `design.link` at the placement. Field names follow Qikink's create-order API; verify one sandbox
 * order per product type before SHOP_ENGINE_ENABLED is switched on in live. */
/* Qikink rejects design codes over 20 characters (sandbox, 29 Nov 2026), although its docs say 50. Engine ids
 * like auto-20261128-kafal-pako are longer, so the code is a stable short form: rw + yymmdd + 8-hex hash. */
export function qikinkDesignCode(id) {
  const s = String(id || '');
  if (s.length <= 20 && /^[A-Za-z0-9_-]+$/.test(s)) return s;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  const d = (s.match(/\d{8}/) || [''])[0].slice(2);
  return ('rw' + d + h.toString(16).padStart(8, '0')).slice(0, 20);
}
/* Qikink requires print_type_id on printed lines (sandbox, 29 Nov 2026): 1 = DTG unless the blank needs another. */
export const DEFAULT_PRINT_TYPE = '1';

export function buildQikinkOrder(order, skuFor) {
  const number = qikinkOrderNumber(order && order.orderId);
  if (!number) return { error: 'bad_order_number' };
  const state = canonicalState(order.ship && order.ship.state);
  if (!state) return { error: 'bad_state' };
  const email = order.customer && order.customer.email;
  if (!email) return { error: 'missing_email' };
  if (!Array.isArray(order.lines) || !order.lines.length) return { error: 'no_lines' };
  const line_items = [];
  for (const l of order.lines) {
    const got = skuFor(l);
    const sku = got && typeof got === 'object' ? got.sku : got;
    if (!sku) return { error: 'missing_sku', detail: l.id + '/' + l.variant };
    if (String(sku).length > 50) return { error: 'bad_sku' };
    const design = got && typeof got === 'object' ? got.design : null;
    if (!design) {
      line_items.push({ search_from_my_products: 1, quantity: l.qty, sku, price: Number(rupees(l.unitPaise)) });
      continue;
    }
    const https = (u) => typeof u === 'string' && /^https:\/\/\S+$/.test(u);
    if (!https(design.link) || !https(design.mockup) || !design.code) return { error: 'bad_design', detail: l.id };
    const pk = design.pocket;
    if (pk && (!https(pk.link) || !https(pk.mockup))) return { error: 'bad_design', detail: l.id };
    line_items.push({
      search_from_my_products: 0, quantity: l.qty, sku, price: Number(rupees(l.unitPaise)),
      print_type_id: String(design.printTypeId || DEFAULT_PRINT_TYPE),
      designs: [{
        design_code: qikinkDesignCode(design.code),
        width_inches: Number(design.widthIn) || 12, height_inches: Number(design.heightIn) || 14,
        placement_sku: /^[a-z]{2,5}$/.test(String(design.placementSku || '')) ? design.placementSku : design.placement === 'front' ? 'fr' : 'bk',
        design_link: design.link, mockup_link: design.mockup,
      }].concat(pk ? [{
        /* chest-pocket badge: a full 12x14 in front canvas, so the badge lands on the chest at Qikink's front alignment */
        design_code: qikinkDesignCode(design.code + '-pocket'),
        width_inches: Number(pk.widthIn) || 12, height_inches: Number(pk.heightIn) || 14,
        placement_sku: 'fr', design_link: pk.link, mockup_link: pk.mockup,
      }] : []).concat((Array.isArray(design.also) ? design.also : []).filter((pl) => /^[a-z]{2,5}$/i.test(pl)).map((pl) => ({
        /* products Qikink prints on more than one panel (e.g. headband: Fr + Bk): same art on each required panel */
        design_code: qikinkDesignCode(design.code + '-' + pl.toLowerCase()),
        width_inches: Number(design.widthIn) || 12, height_inches: Number(design.heightIn) || 14,
        placement_sku: pl, design_link: design.link, mockup_link: design.mockup,
      }))),
    });
  }
  const nm = splitName(order.customer.name);
  const ad = splitAddress(order.ship.line1, order.ship.line2);
  const shipping_address = {
    first_name: nm.first_name, ...(nm.last_name ? { last_name: nm.last_name } : {}),
    address1: ad.address1, ...(ad.address2 ? { address2: ad.address2 } : {}),
    phone: order.customer.phone, email, city: order.ship.city, zip: order.ship.pin, province: state, country_code: 'IN',
  };
  return {
    body: {
      order_number: number, qikink_shipping: 1, gateway: 'Prepaid',
      total_order_value: Number(rupees(order.totalPaise)), line_items, shipping_address,
    },
  };
}
