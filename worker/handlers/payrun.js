/* Monthly payouts to creators, artists and partners. Rules: lib/payrun-core.js. Earnings ledger: lib/earnings-core.js.
 *
 * Partner (signed in, or the wallet link):
 *   GET  /earnings/payee            masked payout details on file
 *   POST /earnings/payee            { holder, pan, account, account2, ifsc, upi }  (a change is unverified until the founder checks it)
 * Admin (founder/admin sign-in):
 *   GET  /admin/payrun              switch + settings, payees waiting for checks, last runs
 *   POST /admin/payrun/config       { enabled, mode, payDay, holdDays, minPayout, approvalAbove, tds }
 *   POST /admin/payrun/preview      what this month's run would contain (saves nothing)
 *   POST /admin/payrun/run          create this month's run now (switch must be on)
 *   POST /admin/payrun/approve      { month, email }      release a payout over the approval limit
 *   POST /admin/payrun/mark         { month, email, utr } paid by hand (manual mode)
 *   POST /admin/payrun/cancel       { month, email }      drop a line; its earnings go back to "waiting"
 *   POST /admin/payrun/verify-payee { email }             after confirming the details by phone
 *   GET  /admin/payrun/export?month=YYYY-MM   CSV for the CA (TDS return, books)
 * KV: payrun:cfg · payrun:<YYYY-MM> (run with lines and an append-only log) · earnpayee:<hash> · earn:<hash> (earnings.js)
 * The hourly cron calls runMonthlyPayrun(); with the switch off it does nothing at all. */
import { capitalHoldActive } from '../lib/capital-guard.js';
import { json, CORS } from '../lib/http.js';
import { sendMail } from '../lib/mailer.js';
import { sha256Hex, validEmail, normEmail } from '../lib/wallet-core.js';
import { identify } from './referrals.js';
import { requireAdmin } from './company-ledger.js';
import { payoutsReady, pBase, pHeaders } from './stay-finance.js';
import { reserveForRun, releaseRun, settleRun } from '../lib/earnings-core.js';
import { DEFAULT_CONFIG, cleanConfig, cleanPayee, maskPan, payeeHint, buildLines, runTotals, previewReadiness, ledgerCsv, istMonthOf, istDayOf, transferIdFor, railFor } from '../lib/payrun-core.js';

const FOUNDER = 'founder@roamwise.co.in';
const rs = (n) => 'Rs ' + Number(n || 0).toLocaleString('en-IN');
const hashOf = async (email) => (await sha256Hex('rw-earn:' + normEmail(email))).slice(0, 40);
const getJ = (env, k) => env.RW_KV.get(k, 'json');
const putJ = (env, k, v) => env.RW_KV.put(k, JSON.stringify(v));
export const loadConfig = async (env) => cleanConfig({}, (await getJ(env, 'payrun:cfg')) || DEFAULT_CONFIG);
const log = (run, by, what) => { run.log = [...(run.log || []), { at: new Date().toISOString(), by, what: String(what).slice(0, 200) }].slice(-400); };

async function listAll(env, prefix, max = 2000) {
  const out = []; let cursor;
  do {
    const page = await env.RW_KV.list({ prefix, cursor });
    for (const k of page.keys) { if (out.length >= max) break; const v = await getJ(env, k.name); if (v) out.push({ key: k.name, v }); }
    cursor = page.list_complete || out.length >= max ? undefined : page.cursor;
  } while (cursor);
  return out;
}
async function snapshot(env) {
  const accts = (await listAll(env, 'earn:')).map(({ key, v }) => ({ ...v, hash: key.slice(5) }));
  const payees = {}; for (const { key, v } of await listAll(env, 'earnpayee:')) payees[key.slice(10)] = v;
  return { accts, payees };
}

