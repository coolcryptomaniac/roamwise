#!/usr/bin/env node
/* ============================================================================
   tools/compliance-check.mjs — does the code still match the law register?
   ============================================================================
   node tools/compliance-check.mjs            offline checks (CI-safe)
   node tools/compliance-check.mjs --online   also checks every official source link answers
   Exit 1 on any FAIL. Writes a Markdown report to stdout and to $GITHUB_STEP_SUMMARY.

   FAIL  a law review is overdue · code constants drift from registry facts · card data
         fields appear in code · onboarding prices could come from the browser ·
         user-facing onboarding text cites pre-2026 TDS section numbers as current
   WARN  a draft law may have become final · a milestone is within 60 days · a source
         link did not answer · legacy files still quote old section numbers
   ========================================================================= */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { LAWS, fact } from '../compliance/registry.mjs';
import { SANCTIONS, COUNTRY_NAMES } from '../compliance/countries.mjs';
import { REFUND_WINDOW_DAYS, EARNINGS_CAP_INR } from '../onboard/roles.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const exists = (p) => fs.existsSync(path.join(ROOT, p));
const today = new Date(process.env.COMPLIANCE_TODAY || Date.now());
const DAY = 86400000;
const rows = [];
const add = (level, area, msg) => rows.push({ level, area, msg });

