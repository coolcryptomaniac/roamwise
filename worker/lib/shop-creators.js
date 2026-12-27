/* RoamWise Creator Circle (founder, 7 Dec 2026): one ambassador per city, paid in RoamWise Cash for the shop.
 *
 * The deal, the same for every creator and printed on /circle/:
 *   - Free to join. Nobody pays to take part and nobody earns for recruiting other creators.
 *   - Each month with at least MIN_REELS reels and MIN_STORIES stories about RoamWise: BASE rupees of RoamWise Cash.
 *     A month without them earns no base credit.
 *   - A personal code: followers get FOLLOWER_PCT off (once each, never below the 20% profit floor); the creator
 *     earns COMMISSION of what those paid orders came to, as RoamWise Cash.
 *   - RoamWise Cash is merch credit only: never cash, shop only, lapses CREDIT_DAYS after it is credited.
 *   - One active ambassador per city. Posts must carry a disclosure label (ASCI): #Collaboration, #Ad or #FreeGift.
 * Flow: apply (public) -> founder approves from a signed link (seat + code) -> founder credits each month from the
 * signed desk link after looking at the posts. Nothing here grants Pro or changes entitlement: the approval page
 * reminds the founder to switch Pro on for the creator's account.
 * Storage (private R2): shop-creators/creators.json, shop-creators/applications/<id>.json. */
import { json } from './http.js';
import { signLink, verifyLink, walletKey, emptyWallet, creditCreator, validEmail, normEmail, CREATOR_CREDIT_DAYS } from './wallet-core.js';
import { alertFounder } from './qikink-wallet-alert.js';
import { overLimit, clientIp } from './rate-limit.js';
import { addCreatorCode, setCodeOff, creatorOfCode } from './shop-discount.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const SITE = 'https://roamwise.co.in';
const STORE = 'shop-creators/creators.json';
export const TERMS = Object.freeze({ base: 2000, minReels: 2, minStories: 4, commission: 0.10, followerPct: 0.10, creditDays: CREATOR_CREDIT_DAYS });

const clean = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cityKey = (c) => clean(c, 60).toLowerCase().replace(/[^a-zऀ-ॿ]/g, '');
const monthOf = (d) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 7); // IST month
const inr = (r) => '₹' + Number(r).toLocaleString('en-IN');
const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
const page = (title, body, status = 200) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + esc(title) + '</title><style>body{font:16px system-ui;background:#100c1c;color:#fff0dc;padding:22px;max-width:620px;margin:auto}input{width:90px;margin:4px 10px 10px 0;padding:10px;border-radius:10px;border:1px solid #444;background:#1b1630;color:#fff;font:inherit}button,.btn{display:inline-block;background:#E8BA6C;color:#140f05;border:0;border-radius:999px;padding:12px 18px;font:800 15px system-ui;text-decoration:none;margin:6px 6px 6px 0;cursor:pointer}.wa{background:#25D366;color:#fff}.quiet{background:#2a2440;color:#fff0dc}section{border:1px solid #3a3358;border-radius:14px;padding:14px 16px;margin:14px 0}small{opacity:.75}pre{white-space:pre-wrap;background:#1b1630;padding:12px;border-radius:12px}</style><h1>' + esc(title) + '</h1>' + body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

async function readStore(env) {
  try { const o = await env.RECORDS.get(STORE); const d = o ? JSON.parse(await o.text()) : null; return d && d.creators ? d : { creators: {} }; } catch (_) { return null; }
}
const writeStore = (env, d) => env.RECORDS.put(STORE, JSON.stringify(d), { httpMetadata: { contentType: 'application/json' } });
const active = (d) => Object.values(d.creators).filter((c) => c.status === 'active');
export const deskLink = async (env, nowMs) => API + '/shop/creators/desk?t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-desk', 'desk', nowMs + 90 * 86400000));

/* Called when a shop order is paid with a code: tallies the sale for that code's creator (credited monthly). */
export async function creatorSale(env, order, deps = {}) {
  try {
    const code = order && order.discount && order.discount.code;
    const id = code && env.RECORDS ? await creatorOfCode(env, code) : null;
    if (!id) return false;
    const d = await readStore(env), c = d && d.creators[id];
    if (!c || c.status !== 'active' || (c.sales || []).some((s) => s.order === order.id)) return false;
    // never on the creator's own orders
    const own = normEmail(order.customer && order.customer.email) === c.email;
    (c.sales = c.sales || []).push({ order: order.id, rupees: Math.floor((Number(order.totalPaise) || 0) / 100), at: (deps.now ? deps.now() : new Date()).toISOString(), ...(own ? { own: true } : {}) });
    await writeStore(env, d);
    return true;
  } catch (_) { return false; }
}
export const unpaidCommission = (c) => Math.floor((c.sales || []).filter((s) => !s.paid && !s.own).reduce((t, s) => t + s.rupees, 0) * TERMS.commission);

