/* ============================================================================
   worker/handlers/stay-availability.js — instant booking from the property's own calendars
   ============================================================================
   POST /partner/calendar                      signed-in owner: { mode: 'instant'|'ask', feeds:[{site,url,units}] }
   GET  /partner/calendar                      signed-in owner: current set-up and RoamWise's export link
   POST /admin/stay-calendar                   admin: same, for any stay id (e.g. milan, soulmate)
   GET  /stays/availability?stay=&checkin=&checkout=   public: free / busy / unknown before paying
   GET  /stays/ical/<stay>/<token>.ics         RoamWise's feed: the property imports it into every other site
   POST /partner/calendar/block                signed-in owner: { checkin, checkout, units, note } close dates
   POST /partner/calendar/unblock              signed-in owner: { id } reopen them
   GET  /admin/channel-managers                admin: which channel managers our properties use (partnership order)

   Three ways a property keeps RoamWise in sync (chosen on /partner/join/, changeable on /partner/calendar/):
   - 'sites'  on Airbnb / Booking.com / other sites → their iCal links are read live (feeds)
   - 'cm'     uses a channel manager (STAAH, eZee, AxisRooms…) → a fixed RoamWise allotment of rooms per night
              (cal.manual.rooms) until that channel manager connects RoamWise directly; demand is counted per
              channel manager so we approach the most-used first
   - 'none'   no software (register, WhatsApp) → the RoamWise calendar: total rooms + dates the owner blocks
   Owner blocks are holds with status 'blocked'; they count against free rooms and go out in RoamWise's feed.

   How a booking is decided (stay-lifecycle.js onStayPaid calls decideOnPayment):
   - every connected calendar answers and shows a room free, and the owner chose "Instant" → confirmed at once
   - otherwise the owner has 20 minutes to tap Confirm / Can't host; no answer → full refund to the guest
   - a RoamWise "hold" is written the moment a guest pays, so two guests can never pay for the last room
   Fair-dealing watch (MOU Annexure B):
   - host declines when its own calendars showed the room free → strike
   - a booking cancelled on the host side, then the same nights get blocked again within 72 h → strike +
     founder alert + the guest is asked whether they were offered a direct deal
   - three strikes in a year → instant booking off, listing reviewed
   Storage (RW_KV): cal:<stay> · holds:<stay> · strikes:<stay> · calwatch (small index, read hourly).
   ========================================================================= */
import { json } from '../lib/http.js';
import { realDeps, bearerUser, randomId, safeMail, FOUNDER, API } from '../lib/onboard-store.js';
import { parseIcs, freeRooms, buildIcs, nightsBetween, circumvention, PENDING_MINUTES } from '../lib/availability.mjs';
import { stayIdFor } from './partner-payout.js';
import { indexStay } from './stay-rescue.js';

export const CONFIRM_MINUTES = 20;
const STAY_RE = /^[a-z0-9_]{2,48}$/;
const TTL = 60 * 60 * 24 * 400;
const YEAR = 365 * 86400000;

