/* ============================================================================
   compliance/engine.mjs — country-aware checks used by onboarding and payments
   ============================================================================
   checkPartner(input)  → may this person join, can money flow, what must they give us
   checkMoney(input)    → may this payment / payout run automatically
   tdsFor(kind, ytd, hasPan) → Indian withholding under s.393 (Income-tax Act 2025)
   refundWindowDays(cc, consumer) → 7 days, or 14 for EU/UK consumers
   Pure functions; every number comes from registry.mjs `facts`. Browser + Worker.
   ========================================================================= */
import { fact } from './registry.mjs';
import { SANCTIONS, BLOCKED_REGIONS, regionOf, isEuMember, COUNTRY_NAMES } from './countries.mjs';

const BASE_REFUND_DAYS = 7;
export const PAN_RE = /^[A-Z]{5}\d{4}[A-Z]$/;

/* Which TDS head applies to money a role earns through RoamWise. */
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

/* input: { cc, role, earns, town, pan, taxId, dob, usTin, ytd:{fees,benefits,eco} }
   → { allow, block, money:'auto'|'hold'|'blocked', require:[{k,label,when,law}], notices:[{text,law}], tds:[], refundDays, laws:[] } */
export function checkPartner(input = {}) {
  const cc = String(input.cc || '').toUpperCase(), region = regionOf(cc), out = { allow: true, block: '', money: 'auto', require: [], notices: [], tds: [], refundDays: refundWindowDays(cc), laws: [] };
  const law = (id) => { if (!out.laws.includes(id)) out.laws.push(id); return id; };
  const need = (k, label, when, id) => out.require.push({ k, label, when, law: law(id) });
  const note = (text, id) => out.notices.push({ text, law: law(id) });
  if (!COUNTRY_NAMES[cc]) { out.allow = false; out.block = 'Choose your country.'; return out; }

  /* sanctions first */
  const s = SANCTIONS[cc];
  if (s === 'block' || BLOCKED_REGIONS.test(String(input.town || ''))) {
    law('global.sanctions'); out.allow = false; out.money = 'blocked';
    out.block = 'RoamWise cannot accept partners from this country or region because of international sanctions that our bank and payment partners must follow.';
    return out;
  }
  if (s === 'restricted') { out.money = 'hold'; note('Payments and payouts for partners in ' + COUNTRY_NAMES[cc] + ' are checked by a person first because of sanctions screening by banks and card networks.', 'global.sanctions'); }

  /* data protection notice by region */
  if (region === 'IN') law('in.dpdp');
  if (region === 'EU') note('Your data is handled under the EU GDPR. It is processed in India with Standard Contractual Clauses; you can access, export or erase it from your status page.', 'eu.gdpr');
  if (region === 'UK') note('Your data is handled under the UK GDPR. You can access, export or erase it from your status page.', 'uk.gdpr');
  if (region === 'US') law('us.coppa');

  /* advertising disclosure for creators */
  if (input.role === 'creator' || input.role === 'campus') law({ IN: 'in.asci.influencer', US: 'us.ftc.endorse', EU: 'eu.consumer', UK: 'uk.consumer' }[region] || 'in.asci.influencer');

  if (!input.earns) return out;

  /* money out */
  if (region === 'IN') {
    law('in.rbi.pa');
    const kind = TDS_KIND[input.role] || 'fees', y = input.ytd || {}, hasPan = PAN_RE.test(String(input.pan || '').toUpperCase());
    const main = tdsFor(kind, y[kind], hasPan); if (main) out.tds.push(main);
    if (input.role === 'creator') { const b = tdsFor('benefits', y.benefits, hasPan); out.tds.push(b); }
    if (!hasPan) need('pan', 'PAN (Permanent Account Number)', out.tds.some((t) => t.applies || t.near) ? 'now' : 'before_threshold', 'in.ita2025.tds');
    if (out.tds.some((t) => t.applies)) note('Tax is deducted at source on your RoamWise earnings this year under section 393 of the Income-tax Act 2025. A TDS certificate is issued.', 'in.ita2025.tds');
  } else {
    if (out.money === 'auto') out.money = 'hold';
    note('Payouts outside India go through a bank international transfer after the tax paperwork (Form 15CA/15CB and any withholding) is done, so they are sent by hand, not instantly.', 'in.fema.current');
    if (isEuMember(cc)) { need('taxId', 'Tax identification number (TIN) of your country', 'before_payout', 'eu.dac7'); need('dob', 'Date of birth', 'before_payout', 'eu.dac7'); }
    if (region === 'UK') { need('taxId', 'UK tax reference (UTR or NI number)', 'before_payout', 'uk.drr'); need('dob', 'Date of birth', 'before_payout', 'uk.drr'); }
    if (region === 'US') need('usTin', 'US taxpayer ID for Form W-9 (SSN/ITIN/EIN)', 'before_payout', 'us.irs.info');
  }
  return out;
}

/* Gate for a single money movement. dir: 'in' (they pay RoamWise) | 'out' (RoamWise pays them). */
export function checkMoney({ cc, dir = 'in', town = '' } = {}) {
  const code = String(cc || 'IN').toUpperCase(), s = SANCTIONS[code];
  if (s === 'block' || BLOCKED_REGIONS.test(String(town))) return { run: 'blocked', why: 'Sanctioned country or region.', law: 'global.sanctions' };
  if (s === 'restricted') return { run: 'hold', why: 'Restricted country: a person checks sanctions screening first.', law: 'global.sanctions' };
  if (dir === 'out' && code !== 'IN') return { run: 'hold', why: 'Cross-border payout: bank remittance with Form 15CA/15CB and withholding.', law: 'in.fema.current' };
  return { run: 'auto', why: '', law: dir === 'out' ? 'in.rbi.pa' : 'in.rbi.pa' };
}
