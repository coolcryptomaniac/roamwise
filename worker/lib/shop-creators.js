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
import { sendMail } from './mailer.js';
import { getServiceAccountAccessToken, parseServiceAccount } from './service-account.js';
import { getDoc } from './firestore-rest.js';
import { handleSpace, spaceLink, monthCounts } from './creator-space.js';

const API = 'https://roamwise-api.founder-f53.workers.dev';
const SITE = 'https://roamwise.co.in';
const STORE = 'shop-creators/creators.json';
const PILOT = 'shop-creators/pilot-reservations.json';
const APPROVAL_LOCK = 'shop-creators/pilot-approval.lock';
export const PILOT_CAP = 100;
export const TERMS = Object.freeze({ base: 2000, minReels: 2, minStories: 4, commission: 0.10, followerPct: 0.10, creditDays: CREATOR_CREDIT_DAYS });

export const clean = (v, n) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const cityKey = (c) => clean(c, 60).toLowerCase().replace(/[^a-zऀ-ॿ]/g, '');
export const monthOf = (d) => new Date(d.getTime() + 5.5 * 3600000).toISOString().slice(0, 7); // IST month
export const inr = (r) => '₹' + Number(r).toLocaleString('en-IN');
const rnd = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
export const page = (title, body, status = 200) => new Response('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + esc(title) + '</title><style>body{font:16px system-ui;background:#100c1c;color:#fff0dc;padding:22px;max-width:620px;margin:auto}input{width:90px;margin:4px 10px 10px 0;padding:10px;border-radius:10px;border:1px solid #444;background:#1b1630;color:#fff;font:inherit}button,.btn{display:inline-block;background:#E8BA6C;color:#140f05;border:0;border-radius:999px;padding:12px 18px;font:800 15px system-ui;text-decoration:none;margin:6px 6px 6px 0;cursor:pointer}.wa{background:#25D366;color:#fff}.quiet{background:#2a2440;color:#fff0dc}section{border:1px solid #3a3358;border-radius:14px;padding:14px 16px;margin:14px 0}small{opacity:.75}pre{white-space:pre-wrap;background:#1b1630;padding:12px;border-radius:12px}</style><h1>' + esc(title) + '</h1>' + body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });

export async function readStore(env) {
  try { const o = await env.RECORDS.get(STORE); const d = o ? JSON.parse(await o.text()) : null; return !o ? { creators: {} } : d && d.creators && typeof d.creators === 'object' && !Array.isArray(d.creators) ? d : null; } catch (_) { return null; }
}
export const writeStore = (env, d) => env.RECORDS.put(STORE, JSON.stringify(d), { httpMetadata: { contentType: 'application/json' } });
const active = (d) => Object.values(d.creators).filter((c) => c.status === 'active');
// Conservative pilot admission ledger: existing active seats plus every new reservation.
// Ended or failed reservations are not automatically recycled during this pilot.
async function pilotReservations(env, d) {
  if (!d || !d.creators) throw Error('creator store unavailable');
  const o = await env.RECORDS.get(PILOT);
  const ledger = o ? JSON.parse(await o.text()) : { version: 1, reservedIds: [] };
  if (ledger.version !== 1 || !Array.isArray(ledger.reservedIds) || ledger.reservedIds.some(id => typeof id !== 'string' || !id)) throw Error('pilot ledger unavailable');
  return [...new Set([...ledger.reservedIds, ...Object.keys(d.creators).filter(id => d.creators[id].status === 'active')])];
}
async function reservePilotSeat(env, id, application, now) {
  // R2 conditional create (If-None-Match: *) serializes simultaneous admissions.
  // A stale lock is deliberately NOT auto-deleted: reconcile a partial approval first.
  let lock;
  try { lock = await env.RECORDS.put(APPROVAL_LOCK, JSON.stringify({ id, at: now.toISOString() }), { onlyIf: new Headers({ 'If-None-Match': '*' }) }); }
  catch (_) { return { error: 'unavailable' }; }
  if (!lock) return { error: 'busy' };
  try {
    const d = await readStore(env);
    if (!d) return { error: 'unavailable' };
    if (d.creators[id]) return { error: 'already' };
    const reservedIds = await pilotReservations(env, d);
    if (reservedIds.includes(id)) return { error: 'reserved' };
    if (reservedIds.length >= PILOT_CAP) return { error: 'pilot-full' };
    if (active(d).some(c => c.cityKey === cityKey(application.city))) return { error: 'city-taken' };
    // Reserve before any code issuance; a partial write consumes a slot rather than admitting another creator.
    await env.RECORDS.put(PILOT, JSON.stringify({ version: 1, reservedIds: [...reservedIds, id] }), { httpMetadata: { contentType: 'application/json' } });
    const checked = await pilotReservations(env, d);
    if (!checked.includes(id) || checked.length > PILOT_CAP) return { error: 'unavailable' };
    const code = await approveApplication(env, d, { ...application, id }, now, 'founder');
    return { code };
  } catch (_) { return { error: 'unavailable' }; }
  finally { try { await env.RECORDS.delete(APPROVAL_LOCK); } catch (_) { /* fail closed on subsequent admissions */ } }
}
export const deskLink = async (env, nowMs) => API + '/shop/creators/desk?t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-desk', 'desk', nowMs + 90 * 86400000));

