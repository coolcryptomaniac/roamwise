/* RoamWise Horizon: the long view (founder ask, 18 Dec 2026: "what RoamWise needs for the next 30-40 years").
 *
 * Everything the company depends on changes at its own speed. This file names each thing once, says how often it
 * changes, who or what refreshes it, and where the truth lives, so the daily Autopilot (handlers/autopilot.js) can
 * flag whatever has gone stale instead of the founder having to remember it.
 *
 *   REGISTER     what changes daily ... decadal, plus the things that should stay fixed for decades
 *   SEASONS      starting demand shape for the Kumaon/Garhwal hills, replaced by RoamWise's own months once a year of
 *                books exists (seasonShape)
 *   EVENTS       dated multi-year events with a lead time for packages and marketing
 *   AI_STAFF     the AI "employees": what each may do alone, what needs the founder, what runs it
 *   cashForecast 13-week cash view from balance, costs, known dues and the season
 *   fraudSignals cross-account checks the per-request checks cannot see
 *   weekAhead    Monday list: deadlines, event preparation, reviews due
 *
 * Pure: no network, no storage. Dates are India time. Nothing here is legal, tax or investment advice: rates, rules
 * and schemes live in compliance/registry.mjs (with sources and review dates) and are confirmed by the CA. */

const DAY = 86400000, IST = 19800000;
const istDay = (ms) => new Date(ms + IST).toISOString().slice(0, 10);
const dayMs = (d) => Date.parse(d + 'T00:00:00+05:30');
const addDays = (d, n) => istDay(dayMs(d) + n * DAY);

export const CADENCE_DAYS = Object.freeze({ daily: 1, weekly: 7, monthly: 31, quarterly: 92, yearly: 366, decadal: 3653, fixed: null });

/* by: auto:<job> = a job already refreshes it (Autopilot checks the job, not a person);
 *     review = a person or AI review on the cadence (mark reviewed in Admin > Autopilot);
 *     ca = the CA confirms; founder = the founder decides. where = the file, page or store that holds the truth. */
