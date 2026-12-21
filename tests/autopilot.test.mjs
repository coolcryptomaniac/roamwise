import test from 'node:test';
import assert from 'node:assert/strict';
import { internPlan, monthlyPnl, pnlText, complianceItems, complianceDue, gstWatch, digest, digestDue, streamOf, mergeConfig, DEFAULT_CONFIG, applicationComplete } from '../worker/lib/autopilot-core.mjs';
import { handleAutopilot, runAutopilot, certLink } from '../worker/handlers/autopilot.js';

const cfg = DEFAULT_CONFIG.interns, auto = { ...cfg, autoOffer: true };
const app = (id, extra = {}) => ({ id, name: 'Asha ' + id, email: id + '@x.in', phone: '9876543210', college: 'BIAS', note: 'x'.repeat(80), status: 'applied', created_at: '2026-12-01 10:00:00', ...extra });

test('complete applications get offers within capacity, oldest first; the rest waitlist', () => {
  const members = [app('b', { created_at: '2026-12-02' }), app('a', { created_at: '2026-12-01' }), ...Array.from({ length: 7 }, (_, i) => ({ id: 'act' + i, status: 'active', start_date: '2026-12-01', end_date: '2027-02-01' }))];
  const lastLog = Object.fromEntries(Array.from({ length: 7 }, (_, i) => ['act' + i, '2026-12-17']));
  const acts = internPlan(members, { today: '2026-12-18', lastLog, cfg: auto });
  assert.deepEqual(acts.filter((a) => a.kind === 'offer').map((a) => a.id), ['a']);
  assert.equal(acts.find((a) => a.kind === 'offer').start, '2026-12-21');
  assert.equal(acts.find((a) => a.kind === 'offer').end, '2027-02-21');
  assert.deepEqual(acts.filter((a) => a.kind === 'waitlist').map((a) => a.id), ['b']);
});

test('incomplete applications are asked for details, and only once a week', () => {
  const m = [app('c', { note: 'hi' })];
  assert.equal(applicationComplete(m[0], cfg), false);
  assert.equal(internPlan(m, { today: '2026-12-18', cfg })[0].kind, 'ask_details');
  assert.equal(internPlan(m, { today: '2026-12-18', nudged: { 'incomplete:c': '2026-12-15' }, cfg }).length, 0);
});

test('by default the founder decides: complete applications are shortlisted, nothing is sent to the applicant', () => {
  assert.equal(cfg.autoOffer, false);
  const acts = internPlan([app('d'), app('e', { note: 'hi' })], { today: '2026-12-18', cfg });
  assert.deepEqual(acts.map((a) => a.kind + ':' + a.id), ['shortlist:d', 'ask_details:e']);
  assert.equal(acts[0].email, undefined, 'a shortlist entry carries no address to mail');
});

test('offers get a reminder two days before they lapse, once', () => {
  const m = [{ id: 'o', status: 'offered', email: 'o@x.in', name: 'O', updated_at: '2026-12-13 09:00:00' }];
  const r = internPlan(m, { today: '2026-12-18', cfg });
  assert.equal(r[0].kind, 'offer_reminder'); assert.equal(r[0].daysLeft, 2);
  assert.equal(internPlan(m, { today: '2026-12-19', nudged: { 'offer:o': '2026-12-18' }, cfg }).length, 0);
  assert.equal(internPlan(m, { today: '2026-12-20', nudged: { 'offer:o': '2026-12-18' }, cfg })[0].kind, 'offer_lapsed');
  assert.equal(internPlan(m, { today: '2026-12-16', cfg }).length, 0);
});

test('exit: a week of notice, the feedback link on the last day (once), alumni the day after', () => {
  const active = [{ id: 'x', status: 'active', email: 'x@x.in', name: 'X', start_date: '2026-10-01', end_date: '2026-12-25' }];
  assert.equal(internPlan(active, { today: '2026-12-17', lastLog: { x: '2026-12-16' }, cfg }).length, 0);
  assert.deepEqual(internPlan(active, { today: '2026-12-18', lastLog: { x: '2026-12-17' }, cfg }).map((a) => a.kind + ':' + a.lastDay), ['start_exit:2026-12-25']);
  const exiting = [{ id: 'x', status: 'exiting', email: 'x@x.in', name: 'X', kind: 'intern', start_date: '2026-10-01', last_day: '2026-12-25' }];
  assert.equal(internPlan(exiting, { today: '2026-12-24', cfg }).length, 0);
  assert.deepEqual(internPlan(exiting, { today: '2026-12-25', cfg }).map((a) => a.kind), ['exit_feedback']);
  assert.deepEqual(internPlan(exiting, { today: '2026-12-26', nudged: { 'exitfb:x': '2026-12-25' }, cfg }).map((a) => a.kind), ['alumni']);
  assert.deepEqual(internPlan(exiting, { today: '2026-12-26', cfg }).map((a) => a.kind), ['exit_feedback', 'alumni'], 'a missed link is still sent');
});

