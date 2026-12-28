/* RoamWise Autopilot: the pure rules behind the daily operations cycle (handlers/autopilot.js runs them).
 *
 * Founder ask (18 Dec 2026): everything runs on its own (onboarding of properties, artists and creators, interns
 * from entry to exit, finance, monthly accounting, sales, marketing, operations and compliance) so the founder
 * only handles real exceptions.
 *
 * This file decides; it never sends, pays or files anything. Four parts:
 *   1. internPlan()      intern/employee lifecycle: auto-offer complete applications (within capacity), expire
 *                        unanswered offers, nudge stuck onboarding and silent daily logs, start the exit on the
 *                        end date, move to alumni with a certificate after the last day, stipend dues on the 1st.
 *   2. monthlyPnl()      the month's profit and loss from records the system already keeps: stays (invoice book),
 *                        shop orders, every other paid payment (Pro, partner plans, featured slots, bhakti),
 *                        refunds, partner/creator payouts, team pay, listed running costs and bank alerts.
 *   3. complianceItems() Indian statutory calendar for RoamWise, switched by the facts in the config (GST registered,
 *                        TDS deducted, entity type). Usual due dates only: extensions happen, the CA confirms.
 *                        Also the GST threshold watch (founder decision: register when turnover nears Rs 20 lakh).
 *   4. digest()          one founder email listing only what needs a human, most urgent first.
 * All dates are India time (IST). Money is whole rupees. */

const IST = 19800000, DAY = 86400000;
export const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
export const istMonth = (ms) => istDay(ms).slice(0, 7);
export const prevMonth = (ym) => { const [y, m] = ym.split('-').map(Number); return m === 1 ? (y - 1) + '-12' : y + '-' + String(m - 1).padStart(2, '0'); };
const dayMs = (d) => Date.parse(d + 'T00:00:00+05:30');
const addDays = (d, n) => istDay(dayMs(d) + n * DAY);
const addMonths = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 + n, 1)); const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate(); return t.toISOString().slice(0, 8) + String(Math.min(dd, last)).padStart(2, '0'); };
const r = (n) => Math.round(Number(n) || 0);

export const DEFAULT_CONFIG = Object.freeze({
  interns: {
    autoOffer: false,         // false: complete applications are shortlisted for the founder's yes or no (he hires
                              // selectively); true: offer them automatically while under capacity
    exitNoticeDays: 7,        // the exit starts this many days before the end date, so there is time to hand over
    maxActive: 8,             // offered + onboarding + active + exiting
    offerDays: 7,             // an unanswered offer lapses after this
    defaultMonths: 2,         // internship length when the application names none
    startInDays: 3,           // start date of an automatic offer
    nudgeQuietDays: 3,        // working days without a daily log before a friendly reminder
    minNoteChars: 60,         // "why RoamWise / what you will do" must say something
  },
  compliance: {
    entity: 'unknown',        // proprietorship | llp | pvt_ltd | unknown (set in Admin > Autopilot)
    gstRegistered: false,     // mirrors RW_GST_REGISTERED unless set here
    gstThreshold: 2000000,    // Rs 20 lakh for services in Uttarakhand
    tds: true,                // creator/partner payouts deduct TDS (handlers/payrun.js)
    taxAudit: false,          // ITR due 31 Oct instead of 31 Jul
    advanceTax: true,
    domainRenewal: '',        // YYYY-MM-DD of roamwise.co.in expiry, if known
  },
  digest: { email: true },
});

export function mergeConfig(saved) {
  const s = saved || {};
  return { interns: { ...DEFAULT_CONFIG.interns, ...(s.interns || {}) }, compliance: { ...DEFAULT_CONFIG.compliance, ...(s.compliance || {}) }, digest: { ...DEFAULT_CONFIG.digest, ...(s.digest || {}) } };
}