/* Create the month's run: lines for everyone with money due; reserve their entries so they cannot be paid twice. */
export async function createRun(env, cfg, nowMs, by) {
  const month = istMonthOf(nowMs), key = 'payrun:' + month;
  const existing = await getJ(env, key); if (existing) return { run: existing, created: false };
  const { accts, payees } = await snapshot(env);
  const lines = buildLines({ accounts: accts, payees, config: cfg, nowMs });
  const run = { month, createdAt: new Date(nowMs).toISOString(), config: cfg, lines, log: [] };
  for (const l of lines) {
    if (l.status === 'held') continue;
    const a = accts.find((x) => x.hash === l.hash), { hash, ...plain } = a;
    await putJ(env, 'earn:' + hash, reserveForRun(plain, l.entryIds, month));
  }
  log(run, by, 'Run created: ' + lines.length + ' line(s)');
  run.totals = runTotals(lines); await putJ(env, key, run);
  return { run, created: true };
}

async function settleLine(env, run, l, utr, nowMs, by, deps) {
  const acct = await getJ(env, 'earn:' + l.hash);
  if (acct) await putJ(env, 'earn:' + l.hash, settleRun(acct, run.month, utr, nowMs));
  const pk = 'earnpayee:' + l.hash, p = (await getJ(env, pk)) || {};
  const fy = { ...(p.fy || {}) }, y = fy[l.fy] || { gross: 0, tds: 0 };
  fy[l.fy] = { gross: y.gross + l.gross, tds: y.tds + l.tds }; await putJ(env, pk, { ...p, fy });
  Object.assign(l, { status: 'paid', paidAt: new Date(nowMs).toISOString(), utr });
  log(run, by, 'Paid ' + l.email + ' ' + rs(l.net) + (l.tds ? ' (TDS ' + rs(l.tds) + ')' : '') + ' UTR ' + utr);
  const send = deps.sendMail || sendMail;
  await send(env, { to: l.email, subject: 'RoamWise payment ' + rs(l.net) + ' for ' + run.month, text: [
    'Hi ' + (l.name || '') + ',', '', 'RoamWise has paid your earnings for ' + run.month + '.',
    'Gross earnings: ' + rs(l.gross),
    l.tds ? 'Tax deducted at source (section ' + l.section + ', PAN ' + l.pan + '): ' + rs(l.tds) + '. It will show in your Form 26AS, and we send the TDS certificate each quarter.' : 'Tax deducted at source: none',
    'Paid to you: ' + rs(l.net) + (l.payee ? ' to ' + l.payee : ''), 'Bank reference (UTR): ' + utr, '', '— Mohit Pandey, Founder, RoamWise'].join('\n') }).catch(() => {});
}

async function sendTransfer(env, l, payee, nowMs, f) {
  const rail = railFor(payee, l.net), inst = rail === 'upi' ? { vpa: payee.upi } : { bank_account_number: payee.account, bank_ifsc: payee.ifsc };
  const body = { transfer_id: l.transferId, transfer_amount: l.net, transfer_currency: 'INR', transfer_mode: rail,
    transfer_remarks: ('RoamWise earnings ' + l.transferId.slice(5, 11)).replace(/[^A-Za-z0-9 ]/g, '').slice(0, 70),
    beneficiary_details: { beneficiary_name: String(payee.holder || '').replace(/[^A-Za-z ]/g, '').slice(0, 100), beneficiary_instrument_details: inst, beneficiary_contact_details: { beneficiary_email: l.email } } };
  const r = await f(pBase(env) + '/transfers', { method: 'POST', headers: await pHeaders(env, nowMs), body: JSON.stringify(body) });
  return { r, d: await r.json().catch(() => ({})) };
}

