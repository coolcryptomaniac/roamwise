/* Shop referral tracking links (founder, 15 Dec 2026): a person (an intern, a campus seller) shares
 *   https://roamwise.co.in/shop/?via=<slug>
 * and every paid shop order placed from that link is tagged with the slug. The buyer pays the normal price:
 * a tracking link is never a discount. Once a month the founder opens a signed report that lists the tagged
 * orders, leaves out refunded orders and the referrer's own orders, and works out what is due at the
 * referrer's rate, up to their monthly cap. Payment (money or RoamWise Cash) is done by hand from that report.
 *
 * Who is a referrer: the founder adds them on the admin page (Referrals → Shop sales links), which saves the list
 * in private R2 (shop-referrers/list.json) through GET/POST /admin/shop/referrers, so names, emails and phones
 * never sit in this public repo or in GitHub. The optional SHOP_REFERRERS Worker secret (same JSON shape) still
 * works; an admin-page entry with the same slug wins. Shape:
 *   [{"slug":"priyanshu","name":"...","emails":["..."],"phones":["98xxxxxxxx"],"ratePct":20,"capRupees":20000}]
 * A slug on neither list, or with "active": false, tags nothing.
 *
 * Storage (private R2 RECORDS): shop-referrers/sales.json = { sales: [{ order, via, rupees, at, own? }] }.
 * Commission base: what the buyer paid for the goods (order total minus delivery), in whole rupees. */
import { signLink, verifyLink } from './wallet-core.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const STORE = 'shop-referrers/sales.json';
const LIST = 'shop-referrers/list.json';
const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,39}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
const REPORT_DAYS = 90;

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (r) => '₹' + Number(r).toLocaleString('en-IN');
const digits10 = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const normEmail = (e) => String(e || '').trim().toLowerCase();
export const istMonthOf = (d) => new Date(new Date(d).getTime() + 5.5 * 3600000).toISOString().slice(0, 7);

export function cleanVia(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  return SLUG_RE.test(s) ? s : '';
}

/* A raw referrer entry, cleaned, or null when it can't be used. */
function cleanRef(r) {
  const slug = cleanVia(r && r.slug);
  if (!slug) return null;
  const rate = Number(r.ratePct), cap = Number(r.capRupees);
  return {
    slug, name: String(r.name || slug).trim().slice(0, 80) || slug,
    emails: (Array.isArray(r.emails) ? r.emails : []).map(normEmail).filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)).slice(0, 5),
    phones: (Array.isArray(r.phones) ? r.phones : []).map(digits10).filter((p) => p.length === 10).slice(0, 5),
    ratePct: rate > 0 && rate <= 50 ? rate : 20,
    capRupees: cap > 0 && cap <= 1000000 ? Math.floor(cap) : 20000,
    active: r.active !== false,
  };
}

function parseList(raw) {
  let list = raw;
  if (typeof raw === 'string') { try { list = JSON.parse(raw || '[]'); } catch (_) { list = []; } }
  return (Array.isArray(list) ? list : []).map(cleanRef).filter(Boolean);
}

const live = (rows) => { const out = {}; for (const r of rows) if (r.active) out[r.slug] = r; return out; };

/* The SHOP_REFERRERS secret alone as { slug: referrer }. Bad entries are skipped, never thrown. */
export function referrersFrom(env) {
  return live(parseList((env && env.SHOP_REFERRERS) || '[]'));
}

/* The admin-page list (private R2). null when it can't be read. */
async function readList(env) {
  try { const o = env.RECORDS ? await env.RECORDS.get(LIST) : null; return o ? parseList((JSON.parse(await o.text()) || {}).list) : []; } catch (_) { return null; }
}

/* Every live referrer: the secret, then the admin-page list on top (same slug: the admin page wins). */
export async function loadReferrers(env) {
  const byslug = {};
  for (const r of parseList((env && env.SHOP_REFERRERS) || '[]')) byslug[r.slug] = r;
  for (const r of (await readList(env)) || []) byslug[r.slug] = r;
  return live(Object.values(byslug));
}

/* The slug to store on a new order, or '' when the link is not a live referrer. */
export async function viaFor(env, raw) {
  const slug = cleanVia(raw);
  return slug && (await loadReferrers(env))[slug] ? slug : '';
}

export const isOwnOrder = (ref, customer) => {
  const c = customer || {};
  return (!!normEmail(c.email) && ref.emails.includes(normEmail(c.email))) || (digits10(c.phone).length === 10 && ref.phones.includes(digits10(c.phone)));
};