export const REGISTER = Object.freeze([
  /* daily */
  { id: 'weather-roads', area: 'operations', cadence: 'daily', by: 'auto:advisory-scout', title: 'Weather, road and landslide advisories', where: 'tools/advisory-scout, conditions-data.js' },
  { id: 'bank-balance', area: 'finance', cadence: 'daily', by: 'auto:capital-sync', title: 'Bank balance and debits (HDFC alerts)', where: 'Admin > Capital' },
  { id: 'bookings-payments', area: 'finance', cadence: 'daily', by: 'auto:cron', title: 'Payments, refunds, payouts, wallet holds', where: 'Worker daily cron' },
  { id: 'onboarding-queue', area: 'people', cadence: 'daily', by: 'auto:onboarding', title: 'Property, artist and creator applications', where: 'Admin > Onboarding' },
  { id: 'fraud-scan', area: 'risk', cadence: 'daily', by: 'auto:autopilot', title: 'Cross-account fraud signals', where: 'Admin > Autopilot' },
  { id: 'inventory-prices', area: 'sales', cadence: 'daily', by: 'auto:partners', title: 'Stay availability and partner rates', where: 'partner portal' },
  /* weekly */
  { id: 'law-watch', area: 'compliance', cadence: 'weekly', by: 'auto:law-watch', title: 'Regulator feeds (RBI, PIB, EU, OFAC)', where: 'tools/law-watch.mjs' },
  { id: 'backups', area: 'risk', cadence: 'weekly', by: 'auto:weekly-backup', title: 'Encrypted backups of Firestore, KV, D1 and R2 copy', where: 'tools/backup/RESTORE.md' },
  { id: 'marketing-results', area: 'marketing', cadence: 'weekly', by: 'review', title: 'Which posts, referrals and creators brought bookings', where: 'Admin > KPI' },
  { id: 'competitor-prices', area: 'sales', cadence: 'weekly', by: 'review', title: 'OTA package and stay prices for our routes', where: 'project docs (OTA comparisons)' },
  /* monthly */
  { id: 'pnl', area: 'finance', cadence: 'monthly', by: 'auto:autopilot', title: 'Profit and loss, closed on the 1st', where: 'Admin > Autopilot' },
  { id: 'ca-books', area: 'finance', cadence: 'monthly', by: 'auto:monthly-books', title: 'Sales, GSTR-1, payouts and margin files for the CA', where: 'stay-books.js' },
  { id: 'payrun', area: 'finance', cadence: 'monthly', by: 'auto:payrun', title: 'Creator, artist and partner payouts with TDS', where: 'Admin > Ledger' },
  { id: 'stipends', area: 'people', cadence: 'monthly', by: 'auto:autopilot', title: 'Intern stipend dues', where: 'Admin > Team' },
  { id: 'village-photos', area: 'content', cadence: 'monthly', by: 'auto:village-atlas', title: 'Openly licensed village photos (Wikimedia Commons, with author and licence)', where: 'tools/village-atlas' },
  { id: 'connectors', area: 'technology', cadence: 'monthly', by: 'review', title: 'Connectors and plugins: still free tier, still working, anything better', where: 'Admin > Autopilot' },
  /* quarterly */
  { id: 'ai-models', area: 'technology', cadence: 'quarterly', by: 'review', title: 'AI models and providers: price, quality, free quotas, new abilities (agents, voice, video)', where: 'worker AI routing' },
  { id: 'pricing', area: 'sales', cadence: 'quarterly', by: 'founder', title: 'Plan prices, commission and season rates', where: 'PRICING docs' },
  { id: 'supporters', area: 'people', cadence: 'quarterly', by: 'founder', title: 'Advisors, angels and supporters: who helps, who has gone quiet, who to thank', where: 'project doc: supporter charter' },
  { id: 'access-review', area: 'risk', cadence: 'quarterly', by: 'review', title: 'Who can sign in to admin, GitHub, Cloudflare, Google; remove leavers', where: 'SECURITY.md' },
  /* yearly */
  { id: 'union-budget', area: 'compliance', cadence: 'yearly', by: 'ca', title: 'Union Budget (1 Feb) and Finance Act: tax, TDS, GST changes from 1 April', where: 'compliance/registry.mjs' },
  { id: 'state-budget', area: 'compliance', cadence: 'yearly', by: 'review', title: 'Uttarakhand budget, tourism, homestay and startup schemes and subsidies', where: 'compliance/registry.mjs (in.sector.local)' },
  { id: 'startup-benefits', area: 'finance', cadence: 'yearly', by: 'review', title: 'Startup India / DPIIT, MSME (Udyam), state startup policy benefits and grant calls', where: 'project docs' },
  { id: 'insurance', area: 'risk', cadence: 'yearly', by: 'founder', title: 'Insurance: liability, cyber, travel partners', where: 'legal vault' },
  { id: 'policies', area: 'compliance', cadence: 'yearly', by: 'review', title: 'Privacy, terms, refund and partner agreements against current law', where: 'compliance/registry.mjs' },
  { id: 'season-shape', area: 'sales', cadence: 'yearly', by: 'auto:autopilot', title: 'Demand by month, learned from our own books', where: 'horizon.mjs seasonShape' },
  { id: 'brand-assets', area: 'marketing', cadence: 'yearly', by: 'review', title: 'Photos, videos and copy refreshed; licences still valid', where: 'assets/' },
  { id: 'succession-drill', area: 'continuity', cadence: 'yearly', by: 'founder', title: 'Succession drill: stewards still right, they can restore a backup, sealed recovery envelope current, will and share nominations up to date', where: 'SUCCESSION.md' },
  { id: 'domain-prepay', area: 'continuity', cadence: 'yearly', by: 'founder', title: 'Domain prepaid several years ahead; company (not a person) is the owner of every account', where: 'SUCCESSION.md' },
  { id: 'disaster-plan', area: 'risk', cadence: 'yearly', by: 'founder', title: 'Monsoon and disaster plan: guest evacuation contacts, refunds, partner checks before July', where: 'project docs' },
  /* decadal */
  { id: 'census', area: 'data', cadence: 'decadal', by: 'review', title: 'Census village data (Census 2027 replaces 2011 when published)', where: 'data/atlas' },
  { id: 'satellite', area: 'data', cadence: 'decadal', by: 'review', title: 'Open satellite and map layers (Sentinel, ISRO Bhuvan, OpenStreetMap); Google Earth imagery may be viewed, not copied', where: 'tools/village-atlas' },
  { id: 'climate', area: 'risk', cadence: 'decadal', by: 'review', title: 'Climate shift: snowline, monsoon pattern, heat; which routes and months change', where: 'project docs' },
  { id: 'platform-shift', area: 'technology', cadence: 'decadal', by: 'founder', title: 'How people book travel (apps, AI agents, wearables); rebuild what no longer fits', where: 'ARCHITECTURE.md' },
  /* fixed: should not change without a deliberate founder decision */
  { id: 'mission', area: 'identity', cadence: 'fixed', by: 'founder', title: 'Mission: safe, honest, India-first travel that sends money to villages', where: 'README' },
  { id: 'founder-control', area: 'identity', cadence: 'fixed', by: 'founder', title: 'Founder keeps control: no investor veto on daily running, no board majority, no personal guarantees', where: 'project doc: supporter charter' },
  { id: 'money-rules', area: 'identity', cadence: 'fixed', by: 'founder', title: 'Guest and partner money is never ours to spend; refunds to source; no hidden fees', where: 'wallet-core.js WALLET_POLICY' },
  { id: 'perpetual', area: 'identity', cadence: 'fixed', by: 'founder', title: 'RoamWise outlives its founder: company owns everything, stewards named, safe mode before any guess', where: 'SUCCESSION.md' },
  { id: 'data-rules', area: 'identity', cadence: 'fixed', by: 'founder', title: 'Collect the least data, never sell it, delete on request', where: 'compliance/registry.mjs' },
]);

