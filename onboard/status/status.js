/* onboard/status/status.js — the partner's own page: MOU, stage, documents, payouts, plans, refunds, leaving.
   Every action is a Worker call that decides on its own; this page never needs a founder. */
import { ROLES, COMMON, REFUND_WINDOW_DAYS } from '../roles.mjs';
import { $, esc, rs, api, onUser, googleSignIn, emailSignIn, resetPassword, currentUser, resendVerification, cashfreeCheckout, initAuth, STAGE_TEXT } from '../client.js';

const q = new URLSearchParams(location.search);
let CFG = null;
const tell = (t, bad) => { $('msg').className = 'ob-msg ' + (bad ? 'bad' : 'ok'); $('msg').textContent = t; };
const inr = (paise) => rs((paise || 0) / 100);
const ist = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '—');

const NEXT = {
  live: 'You are live. Nothing is needed from you.',
  live_unverified: 'You are listed as "New". Add the required documents for the Verified badge.',
  verify_email: 'Verify your email to go live.',
  review: 'A team member is taking a quick look. You will get an email within 2 working days.',
  needs_docs: 'Add the required documents to be listed again.',
  paused: 'Your listing is paused. We have emailed you the reason.',
  rejected: 'This application was not accepted. Reply to our email if you think this is a mistake.',
  withdrawn: 'You left this programme. You can join again any time.',
};

function complianceHtml(c) {
  if (!c) return '';
  const req = (c.require || []).filter((r) => r.when !== 'before_threshold');
  const money = c.money === 'bank_transfer' ? '<p class="ob-hint">💱 Payouts to your country go by international bank transfer in INR.</p>' : '';
  return money + (req.length ? '<p class="ob-hint"><b>Needed before your first payout:</b> ' + req.map((r) => esc(r.label)).join(', ') + ' — add it under "Payout details" below.</p>' : '') +
    ((c.tds || []).some((t) => t.applies) ? '<p class="ob-hint">Tax is deducted at source on your earnings this year (Income-tax Act 2025, s.393). A certificate is issued.</p>' : '') +
    ((c.notices || []).length ? '<details><summary class="ob-hint">Laws that apply to you</summary><ul class="ob-hint">' + c.notices.map((n) => '<li>' + esc(n) + '</li>').join('') + '</ul></details>' : '');
}
function appCard(a) {
  const R = ROLES[a.role] || {}, plans = ((CFG && CFG.roles.find((r) => r.id === a.role)) || { plans: [] }).plans.filter((p) => p.inr > 0);
  const docRows = (a.requiredDocs || []).map((d) => { const have = a.docs.find((x) => x.k === d.k); return '<tr><td>' + esc(d.label) + (d.req ? ' <b style="color:var(--gold)">*</b>' : '') + '</td><td>' + (have ? '✓ ' + esc(ist(have.at)) : '—') + '</td><td><input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-up="' + esc(d.k) + '" data-role="' + esc(a.role) + '" aria-label="Upload ' + esc(d.label) + '"><em data-upmsg="' + esc(a.role + d.k) + '" class="ob-hint"></em></td></tr>'; }).join('');
  const orders = (a.orders || []).map((o) => { const canRefund = o.status === 'paid' && !o.refundedPaise && Date.now() - Date.parse(o.paidAt) < REFUND_WINDOW_DAYS * 86400000; return '<tr><td>' + esc(o.label) + '</td><td>' + inr(o.amountPaise) + '</td><td>' + esc(o.status) + (o.refundedPaise ? ' · refunded ' + inr(o.refundedPaise) : '') + '</td><td>' + (canRefund ? '<button class="ob-btn danger small" data-refund="' + esc(o.id) + '">Cancel &amp; refund</button>' : o.status === 'paid' ? '<button class="ob-btn alt small" data-notdelivered="' + esc(o.id) + '">Not delivered?</button>' : '') + '</td></tr>'; }).join('');
  const open = !['withdrawn', 'rejected'].includes(a.stage);
  return '<section class="ob-card" id="' + esc(a.role) + '" data-app="' + esc(a.appId) + '">' +
    '<div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center"><h2>' + esc((R.icon || '') + ' ' + (a.roleLabel || a.role)) + '</h2><span class="ob-pill ' + esc(a.stage) + '">' + esc(STAGE_TEXT[a.stage] || a.stage) + (a.badge === 'verified' ? ' · Verified' : '') + '</span></div>' +
    '<p>' + esc(NEXT[a.stage] || '') + '</p>' + complianceHtml(a.compliance) + ((a.reasons || []).length ? '<ul class="ob-hint">' + a.reasons.map((r) => '<li>' + esc(r) + '</li>').join('') + '</ul>' : '') +
    '<dl class="ob-kv"><dt>MOU</dt><dd>' + (a.mou ? esc(a.mou.id) + ' · signed ' + esc(ist(a.mou.signedAt)) + (a.mou.current ? '' : ' · <b>a new version is ready — <a href="../?role=' + esc(a.role) + '">review and re-sign</a></b>') : '—') + '</dd><dt>Plan</dt><dd>' + esc(a.plan ? a.plan.label : 'Free') + (a.plan && a.plan.activeUntil ? ' · until ' + esc(ist(a.plan.activeUntil)) : '') + '</dd>' + (a.earns ? '<dt>Payouts</dt><dd>' + (a.payoutReady ? esc(a.payoutHint) + ' ✓' : '<b>not added yet</b>') + '</dd>' : '') + '</dl>' +
    '<div class="ob-btns">' + (a.mouUrl ? '<a class="ob-btn small" href="' + esc(a.mouUrl) + '" target="_blank" rel="noopener">Download signed MOU</a>' : '') + '<button class="ob-btn alt small" data-recheck="' + esc(a.role) + '">Check my status again</button><a class="ob-btn alt small" href="../?role=' + esc(a.role) + '">Update my details</a></div>' +
    (docRows ? '<h3>Documents</h3><table class="ob-table">' + docRows + '</table>' : '') +
    (a.earns && open ? '<h3>Payout details</h3><p class="ob-hint">UPI is fastest. Changed details are confirmed by RoamWise before the next payout.</p><div class="ob-fields">' + COMMON.payout.map((f) => '<label class="ob-f">' + esc(f.label) + '<input data-pay="' + esc(f.k) + '" maxlength="' + f.max + '"></label>').join('') + '</div><div class="ob-btns"><button class="ob-btn small" data-savepay="' + esc(a.role) + '">Save payout details</button></div>' : '') +
    (plans.length && open ? '<h3>Upgrade</h3><div class="ob-btns">' + plans.map((p) => '<button class="ob-btn alt small" data-buy="' + esc(p.id) + '" data-appid="' + esc(a.appId) + '">' + esc(p.label) + ' · ' + rs(p.inr) + '</button>').join('') + '</div><p class="ob-hint">Cancel within ' + REFUND_WINDOW_DAYS + ' days before the benefit starts for a full automatic refund.</p>' : '') +
    (orders ? '<h3>Payments</h3><table class="ob-table">' + orders + '</table>' : '') +
    (open ? '<details style="margin-top:14px"><summary class="ob-hint">Leave this programme</summary><p class="ob-hint">Confirmed bookings are honoured. Any eligible plan payment is refunded automatically.</p><label class="ob-tick"><input type="checkbox" data-deldata> <span>Also delete my personal data once the legal record-keeping period ends.</span></label><button class="ob-btn danger small" data-withdraw="' + esc(a.role) + '">Leave RoamWise</button></details>' : '') +
    '</section>';
}

