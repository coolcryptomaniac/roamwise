/* worker/lib/partner-auto-approve-core.mjs — pure rules for taking a self-listed property from
   "enquiry only" to bookable with no founder step (no I/O; unit-tested).

   A property goes live on its own when everything a person used to check by hand is already proven:
   it self-listed (MOU signed, email verified, phone, map link, no duplicate), payouts go to an account in
   the owner's or property's name, its rooms are in sync (calendar links, allotment or the RoamWise calendar),
   it has a believable price and real photos, no fair-dealing strikes, and the AI listing check found nothing.

   Outcomes:
     approve — make it bookable now
     wait    — the owner can fix something themselves (they see exactly what, and get a reminder)
     review  — a real risk only a person should judge (payout in someone else's name, price far outside
               the normal range, AI flagged the listing, strikes). The founder gets one email.
     done    — already live

   Why this is safe without a person: guest money stays with RoamWise until check-in (payouts run after
   it), the first PROBATION_BOOKINGS bookings always ask the host to confirm within 20 minutes, and a
   booking the host cannot honour is refunded automatically. */

export const AUTO_VERSION = 'RW-AUTO-TRUST-2026-12-04';
export const PROBATION_BOOKINGS = 3;
export const MIN_PHOTOS = 4;

/* Normal nightly price range by kind of place (₹). Outside it → a person looks; inside → fine. */
export function priceBand(type) {
  const t = String(type || '').toLowerCase();
  if (/hostel|dorm|bunk|camp/.test(t)) return [250, 8000];
  if (/villa|resort|palace|luxury|estate/.test(t)) return [1500, 300000];
  if (/hotel|lodge|inn|guest ?house/.test(t)) return [600, 80000];
  return [600, 40000];   // homestay, cottage, farm stay, apartment, other
}

const COMMON = new Set(['the', 'and', 'homestay', 'home', 'stay', 'stays', 'hotel', 'resort', 'house', 'cottage', 'cottages', 'villa', 'guest',
  'inn', 'lodge', 'camp', 'camps', 'farm', 'retreat', 'residency', 'mr', 'mrs', 'ms', 'shri', 'smt', 'pvt', 'ltd', 'private', 'limited', 'llp', 'enterprises']);
export function nameTokens(s) {
  return new Set(String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z\s]/g, ' ').split(/\s+/).filter((w) => w.length >= 3 && !COMMON.has(w)));
}
/* The bank account must be in the owner's or the property's name (a shared word is enough: "Asha Bisht" ↔ "BISHT ASHA",
   "Pine Crest Stays Pvt Ltd" ↔ "Pine Crest Cottages"). Anything else is the classic third-party-account risk. */
export function holderMatches(holder, owner, property) {
  const h = nameTokens(holder);
  if (!h.size) return false;
  for (const w of [...nameTokens(owner), ...nameTokens(property)]) if (h.has(w)) return true;
  return false;
}

/* Cheapest guest price from the rate card (net rates gross up by the commission), else the starting price. */
export function nightlyPrice(p) {
  const pct = Number(p && p.commissionPct) === 5 ? 5 : 7;
  const card = (Array.isArray(p && p.rateCard) ? p.rateCard : []).filter((r) => r && Number(r.price) >= 1 && Number(r.rooms) >= 1)
    .map((r) => (r.basis === 'net' ? Math.ceil(Number(r.price) / (1 - pct / 100)) : Math.round(Number(r.price)))).sort((a, b) => a - b);
  return card.length ? card[0] : Math.round(Number(p && p.startPrice) || 0);
}