/* ---------- Automatic screening (27 Dec 2026): the founder cannot read every application once there are thousands ----------
 * Every application is checked the moment it arrives and gets a verdict with plain reasons:
 *   approve   every check passed
 *   waitlist  the city already has its ambassador
 *   review    something a person should look at (small or unknown following, repeat application, odd details)
 * Screening is advisory only: follower counts do not prove account control; all applications require the founder\'s evidence review even when the legacy auto switch is enabled. Approval only ever gives
 * the city seat and the follower code. RoamWise Cash is still credited from the desk after the posts are counted. */
const CONFIG = 'shop-creators/config.json';
export const SCREEN = Object.freeze({ minFollowers: 1000, minAbout: 40 });
const THROWAWAY = /@(mailinator|guerrillamail|10minutemail|tempmail|temp-mail|yopmail|trashmail|sharklasers|getnada|dispostable)\./i;
export function followersNum(v) {
  const m = /^([\d.,]+)\s*([kml])?/i.exec(String(v == null ? '' : v).trim().replace(/\s+/g, ''));
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, '')); if (!isFinite(n)) return null;
  const mult = { k: 1e3, m: 1e6, l: 1e5 }[(m[2] || '').toLowerCase()] || 1;
  return Math.round(n * mult);
}
export const AUTO_CASH = Object.freeze({ monthlyCap: 100000, holdDays: 15 });
const cleanCfg = (c) => ({ auto: c.auto === true, minFollowers: Number(c.minFollowers) >= 100 ? Math.min(1e7, Math.round(Number(c.minFollowers))) : SCREEN.minFollowers,
  autoCash: c.autoCash !== false, cashCap: Number(c.cashCap) >= 0 && c.cashCap !== '' && c.cashCap != null ? Math.min(1e7, Math.round(Number(c.cashCap))) : AUTO_CASH.monthlyCap });
export async function readConfig(env) {
  try { const o = await env.RECORDS.get(CONFIG); return cleanCfg(o ? JSON.parse(await o.text()) : {}); } catch (_) { return { ...cleanCfg({}), autoCash: false }; } // unreadable settings: credit nothing by itself
}
export const writeConfig = (env, c) => env.RECORDS.put(CONFIG, JSON.stringify(cleanCfg(c)), { httpMetadata: { contentType: 'application/json' } });
/* a: the application. creators: everyone ever approved. earlier: earlier applications (any status).
   verified: follower count read from Instagram itself, or null when that could not be read. */