async function load() {
  tell('Loading…');
  const r = await api('onboard/status', { fresh: true });
  if (!r.ok) { tell(r.data.message || 'Could not load your status.', true); return; }
  tell('');
  const apps = r.data.applications || [];
  $('verifyBox').hidden = r.data.emailVerified || !apps.length; $('vEmail').textContent = r.data.email;
  $('apps').innerHTML = apps.length ? apps.map(appCard).join('') : '<section class="ob-card"><h2>No applications yet</h2><p><a class="ob-btn" href="../">Join RoamWise</a></p></section>';
  $('who').textContent = 'Signed in as ' + r.data.email;
  $('askBox').hidden = false; $('askBox').dataset.role = (apps[0] && apps[0].role) || '';
}

async function act(e) {
  const t = e.target, card = t.closest('[data-app]');
  if (t.dataset.recheck) { tell('Checking…'); const r = await api('onboard/recheck', { method: 'POST', body: { role: t.dataset.recheck }, fresh: true }); tell(r.ok ? 'Updated: ' + (STAGE_TEXT[r.data.stage] || r.data.stage) : r.data.message, !r.ok); return load(); }
  if (t.dataset.savepay) { const body = { role: t.dataset.savepay }; card.querySelectorAll('[data-pay]').forEach((i) => { body[i.dataset.pay] = i.value.trim(); }); const r = await api('onboard/payout', { method: 'POST', body }); tell(r.ok ? 'Payout details saved.' : r.data.message, !r.ok); return r.ok && load(); }
  if (t.dataset.buy) { tell('Starting secure payment…'); const r = await api('onboard/pay', { method: 'POST', body: { appId: t.dataset.appid, plan: t.dataset.buy } }); if (!r.ok) return tell(r.data.message || 'Could not start payment.', true); return cashfreeCheckout(r.data.payment_session_id, r.data.environment).catch((err) => tell(err.message, true)); }
  if (t.dataset.refund || t.dataset.notdelivered) {
    if (!confirm(t.dataset.refund ? 'Cancel this plan and get a refund?' : 'Tell RoamWise this paid benefit was not delivered?')) return;
    const r = await api('onboard/refund', { method: 'POST', body: { order: t.dataset.refund || t.dataset.notdelivered, reason: t.dataset.refund ? 'requested' : 'not_delivered' } });
    tell(r.data.action === 'refund' ? 'Refund started — it reaches your account in 5–7 working days.' : r.data.why || r.data.message || 'Request recorded.', r.data.action === 'refuse'); return load();
  }
  if (t.dataset.withdraw) {
    if (!confirm('Leave this RoamWise programme? Your listing is removed at once.')) return;
    const r = await api('onboard/withdraw', { method: 'POST', body: { role: t.dataset.withdraw, confirm: true, deleteData: !!(card.querySelector('[data-deldata]') || {}).checked } });
    tell(r.ok ? 'You have left. A confirmation email is on its way.' : r.data.message, !r.ok); return load();
  }
}
async function up(e) {
  const inp = e.target; if (!inp.dataset.up) return;
  const f = inp.files && inp.files[0], m = document.querySelector('[data-upmsg="' + inp.dataset.role + inp.dataset.up + '"]');
  if (!f) return; if (f.size > 4 * 1024 * 1024) { m.textContent = 'Larger than 4 MB.'; return; }
  m.textContent = 'Uploading…'; const fd = new FormData(); fd.append('doc', inp.dataset.up); fd.append('file', f);
  const r = await api('onboard/docs?role=' + encodeURIComponent(inp.dataset.role), { method: 'POST', form: fd });
  m.textContent = r.ok ? '✓ Received' : (r.data.message || 'Upload failed.'); if (r.ok) setTimeout(load, 800);
}