/* Calendar links must be public https URLs on a real host name (no IPs, no localhost). */
export function safeFeedUrl(u) {
  let x; try { x = new URL(String(u || '').trim()); } catch (_) { return ''; }
  if (x.protocol !== 'https:' || x.username || x.password) return '';
  const h = x.hostname.toLowerCase();
  if (!h.includes('.') || /^[\d.]+$/.test(h) || h.includes(':') || /(^|\.)(localhost|local|internal)$/.test(h)) return '';
  if (/^(www\.)?airbnb\.[a-z.]+$/.test(h) && /^\/rooms\//.test(x.pathname)) return '';     // a listing page, not its calendar
  return x.toString().slice(0, 600);
}

export const loadCal = (env, stay) => (env.RW_KV ? env.RW_KV.get('cal:' + stay, 'json') : null);
export async function loadHolds(env, stay) { return (env.RW_KV && await env.RW_KV.get('holds:' + stay, 'json')) || []; }
/* Keep the list small: drop expired checkouts and anything that ended more than 60 days ago. */
export function pruneHolds(holds, nowMs = Date.now()) {
  const cut = new Date(nowMs - 60 * 86400000).toISOString().slice(0, 10);
  return holds.filter((h) => !(h.status === 'pending' && Date.parse(h.expires || 0) <= nowMs) && !(h.checkout && h.checkout < cut)).slice(-300);
}
async function saveHolds(env, stay, holds) { await env.RW_KV.put('holds:' + stay, JSON.stringify(pruneHolds(holds)), { expirationTtl: TTL }); }
export const SOURCES = ['sites', 'cm', 'none'];
export const CHANNEL_MANAGERS = ['STAAH', 'eZee Centrix / Absolute', 'AxisRooms', 'Stayflexi', 'RateGain', 'Djubo', 'Hotelogix', 'Cloudbeds', 'SiteMinder', 'Other'];
/* The property's own rooms when it has no calendar links: the RoamWise calendar (or a channel-manager allotment). */
export function manualFeed(cal) {
  const rooms = Math.round(Number(cal && cal.manual && cal.manual.rooms) || 0);
  return rooms > 0 ? { site: cal.source === 'cm' ? 'RoamWise allotment' : 'RoamWise calendar', units: Math.min(500, rooms), ok: true, events: [] } : null;
}

export async function fetchFeeds(cal, fetchImpl = fetch) {
  return Promise.all((cal.feeds || []).map(async (f) => {
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetchImpl(f.url, { headers: { 'user-agent': 'RoamWise-CalendarSync/1.0 (+https://roamwise.co.in)' }, signal: ctl.signal, redirect: 'follow' });
      clearTimeout(t);
      if (!r.ok) return { ...f, ok: false, events: [] };
      const text = (await r.text()).slice(0, 2 * 1024 * 1024);
      return { ...f, ok: true, events: parseIcs(text) };
    } catch (_) { return { ...f, ok: false, events: [] }; }
  }));
}

export async function checkAvailability(env, stay, checkin, checkout, opts = {}) {
  const cal = await loadCal(env, stay);
  const own = manualFeed(cal);
  if (!cal || (!(cal.feeds || []).length && !own)) return { configured: !!cal, mode: (cal && cal.mode) || 'none', state: 'unknown', free: 0, cal };
  const feeds = (cal.feeds || []).length ? await fetchFeeds(cal, opts.fetchImpl) : [own];
  /* A guest retrying their own checkout is not blocked by the hold from their first attempt. */
  const holds = (await loadHolds(env, stay)).filter((h) => !(opts.guest && h.status === 'pending' && h.guest === opts.guest));
  const r = freeRooms(feeds, holds, checkin, checkout, opts.exceptId);
  return { configured: true, mode: cal.mode, ...r, cal };
}

export async function addHold(env, stay, hold) {
  const holds = (await loadHolds(env, stay)).filter((h) => h.id !== hold.id);
  holds.push({ units: 1, ...hold, at: new Date().toISOString() });
  await saveHolds(env, stay, holds);
}
/* Checkout started: the room is kept for this guest for 15 minutes while they pay. */
export async function addPendingHold(env, stay, rec, nowMs = Date.now()) {
  const cal = await loadCal(env, stay); if (!cal) return;
  await addHold(env, stay, { id: rec.id, checkin: rec.checkin, checkout: rec.checkout, units: Math.max(1, Number(rec.rooms) || 1), status: 'pending',
    guest: String(rec.phone || '').replace(/\D/g, '').slice(-10), expires: new Date(nowMs + PENDING_MINUTES * 60000).toISOString() });
}
export async function setHold(env, stay, id, patch) {
  const holds = await loadHolds(env, stay); let hit = null;
  for (const h of holds) if (h.id === id) { Object.assign(h, patch); hit = h; }
  if (hit) await saveHolds(env, stay, holds);
  return hit;
}