export function triage(a, { creators = [], earlier = [], verified = null, minFollowers = SCREEN.minFollowers } = {}) {
  const reasons = [], digits = (p) => String(p || '').replace(/\D/g, '').slice(-10), handle = String(a.handle || '').toLowerCase();
  const said = followersNum(a.followers), followers = verified != null ? verified : said;
  if (creators.filter(c => c.status === 'active').length >= PILOT_CAP) return { verdict: 'waitlist', followers, verified: verified != null, reasons: ['100-creator pilot is full'] };
  if (creators.some((c) => c.status === 'active' && c.cityKey === cityKey(a.city))) return { verdict: 'waitlist', followers, verified: verified != null, reasons: ['This city already has its ambassador'] };
  const same = (o) => o.id !== a.id && (normEmail(o.email) === a.email || (digits(o.phone) && digits(o.phone) === digits(a.phone)) || String(o.handle || '').toLowerCase() === handle);
  if (creators.some(same)) reasons.push('Same email, mobile or Instagram as an existing creator');
  else if (earlier.some(same)) reasons.push('This person has applied before');
  if (!/^[a-z0-9._]{2,30}$/i.test(a.handle || '')) reasons.push('Instagram handle does not look right');
  if (THROWAWAY.test(a.email || '')) reasons.push('Throwaway email address');
  if (followers == null) reasons.push('Follower count not given');
  else if (followers < minFollowers) reasons.push('Under ' + minFollowers.toLocaleString('en-IN') + ' followers (' + followers.toLocaleString('en-IN') + ')');
  if (verified != null && said != null && said > verified * 1.5 && said - verified > 500) reasons.push('Said ' + said.toLocaleString('en-IN') + ' followers, Instagram shows ' + verified.toLocaleString('en-IN'));
  if (verified == null) reasons.push('Follower count is not independently verified');
  if (String(a.about || '').length < SCREEN.minAbout) reasons.push('Wrote very little about themselves');
  return { verdict: reasons.length ? 'review' : 'approve', followers, verified: verified != null, reasons: reasons.length ? reasons : ['Passed every check' + (verified != null ? ' (followers confirmed on Instagram)' : ' (follower count is their own figure)')] };
}
/* Follower count from Instagram's official Business Discovery API. null when it is not set up or the account is private/personal. */
export async function igFollowers(env, handle, fetchImpl = fetch) {
  if (!env.IG_BUSINESS_ID || !env.IG_GRAPH_TOKEN || !/^[a-z0-9._]{2,30}$/i.test(handle || '')) return null;
  try {
    const res = await fetchImpl('https://graph.facebook.com/v21.0/' + encodeURIComponent(env.IG_BUSINESS_ID) + '?fields=' + encodeURIComponent('business_discovery.username(' + handle + '){followers_count}') + '&access_token=' + encodeURIComponent(env.IG_GRAPH_TOKEN));
    const out = await res.json().catch(() => ({}));
    const n = res.ok && out.business_discovery ? Number(out.business_discovery.followers_count) : NaN;
    return isFinite(n) ? n : null;
  } catch (_) { return null; }
}
const welcomeText = (a, code, space) => 'Hi ' + a.name.split(' ')[0] + '! 🏔️ Welcome to the RoamWise Creator Circle. You are our ambassador for ' + a.city + '.\n\nYour code: *' + code + '* (your followers get ' + Math.round(TERMS.followerPct * 100) + '% off)\nYour link: ' + SITE + '/shop/?code=' + code + '\n\nEach month: ' + TERMS.minReels + ' reels + ' + TERMS.minStories + ' stories = ' + inr(TERMS.base) + ' RoamWise Cash, plus ' + Math.round(TERMS.commission * 100) + '% of every order on your code. Please tag posts #Collaboration and @roamwise_ai.' + (space ? '\n\nYour Creator Space (your orders, posts and reel ideas): ' + space : '');
/* The one place an application becomes a creator: seat + personal code. Returns the code. */
async function approveApplication(env, d, a, now, how) {
  const code = await addCreatorCode(env, { name: a.name, creatorId: a.id, pct: TERMS.followerPct });
  d.creators[a.id] = { id: a.id, name: a.name, email: a.email, phone: a.phone, city: a.city, cityKey: cityKey(a.city), handle: a.handle, code, status: 'active', since: now.toISOString(), approvedBy: how, ownershipReview: { method: 'founder-attested', at: now.toISOString() }, sales: [], months: {} };
  await writeStore(env, d);
  return code;
}
async function listApplications(env, max = 400) {
  if (!env.RECORDS.list) return [];
  const keys = []; let cursor;
  try {
    do { const pg = await env.RECORDS.list({ prefix: 'shop-creators/applications/', cursor }); for (const o of pg.objects || []) keys.push(o.key); cursor = pg.truncated ? pg.cursor : undefined; } while (cursor);
    const out = [];
    for (const k of keys.sort().slice(-max)) { const o = await env.RECORDS.get(k); if (o) { try { out.push(JSON.parse(await o.text())); } catch (_) { /* skip a broken record */ } } }
    return out;
  } catch (_) { return []; }
}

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
export const unpaidCommission = (c) => Math.floor((c.sales || []).filter((s) => !s.paid && !s.own && !s.void).reduce((t, s) => t + s.rupees, 0) * TERMS.commission);

