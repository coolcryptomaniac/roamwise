import test from 'node:test';
import assert from 'node:assert/strict';
import { LAWS, fact } from '../compliance/registry.mjs';
import { checkPartner, checkMoney, tdsFor, refundWindowDays } from '../compliance/engine.mjs';
import { regionOf, SANCTIONS } from '../compliance/countries.mjs';
import { validate, refundDecision } from '../onboard/core.mjs';
import { buildMou, mouPlainText } from '../onboard/mou.mjs';

test('every law has an official https source, a review date and a cadence', () => {
  const ids = new Set();
  for (const l of LAWS) {
    assert.ok(!ids.has(l.id), 'duplicate ' + l.id); ids.add(l.id);
    assert.match(l.source, /^https:\/\//, l.id);
    assert.match(l.reviewedOn, /^\d{4}-\d{2}-\d{2}$/, l.id);
    assert.ok(l.reviewDays > 0 && l.reviewDays <= 365, l.id);
    assert.ok(['in_force', 'phased', 'draft', 'watch', 'practice'].includes(l.status), l.id);
    assert.ok(l.rule && l.roamwise && l.title, l.id);
  }
});

test('Indian TDS uses Income-tax Act 2025 s.393 numbers and thresholds', () => {
  assert.equal(tdsFor('benefits', 20000, true).applies, false);
  const b = tdsFor('benefits', 20001, true); assert.equal(b.applies, true); assert.equal(b.ratePct, 10); assert.match(b.section, /393/);
  assert.equal(tdsFor('fees', 60000, false).ratePct, 20, 'no PAN → higher rate');
  assert.equal(tdsFor('eco', 600000, true).ratePct, 0.1);
  assert.equal(tdsFor('fees', 45000, true).near, true);
});

test('one blocked list: genuinely banned / high-risk countries refused, everyone else joins', () => {
  for (const cc of ['IR', 'KP', 'CU', 'RU', 'BY', 'MM', 'PK', 'VE']) { const r = checkPartner({ cc, role: 'creator', earns: true }); assert.equal(r.allow, false, cc); assert.match(r.block, /onboard\/countries/); }
  assert.equal(checkPartner({ cc: 'UA', role: 'guide', earns: true, town: 'Sevastopol' }).allow, false);
  for (const cc of ['UA', 'CN', 'BD', 'AE', 'US', 'IQ', 'LB', 'SY']) assert.equal(checkPartner({ cc, role: 'creator', earns: true }).allow, true, cc);
  assert.equal(checkMoney({ cc: 'KP' }).run, 'blocked');
  assert.equal(checkMoney({ cc: 'IN', dir: 'out' }).run, 'auto');
  assert.equal(checkMoney({ cc: 'DE', dir: 'out' }).run, 'bank_transfer');
  assert.equal(checkMoney({ cc: 'DE', dir: 'in' }).run, 'auto');
  for (const cc of Object.keys(SANCTIONS)) assert.ok(regionOf(cc));
});

test('foreign partners: self-certify local law; EU/UK get a GDPR notice; no foreign tax-ID demands; India keeps PAN/TDS', () => {
  const de = checkPartner({ cc: 'DE', role: 'guide', earns: true });
  assert.equal(de.localLaw, true); assert.deepEqual(de.require, []); assert.equal(de.money, 'bank_transfer');
  assert.ok(de.notices.some((n) => /own country/.test(n.text)) && de.notices.some((n) => /GDPR/.test(n.text)));
  assert.ok(!checkPartner({ cc: 'US', role: 'creator', earns: true }).notices.some((n) => /GDPR/.test(n.text)));
  assert.ok(checkPartner({ cc: 'GB', role: 'creator', earns: true }).notices.some((n) => /UK GDPR/.test(n.text)));
  const india = checkPartner({ cc: 'IN', role: 'creator', earns: true, ytd: { fees: 45000 } });
  assert.equal(india.money, 'auto'); assert.equal(india.localLaw, false); assert.equal(india.require[0].k, 'pan'); assert.equal(india.require[0].when, 'now');
});

test('consumer refund window is 14 days in the EU/UK, 7 elsewhere, and the refund engine honours it', () => {
  assert.equal(refundWindowDays('FR'), fact('eu.consumer', 'withdrawalDays'));
  assert.equal(refundWindowDays('GB'), 14); assert.equal(refundWindowDays('IN'), 7); assert.equal(refundWindowDays('US'), 7);
  const now = Date.parse('2026-11-29T00:00:00Z'), paid = { status: 'paid', amountPaise: 100, paidAt: '2026-11-19T00:00:00Z', refunds: [] };
  assert.equal(refundDecision(paid, 'requested', now).action, 'refuse');
  assert.equal(refundDecision({ ...paid, refundDays: 14 }, 'requested', now).action, 'refund');
});

const base = { fullName: 'Lena Weber', email: 'lena@example.de', whatsapp: '+4915112345678', country: 'Germany', town: 'Munich', state: 'Uttarakhand', lang: 'English', entity: 'Individual', consents: { adult: true, truth: true, mou: true, privacy: true, localLaw: true }, signature: 'Lena Weber',
  guideTypes: ['Treks'], areas: 'Kumaon', experienceYears: 5, groupMax: 8, dayRate: 3000, languages: 'German, English', firstAid: 'Valid certificate' };

test('onboarding: foreign partner accepted after self-certifying, state forced to Outside India, MOU gets the partners-abroad section', () => {
  const v = validate('guide', base);
  assert.equal(v.ok, true, v.errors.join(' '));
  assert.equal(v.record.countryCode, 'DE'); assert.equal(v.record.state, 'Outside India');
  assert.equal(v.record.compliance.money, 'bank_transfer');
  assert.ok(v.warnings.some((w) => /GDPR/.test(w)));
  assert.match(validate('guide', { ...base, consents: { ...base.consents, localLaw: false } }).errors.join(' '), /own country/);
  const t = mouPlainText(buildMou('guide', v.record, { mouId: 'X', signedAtIso: '2026-11-29T00:00:00Z', signerName: 'Lena Weber', planLabel: 'Free' }));
  assert.match(t, /Partners outside India/); assert.match(t, /Germany/); assert.match(t, /independent partner/); assert.match(t, /sanctions list/); assert.doesNotMatch(t, /DAC7/);
  assert.equal(validate('guide', { ...base, country: 'Iran' }).ok, false);
  assert.match(validate('guide', { ...base, country: 'India', state: 'Outside India' }).errors.join(' '), /Indian state/);
  assert.match(validate('creator', { ...base, country: 'India', state: 'Uttarakhand', pin: '263601', primaryHandle: 'https://x.com/l', followers: '1K–10K', niches: ['Travel'], deliverables: ['Reels'], dealModes: ['Paid only'], pan: 'BAD' }).errors.join(' '), /PAN/);
});

test('law watch parses RSS and Atom and keeps only recent, relevant items', async () => {
  const { parseFeed, relevant } = await import('../tools/law-watch.mjs');
  const rss = '<rss><channel><item><title><![CDATA[RBI issues Master Direction on Prepaid Payment Instruments]]></title><link>https://rbi.org.in/x</link><pubDate>Fri, 27 Nov 2026 10:00:00 GMT</pubDate></item><item><title>Monetary policy statement</title><link>https://rbi.org.in/y</link><pubDate>Fri, 27 Nov 2026 10:00:00 GMT</pubDate></item><item><title>Payment aggregator licence list</title><link>https://rbi.org.in/z</link><pubDate>Mon, 02 Mar 2026 10:00:00 GMT</pubDate></item></channel></rss>';
  const atom = '<feed><entry><title>OFAC Iran-related designations</title><link href="https://ofac.treasury.gov/a"/><updated>2026-11-26T00:00:00Z</updated></entry></feed>';
  const now = Date.parse('2026-11-29T00:00:00Z');
  assert.deepEqual(relevant(parseFeed(rss), now, 8).map((i) => i.link), ['https://rbi.org.in/x']);
  assert.equal(relevant(parseFeed(atom), now, 8)[0].link, 'https://ofac.treasury.gov/a');
});

test('compliance check passes on the current code', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync(process.execPath, ['tools/compliance-check.mjs'], { cwd: new URL('..', import.meta.url).pathname, env: { ...process.env, GITHUB_STEP_SUMMARY: '' } }).toString();
  assert.match(out, /0 fail/);
});