export async function addStrike(env, stay, reason, bookingId, deps = {}) {
  const now = Date.now(), list = ((await env.RW_KV.get('strikes:' + stay, 'json')) || []).filter((s) => now - Date.parse(s.at) < YEAR);
  if (list.some((s) => s.id === bookingId && s.reason === reason)) return list.length;
  list.push({ at: new Date(now).toISOString(), reason, id: bookingId });
  await env.RW_KV.put('strikes:' + stay, JSON.stringify(list), { expirationTtl: TTL });
  const cal = await loadCal(env, stay);
  if (list.length >= 3 && cal && cal.mode === 'instant') await env.RW_KV.put('cal:' + stay, JSON.stringify({ ...cal, mode: 'ask', instantOffReason: '3 strikes', instantOffAt: new Date(now).toISOString() }));
  const send = deps.sendMail;
  if (send) await send(env, { to: FOUNDER, subject: 'Fair-dealing strike ' + list.length + '/3: ' + ((cal && cal.property) || stay), text: [
    'Stay: ' + stay + ' · booking ' + bookingId, 'Reason: ' + reason, list.length >= 3 ? 'Instant booking has been switched off; please review the listing.' : 'Instant booking stays on until 3 strikes in a year.'].join('\n') });
  const patchPartner = deps.patchPartner || (env.FIREBASE_SERVICE_ACCOUNT_JSON ? (uid, v) => realDeps(env).patch('partners/' + uid, v) : null);
  if (cal && cal.uid && patchPartner) { try { await patchPartner(cal.uid, { fraudFlags: { strikes: list.length, last: list[list.length - 1] } }); } catch (_) { /* KV keeps the record */ } }
  return list.length;
}

/* Called from stay-lifecycle.onStayPaid: decide instantly when the calendars allow it, else give the host 20 minutes. */
export async function decideOnPayment(env, record, opts = {}) {
  const stay = String(record.stay || ''); if (!STAY_RE.test(stay)) return { path: 'legacy' };
  const cal = await loadCal(env, stay); if (!cal) return { path: 'legacy' };
  const units = Math.max(1, Number(record.rooms) || 1);
  const a = ((cal.feeds || []).length || manualFeed(cal)) ? await checkAvailability(env, stay, record.checkin, record.checkout, { fetchImpl: opts.fetchImpl, exceptId: record.id }) : { state: 'unknown', free: 0 };
  await addHold(env, stay, { id: record.id, checkin: record.checkin, checkout: record.checkout, units, status: 'held', calendarSaid: a.state });
  /* New, automatically approved properties confirm their first few bookings themselves (partner-auto-approve.js). */
  if (Number(cal.probationLeft) > 0) {
    await env.RW_KV.put('cal:' + stay, JSON.stringify({ ...cal, probationLeft: Number(cal.probationLeft) - 1 }));
    return { path: 'fast', cal, avail: a, minutes: CONFIRM_MINUTES, probation: true };
  }
  if (cal.mode === 'instant' && a.state === 'free' && a.free >= units) return { path: 'instant', cal, avail: a };
  return { path: 'fast', cal, avail: a, minutes: CONFIRM_MINUTES };
}

/* After a refund or cancellation: free the hold, and start watching for the dates being re-sold elsewhere. */
export async function releaseHold(env, record, reason, deps = {}) {
  const stay = String(record.stay || ''); if (!STAY_RE.test(stay)) return;
  const cal = await loadCal(env, stay); if (!cal) return;
  const hold = await setHold(env, stay, record.id, { status: 'cancelled', cancelledAt: new Date().toISOString(), reason });
  if (!hold) return;
  if (reason === 'host_declined' && hold.calendarSaid === 'free') await addStrike(env, stay, 'declined although its own calendars showed the room free', record.id, deps);
  /* Watch only host-side outcomes: a guest who changes plans is not a fraud signal. */
  if (!['host_declined', 'no_answer', 'host_cancelled'].includes(reason) || !((cal.feeds || []).length || manualFeed(cal))) return;
  const a = await checkAvailability(env, stay, record.checkin, record.checkout, { fetchImpl: deps.fetchImpl, exceptId: record.id });
  if (a.state === 'unknown') return;
  const watch = ((await env.RW_KV.get('calwatch', 'json')) || []).filter((w) => Date.parse(w.until) > Date.now()).slice(-300);
  watch.push({ stay, id: record.id, checkin: record.checkin, checkout: record.checkout, freeAfter: a.free, email: record.email || '', property: record.property || '', until: new Date(Date.now() + 72 * 3600000).toISOString() });
  await env.RW_KV.put('calwatch', JSON.stringify(watch));
}

