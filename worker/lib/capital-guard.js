/* Capital guard (founder decision, 10 Dec 2026): know how much money RoamWise really has, warn early, and stop
 * avoidable spending when it runs short.
 *
 * Where the balance comes from (read-only; nothing here can move money):
 *   - HDFC InstaAlert emails. They go to the founder's Gmail; a Gmail filter forwards them to founder@roamwise.co.in,
 *     and .github/workflows/capital-sync.yml (hourly) reads the newest one and writes finance/capital-feed.json to R2.
 *   - Or the founder types the balance in Admin > Capital (roamwise.co.in/admin/capital/).
 *
 * What it checks, daily at 11:00 IST and whenever the balance changes:
 *   free cash  = bank balance - money held for others (guest wallets, partner payable, creator earnings: ledger:last)
 *   runway     = free cash / monthly costs (the founder's list in Admin > Capital)
 *   concern    : balance or free cash under the floor (default Rs 25,000), runway under 3 months,
 *                free cash below what is due this month, or the Qikink wallet refusing orders.
 * What it does when short (never a loan, never a transfer):
 *   - email + admin push with the gap, what is due, which costs are avoidable, and ranked ways to close the gap,
 *     with a ready-to-send loan enquiry and investor follow-up;
 *   - "hold": monthly creator/partner auto-payouts wait for the founder's approval (handlers/payrun.js).
 *     Money already owed to stay partners and paid shop orders are never held: that is other people's money.
 * Cancelling a subscription is the founder's click; the alert lists which ones are marked avoidable. */
import { alertFounder } from './qikink-wallet-alert.js';
import { json } from './http.js';

export const CAPITAL_KEY = 'finance/capital.json';
export const FEED_KEY = 'finance/capital-feed.json';
export const DEFAULTS = Object.freeze({ floor: 25000, runwayMonths: 3, autoHold: true });
const DAY = 864e5;
const rupees = (n) => (Number.isFinite(Number(n)) ? Math.round(Number(n)) : 0);
export const rs = (n) => '₹' + rupees(n).toLocaleString('en-IN');

/* An HDFC alert email/SMS text -> { balance, at? } or null. Reads only the AVAILABLE balance, never a debit amount. */
export function parseBankAlert(text) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const m = /(?:avl\.?|available|avail\.?|a\/c)\s*(?:bal(?:ance)?|bal\.)\b[^₹]{0,60}?(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t)
    || /(?:balance)\s*(?:is|:)?\s*(?:INR|Rs\.?|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i.exec(t);
  if (!m) return null;
  const balance = Number(m[1].replace(/,/g, ''));
  if (!Number.isFinite(balance)) return null;
  const d = /(\d{2})[-/](\d{2})[-/](\d{2,4})/.exec(t);
  let at = null;
  if (d) { const y = d[3].length === 2 ? '20' + d[3] : d[3]; const ms = Date.parse(y + '-' + d[2] + '-' + d[1] + 'T12:00:00+05:30'); if (Number.isFinite(ms)) at = new Date(ms).toISOString(); }
  return { balance: Math.round(balance), at };
}

/* Running balance (10 Dec 2026): HDFC sends a true balance only weekly; UPI and big debit/credit alerts carry just the
 * amount. Balance = the newest true figure (weekly HDFC mail, low-balance mail, or typed by the founder)
 * + every credit - every debit alerted after it. Each alert counts once (by id). */
export function estimateBalance(anchor, events) {
  if (!anchor || !Number.isFinite(Number(anchor.balance))) return null;
  const from = Date.parse(anchor.at || 0), seen = new Set();
  let bal = rupees(anchor.balance), lastAt = anchor.at, n = 0;
  for (const e of (events || []).slice().sort((a, b) => String(a.at).localeCompare(String(b.at)))) {
    if (!e || e.kind !== 'txn' || !(Date.parse(e.at) > from) || seen.has(e.id)) continue;
    seen.add(e.id); bal += rupees(e.amount); lastAt = e.at; n++;
  }
  return { balance: bal, at: lastAt, txns: n };
}

/* Monthly spend estimated from the account's own debit alerts (founder, 10 Dec 2026: costs are not fixed yet).
 * Needs at least 21 days of alerts; scaled to 30 days. Debits under the alert limit that are not UPI are missed,
 * so this runs a little low; the weekly true balance keeps the balance itself right. */
