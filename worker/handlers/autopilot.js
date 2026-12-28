/* RoamWise Autopilot: one daily cycle that runs the company so the founder only sees real exceptions.
 * Rules live in lib/autopilot-core.mjs (pure, tested); this file reads the stores, applies the decisions and mails.
 *
 * Already automatic elsewhere (this cycle only watches them and reports what is stuck):
 *   property / artist / creator / transport self-onboarding (onboard.js, decide() + AI checks, ~90% go live alone),
 *   partner auto-approve, payouts and payrun, capital guard, monthly CA books, shop fulfilment, referrals, contests,
 *   outreach and the daily team update (scheduled tasks).
 * New here:
 *   People      interns from application to alumni: incomplete applications are asked for details, complete ones are
 *               shortlisted for the founder's yes or no (or offered automatically if he switches that on), offer
 *               reminders and lapses, joining and daily-log nudges, the private joining feedback link on the first day
 *               (with their shop sales link and open tasks), a week's exit notice, the private one-time exit
 *               feedback link on the last day (handlers/exit-feedback.js), alumni + certificate, stipend dues.
 *               Tables: handlers/team-portal.js (D1). Emails go to the member, never money.
 *   Accounting  1st of the month: last month's profit and loss from the books -> KV pnl:<YYYY-MM>, R2
 *               books/<YYYY-MM>/pnl.json, founder email. Plus the GST threshold watch.
 *   Compliance  statutory calendar (GST if registered, TDS, advance tax, ITR, ROC by entity) with reminders.
 *   Digest      one founder email a day, only when something needs a human; the same item is repeated at most weekly
 *               unless someone is waiting or it is due now (digestDue).
 *
 *   GET  /admin/autopilot             admin: last run, config, compliance next 60 days, closed months
 *   POST /admin/autopilot/run         admin: run now (body { dry: true } decides without acting)
 *   POST /admin/autopilot/config      admin: { interns?, compliance?, digest? }
 *   POST /admin/autopilot/done        admin: { id } marks a compliance item done
 *   POST /admin/autopilot/reviewed    admin: { id } marks a horizon register item reviewed today (lib/horizon.mjs)
 *   GET  /team/certificate?m=&k=      public: the internship certificate behind a signed link
 *   POST /admin/autopilot/checkin     founder: check in (continuity)
 *   POST /admin/autopilot/continuity  founder: { enabled, quietDays, graceDays, stewards: [{ name, email, role }] }
 *   GET  /continuity/checkin?k=       public: the reminder email's link (signed, 14 days) shows an "I am here" button;
 *   POST /continuity/checkin?k=       pressing it records the founder's check-in (a link opened by a mail scanner does not)
 *   POST /admin/autopilot/decision    admin: { text } adds a one-line decision note to this year's chronicle
 *   GET  /autopilot/heartbeat         public: { lastRun, ageHours, stale } and nothing else (the watchdog workflow reads it)
 * Storage: RW_KV autopilot:cfg, autopilot:last, autopilot:nudged, autopilot:done, autopilot:digest:<day>, autopilot:mailed, pnl:<YYYY-MM>,
 * horizon:reviewed, horizon:ms:<id>, chronicle:<fy>:decisions, chronicle:<fy>:letter, continuity:cfg|state|safe. R2: books/, chronicle/. */
import { json } from '../lib/http.js';
import { sendMail } from '../lib/mailer.js';
import { signLink, verifyLink } from '../lib/wallet-core.js';
import { listDocs } from '../lib/firestore-rest.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { shopKpis } from '../lib/shop-kpi.js';
import { readState as capitalState, writeState as writeCapital } from '../lib/capital-guard.js';
import { cleanConfig as cleanContinuity, stageOf, mailDue, handoverText } from '../lib/continuity.mjs';
import { entries as stayBook } from './stay-books.js';
import { requireAdmin } from './company-ledger.js';
import { REGISTER, SEASONS, EVENTS, AI_STAFF, MILESTONES, HAZARDS, reviewsDue, eventsAhead, milestonesAhead, hazardsNow, cashForecast, fraudSignals, weekAhead, seasonShape } from '../lib/horizon.mjs';
import { fyLabel, fyMonths, addDecision, yearInReview, yearLetter } from '../lib/chronicle.mjs';
import { mergeConfig, internPlan, monthlyPnl, pnlText, complianceDue, complianceItems, fyOf, gstWatch, digest, digestDue, istDay, istMonth, prevMonth } from '../lib/autopilot-core.mjs';
import { createExitInvite } from './exit-feedback.js';
import { loadReferrers } from '../lib/shop-referrers.js';
import { AI_CREDIT_RATES_UNTIL } from '../lib/ai-credit-policy.js';
import { MODELS, CHECK_AT, registerReview, reviewSection } from '../lib/model-register.mjs';
import { backupWatch, listBackups, backupSection, retentionPlan, bucketUse, storageNote } from '../lib/backup-watch.mjs';
import { realDeps as onboardDeps } from '../lib/onboard-store.js';

const FOUNDER = 'founder@roamwise.co.in', SITE = 'https://roamwise.co.in', API = 'https://roamwise-api.founder-f53.workers.dev';
const CERT_YEARS = 50 * 365 * 86400000;
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const getJ = async (env, k, d) => { try { return (await env.RW_KV.get(k, 'json')) ?? d; } catch (_) { return d; } };
const putJ = (env, k, v, o) => env.RW_KV.put(k, JSON.stringify(v), o);
const first = (n) => String(n || '').split(' ')[0] || 'there';

export async function loadConfig(env) {
  const c = mergeConfig(await getJ(env, 'autopilot:cfg', {}));
  const saved = await getJ(env, 'autopilot:cfg', {});
  if (!(saved.compliance && 'gstRegistered' in saved.compliance)) c.compliance.gstRegistered = env.RW_GST_REGISTERED === 'true';
  return c;
}

/* ---------- people ---------- */
async function rows(db, sql, ...b) { try { return (await db.prepare(sql).bind(...b).all()).results || []; } catch (_) { return null; } }

export async function certLink(env, memberId, nowMs) {
  const k = await signLink(env.WALLET_LINK_SECRET || '', 'cert', memberId, nowMs + CERT_YEARS);
  return API + '/team/certificate?m=' + encodeURIComponent(memberId) + '&k=' + encodeURIComponent(k);
}