export async function handleCreators(request, env, path, deps = {}) {
  const now = deps.now ? deps.now() : new Date(), nowMs = now.getTime(), u = new URL(request.url);
  if (!env.RECORDS) return json({ error: 'unavailable' }, 503);
  const kv = deps.kv || env.RW_KV;

  if (path === 'shop/creators/cities' && request.method === 'GET') {
    const d = await readStore(env);
    if (!d) return json({ error: 'unavailable' }, 503);
    const r = json({ taken: active(d).map((c) => c.city), terms: TERMS });
    r.headers.set('cache-control', 'public, max-age=300');
    return r;
  }

  if (path === 'shop/creators/apply' && request.method === 'POST') {
    if (await (deps.overLimit || overLimit)('creator-apply', clientIp(request), 4, 3600)) return json({ error: 'slow', message: 'Please try again in a little while.' }, 429);
    let b; try { b = await request.json(); } catch (_) { return json({ error: 'bad' }, 400); }
    const a = { name: clean(b.name, 60), email: normEmail(clean(b.email, 120)), phone: clean(b.phone, 20).replace(/[^\d+]/g, ''), city: clean(b.city, 60),
      handle: clean(b.handle, 60).replace(/^@+/, ''), followers: clean(b.followers, 20), about: clean(b.about, 500) };
    if (a.name.length < 2 || !validEmail(a.email) || a.phone.replace(/\D/g, '').length < 10 || cityKey(a.city).length < 2 || a.handle.length < 2) return json({ error: 'fields', message: 'Please fill in your name, email, mobile, city and Instagram handle.' }, 422);
    if (b.agree !== true) return json({ error: 'agree', message: 'Please read and accept the terms.' }, 422);
    const d = await readStore(env);
    if (!d) return json({ error: 'unavailable' }, 503);
    const taken = active(d).find((c) => c.cityKey === cityKey(a.city));
    const id = now.toISOString().replace(/[-:.TZ]/g, '').slice(0, 14) + rnd(3);
    await env.RECORDS.put('shop-creators/applications/' + id + '.json', JSON.stringify({ id, ...a, at: now.toISOString(), waitlist: !!taken }), { httpMetadata: { contentType: 'application/json' } });
    try {
      const approve = API + '/shop/creators/approve?a=' + id + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-approve', id, nowMs + 60 * 86400000));
      await (deps.alertFounder || alertFounder)(env, { subject: 'Creator application: ' + a.name + ' (' + a.city + ')', short: '@' + a.handle + ' applied for ' + a.city + (taken ? ' (seat taken: waitlist)' : '') + '.',
        text: ['Name: ' + a.name, 'City: ' + a.city + (taken ? ' (seat already held by ' + taken.name + ': waitlist)' : ' (seat free)'), 'Instagram: @' + a.handle + ' · followers: ' + (a.followers || 'not given'), 'Email: ' + a.email, 'Mobile: ' + a.phone, 'About: ' + (a.about || 'none'), '',
          'Look at their profile, then approve:', approve, '', 'Creator desk (monthly credits):', await deskLink(env, nowMs), '', 'Every application stays in Admin > People Hub > Circle & money: ' + SITE + '/admin/people/#money'].join('\n'), link: approve });
    } catch (_) { /* stored; the desk still works */ }
    return json({ ok: true, waitlist: !!taken, message: taken ? 'Thank you! ' + a.city + ' already has its ambassador, so you are first on the waiting list.' : 'Thank you! Mohit will look at your profile and write to you within two days.' });
  }

  if (path === 'shop/creators/approve' && (request.method === 'GET' || request.method === 'POST')) {
    let f = null;
    if (request.method === 'POST') { try { f = await request.formData(); } catch (_) { return page('Try again', '<p>Could not read the form.</p>', 400); } }
    const id = clean(f ? f.get('a') : u.searchParams.get('a'), 30).replace(/[^a-z0-9]/gi, ''), t = String((f ? f.get('t') : u.searchParams.get('t')) || '');
    if (!id || !(await verifyLink(env.WALLET_LINK_SECRET, 'creator-approve', id, t, nowMs))) return page('Link not valid', '<p>Use the link from the application email.</p>', 403);
    let a; try { const o = await env.RECORDS.get('shop-creators/applications/' + id + '.json'); a = o ? JSON.parse(await o.text()) : null; } catch (_) { a = null; }
    const d = await readStore(env);
    if (!a || !d) return page('Not found', '<p>That application could not be read.</p>', 404);
    if (d.creators[id]) return page('Already approved', '<p>' + esc(d.creators[id].name) + ' is the ambassador for ' + esc(d.creators[id].city) + '. Code: <b>' + esc(d.creators[id].code) + '</b></p><p><a class="btn" href="' + esc(await deskLink(env, nowMs)) + '">Open the creator desk</a></p>');
    const taken = active(d).find((c) => c.cityKey === cityKey(a.city));
    if (taken) return page('City taken', '<p>' + esc(a.city) + ' already has ' + esc(taken.name) + '. End that partnership on the desk first, or ask ' + esc(a.name) + ' to take another city.</p>', 409);
    if (!f) return page('Approve ' + a.name + '?', '<p>@' + esc(a.handle) + ' · ' + esc(a.city) + ' · ' + esc(a.email) + '</p><p>Approving gives them the ' + esc(a.city) + ' seat and a personal ' + Math.round(TERMS.followerPct * 100) + '% code. Nothing is credited yet.</p><form method="post" action="/shop/creators/approve"><input type="hidden" name="a" value="' + esc(id) + '"><input type="hidden" name="t" value="' + esc(t) + '"><button type="submit">Approve</button></form>');
    const code = await addCreatorCode(env, { name: a.name, creatorId: id, pct: TERMS.followerPct });
    d.creators[id] = { id, name: a.name, email: a.email, phone: a.phone, city: a.city, cityKey: cityKey(a.city), handle: a.handle, code, status: 'active', since: now.toISOString(), sales: [], months: {} };
    await writeStore(env, d);
    const first = a.name.split(' ')[0];
    const msg = 'Hi ' + first + '! 🏔️ Welcome to the RoamWise Creator Circle. You are our ambassador for ' + a.city + '.\n\nYour code: *' + code + '* (your followers get ' + Math.round(TERMS.followerPct * 100) + '% off)\nYour link: ' + SITE + '/shop/?code=' + code + '\n\nEach month: ' + TERMS.minReels + ' reels + ' + TERMS.minStories + ' stories = ' + inr(TERMS.base) + ' RoamWise Cash, plus ' + Math.round(TERMS.commission * 100) + '% of every order on your code. Please tag posts #Collaboration.\n\nSend me your sizes and I will get your first pieces on the way. Mohit';
    const digits = a.phone.replace(/\D/g, ''), wa = 'https://wa.me/' + (digits.length === 10 ? '91' + digits : digits) + '?text=' + encodeURIComponent(msg);
    return page('Approved 🎉', '<p><b>' + esc(a.name) + '</b> is the RoamWise ambassador for <b>' + esc(a.city) + '</b>.<br>Code: <b style="font-size:24px;letter-spacing:.06em">' + esc(code) + '</b></p><a class="btn wa" href="' + esc(wa) + '">Send welcome on WhatsApp</a><pre>' + esc(msg) + '</pre><p><b>One thing to do by hand:</b> switch Pro on for ' + esc(a.email) + ' in RW Admin once they have registered.</p><p><a class="btn quiet" href="' + esc(await deskLink(env, nowMs)) + '">Open the creator desk</a></p>');
  }

  if (path === 'shop/creators/desk' && (request.method === 'GET' || request.method === 'POST')) {
    let f = null;
    if (request.method === 'POST') { try { f = await request.formData(); } catch (_) { return page('Try again', '<p>Could not read the form.</p>', 400); } }
    const t = String((f ? f.get('t') : u.searchParams.get('t')) || '');
    if (!(await verifyLink(env.WALLET_LINK_SECRET, 'creator-desk', 'desk', t, nowMs))) return page('Link not valid', '<p>Use the desk link from the newest creator email.</p>', 403);
    const d = await readStore(env);
    if (!d) return page('Try again', '<p>The creator list is unavailable.</p>', 503);
    const month = monthOf(now);
    let note = '';
    if (f) {
      const c = d.creators[clean(f.get('id'), 30)], act = String(f.get('act') || '');
      if (!c) return page('Not found', '<p>That creator was not found.</p>', 404);
      if (act === 'end') { c.status = 'ended'; c.endedAt = now.toISOString(); await setCodeOff(env, c.code, true); await writeStore(env, d); note = c.name + '\'s partnership is ended. ' + c.city + ' is free again and the code is off.'; }
      else if (act === 'credit' && c.status === 'active') {
        const reels = Math.max(0, Math.min(99, Math.round(Number(f.get('reels')) || 0))), stories = Math.max(0, Math.min(99, Math.round(Number(f.get('stories')) || 0)));
        const m = c.months[month] || (c.months[month] = {});
        const base = !m.base && reels >= TERMS.minReels && stories >= TERMS.minStories ? TERMS.base : 0, comm = unpaidCommission(c), total = base + comm;
        if (!total) note = 'Nothing to credit for ' + c.name + ': ' + (m.base ? 'this month\'s base is already credited' : 'needs ' + TERMS.minReels + ' reels and ' + TERMS.minStories + ' stories') + ' and no new orders on the code.';
        else {
          if (!kv) return page('Try again', '<p>Wallet storage is unavailable.</p>', 503);
          const key = await walletKey(c.email), w = (await kv.get('wallet:' + key, 'json')) || emptyWallet(c.email);
          const refId = 'creator:' + c.id + ':' + month + ':' + ((m.runs || 0) + 1);
          const r = creditCreator(w, { refId, amount: total, note: 'Creator Circle ' + month + (base ? ' · content' : '') + (comm ? ' · orders on ' + c.code : '') }, nowMs);
          if (!r.duplicate) await kv.put('wallet:' + key, JSON.stringify(r.wallet));
          if (base) { m.base = base; m.reels = reels; m.stories = stories; }
          m.runs = (m.runs || 0) + 1; m.credited = (m.credited || 0) + total;
          (c.sales || []).forEach((s) => { if (!s.paid && !s.own) s.paid = month; });
          await writeStore(env, d);
          note = 'Credited ' + inr(total) + ' RoamWise Cash to ' + c.name + ' (' + (base ? inr(base) + ' content' : 'no base') + (comm ? ' + ' + inr(comm) + ' from orders' : '') + '). It lapses in ' + TERMS.creditDays + ' days.';
        }
      }
    }
    const rows = Object.values(d.creators).sort((a, b) => a.city.localeCompare(b.city)).map((c) => {
      const m = c.months[month] || {}, sales = (c.sales || []).filter((s) => !s.own), form = (act, label, cls, extra = '') => '<form method="post" action="/shop/creators/desk" style="display:inline"><input type="hidden" name="t" value="' + esc(t) + '"><input type="hidden" name="id" value="' + esc(c.id) + '"><input type="hidden" name="act" value="' + act + '">' + extra + '<button class="' + cls + '" type="submit">' + label + '</button></form>';
      return '<section><b>' + esc(c.name) + '</b> · ' + esc(c.city) + ' · @' + esc(c.handle) + (c.status !== 'active' ? ' · <i>ended</i>' : '') + '<br><small>Code ' + esc(c.code) + ' · ' + sales.length + ' orders, ' + inr(sales.reduce((s, x) => s + x.rupees, 0)) + ' in all · unpaid commission ' + inr(unpaidCommission(c)) + ' · ' + month + ': ' + (m.base ? 'base credited' : 'base not yet credited') + '</small><br>'
        + (c.status === 'active' ? form('credit', 'Credit ' + month, '', '<label>Reels <input name="reels" inputmode="numeric" value="0"></label><label>Stories <input name="stories" inputmode="numeric" value="0"></label><br>') + form('end', 'End partnership', 'quiet') : '') + '</section>';
    }).join('');
    return page('Creator desk · ' + month, (note ? '<section><b>' + esc(note) + '</b></section>' : '') + '<p><small>Count the reels and stories posted this month, then credit. Base: ' + inr(TERMS.base) + ' for ' + TERMS.minReels + '+ reels and ' + TERMS.minStories + '+ stories. Commission: ' + Math.round(TERMS.commission * 100) + '% of paid orders on their code.</small></p>' + (rows || '<p>No creators yet. Share ' + SITE + '/creators/</p>'));
  }
  return json({ error: 'not_found' }, 404);
}