test('the same item is not emailed every day: new or changed, daily-flagged, else weekly', () => {
  const sec = (over = {}) => [{ title: 'Setup', items: ['Set your business type'], ...over }];
  const d1 = digestDue(sec(), {}, '2026-12-18');
  assert.equal(d1.due.length, 1);
  assert.equal(digestDue(sec(), d1.mailed, '2026-12-19').due.length, 0);
  assert.equal(digestDue(sec(), d1.mailed, '2026-12-25').due.length, 1, 'weekly');
  assert.equal(digestDue(sec({ items: ['Something new'] }), d1.mailed, '2026-12-19').due.length, 1, 'changed');
  assert.equal(digestDue(sec({ daily: true }), d1.mailed, '2026-12-19').due.length, 1, 'daily');
  /* a stable sig keeps "In 6 days" / "In 5 days" wording from counting as a change */
  const c1 = digestDue([{ title: 'Compliance', sig: 'tds:1', items: ['In 6 day(s) ...'] }], {}, '2026-12-18');
  assert.equal(digestDue([{ title: 'Compliance', sig: 'tds:1', items: ['In 5 day(s) ...'] }], c1.mailed, '2026-12-19').due.length, 0);
});

test('lifecycle: lapsed offer, onboarding nudge, silent log, exit on end date, alumni after last day', () => {
  const members = [
    { id: 'o', status: 'offered', email: 'o@x.in', updated_at: '2026-12-10 09:00:00' },
    { id: 'n', status: 'onboarding', email: 'n@x.in', updated_at: '2026-12-10', offer_accepted_at: 'x' },
    { id: 's', status: 'active', email: 's@x.in', start_date: '2026-12-01', end_date: '2027-01-31' },
    { id: 'e', status: 'active', email: 'e@x.in', start_date: '2026-10-01', end_date: '2026-12-18' },
    { id: 'l', status: 'exiting', email: 'l@x.in', start_date: '2026-10-01', last_day: '2026-12-17' },
  ];
  const acts = internPlan(members, { today: '2026-12-18', lastLog: { s: '2026-12-12' }, cfg });
  const k = Object.fromEntries(acts.map((a) => [a.id, a]));
  assert.equal(k.o.kind, 'offer_lapsed');
  assert.equal(k.n.kind, 'onboarding_nudge'); assert.deepEqual(k.n.missing, ['accept the NDA', 'accept the team policy', 'add your UPI ID']);
  assert.equal(k.s.kind, 'log_nudge');
  assert.equal(k.e.kind, 'start_exit');
  assert.equal(k.l.kind, 'alumni');
});

test('weekend days do not count as missed logs', () => {
  // last log Friday 11 Dec, today Monday 14 Dec: one working day missed
  assert.equal(internPlan([{ id: 's', status: 'active', start_date: '2026-12-01' }], { today: '2026-12-14', lastLog: { s: '2026-12-11' }, cfg }).length, 0);
});

test('stipend dues on the 1st, once per member and month, never for the unpaid or before start', () => {
  const members = [{ id: 'p', status: 'active', stipend_monthly: 5000, upi: 'p@upi', start_date: '2026-11-01' },
    { id: 'q', status: 'active', stipend_monthly: null, start_date: '2026-11-01' },
    { id: 'r', status: 'active', stipend_monthly: 3000, start_date: '2026-12-01' },
    { id: 't', status: 'alumni', stipend_monthly: 3000, start_date: '2026-09-01', last_day: '2026-11-20' }];
  const lastLog = { p: '2026-11-30', q: '2026-11-30', r: '2026-11-30' };
  const acts = internPlan(members, { today: '2026-12-01', lastLog, cfg }).filter((a) => a.kind === 'stipend_due');
  assert.deepEqual(acts.map((a) => a.id + ':' + a.period + ':' + a.amount), ['p:2026-11:5000', 't:2026-11:3000']);
  assert.equal(internPlan(members, { today: '2026-12-01', lastLog, dues: new Set(['p|2026-11', 't|2026-11']), cfg }).filter((a) => a.kind === 'stipend_due').length, 0);
});