const MAIL = {
  offer: (a) => ['Your RoamWise internship offer', 'Namaste ' + first(a.name) + ',', '',
    'Thank you for applying to RoamWise. We are happy to offer you a ' + a.track + ' internship from ' + a.start + ' to ' + a.end + '.',
    'To start: sign in at ' + SITE + '/work/ with this Google account, read and accept the offer, the NDA and the team policy, and add your UPI ID.',
    'The offer stays open for 7 days. Your tasks, daily log and documents will all be in the same place.'],
  ask_details: (a) => ['Complete your RoamWise application', 'Namaste ' + first(a.name) + ',', '',
    'Thank you for applying to RoamWise. Your application is missing a few details (phone, college, or a few lines on what you want to work on and why).',
    'Please complete it at ' + SITE + '/work/ and we will review it automatically.'],
  waitlist: (a) => ['RoamWise internship: you are on the waitlist', 'Namaste ' + first(a.name) + ',', '',
    'Thank you for applying. All internship places are full right now, so your application is on the waitlist. You will get an offer email by itself as soon as a place opens.'],
  offer_lapsed: (a) => ['Your RoamWise offer has lapsed', 'Namaste ' + first(a.name) + ',', '',
    'Your internship offer was not accepted within 7 days, so it has lapsed. If you still want to join, apply again at ' + SITE + '/work/.'],
  onboarding_nudge: (a) => ['One step left to start at RoamWise', 'Namaste ' + first(a.name) + ',', '',
    'To finish joining, please ' + a.missing.join(', ') + ' at ' + SITE + '/work/.'],
  log_nudge: (a) => ['Your RoamWise daily log', 'Namaste ' + first(a.name) + ',', '',
    'We have not seen a daily log from you since ' + a.since + '. Please add what you worked on at ' + SITE + '/work/ (two lines is enough). If you are unwell or on leave, write that in the log so your record stays complete.'],
  offer_reminder: (a) => ['Your RoamWise offer: ' + a.daysLeft + ' day(s) left', 'Namaste ' + first(a.name) + ',', '',
    'Your RoamWise offer is still open for ' + a.daysLeft + ' more day(s). To accept, sign in at ' + SITE + '/work/ with this Google account and accept the offer, the NDA and the team policy.',
    'If you need more time or have a question, reply to this email before then.'],
  start_exit: (a) => ['Your RoamWise internship ends on ' + a.lastDay, 'Namaste ' + first(a.name) + ',', '',
    'Your internship reaches its end date on ' + a.lastDay + '. Before then: finish or hand over your open tasks, add your final daily log, and send a short handover note in #general.',
    'On your last day you will get a private feedback link (it works once and for 24 hours; you can stay anonymous). Your certificate will be emailed to you automatically the day after your last day.'],
  alumni: (a) => ['Your RoamWise internship certificate', 'Namaste ' + first(a.name) + ',', '',
    'Thank you for your work with RoamWise. Your internship certificate is here (it is also in your documents at ' + SITE + '/work/):', a.link, '',
    'Anyone can open the link to check it is genuine. All the best for what comes next.'],
};
async function mailMember(env, deps, a) {
  const m = MAIL[a.kind]; if (!m || !a.email) return;
  const [subject, ...lines] = m(a);
  await (deps.sendMail || sendMail)(env, { to: a.email, subject, text: [...lines, '', 'Regards,', 'RoamWise Team', 'support@roamwise.co.in'].join('\n') });
}

async function runPeople(env, today, nowMs, cfg, deps, dry) {
  const db = env.DB; if (!db) return { connected: false, actions: [] };
  const members = await rows(db, 'SELECT * FROM team_members');
  if (!members) return { connected: false, actions: [] };
  const lastLog = {}; for (const r of (await rows(db, 'SELECT member_id, MAX(day) AS d FROM team_logs GROUP BY member_id')) || []) lastLog[r.member_id] = r.d;
  const dues = new Set(((await rows(db, "SELECT member_id, period FROM team_pay WHERE kind = 'stipend'")) || []).map((r) => r.member_id + '|' + r.period));
  const nudged = await getJ(env, 'autopilot:nudged', {});
  const acts = internPlan(members, { today, lastLog, nudged, dues, cfg: cfg.interns });
  if (dry) return { connected: true, actions: acts };
  const ev = (id, what) => db.prepare('INSERT INTO team_events (member_id, what) VALUES (?, ?)').bind(id, 'Autopilot: ' + what).run();
  const set = (sql, ...b) => db.prepare(sql).bind(...b).run();
  for (const a of acts) {
    try {
      if (a.kind === 'offer') {
        await set("UPDATE team_members SET status = 'offered', start_date = ?, end_date = ?, role_title = COALESCE(role_title, ?), updated_at = datetime('now') WHERE id = ? AND status = 'applied'", a.start, a.end, a.track.charAt(0).toUpperCase() + a.track.slice(1) + ' intern', a.id);
        await ev(a.id, 'offer ' + a.start + ' to ' + a.end);
      } else if (a.kind === 'offer_lapsed') {
        await set("UPDATE team_members SET status = 'declined', note = TRIM(COALESCE(note, '') || ' Offer lapsed ' || ?), updated_at = datetime('now') WHERE id = ? AND status = 'offered'", today, a.id);
        await ev(a.id, 'offer lapsed');
      } else if (a.kind === 'start_exit') {
        await set("UPDATE team_members SET status = 'exiting', last_day = ?, exit_reason = COALESCE(exit_reason, 'Internship completed'), updated_at = datetime('now') WHERE id = ? AND status = 'active'", a.lastDay, a.id);
        await ev(a.id, 'exit started, last day ' + a.lastDay);
      } else if (a.kind === 'alumni') {
        a.link = await certLink(env, a.id, nowMs);
        await set("UPDATE team_members SET status = 'alumni', updated_at = datetime('now') WHERE id = ? AND status = 'exiting'", a.id);
        await set("INSERT OR IGNORE INTO team_docs (id, member_id, kind, title, url) VALUES (?, ?, 'certificate', 'Internship certificate', ?)", 'cert-' + a.id, a.id, a.link);
        await ev(a.id, 'alumni; certificate issued');
      } else if (a.kind === 'stipend_due') {
        await set("INSERT OR IGNORE INTO team_pay (id, member_id, kind, period, amount, status, note) VALUES (?, ?, 'stipend', ?, ?, 'due', 'Added by Autopilot on the 1st; check days worked before paying')", 'stp-' + a.id + '-' + a.period, a.id, a.period, a.amount);
        continue;
      }
      if (a.kind === 'shortlist') continue;   // information for the founder's digest; nothing is sent to the applicant
      if (a.kind === 'join_feedback') {
        let shopLink = '', tasks = [];
        try { const refs = deps.shopReferrers ? await deps.shopReferrers() : await loadReferrers(env); const ref = Object.values(refs || {}).find((x) => (x.emails || []).includes(String(a.email || '').toLowerCase())); if (ref) shopLink = 'https://roamwise.co.in/shop/?via=' + ref.slug; } catch (_) { /* link goes out without it */ }
        try { tasks = (await rows(db, "SELECT title, due FROM team_tasks WHERE member_id = ? AND status = 'open' ORDER BY due LIMIT 10", a.id)) || []; } catch (_) { tasks = []; }
        const invite = deps.exitInvite || (async (x) => { const d = onboardDeps(env); if (!d.configured()) throw new Error('not_configured'); return createExitInvite(d, x); });
        const r = await invite({ email: a.email, name: a.name, kind: a.memberKind === 'employee' ? 'Employee' : 'Intern', by: 'autopilot', stage: 'join', shopLink, tasks });
        if (r && r.error) throw new Error(r.error);
        nudged['joinfb:' + a.id] = today; await ev(a.id, 'joining feedback link sent');
        continue;
      }
      if (a.kind === 'exit_feedback') {
        const invite = deps.exitInvite || (async (x) => { const d = onboardDeps(env); if (!d.configured()) throw new Error('not_configured'); return createExitInvite(d, x); });
        const r = await invite({ email: a.email, name: a.name, kind: a.memberKind === 'employee' ? 'Employee' : 'Intern', by: 'autopilot' });
        if (r && r.error) throw new Error(r.error);
        nudged['exitfb:' + a.id] = today; await ev(a.id, 'exit feedback link sent');
        continue;
      }
      if (['ask_details', 'waitlist', 'onboarding_nudge', 'log_nudge', 'offer_reminder'].includes(a.kind)) nudged[{ ask_details: 'incomplete:', waitlist: 'waitlist:', onboarding_nudge: 'onb:', log_nudge: 'log:', offer_reminder: 'offer:' }[a.kind] + a.id] = today;
      await mailMember(env, deps, a);
    } catch (_) { a.error = true; }
  }
  await putJ(env, 'autopilot:nudged', nudged);
  return { connected: true, actions: acts };
}