/* Starting demand index for hill stays (1 = an average month). Sources: common Kumaon/Garhwal patterns (school
 * holidays May-June, monsoon July-August, post-monsoon and festive October, year-end). Replaced by our own data. */
export const SEASONS = Object.freeze([
  { m: 1, idx: 0.7, note: 'Snow trips, Makar Sankranti / Uttarayani fair (Bageshwar)', prep: 'Push snow and workcation packages in December' },
  { m: 2, idx: 0.6, note: 'Quiet; good for remote workers', prep: 'Remote-work stays, partner onboarding drive' },
  { m: 3, idx: 0.9, note: 'Holi, spring, rhododendron', prep: 'Holi offers by mid-February' },
  { m: 4, idx: 1.1, note: 'Char Dham opens (around Akshaya Tritiya)', prep: 'Yatra packages and stays live by March' },
  { m: 5, idx: 1.5, note: 'Peak: school holidays', prep: 'Rates and inventory locked by April' },
  { m: 6, idx: 1.5, note: 'Peak until monsoon arrives', prep: 'Monsoon refund and safety plan sent to partners' },
  { m: 7, idx: 0.5, note: 'Monsoon: landslide risk, roads close', prep: 'Shift marketing to slow travel and villages near main roads' },
  { m: 8, idx: 0.5, note: 'Monsoon; Raksha Bandhan, Independence Day long weekends', prep: 'Flexible-date offers only' },
  { m: 9, idx: 0.8, note: 'Post-monsoon green; Nanda Devi fairs', prep: 'October-December packages live by September' },
  { m: 10, idx: 1.3, note: 'Clear skies, Dussehra, Diwali', prep: 'Festive offers, corporate offsites' },
  { m: 11, idx: 1.0, note: 'Clear views; wedding season', prep: 'Destination wedding enquiries' },
  { m: 12, idx: 1.2, note: 'Christmas and New Year', prep: 'Year-end bookings open by October' },
]);

/* Our own monthly revenue (closed P&Ls) beats the starting guess once there are 12 months of it. */
export function seasonShape(pnls = []) {
  const byM = {};
  for (const p of pnls || []) { const m = Number(String(p.month || '').slice(5, 7)); if (m >= 1 && m <= 12 && Number(p.revenue) > 0) (byM[m] = byM[m] || []).push(Number(p.revenue)); }
  if (Object.keys(byM).length < 12) return { source: 'starting assumptions', idx: SEASONS.map((s) => s.idx) };
  const avg = Array.from({ length: 12 }, (_, i) => byM[i + 1].reduce((a, b) => a + b, 0) / byM[i + 1].length);
  const mean = avg.reduce((a, b) => a + b, 0) / 12;
  return { source: 'RoamWise books', idx: avg.map((v) => Math.round(v / mean * 100) / 100) };
}