test('payment streams', () => {
  assert.equal(streamOf({ id: 'stay_1' }), 'stays');
  assert.equal(streamOf({ planId: 'pro_monthly' }), 'pro');
  assert.equal(streamOf({ kind: 'digital_bhakti' }), 'bhakti');
  assert.equal(streamOf({ id: 'onb_abc' }), 'partner_plans');
  assert.equal(streamOf({ planId: 'featured_7d' }), 'featured');
  assert.equal(streamOf({ planId: 'mystery' }), 'other');
});

test('monthly P&L adds stays, shop and payments, subtracts costs, and names missing sources', () => {
  const p = monthlyPnl({ month: '2026-11',
    stays: [{ amountINR: 11800, tax: { lines: [{ tax: 1800 }] }, partnerShare: 7000 }],
    shop: { revenue: 1050, gst: 50, fee: 20, cost: 600, estimated: true },
    payments: [{ id: 'stay_x', amountINR: 999 }, { planId: 'pro_monthly', amountINR: 199 }],
    refunds: 99, payouts: { creators: 500 }, team: 3000, costs: [{ name: 'Hosting', monthly: 400 }], bank: { in: 20000, out: 8000 } });
  assert.equal(p.revenue, 10000 + 1000 + 199 - 99);
  assert.equal(p.costOfSales, 7000 + 620 + 500);
  assert.equal(p.grossProfit, p.revenue - p.costOfSales);
  assert.equal(p.operating, 3400);
  assert.equal(p.netProfit, p.grossProfit - 3400);
  assert.equal(p.gstCollected, 1850);
  assert.deepEqual(p.missing, []);
  assert.equal(p.cash.net, 12000);
  assert.match(pnlText(p), /NET LOSS|NET PROFIT/);
  const empty = monthlyPnl({ month: '2026-11' });
  assert.deepEqual(empty.missing, ['stays', 'shop', 'payments', 'team', 'running costs']);
  assert.equal(empty.netProfit, 0);
});

test('GST is set aside on own fees only once registered', () => {
  const pay = [{ planId: 'pro_yearly', amountINR: 1180 }];
  assert.equal(monthlyPnl({ month: '2026-11', payments: pay }).revenue, 1180);
  assert.equal(monthlyPnl({ month: '2026-11', payments: pay, gstRegistered: true }).revenue, 1000);
});

test('compliance calendar follows the config', () => {
  const base = { ...DEFAULT_CONFIG.compliance };
  const plain = complianceItems(2026, base);
  assert.ok(plain.some((i) => i.id === 'itr:2027-07-31'));
  assert.ok(plain.some((i) => i.id === 'tdspay:2027-04-30'), 'March TDS is due 30 April');
  assert.ok(plain.some((i) => i.id === 'tdspay:2027-01-07'));
  assert.ok(!plain.some((i) => i.id.startsWith('gstr')));
  const gst = complianceItems(2026, { ...base, gstRegistered: true, entity: 'pvt_ltd' });
  assert.ok(gst.some((i) => i.id === 'gstr3b:2027-01-20'));
  assert.ok(gst.some((i) => i.id === 'gstr1:2026-05-11'));
  assert.ok(gst.some((i) => i.id === 'itr:2027-10-31'));
  assert.ok(gst.some((i) => i.id === 'aoc4:2027-10-30'));
  assert.equal(new Set(gst.map((i) => i.id)).size, gst.length, 'ids are unique');
  const due = complianceDue('2026-12-18', base, { 'advtax:2026-12-15': '2026-12-15' }, 7);
  assert.ok(due.some((i) => i.id === 'tdspay:2026-12-07' && i.overdue));
  assert.ok(!due.some((i) => i.id === 'advtax:2026-12-15'), 'done items drop off');
});

test('GST threshold watch', () => {
  assert.equal(gstWatch(500000, DEFAULT_CONFIG.compliance).level, 'ok');
  assert.equal(gstWatch(1600000, DEFAULT_CONFIG.compliance).level, 'prepare');
  assert.equal(gstWatch(1900000, DEFAULT_CONFIG.compliance).level, 'register_now');
  assert.equal(gstWatch(1900000, { ...DEFAULT_CONFIG.compliance, gstRegistered: true }), null);
});

test('digest is silent when nothing needs the founder, urgent first otherwise', () => {
  assert.equal(digest('2026-12-18', [{ title: 'x', items: [] }]), null);
  const d = digest('2026-12-18', [{ title: 'Later', items: ['a'] }, { title: 'Now', urgent: true, items: ['b', 'c'] }]);
  assert.match(d.subject, /3 to check/);
  assert.ok(d.text.indexOf('URGENT: Now') < d.text.indexOf('Later'));
});