/* 1. Register integrity + review cadence */
for (const l of LAWS) {
  if (!/^https:\/\//.test(l.source || '')) add('FAIL', l.id, 'No official https source.');
  const age = Math.floor((today - Date.parse(l.reviewedOn)) / DAY);
  if (!(age >= 0)) add('FAIL', l.id, 'Bad reviewedOn date.');
  else if (age > l.reviewDays) add('FAIL', l.id, `Review overdue: last checked ${l.reviewedOn} (${age} days ago, every ${l.reviewDays}). Re-read ${l.source}, update registry.mjs, bump reviewedOn.`);
  else if (age > l.reviewDays - 14) add('WARN', l.id, `Review due within ${l.reviewDays - age} days.`);
  if (l.status === 'draft') add('WARN', l.id, `Draft law — check whether it is final: ${l.watch || l.title}.`);
  for (const m of l.milestones || []) {
    const d = Math.floor((Date.parse(m.on) - today) / DAY);
    if (d >= 0 && d <= 60) add('WARN', l.id, `${m.on} (${d} days): ${m.what}. Confirm the code is ready.`);
    if (d < 0 && d > -30) add('WARN', l.id, `In force since ${m.on}: ${m.what}. Confirm the code follows it, then remove this milestone.`);
  }
  for (const c of l.code || []) if (!exists(c)) add('FAIL', l.id, `Referenced code file missing: ${c}`);
}

/* 2. Drift between code constants and the register */
const policy = read('refund-policy.html');
if (!policy.includes('within ' + REFUND_WINDOW_DAYS + ' days')) add('FAIL', 'refund-policy', `refund-policy.html does not state the ${REFUND_WINDOW_DAYS}-day window used in onboard/roles.mjs.`);
if (!/14 days/.test(policy)) add('FAIL', 'eu.consumer', 'refund-policy.html does not state the 14-day EU/UK consumer window used by compliance/engine.mjs.');
const pay = read('worker/handlers/onboard-pay.js');
if (!pay.includes('rate: ' + fact('in.gst.platform', 'platformGstPct') / 100)) add('FAIL', 'in.gst.platform', 'onboard-pay.js GST rate differs from registry platformGstPct.');
if (/body\.(amount|price|inr|paise)|form\.(amount|price|inr|paise)/.test(pay + read('worker/handlers/onboard.js'))) add('FAIL', 'pricing', 'Onboarding handlers read an amount from the request body. Prices must come from priceFor().');
if (!read('onboard/core.mjs').includes("checkPartner")) add('FAIL', 'global.sanctions', 'onboard/core.mjs no longer runs compliance/engine.mjs checkPartner().');
if (!read('onboard/mou.mjs').includes(String(EARNINGS_CAP_INR === 10000 ? 'EARNINGS_CAP_INR' : EARNINGS_CAP_INR))) add('FAIL', 'earnings-cap', 'MOU no longer states the earnings cap.');
if (fact('in.dpdp', 'adultAge') !== 18 || !read('onboard/core.mjs').includes('18 or older')) add('FAIL', 'in.dpdp', 'Onboarding no longer enforces the 18+ rule (DPDP verifiable parental consent applies to anyone under 18).');
for (const cc of Object.keys(SANCTIONS)) if (!COUNTRY_NAMES[cc]) add('FAIL', 'global.sanctions', `Sanctioned code ${cc} missing from the country list (the form could not catch it).`);

/* 3. Code scans */
const SCAN_DIRS = ['worker', 'js', 'onboard', 'partner', 'shop', 'pay', 'wallet', 'compliance'];
const files = [];
const walk = (d) => { for (const f of fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) { if (!/node_modules|vendor|\.git/.test(f.name)) walk(p); } else if (/\.(m?js|html)$/.test(f.name)) files.push(p); } };
SCAN_DIRS.filter(exists).forEach(walk);
for (const f of files) {
  const s = read(f);
  if (/\b(cvv|cvc|cardNumber|card_number|cardnum|expiryMonth|card_expiry)\b\s*[:=]/i.test(s)) add('FAIL', 'global.pci', `${f} handles a card-data field. Cards must only be entered on the payment gateway's page.`);
  if (/^(onboard|compliance)\//.test(f) || /onboard/.test(f)) {
    const old = s.match(/\b(?:section|s\.)\s*19[2-6][A-Z-]*\b/gi) || [];
    const bad = old.filter((m) => !new RegExp(m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '[^\\n]{0,40}\\b(old|1961)\\b|\\bold\\s+' + m.replace(/^(section|s\.)\s*/i, ''), 'i').test(s));
    if (bad.length) add('FAIL', 'in.ita2025.tds', `${f} cites ${bad.join(', ')} — use Income-tax Act 2025 s.393 (old numbers make filings defective from 1 April 2026).`);
  }
}
for (const legacy of ['features/finance-tax/compliance-engine.js', 'COMPLIANCE-FIRST-BUSINESS-MODEL.md']) if (exists(legacy) && /194-O|194O/.test(read(legacy)) && !/393/.test(read(legacy))) add('WARN', 'in.ita2025.tds', `${legacy} still quotes 194-O without the new s.393 number.`);

/* 4. Optional: official sources answer */
if (process.argv.includes('--online')) {
  for (const l of LAWS) {
    try { const r = await fetch(l.source, { method: 'GET', redirect: 'follow', headers: { 'user-agent': 'RoamWise-compliance-check/1.0' }, signal: AbortSignal.timeout(20000) }); if (r.status >= 400) add('WARN', l.id, `Source answered ${r.status}: ${l.source}`); }
    catch (e) { add('WARN', l.id, `Source unreachable (${e.name}): ${l.source}`); }
  }
}

const fails = rows.filter((r) => r.level === 'FAIL'), warns = rows.filter((r) => r.level === 'WARN');
const md = ['# RoamWise compliance check — ' + today.toISOString().slice(0, 10), '', `${LAWS.length} laws in the register · ${fails.length} fail · ${warns.length} warn`, '',
  ...(rows.length ? ['| Level | Rule | Detail |', '|---|---|---|', ...rows.map((r) => `| ${r.level} | ${r.area} | ${r.msg.replace(/\|/g, '/')} |`)] : ['All checks passed.']),
  '', '_Decision support, not legal advice. A CA/lawyer confirms anything marked FAIL before money moves._'].join('\n');
console.log(md);
if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
process.exit(fails.length ? 1 : 0);