/* Dated events that move demand. lead = days before start to have packages and marketing live.
 * Checked Dec 2026 against news reports; organisers confirm exact dates. */
export const EVENTS = Object.freeze([
  { id: 'ardh-kumbh-2027', title: 'Haridwar Ardh Kumbh (Amrit Snan 6 Mar, 8 Mar, 14 Apr)', start: '2027-01-14', end: '2027-04-20', lead: 90, note: 'Haridwar/Rishikesh stays sell out; hills get overflow' },
  { id: 'raj-jat-2027', title: 'Nanda Devi Raj Jat (12-yearly; postponed from 2026, schedule due Basant Panchami 2027)', start: '2027-08-15', end: '2027-09-15', lead: 120, approx: true, note: 'Chamoli; Kumaon deities join. Dates to confirm.' },
  { id: 'kumbh-2033', title: 'Haridwar Purna Kumbh (12 years after 2021)', start: '2033-01-14', end: '2033-04-30', lead: 365, approx: true, note: 'Plan partners two years ahead' },
  { id: 'raj-jat-2039', title: 'Next Nanda Devi Raj Jat (about 12 years after 2027)', start: '2039-08-15', end: '2039-09-15', lead: 365, approx: true },
]);

/* The AI "employees". Each runs as code or a scheduled task, never with more power than listed here. */
export const AI_STAFF = Object.freeze([
  { id: 'ops', role: 'Operations lead', runs: 'Autopilot daily cycle + advisory scout', alone: ['intern offers, reminders, exits, certificates', 'partner auto-approval within the onboarding rules', 'safety advisories (marked "confirm locally")'], founder: ['removing a partner', 'anything legal'], kpi: 'applications decided within 3 days' },
  { id: 'finance', role: 'Finance controller', runs: 'capital guard, monthly books, payrun, P&L close', alone: ['books, P&L, cash alerts', 'payouts under the limits you set'], founder: ['payouts above the limits', 'new costs', 'loans or equity'], kpi: 'books closed by the 3rd; no payout without verified details' },
  { id: 'compliance', role: 'Compliance officer', runs: 'law register + law watch + Autopilot calendar', alone: ['reminders, register checks, policy drift checks'], founder: ['filings (with the CA)', 'policy changes'], kpi: 'no missed due date' },
  { id: 'marketing', role: 'Marketing manager', runs: 'scheduled content and outreach tasks', alone: ['drafts, schedules for approval'], founder: ['publishing (you approve each post)', 'paid ads'], kpi: 'bookings per post; referral share' },
  { id: 'sales', role: 'Sales and partnerships', runs: 'outreach radar + referral loop', alone: ['first outreach emails in the brand template', 'referral rewards'], founder: ['commission or rate deals', 'contracts'], kpi: 'new partners live per month' },
  { id: 'support', role: 'Guest support', runs: 'AI copilot + inbox', alone: ['answers from policy', 'refunds inside the refund rules'], founder: ['exceptions, complaints about safety'], kpi: 'reply within 2 hours' },
  { id: 'risk', role: 'Risk and fraud', runs: 'Autopilot fraud scan + wallet holds', alone: ['hold a wallet or payout for review'], founder: ['blocking a person', 'police or legal steps'], kpi: 'zero paid fraud' },
  { id: 'data', role: 'Data steward', runs: 'village atlas, backups, horizon register', alone: ['refresh open data with licence and source'], founder: ['buying data', 'sharing data with anyone'], kpi: 'no stale register item' },
]);

/* What is due for review. reviewed: { id: 'YYYY-MM-DD' } from KV; beats: { job: ISO } heartbeats where jobs write them.
 * Items never reviewed count from `since` (the day the register started), so the first year is not one big pile. */
