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

/* idToken -> the team member, or null. Never throws. Covers every kind of team member:
 *   - staff portal: staff/{uid} with a role (and any extra roles in staff/{uid}.roles) and an optional title;
 *   - team portal: an active or onboarding team_members row for the verified email (interns and employees, with
 *     their track and role title), for people who have not been given a staff portal role yet;
 *   - founder: admins/{uid}.
 * Access ended (staff 'offboarded' / accessActive false, team status exiting / alumni / declined) wins.
 * deps: { verifyIdToken(token), getStaff(uid), getAdmin(uid), getMember?(email) } */
const MEMBER_ACTIVE = ['active', 'onboarding'];
const word = (v, n) => String(v || '').trim().slice(0, n);
const firstOf = (v) => word(v, 80).split(/\s+/)[0].slice(0, 40);
export async function staffOf(idToken, deps) {
  if (!idToken || typeof idToken !== 'string' || idToken.length > 4096 || !deps || !deps.verifyIdToken) return null;
  let uid, email = '';
  try {
    const t = await deps.verifyIdToken(idToken); uid = t && (t.uid || t.user_id || t.sub);
    if (t && t.email && t.email_verified === true) email = String(t.email).toLowerCase().slice(0, 200);
  } catch (_) { return null; }
  if (!uid || !UID.test(uid)) return null;
  try {
    const s = await deps.getStaff(uid);
    if (s && (s.status === 'offboarded' || s.accessActive === false)) return null; // access ended wins over everything
    const a = deps.getAdmin ? await deps.getAdmin(uid) : null;
    if (a) return { uid, role: 'founder', roles: ['founder'], firstName: firstOf(s && s.name), title: 'Founder', kind: 'founder' };
    let m = null;
    if (email && deps.getMember) { try { m = await deps.getMember(email); } catch (_) { m = null; } }
    const mActive = !!(m && MEMBER_ACTIVE.includes(String(m.status || '')));
    if (m && !mActive && ['exiting', 'alumni', 'declined'].includes(String(m.status || '')) && !activeStaffRecord(s)) return null;
    if (activeStaffRecord(s)) {
      const roles = [String(s.role)].concat(Array.isArray(s.roles) ? s.roles : []).map((r) => word(r, 30)).filter((r) => r && r !== 'none');
      return { uid, role: word(s.role, 30), roles: [...new Set(roles)].slice(0, 8), firstName: firstOf(s.name || (m && m.name)),
        title: word(s.title || (mActive && m.role_title), 40), kind: mActive ? word(m.kind, 20) : '', track: mActive ? word(m.track, 30) : '' };
    }
    if (mActive) {
      const track = word(m.track, 30);
      return { uid, role: track === 'general' ? 'team' : track, roles: track && track !== 'general' ? [track] : [], firstName: firstOf(m.name),
        title: word(m.role_title, 40), kind: word(m.kind, 20), track };
    }
  } catch (_) { return null; }
  return null;
}

/* Role lines a team member may print on a personalised team tee (founder, 15 Dec 2026: "different roles ... so they
 * can buy general roamwise or specialised staff tshirt" and "covers all the roles"). Their own title (staff portal
 * title or team portal role title, e.g. "Founder's Associate"), a line for every role and track they hold, "Intern"
 * or "Team Member" for their kind, and the general "Team" / "Crew". Only the founder prints "Founder". */
export const ROLE_LINE = Object.freeze({ founder: 'Founder', admin: 'Admin', finance: 'Finance', marketing: 'Marketing', growth: 'Growth',
  support: 'Support', ops: 'Operations', operations: 'Operations', partnerships: 'Partnerships', bd: 'Business Development',
  content: 'Content Creator', design: 'Design', engineering: 'Engineering', eng: 'Engineering', tech: 'Engineering', qa: 'Quality',
  product: 'Product', research: 'Research', investor: 'Investor Relations', staff: 'Team' });
const KIND_LINE = Object.freeze({ intern: 'Intern', employee: 'Team Member' });
export function printTitles(staff) {
  if (!staff) return [];
  const out = [];
  const add = (t) => { t = String(t || '').replace(/[^\p{L}\p{N} '&.-]/gu, '').trim().slice(0, 30); if (t && !out.some((x) => x.toLowerCase() === t.toLowerCase())) out.push(t); };
  const founder = staff.role === 'founder';
  if (founder) add('Founder');
  if (staff.title && (founder || !/founder/i.test(staff.title) || /associate/i.test(staff.title))) add(staff.title);
  for (const r of [staff.role].concat(staff.roles || [], staff.track || [])) if (r !== 'founder' || founder) add(ROLE_LINE[r]);
  add(KIND_LINE[staff.kind]);
  add('Team'); add('Crew');
  return out;
}
export const titleAllowed = (staff, t) => printTitles(staff).some((x) => x.toLowerCase() === String(t || '').trim().toLowerCase());
