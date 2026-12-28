/* RoamWise continuity: keep the company safe and handed over if the founder stops responding (founder ask, 18 Dec
 * 2026: "if I die, it should continue for life"). The company (Pvt Ltd) outlives the founder; this makes sure the
 * running system does too, without guessing about anyone's health.
 *
 * Every founder action is a check-in: opening Admin > Autopilot, the one-tap link in a reminder email, or
 * POST /admin/autopilot/checkin. Days since the last check-in decide the stage:
 *   ok        nothing happens
 *   remind    last week before the limit: a gentle email to the founder every 3 days with a one-tap link
 *   warn      past the limit: a daily email to the founder saying stewards will be told in N days
 *   handover  limit + grace: safe mode on (payout hold, continuity flag) and the stewards get the handover pack once,
 *             then the daily Autopilot digest goes to them too. One founder check-in reverses all of it.
 * Stewards (successor, executor, CA) are configured in Admin > Autopilot and stored only in KV, never in this
 * public repo. Pure: no storage or network here. */

const DAY = 86400000;
export const DEFAULTS = Object.freeze({ enabled: false, quietDays: 21, graceDays: 7, remindEvery: 3, stewards: [] });
export const ROLES = Object.freeze(['successor', 'executor', 'director', 'ca', 'advisor']);

const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(String(e || '').trim());
export function cleanConfig(c = {}) {
  const n = (v, lo, hi, d) => (Number.isFinite(Number(v)) ? Math.min(hi, Math.max(lo, Math.round(Number(v)))) : d);
  return {
    enabled: c.enabled === true,
    quietDays: n(c.quietDays, 7, 180, DEFAULTS.quietDays),
    graceDays: n(c.graceDays, 2, 60, DEFAULTS.graceDays),
    remindEvery: n(c.remindEvery, 1, 14, DEFAULTS.remindEvery),
    stewards: (Array.isArray(c.stewards) ? c.stewards : []).slice(0, 6)
      .map((s) => ({ name: String(s && s.name || '').replace(/[<>\u0000-\u001f]/g, '').trim().slice(0, 80), email: String(s && s.email || '').trim().toLowerCase().slice(0, 254), role: ROLES.includes(s && s.role) ? s.role : 'successor' }))
      .filter((s) => s.name && validEmail(s.email)),
  };
}

/* state: { lastCheckIn: ISO, lastMail: ISO, handedOverAt: ISO|null } */
export function stageOf(cfg, state, nowMs) {
  const c = { ...DEFAULTS, ...(cfg || {}) };
  if (!c.enabled) return { stage: 'off' };
  const last = Date.parse((state && state.lastCheckIn) || 0);
  if (!last) return { stage: 'ok', days: 0, note: 'first check-in pending' };
  const days = Math.floor((nowMs - last) / DAY);
  const base = { days, limit: c.quietDays, handoverIn: Math.max(0, c.quietDays + c.graceDays - days) };
  if (days >= c.quietDays + c.graceDays) return { ...base, stage: c.stewards.length ? 'handover' : 'warn', noStewards: !c.stewards.length };
  if (days >= c.quietDays) return { ...base, stage: 'warn' };
  if (days >= c.quietDays - 7) return { ...base, stage: 'remind' };
  return { ...base, stage: 'ok' };
}

/* Should an email go out now for this stage? Dedupe so nobody is spammed. */
export function mailDue(cfg, state, st, nowMs) {
  const c = { ...DEFAULTS, ...(cfg || {}) }, lastMail = Date.parse((state && state.lastMail) || 0);
  if (st.stage === 'remind') return !lastMail || nowMs - lastMail >= c.remindEvery * DAY - 3600e3;
  if (st.stage === 'warn') return !lastMail || nowMs - lastMail >= DAY - 3600e3;
  if (st.stage === 'handover') return !(state && state.handedOverAt);
  return false;
}

/* The handover pack: where everything is and what to do first. No secrets and no balances in plain email; it points
 * to the sealed recovery file, the legal vault and the admin pages. facts: { pnl, cash, compliance, staff } */
export function handoverText({ founder = 'Mohit Pandey', steward, days, facts = {} }) {
  const L = [
    'Dear ' + (steward && steward.name ? steward.name.split(' ')[0] : 'colleague') + ',', '',
    'You are named as ' + ((steward && steward.role) || 'a steward') + ' for RoamWise. ' + founder + ' has not checked in for ' + days + ' days, so RoamWise has moved itself into safe mode and is handing over to you, as he asked.', '',
    'This may simply mean he is travelling or unwell. Please try to reach him or his family first. If he checks in, everything goes back to normal by itself.', '',
    'WHAT RoamWise HAS ALREADY DONE',
    '- Existing guest bookings and refunds continue. Guest and partner money is never the company\'s to spend.',
    '- Creator and partner auto-payouts now wait for approval (payout hold).',
    '- The daily Autopilot summary now comes to you as well.', '',
    'FIRST 7 DAYS',
    '1. Open the sealed recovery envelope (SECRETS-RECOVERY.md) held by the executor. It lists every account and how to regain access. Do not share it by email.',
    '2. Ask the remaining director or the executor to give you admin access (Firebase admins, GitHub, Cloudflare, Google Workspace) using the legal documents.',
    '3. Call the CA: tell them, keep filings and TDS deposits on time.',
    '4. Tell the bank through the company (not personally) and follow its process for a change in signatories.',
    '5. Read Admin > Autopilot: it shows money, dues, compliance dates and what needs a person.', '',
    'FIRST 30 DAYS',
    '- Board meeting: confirm or appoint directors, update bank signatories, record the transmission of shares to the legal heirs (as set out in the will and share nominations).',
    '- Decide with the heirs: continue as is, hire an operator, or sell. The AI roles in Admin > Autopilot keep daily work running meanwhile.',
    '- Then release the payout hold in Admin > Capital.', '',
    'FIRST 90 DAYS',
    '- Run the yearly succession drill: restore a backup, rotate all secrets, review every item in the long-view register.',
  ];
  if (facts.compliance && facts.compliance.length) L.push('', 'DUE SOON', ...facts.compliance.slice(0, 6).map((c) => '- ' + c.due + ': ' + c.title + ' (' + c.who + ')'));
  if (facts.cashShort) L.push('', 'CASH: the forecast says cash runs under the minimum in the week of ' + facts.cashShort + '. See Admin > Capital.');
  L.push('', 'Admin: https://roamwise.co.in/admin/autopilot/', 'Runbook: SUCCESSION.md in the RoamWise code repository.', '', 'This message was sent automatically by RoamWise on ' + founder + '\'s written instruction.', '', 'Regards,', 'RoamWise', 'support@roamwise.co.in');
  return L.join('\n');
}