/* ---------- Automatic commission credit (founder decision 27 Dec 2026) ----------
 * Once a month the commission each active creator has earned on their code is credited as RoamWise Cash without the
 * founder. Only commission: it is exact (COMMISSION of paid orders on the code, never the creator's own orders). The
 * content credit still needs the founder to look at the posts. Rules:
 *   - an order counts once it is AUTO_CASH.holdDays old AND is still a paid, un-refunded order when checked;
 *   - at most cashCap (default AUTO_CASH.monthlyCap) rupees a calendar month across ALL creators. A creator whose
 *     credit would cross the limit is left for the founder, who is told;
 *   - one automatic credit per creator per month; each has its own wallet reference, so a re-run never double credits.
 * Switch and limit live in shop-creators/config.json (People Hub). RoamWise Cash stays merch-only and lapses. */
export async function runCreatorAutoCredit(env, deps = {}) {
  const now = deps.now ? deps.now() : new Date(), nowMs = now.getTime(), kv = deps.kv || env.RW_KV;
  if (!env.RECORDS || !kv) return { ran: false, reason: 'unavailable' };
  const cfg = await readConfig(env);
  if (!cfg.autoCash) return { ran: false, reason: 'off' };
  const d = await readStore(env);
  if (!d) return { ran: false, reason: 'unavailable' };
  const month = monthOf(now), cutoff = nowMs - AUTO_CASH.holdDays * 86400000;
  d.auto = d.auto || {};
  let used = Number(d.auto[month]) || 0;
  const credited = [], held = [];
  let changed = false, fs = null;
  const getOrder = deps.getOrder || (async (id) => {
    try {
      if (!fs) { const sa = parseServiceAccount(env); fs = { token: await getServiceAccountAccessToken(env), project: sa.project_id }; }
      return await getDoc(env, fs.token, fs.project, 'shopOrders/' + id);
    } catch (_) { return undefined; }
  });
  for (const c of Object.values(d.creators)) {
    const m = c.months[month] || (c.months[month] = {});
    if (c.status !== 'active' || m.auto) continue;
    const due = [];
    for (const s of (c.sales || []).filter((x) => !x.paid && !x.own && !x.void && Date.parse(x.at) <= cutoff)) {
      const o = await getOrder(s.order);                       // undefined: could not be read now, so it waits for next time
      if (o === undefined) continue;
      if (o && o.status === 'paid' && !o.refundedAt) due.push(s);
      else { s.void = 'refunded or cancelled'; changed = true; } // never earns commission
    }
    const amount = Math.floor(due.reduce((t, s) => t + s.rupees, 0) * TERMS.commission);
    if (amount < 1) continue;
    if (used + amount > cfg.cashCap) { if (!m.heldTold) { held.push({ name: c.name, amount }); m.heldTold = true; } continue; }
    const key = await walletKey(c.email), w = (await kv.get('wallet:' + key, 'json')) || emptyWallet(c.email);
    const r = creditCreator(w, { refId: 'creator:' + c.id + ':' + month + ':auto', amount, note: 'Creator Circle ' + month + ' · orders on ' + c.code }, nowMs);
    if (!r.duplicate) await kv.put('wallet:' + key, JSON.stringify(r.wallet));
    due.forEach((s) => { s.paid = month; });
    m.auto = amount; m.credited = (m.credited || 0) + amount; used += amount; d.auto[month] = used;
    await writeStore(env, d); // after every creator, so a failure part-way never leaves a credit unrecorded
    credited.push({ name: c.name, email: c.email, amount, orders: due.length, code: c.code });
    try {
      const text = 'Hi ' + c.name.split(' ')[0] + ',\n\n' + inr(amount) + ' of RoamWise Cash has been added to your account for ' + due.length + ' order' + (due.length === 1 ? '' : 's') + ' placed with your code ' + c.code + '.\n\nUse it at ' + SITE + '/shop/ with this email address at checkout. It is shop credit only and lapses ' + TERMS.creditDays + ' days from today.\n\nThank you for carrying RoamWise in ' + c.city + '.\n\nMohit Pandey\nFounder, RoamWise';
      await (deps.sendMail || sendMail)(env, { to: c.email, subject: inr(amount) + ' RoamWise Cash added for your code ' + c.code, text, html: '<p>' + esc(text).replace(/\n/g, '<br>') + '</p>' });
    } catch (_) { /* the credit stands; the founder summary below still goes */ }
  }
  if (held.length || changed) await writeStore(env, d);
  if (credited.length || held.length) {
    try {
      await (deps.alertFounder || alertFounder)(env, { subject: 'Creator commission credited automatically: ' + inr(credited.reduce((t, x) => t + x.amount, 0)) + (held.length ? ' (' + held.length + ' waiting for you)' : ''),
        short: credited.length + ' creator(s) credited, ' + held.length + ' over the monthly limit.',
        text: [...credited.map((x) => x.name + ': ' + inr(x.amount) + ' for ' + x.orders + ' order(s) on ' + x.code), ...(held.length ? ['', 'Over the ' + inr(cfg.cashCap) + ' monthly limit, so NOT credited (credit from the desk if you agree):', ...held.map((x) => x.name + ': ' + inr(x.amount))] : []),
          '', 'Automatic RoamWise Cash this month: ' + inr(used) + ' of ' + inr(cfg.cashCap) + '.', '', 'Creator desk:', await deskLink(env, nowMs)].join('\n'), link: await deskLink(env, nowMs) });
    } catch (_) { /* the desk shows the same numbers */ }
  }
  return { ran: true, month, credited, held, used, cap: cfg.cashCap };
}