/* ---------------- 1. people: interns and employees ---------------- */
const OPEN = ['offered', 'onboarding', 'active', 'exiting'];
const weekday = (d) => { const w = new Date(dayMs(d) + IST).getUTCDay(); return w !== 0 && w !== 6; };
function workingDaysBetween(from, to) { let n = 0; for (let d = addDays(from, 1); d <= to; d = addDays(d, 1)) if (weekday(d)) n++; return n; }
export function applicationComplete(m, cfg) {
  return !!(m && m.name && m.email && m.phone && m.college && String(m.note || '').trim().length >= cfg.minNoteChars);
}

/* members: team_members rows; lastLog: {memberId: 'YYYY-MM-DD'}; nudged: {key: 'YYYY-MM-DD'} (dedupe);
 * duesThisPeriod: Set of 'memberId|YYYY-MM' already recorded. Returns actions in a safe order. */
export function internPlan(members, { today, lastLog = {}, nudged = {}, dues = new Set(), cfg = DEFAULT_CONFIG.interns } = {}) {
  const acts = [], list = members || [];
  let open = list.filter((m) => OPEN.includes(m.status)).length;
  const recent = (key, days) => nudged[key] && dayMs(today) - dayMs(nudged[key]) < days * DAY;
  /* oldest applications first, so the queue is fair */
  for (const m of list.filter((x) => x.status === 'applied').sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)))) {
    if (!applicationComplete(m, cfg)) { if (!recent('incomplete:' + m.id, 7)) acts.push({ kind: 'ask_details', id: m.id, email: m.email, name: m.name }); continue; }
    /* information only: nothing is sent to the applicant until the founder decides in Admin > Team */
    if (!cfg.autoOffer) { acts.push({ kind: 'shortlist', id: m.id, name: m.name, track: m.track || 'general', college: m.college || '' }); continue; }
    if (open >= cfg.maxActive) { if (!recent('waitlist:' + m.id, 14)) acts.push({ kind: 'waitlist', id: m.id, email: m.email, name: m.name }); continue; }
    const start = addDays(today, cfg.startInDays);
    acts.push({ kind: 'offer', id: m.id, email: m.email, name: m.name, start, end: addMonths(start, cfg.defaultMonths), track: m.track || 'general' });
    open++;
  }
  for (const m of list) {
    const upd = String(m.updated_at || m.created_at || '').slice(0, 10) || today;
    const age = Math.floor((dayMs(today) - dayMs(upd)) / DAY);
    if (m.status === 'offered' && age >= cfg.offerDays) acts.push({ kind: 'offer_lapsed', id: m.id, email: m.email, name: m.name });
    else if (m.status === 'offered' && age >= cfg.offerDays - 2) { if (!recent('offer:' + m.id, cfg.offerDays)) acts.push({ kind: 'offer_reminder', id: m.id, email: m.email, name: m.name, daysLeft: cfg.offerDays - age }); }
    else if (m.status === 'onboarding' && dayMs(today) - dayMs(upd) >= 3 * DAY && !recent('onb:' + m.id, 3)) {
      const missing = [!m.offer_accepted_at && 'accept the offer', !m.nda_accepted_at && 'accept the NDA', !m.policy_accepted_at && 'accept the team policy', !m.upi && 'add your UPI ID'].filter(Boolean);
      acts.push({ kind: 'onboarding_nudge', id: m.id, email: m.email, name: m.name, missing });
    } else if (m.status === 'active') {
      if (m.end_date && m.end_date <= addDays(today, cfg.exitNoticeDays == null ? 7 : cfg.exitNoticeDays)) { acts.push({ kind: 'start_exit', id: m.id, email: m.email, name: m.name, lastDay: m.end_date }); continue; }
      /* first day (or the next run within a week): the private joining feedback link, with their shop link and open tasks */
      if (m.start_date && m.start_date <= today && m.start_date >= addDays(today, -7) && !nudged['joinfb:' + m.id]) acts.push({ kind: 'join_feedback', id: m.id, email: m.email, name: m.name, memberKind: m.kind || 'intern' });
      const since = lastLog[m.id] || (m.start_date && m.start_date <= today ? addDays(m.start_date, -1) : today);
      if (workingDaysBetween(since, today) >= cfg.nudgeQuietDays && !recent('log:' + m.id, 3)) acts.push({ kind: 'log_nudge', id: m.id, email: m.email, name: m.name, since });
    } else if (m.status === 'exiting' && m.last_day && m.last_day <= today) {
      /* last day: the private one-time exit feedback link (handlers/exit-feedback.js); the day after: alumni + certificate */
      if (!nudged['exitfb:' + m.id]) acts.push({ kind: 'exit_feedback', id: m.id, email: m.email, name: m.name, memberKind: m.kind || 'intern' });
      if (m.last_day < today) acts.push({ kind: 'alumni', id: m.id, email: m.email, name: m.name, start: m.start_date || '', end: m.last_day, role: m.role_title || 'Intern', track: m.track || 'general' });
    }
  }
  /* on the 1st: last month's stipend becomes a "due" record for the founder's payout list (never paid from here) */
  if (today.slice(8) === '01') {
    const period = prevMonth(today.slice(0, 7));
    for (const m of list) {
      if (!(Number(m.stipend_monthly) > 0) || !['active', 'exiting', 'alumni'].includes(m.status)) continue;
      if (m.start_date && m.start_date.slice(0, 7) > period) continue;
      if (m.status === 'alumni' && (!m.last_day || m.last_day.slice(0, 7) < period)) continue;
      if (!dues.has(m.id + '|' + period)) acts.push({ kind: 'stipend_due', id: m.id, name: m.name, period, amount: r(m.stipend_monthly), upi: !!m.upi });
    }
  }
  return acts;
}