/* Hourly: re-check watched nights. Dates re-blocked after a host-side cancellation → strike + ask the guest. */
export async function runCalendarWatch(env, deps = {}) {
  if (!env.RW_KV) return { checked: 0 };
  const now = Date.now(), list = (await env.RW_KV.get('calwatch', 'json')) || [];
  const keep = [], out = { checked: 0, flagged: 0 };
  for (const w of list) {
    if (Date.parse(w.until) <= now) continue;
    out.checked++;
    try {
      const a = await checkAvailability(env, w.stay, w.checkin, w.checkout, { fetchImpl: deps.fetchImpl, exceptId: w.id });
      if (a.state !== 'unknown' && circumvention(w.freeAfter, a.free)) {
        out.flagged++;
        await addStrike(env, w.stay, 'dates re-blocked within 72 h of a host-side cancellation (possible direct booking)', w.id, deps);
        if (deps.sendMail && w.email) await deps.sendMail(env, { to: w.email, subject: 'Quick question about your ' + w.property + ' booking', text: [
          'Namaste,', '', 'Your RoamWise booking at ' + w.property + ' for ' + w.checkin + ' could not go ahead, and your money was refunded.',
          'Did anyone from the property contact you to book directly or on another site instead? Just reply "yes" or "no".',
          'If they did, we will add ₹500 RoamWise Coins to your wallet as thanks for telling us. It helps us keep prices fair for every traveller.',
          '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n') });
        continue;                                                     // flagged once is enough
      }
    } catch (_) { /* keep watching */ }
    keep.push(w);
  }
  await env.RW_KV.put('calwatch', JSON.stringify(keep));
  return out;
}

async function saveCalendar(env, deps, stay, body, owner) {
  const mode = body.mode === 'instant' ? 'instant' : 'ask';
  const feeds = (Array.isArray(body.feeds) ? body.feeds : []).slice(0, 10).map((f) => ({ site: String(f.site || 'Other').slice(0, 40), url: safeFeedUrl(f.url), units: Math.max(1, Math.min(200, Math.round(Number(f.units) || 1))) }));
  const bad = feeds.filter((f) => !f.url);
  if (bad.length) return json({ error: 'invalid', message: 'Use the calendar (iCal) export link from ' + bad[0].site + '. It starts with https:// and is not the listing page.' }, 422);
  const old = (await loadCal(env, stay)) || {};
  const source = SOURCES.includes(body.source) ? body.source : (feeds.length ? 'sites' : (old.source || 'sites'));
  const cm = source === 'cm' ? (CHANNEL_MANAGERS.includes(body.channelManager) ? body.channelManager : 'Other') : '';
  const cmOther = cm === 'Other' ? String(body.channelManagerOther || '').replace(/[^\w .&/-]/g, '').slice(0, 40) : '';
  const roomsIn = body.manual && Number(body.manual.rooms);
  const manual = Number.isFinite(roomsIn) && roomsIn > 0 ? { rooms: Math.min(500, Math.round(roomsIn)) } : (body.manual === null ? null : old.manual || null);
  if (source !== 'sites' && !feeds.length && !(manual && manual.rooms)) return json({ error: 'invalid', message: source === 'cm' ? 'Enter how many rooms a night RoamWise can sell (your allotment).' : 'Enter how many rooms you have, so RoamWise knows when you are full.' }, 422);
  const checked = await fetchFeeds({ feeds }, deps.fetch);
  const okFeeds = checked.filter((f) => f.ok);
  const canInstant = feeds.length ? okFeeds.length === feeds.length : !!(manual && manual.rooms);
  const cal = { stay, mode: mode === 'instant' && canInstant ? 'instant' : 'ask', feeds, source, channelManager: cm, channelManagerOther: cmOther, manual, token: old.token || randomId(24).toLowerCase(),
    property: String(owner.property || old.property || stay).slice(0, 110), hostEmail: String(owner.email || old.hostEmail || '').slice(0, 120), hostPhone: String(owner.phone || old.hostPhone || '').slice(0, 24),
    uid: owner.uid || old.uid || '', updatedAt: new Date(deps.now()).toISOString() };
  await env.RW_KV.put('cal:' + stay, JSON.stringify(cal));
  const exportUrl = API + '/stays/ical/' + stay + '/' + cal.token + '.ics';
  const summary = { mode: cal.mode, source, channelManager: cm || null, rooms: manual ? manual.rooms : null, sites: feeds.map((f) => f.site), working: okFeeds.length, total: feeds.length, exportUrl, updatedAt: cal.updatedAt };
  if (cm && cm !== old.channelManager) await countChannelManager(env, cmOther || cm, old.channelManager || '');
  if (owner.uid) await deps.patch('partners/' + owner.uid, { calendar: summary, bookingMode: cal.mode, updatedAt: cal.updatedAt });
  /* Offerable as a nearby alternative when another stay cannot confirm (stay-rescue.js). */
  try { await indexStay(env, { stay, property: cal.property, town: owner.town, lat: owner.lat, lng: owner.lng, nightly: owner.nightly, rooms: owner.rooms, commissionPct: owner.commissionPct }); } catch (_) { /* best effort */ }
  const notes = checked.filter((f) => !f.ok).map((f) => f.site + ' calendar could not be read yet (we keep trying; instant booking starts once it works).');
  return json({ ok: true, mode: cal.mode, source, channelManager: cm || null, rooms: manual ? manual.rooms : null, exportUrl, feeds: checked.map((f) => ({ site: f.site, ok: f.ok })), message: notes.join(' ') });
}