export async function handleCreators(request, env, path, deps = {}) {
  const now = deps.now ? deps.now() : new Date(), nowMs = now.getTime(), u = new URL(request.url);
  if (!env.RECORDS) return json({ error: 'unavailable' }, 503);
  const kv = deps.kv || env.RW_KV;
  if (path === 'shop/creators/space' || path === 'shop/creators/space-link') return handleSpace(request, env, path, deps);

  if (path === 'shop/creators/cities' && request.method === 'GET') {
    const d = await readStore(env);
    if (!d) return json({ error: 'unavailable' }, 503);
    let remaining; try { remaining = Math.max(0, PILOT_CAP - (await pilotReservations(env, d)).length); } catch (_) { remaining = 0; }
    const r = json({ taken: active(d).map((c) => c.city), terms: TERMS, pilot: { cap: PILOT_CAP, remaining } });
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
    const cfg = await readConfig(env);
    let pilotFull; try { pilotFull = (await pilotReservations(env, d)).length >= PILOT_CAP; } catch (_) { pilotFull = true; }
    const app = { id, ...a, at: now.toISOString(), waitlist: !!taken || pilotFull };
    app.triage = triage(app, { creators: Object.values(d.creators), earlier: await listApplications(env), verified: await (deps.igFollowers || igFollowers)(env, a.handle), minFollowers: cfg.minFollowers });
    if (pilotFull) app.triage = { ...app.triage, verdict: 'waitlist', reasons: ['100-creator pilot full or temporarily unavailable; founder review required'] };
    await env.RECORDS.put('shop-creators/applications/' + id + '.json', JSON.stringify(app), { httpMetadata: { contentType: 'application/json' } });
    // Never grant a seat from a metric check: account control is a separate founder decision.
    try {
      const approve = API + '/shop/creators/approve?a=' + id + '&t=' + encodeURIComponent(await signLink(env.WALLET_LINK_SECRET, 'creator-approve', id, nowMs + 60 * 86400000));
      await (deps.alertFounder || alertFounder)(env, { subject: 'Creator application: ' + a.name + ' (' + a.city + ')', short: '@' + a.handle + ' applied for ' + a.city + (taken ? ' (seat taken: waitlist)' : '') + '.',
        text: ['Automatic check: ' + ({ approve: 'looks good to approve', review: 'please look before approving', waitlist: 'waiting list' }[app.triage.verdict]) + ' · ' + app.triage.reasons.join('; '), '', 'Name: ' + a.name, 'City: ' + a.city + (taken ? ' (seat already held by ' + taken.name + ': waitlist)' : ' (seat free)'), 'Instagram: @' + a.handle + ' · followers: ' + (a.followers || 'not given'), 'Email: ' + a.email, 'Mobile: ' + a.phone, 'About: ' + (a.about || 'none'), '',
          'Confirm control of the declared profile via voluntary proof, then approve:', approve, '', 'Creator desk (monthly credits):', await deskLink(env, nowMs), '', 'Every application stays in Admin > People Hub > Circle & money: ' + SITE + '/admin/people/#money'].join('\n'), link: approve });
    } catch (_) { /* stored; the desk still works */ }
    return json({ ok: true, waitlist: !!taken || pilotFull, message: pilotFull ? 'Thank you! Our first 100-creator pilot is full or temporarily unavailable. Your application is on the waiting list.' : taken ? 'Thank you! ' + a.city + ' already has its ambassador, so you are first on the waiting list.' : 'Thank you! Mohit will look at your profile and write to you within two days.' });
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
    let reservedIds; try { reservedIds = await pilotReservations(env, d); } catch (_) { return page('Review temporarily paused', '<p>Cannot verify pilot capacity. Try again after founder review.</p>', 503); }
    if (reservedIds.includes(id)) return page('Review required', '<p>A prior approval attempt reserved this seat. Reconcile it before retrying.</p>', 409);
    if (reservedIds.length >= PILOT_CAP) return page('Pilot full', '<p>The 100-creator pilot is full. Keep this application on the waiting list.</p>', 409);
    if (!f) return page('Approve ' + a.name + '?', '<p>@' + esc(a.handle) + ' · ' + esc(a.city) + ' · ' + esc(a.email) + '</p><p>Approving gives them the ' + esc(a.city) + ' seat and a personal ' + Math.round(TERMS.followerPct * 100) + '% code. Nothing is credited yet.</p><form method="post" action="/shop/creators/approve"><input type="hidden" name="a" value="' + esc(id) + '"><input type="hidden" name="t" value="' + esc(t) + '"><p>Confirm the applicant controls this exact public account, not just its follower count. Use their private Creator Studio profile-control review or other consented proof; if unavailable, leave pending. No identity or payout approval is implied.</p><label><input type="checkbox" name="ownershipReviewed" value="yes" required> I personally reviewed evidence of account control and matching application details.</label><button type="submit">Approve</button></form>');
    if (f.get('ownershipReviewed') !== 'yes') return page('Review required', '<p>Confirm the applicant controls the declared account before granting a seat. Return to the signed approval link.</p>', 422);
    const result = await reservePilotSeat(env, id, a, now);
    if (!result.code) return page('Admission paused', '<p>The pilot is full, a seat is already reserved, or capacity could not be verified. Keep the application pending and review before retrying.</p>', ['pilot-full','city-taken','reserved','already'].includes(result.error) ? 409 : 503);
    const code = result.code;
    const msg = welcomeText(a, code, await spaceLink(env, id, nowMs));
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
    const rows = (await Promise.all(Object.values(d.creators).sort((a, b) => a.city.localeCompare(b.city)).map(async (c) => {
      const n = monthCounts(c.months[month]), posts = ((c.months[month] || {}).posts || []).map((p) => '<a href="' + esc(p.url) + '" rel="noopener">' + (p.kind === 'reel' ? 'reel' : 'story') + '</a>').join(' · ');
      const m = c.months[month] || {}, sales = (c.sales || []).filter((s) => !s.own), form = (act, label, cls, extra = '') => '<form method="post" action="/shop/creators/desk" style="display:inline"><input type="hidden" name="t" value="' + esc(t) + '"><input type="hidden" name="id" value="' + esc(c.id) + '"><input type="hidden" name="act" value="' + act + '">' + extra + '<button class="' + cls + '" type="submit">' + label + '</button></form>';
      return '<section><b>' + esc(c.name) + '</b> · ' + esc(c.city) + ' · @' + esc(c.handle) + (c.status !== 'active' ? ' · <i>ended</i>' : '') + '<br><small>Code ' + esc(c.code) + ' · ' + sales.length + ' orders, ' + inr(sales.reduce((s, x) => s + x.rupees, 0)) + ' in all · unpaid commission ' + inr(unpaidCommission(c)) + ' · ' + month + ': ' + (m.base ? 'base credited' : 'base not yet credited') + '</small><br><small>Posted this month (from their Creator Space): ' + n.reels + ' reels, ' + n.stories + ' stories' + (posts ? ' · ' + posts : '') + '</small><br>'
        + (c.status === 'active' ? form('credit', 'Credit ' + month, '', '<label>Reels <input name="reels" inputmode="numeric" value="' + n.reels + '"></label><label>Stories <input name="stories" inputmode="numeric" value="' + n.stories + '"></label><br>') + form('end', 'End partnership', 'quiet') + '<br><small>Their Creator Space link: <a href="' + esc(await spaceLink(env, c.id, nowMs)) + '">open</a> (send it to them on WhatsApp)</small>' : '') + '</section>';
    }))).join('');
    return page('Creator desk · ' + month, (note ? '<section><b>' + esc(note) + '</b></section>' : '') + '<p><small>Count the reels and stories posted this month, then credit. Base: ' + inr(TERMS.base) + ' for ' + TERMS.minReels + '+ reels and ' + TERMS.minStories + '+ stories. Commission: ' + Math.round(TERMS.commission * 100) + '% of paid orders on their code.</small></p>' + (rows || '<p>No creators yet. Share ' + SITE + '/creators/</p>'));
  }
  return json({ error: 'not_found' }, 404);
}