test('config merge keeps defaults', () => {
  const c = mergeConfig({ interns: { maxActive: 3 } });
  assert.equal(c.interns.maxActive, 3); assert.equal(c.interns.offerDays, 7); assert.equal(c.compliance.entity, 'unknown');
});

/* ---- handler with fake stores ---- */
function kv() { const m = new Map(); return { m, get: async (k, t) => { const v = m.get(k); return v == null ? null : t === 'json' ? JSON.parse(v) : v; }, put: async (k, v) => { m.set(k, v); }, delete: async (k) => { m.delete(k); }, list: async ({ prefix }) => ({ keys: [...m.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }) }; }
function d1(tables) {
  const runs = [];
  return { runs, prepare: (sql) => ({ bind: (...b) => ({
    all: async () => {
      if (/FROM team_members WHERE id/.test(sql)) return { results: tables.members.filter((m) => m.id === b[0]) };
      if (/FROM team_members/.test(sql)) return { results: tables.members };
      if (/FROM team_logs/.test(sql)) return { results: [] };
      if (/FROM team_pay p JOIN/.test(sql)) return { results: [] };
      if (/FROM team_pay/.test(sql)) return { results: [] };
      return { results: [] };
    },
    run: async () => { runs.push({ sql, b }); if (/SET status = 'offered'/.test(sql)) { const m = tables.members.find((x) => x.id === b[3]); if (m) m.status = 'offered'; } if (/SET status = 'alumni'/.test(sql)) { const m = tables.members.find((x) => x.id === b[0]); if (m) m.status = 'alumni'; } return {}; },
  }), all: async () => ({ results: [] }) }) };
}
const NOW = Date.parse('2026-12-18T03:30:00Z');

test('runAutopilot: dry run changes and sends nothing; real run offers, mails the member and digests the founder once', async () => {
  const tables = { members: [app('a'), { id: 'l', name: 'Leela', email: 'l@x.in', status: 'exiting', start_date: '2026-10-01', last_day: '2026-12-10', role_title: 'Marketing intern' }] };
  const env = { RW_KV: kv(), DB: d1(tables), WALLET_LINK_SECRET: 'test-secret' };
  await env.RW_KV.put('autopilot:cfg', JSON.stringify({ interns: { autoOffer: true } }));
  const mails = [], invites = [], reads = [];
  const deps = { sendMail: async (_e, m) => { mails.push(m); }, exitInvite: async (x) => { invites.push(x); return { link: 'x' }; },
    list: async (c) => { reads.push(c); return c === 'onboarding' ? [{ stage: 'review', updatedAt: '2026-12-10T00:00:00Z' }] : []; } };
  const dry = await runAutopilot(env, { nowMs: NOW, dry: true, deps });
  assert.deepEqual(dry.people.actions.map((a) => a.kind), ['offer', 'exit_feedback', 'alumni']);
  assert.equal(reads.filter((c) => c === 'onboarding').length, 1, 'each Firestore collection is read once per run');
  assert.equal(invites.length, 0);
  assert.equal(mails.length, 0); assert.equal(env.DB.runs.length, 0);
  const out = await runAutopilot(env, { nowMs: NOW, deps });
  assert.ok(env.DB.runs.some((r) => /SET status = 'offered'/.test(r.sql)));
  assert.ok(env.DB.runs.some((r) => /INSERT OR IGNORE INTO team_docs/.test(r.sql)));
  assert.ok(mails.some((m) => m.to === 'a@x.in' && /offer/i.test(m.subject)));
  assert.deepEqual(invites, [{ email: 'l@x.in', name: 'Leela', kind: 'Intern', by: 'autopilot' }], 'the private exit feedback link goes out once');
  const cert = mails.find((m) => m.to === 'l@x.in');
  assert.match(cert.text, /team\/certificate\?m=l&k=/);
  const founder = mails.filter((m) => m.to === 'founder@roamwise.co.in');
  assert.equal(founder.length, 1); assert.match(founder[0].text, /Partner applications that need a person/);
  assert.ok(out.sections.find((s) => /Partner applications/.test(s.title)).urgent, 'oldest older than 3 days is urgent');
  await runAutopilot(env, { nowMs: NOW + 3600e3, deps });
  assert.equal(mails.filter((m) => m.to === 'founder@roamwise.co.in').length, 1, 'one founder digest a day');
  /* certificate link opens only with a valid signature */
  const link = new URL(await certLink(env, 'l', NOW));
  const ok = await handleAutopilot(new Request(link), env, 'team/certificate', {}, NOW);
  assert.equal(ok.status, 200); assert.match(await ok.text(), /Leela/);
  const bad = await handleAutopilot(new Request(link.origin + link.pathname + '?m=l&k=nope'), env, 'team/certificate', {}, NOW);
  assert.equal(bad.status, 404);
});

test('monthly close on the 1st stores the P&L and emails it', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const mails = [];
  const deps = { sendMail: async (_e, m) => { mails.push(m); }, list: async (c) => (c === 'payments' ? [{ status: 'paid', planId: 'pro_monthly', amountINR: 199, paidAt: '2026-11-10T06:00:00Z' }, { status: 'paid', planId: 'pro_monthly', amountINR: 199, paidAt: '2026-11-11T06:00:00Z', environment: 'sandbox' }] : []) };
  const out = await runAutopilot(env, { nowMs: Date.parse('2026-12-01T03:30:00Z'), deps });
  assert.equal(out.pnl.month, '2026-11');
  assert.equal(out.pnl.byStream.pro, 199, 'sandbox payments are not revenue');
  assert.ok(env.RW_KV.m.has('pnl:2026-11'));
  assert.ok(mails.some((m) => /RoamWise P&L 2026-11/.test(m.subject)));
});

