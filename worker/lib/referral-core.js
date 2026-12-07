/* Referral rewards: rules only (pure, whole rupees). Storage and endpoints are in handlers/referrals.js.
 *
 * A friend opens a referral link, signs in with a verified email and claims the code. Nothing is
 * paid then. Both people get bonus coins only after the friend's FIRST paid stay is finished
 * (48 hours after check-out, not refunded). A real payment and a real stay are the identity
 * check: bots and duplicate accounts cannot fake them for free.
 *
 * Rewards start high and step down as more referrals are rewarded. Coins are bonus credit:
 * spendable on RoamWise, spent after cash, never paid out.
 *
 * Growth loop (Dec 2026): a friend's first paid SHOP order also qualifies (14 days after delivery, or 21 days
 * after payment if delivery is not tracked, and never if refunded), so referrals do not wait for a stay. Each side
 * gets at most 10% of what the friend actually paid (VALUE_SHARE), so every reward is funded by the order that
 * earned it. Referrers also get one-time milestone bonuses at 3, 10 and 25 rewarded friends. All of it is closed-loop
 * bonus credit inside the monthly promo cap. */
export const TIERS = [
  { upTo: 100, coins: 300 },
  { upTo: 500, coins: 200 },
  { upTo: 2000, coins: 100 },
  { upTo: Infinity, coins: 50 },
];
export const MIN_ORDER = 1000;            // friend's first stay must be at least this much paid
export const MIN_SHOP_ORDER = 499;        // or a first shop order of at least this much
export const VALUE_SHARE = 0.10;          // each side gets at most this share of what the friend paid
export const SHOP_SETTLE_DAYS = 14;       // after delivery (no return or refund left)
export const SHOP_UNTRACKED_DAYS = 21;    // after payment when delivery is not tracked
export const MILESTONES = [{ at: 3, coins: 150, name: 'Trailblazer' }, { at: 10, coins: 500, name: 'Pathfinder' }, { at: 25, coins: 1500, name: 'RoamWise Ambassador' }];
export const REFERRER_MONTHLY_MAX = 10;   // rewarded referrals per referrer per month
export const CLAIM_TTL_DAYS = 180;        // a claim with no finished stay expires
export const COIN_VALID_DAYS = 180;
const DAY = 24 * 3600 * 1000;
const LIVE = new Set(['paid', 'paid_pending_confirmation', 'confirmed']);
const DISPOSABLE = new Set(['mailinator.com', 'guerrillamail.com', '10minutemail.com', 'tempmail.com', 'temp-mail.org', 'yopmail.com',
  'trashmail.com', 'sharklasers.com', 'getnada.com', 'dispostable.com', 'maildrop.cc', 'throwawaymail.com', 'fakeinbox.com', 'mohmal.com', 'emailondeck.com']);

export function rewardFor(grantedSoFar) {
  const n = Math.max(0, Number(grantedSoFar) || 0);
  return TIERS.find((t) => n < t.upTo).coins;
}
export function nextStep(grantedSoFar) {
  const n = Math.max(0, Number(grantedSoFar) || 0), i = TIERS.findIndex((t) => n < t.upTo);
  return TIERS[i + 1] ? { left: TIERS[i].upTo - n, then: TIERS[i + 1].coins } : null;
}

/* One person, one address: Gmail ignores dots and +tags, most providers ignore +tags. */
export function canonEmail(email) {
  const e = String(email || '').trim().toLowerCase(), at = e.lastIndexOf('@');
  if (at < 1) return '';
  let user = e.slice(0, at).split('+')[0], host = e.slice(at + 1);
  if (host === 'googlemail.com') host = 'gmail.com';
  if (host === 'gmail.com') user = user.replace(/\./g, '');
  return user && host.includes('.') ? user + '@' + host : '';
}
export const isDisposable = (email) => DISPOSABLE.has(canonEmail(email).split('@')[1] || '');
export const phoneKey = (p) => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 10 ? d.slice(-10) : ''; };
export const validCode = (c) => /^RW[A-Z2-7]{8}$/.test(String(c || ''));
export const validDevice = (d) => /^[A-Za-z0-9_-]{8,64}$/.test(String(d || ''));

/* May this signed-in person claim this code? */
export function checkClaim({ friendEmail, referrerEmail, emailVerified, existingClaim, device, referrerDevices = [] }) {
  const f = canonEmail(friendEmail), r = canonEmail(referrerEmail);
  if (!f || !emailVerified) return { ok: false, reason: 'verify_email' };
  if (isDisposable(friendEmail)) return { ok: false, reason: 'disposable_email' };
  if (!r) return { ok: false, reason: 'unknown_code' };
  if (f === r) return { ok: false, reason: 'self_referral' };
  if (existingClaim) return { ok: false, reason: 'already_claimed' };
  if (device && referrerDevices.includes(device)) return { ok: false, reason: 'same_device' };
  return { ok: true };
}