/* Hourly. Switch off: returns at once. On: create the run on payDay, then move each line forward one step. */
export async function runMonthlyPayrun(env, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return { off: true };
  const cfg = await loadConfig(env);
  if (!cfg.enabled) return { off: true };
  const send = deps.sendMail || sendMail, f = deps.fetch || fetch, out = { created: false, sent: 0, paid: 0, manual: 0, failed: 0 };
  /* Capital guard (10 Dec 2026): while capital is short, auto-payouts wait for the founder; transfers already sent are still tracked. */
  const hold = deps.hold !== undefined ? deps.hold : await capitalHoldActive(env);
  out.hold = hold;
  if (istDayOf(nowMs) >= cfg.payDay && !hold) out.created = (await createRun(env, cfg, nowMs, 'cron')).created;
  const months = [istMonthOf(nowMs), istMonthOf(nowMs - 31 * 864e5)];
  for (const month of months) {
    const run = await getJ(env, 'payrun:' + month); if (!run) continue;
    let changed = false; const manualNow = [];
    for (const l of run.lines) {
      if (l.status === 'ready' && hold) continue;
      if (l.status === 'ready') {
        const payee = await getJ(env, 'earnpayee:' + l.hash);
        if (!payee || !payee.verified) { l.status = 'needs_approval'; l.reason = 'details_changed'; log(run, 'cron', 'Held ' + l.email + ': payout details changed'); changed = true; continue; }
        if (cfg.mode === 'auto' && payoutsReady(env)) {
          try {
            const { r, d } = await sendTransfer(env, l, payee, nowMs, f);
            if (r.ok && d.status !== 'FAILED' && d.status !== 'REJECTED') { Object.assign(l, { status: 'sent', sentAt: new Date(nowMs).toISOString(), cfRef: d.cf_transfer_id || '' }); log(run, 'cron', 'Sent ' + l.email + ' ' + rs(l.net)); out.sent++; changed = true; continue; }
            if (r.status >= 500) continue;
            l.error = String(d.message || d.status_code || r.status).slice(0, 120);
          } catch (_) { continue; }
        }
        Object.assign(l, { status: 'manual' }); manualNow.push(l); log(run, 'cron', 'To pay by hand: ' + l.email + ' ' + rs(l.net) + (l.error ? ' (' + l.error + ')' : '')); out.manual++; changed = true;
      } else if (l.status === 'sent' && payoutsReady(env)) {
        try {
          const r = await f(pBase(env) + '/transfers?transfer_id=' + encodeURIComponent(l.transferId), { headers: await pHeaders(env, nowMs) });
          const d = await r.json().catch(() => ({}));
          if (d.status === 'SUCCESS') { await settleLine(env, run, l, d.transfer_utr || l.cfRef || l.transferId, nowMs, 'cashfree', deps); out.paid++; changed = true; }
          else if (['FAILED', 'REJECTED', 'REVERSED', 'MANUALLY_REJECTED'].includes(d.status)) {
            l.attempt = (l.attempt || 0) + 1; Object.assign(l, { status: 'needs_approval', reason: 'transfer_failed', error: d.status_code || d.status, transferId: transferIdFor(run.month, l.hash, l.attempt) });
            log(run, 'cashfree', 'Transfer failed for ' + l.email + ': ' + (d.status_code || d.status)); out.failed++; changed = true;
            await send(env, { to: FOUNDER, subject: 'Payout failed: ' + l.email, text: 'The ' + run.month + ' payout of ' + rs(l.net) + ' to ' + l.email + ' failed (' + (d.status_code || d.status) + '). Check their details, then approve it again in Admin > Ledger > Monthly payouts.' }).catch(() => {});
          }
        } catch (_) { /* next hour */ }
      }
    }
    if (manualNow.length) await send(env, { to: FOUNDER, subject: 'Pay ' + manualNow.length + ' creator/partner payout(s) for ' + run.month, text: [
      'These payouts are ready. Pay each by UPI/IMPS, then enter the UTR in Admin > Ledger > Monthly payouts.', '',
      ...manualNow.map((l) => '- ' + (l.name || l.email) + ' (' + l.email + '): pay ' + rs(l.net) + ' to ' + l.payee + (l.tds ? ' · TDS kept ' + rs(l.tds) + ' (' + l.section + ')' : ''))].join('\n') }).catch(() => {});
    const t = runTotals(run.lines), open = run.lines.some((l) => ['ready', 'sent', 'manual', 'needs_approval'].includes(l.status));
    if (!open && t.tds > 0 && !run.tdsReminded) {
      run.tdsReminded = true; changed = true;
      await send(env, { to: FOUNDER, subject: 'Deposit TDS ' + rs(t.tds) + ' for ' + run.month, text: 'All ' + run.month + ' payouts are done. TDS kept back: ' + rs(t.tds) + '. Deposit it by the 7th of next month (challan ITNS 281) and include it in the quarterly 26Q return. Download the ledger CSV from Admin > Ledger > Monthly payouts for your CA.' }).catch(() => {});
    }
    if (changed) { run.totals = t; await putJ(env, 'payrun:' + month, run); }
  }
  return out;
}

