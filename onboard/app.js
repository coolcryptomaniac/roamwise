/* onboard/app.js — the self-onboarding form. Same rules as the Worker (roles.mjs, core.mjs, mou.mjs),
   so mistakes are caught while typing; the Worker re-checks everything before anything is saved. */
import { ROLES, COMMON, EARNINGS_CAP_INR, MEDIA } from './roles.mjs';
import { validate, plansFor, signatureMatches, fieldError } from './core.mjs';
import { buildMou } from './mou.mjs';
import { $, esc, rs, api, onUser, googleSignIn, emailSignIn, resetPassword, currentUser, cashfreeCheckout, initAuth } from './client.js';

const q = new URLSearchParams(location.search);
const S = { role: '', step: 0, plans: [], cfg: null, readMou: false };
const PAYOUT = COMMON.payout.map((f) => f.k);
const STEP_RX = [/PIN|GSTIN|Business name|role in the business|permanent email|WhatsApp|country|sanctions|Indian state/, /FSSAI|Vehicle|Operating since|upload at least|Minimum km|Rate per day|fixed fares/, /UPI|Bank account|IFSC|account holder|PAN/];
const draftKey = () => 'rwOnboardDraft:' + S.role;

function fieldHtml(f) {
  const id = 'fld_' + f.k, req = f.req ? ' <span class="req">*</span>' : '', help = f.help ? '<em>' + esc(f.help) + '</em>' : '';
  const full = ['textarea', 'multi'].includes(f.type) || f.k === 'fullName' ? ' full' : '';
  let input;
  if (f.type === 'select') input = '<select id="' + id + '" name="' + f.k + '"><option value="">Choose…</option>' + f.opts.map((o) => '<option>' + esc(o) + '</option>').join('') + '</select>';
  else if (f.type === 'multi') return '<fieldset class="ob-f' + full + '" style="border:0;padding:0;margin:0"><legend style="font-weight:600;font-size:14px;margin-bottom:6px">' + esc(f.label) + req + '</legend><div class="ob-multi" id="' + id + '">' + f.opts.map((o) => '<label><input type="checkbox" name="' + f.k + '" value="' + esc(o) + '">' + esc(o) + '</label>').join('') + '</div>' + help + '</fieldset>';
  else if (f.type === 'textarea') input = '<textarea id="' + id + '" name="' + f.k + '" rows="3" maxlength="' + (f.max || 600) + '"></textarea>';
  else input = '<input id="' + id + '" name="' + f.k + '" type="' + ({ email: 'email', tel: 'tel', url: 'url', number: 'number' }[f.type] || 'text') + '"' + (f.max && f.type !== 'number' ? ' maxlength="' + f.max + '"' : '') + (f.type === 'number' ? ' inputmode="numeric" min="' + (f.min ?? '') + '" max="' + (f.max ?? '') + '"' : '') + (f.type === 'tel' ? ' inputmode="tel" autocomplete="tel"' : '') + (f.k === 'fullName' ? ' autocomplete="name"' : '') + '>';
  return '<label class="ob-f' + full + '">' + esc(f.label) + req + input + help + '</label>';
}

/* Live checks: each field shows its own message after the first blur and clears as it is fixed (same rules as the Worker). */
function fieldByKey(k) { const R = ROLES[S.role]; return R ? [...COMMON.identity, ...COMMON.business, ...R.fields, ...(R.earns ? COMMON.payout : [])].find((f) => f.k === k) : null; }
function liveCheck(el) {
  const f = fieldByKey(el.name); if (!f || f.type === 'multi') return;
  const msg = fieldError(f, el.value), box = el.closest('.ob-f') || el.parentNode;
  let e = box.querySelector('.ob-err');
  el.setAttribute('aria-invalid', msg ? 'true' : 'false');
  if (msg) { if (!e) { e = document.createElement('span'); e.className = 'ob-err'; e.setAttribute('role', 'alert'); box.appendChild(e); } e.textContent = msg.replace(f.label + ': ', ''); }
  else if (e) e.remove();
}
const touchedFields = new Set();
document.addEventListener('focusout', (ev) => { const el = ev.target; if (el && el.closest && el.closest('#obForm') && el.name && !/^(plan|signature)$/.test(el.name)) { touchedFields.add(el.name); liveCheck(el); } });
document.addEventListener('input', (ev) => { const el = ev.target; if (el && el.closest && el.closest('#obForm') && touchedFields.has(el.name)) liveCheck(el); });