/* p: partners/{uid}; ctx: { selfListing, payee, cal, strikes, ai } */
export function autoTrust(p, ctx) {
  p = p || {}; ctx = ctx || {};
  if (p.status === 'active' && p.verified === true) return { decision: 'done', checks: [] };
  if (['rejected', 'offboarded'].includes(p.status) || p.legalHold) return { decision: 'review', checks: [{ id: 'status', ok: false, kind: 'review', label: 'Account status', fix: 'This account is closed or on hold.' }] };
  const checks = [];
  const add = (id, ok, label, fix, kind = 'fix') => checks.push({ id, ok: !!ok, label, fix: ok ? '' : fix, kind });
  const sl = ctx.selfListing || {};
  add('listed', sl.listed === true, 'Listed on RoamWise (MOU signed, email verified, details checked)',
    sl.hold ? 'Someone else already listed this property or phone. RoamWise will confirm who manages it.' : 'Finish the join form and verify your email, then open your calendar page again.', sl.hold ? 'review' : 'fix');
  const pay = ctx.payee || null;
  add('payout', !!(pay && (pay.account || pay.vpa)), 'Payout account added', 'Add the bank account or UPI ID your earnings should go to.');
  if (pay && (pay.account || pay.vpa)) add('payoutName', holderMatches(pay.name, p.ownerName, p.name), 'Payout account is in your or the property’s name',
    'The payout account is in another person’s name. RoamWise will confirm it with you before you go live.', 'review');
  const cal = ctx.cal || null;
  add('calendar', !!(cal && ((cal.feeds || []).length || (cal.manual && cal.manual.rooms))), 'Rooms kept in sync',
    'Tell RoamWise how you take bookings: calendar links, your channel-manager allotment, or the RoamWise calendar.');
  const price = nightlyPrice(p);
  add('price', price > 0, 'Room price added', 'Add your room types and nightly rates.');
  if (price > 0) {
    const [lo, hi] = priceBand(p.type);
    add('priceRange', price >= lo && price <= hi, 'Price within the usual range for this kind of stay', 'The nightly price looks unusual for a ' + (p.type || 'stay') + '. RoamWise will check it with you.', 'review');
  }
  const photos = ((p.media && p.media.photos) || []).filter((x) => x && (x.key || x.url)).length;
  add('photos', photos >= MIN_PHOTOS, 'At least ' + MIN_PHOTOS + ' real photos', 'Upload at least ' + MIN_PHOTOS + ' photos: a room, the bathroom, the outside and the view.');
  add('strikes', !(Number(ctx.strikes) > 0), 'No fair-dealing issues', 'A booking issue is being looked into.', 'review');
  if (ctx.ai && ctx.ai.ok === false) add('ai', false, 'Listing check', 'Our automatic check flagged the listing (' + String(ctx.ai.reason || 'needs a look').slice(0, 120) + '). RoamWise will look at it.', 'review');
  else add('ai', true, 'Listing check', '');
  const failed = checks.filter((c) => !c.ok);
  const decision = failed.some((c) => c.kind === 'review') ? 'review' : failed.length ? 'wait' : 'approve';
  return { decision, checks, nightly: price };
}

/* Fields written to partners/{uid} when it goes live automatically (the same ones the admin approve button sets,
   so the booking engine, marketplace and admin views treat it exactly like a hand-approved partner). */
export function approvalPatch(p, nowIso, nightly) {
  const paid = !!(p.planPaid && p.planPaid.id && p.planPaid.id !== 'free' && (!p.planPaid.activeUntil || Date.parse(p.planPaid.activeUntil) > Date.parse(nowIso)));
  return {
    status: 'active', verified: true, verifiedState: 'verified', lifecycleStage: 'live', operationsLocked: false,
    commercialPlan: paid ? p.planPaid.id : 'free', commissionPct: paid ? 5 : 7, approvedAt: nowIso, approvedBy: 'auto',
    autoApproval: { version: AUTO_VERSION, at: nowIso, probationBookings: PROBATION_BOOKINGS },
    pricingAudit: { status: 'passed', version: AUTO_VERSION, checkedAt: nowIso, checkedBy: 'auto', roamwiseRate: nightly, method: 'rate card within the normal range; owner attested price integrity in the MOU' },
    qualityReview: { status: 'passed', version: AUTO_VERSION, checkedAt: nowIso, checkedBy: 'auto', method: 'self-listing checks, photos, payout name, calendar, AI listing check' },
    verification: { ...(p.verification || {}), overall: 'verified', method: 'auto', reviewedAt: nowIso },
    updatedAt: nowIso,
  };
}

/* What the AI listing check is asked (Workers AI, free daily allowance; cached per listing text). */
export function aiPrompt(p) {
  const rooms = (Array.isArray(p.rateCard) ? p.rateCard : []).slice(0, 6).map((r) => String(r.name || '').slice(0, 40)).join(', ');
  return [
    { role: 'system', content: 'You check accommodation listings for a travel marketplace in India. Reply with JSON only: {"ok":true} or {"ok":false,"reason":"<short reason>"}. Flag ONLY clear problems: not a place to stay, asks guests to pay outside the platform, contains phone numbers, emails or links, hateful or sexual content, or obvious nonsense. Ordinary small homestays with short or simple descriptions are fine.' },
    { role: 'user', content: JSON.stringify({ name: String(p.name || '').slice(0, 110), type: String(p.type || '').slice(0, 40), town: String(p.zone || '').slice(0, 70), description: String(p.hook || '').slice(0, 600), rooms }) },
  ];
}
export function parseAi(text) {
  const m = /\{[\s\S]*\}/.exec(String(text || ''));
  if (!m) return null;
  try { const j = JSON.parse(m[0]); return typeof j.ok === 'boolean' ? { ok: j.ok, reason: String(j.reason || '').slice(0, 160) } : null; } catch (_) { return null; }
}
