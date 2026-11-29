import test from 'node:test';
import assert from 'node:assert/strict';
import { band, km, findAlternates, indexStay, runStayEscalations, offerRescue, performSwitch, handleStayRescue, STEPS } from '../worker/handlers/stay-rescue.js';
import { sendWhatsAppTemplate } from '../worker/lib/whatsapp.js';

function kv() {
  const m = new Map();
  return { m, async get(k, t) { const v = m.has(k) ? m.get(k) : null; return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, async put(k, v) { m.set(k, typeof v === 'string' ? v : JSON.stringify(v)); }, async delete(k) { m.delete(k); }, async list({ prefix }) { return { keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }; } };
}
const ICS_EMPTY = 'BEGIN:VCALENDAR\r\nEND:VCALENDAR';
const ICS_BUSY = 'BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nDTSTART;VALUE=DATE:20261219\r\nDTEND;VALUE=DATE:20261225\r\nEND:VEVENT\r\nEND:VCALENDAR';
const fetchImpl = async (u) => new Response(String(u).includes('busy') ? ICS_BUSY : ICS_EMPTY);

test('price band: cheaper → wallet back, up to 10% → RoamWise pays, above → guest tops up the rest', () => {
  assert.deepEqual(band(5000, 4400), { kind: 'cheaper', guestPays: 0, roamwiseCovers: 0, refundToWallet: 600 });
  assert.deepEqual(band(5000, 5400), { kind: 'covered', guestPays: 0, roamwiseCovers: 400, refundToWallet: 0 });
  assert.deepEqual(band(5000, 5500), { kind: 'covered', guestPays: 0, roamwiseCovers: 500, refundToWallet: 0 });
  assert.deepEqual(band(5000, 6200), { kind: 'topup', guestPays: 700, roamwiseCovers: 500, refundToWallet: 0 });
  assert.ok(Math.abs(km({ lat: 29.5971, lng: 79.6591 }, { lat: 29.6436, lng: 79.4322 }) - 22.5) < 2, 'Almora to Kausani-ish distance');
  assert.deepEqual(STEPS.map((s) => s.at), [5, 10, 20]);
});

async function world() {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's'.repeat(32) };
  const cal = (stay, url, mode = 'instant') => env.RW_KV.put('cal:' + stay, JSON.stringify({ stay, mode, feeds: [{ site: 'Airbnb', url, units: 1 }], token: 't'.repeat(24), property: stay, hostEmail: stay + '@host.test', hostPhone: '+919800000000' }));
  await cal('orig', 'https://x.test/orig.ics', 'ask');
  await cal('near_cheap', 'https://x.test/a.ics'); await cal('near_dear', 'https://x.test/b.ics'); await cal('near_full', 'https://x.test/busy.ics'); await cal('far', 'https://x.test/c.ics'); await cal('ask_only', 'https://x.test/d.ics', 'ask');
  await indexStay(env, { stay: 'orig', property: 'Hill Home', town: 'Almora', lat: 29.5971, lng: 79.6591, nightly: 2500, rooms: 2 });
  await indexStay(env, { stay: 'near_cheap', property: 'Pine Cottage', town: 'Almora', lat: 29.60, lng: 79.66, nightly: 2300, rooms: 1 });
  await indexStay(env, { stay: 'near_dear', property: 'Ridge Villa', town: 'Almora', lat: 29.61, lng: 79.67, nightly: 3100, rooms: 1 });
  await indexStay(env, { stay: 'near_full', property: 'Full House', town: 'Almora', lat: 29.60, lng: 79.65, nightly: 2400, rooms: 1 });
  await indexStay(env, { stay: 'far', property: 'Nainital Inn', town: 'Nainital', lat: 29.39, lng: 79.45, nightly: 2400, rooms: 1 });
  await indexStay(env, { stay: 'ask_only', property: 'Slow Reply', town: 'Almora', lat: 29.598, lng: 79.66, nightly: 2400, rooms: 1 });
  const rec = { id: 'rwstay_' + 'd'.repeat(32), stay: 'orig', property: 'Hill Home', checkin: '2026-12-20', checkout: '2026-12-22', nights: 2, rooms: 1, total: 5000, amount: 5000, email: 'g@example.com', phone: '+919811111111', status: 'paid_pending_confirmation', fastConfirm: true, hostLinks: { confirm: 'C', decline: 'D' }, founderLinks: { fconfirm: 'F' } };
  await env.RW_KV.put('stayorder:' + rec.id, JSON.stringify(rec));
  return { env, rec };
}

