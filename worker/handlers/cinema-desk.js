/* The film support desk at /admin/cinema/ : codes for people who paid another way, group codes, and help for one buyer.
 * Made by createCinemaHandler (handlers/cinema.js), which lends it storage, sign-in checks and email. Admins only (admins/<uid>).
 *   GET|POST /cinema/admin/pass     recent codes; make one (a payment reference works once), make a group code, or {act:'stop',code}
 *   GET      /cinema/admin/find?q=  an email, phone, order number, code, or "attention"
 *   POST     /cinema/admin/order    {id,act}: refund | cancel | again (a fresh 48 hours) | switch (a code for another account) | resend | ok
 * Firestore: cinemaPasses, cinemaPassRefs/<reference>. A refund goes back the way the buyer paid, through Cashfree, and its id makes a second one impossible. */
import { cfBase, cfHeaders, cfRefund } from '../lib/cashfree-pg.js';
import { CINEMA_ORDER_RE, PASS_RE, TITLE, buyerPhone, filmTime, packById, passCode } from '../lib/cinema-core.js';
import { normalisePhone } from '../lib/music-core.js';

const ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789', DAY = 86400000;
export const METHODS = Object.freeze({ upi: 'UPI', cash: 'Cash', bank: 'Bank transfer', paypal: 'PayPal or card abroad', free: 'Free guest' });
export function createDesk({ deps, isAdmin, body, fail, json, clean, opens, readiness, mailOnce, later }) {
  const get = (env, ctx, p) => deps.getDoc(env, ctx.t, ctx.p, p), set = (env, ctx, p, v) => deps.updateDoc(env, ctx.t, ctx.p, p, v);
  const where = (env, ctx, c, f, v, n) => deps.queryEqualsString(env, ctx.t, ctx.p, c, f, v, n);
  const no = () => fail(403, 'forbidden', 'Founder or admin sign-in needed.');
  const newCode = () => 'LM' + Array.from(deps.randomBytes(10), (x) => ABC[x % ABC.length]).join('');

  /* How much of an order Cashfree has sent back, or is sending back. Null when it cannot be read. */
  async function returned(env, id) {
    try {
      const r = await deps.fetchImpl(cfBase(env) + '/pg/orders/' + encodeURIComponent(id) + '/refunds', { headers: cfHeaders(env) }), d = await r.json();
      return r.ok && Array.isArray(d) ? d.filter((x) => ['SUCCESS', 'PENDING', 'ONHOLD'].includes(x.refund_status)).reduce((n, x) => n + Math.round(Number(x.refund_amount) * 100), 0) : null;
    } catch (_) { return null; }
  }
  /* Ends a ticket, and with it any code that came from it and whoever used that code. */
  async function close(env, ctx, o, status, by) {
    const at = new Date(deps.now()).toISOString();
    for (const code of [o.giftCode, o.movedCode].filter(Boolean)) {
      await set(env, ctx, 'cinemaPasses/' + code, { active: false });
      for (const u of await where(env, ctx, 'cinemaOrders', 'passCode', code, 20)) if (u.status === 'paid') await close(env, ctx, u, 'cancelled', by);
    }
    if (o.seat) await deps.deleteDocument(env, ctx.t, ctx.p, 'cinemaPassSeats/' + o.seat).catch(() => {});
    await set(env, ctx, 'cinemaOrders/' + o.orderId, { status, attention: '', closedAt: at, closedBy: by, updatedAt: at });
  }
  /* Cashfree says a refund went out (also one made in its own dashboard): close the ticket when all the money is back. */
  async function refundNotice(env, ctx, id) {
    const o = await get(env, ctx, 'cinemaOrders/' + id); if (!o || !['paid', 'moved'].includes(o.status) || !(o.totalPaise > 0)) return 'ignored';
    const back = await returned(env, o.cashfreeOrderId || id); if (back == null) return 'unverified';
    if (back < o.totalPaise) return 'part';
    await close(env, ctx, o, 'refunded', 'cashfree'); return 'refunded';
  }

  async function passes(request, env, ctx, who) {
    if (!(await isAdmin(env, ctx, who))) return no();
    const now = deps.now(), at = new Date(now).toISOString();
    if (request.method === 'GET') {
      const list = (await where(env, ctx, 'cinemaPasses', 'kind', 'code', 300)).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 100);
      return json({ codes: list.map(showPass) });
    }
    const b = await body(request);
    if (b.act === 'stop') {
      const code = passCode(b.code); if (!code || !(await get(env, ctx, 'cinemaPasses/' + code))) return fail(404, 'not_found', 'We do not know this code.');
      await set(env, ctx, 'cinemaPasses/' + code, { active: false, changedBy: who.email, changedAt: at }); return json({ ok: true });
    }
    const pack = packById(b.pack), group = b.group === true, n = group ? 1 : Math.floor(Number(b.count)), max = group ? Math.floor(Number(b.max)) : 1, days = Math.floor(Number(b.days)), label = clean(b.label, 60);
    if (!pack || pack.limited || !(n >= 1 && n <= 50) || !(days >= 1 && days <= 180) || label.length < 2) return fail(422, 'invalid', 'Choose a pack, 1 to 50 codes, 1 to 180 days, and write who they are for.');
    if (group && (b.pack !== 'film' || !(max >= 2 && max <= 5000))) return fail(422, 'invalid', 'A group code gives the film only, to 2 to 5,000 people.');
    const own = group && b.code ? passCode(b.code) : ''; if (group && b.code && own.length < 8) return fail(422, 'invalid', 'Your own code needs 8 to 16 letters and digits, so nobody can guess it.');
    const method = b.method == null ? '' : String(b.method), paise = Math.round(Number(b.rupees || 0) * 100), ref = clean(b.ref, 60).toUpperCase().replace(/[^A-Z0-9]/g, ''), phone = b.phone ? buyerPhone(b.phone, normalisePhone) : '';
    if (method && !Object.prototype.hasOwnProperty.call(METHODS, method)) return fail(422, 'invalid', 'Choose how they paid.');
    if (phone === null) return fail(422, 'invalid', 'That phone number does not look right. Leave it empty if you do not have it.');
    if (method && method !== 'free' && !(paise >= 100 && paise <= 50000000)) return fail(422, 'invalid', 'Write the amount that reached you, in rupees.');
    if (['upi', 'bank', 'paypal'].includes(method) && ref.length < 6) return fail(422, 'ref_needed', 'Write the payment reference (UTR) from your own bank or UPI app, not from their screenshot.');
    if (method && ref) {
      /* One payment, one set of codes: the same screenshot sent twice stops here. */
      if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPassRefs', ref, { label, at, by: who.email }))) { const old = await get(env, ctx, 'cinemaPassRefs/' + ref) || {}; return fail(409, 'ref_used', 'This payment reference was already used for ' + (old.label || 'another code') + '. No code was made.'); }
    }
    const codes = [], doc = { active: true, kind: 'code', pack: b.pack, max, used: 0, label, phone: phone || '', method, paise: method && method !== 'free' ? paise : 0, ref, expiresAt: new Date(now + days * DAY).toISOString(), createdBy: who.email, createdAt: at };
    for (let i = 0; i < n * 3 && codes.length < n; i++) {
      const code = own || newCode();
      /* The money is written on the first code only, so the totals add up. */
      if (PASS_RE.test(code) && await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPasses', code, { ...doc, code, ...(codes.length ? { paise: 0 } : {}) })) codes.push(code); else if (own) break;
    }
    if (!codes.length) { if (method && ref) await deps.deleteDocument(env, ctx.t, ctx.p, 'cinemaPassRefs/' + ref).catch(() => {}); return fail(409, 'taken', own ? 'That code already exists. Choose another.' : 'Please try again.'); }
    const have = await readiness(env), late = pack.assets.filter((a) => a !== TITLE.id && !have[a]);
    return json({ ok: true, codes, expiresAt: doc.expiresAt, opensAt: new Date(await opens(env, ctx)).toISOString(), ...(late.length ? { warning: 'Part of this ticket is not uploaded yet, so they cannot open it until it is.' } : {}) });
  }
  const showPass = (p) => ({ code: p.code, kind: p.kind || 'code', pack: p.pack, label: p.label, max: p.max, used: p.used || 0, usedBy: p.usedBy || '', active: p.active === true && Date.parse(p.expiresAt) > deps.now(), phone: p.phone || '', method: p.method || '', paise: p.paise || 0, ref: p.ref || '', expiresAt: p.expiresAt, createdAt: p.createdAt });

  async function find(request, env, ctx, who) {
    if (!(await isAdmin(env, ctx, who))) return no();
    const q = clean(new URL(request.url).searchParams.get('q'), 160), at = await opens(env, ctx), orders = new Map(), codes = new Map(), up = q.toUpperCase();
    const take = (l) => l.forEach((o) => o && o.orderId && orders.set(o.orderId, o)), keep = (l) => l.forEach((p) => p && p.code && codes.set(p.code, p));
    if (q.length < 4) return fail(422, 'too_short', 'Type an email, a phone number, an order number or a code.');
    if (q === 'attention') for (const v of ['paid_twice', 'amount']) take(await where(env, ctx, 'cinemaOrders', 'attention', v, 50));
    else if (q.includes('@')) for (const v of new Set([q, q.toLowerCase()])) take(await where(env, ctx, 'cinemaOrders', 'email', v, 50));
    else if (CINEMA_ORDER_RE.test(up)) take([await get(env, ctx, 'cinemaOrders/' + up)]);
    else {
      const phone = buyerPhone(q, normalisePhone), code = passCode(q);
      if (phone) { take(await where(env, ctx, 'cinemaOrders', 'phone', phone, 50)); keep(await where(env, ctx, 'cinemaPasses', 'phone', phone, 50)); }
      if (code) { const p = await get(env, ctx, 'cinemaPasses/' + code); if (p) keep([{ ...p, code }]); take(await where(env, ctx, 'cinemaOrders', 'passCode', code, 50)); }
      if (!phone && code) keep(await where(env, ctx, 'cinemaPasses', 'ref', code, 20));
    }
    return json({ opensAt: new Date(at).toISOString(), codes: [...codes.values()].map(showPass), orders: [...orders.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))).slice(0, 50).map((o) => {
      const t = o.status === 'paid' && !o.gift ? filmTime(o, at) : null;
      return { id: o.orderId, name: o.name, email: o.email, phone: o.phone || '', label: o.label, pack: o.pack, paise: o.totalPaise, status: o.status, at: o.paidAt || o.createdAt, startedAt: o.startedAt || '', until: t ? new Date(t.end).toISOString() : '', passCode: o.passCode || '', gift: !!o.gift, giftCode: o.giftCode || '', movedCode: o.movedCode || '', attention: o.attention || '' };
    }) });
  }

  async function act(request, env, ctx, who) {
    if (!(await isAdmin(env, ctx, who))) return no();
    const b = await body(request), id = String(b.id || ''), o = CINEMA_ORDER_RE.test(id) ? await get(env, ctx, 'cinemaOrders/' + id) : null, now = deps.now(), at = new Date(now).toISOString();
    if (!o) return fail(404, 'not_found', 'We do not know this order.');
    if (b.act === 'ok') { await set(env, ctx, 'cinemaOrders/' + id, { attention: '' }); return json({ ok: true, message: 'Marked as done.' }); }
    if (b.act === 'refund') {
      if (!['paid', 'moved'].includes(o.status) || !(o.totalPaise > 0)) return fail(409, 'no_refund', 'This order has no online payment to send back. If they paid you directly, send the money back the same way, then press Cancel ticket.');
      const cf = o.cashfreeOrderId || id, back = await returned(env, cf);
      if (back == null) return fail(502, 'unverified', 'Cashfree did not answer. Nothing was sent. Please try again.');
      if (back > 0 && back < o.totalPaise) return fail(409, 'part_refunded', 'Part of this payment was already sent back. Finish it in the Cashfree dashboard.');
      if (!back) { const r = await cfRefund(env, { orderId: cf, amount: o.totalPaise / 100, refundId: 'RF' + id.replace('-', ''), note: 'Lauh-Mukut ticket ' + id }, deps.fetchImpl); if (!r.ok) return fail(502, 'refund_failed', 'Cashfree did not accept the refund: ' + clean(r.error, 160) + '. The ticket still works.'); }
      await close(env, ctx, o, 'refunded', who.email); await later(env, mailOnce(env, ctx, o, 'refund'));
      return json({ ok: true, message: 'Refund of Rs ' + o.totalPaise / 100 + ' sent. The ticket is closed and they get an email.' });
    }
    if (o.status !== 'paid') return fail(409, 'not_paid', 'This order is not an open ticket.');
    if (b.act === 'cancel') { if (o.totalPaise > 0) return fail(409, 'use_refund', 'They paid online. Use Refund, so the money goes back too.'); await close(env, ctx, o, 'cancelled', who.email); return json({ ok: true, message: 'Ticket cancelled.' }); }
    if (b.act === 'resend') { const s = await mailOnce(env, ctx, o, 'thanks', 1); return s === 'sent' ? json({ ok: true, message: 'Email sent to ' + o.email + '.' }) : fail(502, 'mail', 'The email did not go out. It will be tried again.'); }
    if (o.gift) return fail(409, 'gift', 'This is a gift. Send them the gift code again.');
    if (b.act === 'again') { await set(env, ctx, 'cinemaOrders/' + id, { startedAt: '', freshAt: at, updatedAt: at, freshBy: who.email }); return json({ ok: true, message: 'Done. They have a fresh 48 hours from their next Play.' }); }
    if (b.act === 'switch') {
      const code = newCode();
      if (!(await deps.createDocIfAbsent(env, ctx.t, ctx.p, 'cinemaPasses', code, { active: true, kind: 'moved', code, pack: o.pack, max: 1, used: 0, label: clean('Moved from ' + o.email, 60), phone: o.phone || '', fromOrder: id, expiresAt: new Date(now + 60 * DAY).toISOString(), createdBy: who.email, createdAt: at }))) return fail(503, 'not_saved', 'Please try again.');
      await set(env, ctx, 'cinemaOrders/' + id, { status: 'moved', movedCode: code, updatedAt: at });
      return json({ ok: true, code, message: 'The old account no longer has the ticket. Send this code for the other account.' });
    }
    return fail(422, 'invalid', 'Choose what to do.');
  }
  return { passes, find, act, refundNotice };
}
