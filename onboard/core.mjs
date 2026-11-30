/* ============================================================================
   onboard/core.mjs — pure rules for self-onboarding (no I/O, fully unit-tested)
   ============================================================================
   validate()        normalise + check one application against roles.mjs
   plansFor()        the plans a role offers right now (code defaults + config/onboarding)
   priceFor()        the server-trusted amount for a plan (never the browser's)
   decide()          what happens with no human: live / live_unverified / needs_docs / review
   refundDecision()  automatic refund, refusal, or review — for every case we know of
   reminderDue()     which automatic reminder email (if any) is due today
   signatureMatches() typed signature vs full name
   ========================================================================= */
import { MEDIA, ROLES, COMMON, REFUND_WINDOW_DAYS, ORDER_TTL_HOURS } from './roles.mjs';
import { nameToCode } from '../compliance/countries.mjs';
import { checkPartner, PAN_RE } from '../compliance/engine.mjs';

const DAY = 86400000;
export const clip = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u001f<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n || 120);
const clipMulti = (v, n) => String(v == null ? '' : v).replace(/[\u0000-\u0009\u000b-\u001f<>]/g, ' ').trim().slice(0, n || 600);

export const RE = {
  email: /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,24}$/i,
  url: /^https:\/\/[^\s<>"']{3,300}$/i,
  upi: /^[\w.-]{2,256}@[a-z][a-z0-9]{1,63}$/i,
  ifsc: /^[A-Z]{4}0[A-Z0-9]{6}$/,
  acct: /^\d{9,18}$/,
  gstin: /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/,
  pin: /^[1-9]\d{5}$/,
  fssai: /^\d{14}$/,
  vehicle: /^[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{0,3}[ -]?\d{1,4}$|^\d{2}BH\d{4}[A-Z]{1,2}$/,
};

/* Per-field formats for free-text fields (30 Nov 2026). Applied by checkField() on the Worker and live in the
   browser via fieldError(). Text fields without an entry must still contain a letter and no links. */
const NAME_RE = /^[\p{L}\p{M} .'\-]{2,100}$/u;
const NO_LINK = /(https?:\/\/|www\.)/i;
export const TEXT_RULES = {
  fullName: [NAME_RE, 'Your name in letters, as on your ID.'],
  payoutName: [NAME_RE, 'Account holder name in letters, as the bank shows it.'],
  town: [/^[\p{L}\p{M} .,'()\-]{2,60}$/u, 'Town or city in letters, like Almora.'],
  businessName: [/^(?=.*\p{L})[\p{L}\p{M}\p{N} .,'&()\-\/+]{2,100}$/u, 'Business name in letters and numbers (no links).'],
  signerRole: [/^[\p{L}\p{M} .,'&()\-\/]{2,60}$/u, 'Your role in words, like Owner or Director.'],
  pin: [/^[1-9]\d{5}$/, 'PIN code must be 6 digits.'],
  gstin: [/^\d{2}[A-Za-z]{5}\d{4}[A-Za-z][1-9A-Za-z][Zz][0-9A-Za-z]$/, 'GSTIN has 15 characters, like 05ABCDE1234F1Z5.'],
  payoutUpi: [/^[\w.-]{2,256}@[a-z][a-z0-9]{1,63}$/i, 'UPI ID looks like name@okaxis.'],
  payoutAccount: [/^[\d ]{9,22}$/, 'Bank account number has 9–18 digits.'],
  payoutIfsc: [/^[A-Za-z]{4}0[A-Za-z0-9]{6}$/, 'IFSC looks like SBIN0001234.'],
  pan: [/^[A-Za-z]{5}\d{4}[A-Za-z]$/, 'PAN looks like ABCDE1234F.'],
  vehicleReg: [/^[A-Za-z]{2}[ -]?\d{1,2}[ -]?[A-Za-z]{0,3}[ -]?\d{1,4}$|^\d{2}BH\d{4}[A-Za-z]{1,2}$/i, 'Registration like UK01AB1234.'],
  fssai: [/^[\d ]{14,17}$/, 'FSSAI number has 14 digits.'],
  licence: [/^[A-Za-z0-9][A-Za-z0-9\/\-. ]{2,39}$/, 'Licence number: letters, numbers, / or - only.'],
  adventureReg: [/^[A-Za-z0-9][A-Za-z0-9\/\-. ]{2,39}$/, 'Registration number: letters, numbers, / or - only.'],
  languages: [/^[\p{L}\p{M} ,/&()\-]{2,120}$/u, 'Languages in words, separated by commas.'],
};
/* The message for one field's raw value, or '' when it is fine (used live in the browser). */
export function fieldError(f, raw) {
  const errors = [];
  checkField(f, raw, errors);
  return errors[0] ? (typeof errors[0] === 'string' ? errors[0] : '') : '';
}

/* Disposable inboxes never receive a signed MOU (short list; extend in config/onboarding.blockDomains). */
const DISPOSABLE = ['mailinator.com', 'yopmail.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'temp-mail.org'];

export function phoneE164(v) {
  const d = String(v || '').replace(/[^\d+]/g, '');
  const n = d.replace(/^\+/, '');
  if (/^[6-9]\d{9}$/.test(n)) return '+91' + n;
  if (/^91[6-9]\d{9}$/.test(n)) return '+' + n;
  if (/^0[6-9]\d{9}$/.test(n)) return '+91' + n.slice(1);
  if (d.startsWith('+') && /^\d{8,15}$/.test(n) && !n.startsWith('91')) return '+' + n;
  return '';
}

/* Every field the role shows, in order, with the earning fields only for earning roles. */
export function fieldsFor(role) {
  const R = ROLES[role];
  if (!R || R.external) return [];
  return [...COMMON.identity, ...COMMON.business, ...R.fields, ...(R.earns ? COMMON.payout : [])];
}

function checkField(f, raw, errors) {
  let v;
  if (f.type === 'multi') {
    const arr = (Array.isArray(raw) ? raw : raw ? [raw] : []).map((x) => clip(x, 80)).filter((x) => (f.opts || []).includes(x));
    v = [...new Set(arr)];
    if (f.req && !v.length) errors.push(f.label + ': choose at least one.');
    return v;
  }
  if (f.type === 'check') return raw === true || raw === 'on' || raw === 'true';
  if (f.type === 'textarea') v = clipMulti(raw, f.max || 600); else v = clip(raw, f.max || 120);
  if (!v) { if (f.req) errors.push(f.label + ' is required.'); return f.type === 'number' ? null : ''; }
  if (f.type === 'number') {
    const n = Number(String(v).replace(/[,₹\s]/g, ''));
    if (!Number.isFinite(n) || (f.min != null && n < f.min) || (f.max != null && n > f.max)) { errors.push(f.label + ': enter a number' + (f.min != null ? ' from ' + f.min : '') + (f.max != null ? ' to ' + f.max : '') + '.'); return null; }
    return Math.round(n * 100) / 100;
  }
  if (f.type === 'email') { v = v.toLowerCase(); if (!RE.email.test(v)) errors.push('Enter a valid email address.'); }
  if (f.type === 'url') { if (!/^https?:\/\//i.test(v)) v = 'https://' + v; v = v.replace(/^http:/i, 'https:'); if (!RE.url.test(v)) errors.push(f.label + ': enter a full https:// link.'); }
  if (f.type === 'select' && !(f.opts || []).includes(v)) errors.push(f.label + ': choose an option from the list.');
  if (f.type === 'text') {
    const rule = TEXT_RULES[f.k];
    if (rule) { if (!rule[0].test(v) || NO_LINK.test(v)) errors.push(f.label + ': ' + rule[1]); }
    else if (!/\p{L}|\d/u.test(v) || NO_LINK.test(v)) errors.push(f.label + ': write this in words (no links).');
  }
  if (f.type === 'tel') { const p = phoneE164(v); if (!p) errors.push('Enter a valid WhatsApp number (10-digit Indian mobile or +country code).'); else v = p; }
  return v;
}

/* Returns { ok, errors, record, warnings }. `input` is the raw form object. */
export const MEDIA_KEY_RE = /^onboard-media\/[A-Za-z0-9]{6,40}\/[a-z]{3,12}\/[pv]-[A-Z0-9]{16}\.(jpg|png|webp|mp4|mov|webm)$/;
export function validate(role, input = {}, opts = {}) {
  const R = ROLES[role];
  if (!R) return { ok: false, errors: ['Unknown role.'], record: null, warnings: [] };
  if (R.external) return { ok: false, errors: ['This role joins at ' + R.external], record: null, warnings: [] };
  const errors = [], warnings = [], record = { role };
  fieldsFor(role).forEach((f) => { record[f.k] = checkField(f, input[f.k], errors); });

  record.countryCode = nameToCode(record.country) || '';
  if (record.countryCode && record.countryCode !== 'IN') { record.state = 'Outside India'; record.pin = ''; }
  if (record.countryCode === 'IN' && record.state === 'Outside India') errors.push('Choose your Indian state, or change your country.');
  if (record.pin && !RE.pin.test(record.pin)) errors.push('PIN code must be 6 digits.');
  if (record.countryCode === 'IN' && !record.pin && R.regulated) errors.push('PIN code is required for local providers in India.');
  if (record.gstin) { record.gstin = record.gstin.toUpperCase(); if (!RE.gstin.test(record.gstin)) errors.push('That GSTIN does not look right (15 characters, e.g. 05ABCDE1234F1Z5).'); }
  if (record.entity && record.entity !== 'Individual' && !record.businessName) errors.push('Business name is required when joining as a business.');
  if (record.entity && record.entity !== 'Individual' && !record.signerRole) errors.push('Tell us your role in the business (owner, director, manager…).');
  if (record.email) { const dom = record.email.split('@')[1]; const block = DISPOSABLE.concat((opts.blockDomains || []).map(String)); if (block.includes(dom)) errors.push('Please use a permanent email address — your signed MOU is sent there.'); }

  /* role-specific formats */
  if (role === 'food' && record.fssai) { record.fssai = record.fssai.replace(/\D/g, ''); if (!RE.fssai.test(record.fssai)) errors.push('FSSAI number must be 14 digits.'); }
  if (role === 'transport' && record.vehicleReg) { record.vehicleReg = record.vehicleReg.toUpperCase().replace(/\s+/g, ''); if (!RE.vehicle.test(record.vehicleReg)) errors.push('Vehicle registration should look like UK01AB1234.'); }
  if (role === 'transport' && record.commercialPermit === 'No, private vehicle' && (record.vehicleTypes || []).some((t) => !/Bike|Scooty/.test(t))) warnings.push('Private cars cannot be listed for paid passenger trips. You will be listed only for self-drive rental where the law allows it.');
  if (role === 'operator' && record.operatingSince && record.operatingSince > new Date().getFullYear()) errors.push('Operating since cannot be in the future.');

  if (role === 'transport') {
    if (/Per km|Both/.test(record.pricingModel || '') && !(Number(record.minKmPerDay) > 0)) errors.push('Minimum km charged per day is needed for per-km pricing (often 250 km).');
    if (/Per day|Both/.test(record.pricingModel || '') && !(Number(record.perDay) > 0)) errors.push('Rate per day (₹) is needed for per-day pricing.');
    if (/Fixed fare/.test(record.pricingModel || '') && !String(record.routeFares || '').trim()) errors.push('Add your fixed fares for popular routes (one per line).');
  }
  /* uploaded photos and videos (keys from /onboard/media/*; the Worker also checks the account and role in each key) */
  const M = MEDIA[role];
  if (M) {
    const keys = (Array.isArray(input.media) ? input.media : []).map(String).filter((k) => MEDIA_KEY_RE.test(k) && k.split('/')[2] === role).slice(0, 60);
    record.media = [...new Set(keys)];
    const photos = record.media.filter((k) => /\/p-/.test(k)).length;
    if (photos < (M.photos.min || 0)) errors.push(M.label.split(' (')[0] + ': upload at least ' + M.photos.min + ' photo' + (M.photos.min > 1 ? 's' : '') + '.');
    else if (record.media.length < (M.minAny || 0)) errors.push(M.label.split(':')[0] + ': upload at least ' + M.minAny + ' photo or video.');
  }

  /* payout: optional at join, but if given it must be complete and valid */
  if (R.earns) {
    const upi = record.payoutUpi ? record.payoutUpi.trim() : '', acct = String(record.payoutAccount || '').replace(/\s/g, ''), ifsc = String(record.payoutIfsc || '').toUpperCase();
    record.payoutUpi = upi; record.payoutAccount = acct; record.payoutIfsc = ifsc;
    if (upi && !RE.upi.test(upi)) errors.push('That UPI ID does not look right (example: name@okaxis).');
    if (acct || ifsc) { if (!RE.acct.test(acct)) errors.push('Bank account number must be 9–18 digits.'); if (!RE.ifsc.test(ifsc)) errors.push('IFSC should look like SBIN0001234.'); }
    if ((upi || acct) && clip(record.payoutName, 100).length < 2) errors.push('Enter the account holder name for payouts.');
    if (record.payoutName && record.fullName && !looseNameMatch(record.payoutName, record.fullName) && !(record.businessName && looseNameMatch(record.payoutName, record.businessName))) warnings.push('The payout account name is different from your name or business — payouts to a third party are checked by RoamWise first.');
    record.payoutReady = !!(upi || (acct && ifsc));
    record.pan = String(record.pan || '').toUpperCase().replace(/\s/g, '');
    if (record.pan && !PAN_RE.test(record.pan)) errors.push('PAN should look like ABCDE1234F.');
  }
  /* Country law: sanctions, payouts, tax IDs, privacy notices, refund window (compliance/engine.mjs). */
  if (record.countryCode) {
    const c = checkPartner({ cc: record.countryCode, role, earns: !!R.earns, town: record.town, pan: record.pan, ytd: opts.ytd || {} });
    if (!c.allow) errors.push(c.block);
    record.compliance = { money: c.money, localLaw: c.localLaw, refundDays: c.refundDays, require: c.require, notices: c.notices.map((n) => n.text), tds: c.tds, laws: c.laws };
    if (c.allow && c.localLaw && (input.consents || {}).localLaw !== true) errors.push('Confirm that you follow the laws, taxes and licences of your own country and are not on a sanctions list.');
    c.notices.forEach((n) => warnings.push(n.text));
  }

  /* consents + signature (always required) */
  const c = input.consents || {};
  ['adult', 'truth', 'mou', 'privacy'].forEach((k) => { if (c[k] !== true) errors.push({ adult: 'Confirm you are 18 or older.', truth: 'Confirm the details are true.', mou: 'Read and accept the MOU.', privacy: 'Accept the privacy policy.' }[k]); });
  record.consents = { adult: c.adult === true, truth: c.truth === true, mou: c.mou === true, privacy: c.privacy === true, marketing: c.marketing === true, authority: c.authority === true, localLaw: c.localLaw === true };
  if (record.entity && record.entity !== 'Individual' && c.authority !== true) errors.push('Confirm you are authorised to sign for the business.');
  record.signature = clip(input.signature, 80);
  if (!record.signature) errors.push('Type your full name to sign the MOU.');
  else if (record.fullName && !signatureMatches(record.signature, record.fullName)) errors.push('Your typed signature must match your full name.');
  record.plan = clip(input.plan || 'free', 30).toLowerCase();
  record.ref = clip(input.ref, 40).replace(/[^A-Za-z0-9_-]/g, '');
  record.src = clip(input.src, 40).replace(/[^A-Za-z0-9_-]/g, '');
  return { ok: errors.length === 0, errors, record, warnings };
}

const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-zऀ-ॿ ]/g, '').replace(/\s+/g, ' ').trim();
export function signatureMatches(sig, name) { return norm(sig).length >= 2 && norm(sig) === norm(name); }
export function looseNameMatch(a, b) {
  const A = norm(a).split(' ').filter((w) => w.length > 1), B = new Set(norm(b).split(' ').filter((w) => w.length > 1));
  return A.length > 0 && A.filter((w) => B.has(w)).length >= Math.min(2, A.length, B.size);
}

/* Plans available now. config = Firestore config/onboarding (optional):
   { plans: { artist: { autopilot: { on:true }, ... }, guide: { featured: { label, inr, days, on, benefits } } } } */
export function plansFor(role, config = {}) {
  const R = ROLES[role];
  if (!R || R.external) return [];
  const over = (config.plans && config.plans[role]) || {};
  const base = R.plans.map((p) => ({ ...p, ...(over[p.id] && typeof over[p.id] === 'object' ? sanitizePlan(over[p.id], p) : {}) }));
  Object.keys(over).forEach((id) => { if (!base.find((p) => p.id === id) && /^[a-z0-9_]{2,20}$/.test(id)) { const sp = sanitizePlan(over[id], { id, label: id, inr: 0, days: 0, on: false, benefits: [] }); if (sp.label && sp.inr > 0) base.push({ id, ...sp }); } });
  return base.filter((p) => p.on);
}
function sanitizePlan(o, d) {
  const inr = Number.isFinite(Number(o.inr)) ? Math.round(Number(o.inr)) : d.inr;
  const days = Number.isFinite(Number(o.days)) ? Math.round(Number(o.days)) : d.days;
  return { label: clip(o.label || d.label, 50), inr: d.id === 'free' ? 0 : Math.min(50000, Math.max(1, inr)), days: Math.min(1095, Math.max(0, days)),
    on: typeof o.on === 'boolean' ? o.on : d.on, benefits: Array.isArray(o.benefits) ? o.benefits.map((b) => clip(b, 90)).slice(0, 6) : d.benefits };
}
export function priceFor(role, planId, config) {
  const p = plansFor(role, config).find((x) => x.id === planId);
  return p ? { id: p.id, label: p.label, inr: p.inr, paise: p.inr * 100, days: p.days } : null;
}

/* The no-human decision after signing.
   live            → listed / active now (low-risk roles, everything checks out)
   live_unverified → listed as "New · checks pending", enquiry-only (regulated roles)
   needs_docs      → saved and signed, waiting for required documents before any listing
   review          → a person must look (the 1–10%): flags listed in `reasons` */
export function decide(role, rec, ctx = {}) {
  const R = ROLES[role], reasons = [];
  if (ctx.duplicatePhoneOtherUid) reasons.push('This WhatsApp number is already used by another account.');
  if (ctx.duplicateHandleOtherUid) reasons.push('This profile link is already claimed by another account.');
  if (ctx.suspended) reasons.push('Account previously paused.');
  if (!ctx.emailVerified) reasons.push('Email not verified yet.');
  if (rec.payoutReady && rec.payoutName && rec.fullName && !looseNameMatch(rec.payoutName, rec.fullName) && !(rec.businessName && looseNameMatch(rec.payoutName, rec.businessName))) reasons.push('Third-party payout account.');
  if (role === 'transport' && rec.commercialPermit === 'No, private vehicle' && (rec.vehicleTypes || []).some((t) => !/Bike|Scooty/.test(t))) reasons.push('Private car offered for paid passenger trips.');
  const hard = reasons.filter((x) => x !== 'Email not verified yet.');
  if (hard.length) return { stage: 'review', reasons };
  if (!ctx.emailVerified) return { stage: 'verify_email', reasons };
  const missing = (R.docs || []).filter((d) => d.req && !(ctx.docs || {})[d.k]).map((d) => d.label);
  if (R.regulated) {
    if (missing.length && ctx.docsDeadlinePassed) return { stage: 'needs_docs', reasons: ['Required documents missing: ' + missing.join(', ')], missing };
    return { stage: 'live_unverified', reasons: missing.length ? ['Documents pending: ' + missing.join(', ')] : ['Documents received — badge after a one-time check'], missing };
  }
  return { stage: 'live', reasons: [], missing };
}

/* Refund engine. order: { amountPaise, paidAt, status, refunds:[{paise}], benefitDeliveredAt, planDays }
   reason: 'requested' | 'duplicate' | 'application_closed' | 'not_delivered' | 'withdrawn'
   → { action:'refund'|'refuse'|'review', paise, why } */
export function refundDecision(order, reason, nowMs = Date.now()) {
  if (!order || order.status !== 'paid') return { action: 'refuse', paise: 0, why: 'Only a paid order can be refunded.' };
  const already = (order.refunds || []).reduce((t, r) => t + (Number(r.paise) || 0), 0);
  const left = Math.max(0, (order.amountPaise || 0) - already);
  if (!left) return { action: 'refuse', paise: 0, why: 'This payment has already been refunded.' };
  const age = nowMs - Date.parse(order.paidAt || 0), WIN = Math.max(REFUND_WINDOW_DAYS, Number(order.refundDays) || 0);
  if (reason === 'admin') return { action: 'refund', paise: left, why: 'Refund approved by RoamWise.' };
  if (reason === 'duplicate' || reason === 'application_closed') return { action: 'refund', paise: left, why: reason === 'duplicate' ? 'Duplicate payment for a plan already paid.' : 'The application was closed, so the plan cannot be delivered.' };
  if (reason === 'not_delivered') return age > REFUND_WINDOW_DAYS * DAY && !order.benefitDeliveredAt ? { action: 'refund', paise: left, why: 'The paid benefit was not delivered within ' + REFUND_WINDOW_DAYS + ' days.' } : { action: 'review', paise: left, why: 'Delivery is still within its window; a person will check.' };
  if (reason === 'requested' || reason === 'withdrawn') {
    if (age <= WIN * DAY && !order.benefitDeliveredAt) return { action: 'refund', paise: left, why: 'Cancelled within ' + WIN + ' days, before the paid benefit started.' };
    if (age <= WIN * DAY) return { action: 'review', paise: left, why: 'The paid benefit has already started; a person will decide a fair partial refund.' };
    return { action: 'refuse', paise: 0, why: 'The ' + WIN + '-day cancellation window has passed. If something did not work as promised, reply to your receipt and we will look into it.' };
  }
  return { action: 'review', paise: left, why: 'Unrecognised refund reason.' };
}

/* An unpaid checkout older than ORDER_TTL_HOURS is expired (a late webhook for it is still honoured). */
export const orderExpired = (order, nowMs = Date.now()) => order && order.status === 'created' && nowMs - Date.parse(order.createdAt || 0) > ORDER_TTL_HOURS * 3600000;

/* Automatic reminder schedule (days after signing) for anything still missing. Returns the key due or null. */
export const REMINDER_DAYS = { verify_email: [1, 3, 7], docs: [2, 5, 10, 20], payout: [3, 10], payment: [1] };
export function reminderDue(app, nowMs = Date.now()) {
  if (!app || ['withdrawn', 'rejected', 'review'].includes(app.stage)) return null;
  const days = Math.floor((nowMs - Date.parse(app.signedAt || 0)) / DAY), sent = app.remindersSent || {};
  const want = [];
  if (app.stage === 'verify_email') want.push('verify_email');
  if ((app.missingDocs || []).length) want.push('docs');
  if (ROLES[app.role] && ROLES[app.role].earns && !app.payoutReady) want.push('payout');
  if (app.pendingOrder) want.push('payment');
  for (const k of want) { const d = (REMINDER_DAYS[k] || []).filter((x) => x <= days && !(sent[k] || []).includes(x)).pop(); if (d != null) return { kind: k, day: d }; }
  return null;
}
export const DOCS_DEADLINE_DAYS = 30;   // regulated roles without required documents are unlisted after this

/* Stable public slug + ids */
export function slugify(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'partner'; }
export const appId = (uid, role) => String(uid).replace(/[^A-Za-z0-9]/g, '').slice(0, 40) + '__' + role;
export function mouNumber(role, nowMs, rand) {
  const d = new Date(nowMs + 19800000).toISOString().slice(0, 10).replace(/-/g, '');
  return 'RW-' + role.slice(0, 4).toUpperCase() + '-' + d + '-' + String(rand || '').replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6);
}

/* What the public may see about a live partner. Never phone, email, payout, documents or GSTIN. */
export function publicProjection(app) {
  const r = app.record || {};
  return { id: app.slug, role: app.role, name: r.businessName || r.fullName, town: r.town, state: r.state, verified: app.badge === 'verified', status: app.stage === 'live' ? 'active' : 'new',
    links: [r.primaryHandle, r.portfolio, r.website, r.mapsLink].filter(Boolean).slice(0, 2), tags: [].concat(r.niches || [], r.artForms || [], r.guideTypes || [], r.vehicleTypes || [], r.activities || [], r.practices || [], r.foodType ? [r.foodType] : []).slice(0, 8),
    blurb: clip(r.bio || r.cuisines || r.areas || r.routes || '', 220), since: String(app.signedAt || '').slice(0, 10) };
}