/* ---------- money ---------- */
async function firestoreList(env, deps, coll) {
  if (deps.list) return deps.list(coll);
  const sa = parseServiceAccount(env);
  return listDocs(env, await getServiceAccountAccessToken(env), sa.project_id, coll, 2000);
}
const monthOf = (iso) => (iso ? istMonth(Date.parse(iso)) : '');

export async function closeMonth(env, month, cfg, deps = {}) {
  const src = {};
  try { src.stays = await stayBook(env, month); } catch (_) { src.stays = null; }
  try {
    const orders = await firestoreList(env, deps, 'shopOrders');
    src.shop = shopKpis(orders, { nowMs: Date.parse(month + '-15T12:00:00Z') }).thisMonth;
  } catch (_) { src.shop = null; }
  let payments = null, refunds = 0;
  try {
    const all = await firestoreList(env, deps, 'payments');
    payments = all.filter((p) => p && p.status === 'paid' && p.environment !== 'sandbox' && monthOf(p.paidAt || p.created) === month);
    refunds = all.filter((p) => p && p.refundedAt && monthOf(p.refundedAt) === month && !/^stay_/.test(String(p.id || ''))).reduce((a, p) => a + (Number(p.refundedINR) || 0), 0);
  } catch (_) { payments = null; }
  let creators = 0;
  try { const run = await env.RW_KV.get('payrun:' + month, 'json'); if (run && Array.isArray(run.lines)) creators = run.lines.filter((l) => ['paid', 'sent'].includes(l.status)).reduce((a, l) => a + (Number(l.net) || 0), 0); } catch (_) { /* none */ }
  let team = null;
  if (env.DB) { const t = await rows(env.DB, "SELECT COALESCE(SUM(amount), 0) AS s FROM team_pay WHERE status = 'paid' AND substr(COALESCE(paid_at, created_at), 1, 7) = ?", month); team = t ? Number((t[0] || {}).s) || 0 : null; }
  let costs = null, bank = null;
  try {
    const s = await capitalState(env);
    costs = Array.isArray(s.costs) ? s.costs : null;
    const log = (s.log || []).filter((e) => monthOf(e.at) === month);
    if (log.length) bank = { in: log.filter((e) => e.amount > 0).reduce((a, e) => a + e.amount, 0), out: log.filter((e) => e.amount < 0).reduce((a, e) => a - e.amount, 0) };
  } catch (_) { /* not set up */ }
  return monthlyPnl({ month, stays: src.stays, shop: src.shop, payments, refunds, payouts: { creators }, team, costs, bank, gstRegistered: cfg.compliance.gstRegistered });
}

/* ---------- continuity (lib/continuity.mjs) ---------- */
const CHECKIN_DAYS = 14;
export async function checkinLink(env, nowMs) {
  const k = await signLink(env.WALLET_LINK_SECRET || '', 'checkin', 'founder', nowMs + CHECKIN_DAYS * 86400000);
  return API + '/continuity/checkin?k=' + encodeURIComponent(k);
}
/* A founder check-in: records it and, if a handover had started, reverses safe mode. */
export async function checkIn(env, nowMs, how) {
  const st = await getJ(env, 'continuity:state', {});
  const wasHandover = !!st.handedOverAt;
  const next = { lastCheckIn: new Date(nowMs).toISOString(), how, lastMail: null, handedOverAt: null };
  await putJ(env, 'continuity:state', next);
  if (wasHandover) {
    try { await env.RW_KV.delete('continuity:safe'); } catch (_) { /* best effort */ }
    try { const cap = await capitalState(env); if (cap.hold && cap.hold.reason === 'continuity') { cap.hold = { on: false, since: next.lastCheckIn, reason: 'continuity ended: founder checked in' }; await writeCapital(env, cap); } } catch (_) { /* capital not set up */ }
  }
  return { ok: true, resumed: wasHandover };
}
async function runContinuity(env, nowMs, deps, facts, dry) {
  const cfg = cleanContinuity(await getJ(env, 'continuity:cfg', {}));
  const state = await getJ(env, 'continuity:state', {});
  if (cfg.enabled && !state.lastCheckIn && !dry) { state.lastCheckIn = new Date(nowMs).toISOString(); state.how = 'enabled'; await putJ(env, 'continuity:state', state); }
  const st = stageOf(cfg, state, nowMs);
  if (dry || !mailDue(cfg, state, st, nowMs)) return { ...st, stewards: cfg.stewards.length, handedOverAt: state.handedOverAt || null };
  const send = deps.sendMail || sendMail, link = await checkinLink(env, nowMs);
  if (st.stage === 'remind' || st.stage === 'warn') {
    const subject = st.stage === 'remind' ? 'RoamWise: tap to confirm you are around' : 'RoamWise: please check in (' + st.days + ' days)';
    const text = ['Namaste Mohit,', '', 'RoamWise has not heard from you for ' + st.days + ' days. Open this link and press "I am here" to reset the timer:', link, '',
      st.stage === 'warn' ? (st.noStewards ? 'No stewards are set, so nobody will be told. Add them in Admin > Autopilot.' : 'If there is no check-in within ' + st.handoverIn + ' day(s), RoamWise goes into safe mode and hands over to your named stewards, as you instructed.') : 'Nothing else happens yet.',
      '', 'Regards,', 'RoamWise Autopilot'].join('\n');
    await send(env, { to: FOUNDER, subject, text });
  } else if (st.stage === 'handover') {
    await env.RW_KV.put('continuity:safe', JSON.stringify({ since: new Date(nowMs).toISOString() }));
    try { const cap = await capitalState(env); cap.hold = { on: true, since: new Date(nowMs).toISOString(), reason: 'continuity', manual: true }; await writeCapital(env, cap); } catch (_) { /* capital not set up */ }
    for (const s of cfg.stewards) await send(env, { to: s.email, subject: 'RoamWise handover: action needed', text: handoverText({ steward: s, days: st.days, facts }) });
    await send(env, { to: FOUNDER, subject: 'RoamWise: stewards have been told', text: 'RoamWise has moved into safe mode and emailed your stewards. If you are reading this, open this link and press "I am here" to reverse everything:\n' + link });
    state.handedOverAt = new Date(nowMs).toISOString();
  }
  state.lastMail = new Date(nowMs).toISOString();
  await putJ(env, 'continuity:state', state);
  return { ...st, stewards: cfg.stewards.length, handedOverAt: state.handedOverAt || null, mailed: true };
}