async function body(request) { try { return await request.json(); } catch (_) { return {}; } }

export async function handlePayrun(request, env, path, nowMs = Date.now(), deps = {}) {
  if (!env.RW_KV) return json({ error: 'unavailable' }, 503);
  const send = deps.sendMail || sendMail;

  if (path === 'earnings/payee') {
    const b = request.method === 'POST' ? await body(request) : {};
    const who = await identify(request, env, b.t || new URL(request.url).searchParams.get('t') || '', nowMs, deps);
    if (!who) return json({ error: 'not_signed_in' }, 401);
    if (!who.verified) return json({ error: 'email_not_verified', message: 'Verify your email first.' }, 403);
    const h = await hashOf(who.email), pk = 'earnpayee:' + h, old = await getJ(env, pk);
    if (request.method === 'GET') return json({ ok: true, payee: old ? { hint: payeeHint(old), pan: maskPan(old.pan), holder: old.holder, verified: !!old.verified } : null });
    if (request.method !== 'POST') return json({ error: 'method' }, 405);
    const c = cleanPayee(b);
    if (!c.ok) return json({ error: 'invalid', message: c.errors.join(' '), errors: c.errors }, 422);
    const v = c.value, same = old && old.pan === v.pan && old.account === v.account && old.ifsc === v.ifsc && old.upi === v.upi && old.holder === v.holder;
    await putJ(env, pk, { ...(old || {}), ...v, email: normEmail(who.email), verified: same ? !!old.verified : false, submittedAt: new Date(nowMs).toISOString(), ...(same ? {} : { verifiedAt: null }) });
    if (!same) await send(env, { to: FOUNDER, subject: (old ? 'Payout details CHANGED: ' : 'New payout details: ') + who.email, text: who.email + (old ? ' changed' : ' added') + ' payout details: ' + payeeHint(v) + ', PAN ' + maskPan(v.pan) + '. Payouts to them wait until you confirm by phone and press Verify in Admin > Ledger > Monthly payouts.' + (old ? ' A change of bank details is the most common payout fraud: call them on a number you already had.' : '') }).catch(() => {});
    return json({ ok: true, hint: payeeHint(v), verified: same ? !!old.verified : false });
  }

  const auth = await requireAdmin(request, env, deps);
  if (auth.error) return auth.error;
  const by = 'admin:' + (auth.uid || '').slice(0, 8);
  const cfg = await loadConfig(env);

  if (path === 'admin/payrun' && request.method === 'GET') {
    const runs = [];
    for (let i = 0; i < 6; i++) { const r = await getJ(env, 'payrun:' + istMonthOf(nowMs - i * 30 * 864e5)); if (r) runs.push(r); }
    const payees = (await listAll(env, 'earnpayee:')).map(({ v }) => ({ email: v.email, holder: v.holder, hint: payeeHint(v), pan: maskPan(v.pan), verified: !!v.verified, submittedAt: v.submittedAt }));
    return json({ ok: true, config: cfg, autoReady: payoutsReady(env), month: istMonthOf(nowMs), runs: runs.map((r) => ({ ...r, log: (r.log || []).slice(-40) })), payees });
  }
  if (path === 'admin/payrun/export' && request.method === 'GET') {
    const month = new URL(request.url).searchParams.get('month') || istMonthOf(nowMs);
    const run = /^\d{4}-\d{2}$/.test(month) && await getJ(env, 'payrun:' + month);
    if (!run) return json({ error: 'no_run' }, 404);
    const { payees } = await snapshot(env);
    return new Response(ledgerCsv(run, payees), { headers: { ...CORS, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': 'attachment; filename="roamwise-payouts-' + month + '.csv"', 'cache-control': 'no-store' } });
  }
  if (request.method !== 'POST') return json({ error: 'not_found' }, 404);
  const b = await body(request);

  if (path === 'admin/payrun/config') {
    const next = cleanConfig(b, cfg); await putJ(env, 'payrun:cfg', next);
    const hist = (await getJ(env, 'payrun:cfglog')) || [];
    await putJ(env, 'payrun:cfglog', [...hist, { at: new Date(nowMs).toISOString(), by, enabled: next.enabled, mode: next.mode }].slice(-100));
    return json({ ok: true, config: next, autoReady: payoutsReady(env) });
  }
  if (path === 'admin/payrun/preview') {
    const { accts, payees } = await snapshot(env), lines = buildLines({ accounts: accts, payees, config: cfg, nowMs });
    const month = istMonthOf(nowMs);
    return json({ ok: true, month, lines, totals: runTotals(lines), review: {
      ...previewReadiness(lines), switchEnabled: cfg.enabled, mode: cfg.mode, providerConfigured: payoutsReady(env),
      existingRun: !!(await getJ(env, 'payrun:' + month)), readOnly: true
    } });
  }
  if (path === 'admin/payrun/run') {
    if (!cfg.enabled) return json({ error: 'switched_off', message: 'Turn monthly payouts on first.' }, 409);
    const { run, created } = await createRun(env, cfg, nowMs, by);
    return json({ ok: true, created, run });
  }
  if (path === 'admin/payrun/verify-payee') {
    if (!validEmail(b.email)) return json({ error: 'bad_email' }, 422);
    const pk = 'earnpayee:' + await hashOf(b.email), p = await getJ(env, pk);
    if (!p) return json({ error: 'not_found', message: 'No payout details from this person yet.' }, 404);
    await putJ(env, pk, { ...p, verified: true, verifiedAt: new Date(nowMs).toISOString(), verifiedBy: by });
    return json({ ok: true });
  }
  const month = String(b.month || istMonthOf(nowMs)), rk = 'payrun:' + month, run = /^\d{4}-\d{2}$/.test(month) && await getJ(env, rk);
  if (!run) return json({ error: 'no_run', message: 'No payout run for ' + month + '.' }, 404);
  const l = validEmail(b.email) && run.lines.find((x) => x.email === normEmail(b.email));
  if (!l) return json({ error: 'no_line', message: 'This person is not in the ' + month + ' run.' }, 404);

  if (path === 'admin/payrun/approve') {
    if (l.status !== 'needs_approval') return json({ error: 'state', message: 'Only payouts waiting for approval can be approved.' }, 409);
    const p = await getJ(env, 'earnpayee:' + l.hash);
    if (!p || !p.verified) return json({ error: 'unverified', message: 'Verify their payout details first.' }, 409);
    Object.assign(l, { status: 'ready', reason: '', payee: payeeHint(p), pan: maskPan(p.pan), approvedBy: by }); log(run, by, 'Approved ' + l.email + ' ' + rs(l.net));
  } else if (path === 'admin/payrun/mark') {
    const utr = String(b.utr || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 30);
    if (utr.length < 6) return json({ error: 'utr_required', message: 'Enter the UTR / bank reference of the payment.' }, 422);
    if (!['manual', 'ready', 'needs_approval'].includes(l.status)) return json({ error: 'state', message: 'This payout is ' + l.status + '.' }, 409);
    await settleLine(env, run, l, utr, nowMs, by, deps);
  } else if (path === 'admin/payrun/cancel') {
    if (['paid', 'sent', 'cancelled'].includes(l.status)) return json({ error: 'state', message: 'This payout is already ' + l.status + '.' }, 409);
    const acct = await getJ(env, 'earn:' + l.hash); if (acct) await putJ(env, 'earn:' + l.hash, releaseRun(acct, run.month));
    Object.assign(l, { status: 'cancelled', cancelledBy: by }); log(run, by, 'Cancelled ' + l.email + '; earnings back to waiting');
  } else return json({ error: 'not_found' }, 404);
  run.totals = runTotals(run.lines); await putJ(env, rk, run);
  return json({ ok: true, line: l, totals: run.totals });
}
