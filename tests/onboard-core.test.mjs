import test from 'node:test';
import assert from 'node:assert/strict';
import { ROLES, ROLE_IDS, EARNINGS_CAP_INR } from '../onboard/roles.mjs';
import { validate, plansFor, priceFor, decide, refundDecision, reminderDue, signatureMatches, phoneE164, publicProjection, mouNumber, fieldsFor, orderExpired } from '../onboard/core.mjs';
import { buildMou, mouPlainText, mouHtml } from '../onboard/mou.mjs';

const consents = { adult: true, truth: true, mou: true, privacy: true };
const base = { fullName: 'Asha Bisht', email: 'asha@example.com', whatsapp: '9876543210', country: 'India', town: 'Almora', state: 'Uttarakhand', pin: '263601', lang: 'English', entity: 'Individual', consents, signature: 'asha  BISHT' };
const creator = { ...base, primaryHandle: 'instagram.com/asha', followers: '1K–10K', niches: ['Travel'], deliverables: ['Reels'], dealModes: ['Barter (stay / meal in exchange)'] };

test('every role has a valid definition and a free plan', () => {
  for (const id of ROLE_IDS) {
    const R = ROLES[id];
    if (R.external) continue;
    assert.ok(R.plans.find((p) => p.id === 'free' && p.inr === 0), id);
    assert.ok(fieldsFor(id).length > 8, id);
    for (const f of fieldsFor(id)) if (f.type === 'select' || f.type === 'multi') assert.ok(f.opts && f.opts.length, id + '.' + f.k);
  }
});

test('a complete creator application validates and normalises', () => {
  const r = validate('creator', creator);
  assert.equal(r.ok, true, r.errors.join(' '));
  assert.equal(r.record.whatsapp, '+919876543210');
  assert.equal(r.record.primaryHandle, 'https://instagram.com/asha');
  assert.equal(r.record.email, 'asha@example.com');
});

test('missing consent, wrong signature, disposable email and bad formats are refused', () => {
  const r = validate('creator', { ...creator, email: 'x@mailinator.com', signature: 'Someone Else', consents: { ...consents, adult: false }, payoutUpi: 'bad', whatsapp: '123' });
  assert.equal(r.ok, false);
  const all = r.errors.join(' | ');
  for (const s of ['18', 'signature must match', 'permanent email', 'UPI', 'WhatsApp']) assert.match(all, new RegExp(s));
});

test('business signers must give a name, role and authority', () => {
  const r = validate('creator', { ...creator, entity: 'Sole proprietor' });
  assert.match(r.errors.join(' '), /Business name/);
  assert.match(r.errors.join(' '), /authorised/);
});

const TAXI = { pricingModel: 'Per km (with daily minimum km)', minKmPerDay: 250, driverAllowance: 300, driverNightStay: 'Guest arranges a room', driverFood: 'Driver manages', fuel: 'Included in the rate', tollsParking: 'Extra, at actual cost' };
test('regulated roles: PIN required, FSSAI and vehicle formats checked, private cars flagged', () => {
  const food = validate('food', { ...base, pin: '', foodType: 'Café', cuisines: 'Bal mithai', veg: 'Pure veg', seats: 10, avgSpend: 200, groupMeals: 'Yes', fssai: '123' });
  assert.match(food.errors.join(' '), /PIN code is required/);
  assert.match(food.errors.join(' '), /FSSAI/);
  const car = validate('transport', { ...base, vehicleTypes: ['Sedan'], fleetSize: 1, vehicleReg: 'uk 01 ab 1234', commercialPermit: 'No, private vehicle', routes: 'Almora–Nainital', perKm: 14, hillExperience: 8, driverIsOwner: 'I drive myself', ...TAXI, media: ['onboard-media/uidX12345/transport/p-AAAAAAAAAAAAAAAA.jpg', 'onboard-media/uidX12345/transport/p-BBBBBBBBBBBBBBBB.jpg'] });
  assert.equal(car.ok, true, car.errors.join(' '));
  assert.equal(car.record.vehicleReg, 'UK01AB1234');
  assert.ok(car.warnings.length);
  assert.equal(decide('transport', car.record, { emailVerified: true }).stage, 'review');
});

