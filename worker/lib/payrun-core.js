/* Monthly payout run for creators, artists and partners: rules only (pure, whole rupees).
 *
 * Once a month (config.payDay, IST) every earnings account with money waiting is turned into one payout line:
 *   gross = earnings older than config.holdDays that are still "available"
 *   tds   = tax deducted at source under the role's rule (rate above a yearly threshold, set with your CA)
 *   net   = gross - tds, the amount actually sent to the person's bank or UPI
 * A line is paid only when the person has given a PAN and bank/UPI details and the founder has verified them.
 * Anything else is held and stays "available" for next month, so no money is ever stuck half-way.
 * Automatic limit (founder, 7 Dec 2026: "automatic till 10k or 50k per user, whichever is allowed, the rest by manual
 * request"). No law caps an automatic payout; the real limits are the rails (UPI Rs 1 lakh a transfer, IMPS Rs 2 lakh on
 * Cashfree, NEFT above that) and the tax rules. So a payout of up to config.approvalAbove (Rs 50,000) to one person in a
 * month goes out by itself; anything larger, and anything past config.autoRunCap in total for the month, waits for a
 * click in admin. Rs 50,000 is also the yearly point where tax starts on professional fees, so every larger payment is
 * looked at by a person.
 * Tax (Income-tax Act, 2025, section 393(1), in force from 1 April 2026; rates and thresholds unchanged from the old
 * sections): professional fees 10% once the year's total passes Rs 50,000 (old 194J); commission or brokerage 2% past
 * Rs 20,000 (old 194H); sales through an e-commerce operator 0.1% past Rs 5 lakh for individuals (old 194-O). Which
 * head each role falls under is the CA's call; the defaults below treat creators and artists as professional fees.
 * Nothing here moves money; the handler (handlers/payrun.js) does, and only while the admin switch is on. */

export const PAN_RE = /^[A-Z]{5}[0-9]{4}[A-Z]$/;
export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/;
const rupees = (n) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Math.round(Number(n)) : 0);
const ist = (ms) => new Date(ms + 5.5 * 3600 * 1000);
export const istMonthOf = (ms) => ist(ms).toISOString().slice(0, 7);
export const istDayOf = (ms) => ist(ms).getUTCDate();
export function taxYearOf(ms) { const d = ist(ms), y = d.getUTCFullYear(); return d.getUTCMonth() >= 3 ? y : y - 1; }

/* Switch is OFF by default. TDS rates and thresholds follow the published FY 2026-27 chart; the CA confirms which head
 * applies to each role, and they are editable in admin. */
export const RAIL_MAX = Object.freeze({ upi: 100000, imps: 200000 }); // per transfer; larger bank transfers go by NEFT
export const DEFAULT_CONFIG = Object.freeze({
  enabled: false,          // master switch: nothing is created or paid while false
  mode: 'auto',            // 'auto' = Cashfree Payouts sends it (falls back to manual until the keys are set); 'manual' = founder pays and marks paid
  payDay: 5,               // day of the month (IST) the run is created
  holdDays: 15,            // only earnings at least this old are paid (time for refunds/returns)
  minPayout: 500,          // smaller balances roll over to next month
  approvalAbove: 50000,    // automatic up to this much per person per month; anything above waits for a click in admin
  autoRunCap: 200000,      // automatic up to this much in total per month; lines past it wait for a click (a safety net)
  tds: {
    creator: { rate: 0.10, threshold: 50000, section: '194J' },
    artist: { rate: 0.10, threshold: 50000, section: '194J' },
    property: { rate: 0, threshold: 0, section: '' },
  },
});