async function readStore(env) {
  try { const o = await env.RECORDS.get(STORE); const d = o ? JSON.parse(await o.text()) : null; return d && Array.isArray(d.sales) ? d : { sales: [] }; } catch (_) { return null; }
}

export const reportLink = async (env, slug, nowMs) => API + '/shop/referrers/report?r=' + encodeURIComponent(slug) + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'referrer-report', slug, nowMs + REPORT_DAYS * 86400000));

/* Called when a shop order is paid. Records it once for its referrer; never throws, never blocks the order. */
export async function referrerSale(env, order, deps = {}) {
  try {
    const via = cleanVia(order && order.via);
    const ref = via ? (await loadReferrers(env))[via] : null;
    if (!ref || !env.RECORDS || !order.id) return false;
    const d = await readStore(env);
    if (!d || d.sales.some((s) => s.order === order.id)) return false;
    const now = deps.now ? deps.now() : new Date();
    const rupees = Math.max(0, Math.floor(((Number(order.totalPaise) || 0) - (Number(order.shippingPaise) || 0)) / 100));
    const own = isOwnOrder(ref, order.customer);
    d.sales.push({ order: order.id, via, rupees, at: now.toISOString(), ...(own ? { own: true } : {}) });
    await env.RECORDS.put(STORE, JSON.stringify(d), { httpMetadata: { contentType: 'application/json' } });
    if (deps.alertFounder && env.WALLET_LINK_SECRET) {
      try {
        await deps.alertFounder(env, { subject: 'Shop sale via ' + ref.name + ': ' + order.id + ' (' + inr(rupees) + ')' + (own ? ' – own order, not counted' : ''),
          short: (own ? 'Own order via ' : 'Sale via ') + ref.name + ', ' + inr(rupees),
          text: ['Order ' + order.id + ' was paid through ' + ref.name + "'s link.", own ? 'It is their own order, so it does not count.' : 'Goods value ' + inr(rupees) + '.', '', 'Monthly report:', await reportLink(env, via, now.getTime())].join('\n') });
      } catch (_) { /* the sale is recorded either way */ }
    }
    return true;
  } catch (_) { return false; }
}

/* Pure: what is due for one referrer and one month. status(orderId) -> current order status. */
export function monthReport(sales, ref, month, status) {
  const rows = sales.filter((s) => s.via === ref.slug && istMonthOf(s.at) === month).map((s) => {
    const st = status(s.order);
    const why = s.own ? 'own order' : /refund/.test(String(st || '')) ? 'refunded' : st && st !== 'paid' ? String(st) : '';
    return { ...s, status: st || 'unknown', counted: !why, why };
  });
  const base = rows.filter((r) => r.counted).reduce((t, r) => t + r.rupees, 0);
  const earned = Math.floor(base * ref.ratePct / 100);
  const due = Math.min(earned, ref.capRupees);
  return { month, rows, base, earned, due, capped: earned > ref.capRupees, ratePct: ref.ratePct, capRupees: ref.capRupees };
}