test('plans: paid artist tiers are off until config turns them on; prices clamp; browser cannot invent a plan', () => {
  assert.deepEqual(plansFor('artist').map((p) => p.id), ['free']);
  const cfg = { plans: { artist: { autopilot: { on: true } }, guide: { featured: { label: 'Featured', inr: 999999, days: 30, on: true } } } };
  assert.equal(priceFor('artist', 'autopilot', cfg).paise, 19900);
  assert.equal(priceFor('guide', 'featured', cfg).inr, 50000);
  assert.equal(priceFor('artist', 'premium', cfg), null);
  assert.equal(priceFor('creator', 'gold', cfg), null);
});

test('decide: live, live_unverified, verify_email and review', () => {
  const rec = validate('creator', creator).record;
  assert.equal(decide('creator', rec, { emailVerified: true }).stage, 'live');
  assert.equal(decide('creator', rec, { emailVerified: false }).stage, 'verify_email');
  assert.equal(decide('creator', rec, { emailVerified: true, duplicatePhoneOtherUid: true }).stage, 'review');
  const g = decide('guide', rec, { emailVerified: true, docs: {} });
  assert.equal(g.stage, 'live_unverified'); assert.deepEqual(g.missing, ['Government photo ID']);
  assert.equal(decide('guide', rec, { emailVerified: true, docs: {}, docsDeadlinePassed: true }).stage, 'needs_docs');
});

test('refunds: within 7 days automatic, duplicates always, after window refused, delivered goes to review', () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  const paid = { status: 'paid', amountPaise: 19900, paidAt: '2026-11-27T10:00:00Z', refunds: [] };
  assert.equal(refundDecision(paid, 'requested', now).action, 'refund');
  assert.equal(refundDecision({ ...paid, benefitDeliveredAt: '2026-11-28T00:00:00Z' }, 'requested', now).action, 'review');
  assert.equal(refundDecision({ ...paid, paidAt: '2026-11-01T00:00:00Z' }, 'requested', now).action, 'refuse');
  assert.equal(refundDecision({ ...paid, paidAt: '2026-11-01T00:00:00Z' }, 'duplicate', now).action, 'refund');
  assert.equal(refundDecision({ ...paid, refunds: [{ paise: 19900 }] }, 'duplicate', now).action, 'refuse');
  assert.equal(refundDecision({ ...paid, status: 'created' }, 'requested', now).action, 'refuse');
  assert.equal(refundDecision({ ...paid, paidAt: '2026-11-01T00:00:00Z' }, 'not_delivered', now).action, 'refund');
  assert.ok(orderExpired({ status: 'created', createdAt: '2026-11-27T00:00:00Z' }, now));
});

test('reminders fire once per scheduled day', () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  const app = { role: 'guide', stage: 'live_unverified', signedAt: '2026-11-26T09:00:00Z', missingDocs: ['Government photo ID'], payoutReady: true, remindersSent: {} };
  assert.deepEqual(reminderDue(app, now), { kind: 'docs', day: 2 });
  assert.equal(reminderDue({ ...app, remindersSent: { docs: [2] } }, now), null);
  assert.equal(reminderDue({ ...app, stage: 'withdrawn' }, now), null);
});

test('signature and phone helpers', () => {
  assert.ok(signatureMatches('  mohit  pandey ', 'Mohit Pandey'));
  assert.ok(!signatureMatches('Mohit', 'Mohit Pandey'));
  assert.equal(phoneE164('+44 7700 900123'), '+447700900123');
  assert.equal(phoneE164('09876543210'), '+919876543210');
  assert.match(mouNumber('creator', Date.parse('2026-11-29T20:00:00Z'), 'ab12cd'), /^RW-CREA-20261130-AB12CD$/);
});

test('MOU: seal, founder, date and partner signature are filled; text is deterministic; cap stated', () => {
  const rec = validate('creator', creator).record;
  const meta = { mouId: 'RW-CREA-20261129-X1', signedAtIso: '2026-11-29T04:30:00Z', signerName: rec.signature, planLabel: 'Creator Network — free', planInr: 0 };
  const doc = buildMou('creator', rec, meta);
  const t1 = mouPlainText(doc), t2 = mouPlainText(buildMou('creator', rec, meta));
  assert.equal(t1, t2);
  assert.match(t1, /Mohit Pandey, Founder/);
  assert.match(t1, /RoamWise seal/);
  assert.match(t1, /2026-11-29T04:30:00Z/);
  assert.match(t1, new RegExp(EARNINGS_CAP_INR.toLocaleString('en-IN')));
  assert.match(t1, /does not promise you paid work/);
  const html = mouHtml(doc, { hash: 'abc' });
  assert.match(html, /AUTHORISED/); assert.match(html, /29 November 2026/); assert.match(html, /SHA-256 abc/);
  assert.doesNotMatch(html, /<script/i);
});