/* ---------------- 2. money: the month's profit and loss ---------------- */
/* Which revenue stream a Firestore payments/ record belongs to (stays and shop are counted from their own books). */
export function streamOf(p) {
  const id = String(p.id || p.providerRef || ''), plan = String(p.planId || '').toLowerCase(), kind = String(p.kind || '').toLowerCase();
  if (/^stay_/.test(id) || kind === 'stay') return 'stays';
  if (kind === 'digital_bhakti' || /bhakti|darshan|puja/.test(plan)) return 'bhakti';
  if (/^(onb|onboard)/.test(id) || /onboard|creator_plan|artist_plan/.test(plan)) return 'partner_plans';
  if (/partner_plan|^pp_/.test(plan) || /^pp_/.test(id)) return 'partner_plans';
  if (/featured|direct|spotlight/.test(plan) || /^dp_/.test(id)) return 'featured';
  if (/pro|plus|premium|monthly|yearly|annual|lifetime/.test(plan)) return 'pro';
  if (/credit|ftc|founding/.test(plan)) return 'traveller_credit';
  return 'other';
}

/* inputs (all optional; a missing source shows as "not connected" rather than a fake zero):
 *   stays:    book entries for the month (handlers/stay-books.js entries)
 *   shop:     shopKpis(...).thisMonth-like totals for the month { orders, revenue, gst, fee, cost, profit, estimated }
 *   payments: Firestore payments/ records paid in the month (status paid), excluding stay_ records
 *   refunds:  rupees refunded in the month on those payments
 *   payouts:  { partners, creators } rupees paid out in the month (cost of sales already inside stays is not repeated)
 *   team:     rupees of team_pay marked paid in the month
 *   costs:    the founder's running-cost list from Admin > Capital [{ name, monthly }]
 *   bank:     { in, out } from the month's bank alerts (cash view, for comparison) */