test('admin routes refuse without the founder', async () => {
  const env = { RW_KV: kv() };
  const deps = { requireAdmin: async () => ({ error: new Response('no', { status: 401 }) }) };
  for (const p of ['admin/autopilot', 'admin/autopilot/run', 'admin/autopilot/config', 'admin/autopilot/done']) {
    const r = await handleAutopilot(new Request('https://x/' + p, { method: p === 'admin/autopilot' ? 'GET' : 'POST', body: p === 'admin/autopilot' ? undefined : '{}' }), env, p, deps, NOW);
    assert.equal(r.status, 401, p);
  }
});

test('config endpoint clamps and whitelists', async () => {
  const env = { RW_KV: kv() };
  const deps = { requireAdmin: async () => ({ uid: 'f' }) };
  const r = await handleAutopilot(new Request('https://x/admin/autopilot/config', { method: 'POST', body: JSON.stringify({ interns: { maxActive: 999, evil: 1 }, compliance: { entity: 'pvt_ltd', gstRegistered: true, domainRenewal: 'bad' } }) }), env, 'admin/autopilot/config', deps, NOW);
  const d = await r.json();
  assert.equal(d.config.interns.maxActive, 50); assert.equal(d.config.interns.evil, undefined);
  assert.equal(d.config.compliance.entity, 'pvt_ltd'); assert.equal(d.config.compliance.domainRenewal, '');
});

test('continuity: silent founder triggers reminders, then handover with payout hold; one check-in reverses it', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const caps = []; let capState = { hold: { on: false } };
  const mails = [];
  const deps = { sendMail: async (_e, m) => { mails.push(m); }, list: async () => [], requireAdmin: async () => ({ uid: 'founder-uid' }) };
  const t0 = Date.parse('2026-12-18T03:30:00Z');
  await handleAutopilot(new Request('https://x/admin/autopilot/continuity', { method: 'POST', body: JSON.stringify({ enabled: true, quietDays: 10, graceDays: 3, stewards: [{ name: 'Steward One', email: 's1@x.in', role: 'successor' }] }) }), env, 'admin/autopilot/continuity', deps, t0);
  /* capital state lives in R2: fake it */
  env.RECORDS = { get: async () => ({ text: async () => JSON.stringify(capState) }), put: async (_k, v) => { capState = JSON.parse(v); caps.push(capState); } };
  await runAutopilot(env, { nowMs: t0 + 4 * 86400000, deps });
  assert.ok(mails.some((m) => /tap to confirm/.test(m.subject)));
  const r = await runAutopilot(env, { nowMs: t0 + 14 * 86400000, deps });
  assert.equal(r.continuity.stage, 'handover');
  assert.ok(mails.some((m) => m.to === 's1@x.in' && /handover/.test(m.subject)));
  assert.equal(capState.hold.on, true); assert.equal(capState.hold.reason, 'continuity');
  assert.ok(env.RW_KV.m.has('continuity:safe'));
  /* a steward signed in as admin cannot check in for the founder */
  const steward = await handleAutopilot(new Request('https://x/admin/autopilot/checkin', { method: 'POST', body: '{}' }), env, 'admin/autopilot/checkin', { ...deps, requireAdmin: async () => ({ uid: 'other' }) }, t0 + 15 * 86400000);
  assert.equal(steward.status, 403);
  /* the one-tap link from the email brings everything back */
  const link = mails.filter((m) => m.to === 'founder@roamwise.co.in' && /continuity\/checkin/.test(m.text)).pop().text.match(/https:\S+continuity\/checkin\?k=\S+/)[0];
  /* a mail scanner opening the link changes nothing; pressing the button (POST) does */
  const opened = await handleAutopilot(new Request(link), env, 'continuity/checkin', deps, t0 + 15 * 86400000);
  assert.equal(opened.status, 200); assert.match(await opened.text(), /<form method="post">/);
  assert.equal(capState.hold.on, true); assert.ok(env.RW_KV.m.has('continuity:safe'));
  const back = await handleAutopilot(new Request(link, { method: 'POST' }), env, 'continuity/checkin', deps, t0 + 15 * 86400000);
  assert.equal(back.status, 200); assert.match(await back.text(), /Check-in recorded/);
  assert.equal(capState.hold.on, false); assert.ok(!env.RW_KV.m.has('continuity:safe'));
  assert.equal((await handleAutopilot(new Request('https://x/continuity/checkin?k=bad', { method: 'POST' }), env, 'continuity/checkin', deps, t0)).status, 400);
});