export function burnEstimate(log, nowMs = Date.now()) {
  const rows = (log || []).filter((e) => e && Date.parse(e.at) > nowMs - 60 * DAY);
  if (!rows.length) return null;
  const first = Math.min(...rows.map((e) => Date.parse(e.at))), span = (nowMs - first) / DAY;
  if (span < 21) return null;
  const days = Math.min(span, 60), out = rows.filter((e) => e.amount < 0 && Date.parse(e.at) >= nowMs - days * DAY).reduce((a, e) => a - e.amount, 0);
  return Math.round(out / days * 30);
}

export function normCosts(list) {
  return (Array.isArray(list) ? list : []).slice(0, 60).map((c) => ({
    name: String(c && c.name || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 60),
    monthly: Math.max(0, rupees(c && c.monthly)),
    essential: !(c && c.essential === false),
  })).filter((c) => c.name && c.monthly > 0);
}

/* Pure: the state + held-for-others + due-this-month -> { level, reasons, freeCash, runway, ... }.
 * level: ok | watch | short | critical | unknown */
export function evaluate(state, { heldForOthers = 0, dueThisMonth = 0, qikinkShort = false, nowMs = Date.now() } = {}) {
  const s = { ...DEFAULTS, ...(state || {}) };
  if (!Number.isFinite(Number(s.balance))) return { level: 'unknown', reasons: ['No bank balance yet. Type today\'s balance in Admin > Capital, or wait for the weekly HDFC balance mail.'], stale: true };
  const costs = normCosts(s.costs), listed = costs.reduce((a, c) => a + c.monthly, 0), avoidable = costs.filter((c) => !c.essential);
  const burn = listed ? null : burnEstimate(s.txnLog, nowMs), monthly = listed || burn || 0;
  const freeCash = rupees(s.balance) - rupees(heldForOthers);
  const runway = monthly > 0 ? Math.max(0, freeCash) / monthly : null;
  const ageDays = s.balanceAt ? (nowMs - Date.parse(s.balanceAt)) / DAY : Infinity;
  const reasons = []; let score = 0;
  if (rupees(s.balance) < s.floor) { reasons.push('Bank balance ' + rs(s.balance) + ' is under your ' + rs(s.floor) + ' floor.'); score = Math.max(score, 3); }
  else if (freeCash < s.floor) { reasons.push('Free cash ' + rs(freeCash) + ' (after ' + rs(heldForOthers) + ' held for guests, partners and creators) is under ' + rs(s.floor) + '.'); score = Math.max(score, 2); }
  if (freeCash < rupees(dueThisMonth)) { reasons.push('Free cash cannot cover ' + rs(dueThisMonth) + ' due this month.'); score = Math.max(score, 3); }
  if (runway !== null && runway < s.runwayMonths) { reasons.push('Runway is ' + runway.toFixed(1) + ' months (' + (burn ? 'spending about ' : 'costs ') + rs(monthly) + '/month' + (burn ? ', estimated from account debits' : '') + '); target ' + s.runwayMonths + '.'); score = Math.max(score, runway < 1 ? 3 : 2); }
  if (s.lowAlertAt && nowMs - Date.parse(s.lowAlertAt) < 3 * DAY && (!s.anchor || Date.parse(s.lowAlertAt) >= Date.parse(s.anchor.at) - 60e3)) { reasons.push('HDFC says the balance fell below your alert limit (' + String(s.lowAlertAt).slice(0, 10) + ').'); score = Math.max(score, 3); }
  if (qikinkShort) { reasons.push('Qikink wallet is refusing paid orders for balance.'); score = Math.max(score, 2); }
  if (ageDays > 9) { reasons.push('Balance is ' + (Number.isFinite(ageDays) ? Math.floor(ageDays) + ' days' : 'of unknown') + ' old: check the HDFC alert forwarding.'); score = Math.max(score, 1); }
  if (runway === null) reasons.push('Runway appears after about 3 weeks of account alerts (estimated spending), or add monthly costs in Admin > Capital.');
  const level = ['ok', 'watch', 'short', 'critical'][score];
  const gap = Math.max(0, s.floor - freeCash, rupees(dueThisMonth) - freeCash, runway !== null ? Math.ceil(s.runwayMonths * monthly - Math.max(0, freeCash)) : 0);
  return { level, reasons, burnEstimated: !!burn, balance: rupees(s.balance), balanceAt: s.balanceAt || null, heldForOthers: rupees(heldForOthers), freeCash, monthly, runway, dueThisMonth: rupees(dueThisMonth), gap, avoidable, hold: !!s.autoHold && score >= 2 };
}

/* Ranked ways to close a gap, smallest/fastest first. Programmes are named so the founder can check eligibility;
 * nothing here applies for anything. */