export function monthlyPnl({ month, stays = null, shop = null, payments = null, refunds = 0, payouts = null, team = null, costs = null, bank = null, gstRegistered = false } = {}) {
  const lines = [], missing = [];
  const rev = {}, cos = {}, gst = {};
  if (stays) {
    let gross = 0, tax = 0, partner = 0;
    for (const e of stays) {
      gross += Number(e.amountINR) || 0;
      if (e.tax && Array.isArray(e.tax.lines)) tax += e.tax.lines.reduce((s, l) => s + (Number(l.tax) || 0), 0);
      if (e.partnerShare != null) partner += Number(e.partnerShare) || 0;
    }
    rev.stays = r(gross - tax); gst.stays = r(tax); cos.stays = r(partner);
  } else missing.push('stays');
  if (shop) { rev.shop = r((shop.revenue || 0) - (shop.gst || 0)); gst.shop = r(shop.gst || 0); cos.shop = r((shop.cost || 0) + (shop.fee || 0)); } else missing.push('shop');
  if (payments) {
    for (const p of payments) {
      const s = streamOf(p); if (s === 'stays') continue;
      const amt = Number(p.amountINR) || (Number(p.amount) || 0) / 100;
      /* GST on RoamWise's own fees (18%) is set aside only once registered; until then it is recorded as owed later */
      const tax = gstRegistered ? amt - amt / 1.18 : 0;
      rev[s] = r((rev[s] || 0) + amt - tax); gst[s] = r((gst[s] || 0) + tax);
    }
  } else missing.push('payments');
  const revenue = Object.values(rev).reduce((a, b) => a + b, 0) - r(refunds);
  if (payouts && payouts.creators) cos.creators = r(payouts.creators);
  const costOfSales = Object.values(cos).reduce((a, b) => a + b, 0);
  const gross = revenue - costOfSales;
  const opex = {};
  if (team != null) opex.team = r(team); else missing.push('team');
  if (Array.isArray(costs)) { for (const c of costs) if (c && c.name && Number(c.monthly) > 0) opex[c.name] = r(c.monthly); }
  else missing.push('running costs');
  const operating = Object.values(opex).reduce((a, b) => a + b, 0);
  const net = gross - operating;
  for (const [k, v] of Object.entries(rev)) lines.push({ section: 'revenue', name: k, amount: v });
  if (refunds) lines.push({ section: 'revenue', name: 'refunds', amount: -r(refunds) });
  for (const [k, v] of Object.entries(cos)) lines.push({ section: 'cost_of_sales', name: k, amount: v });
  for (const [k, v] of Object.entries(opex)) lines.push({ section: 'operating', name: k, amount: v });
  return {
    month, revenue, costOfSales, grossProfit: gross, grossMarginPct: revenue > 0 ? Math.round(gross / revenue * 1000) / 10 : null,
    operating, netProfit: net, gstCollected: Object.values(gst).reduce((a, b) => a + b, 0), byStream: rev, lines, missing,
    cash: bank ? { in: r(bank.in), out: r(bank.out), net: r(bank.in) - r(bank.out) } : null,
    estimated: !!(shop && shop.estimated),
  };
}

export function pnlText(p) {
  const rs = (n) => (n < 0 ? '-Rs ' : 'Rs ') + Math.abs(r(n)).toLocaleString('en-IN');
  const L = ['Profit and loss for ' + p.month + ' (India time)', '',
    'Revenue (after GST): ' + rs(p.revenue), ...Object.entries(p.byStream).map(([k, v]) => '  ' + k.replace(/_/g, ' ') + ': ' + rs(v)),
    'Cost of sales (partner payouts, print cost, fees): ' + rs(p.costOfSales),
    'Gross profit: ' + rs(p.grossProfit) + (p.grossMarginPct == null ? '' : ' (' + p.grossMarginPct + '%)'),
    'Running costs: ' + rs(p.operating), ...p.lines.filter((l) => l.section === 'operating').map((l) => '  ' + l.name + ': ' + rs(l.amount)),
    'NET ' + (p.netProfit >= 0 ? 'PROFIT' : 'LOSS') + ': ' + rs(p.netProfit),
    'GST collected and set aside: ' + rs(p.gstCollected)];
  if (p.cash) L.push('', 'Bank (from account alerts): in ' + rs(p.cash.in) + ', out ' + rs(p.cash.out) + ', net ' + rs(p.cash.net));
  if (p.estimated) L.push('', 'Some shop costs are estimates until the Qikink bill arrives.');
  if (p.missing.length) L.push('', 'Not included (no data source connected): ' + p.missing.join(', ') + '.');
  return L.join('\n');
}