test('Mondays: property accounts without a state tourism registration number are counted for the founder', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const partners = [{ status: 'active', tourismRegNo: 'UK/HS/2026/0042' }, { status: 'pending', tourismRegNo: ' ' }, { status: 'pending' }, { status: 'suspended' }];
  const deps = { sendMail: async () => {}, list: async (c) => (c === 'partners' ? partners : []) };
  const monday = await runAutopilot(env, { nowMs: Date.parse('2026-12-21T03:30:00Z'), dry: true, deps });
  assert.deepEqual(monday.stayRegistration, { total: 3, missing: 2 });
  assert.match(monday.sections.find((s) => s.title === 'Stay registration numbers').items[0], /^2 of 3 property accounts/);
  const friday = await runAutopilot(env, { nowMs: NOW, dry: true, deps });
  assert.equal(friday.stayRegistration, undefined, 'read once a week, not daily');
});

test('heartbeat is public, says only when Autopilot last ran, and goes stale after 48 hours', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const deps = { sendMail: async () => {}, list: async () => [] };
  const hb = async (t) => (await handleAutopilot(new Request('https://x/autopilot/heartbeat'), env, 'autopilot/heartbeat', {}, t)).json();
  assert.deepEqual(await hb(NOW), { ok: true, lastRun: null, ageHours: null, stale: false });
  await runAutopilot(env, { nowMs: NOW, deps });
  const fresh = await hb(NOW + 5 * 3600e3);
  assert.deepEqual(Object.keys(fresh).sort(), ['ageHours', 'lastRun', 'ok', 'stale']);
  assert.equal(fresh.ageHours, 5); assert.equal(fresh.stale, false);
  assert.equal((await hb(NOW + 72 * 3600e3)).stale, true);
});

test('a long-range deadline is announced once, on the day its preparation window opens', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const deps = { sendMail: async () => {}, list: async () => [] };
  const first = await runAutopilot(env, { nowMs: NOW, deps });
  assert.ok(first.sections.some((s) => /Long-range deadline/.test(s.title) && /Data protection law/.test(s.items[0])));
  const second = await runAutopilot(env, { nowMs: NOW + 86400000, deps });
  assert.ok(!second.sections.some((s) => /Long-range deadline/.test(s.title)));
});

test('company memory: decisions are recorded, and April writes the year letter once', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const mails = [], r2 = new Map();
  env.RECORDS = { get: async () => null, put: async (k, v) => { r2.set(k, v); } };
  const deps = { sendMail: async (_e, m) => { mails.push(m); }, list: async () => [], requireAdmin: async () => ({ uid: 'f' }) };
  const post = (text, t) => handleAutopilot(new Request('https://x/admin/autopilot/decision', { method: 'POST', body: JSON.stringify({ text }) }), env, 'admin/autopilot/decision', deps, t);
  assert.equal((await post('no', NOW)).status, 400);
  assert.equal((await post('Prepaid the domain for five years so it can never lapse.', NOW)).status, 200);
  await env.RW_KV.put('pnl:2027-01', JSON.stringify({ month: '2027-01', revenue: 5000, grossProfit: 3000, operating: 1000, netProfit: 2000, byStream: { stays: 5000 } }));
  const view = await (await handleAutopilot(new Request('https://x/admin/autopilot'), env, 'admin/autopilot', deps, NOW)).json();
  assert.equal(view.chronicle.fy, 'FY2026-27'); assert.equal(view.chronicle.decisions.length, 1);
  assert.ok(view.horizon.milestones.length >= 6 && view.horizon.hazardsNow.includes('snow-ice'));
  const april = Date.parse('2027-04-05T03:30:00Z');
  const out = await runAutopilot(env, { nowMs: april, deps });
  assert.equal(out.chronicle, 'FY2026-27');
  const letter = mails.find((m) => /year in review FY2026-27/.test(m.subject));
  assert.match(letter.text, /Prepaid the domain for five years/); assert.match(letter.text, /NET PROFIT: Rs 2,000/);
  assert.ok(r2.has('chronicle/FY2026-27.json') && r2.has('chronicle/FY2026-27.txt'));
  await runAutopilot(env, { nowMs: april + 86400000, deps });
  assert.equal(mails.filter((m) => /year in review/.test(m.subject)).length, 1, 'written once');
  const later = await (await handleAutopilot(new Request('https://x/admin/autopilot'), env, 'admin/autopilot', deps, april + 86400000)).json();
  assert.equal(later.chronicle.years[0].fy, 'FY2026-27'); assert.equal(later.chronicle.fy, 'FY2027-28');
});

