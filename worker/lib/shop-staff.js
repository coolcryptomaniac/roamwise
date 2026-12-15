/* RoamWise staff merch (founder, 15 Dec 2026: "we need in merch our roamwise staff branding merch which is hidden
 * from normal users").
 *
 * Rules, enforced here, in shop-engine-core.js and in tests/shop-staff.test.mjs:
 *   - The staff range is the curated designs whose collection is 'staff' (shop/curated-src/designs.json).
 *   - It never appears in the public catalogue, the product feed, search, click counts, "Popular now" or the
 *     ChatGPT shop tools. Only POST /shop/staff/catalogue lists it, and only for an active team member.
 *   - Team member = a Firebase sign-in whose staff/{uid} record has a role (not 'none'), is not offboarded and has
 *     not had access switched off, or a founder admin (admins/{uid}). The same test the staff portal uses.
 *   - Quote and order accept staff items only with { staff: true, idToken } from an active team member.
 *   - Price: the staff price (shop-engine-core.js priceFor 'staff'), the lowest that keeps the 20% profit floor.
 *     No code, member price or Coins can lower it (maxDiscount 0). At most STAFF_MAX_QTY of each per order.
 *   - Payment as in the shop: card / UPI through Cashfree, our UPI ID, or RoamWise Cash (wallet credit).
 * The page is /shop/staff/ (noindex, not linked from the shop, linked from the staff portal). Hiding the page is
 * a convenience; the server check above is what keeps the range to the team. */
export { STAFF_COLLECTION, STAFF_MAX_QTY } from './shop-engine-core.js';

const UID = /^[A-Za-z0-9_-]{1,128}$/;

/* A product the public must not see or buy (staff range). */
export const isStaffProduct = (p) => !!(p && p.staff === true);

export function withoutStaff(cat) {
  if (!cat || !Array.isArray(cat.products) || !cat.products.some(isStaffProduct)) return cat;
  return Object.freeze({ ...cat, products: Object.freeze(cat.products.filter((p) => !isStaffProduct(p))) });
}

export function staffOnly(cat) {
  return Object.freeze({ ...cat, products: Object.freeze(((cat && cat.products) || []).filter(isStaffProduct)) });
}

/* Is this staff/{uid} record an active team member? Mirrors staff/index.html. */
export function activeStaffRecord(d) {
  if (!d || typeof d !== 'object') return false;
  if (d.status === 'offboarded' || d.accessActive === false) return false;
  const role = String(d.role || '');
  return !!role && role !== 'none';
}

/* idToken -> { uid, role, firstName } for an active team member (or founder admin), else null. Never throws.
 * deps: { verifyIdToken(token), getStaff(uid), getAdmin(uid) } */
export async function staffOf(idToken, deps) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096 || !deps || !deps.verifyIdToken) return null;
  let uid;
  try { const t = await deps.verifyIdToken(idToken); uid = t && (t.uid || t.user_id || t.sub); } catch (_) { return null; }
  if (!uid || !UID.test(uid)) return null;
  try {
    const s = await deps.getStaff(uid);
    if (s && (s.status === 'offboarded' || s.accessActive === false)) return null; // access ended wins over everything
    if (activeStaffRecord(s)) return { uid, role: String(s.role).slice(0, 30), firstName: String(s.name || '').trim().split(/\s+/)[0].slice(0, 40) };
    const a = deps.getAdmin ? await deps.getAdmin(uid) : null;
    if (a) return { uid, role: 'founder', firstName: '' };
  } catch (_) { return null; }
  return null;
}
