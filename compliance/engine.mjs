/* ============================================================================
   compliance/engine.mjs — country-aware checks used by onboarding and payments
   ============================================================================
   Model (founder decision 29 Nov 2026, after GitLab / global-marketplace practice):
   - ONE public list of blocked countries (countries.mjs BLOCKED). Software refuses
     them automatically with a polite reason; nobody else is screened by country.
   - Everyone else joins as an independent partner and self-certifies that they
     follow their own country's laws, taxes, permits and licences and are not on a
     sanctions list. EU/EEA/UK partners also see a short GDPR privacy notice.
   - RoamWise still does what INDIAN law puts on RoamWise itself: TDS + PAN for
     Indian earners (Income-tax Act 2025 s.393), and bank remittance paperwork
     (Form 15CA/15CB) when it pays someone abroad.

   checkPartner(input)  → may this person join, can money flow automatically, what to show
   checkMoney(input)    → may this payment / payout run automatically
   tdsFor(kind, ytd, hasPan) → Indian withholding under s.393
   refundWindowDays(cc, consumer) → 7 days, or 14 for EU/UK consumers
   Pure functions; numbers come from registry.mjs `facts`. Browser + Worker.
   ========================================================================= */
import { fact } from './registry.mjs';
import { BLOCKED, BLOCKED_REGIONS, regionOf, COUNTRY_NAMES } from './countries.mjs';

const BASE_REFUND_DAYS = 7;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

/* Which Indian TDS head applies to money a role earns through RoamWise. */
export const TDS_KIND = { creator: 'fees', artist: 'fees', campus: 'fees', guide: 'eco', transport: 'eco', food: 'eco', operator: 'eco', wellness: 'eco', organiser: 'eco', property: 'eco' };

export function tdsFor(kind, ytdINR, hasPan) {
  const t = { fees: ['feesRatePct', 'feesThresholdINR', 'professional / technical fees (old 194J)'], benefits: ['benefitRatePct', 'benefitThresholdINR', 'benefit or perquisite such as a barter stay (old 194R)'], eco: ['ecoRatePct', 'ecoThresholdINR', 'e-commerce participant sales (old 194-O)'] }[kind];
  if (!t) return null;
  const threshold = fact('in.ita2025.tds', t[1]), applies = Number(ytdINR || 0) > threshold;
  const ratePct = applies ? (hasPan ? fact('in.ita2025.tds', t[0]) : Math.max(fact('in.ita2025.tds', t[0]), fact('in.ita2025.tds', 'noPanRatePct'))) : 0;
  return { section: 'Income-tax Act 2025 s.393(1)', head: t[2], thresholdINR: threshold, applies, ratePct, near: !applies && Number(ytdINR || 0) >= threshold * 0.8, law: 'in.ita2025.tds' };
}

export function refundWindowDays(cc, consumer = true) {
  const r = regionOf(cc);
  if (consumer && r === 'EU') return Math.max(BASE_REFUND_DAYS, fact('eu.consumer', 'withdrawalDays'));
  if (consumer && r === 'UK') return Math.max(BASE_REFUND_DAYS, fact('uk.consumer', 'withdrawalDays'));
  return BASE_REFUND_DAYS;
}

export const isBlocked = (cc, town = '') => !!BLOCKED[String(cc || '').toUpperCase()] || BLOCKED_REGIONS.test(String(town || ''));

/* input: { cc, role, earns, town, pan, ytd:{fees,benefits,eco} }
   → { allow, block, money:'auto'|'bank_transfer'|'blocked', localLaw, require:[], notices:[], tds:[], refundDays, laws:[] } */
export function checkPartner(input = {}) {
  const cc = String(input.cc || '').toUpperCase(), region = regionOf(cc);
  const out = { allow: true, block: '', money: 'auto', localLaw: cc !== 'IN', require: [], notices: [], tds: [], refundDays: refundWindowDays(cc), laws: [] };
  const law = (id) => { if (!out.laws.includes(id)) out.laws.push(id); return id; };
  const note = (text, id) => out.notices.push({ text, law: law(id) });
  if (!COUNTRY_NAMES[cc]) { out.allow = false; out.block = 'Choose your country.'; return out; }

  if (isBlocked(cc, input.town)) {
    law('global.sanctions'); out.allow = false; out.money = 'blocked';
    out.block = 'Sorry — RoamWise cannot take partners from ' + (BLOCKED[cc] ? COUNTRY_NAMES[cc] : 'this region') + ' right now (' + (BLOCKED[cc] || 'international sanctions') + '). See roamwise.co.in/onboard/countries/.';
    return out;
  }

  if (cc === 'IN') law('in.dpdp');
  else note('You join as an independent partner and follow the laws, taxes, permits and licences of your own country (and of any place you work). Please check them before you start.', 'global.local-law');
  if (region === 'EU' || region === 'UK') note('Privacy: your data is handled to GDPR standards' + (region === 'UK' ? ' (UK GDPR)' : '') + ' and processed in India with standard contractual safeguards. You can download or erase it any time from your status page.', region === 'UK' ? 'uk.gdpr' : 'eu.gdpr');

  if (!input.earns) return out;
  if (cc === 'IN') {
    law('in.rbi.pa');
    const kind = TDS_KIND[input.role] || 'fees', y = input.ytd || {}, hasPan = PAN_RE.test(String(input.pan || '').toUpperCase());
    const main = tdsFor(kind, y[kind], hasPan); if (main) out.tds.push(main);
    if (input.role === 'creator') out.tds.push(tdsFor('benefits', y.benefits, hasPan));
    if (!hasPan) out.require.push({ k: 'pan', label: 'PAN (Permanent Account Number)', when: out.tds.some((t) => t.applies || t.near) ? 'now' : 'before_threshold', law: law('in.ita2025.tds') });
    if (out.tds.some((t) => t.applies)) note('Tax is deducted at source on your RoamWise earnings this year under section 393 of the Income-tax Act 2025. A TDS certificate is issued.', 'in.ita2025.tds');
  } else {
    out.money = 'bank_transfer';
    note('Payouts outside India go by international bank transfer in INR (your bank may convert and charge a fee); RoamWise prepares the Indian paperwork itself.', 'in.fema.current');
  }
  return out;
}

/* Gate for one money movement. dir: 'in' (they pay RoamWise) | 'out' (RoamWise pays them). */
export function checkMoney({ cc, dir = 'in', town = '' } = {}) {
  const code = String(cc || 'IN').toUpperCase();
  if (isBlocked(code, town)) return { run: 'blocked', why: 'Blocked country or region.', law: 'global.sanctions' };
  if (dir === 'out' && code !== 'IN') return { run: 'bank_transfer', why: 'International bank transfer with Form 15CA/15CB.', law: 'in.fema.current' };
  return { run: 'auto', why: '', law: 'in.rbi.pa' };
}
