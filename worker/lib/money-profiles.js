/* Money profiles (27 Dec 2026): one list of everyone RoamWise credits or pays, with what is missing on each.
 * Pure logic, no network. Every money record is keyed by a normalised email (wallet, earnings account, payout
 * details, Creator Circle seat), so a person is one row here however many of those they hold.
 * A row is "incomplete" when something needed to credit or pay that person safely is missing. */
import { normEmail, validEmail, normPhone, balance } from './wallet-core.js';
import { summary } from './earnings-core.js';

const txt = (v, n = 80) => String(v == null ? '' : v).replace(/[<>\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* Creator Circle: every application with where it stands, newest first. */
export function circleView({ applications = [], creators = {} } = {}) {
  return applications.map((a) => {
    const c = creators[a.id];
    return { id: txt(a.id, 30), name: txt(a.name), email: normEmail(a.email), phone: txt(a.phone, 20), city: txt(a.city, 60), handle: txt(a.handle, 60),
      followers: txt(a.followers, 20), about: txt(a.about, 500), at: txt(a.at, 30),
      status: c ? (c.status === 'active' ? 'approved' : 'ended') : (a.waitlist ? 'waitlist' : 'pending'), code: c ? txt(c.code, 24) : '', approvedBy: c ? txt(c.approvedBy, 12) : '',
      check: a.triage ? { verdict: txt(a.triage.verdict, 12), reasons: (a.triage.reasons || []).slice(0, 8).map((r) => txt(r, 120)), verified: a.triage.verified === true } : null };
  }).sort((x, y) => String(y.at).localeCompare(String(x.at)));
}

export function buildMoneyProfiles({ creators = [], wallets = [], earnings = [], payees = [], nowMs = Date.now() } = {}) {
  const by = new Map(), orphans = [];
  const row = (email, source) => {
    const e = normEmail(email);
    if (!validEmail(e)) { orphans.push({ source, issue: 'No usable email on this ' + source + ' record' }); return null; }
    if (!by.has(e)) by.set(e, { email: e, name: '', phone: '', roles: [], cash: 0, earningsAvailable: 0, earningsProcessing: 0, earningsPaid: 0, payout: 'none', code: '', issues: [] });
    return by.get(e);
  };
  const role = (p, r) => { if (!p.roles.includes(r)) p.roles.push(r); };

  for (const c of creators) {
    const p = row(c.email, 'Creator Circle'); if (!p) continue;
    role(p, c.status === 'active' ? 'Creator Circle · ' + txt(c.city, 40) : 'Creator Circle (ended)');
    p.name = p.name || txt(c.name); p.phone = p.phone || normPhone(c.phone); p.code = txt(c.code, 24);
    if (c.handle) p.handle = txt(c.handle, 60);
  }
  for (const a of earnings) {
    const p = row(a.email, 'earnings'); if (!p) continue;
    const s = summary(a, nowMs);
    role(p, 'Earnings · ' + txt(a.role, 20));
    p.name = p.name || txt(a.name); p.earningsAvailable += s.available; p.earningsProcessing += s.processing; p.earningsPaid += s.paid;
  }
  for (const y of payees) {
    const p = row(y.email, 'payout details'); if (!p) continue;
    p.payout = y.verified ? 'verified' : 'submitted'; p.name = p.name || txt(y.holder);
  }
  for (const w of wallets) {
    const bal = balance(w), e = normEmail(w && w.email);
    if (!(bal > 0) && !by.has(e)) continue; // an empty wallet with no other role is not a money profile
    const p = row(w.email, 'wallet'); if (!p) continue;
    p.cash += bal; p.phone = p.phone || normPhone((w.phones || [])[0]);
    if (bal > 0) role(p, 'RoamWise Cash');
  }

  const phones = new Map();
  for (const p of by.values()) if (p.phone) phones.set(p.phone, (phones.get(p.phone) || 0) + 1);
  for (const p of by.values()) {
    const earns = p.roles.some((r) => /^Earnings|^Creator Circle ·/.test(r));
    if (!p.name) p.issues.push('No name');
    if (!p.phone && earns) p.issues.push('No phone number');
    if (p.earningsAvailable + p.earningsProcessing > 0 && p.payout === 'none') p.issues.push('Money waiting but no bank or UPI details');
    if (p.earningsAvailable + p.earningsProcessing > 0 && p.payout === 'submitted') p.issues.push('Payout details not verified yet');
    if (p.phone && phones.get(p.phone) > 1) p.issues.push('Phone number is on more than one profile');
  }
  const profiles = [...by.values()].sort((a, b) => b.issues.length - a.issues.length || (b.earningsAvailable + b.cash) - (a.earningsAvailable + a.cash) || a.email.localeCompare(b.email));
  return { profiles, orphans, counts: { profiles: profiles.length, complete: profiles.filter((p) => !p.issues.length).length, incomplete: profiles.filter((p) => p.issues.length).length, orphans: orphans.length } };
}

/* Which user profiles need their email looked up in Firebase Authentication. */
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const missingEmail = (u) => !EMAIL.test(String((u && u.email) || '').trim());

/* What to write back on a users/{uid} profile from its Firebase Authentication record. Identity fields only:
   never Pro, payment or entitlement fields. Returns null when there is nothing to add. */
export function identityPatch(doc, authUser) {
  if (!authUser) return null;
  const info = authUser.providerUserInfo || [];
  const email = normEmail(authUser.email || (info.find((i) => i.email) || {}).email || '');
  const phone = txt(authUser.phoneNumber || (info.find((i) => i.phoneNumber) || {}).phoneNumber || '', 20);
  const name = txt(authUser.displayName || (info.find((i) => i.displayName) || {}).displayName || '');
  const providers = [...new Set(info.map((i) => txt(i.providerId, 30)).filter(Boolean))].join(', ') || (phone ? 'phone' : email ? 'password' : 'anonymous');
  const patch = {};
  if (missingEmail(doc) && validEmail(email)) patch.email = email;
  if (!txt(doc && doc.phone, 20) && phone) patch.phone = phone;
  if (!txt(doc && doc.name) && name) patch.name = name;
  if (txt(doc && doc.authProvider, 60) !== providers) patch.authProvider = providers;
  return Object.keys(patch).length ? patch : null;
}