test('public projection never leaks contact, payout or documents', () => {
  const rec = validate('creator', { ...creator, payoutUpi: 'asha@okaxis', payoutName: 'Asha Bisht', gstin: '' }).record;
  const p = JSON.stringify(publicProjection({ slug: 'asha', role: 'creator', stage: 'live', record: rec, signedAt: '2026-11-29' }));
  for (const leak of ['asha@example.com', '9876543210', 'okaxis', 'consents']) assert.ok(!p.includes(leak), leak);
});

test('transport needs its pricing basics and two vehicle photos; artists need three works', () => {
  const car = validate('transport', { ...base, vehicleTypes: ['Sedan'], fleetSize: 1, vehicleReg: 'UK01AB1234', commercialPermit: 'Yes, commercial permit', routes: 'Almora', perKm: 14, hillExperience: 8, driverIsOwner: 'I drive myself', ...TAXI, minKmPerDay: '' });
  assert.match(car.errors.join(' '), /Minimum km/); assert.match(car.errors.join(' '), /Vehicle photos: upload at least 2/);
  const art = validate('artist', { ...base, artForms: ['Aipan'], portfolio: 'https://instagram.com/a', priceBand: 'Under ₹1,000', commissions: 'Yes', shipping: 'Yes, across India', bio: 'Aipan art.', media: ['onboard-media/uidX12345/artist/p-AAAAAAAAAAAAAAAA.jpg', 'bad-key', 'onboard-media/uidX12345/creator/p-BBBBBBBBBBBBBBBB.jpg'] });
  assert.match(art.errors.join(' '), /artworks: upload at least 3/);
  assert.equal(art.record.media.length, 1, 'only well-formed keys for this role count');
});

/* 4 Dec 2026: craft/local-goods sellers and other local services join through the same hub (e.g. Munsiyari woolcraft). */
const artisan = { ...base, businessName: 'Shankh Dhura Woolcrafts', goodsType: ['Woollen / handloom'], craftStory: 'Traditional Munsiyari wool, hand-spun and woven by women of our village.', madeBy: 'A self-help group / co-operative', priceFrom: 450, shipping: ['I ship in India'], madeToOrder: 'Both', media: ['A','B','C'].map((x) => 'onboard-media/uidX12345/artisan/p-' + x.repeat(16) + '.jpg') };
test('craft seller: complete form validates; mandatory fields and formats are enforced; optional detail is accepted', () => {
  const ok = validate('artisan', { ...artisan, shopLink: 'instagram.com/shankhdhura', giTag: 'UDYAM-UK-05-0001234', payoutUpi: 'ganga@okaxis', payoutName: 'Ganga Rana' });
  assert.equal(ok.ok, true, ok.errors.join(' '));
  assert.equal(validate('artisan', { ...artisan, craftStory: '' }).ok, false);
  assert.equal(validate('artisan', { ...artisan, goodsType: [] }).ok, false);
  assert.equal(validate('artisan', { ...artisan, priceFrom: -5 }).ok, false);
  assert.equal(validate('artisan', { ...artisan, payoutUpi: 'not a upi' }).ok, false);
  assert.equal(validate('artisan', { ...artisan, gstin: '12345' }).ok, false);
  assert.equal(validate('artisan', { ...artisan, pin: '12' }).ok, false);
});
test('local service: complete form validates and bad numbers or missing detail are refused', () => {
  const svc = { ...base, serviceType: 'Photographer / videographer', serviceDetail: 'Wedding and travel photography in Kumaon.', serviceAreas: 'Almora, Kausani', experienceYears: 4, startingRate: 3000, rateUnit: 'Day', insured: 'No' };
  assert.equal(validate('service', svc).ok, true);
  assert.equal(validate('service', { ...svc, startingRate: 'free' }).ok, false);
  assert.equal(validate('service', { ...svc, serviceDetail: '' }).ok, false);
});