/* Which channel managers our properties use: decides which one we ask to connect RoamWise first. */
async function countChannelManager(env, name, previous) {
  const m = (await env.RW_KV.get('cm-demand', 'json')) || {};
  if (previous && m[previous] > 0) m[previous] -= 1;
  m[name] = (m[name] || 0) + 1;
  await env.RW_KV.put('cm-demand', JSON.stringify(m));
}

/* What the owner sees on /partner/calendar/: set-up, upcoming RoamWise bookings (no guest details) and blocks. */
async function calendarView(env, stay, nowMs = Date.now()) {
  const cal = await loadCal(env, stay);
  if (!cal) return { mode: 'none', source: null, feeds: [], blocks: [], bookings: [] };
  const today = new Date(nowMs).toISOString().slice(0, 10);
  const holds = (await loadHolds(env, stay)).filter((h) => h.checkout >= today);
  return { mode: cal.mode, source: cal.source || 'sites', channelManager: cal.channelManager || null, rooms: cal.manual ? cal.manual.rooms : null,
    feeds: (cal.feeds || []).map((f) => ({ site: f.site, url: f.url, units: f.units })), exportUrl: API + '/stays/ical/' + stay + '/' + cal.token + '.ics',
    blocks: holds.filter((h) => h.status === 'blocked').map((h) => ({ id: h.id, checkin: h.checkin, checkout: h.checkout, units: h.units || 1, note: h.note || '' })),
    bookings: holds.filter((h) => ['held', 'confirmed'].includes(h.status)).map((h) => ({ checkin: h.checkin, checkout: h.checkout, units: h.units || 1, status: h.status })) };
}

async function blockDates(env, stay, b, nowMs = Date.now()) {
  const cal = await loadCal(env, stay);
  if (!cal) return json({ error: 'not_set_up', message: 'Set up how you take bookings first.' }, 409);
  const ci = String(b.checkin || ''), co = String(b.checkout || ''), n = nightsBetween(ci, co).length;
  const today = new Date(nowMs).toISOString().slice(0, 10);
  if (!n || n > 366 || co <= today) return json({ error: 'invalid', message: 'Pick a first night and a check-out day after it (up to a year).' }, 422);
  const most = (cal.manual && cal.manual.rooms) || (cal.feeds || []).reduce((t, f) => t + (f.units || 1), 0) || 1;
  const units = Math.max(1, Math.min(most, Math.round(Number(b.units) || most)));
  const id = 'blk_' + randomId(12).toLowerCase();
  await addHold(env, stay, { id, checkin: ci, checkout: co, units, status: 'blocked', note: String(b.note || '').replace(/[<>]/g, '').slice(0, 80) });
  return json({ ok: true, id, units });
}