/* A TDS deposit is only a real deadline if tax was actually deducted that month (payrun lines carry it). Items more
 * than a week away are kept, because that month's payouts may not have run yet. */
async function relevantCompliance(env, items, today) {
  const soon = istDay(Date.parse(today + 'T00:00:00+05:30') + 7 * 86400000), out = [];
  for (const c of items) {
    if (c.ref && String(c.id).startsWith('tdspay:') && c.due <= soon) {
      const run = await getJ(env, 'payrun:' + c.ref, null);
      const tds = run && Array.isArray(run.lines) ? run.lines.filter((l) => ['paid', 'sent'].includes(l.status)).reduce((x, l) => x + (Number(l.tds) || 0), 0) : 0;
      if (!(tds > 0)) continue;
    }
    out.push(c);
  }
  return out;
}

/* ---------- the daily cycle ---------- */
export async function runAutopilot(env, { nowMs = Date.now(), dry = false, deps = {} } = {}) {
  if (!env.RW_KV) return { ok: false, error: 'no_kv' };
  const today = istDay(nowMs), cfg = await loadConfig(env), out = { at: new Date(nowMs).toISOString(), day: today, dry };
  const sections = [], lists = {};
  const fsList = (c) => (lists[c] = lists[c] || firestoreList(env, deps, c));   // each collection is read once per run

  /* people */
  out.people = await runPeople(env, today, nowMs, cfg, deps, dry);
  const dueStipends = env.DB ? (await rows(env.DB, "SELECT p.period, p.amount, m.name, m.upi FROM team_pay p JOIN team_members m ON m.id = p.member_id WHERE p.status = 'due' ORDER BY p.period")) || [] : [];
  const shortlist = out.people.actions.filter((a) => a.kind === 'shortlist');
  if (shortlist.length) sections.push({ title: 'Applications ready for your yes or no (Admin > Team)', sig: shortlist.map((a) => a.id).join(','), items: shortlist.map((a) => a.name + ' (' + a.track + (a.college ? ', ' + a.college : '') + ')') });
  const failed = out.people.actions.filter((a) => a.error);
  if (failed.length) sections.push({ title: 'Team steps that did not go through (they are retried tomorrow)', items: failed.map((a) => (a.name || a.id) + ': ' + a.kind.replace(/_/g, ' ')) });
  if (dueStipends.length) sections.push({ title: 'Team payments due (pay by UPI, then mark paid in Admin > Team)', items: dueStipends.map((d) => d.name + ': Rs ' + d.amount + ' for ' + d.period + (d.upi ? ' (UPI on file)' : ' (no UPI yet; they add it at /work/)')) });

  /* accounting: close last month once, in the first three days */
  const last = prevMonth(today.slice(0, 7));
  out.pnl = await getJ(env, 'pnl:' + last, null);
  if (!out.pnl && Number(today.slice(8)) <= 3 && !dry) {
    out.pnl = await closeMonth(env, last, cfg, deps);
    await putJ(env, 'pnl:' + last, out.pnl);
    try { if (env.RECORDS) await env.RECORDS.put('books/' + last + '/pnl.json', JSON.stringify(out.pnl, null, 2), { httpMetadata: { contentType: 'application/json' } }); } catch (_) { /* KV copy is enough */ }
    await (deps.sendMail || sendMail)(env, { to: FOUNDER, subject: 'RoamWise P&L ' + last + ': ' + (out.pnl.netProfit >= 0 ? 'profit' : 'loss') + ' Rs ' + Math.abs(out.pnl.netProfit).toLocaleString('en-IN'), text: pnlText(out.pnl) });
  }
  /* GST threshold watch from closed months of this financial year */
  const fy = fyOf(today), months = [];
  for (let m = fy + '-04'; m <= last; m = m.slice(5) === '12' ? (Number(m.slice(0, 4)) + 1) + '-01' : m.slice(0, 5) + String(Number(m.slice(5)) + 1).padStart(2, '0')) months.push(m);
  let turnover = 0; for (const m of months) { const p = await getJ(env, 'pnl:' + m, null); if (p) turnover += Number(p.revenue) || 0; }
  out.gst = gstWatch(turnover, cfg.compliance);
  if (out.gst && out.gst.level !== 'ok') sections.push({ title: 'GST registration', sig: out.gst.level, urgent: out.gst.level === 'register_now', items: ['Turnover this financial year (closed months) is Rs ' + turnover.toLocaleString('en-IN') + ', ' + out.gst.pct + '% of the Rs ' + (out.gst.threshold / 100000) + ' lakh threshold. ' + (out.gst.level === 'register_now' ? 'Ask your CA to register for GST now, then set GST registered in Admin > Autopilot.' : 'Start collecting documents for GST registration.')] });

  /* compliance */
  const done = await getJ(env, 'autopilot:done', {});
  out.compliance = await relevantCompliance(env, complianceDue(today, cfg.compliance, done, 7), today);
  if (out.compliance.length) sections.push({ title: 'Compliance due (mark done in Admin > Autopilot)', sig: out.compliance.map((c) => c.id).join(','), daily: out.compliance.some((c) => c.inDays === 0 || c.inDays === 1), urgent: out.compliance.some((c) => c.overdue || c.inDays <= 1), items: out.compliance.map((c) => (c.overdue ? 'OVERDUE ' : 'In ' + c.inDays + ' day(s) ') + c.due + ': ' + c.title + ' (' + c.who + ')' + (c.why ? ' ' + c.why : '')) });
  /* Paid AI credits switch themselves off after the monthly price-review date (lib/ai-credit-policy.js). When the
   * feature is on, say so a week ahead instead of letting it lapse unnoticed. */
  if (env.AI_CREDITS_ENABLED === 'true') {
    const until = new Date(AI_CREDIT_RATES_UNTIL).toISOString().slice(0, 10), left = Math.ceil((AI_CREDIT_RATES_UNTIL - nowMs) / 86400000);
    out.aiRates = { until, daysLeft: left };
    if (left <= 7) sections.push({ title: 'Paid AI credits: monthly price check', sig: until + (left <= 0 ? ':off' : ''), urgent: left <= 0, daily: left === 1,
      items: [left > 0 ? 'The published AI prices are valid until ' + until + ' (' + left + ' day(s) left). After that, paid AI answers and top-ups stop by themselves until the model prices and the exchange rate are re-checked and the date is renewed.'
        : 'The price-check date (' + until + ') has passed, so paid AI answers and top-ups are switched off; balances are safe. Re-check the model prices and the exchange rate, then renew the rate card.'] });
  }
  if (cfg.compliance.entity === 'unknown') sections.push({ title: 'Setup', items: ['Set your business type (proprietorship, LLP or private limited) in Admin > Autopilot so the ROC dates are right.'] });

  /* AI models: the dated list in lib/model-register.mjs. Ask for a re-check once it is over five weeks old, and say at
   * once if the code still names a model its maker has switched off. Nothing here calls a model or changes routing. */
  out.models = registerReview(today);
  const modelNote = reviewSection(out.models);
  if (modelNote) sections.push(modelNote);

  /* backups: the weekly job copies each encrypted backup into the records bucket. List the names once a day (no file is
   * opened) and say so when none is there, the newest is late, or it is far smaller than the one before. */
  try {
    const objs = deps.backups ? await deps.backups() : (env.RECORDS && typeof env.RECORDS.list === 'function' ? await listBackups(env.RECORDS) : null);
    if (objs) {
      out.backup = backupWatch(objs, today); const b = backupSection(out.backup); if (b) sections.push(b);
      /* Keep a fixed number of copies (lib/backup-watch.mjs: 13 weeks, then monthly for two years, then yearly). Old files
       * are removed only while the newest backup is healthy, a few per run, and never when BACKUP_PRUNE is 'false'. */
      if (out.backup.level === 'ok' && env.BACKUP_PRUNE !== 'false' && env.RECORDS && typeof env.RECORDS.delete === 'function') {
        const plan = retentionPlan(objs, today);
        out.backup.kept = plan.keep.length; out.backup.removed = [];
        if (!dry) for (const key of plan.drop) { try { await env.RECORDS.delete(key); out.backup.removed.push(key); } catch (_) { /* tried again tomorrow */ } }
        else out.backup.wouldRemove = plan.drop;
      }
    }
  } catch (_) { /* the bucket could not be listed today; tomorrow's run tries again */ }

  /* storage budget, Mondays: add up what the two buckets hold (names and sizes only) and give an early notice at 15% of
   * the free allowance, so storage never becomes a bill or an emergency. */
  if (new Date(nowMs + 19800000).getUTCDay() === 1) {
    try {
      const use = deps.storage ? await deps.storage() : {};
      if (!deps.storage) for (const [name, b] of [['records', env.RECORDS], ['uploads', env.MEDIA]]) if (b && typeof b.list === 'function') use[name] = await bucketUse(b);
      if (Object.keys(use).length) { out.storage = use; const note = storageNote(use); if (note) sections.push(note); }
    } catch (_) { /* a bucket could not be listed; next Monday tries again */ }
  }

  /* horizon: reviews by cadence, events coming up, 13-week cash, fraud (lib/horizon.mjs) */
  const reviewed = await getJ(env, 'horizon:reviewed', {});
  out.reviews = reviewsDue(today, reviewed, { within: 7 });
  out.events = eventsAhead(today, 30);
  out.milestones = milestonesAhead(today, 30);
  out.hazards = hazardsNow(today);
  /* a long-range deadline gets one notice on the day its preparation window opens (then it lives in the Monday list) */
  for (const m of out.milestones.filter((x) => x.phase === 'prepare now')) {
    if (await env.RW_KV.get('horizon:ms:' + m.id)) continue;
    sections.push({ title: 'Long-range deadline: time to start preparing', daily: true, items: [m.on + (m.approx ? ' (target)' : '') + ': ' + m.title + '. ' + m.todo + '.'] });
    if (!dry) await env.RW_KV.put('horizon:ms:' + m.id, today);
  }
  const closed = []; for (let i = 1, m = last; i <= 24; i++, m = prevMonth(m)) { const p = await getJ(env, 'pnl:' + m, null); if (p) closed.push(p); }
  out.season = seasonShape(closed);
  try {
    const cap = await capitalState(env);
    const listed = (cap.costs || []).reduce((a, c) => a + (Number(c.monthly) || 0), 0);
    const recent = closed.slice(0, 3), avgIn = recent.length ? recent.reduce((a, p) => a + (Number(p.grossProfit) || 0), 0) / recent.length : 0;
    const dues = (await (env.DB ? rows(env.DB, "SELECT amount FROM team_pay WHERE status = 'due'") : null) || []).map((d) => ({ date: today, amount: d.amount, what: 'team pay' }));
    out.cash = cashForecast({ today, balance: cap.balance, monthlyCost: listed || (cap.lastEval && cap.lastEval.monthly) || 0, monthlyIn: Math.max(0, avgIn), idx: out.season.idx, dues, floor: cap.floor || 0 });
    if (out.cash.firstShort) sections.push({ title: 'Cash in the next 13 weeks', sig: out.cash.firstShort, urgent: out.cash.firstShort <= istDay(nowMs + 28 * 86400000), items: ['On current costs and the season, cash falls under your floor in the week of ' + out.cash.firstShort + ' (lowest about Rs ' + Math.round(out.cash.low).toLocaleString('en-IN') + '). Cut an avoidable cost, chase dues, or line up funding now (Admin > Capital).'] });
  } catch (_) { out.cash = null; }
  try {
    const apps = await fsList('onboarding');
    const accounts = apps.map((a) => ({ id: a.id || a.appId || a.uid, phone: a.phone, email: a.email, handle: a.handle, createdAt: a.createdAt }));
    const pays = await fsList('payments');
    const refunds = pays.filter((p) => p && p.refundedAt).map((p) => ({ email: p.email || p.customerEmail, at: p.refundedAt }));
    out.fraud = fraudSignals({ accounts, refunds, today });
    if (out.fraud.length) sections.push({ title: 'Possible fraud to look at (nothing was blocked)', items: out.fraud.map((f) => f.kind.replace(/_/g, ' ') + ': ' + f.count + ' (' + f.hint + ')') });
  } catch (_) { out.fraud = null; }
  const monday = new Date(nowMs + 19800000).getUTCDay() === 1;
  if (monday) {
    /* Uttarakhand's 2026 tourism rules require every stay to be registered with the state; hosts declare the number
     * on the join form or their partner page. Count the gaps once a week (one read of the partners collection). */
    try {
      const partners = (await fsList('partners')).filter((p) => p && !['suspended', 'rejected'].includes(p.status));
      const missing = partners.filter((p) => !String(p.tourismRegNo || '').trim()).length;
      out.stayRegistration = { total: partners.length, missing };
      if (missing) sections.push({ title: 'Stay registration numbers', sig: missing + '/' + partners.length, items: [missing + ' of ' + partners.length + ' property accounts have no state tourism or homestay registration number on record. Uttarakhand\'s 2026 rules require every stay to be registered: ask hosts to add the number on their partner page, and check the certificate before giving the Verified badge.'] });
    } catch (_) { /* Firestore not configured */ }
  }
  if (monday) sections.push({ title: 'Week ahead', daily: true, items: weekAhead(today, { compliance: await relevantCompliance(env, complianceDue(today, cfg.compliance, done, 14), today), reviews: out.reviews, events: out.events, milestones: out.milestones }) });
  else if (out.reviews.some((r) => r.overdue)) sections.push({ title: 'Reviews overdue (mark reviewed in Admin > Autopilot)', items: out.reviews.filter((r) => r.overdue).map((r) => r.title + ' (' + r.cadence + ', due ' + r.due + ')') });

  /* watch what other automations could not finish */
  try {
    const apps = await fsList('onboarding');
    const review = apps.filter((a) => a.stage === 'review');
    if (review.length) {
      const oldest = review.map((a) => a.updatedAt || a.createdAt).filter(Boolean).sort()[0];
      const waiting3 = !!(oldest && nowMs - Date.parse(oldest) > 3 * 86400000);
      sections.push({ title: 'Partner applications that need a person', sig: review.length + ':' + (oldest || ''), daily: waiting3, urgent: waiting3, items: [review.length + ' waiting in Admin > Onboarding (oldest ' + (oldest ? oldest.slice(0, 10) : 'unknown') + '). The rest went live by themselves.'] });
    }
  } catch (_) { /* Firestore not configured */ }
  try {
    const s = await capitalState(env);
    if (s.lastLevel && ['short', 'critical'].includes(s.lastLevel)) sections.push({ title: 'Cash', sig: s.lastLevel, urgent: true, items: ['Capital guard says ' + s.lastLevel + ': ' + ((s.lastEval && s.lastEval.reasons) || []).slice(0, 2).join(' ')] });
  } catch (_) { /* not set up */ }
  try {
    const run = await env.RW_KV.get('payrun:' + today.slice(0, 7), 'json');
    const wait = run && Array.isArray(run.lines) ? run.lines.filter((l) => ['needs_approval', 'manual'].includes(l.status)).length : 0;
    if (wait) sections.push({ title: 'Payouts', sig: String(wait), items: [wait + ' creator/partner payout(s) wait for your approval in Admin > Payrun.'] });
  } catch (_) { /* none */ }

  /* company memory: in the first days of April, the financial year just ended becomes a letter kept for good */
  const dom = Number(today.slice(8));
  if (today.slice(5, 7) === '04' && dom >= 4 && dom <= 10 && !dry) {
    const fyPrev = fyOf(today) - 1;
    if (!(await env.RW_KV.get('chronicle:' + fyPrev + ':letter'))) {
      const pnls = []; for (const m of fyMonths(fyPrev)) { const p = await getJ(env, 'pnl:' + m, null); if (p) pnls.push(p); }
      let people = null;
      if (env.DB) {
        const from = fyPrev + '-04-01', to = (fyPrev + 1) + '-03-31';
        const j = await rows(env.DB, 'SELECT COUNT(*) AS n FROM team_members WHERE start_date >= ? AND start_date <= ?', from, to);
        const al = await rows(env.DB, "SELECT COUNT(*) AS n FROM team_members WHERE status = 'alumni' AND last_day >= ? AND last_day <= ?", from, to);
        if (j && al) people = { joined: Number((j[0] || {}).n) || 0, alumni: Number((al[0] || {}).n) || 0 };
      }
      const review = yearInReview({ fyStart: fyPrev, pnls, decisions: await getJ(env, 'chronicle:' + fyPrev + ':decisions', []), reviewed, people });
      const letter = yearLetter(review, { eventsNext: eventsAhead(today, 365).slice(0, 5), milestonesNext: milestonesAhead(today, 365).slice(0, 5) });
      await putJ(env, 'chronicle:' + fyPrev + ':letter', review);
      try { if (env.RECORDS) { await env.RECORDS.put('chronicle/' + review.fy + '.json', JSON.stringify(review, null, 2), { httpMetadata: { contentType: 'application/json' } }); await env.RECORDS.put('chronicle/' + review.fy + '.txt', letter, { httpMetadata: { contentType: 'text/plain; charset=utf-8' } }); } } catch (_) { /* KV copy is enough */ }
      await (deps.sendMail || sendMail)(env, { to: FOUNDER, subject: 'RoamWise year in review ' + review.fy, text: letter });
      out.chronicle = review.fy;
    }
  }
  out.continuity = await runContinuity(env, nowMs, deps, { compliance: out.compliance, cashShort: out.cash && out.cash.firstShort }, dry);
  if (out.continuity.stage === 'handover') sections.unshift({ title: 'Continuity: safe mode is on', daily: true, urgent: true, items: ['The founder has not checked in for ' + out.continuity.days + ' days. Stewards have the handover pack. One founder check-in reverses this.'] });
  out.sections = sections;
  const pick = digestDue(sections, await getJ(env, 'autopilot:mailed', {}), today);
  out.digest = digest(today, pick.due);
  if (!dry) {
    await putJ(env, 'autopilot:last', out);
    if (out.digest && cfg.digest.email && !(await env.RW_KV.get('autopilot:digest:' + today))) {
      await (deps.sendMail || sendMail)(env, { to: FOUNDER, subject: out.digest.subject, text: out.digest.text });
      if (out.continuity && out.continuity.handedOverAt) { for (const st of cleanContinuity(await getJ(env, 'continuity:cfg', {})).stewards) await (deps.sendMail || sendMail)(env, { to: st.email, subject: out.digest.subject, text: out.digest.text }); }
      await env.RW_KV.put('autopilot:digest:' + today, '1', { expirationTtl: 3 * 86400 });
      await putJ(env, 'autopilot:mailed', pick.mailed);
    }
  }
  return out;
}

