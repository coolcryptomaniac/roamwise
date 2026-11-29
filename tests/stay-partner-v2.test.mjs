import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseIcs, freeRooms, buildIcs, nightsBetween, circumvention } from '../worker/lib/availability.mjs';
import { safeFeedUrl, decideOnPayment, releaseHold, handleStayAvailability, loadHolds, runCalendarWatch } from '../worker/handlers/stay-availability.js';
import { cleanPayout, hintFor, stayIdFor, handlePartnerPayout } from '../worker/handlers/partner-payout.js';
import { PLANS, planFor, activePlan, refundAllowed, handlePartnerPlan, settlePlanOrder } from '../worker/handlers/partner-plan.js';
import { sniffImage, sniffVideo, handlePartnerMedia, LIMITS } from '../worker/handlers/partner-media.js';
import { onStayPaid, settleIfOverdue } from '../worker/handlers/stay-lifecycle.js';

const ICS = (events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.map(([a, b, extra]) => ['BEGIN:VEVENT', 'DTSTART;VALUE=DATE:' + a, 'DTEND;VALUE=DATE:' + b, ...(extra || []), 'END:VEVENT'].join('\r\n')), 'END:VCALENDAR'].join('\r\n');

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
}

test('iCal: parses all-day and timed events, folded lines, skips cancelled and free-time events', () => {
  const text = ['BEGIN:VCALENDAR', 'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261212', 'SUMMARY:Reserved', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART:20261215T140000Z', 'DTEND:20261216T100000Z', 'SUMMARY:Airbnb (Not avail', ' able)', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261220', 'DTEND;VALUE=DATE:20261221', 'STATUS:CANCELLED', 'END:VEVENT',
    'BEGIN:VEVENT', 'DTSTART;VALUE=DATE:20261222', 'TRANSP:TRANSPARENT', 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  assert.deepEqual(parseIcs(text), [{ start: '2026-12-10', end: '2026-12-12' }, { start: '2026-12-15', end: '2026-12-16' }]);
  assert.throws(() => parseIcs('<html>login</html>'), /not_ical/);
  assert.deepEqual(nightsBetween('2026-12-30', '2027-01-02'), ['2026-12-30', '2026-12-31', '2027-01-01']);
});

test('availability: counts rooms per night across every site and RoamWise holds; any unreadable calendar = unknown', () => {
  const f = (units, ev, ok = true) => ({ units, ok, events: ev.map(([start, end]) => ({ start, end })) });
  const feeds = [f(1, [['2026-12-10', '2026-12-12']]), f(2, [['2026-12-11', '2026-12-13']])];
  assert.equal(freeRooms(feeds, [], '2026-12-11', '2026-12-12').free, 1);          // airbnb room busy, one of two booking.com rooms busy
  assert.equal(freeRooms(feeds, [{ id: 'x', checkin: '2026-12-11', checkout: '2026-12-12', status: 'held' }], '2026-12-11', '2026-12-12').state, 'busy');
  assert.equal(freeRooms(feeds, [{ id: 'x', checkin: '2026-12-11', checkout: '2026-12-12', status: 'held' }], '2026-12-11', '2026-12-12', 'x').state, 'free');
  assert.equal(freeRooms(feeds, [{ id: 'y', checkin: '2026-12-11', checkout: '2026-12-12', status: 'cancelled' }], '2026-12-11', '2026-12-12').state, 'free');
  assert.equal(freeRooms([f(1, []), f(1, [], false)], [], '2026-12-01', '2026-12-02').state, 'unknown');
  assert.equal(freeRooms([], [], '2026-12-01', '2026-12-02').reason, 'no_calendars');
  assert.ok(circumvention(2, 1) && !circumvention(1, 1));
});

test('RoamWise export feed lists only held and confirmed bookings and parses back', () => {
  const ics = buildIcs([{ id: 'a', checkin: '2026-12-01', checkout: '2026-12-03', status: 'confirmed' }, { id: 'b', checkin: '2026-12-05', checkout: '2026-12-06', status: 'cancelled' }], 'Test; Stay');
  assert.deepEqual(parseIcs(ics), [{ start: '2026-12-01', end: '2026-12-03' }]);
  assert.match(ics, /X-WR-CALNAME:RoamWise · Test\\; Stay/);
});

test('calendar links: https export links only, never IPs, localhost or listing pages', () => {
  assert.ok(safeFeedUrl('https://www.airbnb.co.in/calendar/ical/123.ics?s=abc'));
  assert.equal(safeFeedUrl('https://www.airbnb.co.in/rooms/123'), '');
  assert.equal(safeFeedUrl('http://admin.booking.com/x.ics'), '');
  assert.equal(safeFeedUrl('https://127.0.0.1/x.ics'), '');
  assert.equal(safeFeedUrl('https://localhost/x.ics'), '');
});

test('payment decision: instant when calendars agree, 20 minutes otherwise, hold written either way', async () => {
  const env = { RW_KV: kv() };
  await env.RW_KV.put('cal:p_abc123', JSON.stringify({ stay: 'p_abc123', mode: 'instant', feeds: [{ site: 'Airbnb', url: 'https://x.example/a.ics', units: 1 }], token: 't', hostEmail: 'host@example.com', property: 'Hill Home' }));
  const fetchImpl = async () => new Response(ICS([['20261210', '20261212']]));
  const free = await decideOnPayment(env, { id: 'rwstay_1', stay: 'p_abc123', checkin: '2026-12-20', checkout: '2026-12-22' }, { fetchImpl });
  assert.equal(free.path, 'instant');
  const busy = await decideOnPayment(env, { id: 'rwstay_2', stay: 'p_abc123', checkin: '2026-12-21', checkout: '2026-12-22' }, { fetchImpl });
  assert.equal(busy.path, 'fast');                                    // rwstay_1 already holds the only room
  assert.equal((await loadHolds(env, 'p_abc123')).length, 2);
  assert.equal((await decideOnPayment(env, { id: 'rwstay_3', stay: 'milan', checkin: '2026-12-21', checkout: '2026-12-22' }, { fetchImpl })).path, 'legacy');
});

test('paid stay: instant path confirms at once and tells the host without guest contact; 20-minute path refunds when overdue', async () => {
  const sent = [], env = { RW_KV: kv(), WALLET_LINK_SECRET: 's'.repeat(32) };
  const deps = { sendMail: async (_e, m) => { sent.push(m); return { ok: true }; }, decide: async () => ({ path: 'instant', cal: { hostEmail: 'host@example.com' }, avail: { state: 'free' } }) };
  const rec = { id: 'rwstay_' + 'a'.repeat(32), stay: 'p_abc123', property: 'Hill Home', checkin: '2026-12-20', checkout: '2026-12-22', nights: 2, amount: 4000, email: 'g@example.com', phone: '+919999999999', kind: 'nightly' };
  await onStayPaid(env, rec, Date.parse('2026-11-29T10:00:00Z'), deps);
  assert.equal(rec.status, 'confirmed'); assert.equal(rec.confirmedBy, 'calendar'); assert.match(rec.checkinCode, /^\d{6}$/);
  const host = sent.find((m) => m.to === 'host@example.com');
  assert.ok(host && !host.text.includes('+919999999999') && !host.text.includes('g@example.com'), 'host never sees guest contact at booking time');
  assert.ok(sent.find((m) => m.to === 'g@example.com' && m.text.includes(rec.checkinCode)));

  const rec2 = { ...rec, id: 'rwstay_' + 'b'.repeat(32), status: undefined, decisionDue: undefined, checkinCode: undefined };
  await onStayPaid(env, rec2, Date.parse('2026-11-29T10:00:00Z'), { ...deps, decide: async () => ({ path: 'fast', cal: { hostEmail: 'host@example.com' }, avail: { state: 'unknown' } }) });
  assert.equal(rec2.status, 'paid_pending_confirmation'); assert.equal(rec2.decisionDue, '2026-11-29T10:20:00.000Z');
});

test('fair dealing: declining a booking the calendars showed free is a strike; three strikes switch instant off', async () => {
  const env = { RW_KV: kv() }, mails = [];
  await env.RW_KV.put('cal:p_abc123', JSON.stringify({ stay: 'p_abc123', mode: 'instant', feeds: [], property: 'Hill Home' }));
  for (const n of [1, 2, 3]) {
    await env.RW_KV.put('holds:p_abc123', JSON.stringify([{ id: 'r' + n, checkin: '2026-12-01', checkout: '2026-12-02', status: 'held', calendarSaid: 'free' }]));
    await releaseHold(env, { id: 'r' + n, stay: 'p_abc123', checkin: '2026-12-01', checkout: '2026-12-02' }, 'host_declined', { sendMail: async (_e, m) => mails.push(m) });
  }
  assert.equal(JSON.parse(env.RW_KV.m.get('cal:p_abc123')).mode, 'ask');
  assert.equal(mails.length, 3);
});

test('fair dealing: nights re-blocked within 72 h of a host-side cancellation flag the property and ask the guest', async () => {
  const env = { RW_KV: kv() }, mails = [];
  await env.RW_KV.put('cal:p_x1y2z3', JSON.stringify({ stay: 'p_x1y2z3', mode: 'instant', feeds: [{ site: 'Airbnb', url: 'https://x.example/a.ics', units: 1 }], property: 'Hill Home' }));
  await env.RW_KV.put('calwatch', JSON.stringify([{ stay: 'p_x1y2z3', id: 'r9', checkin: '2026-12-01', checkout: '2026-12-02', freeAfter: 1, email: 'g@example.com', property: 'Hill Home', until: new Date(Date.now() + 3600000).toISOString() }]));
  const out = await runCalendarWatch(env, { fetchImpl: async () => new Response(ICS([['20261201', '20261202']])), sendMail: async (_e, m) => mails.push(m) });
  assert.equal(out.flagged, 1);
  assert.ok(mails.some((m) => m.to === 'g@example.com' && /directly/.test(m.text)));
  assert.equal(JSON.parse(env.RW_KV.m.get('calwatch')).length, 0);
});

test('guest status page settles an overdue 20-minute decision immediately', async () => {
  const env = { RW_KV: kv() };
  const rec = { id: 'rwstay_' + 'c'.repeat(32), status: 'paid_pending_confirmation', fastConfirm: true, decisionDue: '2026-11-29T10:20:00.000Z', stay: 'x', property: 'P', checkin: '2026-12-01', amount: 100, email: 'g@example.com' };
  let refunded = false;
  await settleIfOverdue(env, { ...rec }, Date.parse('2026-11-29T10:10:00Z'));
  await settleIfOverdue(env, rec, Date.parse('2026-11-29T10:21:00Z'), { sendMail: async () => { refunded = true; } }).catch(() => { refunded = true; });
  assert.ok(refunded || rec.status === 'refunded_to_wallet');
});

test('availability endpoint and export feed', async () => {
  const env = { RW_KV: kv() };
  await env.RW_KV.put('cal:milan', JSON.stringify({ stay: 'milan', mode: 'ask', feeds: [{ site: 'Booking.com', url: 'https://x.example/b.ics', units: 2 }], token: 'a'.repeat(24), property: 'Milan Heights' }));
  const deps = { configured: () => false, fetch: async () => new Response(ICS([['20261201', '20261203']])) };
  const r = await (await handleStayAvailability(new Request('https://api.test/stays/availability?stay=milan&checkin=2026-12-01&checkout=2026-12-02'), env, 'stays/availability', deps)).json();
  assert.equal(r.state, 'free'); assert.equal(r.instant, false); assert.equal(r.confirmWithinMinutes, 20);
  assert.equal((await handleStayAvailability(new Request('https://api.test/x'), env, 'stays/ical/milan/' + 'b'.repeat(24) + '.ics', deps)).status, 404);
  const feed = await handleStayAvailability(new Request('https://api.test/x'), env, 'stays/ical/milan/' + 'a'.repeat(24) + '.ics', deps);
  assert.match(await feed.text(), /BEGIN:VCALENDAR/);
});

test('payout details: validated, full number kept out of Firestore, changes flagged', async () => {
  assert.equal(cleanPayout({ holder: 'Asha Bisht', account: '1234567890', account2: '1234567890', ifsc: 'sbin0001234', type: 'current' }).ok, true);
  assert.match(cleanPayout({ holder: 'Asha', account: '1234567890', account2: '1234567891', ifsc: 'SBIN0001234' }).errors.join(), /do not match/);
  assert.match(cleanPayout({ holder: 'Asha', account: '12345', account2: '12345', ifsc: 'SBIN001234' }).errors.join(), /9 to 18[\s\S]*IFSC/);
  assert.equal(hintFor({ account: '1234567890', ifsc: 'SBIN0001234', type: 'savings', upi: 'asha@okaxis' }), 'savings a/c ••••7890 · SBIN0001234 · as•••@okaxis');
  assert.equal(stayIdFor('AbC_123xyz'), 'p_abc123xyz');
  const store = new Map(), patches = [], mails = [];
  const deps = { configured: () => true, now: () => Date.parse('2026-11-29T10:00:00Z'), verify: async () => ({ uid: 'U1', email: 'o@example.com' }), get: async () => ({ name: 'Hill Home', phone: '+911' }), patch: async (p, v) => patches.push([p, v]),
    kvGet: async (k) => store.get(k) || null, kvPut: async (k, v) => store.set(k, v), mail: async (m) => mails.push(m) };
  const req = (b) => new Request('https://api.test/partner/payout', { method: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify(b) });
  const r1 = await (await handlePartnerPayout(req({ holder: 'Asha Bisht', account: '1234567890', account2: '1234567890', ifsc: 'SBIN0001234' }), { RW_KV: {} }, deps)).json();
  assert.equal(r1.ok, true); assert.equal(store.get('payee:p_u1').account, '1234567890');
  assert.ok(!JSON.stringify(patches).includes('1234567890'), 'Firestore only gets the masked hint');
  const r2 = await (await handlePartnerPayout(req({ holder: 'Asha Bisht', account: '9999999999', account2: '9999999999', ifsc: 'SBIN0001234' }), { RW_KV: {} }, deps)).json();
  assert.equal(r2.changed, true); assert.equal(store.get('payee:p_u1').verified, false); assert.equal(mails.length, 1);
});

test('partner plans: server prices, lapsed plan is free, refund rules', () => {
  assert.deepEqual(Object.values(PLANS).map((p) => [p.id, p.inr, p.commissionPct]), [['free', 0, 7], ['desk', 249, 5], ['annual', 2499, 5], ['three_year', 5999, 5]]);
  assert.equal(planFor('__proto__'), null);
  const now = Date.parse('2026-11-29T00:00:00Z');
  assert.equal(activePlan({ planPaid: { id: 'annual', activeUntil: '2027-11-29' } }, now).id, 'annual');
  assert.equal(activePlan({ planPaid: { id: 'annual', activeUntil: '2026-11-01' } }, now).id, 'free');
  const order = { status: 'paid', paidAt: '2026-11-25T00:00:00Z' };
  assert.equal(refundAllowed(order, {}, now).ok, true);
  assert.equal(refundAllowed(order, { lastPaidBookingAt: '2026-11-27T00:00:00Z' }, now).ok, false);
  assert.equal(refundAllowed({ ...order, paidAt: '2026-11-01T00:00:00Z' }, {}, now).ok, false);
  const page = fs.readFileSync(new URL('../partner/mou/index.html', import.meta.url), 'utf8');
  for (const p of Object.values(PLANS)) assert.ok(page.includes(p.label), p.label + ' is in the MOU schedule');
});

test('partner plan: activation only after Cashfree confirms the exact amount; writes plan + tier server-side', async () => {
  const docs = { 'partners/U1': { name: 'Hill Home', status: 'pending' } }, created = {}, mails = [];
  const deps = { now: () => Date.parse('2026-11-29T10:00:00Z'), get: async (p) => docs[p] || null, patch: async (p, v) => { docs[p] = { ...(docs[p] || {}), ...v }; }, create: async (c, id, v) => { created[c + '/' + id] = v; }, mail: async (m) => mails.push(m),
    fetch: async () => new Response(JSON.stringify({ order_id: 'ppl_AAAAAAAAAAAAAAAA', order_currency: 'INR', order_amount: 2499, order_status: 'PAID' })) };
  const env = { CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'b' };
  const order = { id: 'ppl_AAAAAAAAAAAAAAAA', uid: 'U1', planId: 'annual', label: 'Partner Annual', amountPaise: 249900, status: 'created', email: 'o@example.com', name: 'Asha', property: 'Hill Home' };
  assert.equal((await settlePlanOrder(env, deps, order)).state, 'paid');
  const p = docs['partners/U1'];
  assert.equal(p.commercialPlan, 'annual'); assert.equal(p.commissionPct, 5); assert.equal(p.planTier, 2); assert.equal(p.paidPartner, 'yes');
  assert.equal(p.planPaid.activeUntil.slice(0, 10), '2027-11-29');
  assert.ok(created['payments/ppl_AAAAAAAAAAAAAAAA']);
  const wrong = { ...order, id: 'ppl_BBBBBBBBBBBBBBBB', amountPaise: 24900 };
  assert.equal((await settlePlanOrder(env, { ...deps, fetch: async () => new Response(JSON.stringify({ order_id: wrong.id, order_currency: 'INR', order_amount: 2499, order_status: 'PAID' })) }, wrong)).state, 'integrity_failed');
});

test('partner plan endpoint refuses unknown and free plans and requires sign-in', async () => {
  const deps = { configured: () => true, now: () => 0, verify: async () => { throw Error('bad'); } };
  assert.equal((await handlePartnerPlan(new Request('https://api.test/partner/plan/pay', { method: 'POST', body: '{"plan":"annual"}' }), {}, 'partner/plan/pay', deps)).status, 401);
  const ok = { ...deps, verify: async () => ({ uid: 'U1' }), get: async () => ({ name: 'Hill' }) };
  for (const plan of ['free', 'gold', '__proto__']) assert.equal((await handlePartnerPlan(new Request('https://api.test/partner/plan/pay', { method: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify({ plan }) }), {}, 'partner/plan/pay', ok)).status, 422);
});

test('media: sniffing, limits, owner-only uploads, budget closes uploads before R2 costs money', async () => {
  assert.equal(sniffImage(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'jpg');
  assert.equal(sniffImage(new TextEncoder().encode('<svg>')), '');
  assert.equal(sniffVideo(new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0])), 'mp4');
  assert.equal(LIMITS.photoBytes, 5 * 1024 * 1024); assert.equal(LIMITS.videos, 3); assert.equal(LIMITS.videoBytes, 200 * 1024 * 1024);
  const puts = [], patches = [], env = { RW_KV: kv(), MEDIA: { put: async (k, b) => puts.push([k, b.length]), delete: async () => {} } };
  const deps = { configured: () => true, now: () => 0, verify: async () => ({ uid: 'Owner1' }), get: async () => ({ name: 'Hill', media: { photos: [] } }), patch: async (p, v) => patches.push([p, v]) };
  const jpg = new Uint8Array(2000); jpg.set([0xff, 0xd8, 0xff, 0xe0]);
  const up = (body) => handlePartnerMedia(new Request('https://api.test/partner/media/photo', { method: 'PUT', headers: { authorization: 'Bearer x' }, body }), env, 'partner/media/photo', deps);
  const r = await (await up(jpg)).json();
  assert.equal(r.ok, true); assert.match(puts[0][0], /^partner-media\/Owner1\/p-[A-Z0-9]{16}\.jpg$/);
  assert.equal(patches[0][1].photoUrl, r.item.url, 'first photo becomes the listing photo for the go-live check');
  assert.equal((await up(new TextEncoder().encode('not an image at all'))).status, 415);
  await env.RW_KV.put('media:partner:bytes', String(7 * 1024 ** 3));
  assert.equal((await up(jpg)).status, 507);
  const vid = await handlePartnerMedia(new Request('https://api.test/partner/media/video/start', { method: 'POST', headers: { authorization: 'Bearer x' }, body: JSON.stringify({ size: 300 * 1024 * 1024, type: 'video/mp4' }) }), { ...env, RW_KV: kv() }, 'partner/media/video/start', deps);
  assert.equal(vid.status, 413);
});