function readForm() {
  const form = $('obForm'), out = {};
  const R = ROLES[S.role], all = [...COMMON.identity, ...COMMON.business, ...R.fields, ...(R.earns ? COMMON.payout : [])];
  all.forEach((f) => { if (f.type === 'multi') out[f.k] = [...form.querySelectorAll('input[name="' + f.k + '"]:checked')].map((i) => i.value); else { const el = form.elements[f.k]; out[f.k] = el ? el.value : ''; } });
  out.plan = (form.querySelector('input[name="plan"]:checked') || {}).value || 'free';
  out.consents = { adult: $('cAdult').checked, truth: $('cTruth').checked, mou: $('cMou').checked, privacy: $('cPrivacy').checked, marketing: $('cMarketing').checked, authority: $('cAuthority').checked, localLaw: $('cLocalLaw').checked };
  out.signature = $('signature').value;
  out.media = window.RWMedia ? window.RWMedia.keys() : [];
  out.ref = q.get('ref') || q.get('r') || ''; out.src = q.get('src') || q.get('utm_source') || '';
  return out;
}
function fillForm(data) {
  const form = $('obForm');
  Object.keys(data || {}).forEach((k) => {
    const v = data[k];
    if (Array.isArray(v)) form.querySelectorAll('input[name="' + k + '"]').forEach((i) => { i.checked = v.includes(i.value); });
    else if (form.elements[k] && typeof v !== 'object' && v != null && !form.elements[k].readOnly) form.elements[k].value = v;
  });
}
function saveDraft() { try { const d = readForm(); PAYOUT.forEach((k) => delete d[k]); delete d.consents; delete d.signature; localStorage.setItem(draftKey(), JSON.stringify(d)); } catch (_) { /* private mode */ } }

function stepErrors(step) {
  const data = readForm(), v = validate(S.role, { ...data, consents: { adult: true, truth: true, mou: true, privacy: true, authority: true, localLaw: true }, signature: data.fullName });
  const R = ROLES[S.role], groups = [[...COMMON.identity, ...COMMON.business], R.fields, R.earns ? COMMON.payout : []];
  const labels = groups[step] ? groups[step].map((f) => f.label) : [];
  return step > 2 ? [] : v.errors.filter((e) => labels.some((l) => e.indexOf(l) === 0) || STEP_RX[step].test(e));
}
function tell(text, bad, list) { const m = $('msg'); m.className = 'ob-msg ' + (bad ? 'bad' : 'ok'); m.innerHTML = esc(text) + (list && list.length ? '<ul>' + list.map((x) => '<li>' + esc(x) + '</li>').join('') + '</ul>' : ''); }