/* ---------- routes ---------- */
/* Share buttons under a certificate (29 Dec 2026): add it to LinkedIn in one tap, or share the verified link. */
export function certShare(m, url) {
  const d = String(m.last_day || m.end_date || ''), title = 'Internship · ' + (m.role_title || 'Intern') + ' at RoamWise';
  const li = 'https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME&name=' + encodeURIComponent(title) + '&organizationName=RoamWise'
    + (/^\d{4}-\d{2}/.test(d) ? '&issueYear=' + d.slice(0, 4) + '&issueMonth=' + Number(d.slice(5, 7)) : '') + '&certUrl=' + encodeURIComponent(url);
  const text = 'I completed my ' + (m.role_title || 'internship') + ' at RoamWise, a Himalayan travel startup from Almora. Verified certificate: ' + url;
  const btn = 'display:inline-block;margin:6px;padding:12px 18px;border-radius:999px;font:700 15px system-ui;text-decoration:none;';
  return '<p style="text-align:center;margin:18px 0 40px"><a style="' + btn + 'background:#0A66C2;color:#fff" href="' + esc(li) + '" rel="noopener">Add to LinkedIn</a>'
    + '<a style="' + btn + 'background:#25D366;color:#fff" href="' + esc('https://wa.me/?text=' + encodeURIComponent(text)) + '" rel="noopener">Share on WhatsApp</a>'
    + '<a style="' + btn + 'background:#14141C;color:#fff" href="' + esc('https://www.linkedin.com/sharing/share-offsite/?url=' + encodeURIComponent(url)) + '" rel="noopener">Post on LinkedIn</a></p>';
}
async function certificate(request, env, nowMs) {
  const u = new URL(request.url), id = String(u.searchParams.get('m') || '').slice(0, 40), k = String(u.searchParams.get('k') || '');
  const page = (body, status = 200) => new Response('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>RoamWise certificate</title><style>body{margin:0;background:#F4F1EA;font:16px/1.6 Georgia,serif;color:#14141C}.c{max-width:760px;margin:30px auto;background:#fff;border:3px double #C9A25B;padding:48px 40px;text-align:center}h1{font-size:30px;margin:.2em 0}small{color:#6a5a40}.n{font-size:26px;font-weight:700;margin:.6em 0}@media print{body{background:#fff}.c{margin:0}}</style></head><body>' + body + '</body></html>', { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  if (!env.DB || !(await verifyLink(env.WALLET_LINK_SECRET || '', 'cert', id, k, nowMs))) return page('<div class="c"><h1>Certificate not found</h1><p>This link is not valid. Ask the holder for the link in their email.</p></div>', 404);
  const m = ((await rows(env.DB, 'SELECT name, role_title, track, start_date, last_day, end_date, status FROM team_members WHERE id = ?', id)) || [])[0];
  if (!m || m.status !== 'alumni') return page('<div class="c"><h1>Certificate not found</h1></div>', 404);
  return page('<div class="c"><small>ROAMWISE · ALMORA, UTTARAKHAND</small><h1>Certificate of Internship</h1><p>This certifies that</p><div class="n">' + esc(m.name) + '</div><p>completed an internship at RoamWise as <b>' + esc(m.role_title || 'Intern') + '</b> (' + esc(m.track || 'general') + ')<br>from <b>' + esc(m.start_date || '') + '</b> to <b>' + esc(m.last_day || m.end_date || '') + '</b>.</p><p style="margin-top:36px">Mohit Pandey<br><small>Founder, RoamWise · roamwise.co.in</small></p><p><small>Verified: this page is served by RoamWise from its own records (certificate ' + esc(id) + ').</small></p></div>' + certShare(m, request.url));
}

export async function handleAutopilot(request, env, path, deps = {}, nowMs = Date.now()) {
  if (path === 'team/certificate' && request.method === 'GET') return certificate(request, env, nowMs);
  if (path === 'autopilot/heartbeat' && request.method === 'GET') {
    const last = env.RW_KV ? await getJ(env, 'autopilot:last', null) : null, at = last && last.at ? Date.parse(last.at) : 0;
    const ageHours = at ? Math.round((nowMs - at) / 36e5) : null;
    return json({ ok: true, lastRun: at ? new Date(at).toISOString() : null, ageHours, stale: ageHours !== null && ageHours > 48 });
  }
  if (path === 'continuity/checkin' && (request.method === 'GET' || request.method === 'POST')) {
    /* Mail scanners open links by themselves, and a silent founder must never be "checked in" by a robot: the emailed
     * link only shows a button, and pressing it (a POST) records the check-in. */
    const k = String(new URL(request.url).searchParams.get('k') || '');
    const ok = !!(env.RW_KV && await verifyLink(env.WALLET_LINK_SECRET || '', 'checkin', 'founder', k, nowMs));
    const done = ok && request.method === 'POST';
    if (done) await checkIn(env, nowMs, 'email link');
    const inner = !ok ? '<h1>Link expired</h1><p>Open Admin &gt; Autopilot to check in instead.</p>'
      : done ? '<h1>Thank you</h1><p>Check-in recorded. RoamWise carries on as normal.</p>'
        : '<h1>RoamWise check-in</h1><p>Press the button to confirm you are around.</p><form method="post"><button style="font:600 18px system-ui;padding:14px 28px;border-radius:999px;border:0;background:#D7A84E;color:#10162A">I am here</button></form>';
    return new Response('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>RoamWise</title><body style="font:18px system-ui;margin:40px;text-align:center">' + inner + '</body>', { status: ok ? 200 : 400, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } });
  }

  if (!env.RW_KV) return json({ error: 'unavailable' }, 503);
  const auth = await requireAdmin(request, env, deps);
  if (auth.error) return auth.error;
  let body = {};
  if (request.method === 'POST') { try { body = await request.json(); } catch (_) { body = {}; } }
  const ccfg = await getJ(env, 'continuity:cfg', {});
  const isFounder = !ccfg.founderUid || ccfg.founderUid === auth.uid;
  if (path === 'admin/autopilot/checkin' && request.method === 'POST') {
    if (!isFounder) return json({ error: 'founder_only' }, 403);
    return json(await checkIn(env, nowMs, 'admin'));
  }
  if (path === 'admin/autopilot/continuity' && request.method === 'POST') {
    const cstate = await getJ(env, 'continuity:state', {});
    if (!isFounder && !cstate.handedOverAt) return json({ error: 'founder_only', message: 'Only the founder can change continuity settings.' }, 403);
    const next = { ...cleanContinuity({ ...cleanContinuity(ccfg), ...body }), founderUid: ccfg.founderUid || auth.uid };
    await putJ(env, 'continuity:cfg', next);
    if (isFounder) await checkIn(env, nowMs, 'settings');
    return json({ ok: true, continuity: { ...next, founderUid: undefined } });
  }
  if (path === 'admin/autopilot' && request.method === 'GET') {
    const cfg = await loadConfig(env), today = istDay(nowMs), fy = fyOf(today), done = await getJ(env, 'autopilot:done', {});
    const upcoming = (await relevantCompliance(env, [...complianceItems(fy, cfg.compliance), ...complianceItems(fy + 1, cfg.compliance)].filter((i) => i.due >= istDay(nowMs - 30 * 86400000) && i.due <= istDay(nowMs + 60 * 86400000)), today)).map((i) => ({ ...i, done: !!done[i.id] }));
    const pnl = []; let cursor;
    do { const pg = await env.RW_KV.list({ prefix: 'pnl:', cursor }); for (const k of pg.keys) { const p = await getJ(env, k.name, null); if (p) pnl.push(p); } cursor = pg.list_complete ? null : pg.cursor; } while (cursor);
    const reviewed = await getJ(env, 'horizon:reviewed', {});
    const horizon = { register: REGISTER.map((r) => ({ ...r, reviewedOn: reviewed[r.id] || null })), seasons: SEASONS, events: EVENTS, staff: AI_STAFF, milestones: MILESTONES, hazards: HAZARDS, hazardsNow: hazardsNow(today).map((h) => h.id), due: reviewsDue(today, reviewed, { within: 30 }), models: { list: MODELS, checkAt: CHECK_AT, review: registerReview(today) } };
    if (isFounder && ccfg.enabled) await checkIn(env, nowMs, 'admin page');
    const continuity = { ...cleanContinuity(ccfg), state: await getJ(env, 'continuity:state', {}), you: isFounder ? 'founder' : 'steward' };
    const years = []; let cur;
    do { const pg = await env.RW_KV.list({ prefix: 'chronicle:', cursor: cur }); for (const k of pg.keys) if (/:letter$/.test(k.name)) { const r = await getJ(env, k.name, null); if (r) years.push({ fy: r.fy, revenue: r.revenue, netProfit: r.netProfit, monthsClosed: r.monthsClosed, decisions: (r.decisions || []).length }); } cur = pg.list_complete ? null : pg.cursor; } while (cur);
    const chronicle = { fy: fyLabel(fy), decisions: (await getJ(env, 'chronicle:' + fy + ':decisions', [])).slice(-50).reverse(), years: years.sort((a, b) => b.fy.localeCompare(a.fy)) };
    return json({ ok: true, config: cfg, horizon, continuity, chronicle, last: await getJ(env, 'autopilot:last', null), compliance: upcoming, pnl: pnl.sort((a, b) => b.month.localeCompare(a.month)).slice(0, 24) });
  }
  if (path === 'admin/autopilot/run' && request.method === 'POST') {
    const out = await runAutopilot(env, { nowMs, dry: body.dry === true, deps });
    if (body.closeMonth && /^\d{4}-\d{2}$/.test(body.closeMonth)) { const p = await closeMonth(env, body.closeMonth, await loadConfig(env), deps); if (!body.dry) await putJ(env, 'pnl:' + p.month, p); out.pnl = p; }
    return json({ ok: true, run: out });
  }
  if (path === 'admin/autopilot/config' && request.method === 'POST') {
    const cur = await getJ(env, 'autopilot:cfg', {}), clean = {};
    const num = (v, lo, hi) => Math.min(hi, Math.max(lo, Math.round(Number(v))));
    if (body.interns && typeof body.interns === 'object') {
      const i = body.interns, c = {};
      if ('autoOffer' in i) c.autoOffer = i.autoOffer === true;
      for (const [k, lo, hi] of [['maxActive', 0, 50], ['offerDays', 1, 30], ['defaultMonths', 1, 12], ['startInDays', 0, 30], ['nudgeQuietDays', 1, 10], ['minNoteChars', 0, 500]]) if (k in i && Number.isFinite(Number(i[k]))) c[k] = num(i[k], lo, hi);
      clean.interns = { ...(cur.interns || {}), ...c };
    }
    if (body.compliance && typeof body.compliance === 'object') {
      const i = body.compliance, c = {};
      if (['proprietorship', 'llp', 'pvt_ltd', 'unknown'].includes(i.entity)) c.entity = i.entity;
      for (const k of ['gstRegistered', 'tds', 'taxAudit', 'advanceTax']) if (k in i) c[k] = i[k] === true;
      if ('gstThreshold' in i && Number(i.gstThreshold) > 0) c.gstThreshold = num(i.gstThreshold, 100000, 100000000);
      if ('domainRenewal' in i) c.domainRenewal = /^\d{4}-\d{2}-\d{2}$/.test(i.domainRenewal) ? i.domainRenewal : '';
      clean.compliance = { ...(cur.compliance || {}), ...c };
    }
    if (body.digest && typeof body.digest === 'object' && 'email' in body.digest) clean.digest = { email: body.digest.email === true };
    const next = { ...cur, ...clean };
    await putJ(env, 'autopilot:cfg', next);
    return json({ ok: true, config: mergeConfig(next) });
  }
  if (path === 'admin/autopilot/reviewed' && request.method === 'POST') {
    const id = String(body.id || ''); if (!REGISTER.some((r) => r.id === id)) return json({ error: 'bad_id' }, 400);
    const d = await getJ(env, 'horizon:reviewed', {}); d[id] = istDay(nowMs); await putJ(env, 'horizon:reviewed', d);
    return json({ ok: true, reviewed: d });
  }
  if (path === 'admin/autopilot/decision' && request.method === 'POST') {
    const fyNow = fyOf(istDay(nowMs)), key = 'chronicle:' + fyNow + ':decisions';
    const r = addDecision(await getJ(env, key, []), body.text, new Date(nowMs).toISOString(), isFounder ? 'founder' : 'steward');
    if (!r.ok) return json({ error: r.error, message: 'Write one or two plain sentences: what was decided and why.' }, 400);
    await putJ(env, key, r.list);
    return json({ ok: true, count: r.list.length });
  }
  if (path === 'admin/autopilot/done' && request.method === 'POST') {
    const id = String(body.id || '').slice(0, 80); if (!/^[a-z0-9]+:\d{4}-\d{2}-\d{2}$/.test(id)) return json({ error: 'bad_id' }, 400);
    const d = await getJ(env, 'autopilot:done', {}); if (body.undo) delete d[id]; else d[id] = istDay(nowMs);
    await putJ(env, 'autopilot:done', d);
    return json({ ok: true, done: d });
  }
  return json({ error: 'not_found' }, 404);
}