test('a TDS deposit reminder appears only when tax was actually deducted that month', async () => {
  const env = { RW_KV: kv(), WALLET_LINK_SECRET: 's' };
  const deps = { sendMail: async () => {}, list: async () => [] };
  const none = await runAutopilot(env, { nowMs: NOW, dry: true, deps });
  assert.ok(!none.compliance.some((c) => c.id === 'tdspay:2026-12-07'));
  assert.ok(none.compliance.some((c) => c.id === 'advtax:2026-12-15'), 'other deadlines are untouched');
  await env.RW_KV.put('payrun:2026-11', JSON.stringify({ lines: [{ status: 'paid', tds: 500 }, { status: 'cancelled', tds: 900 }] }));
  const some = await runAutopilot(env, { nowMs: NOW, dry: true, deps });
  assert.ok(some.compliance.some((c) => c.id === 'tdspay:2026-12-07' && c.overdue));
});

test('paid AI credits: the monthly price-check date is flagged a week ahead, only while the feature is on', async () => {
  const { AI_CREDIT_RATES_UNTIL } = await import('../worker/lib/ai-credit-policy.js');
  const deps = { sendMail: async () => {}, list: async () => [] };
  const run = (env, at) => runAutopilot({ RW_KV: kv(), WALLET_LINK_SECRET: 's', ...env }, { nowMs: at, dry: true, deps });
  const has = (r) => r.sections.find((s) => /Paid AI credits/.test(s.title));
  assert.equal(has(await run({ AI_CREDITS_ENABLED: 'false' }, AI_CREDIT_RATES_UNTIL - 3 * 86400000)), undefined);
  assert.equal(has(await run({ AI_CREDITS_ENABLED: 'true' }, AI_CREDIT_RATES_UNTIL - 20 * 86400000)), undefined);
  const soon = has(await run({ AI_CREDITS_ENABLED: 'true' }, AI_CREDIT_RATES_UNTIL - 3 * 86400000));
  assert.match(soon.items[0], /3 day\(s\) left/); assert.ok(!soon.urgent);
  const off = has(await run({ AI_CREDITS_ENABLED: 'true' }, AI_CREDIT_RATES_UNTIL + 86400000));
  assert.match(off.items[0], /switched off; balances are safe/); assert.ok(off.urgent);
});

test('backups: Autopilot lists the records bucket and speaks only when a backup is missing, late or far smaller', async () => {
  const deps = { sendMail: async () => {}, list: async () => [] };
  const obj = (day, size) => ({ key: 'backups/roamwise-backup-' + day + '.tgz.enc', size });
  const run = (env, extra = {}) => runAutopilot({ RW_KV: kv(), WALLET_LINK_SECRET: 's', ...env }, { nowMs: NOW, dry: true, deps: { ...deps, ...extra } });
  const has = (r) => r.sections.find((s) => s.title === 'Backups');
  const fine = await run({}, { backups: async () => [obj('2026-12-05', 900), obj('2026-12-12', 1000)] });
  assert.equal(fine.backup.level, 'ok'); assert.equal(has(fine), undefined);
  const late = await run({}, { backups: async () => [obj('2026-12-05', 1000)] });
  assert.equal(late.backup.level, 'old'); assert.ok(has(late).urgent); assert.match(has(late).items[0], /13 days ago/);
  const bucket = { put: async () => {}, list: async () => ({ objects: [], truncated: false }) };
  assert.equal((await run({ RECORDS: bucket })).backup.level, 'none', 'reads the real bucket when no test list is given');
  assert.equal((await run({ RECORDS: { put: async () => {} } })).backup, undefined, 'a bucket that cannot be listed is skipped, not reported');
  assert.equal((await run({}, { backups: async () => { throw new Error('r2 down'); } })).backup, undefined, 'a listing error never stops the run');
});