/* ---------------- 3. compliance calendar ---------------- */
/* Usual statutory due dates for one financial year (April..March) given the facts in cfg. Each item:
 * { id, due: 'YYYY-MM-DD', title, who: 'CA' | 'Founder', why } */
export function complianceItems(fyStart, cfg = DEFAULT_CONFIG.compliance) {
  const y = fyStart, n = y + 1, out = [];
  const add = (id, due, title, who, why, ref) => out.push({ id: id + ':' + due, due, title, who, why, ...(ref ? { ref } : {}) });
  if (cfg.advanceTax) [[y + '-06-15', '15%'], [y + '-09-15', '45%'], [y + '-12-15', '75%'], [n + '-03-15', '100%']].forEach(([d, p]) => add('advtax', d, 'Advance tax instalment (' + p + ' of the year\'s tax)', 'CA', 'Only if the year\'s tax is above Rs 10,000.'));
  add('itr', (cfg.taxAudit || cfg.entity === 'pvt_ltd' ? n + '-10-31' : n + '-07-31'), 'Income tax return for FY ' + y + '-' + String(n).slice(2), 'CA', cfg.taxAudit || cfg.entity === 'pvt_ltd' ? 'Audit case.' : 'Non-audit case.');
  if (cfg.tds) {
    for (let i = 0; i < 12; i++) {
      const mm = ((3 + i) % 12) + 1, yy = mm >= 4 ? y : n;              // the month TDS was deducted
      const due = mm === 3 ? n + '-04-30' : (mm === 12 ? (yy + 1) : yy) + '-' + String(mm === 12 ? 1 : mm + 1).padStart(2, '0') + '-07';
      add('tdspay', due, 'Deposit TDS deducted in ' + yy + '-' + String(mm).padStart(2, '0'), 'CA', 'From creator, artist and partner payouts (payrun).', yy + '-' + String(mm).padStart(2, '0'));
    }
    [[y + '-07-31', 'Q1'], [y + '-10-31', 'Q2'], [n + '-01-31', 'Q3'], [n + '-05-31', 'Q4']].forEach(([d, q]) => add('tdsret', d, 'TDS return 26Q for ' + q, 'CA', 'Then issue Form 16A within 15 days.'));
  }
  if (cfg.gstRegistered) {
    for (let i = 0; i < 12; i++) {
      const mm = ((3 + i) % 12) + 1, yy = mm >= 4 ? y : n, nx = mm === 12 ? (yy + 1) + '-01' : yy + '-' + String(mm + 1).padStart(2, '0');
      add('gstr1', nx + '-11', 'GSTR-1 for ' + yy + '-' + String(mm).padStart(2, '0'), 'CA', 'Monthly books email has the GSTR-1 file.');
      add('gstr3b', nx + '-20', 'GSTR-3B and GST payment for ' + yy + '-' + String(mm).padStart(2, '0'), 'CA', 'Pay the GST set aside.');
    }
    add('gstr9', (n + 1) + '-12-31', 'GSTR-9 annual return for FY ' + y + '-' + String(n).slice(2), 'CA', 'If turnover needs it.');
  }
  if (cfg.entity === 'pvt_ltd') {
    add('dirkyc', n + '-09-30', 'DIR-3 KYC for every director', 'Founder', 'Each director, every year.');
    add('agm', n + '-09-30', 'Annual general meeting for FY ' + y + '-' + String(n).slice(2), 'Founder', 'Approve accounts; appoint or ratify auditor.');
    add('aoc4', n + '-10-30', 'AOC-4 (financial statements) to the ROC', 'CA', 'Within 30 days of the AGM.');
    add('mgt7', n + '-11-29', 'MGT-7A annual return to the ROC', 'CA', 'Within 60 days of the AGM.');
  } else if (cfg.entity === 'llp') {
    add('llp11', n + '-05-30', 'LLP Form 11 (annual return)', 'CA', '');
    add('llp8', n + '-10-30', 'LLP Form 8 (accounts and solvency)', 'CA', '');
  }
  /* the company's own upkeep (SECURITY.md calendar) */
  add('secrets', y + '-12-01', 'Rotate Worker and Actions secrets; remove people who left', 'Founder', 'SECURITY.md upkeep, every 6 months.');
  add('secrets', n + '-06-01', 'Rotate Worker and Actions secrets; remove people who left', 'Founder', 'SECURITY.md upkeep, every 6 months.');
  add('restore', n + '-01-15', 'Test a restore from the weekly backup', 'Founder', 'tools/backup/RESTORE.md.');
  if (/^\d{4}-\d{2}-\d{2}$/.test(cfg.domainRenewal || '')) add('domain', cfg.domainRenewal, 'roamwise.co.in renewal', 'Founder', 'Keep auto-renew on.');
  return out.sort((a, b) => a.due.localeCompare(b.due));
}
export const fyOf = (day) => (Number(day.slice(5, 7)) >= 4 ? Number(day.slice(0, 4)) : Number(day.slice(0, 4)) - 1);
/* Items due within `days` (or overdue up to 30 days and not marked done). */
export function complianceDue(today, cfg, done = {}, days = 7) {
  const fy = fyOf(today);
  return [...complianceItems(fy - 1, cfg), ...complianceItems(fy, cfg)]
    .filter((i) => !done[i.id] && i.due >= addDays(today, -30) && i.due <= addDays(today, days))
    .map((i) => ({ ...i, overdue: i.due < today, inDays: Math.round((dayMs(i.due) - dayMs(today)) / DAY) }));
}
/* Turnover this financial year vs the GST threshold (founder: register when it nears Rs 20 lakh). */
export function gstWatch(turnoverFy, cfg) {
  if (cfg.gstRegistered) return null;
  const t = r(turnoverFy), lim = cfg.gstThreshold || 2000000, pct = Math.round(t / lim * 100);
  return { turnover: t, threshold: lim, pct, level: pct >= 90 ? 'register_now' : pct >= 75 ? 'prepare' : 'ok' };
}