export async function handleStayAvailability(request, env, path, deps) {
  deps = deps || realDeps(env);
  if (!env.RW_KV) return json({ error: 'not_configured' }, 501);
  const url = new URL(request.url);
  const ics = /^stays\/ical\/([a-z0-9_]{2,48})\/([a-z0-9]{24})\.ics$/.exec(path);
  if (ics) {
    const cal = await loadCal(env, ics[1]);
    if (!cal || cal.token !== ics[2]) return new Response('Not found', { status: 404 });
    return new Response(buildIcs(await loadHolds(env, ics[1]), cal.property), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });
  }
  if (path === 'stays/availability' && request.method === 'GET') {
    const stay = String(url.searchParams.get('stay') || ''), ci = String(url.searchParams.get('checkin') || ''), co = String(url.searchParams.get('checkout') || '');
    if (!STAY_RE.test(stay) || !nightsBetween(ci, co).length || nightsBetween(ci, co).length > 90) return json({ error: 'invalid' }, 400);
    const a = await checkAvailability(env, stay, ci, co, { fetchImpl: deps.fetch });
    return json({ stay, checkin: ci, checkout: co, state: a.state, instant: a.mode === 'instant' && a.state === 'free', confirmWithinMinutes: a.configured ? CONFIRM_MINUTES : null });
  }
  if (!deps.configured()) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  if (path === 'admin/channel-managers' && request.method === 'GET') {
    if (!(await deps.isAdmin(user.uid))) return json({ error: 'forbidden' }, 403);
    const m = (await env.RW_KV.get('cm-demand', 'json')) || {};
    return json({ channelManagers: Object.entries(m).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]).map(([name, properties]) => ({ name, properties })) });
  }
  if (path === 'admin/stay-calendar' && request.method === 'POST') {
    if (!(await deps.isAdmin(user.uid))) return json({ error: 'forbidden' }, 403);
    let b = {}; try { b = JSON.parse((await request.text()).slice(0, 12000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const stay = String(b.stay || ''); if (!STAY_RE.test(stay)) return json({ error: 'invalid_stay' }, 422);
    return saveCalendar(env, deps, stay, b, { property: b.property, email: b.hostEmail, phone: b.hostPhone, town: b.town, lat: b.lat, lng: b.lng, nightly: b.nightly, rooms: b.rooms });
  }
  const partner = await deps.get('partners/' + user.uid).catch(() => null);
  if (!partner) return json({ error: 'not_found', message: 'Save your property application first.' }, 404);
  const stay = stayIdFor(user.uid);
  if (path === 'partner/calendar' && request.method === 'GET') return json(await calendarView(env, stay, deps.now()));
  if ((path === 'partner/calendar/block' || path === 'partner/calendar/unblock') && request.method === 'POST') {
    let b = {}; try { b = JSON.parse((await request.text()).slice(0, 2000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
    if (path === 'partner/calendar/block') return blockDates(env, stay, b, deps.now());
    const id = String(b.id || ''); if (!/^blk_[a-z0-9]{12}$/.test(id)) return json({ error: 'invalid' }, 422);
    const hit = await setHold(env, stay, id, { status: 'unblocked', unblockedAt: new Date(deps.now()).toISOString() });
    return hit ? json({ ok: true }) : json({ error: 'not_found' }, 404);
  }
  if (path === 'partner/calendar' && request.method === 'POST') {
    let b = {}; try { b = JSON.parse((await request.text()).slice(0, 12000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
    const pct = Number(partner.commissionPct) === 5 ? 5 : 7;
    const rate = ((partner.rateCard || []).map((r) => ({ ...r, price: r.basis === 'net' ? Math.ceil(Number(r.price) / (1 - pct / 100)) : Number(r.price) })).sort((a, b) => a.price - b.price)[0]) || {};
    return saveCalendar(env, deps, stay, b, { uid: user.uid, property: partner.name, email: user.email || partner.email, phone: partner.phone, town: partner.zone, lat: partner.lat, lng: partner.lng, nightly: Number(rate.price) || Number(partner.startPrice) || 0, rooms: Number(partner.roomCount) || 1, commissionPct: partner.commissionPct });
  }
  return json({ error: 'not_found' }, 404);
}