test('AI model list: silent while fresh, asks for a re-check after five weeks', async () => {
  const deps = { sendMail: async () => {}, list: async () => [] };
  const run = (at) => runAutopilot({ RW_KV: kv(), WALLET_LINK_SECRET: 's' }, { nowMs: at, dry: true, deps });
  const has = (r) => r.sections.find((s) => /AI model list/.test(s.title));
  const now = await run(NOW);
  assert.equal(now.models.due, false); assert.deepEqual(now.models.retired, []); assert.equal(has(now), undefined);
  const later = await run(Date.parse('2027-02-01T03:30:00Z'));
  assert.equal(later.models.due, true); assert.match(has(later).items[0], /last checked on 2026-12-18/); assert.ok(!has(later).urgent);
});

test('old backups are removed only while the newest is healthy, a dry run removes nothing, and it can be switched off', async () => {
  const deps = { sendMail: async () => {}, list: async () => [] };
  const obj = (day) => ({ key: 'backups/roamwise-backup-' + day + '.tgz.enc', size: 1000 });
  const days = ['2026-01-03', '2026-01-10', '2026-08-01', '2026-08-08', '2026-11-21', '2026-11-28', '2026-12-05', '2026-12-12'];
  const bucket = () => { const gone = []; return { gone, put: async () => {}, delete: async (k) => { gone.push(k); }, list: async () => ({ objects: days.map(obj), truncated: false }) }; };
  const run = (env, dry) => runAutopilot({ RW_KV: kv(), WALLET_LINK_SECRET: 's', ...env }, { nowMs: NOW, dry, deps });
  const a = bucket(), live = await run({ RECORDS: a }, false);
  assert.deepEqual(a.gone.map((k) => k.slice(24, 34)), ['2026-01-10', '2026-08-08']); assert.equal(live.backup.removed.length, 2); assert.equal(live.backup.kept, 6);
  const b = bucket(), dry = await run({ RECORDS: b }, true);
  assert.deepEqual(b.gone, []); assert.equal(dry.backup.wouldRemove.length, 2);
  const c = bucket(); await run({ RECORDS: c, BACKUP_PRUNE: 'false' }, false); assert.deepEqual(c.gone, []);
  const late = { gone: [], put: async () => {}, delete: async (k) => { late.gone.push(k); }, list: async () => ({ objects: days.slice(0, 4).map(obj), truncated: false }) };
  const r = await run({ RECORDS: late }, false);
  assert.equal(r.backup.level, 'old'); assert.deepEqual(late.gone, [], 'nothing is removed while backups are failing');
});

test('Mondays: stored files are added up and the founder hears at 15% of the free allowance', async () => {
  const deps = { sendMail: async () => {}, list: async () => [] };
  const monday = Date.parse('2026-12-21T03:30:00Z');
  const run = (at, storage) => runAutopilot({ RW_KV: kv(), WALLET_LINK_SECRET: 's' }, { nowMs: at, dry: true, deps: { ...deps, storage } });
  const has = (r) => r.sections.find((s) => s.title === 'Storage');
  const small = await run(monday, async () => ({ records: { bytes: 5e6 }, uploads: { bytes: 2e7 } }));
  assert.deepEqual(Object.keys(small.storage), ['records', 'uploads']); assert.equal(has(small), undefined);
  const big = await run(monday, async () => ({ records: { bytes: 1e8 }, uploads: { bytes: 2e9 } }));
  assert.match(has(big).items[0], /of the free 10 GB/);
  assert.equal((await run(NOW, async () => ({ uploads: { bytes: 9e9 } }))).storage, undefined, 'only on Mondays');
});

test('joining feedback goes out on the first day, once, and not to people who joined over a week ago', () => {
  const m = [{ id: 'n', status: 'active', email: 'new@x.in', name: 'New One', start_date: '2026-12-19' }, { id: 'o', status: 'active', email: 'old@x.in', start_date: '2026-12-01' }];
  const kinds = (o) => internPlan(m, { today: '2026-12-19', lastLog: { o: '2026-12-18' }, cfg, ...o }).filter((a) => a.kind === 'join_feedback').map((a) => a.id);
  assert.deepEqual(kinds({}), ['n']);
  assert.deepEqual(kinds({ nudged: { 'joinfb:n': '2026-12-19' } }), []);
  assert.deepEqual(internPlan(m, { today: '2026-12-18', cfg }).filter((a) => a.kind === 'join_feedback').length, 0, 'not before the start date');
});