/* ---------------- 4. the founder digest ---------------- */
/* Which sections go into today's email, so the founder is never sent the same thing every day: a section is mailed
 * when it is new or its contents changed (sig), when it is marked daily (someone is waiting, or it is due now), and
 * otherwise at most once a week. mailed: { title: { sig, day } } from the last runs. Admin > Autopilot always shows all. */
export function digestDue(sections, mailed = {}, today) {
  const due = [], next = { ...(mailed || {}) };
  for (const s of sections || []) {
    if (!s || !s.items || !s.items.length) continue;
    const sig = String(s.sig != null ? s.sig : s.items.join('|')), prev = next[s.title];
    if (s.daily || !prev || prev.sig !== sig || dayMs(today) - dayMs(prev.day) >= 7 * DAY) { due.push(s); next[s.title] = { sig, day: today }; }
  }
  for (const k of Object.keys(next)) if (dayMs(today) - dayMs(next[k].day) > 60 * DAY) delete next[k];
  return { due, mailed: next };
}
/* sections: [{ title, items: [string], urgent? }]. Returns null when nothing needs the founder. */
export function digest(day, sections) {
  const real = (sections || []).filter((s) => s && s.items && s.items.length);
  if (!real.length) return null;
  real.sort((a, b) => (b.urgent ? 1 : 0) - (a.urgent ? 1 : 0));
  const L = ['RoamWise Autopilot, ' + day + ': ' + real.reduce((a, s) => a + s.items.length, 0) + ' thing(s) need you. Everything else ran on its own.', ''];
  for (const s of real) { L.push((s.urgent ? 'URGENT: ' : '') + s.title, ...s.items.map((i) => '- ' + i), ''); }
  L.push('Open Admin > Autopilot for the full picture: https://roamwise.co.in/admin/autopilot/');
  return { subject: 'RoamWise Autopilot ' + day + ': ' + real.reduce((a, s) => a + s.items.length, 0) + ' to check', text: L.join('\n') };
}