function show(step) {
  S.step = step;
  document.querySelectorAll('[data-step]').forEach((s) => { s.hidden = Number(s.dataset.step) !== step; });
  document.querySelectorAll('.ob-steps span').forEach((s, i) => s.classList.toggle('on', i <= step));
  $('back').hidden = step === 0; $('next').hidden = step === 3; $('submit').hidden = step !== 3;
  if (step === 3) renderMou();
  $('contribBox').hidden = step !== 3; $('humanBox').hidden = step !== 3;
  tell('', false); const h = $('t' + step); if (h) h.focus({ preventScroll: true });
  $('obForm').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function renderPlans() {
  const box = $('plans');
  box.innerHTML = S.plans.map((p, i) => '<label class="ob-plan"><input type="radio" name="plan" value="' + esc(p.id) + '"' + ((q.get('plan') === p.id || (!q.get('plan') && i === 0)) ? ' checked' : '') + '> <b>' + esc(p.label) + '</b><span class="price">' + (p.inr ? rs(p.inr) : 'Free') + '</span>' + (p.inr ? '<small> incl. GST' + (p.days ? ' · ' + p.days + ' days' : ' · one time') + '</small>' : '') + '<ul>' + (p.benefits || []).map((b) => '<li>' + esc(b) + '</li>').join('') + '</ul>' + (p.inr ? '<small class="ob-hint">Paid securely by UPI or card. Full automatic refund if cancelled within 7 days before the benefit starts.</small>' : '') + '</label>').join('');
}

function renderMou() {
  const data = readForm(), v = validate(S.role, { ...data, consents: { adult: true, truth: true, mou: true, privacy: true, authority: true, localLaw: true }, signature: data.fullName });
  const plan = S.plans.find((p) => p.id === data.plan) || S.plans[0] || { label: 'Free', inr: 0 };
  const today = new Date().toISOString();
  const doc = buildMou(S.role, v.record, { mouId: 'Assigned when you sign', signedAtIso: today, signerName: data.signature, planLabel: plan.label, planInr: plan.inr });
  $('mouBox').innerHTML = '<p><b>' + esc(doc.title) + '</b><br><small>' + esc(doc.version) + '</small></p><p>' + esc(doc.parties) + '</p><table>' + doc.schedule.map(([k, val]) => '<tr><th>' + esc(k) + '</th><td>' + esc(val) + '</td></tr>').join('') + '</table>' +
    doc.sections.map((s, i) => '<h4>' + (i + 1) + '. ' + esc(s.h) + '</h4>' + s.p.map((x, j) => '<p><b>' + (i + 1) + '.' + (j + 1) + '</b> ' + esc(x) + '</p>').join('')).join('') +
    '<h4>हिन्दी सारांश</h4><div class="hi">' + doc.hindi.map((h) => '<p>• ' + esc(h) + '</p>').join('') + '</div><p id="mouEnd"><i>End of memorandum.</i></p>';
  const dateText = new Date().toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' }) + ' (exact time recorded when you sign)';
  $('sigDate').textContent = 'Date: ' + dateText; $('rwDate').textContent = 'Date: ' + dateText;
  $('sigCap').textContent = data.entity && data.entity !== 'Individual' ? (data.signerRole || 'Authorised signatory') + ', ' + (data.businessName || '') : 'Signing for myself';
  $('cAuthWrap').hidden = !(data.entity && data.entity !== 'Individual');
  $('cLocalWrap').hidden = !data.country || data.country === 'India';
  checkScroll();
}
function checkScroll() {
  const b = $('mouBox');
  if (!S.readMou && b.scrollTop + b.clientHeight >= b.scrollHeight - 30) {
    S.readMou = true; $('scrollHint').textContent = '✓ You have read the MOU';
    ['cAdult', 'cTruth', 'cAuthority', 'cLocalLaw', 'cMou', 'cPrivacy', 'cMarketing', 'signature'].forEach((id) => { $(id).disabled = false; });
  }
}
function signState() {
  const d = readForm(), ok = signatureMatches(d.signature, d.fullName);
  $('sigPreview').textContent = d.signature;
  $('sigMatch').className = 'ob-msg ' + (d.signature ? (ok ? 'ok' : 'bad') : '');
  $('sigMatch').textContent = d.signature ? (ok ? '✓ Signature matches your name' : 'Type your name exactly as in step 1: ' + d.fullName) : '';
  const authOk = ($('cAuthWrap').hidden || $('cAuthority').checked) && ($('cLocalWrap').hidden || $('cLocalLaw').checked);
  $('submit').disabled = !(S.readMou && ok && authOk && $('cAdult').checked && $('cTruth').checked && $('cMou').checked && $('cPrivacy').checked);
}

function pickRole(id) {
  const R = ROLES[id];
  if (!R) return;
  if (R.external) { location.href = R.external + (location.search || ''); return; }
  S.role = id; S.readMou = false;
  history.replaceState(null, '', '?' + new URLSearchParams({ ...Object.fromEntries(q), role: id }).toString());
  $('roleKicker').textContent = R.icon + ' ' + R.label; $('roleBlurb').textContent = R.blurb;
  $('f0').innerHTML = [...COMMON.identity, ...COMMON.business].map(fieldHtml).join('');
  $('f1').innerHTML = R.fields.map(fieldHtml).join('');
  $('payoutWrap').hidden = !R.earns; $('f2').innerHTML = R.earns ? COMMON.payout.map(fieldHtml).join('') : '';
  $('payoutHint').textContent = R.earns ? 'Optional now — you can add it later from your status page. UPI is fastest. Details stay private and are confirmed before the first payout.' + (R.capped ? ' Payouts under this programme are capped at ' + rs(EARNINGS_CAP_INR) + ' per month for now.' : '') : '';
  $('docsWrap').hidden = !(R.docs || []).length;
  $('docList').innerHTML = (R.docs || []).map((d) => '<li>' + esc(d.label) + (d.req ? ' — <b>required</b>' + (R.regulated ? ' for the Verified badge' : '') : ' — optional') + '</li>').join('');
  const cfgRole = S.cfg && S.cfg.roles && S.cfg.roles.find((r) => r.id === id);
  S.plans = cfgRole ? cfgRole.plans : plansFor(id);
  renderPlans();
  /* Photos and videos for roles that show work (rw-media.js); keys go with the application. */
  const M = MEDIA[id];
  $('mediaBox').innerHTML = '';
  if (M && window.RWMedia) window.RWMedia.mount($('mediaBox'), { role: id, label: M.label, help: M.help, photos: M.photos, videos: M.videos, token: () => (currentUser() ? currentUser().getIdToken() : Promise.reject(new Error('Sign in first (step 1).'))) });
  if (window.RWContribute) window.RWContribute.mount($('contribBox'), { from: id });
  if (window.RWHuman) window.RWHuman.mount($('humanBox'));
  $('fld_entity').value = 'Individual'; $('fld_lang').value = 'English'; $('fld_country').value = 'India';
  try { fillForm(JSON.parse(localStorage.getItem(draftKey()) || '{}')); } catch (_) { /* no draft */ }
  fillForm({ fullName: q.get('n') || q.get('name'), whatsapp: q.get('p') || q.get('phone'), town: q.get('town') || q.get('city'), businessName: q.get('biz'), primaryHandle: q.get('handle'), portfolio: q.get('handle'), email: q.get('e') });
  if (q.get('state') && ROLES[id]) $('fld_state').value = q.get('state');
  if (q.get('country')) $('fld_country').value = q.get('country');
  $('fld_country').addEventListener('change', () => { if ($('fld_country').value !== 'India') $('fld_state').value = 'Outside India'; });
  applyUser(currentUser());
  $('pickRole').hidden = true; $('hero').hidden = true; $('obForm').hidden = false; $('done').hidden = true;
  show(0);
}

function applyUser(u) {
  $('authBox').hidden = !!u; $('signedAs').hidden = !u;
  if (!u || !S.role) return;
  $('signedAs').innerHTML = 'Signed in as <b>' + esc(u.email || u.phoneNumber || '') + '</b>' + (u.emailVerified ? ' ✓' : ' — we sent a verification link to this email') + ' · <a href="#" id="switchAcct">use another account</a>';
  $('switchAcct').onclick = async (e) => { e.preventDefault(); await initAuth().signOut(); };
  const em = $('fld_email'); if (em && u.email) { em.value = u.email; em.readOnly = true; }
  const nm = $('fld_fullName'); if (nm && !nm.value && u.displayName) nm.value = u.displayName;
}

async function submit(e) {
  e.preventDefault();
  if (!currentUser()) { show(0); tell('Please sign in first (step 1).', true); return; }
  const data = readForm(), v = validate(S.role, data);
  if (!v.ok) { tell('Please fix these:', true, v.errors); return; }
  if (window.RWMedia && window.RWMedia.busy()) { tell('Your photos or videos are still uploading. Send again in a moment.', true); return; }
  const cm = window.RWContribute ? window.RWContribute.problem() : ''; if (cm) { tell(cm, true); return; }
  $('submit').disabled = true; tell('Quick security check…', false);
  try { data.captchaPass = window.RWHuman ? await window.RWHuman.pass() : ''; } catch (err) { $('submit').disabled = false; tell(err.message, true); return; }
  tell('Signing your MOU securely…', false);
  const r = await api('onboard/submit', { method: 'POST', body: { role: S.role, plan: data.plan, form: data }, fresh: true });
  if (!r.ok) { $('submit').disabled = false; tell(r.data.message || 'Could not save. Please try again — your answers are kept on this device.', true, r.data.errors); return; }
  try { localStorage.removeItem(draftKey()); } catch (_) { /* ignore */ }
  const d = r.data;
  if (d.payment && d.payment.payment_session_id) { tell('MOU signed. Taking you to secure payment…', false); try { await cashfreeCheckout(d.payment.payment_session_id, d.payment.environment); return; } catch (err) { /* fall through to done; pay from status page */ } }
  done(d);
}

const STAGE_DONE = {
  live: 'You are live on RoamWise now. Matches and enquiries reach you automatically.',
  live_unverified: 'You are listed on RoamWise as "New". Upload the documents below and the Verified badge follows after a one-time check.',
  verify_email: 'Almost done: open the verification link we emailed you. You go live automatically once your email is verified.',
  review: 'Your MOU is signed. A team member is giving your application a quick look — you do not need to do anything.',
  needs_docs: 'Your MOU is signed. Upload the required documents below to be listed.',
};
function done(d) {
  $('obForm').hidden = true; $('done').hidden = false;
  $('doneText').textContent = STAGE_DONE[d.stage] || 'Your MOU is signed.';
  $('doneMou').href = d.mou.url;
  $('doneKv').innerHTML = '<dt>MOU number</dt><dd>' + esc(d.mou.id) + '</dd><dt>Signed</dt><dd>' + esc(new Date(d.mou.signedAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata' })) + ' IST</dd><dt>Fingerprint</dt><dd style="word-break:break-all;font-size:12px">' + esc(d.mou.hash) + '</dd>' + (d.payment && d.payment.error ? '<dt>Payment</dt><dd>' + esc(d.payment.message) + '</dd>' : '') + ((d.warnings || []).length ? '<dt>Note</dt><dd>' + d.warnings.map(esc).join('<br>') + '</dd>' : '');
  const docs = ROLES[S.role].docs || [];
  $('doneDocs').innerHTML = docs.length ? '<h3>Upload your documents</h3>' + docs.map((x) => '<label class="ob-f" style="margin:8px 0">' + esc(x.label) + (x.req ? ' <span class="req">*</span>' : '') + '<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" data-doc="' + esc(x.k) + '"><em data-docmsg="' + esc(x.k) + '"></em></label>').join('') : '';
  $('doneDocs').querySelectorAll('input[type=file]').forEach((inp) => inp.addEventListener('change', () => upload(inp)));
  if (window.RWContribute && window.RWContribute.amount()) { const u = currentUser(); $('doneDocs').insertAdjacentHTML('beforebegin', '<div class="rwc" style="margin:12px 0"><p>Thank you for offering a voluntary contribution.</p>' + window.RWContribute.button({ name: (document.getElementById('fld_fullName') || {}).value, email: u && u.email, phone: (document.getElementById('fld_whatsapp') || {}).value }) + '</div>'); }
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
async function upload(inp, role) {
  const f = inp.files && inp.files[0], k = inp.dataset.doc, m = document.querySelector('[data-docmsg="' + k + '"]');
  if (!f) return;
  if (f.size > 4 * 1024 * 1024) { m.textContent = 'Larger than 4 MB — please choose a smaller photo or PDF.'; return; }
  m.textContent = 'Uploading…';
  const fd = new FormData(); fd.append('doc', k); fd.append('file', f);
  const r = await api('onboard/docs?role=' + encodeURIComponent(role || S.role), { method: 'POST', form: fd });
  m.textContent = r.ok ? '✓ Received' + (r.data.badge === 'pending' ? ' — all required documents are in; the badge follows after a quick check.' : '') : (r.data.message || 'Upload failed. Try again.');
}

async function init() {
  try { initAuth(); } catch (e) { tell(e.message, true); }
  const r = await api('onboard/config'); if (r.ok) S.cfg = r.data;
  const groups = {};
  Object.keys(ROLES).forEach((id) => { (groups[ROLES[id].group] = groups[ROLES[id].group] || []).push(id); });
  $('roleGrid').innerHTML = Object.keys(groups).map((g) => '<div class="ob-group">' + esc(g) + '</div><div class="ob-grid">' + groups[g].map((id) => '<button type="button" class="ob-role" data-role="' + id + '"><i>' + ROLES[id].icon + '</i><b>' + esc(ROLES[id].label) + '</b><small>' + esc(ROLES[id].blurb) + '</small></button>').join('') + '</div>').join('');
  $('roleGrid').addEventListener('click', (e) => { const b = e.target.closest('[data-role]'); if (b) pickRole(b.dataset.role); });
  $('changeRole').onclick = () => { $('obForm').hidden = true; $('pickRole').hidden = false; $('hero').hidden = false; };
  $('joinAnother').onclick = () => { $('done').hidden = true; $('pickRole').hidden = false; $('hero').hidden = false; window.scrollTo({ top: 0 }); };
  $('next').onclick = () => { const errs = stepErrors(S.step); if (S.step === 0 && !currentUser()) errs.unshift('Sign in with Google or email first.'); if (errs.length) { tell('Please check:', true, errs); return; } saveDraft(); show(S.step + 1); };
  $('back').onclick = () => show(S.step - 1);
  $('obForm').addEventListener('input', () => { saveDraft(); if (S.step === 3) signState(); });
  $('obForm').addEventListener('change', () => { if (S.step === 3) signState(); });
  $('mouBox').addEventListener('scroll', checkScroll);
  $('obForm').addEventListener('submit', submit);
  const busy = async (fn) => { try { tell('Please wait…', false); await fn(); tell('', false); } catch (err) { tell(err.message, true); } };
  $('googleBtn').onclick = () => busy(googleSignIn);
  $('createBtn').onclick = () => busy(() => emailSignIn($('authEmail').value.trim(), $('authPass').value, true));
  $('loginBtn').onclick = () => busy(() => emailSignIn($('authEmail').value.trim(), $('authPass').value, false));
  $('forgotBtn').onclick = () => busy(async () => { await resetPassword($('authEmail').value.trim()); tell('Password reset link sent. Check your inbox.', false); });
  onUser(applyUser);
  if (window.RWContribute) window.RWContribute.returned($('hero'));
  if (q.get('role')) pickRole(q.get('role'));
}
init();