export function fundingOptions(gap) {
  const o = [
    { id: 'revenue', when: 0, title: 'Pull revenue forward', how: 'Push Founder Pro seats and a shop offer (ROAMWISE10) to your lists; chase unpaid partner invoices.' },
    { id: 'founder', when: 0, title: 'Founder top-up (owner capital)', how: 'Transfer from your own account to the HDFC current account and record it as capital, not revenue.' },
    { id: 'cut', when: 0, title: 'Cut avoidable costs', how: 'Cancel the subscriptions marked avoidable in Admin > Capital.' },
    { id: 'od', when: 50000, title: 'Overdraft / working-capital line from HDFC', how: 'Ask your HDFC relationship manager about an overdraft or a CGTMSE-backed collateral-free business loan.' },
    { id: 'mudra', when: 50000, title: 'PM Mudra Yojana loan', how: 'Collateral-free micro-enterprise loan through your bank; check the current category limits and your eligibility.' },
    { id: 'rbf', when: 200000, title: 'Revenue-based financing', how: 'Repaid from future revenue; only sensible once monthly sales are steady.' },
    { id: 'investors', when: 300000, title: 'Close an angel / seed cheque', how: 'Follow up the investor and incubator conversations already open; offer a smaller first close.' },
    { id: 'grants', when: 300000, title: 'Startup grants and seed funds', how: 'Startup India Seed Fund and state startup schemes need DPIIT recognition (after incorporation); incubators can apply with you.' },
  ];
  return o.filter((x) => gap >= x.when || x.when === 0);
}

export function drafts(ev) {
  return {
    loan: ['Subject: Working-capital enquiry for my HDFC current account', '', 'Hello,', '',
      'I run RoamWise (roamwise.co.in), a travel platform from Almora, on my HDFC current account. I am looking for a working-capital facility of about ' + rs(Math.max(ev.gap, 100000)) + ' (overdraft or a CGTMSE-backed business loan).',
      'Could you tell me which options I qualify for and what documents you need? I can share statements, my Udyam certificate and GST status.', '', 'Thank you,', 'Mohit Pandey', 'Founder, RoamWise'].join('\n'),
    investor: ['Subject: RoamWise — quick update and a smaller first close', '', 'Hi,', '',
      'A short update from RoamWise: live on the web and Play Store, with stays, creators and the shop growing. To keep momentum we are opening a smaller first close of the seed round.',
      'Would you have 20 minutes this week? Deck: https://roamwise.co.in/deck', '', 'Best,', 'Mohit'].join('\n'),
  };
}