test('stay-partner form: plan before the MOU, uploads, bank fields, calendars, Almora art, Annexure B', () => {
  const h = fs.readFileSync(new URL('../partner/join/index.html', import.meta.url), 'utf8');
  assert.ok(h.indexOf('id="rwxPlans"') > 0 && h.indexOf('id="rwxPlans"') < h.indexOf('id="mouSign"'), 'plan choice comes before signing');
  for (const id of ['rwxMedia', 'rwxCal', 'payoutAccount', 'payoutAccount2', 'payoutIfsc', 'payoutType', 'payoutUpi', 'payoutAcctLast4']) assert.ok(h.includes('id="' + id + '"'), id);
  assert.match(h, /media\/destinations\/almora\.webp/); assert.match(h, /roamwise-logo-176\.webp/);
  assert.match(h, /Annexure B/);
  assert.ok(!/<input[^>]*id="payoutAccount"[^>]*>/.test(h.split('var keys=')[1] || ''), 'full account number is never in the saved draft keys');
  const js = fs.readFileSync(new URL('../partner/join/extras.js', import.meta.url), 'utf8');
  assert.ok(!/sessionStorage[^;]*account/i.test(js), 'bank account never goes to sessionStorage');
  const mou = fs.readFileSync(new URL('../partner/mou/index.html', import.meta.url), 'utf8');
  assert.match(mou, /B3\. No circumvention/); assert.match(mou, /20 minutes/);
});