function page(title, body, status = 200) {
  return new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + esc(title) + '</title><style>body{font:16px system-ui;background:#10162A;color:#fff0dc;padding:22px;max-width:760px;margin:auto}table{width:100%;border-collapse:collapse;margin:12px 0}td,th{border-bottom:1px solid #3a3358;padding:8px;text-align:left}th{color:#D7A84E}.no{opacity:.55}.big{font-size:22px;color:#D7A84E;font-weight:800}a{color:#E8BA6C}small{opacity:.75}</style><h1>' + esc(title) + '</h1>' + body,
    { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
}

/* GET /shop/referrers/report?r=<slug>&t=<signed>&m=YYYY-MM  (founder only, signed link)
 * deps.status(orderId) -> Promise<status string|null> reads the live order, so refunds after the sale count. */
export async function handleReferrerReport(request, env, deps = {}) {
  const u = new URL(request.url), slug = cleanVia(u.searchParams.get('r')), t = u.searchParams.get('t') || '';
  const now = deps.now ? deps.now() : new Date();
  if (!slug || !env.WALLET_LINK_SECRET || !(await verifyLink(env.WALLET_LINK_SECRET, 'referrer-report', slug, t, now.getTime()))) return page('Link not valid', '<p>This report link has expired or is wrong. A fresh one comes with the next tagged sale.</p>', 403);
  const ref = (await loadReferrers(env))[slug];
  if (!ref) return page('Not a referrer', '<p>' + esc(slug) + ' is not on the shop sales links list, or is switched off.</p>', 404);
  const month = MONTH_RE.test(u.searchParams.get('m') || '') ? u.searchParams.get('m') : istMonthOf(now);
  const d = await readStore(env);
  if (!d) return page('Not available', '<p>The sales record could not be read. Try again in a minute.</p>', 503);
  const mine = d.sales.filter((s) => s.via === slug && istMonthOf(s.at) === month);
  const statuses = {};
  for (const s of mine) { try { statuses[s.order] = deps.status ? await deps.status(s.order) : null; } catch (_) { statuses[s.order] = null; } }
  const r = monthReport(d.sales, ref, month, (id) => statuses[id]);
  const prev = istMonthOf(Date.parse(month + '-01T00:00:00+05:30') - 86400000);
  const link = (m) => '?r=' + encodeURIComponent(slug) + '&t=' + encodeURIComponent(t) + '&m=' + m;
  const rows = r.rows.map((x) => '<tr class="' + (x.counted ? '' : 'no') + '"><td>' + esc(x.order) + '</td><td>' + esc(x.at.slice(0, 10)) + '</td><td>' + inr(x.rupees) + '</td><td>' + (x.counted ? 'counted' : esc(x.why)) + '</td></tr>').join('');
  return page(ref.name + ' – ' + month, '<p><small>Shop orders paid through ' + esc(ref.name) + "'s link. Refunded orders, unpaid orders and their own orders are left out.</small></p>"
    + '<table><tr><th>Order</th><th>Paid</th><th>Goods value</th><th>Counts?</th></tr>' + (rows || '<tr><td colspan="4">No tagged orders this month.</td></tr>') + '</table>'
    + '<p>Counted sales: <b>' + inr(r.base) + '</b> × ' + r.ratePct + '% = ' + inr(r.earned) + (r.capped ? ' (capped at ' + inr(r.capRupees) + ')' : '') + '</p>'
    + '<p class="big">Due for ' + esc(month) + ': ' + inr(r.due) + '</p>'
    + '<p><small>Pay it by hand, as money or as RoamWise Cash. Check the month again before paying, since a late refund lowers it.</small></p>'
    + '<p><a href="' + esc(link(prev)) + '">← ' + esc(prev) + '</a></p>');
}

/* GET/POST /admin/shop/referrers (admin only): the founder's list of shop sales links.
 * GET -> { referrers: [{ ...referrer, link, reportLink }] }
 * POST { save: {slug,name,emails,phones,ratePct,capRupees,active} } or { remove: slug } -> the same as GET.
 * deps.isAdmin(request, env) -> boolean. Only the admin-page list is shown or changed here. */
export async function handleReferrersAdmin(request, env, deps = {}) {
  const j = (o, status = 200) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...(deps.cors || {}) } });
  if (!deps.isAdmin || !(await deps.isAdmin(request, env))) return j({ error: 'forbidden', message: 'Founder/admin sign-in required.' }, 403);
  if (!env.RECORDS) return j({ error: 'not_configured' }, 501);
  const now = deps.now ? deps.now() : new Date();
  let list = await readList(env);
  if (list === null) return j({ error: 'unavailable', message: 'The list could not be read. Try again in a minute.' }, 503);
  if (request.method === 'POST') {
    let body = {};
    try { body = await request.json(); } catch (_) { return j({ error: 'bad_request' }, 400); }
    if (body && body.remove) {
      const slug = cleanVia(body.remove);
      list = list.filter((r) => r.slug !== slug);
    } else {
      const r = cleanRef(body && body.save);
      if (!r) return j({ error: 'bad_slug', message: 'Link name: 3 to 40 lower-case letters, numbers or hyphens.' }, 400);
      list = list.filter((x) => x.slug !== r.slug).concat(r);
    }
    try { await env.RECORDS.put(LIST, JSON.stringify({ list, updatedAt: now.toISOString() }), { httpMetadata: { contentType: 'application/json' } }); }
    catch (_) { return j({ error: 'not_saved', message: 'Could not save. Nothing changed.' }, 503); }
  } else if (request.method !== 'GET') return j({ error: 'method_not_allowed' }, 405);
  const out = [];
  for (const r of list.slice().sort((a, b) => a.name.localeCompare(b.name))) {
    out.push({ ...r, link: 'https://roamwise.co.in/shop/?via=' + r.slug, ...(env.WALLET_LINK_SECRET ? { reportLink: await reportLink(env, r.slug, now.getTime()) } : {}) });
  }
  return j({ ok: true, referrers: out });
}