test('alternates: only nearby, free and self-confirming stays, cheapest-to-guest first', async () => {
  const { env, rec } = await world();
  const alts = await findAlternates(env, rec, { fetchImpl });
  assert.deepEqual(alts.map((a) => a.stay), ['near_cheap', 'near_dear']);
  assert.equal(alts[0].refundToWallet, 400);
  assert.equal(alts[1].total, 6200); assert.equal(alts[1].roamwiseCovers, 500); assert.equal(alts[1].guestPays, 700);
});

test('escalation: reminder at 5, call at 10, nearby stays at 20 instead of a refund; refund only when the rescue window ends', async () => {
  const { env, rec } = await world();
  const mails = [], was = [], paidAt = Date.parse('2026-11-29T10:00:00Z');
  await env.RW_KV.put('stayesc', JSON.stringify([{ id: rec.id, paidAt, done: [] }]));
  const deps = { sendMail: async (_e, m) => mails.push(m), whatsapp: async (_e, to, name) => was.push(name), fetchImpl, refund: async (e, r) => { r.status = 'refunded_to_wallet'; await e.RW_KV.put('stayorder:' + r.id, JSON.stringify(r)); } };
  await runStayEscalations(env, paidAt + 6 * 60000, deps);
  assert.ok(mails.some((m) => /Reminder/.test(m.subject))); assert.deepEqual(was, ['host_confirm_reminder']);
  await runStayEscalations(env, paidAt + 11 * 60000, deps);
  assert.ok(mails.some((m) => /Call now/.test(m.subject) && /tel:\+919800000000/.test(m.text)));
  await runStayEscalations(env, paidAt + 21 * 60000, deps);
  const r = JSON.parse(env.RW_KV.m.get('stayorder:' + rec.id));
  assert.equal(r.status, 'rescue_offered'); assert.equal(r.rescueOptions.length, 2);
  const g = mails.find((m) => m.to === 'g@example.com');
  assert.match(g.text, /Pine Cottage/); assert.match(g.text, /RoamWise pays ₹500 and you pay ₹700/); assert.match(g.text, /money back/);
  await runStayEscalations(env, paidAt + 3 * 3600000, deps);
  assert.equal(JSON.parse(env.RW_KV.m.get('stayorder:' + rec.id)).status, 'refunded_to_wallet');
});

test('switch: free move to a cheaper stay confirms instantly, returns the difference, and refuses a stay that just filled', async () => {
  const { env, rec } = await world();
  const mails = [];
  await offerRescue(env, rec, Date.parse('2026-11-29T10:21:00Z'), { sendMail: async (_e, m) => mails.push(m), fetchImpl, whatsapp: async () => ({}) });
  const r = JSON.parse(env.RW_KV.m.get('stayorder:' + rec.id));
  const s = await performSwitch(env, r, 'near_cheap', 0, { sendMail: async (_e, m) => mails.push(m), fetchImpl });
  assert.equal(s.ok, true);
  const after = JSON.parse(env.RW_KV.m.get('stayorder:' + rec.id));
  assert.equal(after.status, 'confirmed'); assert.equal(after.stay, 'near_cheap'); assert.equal(after.movedFrom.stay, 'orig'); assert.equal(after.confirmedBy, 'rescue');
  assert.ok(JSON.parse(env.RW_KV.m.get('holds:near_cheap')).some((h) => h.id === rec.id && h.status === 'confirmed'));
  assert.ok(mails.some((m) => m.to === 'near_cheap@host.test'));
  const dear = await performSwitch(env, { ...r }, 'near_dear', 0, { fetchImpl });
  assert.equal(dear.ok, false, 'a top-up option needs its payment first');
});

test('guest links are signed; a forged link does nothing', async () => {
  const { env, rec } = await world();
  const res = await handleStayRescue(new Request('https://api.test/stays/rescue?o=' + rec.id + '&a=refund&t=forged'), env);
  assert.match(await res.text(), /Link not valid/);
});

test('WhatsApp stays off unless switched on, and normalises Indian numbers', async () => {
  assert.equal((await sendWhatsAppTemplate({}, '9876543210', 'x')).reason, 'off');
  let body;
  const r = await sendWhatsAppTemplate({ WHATSAPP_TEMPLATES_ENABLED: 'true', WHATSAPP_TOKEN: 't', WHATSAPP_PHONE_NUMBER_ID: '1' }, '98765 43210', 'host_confirm_request', ['Hill', 'Dec 20', '20'], 'https://l', async (_u, o) => { body = JSON.parse(o.body); return new Response('{}'); });
  assert.equal(r.sent, true); assert.equal(body.to, '919876543210'); assert.equal(body.template.components[0].parameters.length, 4);
});