const outMs = (o) => Date.parse((o.checkout || '') + 'T06:30:00Z');
const isShop = (o) => o && o.kind === 'shop';
const minFor = (o) => (isShop(o) ? MIN_SHOP_ORDER : MIN_ORDER);
/* When the first order is final: a stay 2 days after check-out; a shop order after its return window. */
export function settledAt(o) {
  if (!isShop(o)) return outMs(o) + 2 * DAY;
  const d = Date.parse(o.deliveredAt || '');
  return Number.isFinite(d) ? d + SHOP_SETTLE_DAYS * DAY : Date.parse(o.paidAt || o.createdAt) + SHOP_UNTRACKED_DAYS * DAY;
}
/* Reward for each side: the current tier, but never more than VALUE_SHARE of what the friend paid. */
export const coinsFor = (granted, amount) => Math.max(0, Math.min(rewardFor(granted), Math.floor((Number(amount) || 0) * VALUE_SHARE)));
/* One-time bonus when a referrer reaches a milestone (count = their rewarded friends after this one). */
export const milestoneAt = (count) => MILESTONES.find((m) => m.at === count) || null;
export function nextMilestone(count) {
  const m = MILESTONES.find((x) => x.at > (Number(count) || 0));
  return m ? { ...m, left: m.at - (Number(count) || 0) } : null;
}

/* Decide one pending claim against the friend's stay orders. 'wait' keeps it pending. */
export function decideClaim({ claim, orders = [], referrerPhones = [], usedPhones = [], usedDevices = [], referrerMonthCount = 0, promoLeft = Infinity, granted = 0, nowMs }) {
  const claimedAt = Date.parse(claim.at);
  if (orders.some((o) => o.status !== 'payment_pending' && Date.parse(o.createdAt) < claimedAt)) return { action: 'reject', reason: 'existing_customer' };
  const live = orders.filter((o) => LIVE.has(o.status) && o.kind !== 'balance' && Number(o.amount) >= minFor(o) && !o.refunded)
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  /* the first qualifying order that is final; a refunded or small order never qualifies */
  const first = live.find((o) => nowMs >= settledAt(o));
  if (!first) {
    if (live.length) return { action: 'wait', reason: isShop(live[0]) ? 'order_not_settled' : 'stay_not_finished' };
    return nowMs - claimedAt > CLAIM_TTL_DAYS * DAY ? { action: 'reject', reason: 'expired' } : { action: 'wait', reason: 'no_paid_order' };
  }
  const phone = phoneKey(first.phone);
  if (phone && referrerPhones.map(phoneKey).includes(phone)) return { action: 'reject', reason: 'same_phone_as_referrer' };
  if (phone && usedPhones.includes(phone)) return { action: 'reject', reason: 'phone_already_rewarded' };
  if (claim.device && usedDevices.includes(claim.device)) return { action: 'reject', reason: 'device_already_rewarded' };
  if (referrerMonthCount >= REFERRER_MONTHLY_MAX) return { action: 'wait', reason: 'referrer_monthly_limit' };
  const coins = coinsFor(granted, first.amount);
  if (!(coins > 0)) return { action: 'wait', reason: 'below_minimum' };
  if (promoLeft < coins * 2) return { action: 'wait', reason: 'promo_budget_used' };
  return { action: 'grant', coins, orderId: first.id, phone, kind: isShop(first) ? 'shop' : 'stay' };
}

/* Add bonus coins to a wallet. Idempotent per refId. */
export function addBonusCoins(w, { refId, coins, note }, nowMs) {
  if (!(coins > 0)) throw new Error('bad coin amount');
  if ((w.lots || []).some((l) => l.refId === refId)) return { wallet: w, duplicate: true };
  const at = new Date(nowMs).toISOString();
  const lot = { lotId: refId.slice(-24) + 'r', refId, orderId: null, method: 'bonus', amount: coins, remaining: coins, source: 'bonus', state: 'kept',
    createdAt: at, expiresAt: new Date(nowMs + COIN_VALID_DAYS * DAY).toISOString(), paidLot: null, note: String(note || 'Referral reward').slice(0, 120) };
  return { wallet: { ...w, lots: [...(w.lots || []), lot], log: [...(w.log || []), { at, kind: 'referral', amount: coins, refId }].slice(-100) }, duplicate: false };
}