async function returnedFromPayment() {
  const order = q.get('order'); if (!order) return;
  tell('Confirming your payment…');
  for (let i = 0; i < 6; i++) { const r = await api('onboard/pay/status?order=' + encodeURIComponent(order)); if (r.ok && r.data.state === 'paid') return tell('Payment received — your plan is active. A receipt is in your inbox.'); if (r.ok && /refunded/.test(r.data.state)) return tell('This payment was not needed and has been refunded automatically.'); await new Promise((res) => setTimeout(res, 2500)); }
  tell('Payment not confirmed yet. If money left your account it is confirmed automatically within the hour, or refunded.', true);
}

async function init() {
  try { initAuth(); } catch (err) { return tell(err.message, true); }
  const c = await api('onboard/config'); if (c.ok) CFG = c.data;
  $('apps').addEventListener('click', act); $('apps').addEventListener('change', up);
  $('askBtn').onclick = async () => {
    const q = $('askQ').value.trim(); if (q.length < 3) return;
    $('askBtn').disabled = true; $('askA').className = 'ob-msg'; $('askA').textContent = 'Thinking…';
    const r = await api('onboard/ask', { method: 'POST', body: { role: $('askBox').dataset.role, question: q } });
    $('askBtn').disabled = false; $('askA').className = 'ob-msg ' + (r.ok ? 'ok' : 'bad');
    $('askA').textContent = r.ok ? r.data.answer + (r.data.escalate ? ' (Passed to the team — reply by email.)' : '') : (r.data.message || 'Could not ask right now.');
  };
  const busy = async (fn) => { try { await fn(); } catch (err) { tell(err.message, true); } };
  $('googleBtn').onclick = () => busy(googleSignIn);
  $('loginBtn').onclick = () => busy(() => emailSignIn($('authEmail').value.trim(), $('authPass').value, false));
  $('forgotBtn').onclick = () => busy(async () => { await resetPassword($('authEmail').value.trim()); tell('Reset link sent.'); });
  $('resend').onclick = () => busy(async () => { await resendVerification(); tell('Verification link sent again.'); });
  $('iVerified').onclick = () => busy(async () => { await currentUser().reload(); for (const r of Object.keys(ROLES)) if (document.querySelector('[data-recheck="' + r + '"]')) await api('onboard/recheck', { method: 'POST', body: { role: r }, fresh: true }); await load(); });
  onUser(async (u) => {
    $('signin').hidden = !!u; if (!u) { $('apps').innerHTML = ''; return; }
    await returnedFromPayment(); await load();
    if (u.emailVerified) for (const card of document.querySelectorAll('.ob-pill.verify_email')) { const role = card.closest('[data-app]').querySelector('[data-recheck]').dataset.recheck; await api('onboard/recheck', { method: 'POST', body: { role }, fresh: true }); await load(); }
  });
}
init();
