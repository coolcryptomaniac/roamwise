/* ============================================================================
   onboard/retention.mjs: what happens to a partner's data when they leave or ask for deletion.
   ============================================================================
   Pure functions, shared by the Worker (worker/handlers/onboard-erase.js) and the tests.

   Rules (founder instruction 4 Dec 2026: "sane deboarding and deletion, keeping only what a record needs"):
   - Leaving a programme unlists the partner at once (done by onboard/withdraw).
   - If they also asked for their data to be deleted, nothing is erased for ERASE_GRACE_DAYS (cooling-off, refund
     window and open payments), then the profile is erased and replaced by a TOMBSTONE.
   - The tombstone holds no name, phone, email, handle, address, payout detail or document. It holds only what is
     needed to prove an agreement existed and to keep the books: ids, role, dates, the MOU reference and hash,
     and the order ids that tax records point to.
   - The executed MOU file and the money records (payments, invoices) are kept until RETAIN_YEARS after erasure
     because contract-limitation periods and GST / income-tax record rules apply. RETAIN_YEARS is a default for a
     CA to confirm, not legal advice. After that the daily job may delete the MOU file too (retainUntil).
   - Erasure is blocked while a payment is unsettled, a refund is open, or the partner is under review.
   ========================================================================= */

export const ERASE_GRACE_DAYS = 7;
export const RETAIN_YEARS = 8;
const DAY = 86400000;

/* Stages that mean the partner is gone and may be erased. */
export const ERASABLE_STAGES = ['withdrawn'];

/* Orders that must be settled before any personal data is erased. */
const OPEN_ORDER = (o) => o && (o.status === 'created' || o.refundPendingReason || o.refundReview || (o.refunds || []).some((r) => r && r.status && !/SUCCESS|CANCELLED|FAILED/i.test(String(r.status))));

/* The moment a deletion request becomes due. */
export function eraseAfterIso(withdrawnAtIso) {
  const t = Date.parse(withdrawnAtIso);
  return Number.isFinite(t) ? new Date(t + ERASE_GRACE_DAYS * DAY).toISOString() : '';
}

/* { ok, reason }. ok=true only when every condition for erasure holds. */
export function canErase(app, orders = [], nowMs = Date.now()) {
  if (!app) return { ok: false, reason: 'no_app' };
  if (app.stage === 'erased') return { ok: false, reason: 'already_erased' };
  if (!ERASABLE_STAGES.includes(app.stage)) return { ok: false, reason: 'not_withdrawn' };
  if (app.deletionRequested !== true) return { ok: false, reason: 'no_request' };
  const due = Date.parse(app.eraseAfter || eraseAfterIso(app.withdrawnAt));
  if (!Number.isFinite(due)) return { ok: false, reason: 'no_date' };
  if (nowMs < due) return { ok: false, reason: 'cooling_off', due: new Date(due).toISOString() };
  if (app.legalHold === true) return { ok: false, reason: 'legal_hold' };
  if ((orders || []).some(OPEN_ORDER)) return { ok: false, reason: 'open_payment' };
  return { ok: true, reason: 'due' };
}

/* The only thing that survives erasure of a profile. Every field is an id, a date, a hash or a reference. */
export function tombstone(app, orders = [], nowMs = Date.now()) {
  const m = (app && app.mou) || {};
  const history = ((app && app.mouHistory) || []).map((h) => ({ id: h.id, version: h.version, hash: h.hash, signedAt: h.signedAt, driveFileId: h.driveFileId || '' }));
  const erasedAt = new Date(nowMs).toISOString();
  return {
    appId: app.id || app.appId,
    role: app.role,
    stage: 'erased',
    erasedAt,
    erasureReason: 'partner_request',
    signedAt: app.signedAt || '',
    withdrawnAt: app.withdrawnAt || '',
    mou: m.id ? { id: m.id, version: m.version, hash: m.hash, signedAt: m.signedAt, driveFileId: m.driveFileId || '' } : null,
    mouHistory: history,
    orderIds: (orders || []).filter((o) => o.status === 'paid' || (o.refunds || []).length).map((o) => o.id).filter(Boolean),
    retainUntil: new Date(nowMs + RETAIN_YEARS * 365 * DAY).toISOString(),
  };
}

/* What to remove, by store. Pure: the Worker does the deleting. `uid` is the Firebase uid (first part of appId). */
export function erasePlan(app, nowMs = Date.now()) {
  const id = app.id || app.appId, role = app.role, slug = app.slug || '';
  const uid = String(id).split('__')[0];
  return {
    firestore: {
      replaceWithTombstone: ['onboarding/' + id],
      delete: ['crm/onb_' + id],
    },
    meIndexRemoveRole: { path: 'meIndex/' + uid, role },
    kv: ['payee:' + slug, 'payeehold:' + slug, 'onb:dir:' + role].filter((k) => !/:$/.test(k)),
    r2Prefixes: ['onboarding/docs/' + id + '/', 'onboard-media/' + uid + '/' + role + '/'],
    r2Keep: ((app.mou && app.mou.id) ? ['onboarding/mou/' + app.mou.id + '.html'] : []).concat((app.mouHistory || []).map((h) => 'onboarding/mou/' + h.id + '.html')),
  };
}

/* True once the retention period has ended and the MOU file itself may be deleted. */
export function retentionOver(tomb, nowMs = Date.now()) {
  const t = Date.parse(tomb && tomb.retainUntil);
  return Number.isFinite(t) && nowMs >= t;
}
