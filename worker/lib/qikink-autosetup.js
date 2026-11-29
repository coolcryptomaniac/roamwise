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
/* Catalogue SKU patterns: <Product code>-<Colour>-<Size>. Hoodie code taken from RoamWise's own Qikink
 * product (UOsHd-Bk-S); the rest are Qikink's published naming. The probe keeps only what Qikink accepts. */
export const CANDIDATES = Object.freeze({
  'oversized-tee': [{ code: 'UOsJsRnHs', label: 'Black' }, { code: 'UOsRnHs', label: 'Black' }, { code: 'UOvRnHs', label: 'Black' }],
  'hoodie': [{ code: 'UOsHd', label: 'Black' }, { code: 'UHd', label: 'Black' }, { code: 'MHd', label: 'Black' }],
  'tote': [{ code: 'UTb', label: 'Black', sizes: ['NA'] }, { code: 'UTtB', label: 'Black', sizes: ['NA'] }, { code: 'UTote', label: 'Black', sizes: ['NA'] }],
  'classic-tee': [{ code: 'MRnHs', label: 'Black' }, { code: 'URnHs', label: 'Black' }],
  'sweatshirt': [{ code: 'USwt', label: 'Black' }, { code: 'USw', label: 'Black' }, { code: 'USs', label: 'Black' }],
});
/* Extra codes copied from Qikink's catalogue can be added without a deploy: R2 shop-engine/qikink-candidates.json
 * = { "<type>": [{ "code": "UH26", "label": "Black", "sizes": ["S","M"] }] }. They are tried first. */
const EXTRA_KEY = 'shop-engine/qikink-candidates.json';
const PRINT_TYPES = ['1', '17']; // Qikink requires one: DTG, then DTF
const VERSION = 2; // bump when the probe changes, so a fixed probe re-runs without waiting a day
const MAX_ORDERS_PER_RUN = 25;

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
  let proven = {};
  if (env && env.RECORDS) {
    if (cache && nowMs - cache.at < 10 * 60 * 1000) proven = cache.v;
    else { proven = (await readJson(env, BLANKS_KEY)) || {}; cache = { at: nowMs, v: proven }; }
  }
  const out = {};
  for (const type of new Set([...Object.keys(staticBlanks || {}), ...Object.keys(proven)])) {
    const s = (staticBlanks || {})[type];
    out[type] = Array.isArray(s) && s.length ? s : (Array.isArray(proven[type]) ? proven[type] : []);
  }
  return out;
}

export function testOrder(sku, design, printTypeId, n) {
  const stamp = Date.now().toString(36).slice(-6);
  return {
    order_number: ('rwt' + stamp + n).replace(/[^a-z0-9_]/gi, '').slice(0, 15),
    qikink_shipping: '1', gateway: 'Prepaid', total_order_value: '899',
    line_items: [{
      search_from_my_products: 0, quantity: '1', price: '899', sku,
      ...(printTypeId ? { print_type_id: printTypeId } : {}),
      designs: [{ design_code: qikinkDesignCode(design.id), width_inches: String(design.w), height_inches: String(design.h),
        placement_sku: 'bk', design_link: design.print, mockup_link: design.mockup }],
    }],
    shipping_address: { first_name: 'RoamWise', last_name: 'Sandbox', address1: 'Mall Road', phone: '9876543210',
      email: 'founder@roamwise.co.in', city: 'Almora', zip: '263601', province: 'Uttarakhand', country_code: 'IN' },
  };
}

async function sampleDesign(env, type) {
  const r = await env.DB.prepare("SELECT id, print_url, mockup_url, print_w_in, print_h_in FROM shop_designs WHERE product_type = ? AND status IN ('review','live') ORDER BY created_at DESC LIMIT 1").bind(type).first();
  return r ? { id: r.id, print: r.print_url, mockup: r.mockup_url, w: r.print_w_in || 12, h: r.print_h_in || 14 } : null;
}

