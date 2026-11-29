/* ============================================================================
   worker/handlers/partner-payout.js — where a stay partner gets paid
   ============================================================================
   POST /partner/payout   signed-in owner: { holder, account, account2, ifsc, type, upi }
   The full account number and UPI ID go ONLY to KV payee:<stayIdFor(uid)>, the record the payout engine
   (stay-finance.js) reads. Firestore keeps a masked hint (payoutOnFile) for the owner and admin screens.
   A change to existing details is flagged unverified and the founder is told, because changed payout
   details are the classic account-takeover fraud.
   ========================================================================= */
import { json } from '../lib/http.js';
import { realDeps, bearerUser, safeMail, FOUNDER } from '../lib/onboard-store.js';

export const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
export const UPI_RE = /^[a-zA-Z0-9.\-_]{2,256}@[a-zA-Z][a-zA-Z0-9.\-]{1,64}$/;
/* One stay id per owner account, used by bookings, calendars and payouts alike (stay-availability.js). */
export const stayIdFor = (uid) => 'p_' + String(uid || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 40);
export const payeeKey = (uid) => 'payee:' + stayIdFor(uid);

export function cleanPayout(b) {
  const holder = String(b.holder || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  const account = String(b.account || '').replace(/\s/g, ''), account2 = String(b.account2 || '').replace(/\s/g, '');
  const ifsc = String(b.ifsc || '').toUpperCase().trim(), type = b.type === 'current' ? 'current' : 'savings';
  const upi = String(b.upi || '').trim();
  const errors = [];
  if (holder.length < 3) errors.push('Enter the name exactly as it appears on the bank account.');
  if (account || ifsc) {
    if (!/^\d{9,18}$/.test(account)) errors.push('Account number should be 9 to 18 digits.');
    else if (account !== account2) errors.push('The two account numbers do not match.');
    if (!IFSC_RE.test(ifsc)) errors.push('IFSC looks wrong. It has 11 characters, like SBIN0001234.');
  }
  if (upi && !UPI_RE.test(upi)) errors.push('UPI ID looks wrong. It looks like name@bank.');
  if (!account && !upi) errors.push('Add a bank account or a UPI ID so we can pay you.');
  return { ok: !errors.length, errors, value: { holder, account, ifsc, type, upi } };
}
export const hintFor = (v) => [v.account ? v.type + ' a/c ••••' + v.account.slice(-4) + ' · ' + v.ifsc : '', v.upi ? v.upi.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : ''].filter(Boolean).join(' · ');

export async function handlePartnerPayout(request, env, deps) {
  deps = deps || realDeps(env);
  if (request.method !== 'POST') return json({ error: 'method' }, 405);
  if (!deps.configured() || !env.RW_KV) return json({ error: 'not_configured' }, 501);
  const user = await bearerUser(request, deps);
  if (!user) return json({ error: 'unauthorized', message: 'Please sign in again.' }, 401);
  const partner = await deps.get('partners/' + user.uid).catch(() => null);
  if (!partner) return json({ error: 'not_found', message: 'Save your property application first.' }, 404);
  let b = {}; try { b = JSON.parse((await request.text()).slice(0, 2000) || '{}'); } catch (_) { return json({ error: 'bad_request' }, 400); }
  const c = cleanPayout(b);
  if (!c.ok) return json({ error: 'invalid', message: c.errors.join(' '), errors: c.errors }, 422);
  const v = c.value, key = payeeKey(user.uid), old = await deps.kvGet(key);
  const changed = !!old && (old.account !== v.account || old.vpa !== v.upi);
  const at = new Date(deps.now()).toISOString();
  await deps.kvPut(key, { name: v.holder, vpa: v.upi, account: v.account, ifsc: v.account ? v.ifsc : '', accountType: v.type, gstin: partner.gstin || '', email: user.email || partner.email || '', phone: partner.phone || '', state: '',
    verified: changed ? false : !!(old && old.verified), submittedAt: at, property: String(partner.name || '').slice(0, 110), partnerUid: user.uid });
  const hint = hintFor(v);
  await deps.patch('partners/' + user.uid, { payoutOnFile: { hint, holder: v.holder, type: v.account ? v.type : 'upi', at, verified: changed ? false : !!(old && old.verified) }, payoutHolder: v.holder, updatedAt: at });
  if (changed) await safeMail(deps, FOUNDER, { subject: 'Payout details changed: ' + (partner.name || user.uid), text: (partner.name || 'A property') + ' changed its payout details to ' + hint + '. Payouts are held until the change is verified (call the owner on the number we already had: ' + (partner.phone || 'not on file') + ').' });
  return json({ ok: true, hint, changed });
}