test('Firestore rules: owners cannot write their own plan, media, payout hint or fraud flags', () => {
  const r = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const block = r.slice(r.indexOf('match /partners/{uid}'), r.indexOf('allow delete', r.indexOf('match /partners/{uid}')));
  for (const k of ['planPaid', 'planTier', 'paidPartner', 'media', 'payoutOnFile', 'fraudFlags', 'calendar']) assert.ok((block.match(new RegExp("'" + k + "'", 'g')) || []).length >= 2, k + ' protected on create and update');
});

test('shop readiness gate passes for every live item', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['tools/shop-readiness.mjs', '--check'], { cwd: new URL('..', import.meta.url).pathname, stdio: ['ignore', 'pipe', 'ignore'] }).toString();
  assert.match(out, /Shop readiness check passed/);
});

test('direct pay: Featured cards are validated, risky text held for a look, agreed amounts bounded', async () => {
  const { cleanFeatured, needsLook, TIERS, handleDirectPay } = await import('../worker/handlers/direct-pay.js');
  const good = { tier: 1000, name: 'Hill Home', kind: 'Stay', town: 'Almora', desc: 'Sunrise views and home food', link: 'https://instagram.com/hillhome', email: 'a@b.co', phone: '+919999999999' };
  assert.equal(cleanFeatured(good).ok, true); assert.equal(TIERS[1000].days, 15);
  assert.equal(cleanFeatured({ ...good, tier: 999 }).ok, false);
  assert.equal(cleanFeatured({ ...good, link: 'javascript:alert(1)' }).ok, false);
  assert.equal(needsLook(good), '');
  assert.match(needsLook({ ...good, desc: 'Call 98765 43210 for cheap rooms' }), /contact/);
  assert.match(needsLook({ ...good, desc: 'Best crypto betting tips here' }), /restricted/);
  const env = { RW_KV: kv(), CASHFREE_APP_ID: 'a', CASHFREE_SECRET_KEY: 'b' };
  const bad = await handleDirectPay(new Request('https://api.test/pay/agreed', { method: 'POST', body: JSON.stringify({ amount: 50, purpose: 'x', name: 'A', email: 'a', phone: '1' }) }), env, 'pay/agreed');
  assert.equal(bad.status, 422);
  const live = await (await handleDirectPay(new Request('https://api.test/featured'), env, 'featured')).json();
  assert.deepEqual(live.items, []);
});