export async function runQikinkAutosetup(env, deps = {}) {
  const f = deps.fetchImpl || fetch;
  if (!env || !env.RECORDS || !env.DB) return { skipped: 'no_storage' };
  const status = (await readJson(env, STATUS_KEY)) || { orders: [], sandboxOk: 0 };
  const proven = (await readJson(env, BLANKS_KEY)) || {};
  const todo = Object.keys(CANDIDATES).filter((t) => !(proven[t] && proven[t].length));
  if (!todo.length && status.sandboxOk >= 3) return { done: true };
  /* Hourly runs only retry setup problems (credentials); SKU searching runs at most once a day. */
  if (deps.hourly && status.v === VERSION && status.at && ['partial', 'done'].includes(status.state) && Date.now() - Date.parse(status.at) < 20 * 3600 * 1000) return { skipped: 'daily' };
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
  let sent = 0;
  async function place(sku, design, pt) {
    if (sent >= MAX_ORDERS_PER_RUN) return { stop: true };
    sent++;
    const body = testOrder(sku, design, pt, sent);
    let ok = false, err = '', id = null;
    try {
      const r = await f(SANDBOX + '/api/order/create', { method: 'POST', headers: { 'content-type': 'application/json', ClientId: String(env.QIKINK_CLIENT_ID), Accesstoken: token }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      ok = r.ok && d.order_id != null; id = ok ? String(d.order_id) : null; err = ok ? '' : text(d.error || d.message || 'http_' + r.status);
    } catch (e) { err = text(e && e.message || 'network'); }
    status.orders.push({ at: new Date().toISOString(), v: VERSION, sku, printTypeId: pt, ok, error: err, sandboxOrderId: id });
    status.orders = status.orders.slice(-80);
    if (ok) status.sandboxOk = (status.sandboxOk || 0) + 1;
    return { ok, err };
  }
  const extra = (await readJson(env, EXTRA_KEY)) || {};
  for (const type of todo) {
    /* companions (sweatshirt, classic tee) borrow an apparel design for the test print */
    const design = (await sampleDesign(env, type)) || (['sweatshirt', 'classic-tee'].includes(type) ? await sampleDesign(env, 'oversized-tee') : null);
    if (!design) { status['missing_design_' + type] = true; continue; }
    let found = null;
    const tried = new Set((status.orders || []).filter((o) => !o.ok && o.v === VERSION && /invalid.*sku|sku.*invalid/i.test(o.error)).map((o) => o.sku));
    const cands = [...(Array.isArray(extra[type]) ? extra[type].filter((c) => c && /^[A-Za-z0-9]{2,20}$/.test(c.code)) : []), ...CANDIDATES[type]];
    outer: for (const c of cands) {
      if (tried.has(c.code + '-Bk-' + (c.sizes || SIZES)[0])) continue; // Qikink already said this SKU does not exist
      const sizes = c.sizes || SIZES;
      for (const pt of PRINT_TYPES) {
        const r = await place(c.code + '-Bk-' + sizes[0], design, pt);
        if (r.stop) break outer;
        if (r.ok) { found = { c, pt, sizes }; break outer; }
        if (!/print.?type/i.test(r.err)) break; // only retry print types when Qikink complains about them
      }
    }
    if (!found) continue;
    const list = [{ id: 'black-' + found.sizes[0].toLowerCase(), label: found.c.label + ' · ' + found.sizes[0], sku: found.c.code + '-Bk-' + found.sizes[0], ...(found.pt ? { printTypeId: found.pt } : {}) }];
    for (const s of found.sizes.slice(1)) {
      const r = await place(found.c.code + '-Bk-' + s, design, found.pt);
      if (r.ok) list.push({ id: 'black-' + s.toLowerCase(), label: found.c.label + ' · ' + s, sku: found.c.code + '-Bk-' + s, ...(found.pt ? { printTypeId: found.pt } : {}) });
    }
    proven[type] = list;
  }
  await writeJson(env, BLANKS_KEY, proven);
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
  return { state: s.state, at: s.at || null, sandboxOrdersAccepted: s.sandboxOk || 0, proven: s.proven || {}, missing: s.missing || [],
    lastErrors: (s.orders || []).filter((o) => !o.ok).slice(-6).map((o) => ({ sku: o.sku, error: o.error })), next };
}

export const _test = { reset: () => { cache = null; } };