export function reviewsDue(today, reviewed = {}, { since = '2026-12-18', within = 7 } = {}) {
  const out = [];
  for (const r of REGISTER) {
    const days = CADENCE_DAYS[r.cadence];
    if (!days || r.by.startsWith('auto:') || days < 7) continue;
    const last = reviewed[r.id] || since, due = addDays(last, days);
    if (due <= addDays(today, within)) out.push({ ...r, due, overdue: due < today });
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

/* Events whose preparation window opens within `days`, or that are on now. */
export function eventsAhead(today, days = 30) {
  return EVENTS.map((e) => ({ ...e, prepFrom: addDays(e.start, -e.lead) }))
    .filter((e) => e.end >= today && e.prepFrom <= addDays(today, days))
    .map((e) => ({ ...e, phase: e.start <= today ? 'on now' : e.prepFrom <= today ? 'prepare now' : 'prepare from ' + e.prepFrom }));
}

/* 13-week cash view. balance: today's free cash; monthlyCost: listed or estimated; monthlyIn: average monthly
 * revenue received (after partner shares); idx: 12 season indices; dues: [{ date, amount, what }].
 * Returns weekly rows and the first week under `floor`. */
export function cashForecast({ today, balance, monthlyCost = 0, monthlyIn = 0, idx = SEASONS.map((s) => s.idx), dues = [], floor = 0, weeks = 13 }) {
  if (!Number.isFinite(Number(balance))) return { known: false, rows: [], firstShort: null };
  let bal = Number(balance); const rows = [];
  for (let w = 0; w < weeks; w++) {
    const from = addDays(today, w * 7), to = addDays(today, w * 7 + 6), m = Number(from.slice(5, 7));
    const inflow = Math.round(monthlyIn * idx[m - 1] * 7 / 30), out = Math.round(monthlyCost * 7 / 30);
    const due = (dues || []).filter((d) => d.date >= from && d.date <= to).reduce((a, d) => a + (Number(d.amount) || 0), 0);
    bal += inflow - out - due;
    rows.push({ week: from, inflow, out: out + due, balance: Math.round(bal) });
  }
  const short = rows.find((r) => r.balance < floor);
  return { known: true, rows, firstShort: short ? short.week : null, low: Math.min(...rows.map((r) => r.balance)) };
}

/* Cross-account signals. accounts: [{ id, kind, phone, email, handle, upi, account, createdAt }];
 * refunds: [{ email, at }]. Returns findings for a person to look at (never auto-blocks). */
export function fraudSignals({ accounts = [], refunds = [], today }) {
  const out = [], keyOf = (v) => String(v || '').trim().toLowerCase();
  for (const field of ['phone', 'upi', 'account', 'handle']) {
    const groups = {};
    for (const a of accounts) { const k = keyOf(a[field]); if (k.length >= 4) (groups[k] = groups[k] || new Set()).add(a.id); }
    for (const [k, ids] of Object.entries(groups)) if (ids.size >= (field === 'handle' ? 2 : 3)) out.push({ kind: 'shared_' + field, count: ids.size, ids: [...ids].slice(0, 10), hint: field + ' ending ' + k.slice(-4) });
  }
  const from = addDays(today, -30), per = {};
  for (const r of refunds) if (r && r.email && String(r.at).slice(0, 10) >= from) per[keyOf(r.email)] = (per[keyOf(r.email)] || 0) + 1;
  for (const [e, n] of Object.entries(per)) if (n >= 3) out.push({ kind: 'refund_burst', count: n, hint: e.replace(/^(.).*(@.*)$/, '$1***$2') });
  const recent = accounts.filter((a) => String(a.createdAt || '').slice(0, 10) === addDays(today, -1));
  if (recent.length >= 15) out.push({ kind: 'signup_spike', count: recent.length, hint: 'applications yesterday' });
  return out;
}

/* Monday list for the founder digest. */
export function weekAhead(today, { compliance = [], reviews = [], events = [] } = {}) {
  const items = [];
  for (const c of compliance) items.push(c.due + ': ' + c.title);
  for (const e of events) items.push(e.title + ' (' + e.phase + ')' + (e.note ? ': ' + e.note : ''));
  for (const r of reviews) items.push((r.overdue ? 'Review overdue: ' : 'Review by ' + r.due + ': ') + r.title + (r.by === 'ca' ? ' (with the CA)' : ''));
  const m = Number(today.slice(5, 7)), next = SEASONS[m % 12];
  items.push('Season: ' + SEASONS[m - 1].note + '. Next month: ' + next.prep + '.');
  return items;
}