export function reportText(ev, nowMs = Date.now()) {
  const L = [];
  L.push('Capital check — ' + new Date(nowMs).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' }), '');
  L.push('Bank balance: ' + rs(ev.balance) + (ev.balanceAt ? ' (as of ' + String(ev.balanceAt).slice(0, 10) + ')' : ''));
  L.push('Held for guests, partners and creators: ' + rs(ev.heldForOthers));
  L.push('Free cash: ' + rs(ev.freeCash));
  if (ev.monthly) L.push('Monthly costs: ' + rs(ev.monthly) + ' · runway ' + (ev.runway === null ? '—' : ev.runway.toFixed(1) + ' months'));
  if (ev.dueThisMonth) L.push('Due this month: ' + rs(ev.dueThisMonth));
  L.push('', 'Why this alert:', ...ev.reasons.map((r) => '- ' + r));
  if (ev.gap) L.push('', 'Gap to close: ' + rs(ev.gap));
  if (ev.hold) L.push('', 'Hold is ON: monthly creator/partner auto-payouts now wait for your approval. Stay-partner money and paid shop orders are not held.');
  if (ev.avoidable && ev.avoidable.length) L.push('', 'Avoidable costs you can cancel (' + rs(ev.avoidable.reduce((a, c) => a + c.monthly, 0)) + '/month):', ...ev.avoidable.map((c) => '- ' + c.name + ' ' + rs(c.monthly) + '/month'));
  L.push('', 'Ways to close it (fastest first):', ...fundingOptions(ev.gap).map((o, i) => (i + 1) + '. ' + o.title + ' — ' + o.how));
  const d = drafts(ev);
  L.push('', '--- Ready loan enquiry (edit, then send to your HDFC RM) ---', d.loan, '', '--- Ready investor follow-up ---', d.investor);
  return L.join('\n');
}

/* ---------- storage + cron ---------- */
export async function readState(env) {
  try { const o = env.RECORDS && await env.RECORDS.get(CAPITAL_KEY); if (o) return { ...DEFAULTS, ...JSON.parse(await o.text()) }; } catch (_) { /* fall through */ }
  return { ...DEFAULTS };
}
export const writeState = (env, s) => env.RECORDS.put(CAPITAL_KEY, JSON.stringify(s), { httpMetadata: { contentType: 'application/json' } });

/* Is the payout hold on right now? (handlers/payrun.js asks before sending auto-payouts.) */
export async function capitalHoldActive(env) {
  try { const s = await readState(env); return !!(s.hold && s.hold.on); } catch (_) { return false; }
}

async function context(env, nowMs) {
  let heldForOthers = 0, dueThisMonth = 0, qikinkShort = false;
  try { const l = env.RW_KV && await env.RW_KV.get('ledger:last', 'json'); if (l && l.accounts) heldForOthers = rupees(l.accounts.heldForOthers); } catch (_) { /* unknown -> 0 */ }
  try {
    const month = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit' }).format(new Date(nowMs));
    const run = env.RW_KV && await env.RW_KV.get('payrun:' + month, 'json');
    if (run && Array.isArray(run.lines)) dueThisMonth = run.lines.filter((l) => ['ready', 'manual', 'needs_approval', 'sent'].includes(l.status)).reduce((a, l) => a + rupees(l.net), 0);
  } catch (_) { /* none */ }
  try { const q = env.RW_KV && await env.RW_KV.get('qkwallet:waiting', 'json'); qikinkShort = Array.isArray(q) && q.length > 0; } catch (_) { /* none */ }
  return { heldForOthers, dueThisMonth, qikinkShort, nowMs };
}

/* Take the email feed (written by capital-sync.yml): newest true balance + transactions since -> running balance. */
async function mergeFeed(env, s) {
  try {
    const o = await env.RECORDS.get(FEED_KEY); if (!o) return false;
    const f = JSON.parse(await o.text());
    const events = Array.isArray(f.events) ? f.events : [];
    if (!events.length && Number.isFinite(Number(f.balance)) && f.at) events.push({ kind: 'balance', balance: f.balance, at: f.at, id: 'legacy' });
    const anchors = events.filter((e) => (e.kind === 'balance' || e.kind === 'low') && Number.isFinite(Number(e.balance)));
    const newest = anchors[anchors.length - 1];
    if (newest && (!s.anchor || Date.parse(newest.at) > Date.parse(s.anchor.at))) s.anchor = { balance: rupees(newest.balance), at: newest.at, source: newest.source === 'manual' ? 'manual' : 'hdfc-email' };
    const low = events.filter((e) => e.kind === 'low').pop();
    if (low && (!s.lowAlertAt || Date.parse(low.at) > Date.parse(s.lowAlertAt))) s.lowAlertAt = low.at;
    const known = new Set((s.txnLog || []).map((e) => e.id));
    s.txnLog = [...(s.txnLog || []), ...events.filter((e) => e.kind === 'txn' && e.id && !known.has(e.id)).map((e) => ({ id: e.id, at: e.at, amount: rupees(e.amount) }))]
      .filter((e) => Date.parse(e.at) > Date.now() - 90 * DAY).slice(-1000);
    const est = estimateBalance(s.anchor, events);
    if (!est) return false;
    const changed = est.balance !== s.balance || est.at !== s.balanceAt;
    Object.assign(s, { balance: est.balance, balanceAt: est.at, source: s.anchor.source === 'manual' ? 'manual + alerts' : 'hdfc-email', txnsSinceAnchor: est.txns, events: events.slice(-60) });
    if (changed) s.history = [...(s.history || []), { at: est.at, balance: est.balance, source: s.source }].slice(-120);
    return changed;
  } catch (_) { return false; }
}

/* Hourly from the Worker cron. Alerts when the level gets worse, and once a day while short or critical;
 * a Monday summary either way. Never moves money. */
export async function runCapitalGuard(env, nowMs = Date.now(), deps = {}) {
  if (!env || !env.RECORDS) return { off: true };
  const s = await readState(env);
  const merged = await mergeFeed(env, s);
  const ev = evaluate(s, await context(env, nowMs));
  const rank = { unknown: 0, ok: 0, watch: 1, short: 2, critical: 3 };
  const prev = s.lastLevel || 'ok', worse = rank[ev.level] > rank[prev];
  const lastAlert = s.alertedAt ? Date.parse(s.alertedAt) : 0;
  const ist = new Date(nowMs + 5.5 * 3600e3), monday = ist.getUTCDay() === 1 && ist.getUTCHours() === 11;
  const daily = rank[ev.level] >= 2 && nowMs - lastAlert > 20 * 3600e3 && ist.getUTCHours() === 11;
  const weekly = monday && nowMs - lastAlert > 6 * DAY;
  let alerted = [];
  if (ev.level !== 'unknown' && (worse || daily || weekly || deps.force)) {
    const subject = { ok: 'Capital OK', watch: 'Capital: keep an eye', short: 'Capital short', critical: 'Capital CRITICAL' }[ev.level] + ' — free cash ' + rs(ev.freeCash) + (ev.gap ? ', gap ' + rs(ev.gap) : '');
    alerted = await (deps.alert || alertFounder)(env, { subject, text: reportText(ev, nowMs), short: ev.reasons[0] || 'Weekly capital summary', link: 'https://roamwise.co.in/admin/capital/', linkLabel: 'Open Admin > Capital' }, deps);
    s.alertedAt = new Date(nowMs).toISOString();
  }
  const holdOn = ev.hold;
  if (holdOn !== !!(s.hold && s.hold.on) && !(s.hold && s.hold.manual)) s.hold = { on: holdOn, since: new Date(nowMs).toISOString(), reason: holdOn ? ev.reasons[0] : 'recovered' };
  s.lastLevel = ev.level; s.lastEval = { ...ev, at: new Date(nowMs).toISOString() };
  await writeState(env, s);
  return { level: ev.level, alerted, merged };
}

/* Admin API (Firebase admin sign-in, checked by isAdmin):
 *   GET  /admin/capital                                  -> { ok, state, eval, options, drafts }
 *   POST /admin/capital {action:'balance', balance}       -> type the balance by hand
 *   POST /admin/capital {action:'settings', floor, runwayMonths, autoHold, costs:[{name, monthly, essential}]}
 *   POST /admin/capital {action:'hold', on}               -> force the payout hold on/off; {action:'hold', auto:true} hands it back to the guard
 *   POST /admin/capital {action:'check'}                  -> run the guard now (may send the alert) */
export async function handleCapitalAdmin(request, env, isAdmin, deps = {}) {
  if (!(await isAdmin(request, env))) return json({ ok: false, error: 'forbidden', message: 'Admin sign-in needed.' }, 403);
  if (!env.RECORDS) return json({ ok: false, message: 'Storage is unavailable.' }, 503);
  const nowMs = deps.now ? deps.now() : Date.now();
  const s = await readState(env);
  const view = async () => {
    const ev = evaluate(s, await context(env, nowMs));
    const { history = [], ...rest } = s;
    return json({ ok: true, state: { ...rest, costs: normCosts(s.costs), history: history.slice(-30) }, eval: ev, options: fundingOptions(ev.gap || 0), drafts: drafts(ev) });
  };
  if (request.method === 'GET') return view();
  if (request.method !== 'POST') return json({ ok: false, message: 'GET or POST' }, 405);
  let b; try { b = await request.json(); } catch (_) { return json({ ok: false, message: 'Send JSON.' }, 400); }
  const at = new Date(nowMs).toISOString();
  if (b.action === 'balance') {
    const v = Number(String(b.balance).replace(/[,₹\s]/g, ''));
    if (!Number.isFinite(v) || v < -1e9 || v > 1e11) return json({ ok: false, message: 'Enter the balance in rupees.' }, 422);
    Object.assign(s, { balance: Math.round(v), balanceAt: at, source: 'manual', anchor: { balance: Math.round(v), at, source: 'manual' }, txnsSinceAnchor: 0 });
    s.history = [...(s.history || []), { at, balance: Math.round(v), source: 'manual' }].slice(-120);
  } else if (b.action === 'settings') {
    if (b.floor !== undefined) s.floor = Math.min(1e8, Math.max(0, rupees(b.floor)));
    if (b.runwayMonths !== undefined) s.runwayMonths = Math.min(24, Math.max(0, Number(b.runwayMonths) || 0));
    if (b.autoHold !== undefined) s.autoHold = !!b.autoHold;
    if (b.costs !== undefined) s.costs = normCosts(b.costs);
  } else if (b.action === 'hold') {
    s.hold = b.auto ? { on: !!(s.hold && s.hold.on), since: at, reason: 'back to automatic' } : { on: !!b.on, since: at, reason: 'set by founder', manual: true };
  } else if (b.action === 'check') {
    await writeState(env, s);
    const r = await runCapitalGuard(env, nowMs, { ...deps, force: true });
    Object.assign(s, await readState(env));
    const res = await view(); const body = await res.json();
    return json({ ...body, ran: r });
  } else return json({ ok: false, message: 'Unknown action.' }, 400);
  await writeState(env, s);
  return view();
}