const num = (v, lo, hi, d) => { const n = Number(v); return Number.isFinite(n) && n >= lo && n <= hi ? n : d; };
export function cleanConfig(input = {}, prev = DEFAULT_CONFIG) {
  const b = input || {}, p = { ...DEFAULT_CONFIG, ...(prev || {}) }, tds = {};
  for (const role of Object.keys(DEFAULT_CONFIG.tds)) {
    const was = (p.tds && p.tds[role]) || DEFAULT_CONFIG.tds[role], nw = (b.tds && b.tds[role]) || {};
    tds[role] = { rate: num(nw.rate, 0, 0.3, was.rate), threshold: Math.round(num(nw.threshold, 0, 10000000, was.threshold)),
      section: String(nw.section != null ? nw.section : was.section).replace(/[^0-9A-Za-z()-]/g, '').slice(0, 12) };
  }
  return {
    enabled: b.enabled != null ? b.enabled === true : !!p.enabled,
    mode: b.mode === 'auto' || b.mode === 'manual' ? b.mode : (p.mode === 'auto' ? 'auto' : 'manual'),
    payDay: Math.round(num(b.payDay, 1, 28, p.payDay)), holdDays: Math.round(num(b.holdDays, 0, 90, p.holdDays)),
    minPayout: Math.round(num(b.minPayout, 1, 100000, p.minPayout)), approvalAbove: Math.round(num(b.approvalAbove, 1, 10000000, p.approvalAbove)),
    autoRunCap: Math.round(num(b.autoRunCap, 1, 100000000, p.autoRunCap)), tds,
  };
}

