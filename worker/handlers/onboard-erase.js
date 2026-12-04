/* ============================================================================
   worker/handlers/onboard-erase.js: daily erasure of partner profiles that asked to be deleted.
   ============================================================================
   The rules live in onboard/retention.mjs (pure, tested). This file only does the deleting.

   For each application that left AND asked for deletion, once the cooling-off period has passed and no payment is
   open: remove the profile, the CRM copy, uploaded documents and media, payout details, and the role from the
   person's index; replace the profile with a tombstone (ids, dates, MOU reference and hash only).
   The executed MOU file and the payment records stay for the retention period (RETAIN_YEARS).
   After that the MOU file is deleted too and the tombstone is reduced to id + role + erasedAt.

   Best-effort per item: one failure never stops the others, and the job is safe to run again.
   ========================================================================= */
import { canErase, tombstone, erasePlan, retentionOver, RETAIN_YEARS } from '../../onboard/retention.mjs';
import { realDeps, safeMail } from '../lib/onboard-store.js';

async function eraseOne(deps, app, orders, nowMs) {
  const id = app.id || app.appId, plan = erasePlan(app, nowMs), tomb = tombstone(app, orders, nowMs), log = { id, deleted: [] };
  /* 1. Personal files first: a failure here leaves the profile in place, so the next run retries everything. */
  for (const prefix of plan.r2Prefixes) {
    const keys = await deps.r2List(prefix);
    for (const k of keys) { if (!plan.r2Keep.includes(k)) { await deps.r2Delete(k); log.deleted.push(k); } }
  }
  for (const k of plan.kv) { await deps.kvDelete(k); log.deleted.push('kv:' + k); }
  for (const path of plan.firestore.delete) { await deps.del(path); log.deleted.push(path); }
  /* 2. Drop this role from the person's index. */
  try {
    const idx = await deps.get(plan.meIndexRemoveRole.path);
    if (idx && Array.isArray(idx.roles)) await deps.patch(plan.meIndexRemoveRole.path, { roles: idx.roles.filter((r) => r !== plan.meIndexRemoveRole.role), updatedAt: new Date(nowMs).toISOString() });
  } catch (_) { /* the index is only a speed-up */ }
  /* 3. Replace the profile with the tombstone (delete, then create, because patch would keep old fields). */
  for (const path of plan.firestore.replaceWithTombstone) {
    await deps.del(path);
    await deps.create('onboarding', id, tomb);
    log.deleted.push(path + ' -> tombstone');
  }
  return log;
}

export async function runOnboardingErasure(env, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return { skipped: true };
  const nowMs = deps.now(), out = { erased: 0, waiting: 0, blocked: 0, expired: 0, failed: 0 };
  let apps = [], orders = [];
  try { apps = await deps.list('onboarding', 2000); orders = await deps.list('onboardingOrders', 2000); } catch (_) { return out; }
  for (const a of apps) {
    try {
      if (a.stage === 'erased') {
        /* Retention over: the executed MOU is no longer needed. Keep a bare id + role + date so the id is never reused. */
        if (retentionOver(a, nowMs)) {
          const ids = [a.mou && a.mou.id, ...(a.mouHistory || []).map((h) => h.id)].filter(Boolean);
          for (const m of ids) await deps.r2Delete('onboarding/mou/' + m + '.html');
          for (const f of [a.mou && a.mou.driveFileId, ...(a.mouHistory || []).map((h) => h.driveFileId)].filter(Boolean)) if (deps.driveDelete) await deps.driveDelete(f);
          await deps.del('onboarding/' + a.id);
          await deps.create('onboarding', a.id, { appId: a.id, role: a.role, stage: 'erased', erasedAt: a.erasedAt, retentionEnded: true });
          out.expired++;
        }
        continue;
      }
      const mine = orders.filter((o) => o.appId === a.id || o.appId === a.appId);
      const verdict = canErase(a, mine, nowMs);
      if (!verdict.ok) { if (verdict.reason === 'cooling_off') out.waiting++; else if (verdict.reason === 'open_payment' || verdict.reason === 'legal_hold') out.blocked++; continue; }
      const email = a.record && a.record.email, name = a.record && a.record.fullName;
      await eraseOne(deps, a, mine, nowMs);
      out.erased++;
      if (email) await safeMail(deps, email, { subject: 'RoamWise: your profile has been deleted', text: 'Hi ' + (name || 'there') + ',\n\nAs you asked, we have deleted your RoamWise partner profile, documents, photos and payout details.\n\nWe keep only what the law and our records need: your signed MOU and your payment and invoice records, held for ' + RETAIN_YEARS + ' years and then deleted. Nothing else is kept, and nothing is shown publicly.\n\nYou are welcome back any time: you will simply start a new application.\n\nRegards,\nMohit Pandey\nFounder, RoamWise\nroamwise.co.in | support@roamwise.co.in' });
    } catch (_) { out.failed++; }
  }
  return out;
}