/* Bank/UPI + PAN a payee submits once. The full numbers are stored only server-side (KV). */
export function cleanPayee(b = {}) {
  const holder = String(b.holder || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const pan = String(b.pan || '').toUpperCase().replace(/\s/g, '');
  const account = String(b.account || '').replace(/\s/g, ''), account2 = String(b.account2 != null ? b.account2 : b.account || '').replace(/\s/g, '');
  const ifsc = String(b.ifsc || '').toUpperCase().trim(), upi = String(b.upi || '').trim();
  const errors = [];
  if (holder.length < 3) errors.push('Enter the name exactly as it appears on the bank account.');
  if (!PAN_RE.test(pan)) errors.push('PAN looks wrong. It has 10 characters, like ABCDE1234F.');
  if (account || ifsc) {
    if (!/^\d{9,18}$/.test(account)) errors.push('Account number should be 9 to 18 digits.');
    else if (account !== account2) errors.push('The two account numbers do not match.');
    if (!IFSC_RE.test(ifsc)) errors.push('IFSC looks wrong. It has 11 characters, like SBIN0001234.');
  }
  if (upi && !UPI_RE.test(upi)) errors.push('UPI ID looks wrong. It looks like name@bank.');
  if (!account && !upi) errors.push('Add a bank account or a UPI ID.');
  return { ok: !errors.length, errors, value: { holder, pan, account: account || '', ifsc: account ? ifsc : '', upi } };
}
export const maskPan = (pan) => (pan && pan.length === 10 ? pan.slice(0, 2) + '•••••' + pan.slice(7) : '');
export const payeeHint = (p) => !p ? '' : [p.account ? 'a/c ••••' + p.account.slice(-4) + ' · ' + p.ifsc : '', p.upi ? p.upi.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : ''].filter(Boolean).join(' · ');

/* TDS on this payout. Once the person's earnings in the tax year cross the threshold, tax is due on the whole
 * year's amount, so anything not deducted earlier is caught up here (never more than this payout). */
export function tdsFor({ gross, yearGrossBefore = 0, yearTdsBefore = 0, rule }) {
  const g = rupees(gross);
  if (!rule || !(rule.rate > 0) || !g) return 0;
  const yearGross = rupees(yearGrossBefore) + g;
  if (rule.threshold > 0 && yearGross <= rule.threshold) return 0;
  return Math.max(0, Math.min(g, Math.round(rule.rate * yearGross) - rupees(yearTdsBefore)));
}

/* Which rail carries this amount: UPI up to Rs 1 lakh when that is all we have, IMPS up to Rs 2 lakh, NEFT above. */
export function railFor(payee, net) {
  if (payee && payee.account && payee.ifsc && (!payee.upi || net > RAIL_MAX.upi)) return net > RAIL_MAX.imps ? 'neft' : 'imps';
  return payee && payee.upi ? 'upi' : (net > RAIL_MAX.imps ? 'neft' : 'imps');
}

export const transferIdFor = (month, emailHash, attempt = 0) => ('rwer_' + month.replace('-', '') + '_' + String(emailHash).slice(0, 16) + (attempt ? '_r' + attempt : '')).slice(0, 40);

/* One line per account. accounts: earnings accounts with `hash`; payees: { [hash]: payee }. */
export function buildLines({ accounts = [], payees = {}, config = DEFAULT_CONFIG, nowMs = Date.now() }) {
  const cfg = cleanConfig({}, config), month = istMonthOf(nowMs), fy = String(taxYearOf(nowMs));
  const cutoff = nowMs - cfg.holdDays * 864e5, lines = [];
  for (const a of accounts) {
    if (!a || !Array.isArray(a.entries)) continue;
    const due = a.entries.filter((x) => x.status === 'available' && Date.parse(x.at) <= cutoff);
    const gross = due.reduce((t, x) => t + rupees(x.amount), 0);
    if (!gross) continue;
    const p = payees[a.hash] || null, rule = cfg.tds[a.role] || { rate: 0, threshold: 0, section: '' };
    const year = (p && p.fy && p.fy[fy]) || { gross: 0, tds: 0 };
    const tds = tdsFor({ gross, yearGrossBefore: year.gross, yearTdsBefore: year.tds, rule });
    const line = { email: a.email, hash: a.hash, name: a.name || '', role: a.role, entryIds: due.map((x) => x.id), gross, tds, net: gross - tds,
      section: tds ? rule.section : '', fy, pan: p ? maskPan(p.pan) : '', payee: payeeHint(p), transferId: transferIdFor(month, a.hash), status: 'ready', reason: '' };
    if (gross < cfg.minPayout) { line.status = 'held'; line.reason = 'below_minimum'; }
    else if (!p) { line.status = 'held'; line.reason = 'no_payout_details'; }
    else if (!PAN_RE.test(p.pan || '')) { line.status = 'held'; line.reason = 'no_pan'; }
    else if (!p.verified) { line.status = 'held'; line.reason = 'details_not_verified'; }
    else if (line.net > cfg.approvalAbove) { line.status = 'needs_approval'; line.reason = 'above_auto_limit'; }
    else if (p.upi && !p.account && line.net > RAIL_MAX.upi) { line.status = 'needs_approval'; line.reason = 'above_upi_limit'; }
    lines.push(line);
  }
  /* the month's automatic total is capped too: smallest payouts first, so the cap holds back the fewest people */
  let auto = 0;
  for (const l of [...lines].filter((x) => x.status === 'ready').sort((x, y) => x.net - y.net)) {
    if (auto + l.net > cfg.autoRunCap) { l.status = 'needs_approval'; l.reason = 'above_month_cap'; } else auto += l.net;
  }
  return lines.sort((x, y) => y.gross - x.gross);
}

export function runTotals(lines = []) {
  const t = { lines: lines.length, gross: 0, tds: 0, net: 0, paid: 0, held: 0, waiting: 0 };
  for (const l of lines) {
    if (l.status === 'held' || l.status === 'cancelled') { t.held += l.gross; continue; }
    t.gross += l.gross; t.tds += l.tds; t.net += l.net;
    if (l.status === 'paid') t.paid += l.net; else t.waiting += l.net;
  }
  return t;
}

/* Review-only summary of the same payout lines; deliberately excludes shop wallet credits,
 * which are redemption balances, not bank-payable earnings. No provider calls or approvals. */
export function previewReadiness(lines = []) {
  const result = { eligible: { people: 0, net: 0 }, approval: { people: 0, net: 0 }, held: { people: 0, gross: 0 }, reasons: {} };
  for (const line of lines) {
    if (line.status === 'ready') { result.eligible.people++; result.eligible.net += line.net; }
    else if (line.status === 'needs_approval') { result.approval.people++; result.approval.net += line.net; }
    else if (line.status === 'held') { result.held.people++; result.held.gross += line.gross; }
    if (line.reason) result.reasons[line.reason] = (result.reasons[line.reason] || 0) + 1;
  }
  return result;
}

/* Ledger export for the CA: one row per paid or open line, PAN in full (admin only). */
export function ledgerCsv(run, payees = {}) {
  const esc = (v) => { const s = String(v == null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const rows = [['month', 'name', 'email', 'role', 'pan', 'gross_inr', 'tds_inr', 'tds_section', 'net_inr', 'status', 'paid_at', 'utr', 'financial_year']];
  for (const l of run.lines || []) {
    const p = payees[l.hash] || {};
    rows.push([run.month, l.name, l.email, l.role, p.pan || '', l.gross, l.tds, l.section, l.net, l.status + (l.reason ? ':' + l.reason : ''), l.paidAt || '', l.utr || '', 'FY' + l.fy + '-' + String(Number(l.fy) + 1).slice(2)]);
  }
  return rows.map((r) => r.map(esc).join(',')).join('\n') + '\n';
}
