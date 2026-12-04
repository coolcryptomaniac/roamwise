/* ============================================================================
   worker/handlers/onboard.js — self-onboarding for every partner role
   ============================================================================
   GET  /onboard/config            public: roles, fields, live plans
   POST /onboard/submit            signed-in: validate, sign MOU (server clock), store evidence,
                                   payee details, CRM copy, automatic decision, welcome email,
                                   and a Cashfree checkout if a paid plan was chosen
   GET  /onboard/status            signed-in: every application of this account
   POST /onboard/recheck           signed-in: re-run the automatic decision (after email verify, etc.)
   POST /onboard/payout            signed-in: add / change payout details
   POST /onboard/docs              signed-in: upload one document (photo / PDF, max 4 MB) to private R2
   POST /onboard/withdraw          signed-in: leave; refunds an eligible plan automatically
   GET  /onboard/mou?id&k          the executed MOU (HMAC link from the email)
   GET  /onboard/directory?role    public projection of live partners (no contact data)

   Nothing here trusts the browser: role rules, prices, the signing time, the
   MOU text and its hash are all computed here from onboard/*.mjs.
   Payments + refunds: worker/handlers/onboard-pay.js. Admin queue: onboard-admin.js.
   ========================================================================= */
import { passOk } from './captcha.js';
import { json } from '../lib/http.js';
import { overLimit, clientIp } from '../lib/rate-limit.js';
import { ROLES, ROLE_IDS, ONBOARD_VERSION, mouVersion } from '../../onboard/roles.mjs';
import { validate, fieldsFor, plansFor, priceFor, decide, appId as makeAppId, mouNumber, slugify, publicProjection, RE, DOCS_DEADLINE_DAYS, clip } from '../../onboard/core.mjs';
import { buildMou, mouPlainText, mouHtml } from '../../onboard/mou.mjs';
import { realDeps, bearerUser, sha256, randomId, mouLink, mouKeyOk, safeMail, FOUNDER } from '../lib/onboard-store.js';
import { welcomeMail, stageMail, founderAlert } from '../lib/onboard-mail.js';
import { createPlanOrder, refundOrder } from './onboard-pay.js';
import { eraseAfterIso } from '../../onboard/retention.mjs';
import { aiTriage, aiDocCheck, aiAsk } from '../lib/onboard-ai.js';

const PAYOUT_KEYS = ['payoutUpi', 'payoutName', 'payoutAccount', 'payoutIfsc', 'pan'];   // KV only, never Firestore
const DOC_TYPES = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
const MAX_DOC = 4 * 1024 * 1024;
const DAY = 86400000;

async function config(deps) { try { return (await deps.get('config/onboarding')) || {}; } catch (_) { return {}; } }
const err = (code, message, status = 400, extra = {}) => json({ error: code, message, ...extra }, status);
async function readJson(request, max = 20000) {
  const t = await request.text(); if (t.length > max) throw new Error('too_large');
  return JSON.parse(t || '{}');
}

/* What the applicant (and only they) may see about their application. */
export function ownerView(app, orders = []) {
  if (!app) return null;
  const R = ROLES[app.role] || {};
  return { appId: app.appId, role: app.role, roleLabel: R.label, stage: app.stage, badge: app.badge || 'none', reasons: app.reasons || [], missingDocs: app.missingDocs || [],
    docs: Object.keys(app.docs || {}).map((k) => ({ k, at: app.docs[k].at, type: app.docs[k].type })), requiredDocs: (R.docs || []).map((d) => ({ k: d.k, label: d.label, req: !!d.req })),
    plan: app.plan || null, pendingOrder: app.pendingOrder || null, payoutReady: !!app.payoutReady, payoutHint: app.payoutHint || '', earns: !!R.earns,
    mou: app.mou ? { id: app.mou.id, version: app.mou.version, signedAt: app.mou.signedAt, hash: app.mou.hash, current: app.mou.version === mouVersion(app.role) } : null,
    signedAt: app.signedAt, slug: app.slug, record: app.record, compliance: app.compliance || null, orders: orders.map((o) => ({ id: o.id, label: o.label, amountPaise: o.amountPaise, status: o.status, paidAt: o.paidAt || '', refundedPaise: (o.refunds || []).reduce((t, r) => t + (r.paise || 0), 0) })) };
}

/* Payout details go to KV only (same record the payout engine reads), never to Firestore. */
export async function storePayee(deps, slug, rec, app) {
  const vpa = rec.payoutUpi || '', acct = vpa ? '' : rec.payoutAccount || '', ifsc = vpa ? '' : rec.payoutIfsc || '';
  if (!vpa && !acct) return { stored: false };
  /* Domestic India payouts go where the payout engine reads them (payee:). Anything held by country law
     (cross-border, restricted country) goes to payeehold:, which no automatic payout ever reads. */
  const auto = !rec.compliance || rec.compliance.money === 'auto', key = (auto ? 'payee:' : 'payeehold:') + slug;
  const old = await deps.kvGet(key);
  const changed = !!old && (old.vpa !== vpa || old.account !== acct);
  await deps.kvPut(key, { name: clip(rec.payoutName, 100), vpa, account: acct, ifsc, gstin: rec.gstin || '', pan: rec.pan || '', country: rec.countryCode || 'IN', crossBorder: !auto, state: '', email: rec.email, phone: rec.whatsapp,
    verified: changed ? false : !!(old && old.verified), submittedAt: new Date(deps.now()).toISOString(), viaOnboarding: app.appId });
  return { stored: true, changed, held: !auto, hint: (vpa ? vpa.replace(/^(.{2}).*(@.*)$/, '$1•••$2') : 'A/c ••••' + acct.slice(-4)) + (auto ? '' : ' (international bank transfer)') };
}

function stripPayout(rec) { const r = { ...rec }; PAYOUT_KEYS.forEach((k) => delete r[k]); return r; }

async function duplicateFlags(deps, uid, rec) {
  const out = { duplicatePhoneOtherUid: false, duplicateHandleOtherUid: false }, others = [];
  const mine = (a) => a.uid !== uid && a.stage !== 'withdrawn';
  try { const o = (await deps.query('onboarding', 'phone', rec.whatsapp, 10)).filter(mine); out.duplicatePhoneOtherUid = o.length > 0; others.push(...o); } catch (_) { /* fail open: not a security boundary */ }
  const handle = String(rec.primaryHandle || rec.portfolio || '').toLowerCase().replace(/\/+$/, '');
  if (handle) { try { const o = (await deps.query('onboarding', 'handle', handle, 10)).filter(mine); out.duplicateHandleOtherUid = o.length > 0; others.push(...o); } catch (_) { /* as above */ } }
  return { ...out, handle, others: others.slice(0, 5) };
}

/* Re-run the automatic decision for an application and persist the result. Returns the new app. */
export async function applyDecision(deps, app, ctx) {
  const nowMs = deps.now();
  const deadline = nowMs - Date.parse(app.signedAt || nowMs) > DOCS_DEADLINE_DAYS * DAY;
  const d = decide(app.role, { ...app.record, payoutName: app.payoutName || '', payoutReady: !!app.payoutReady }, { ...ctx, docs: app.docs || {}, docsDeadlinePassed: deadline, suspended: app.stage === 'paused' });
  let stage = d.stage;
  if (app.stage === 'paused' || app.stage === 'withdrawn' || app.stage === 'rejected') stage = app.stage;            // only a person or the partner can undo these
  if (app.approvedOverride && stage === 'review') stage = ROLES[app.role].regulated ? 'live_unverified' : 'live';   // founder approved once; same flags do not re-block
  const badge = app.badge === 'verified' ? 'verified' : (ROLES[app.role].regulated && !(d.missing || []).length) ? 'pending' : app.badge || 'none';
  const listedRole = /^live/.test(stage) && ROLES[app.role].publicListing ? app.role : '';
  const patch = { stage, reasons: d.reasons, missingDocs: d.missing || [], badge, listedRole, emailVerified: !!ctx.emailVerified, updatedAt: new Date(nowMs).toISOString() };
  await deps.patch('onboarding/' + app.appId, patch);
  return { ...app, ...patch, previousStage: app.stage };
}

export async function handleOnboard(request, env, path, deps, cacheImpl) {
  deps = deps || realDeps(env);
  const url = new URL(request.url);

  if (path === 'onboard/config' && request.method === 'GET') {
    const cfg = deps.configured() ? await config(deps) : {};
    const roles = ROLE_IDS.map((id) => { const R = ROLES[id]; return { id, label: R.label, icon: R.icon, group: R.group, blurb: R.blurb, external: R.external || '', earns: !!R.earns, regulated: !!R.regulated,
      fields: fieldsFor(id), docs: R.docs || [], plans: plansFor(id, cfg).map((p) => ({ id: p.id, label: p.label, inr: p.inr, days: p.days, benefits: p.benefits })), mouVersion: R.external ? '' : mouVersion(id) }; });
    return json({ version: ONBOARD_VERSION, open: deps.configured() && cfg.paused !== true, roles });
  }

  if (path === 'onboard/mou' && request.method === 'GET') {
    const id = String(url.searchParams.get('id') || '').replace(/[^A-Z0-9-]/gi, '').slice(0, 40);
    if (!id || !(await mouKeyOk(env, id, url.searchParams.get('k')))) return new Response('This MOU link is not valid. Open your RoamWise status page to download it again.', { status: 403 });
    const obj = await deps.r2Get('onboarding/mou/' + id + '.html');
    if (!obj) return new Response('MOU not found.', { status: 404 });
    return new Response(obj.body, { headers: { 'content-type': 'text/html;charset=utf-8', 'content-security-policy': "default-src 'none'; img-src https:; style-src 'unsafe-inline'", 'cache-control': 'private, max-age=300', 'content-disposition': 'inline; filename="' + id + '.html"' } });
  }

  if (path === 'onboard/directory' && request.method === 'GET') {
    const role = String(url.searchParams.get('role') || '');
    if (!ROLES[role] || ROLES[role].external || !ROLES[role].publicListing) return err('unknown_role', 'Unknown role.', 404);
    const key = 'onb:dir:' + role, hit = await deps.kvGet(key);
    if (hit && deps.now() - hit.at < 600000) return json(hit.body);
    let rows = [];
    try { rows = [...await deps.query('onboarding', 'listedRole', role, 300)]; } catch (_) { return err('unavailable', 'Directory unavailable.', 503); }
    const body = { role, partners: rows.filter((a) => a.stage === 'live' || a.stage === 'live_unverified').map(publicProjection) };
    await deps.kvPut(key, { at: deps.now(), body });
    return json(body);
  }

  if (!deps.configured()) return err('not_configured', 'Self-onboarding is not switched on yet. Email support@roamwise.co.in and we will help.', 501);
  const user = await bearerUser(request, deps);
  if (!user) return err('unauthorized', 'Please sign in again.', 401);
  if (await overLimit('onb-u', user.uid, 40, 3600, cacheImpl) || await overLimit('onb-ip', clientIp(request), 120, 3600, cacheImpl)) return err('slow_down', 'Too many attempts. Please wait a few minutes.', 429);

  if (path === 'onboard/status' && request.method === 'GET') {
    /* Scales to any number of users: point reads keyed by uid only. meIndex/{uid} lists this person's roles,
       so a visit costs 1 + (roles) reads instead of one read per possible role. */
    let idx = null; try { idx = await deps.get('meIndex/' + user.uid); } catch (_) { /* fall back */ }
    const roleList = idx && Array.isArray(idx.roles) ? idx.roles.filter((r) => ROLES[r] && !ROLES[r].external) : ROLE_IDS.filter((r) => !ROLES[r].external);
    const apps = (await Promise.all(roleList.map((r) => deps.get('onboarding/' + makeAppId(user.uid, r)).catch(() => null)))).filter((a) => a && a.stage !== 'erased');
    let orders = []; try { orders = await deps.query('onboardingOrders', 'uid', user.uid, 50); } catch (_) { /* shown without orders */ }
    const views = await Promise.all(apps.map(async (a) => ({ ...ownerView(a, orders.filter((o) => o.appId === a.appId)), mouUrl: a.mou ? await mouLink(env, a.mou.id) : '' })));
    return json({ email: user.email, emailVerified: user.emailVerified, applications: views });
  }

  if (path === 'onboard/ask' && request.method === 'POST') {
    let b = {}; try { b = await readJson(request, 4000); } catch (_) { return err('bad_request', 'Could not read your question.'); }
    const q = clip(b.question, 600);
    if (q.length < 3) return err('empty', 'Type your question.');
    if (await overLimit('onb-ask', user.uid, 15, 86400, cacheImpl)) return json({ answer: 'You have asked a lot today — please email support@roamwise.co.in and we will reply.', escalate: false });
    const role = ROLES[b.role] && !ROLES[b.role].external ? b.role : '';
    const app = role ? await deps.get('onboarding/' + makeAppId(user.uid, role)) : null;
    const a = await aiAsk(env, deps, app, q);
    if (a.escalate) await safeMail(deps, 'support@roamwise.co.in', { subject: 'Partner question needs a person: ' + (user.email || user.uid), text: 'From: ' + user.email + (app ? ' (' + app.role + ', ' + app.stage + ', ' + app.appId + ')' : '') + '\n\nQuestion: ' + q + '\n\nAI reply shown: ' + a.answer });
    return json(a);
  }

  let body = {};
  if (path !== 'onboard/docs') { try { body = await readJson(request, 20000); } catch (_) { return err('bad_request', 'Could not read the form. Please try again.'); } }
  const role = String((body && body.role) || url.searchParams.get('role') || '');
  if (!ROLES[role] || ROLES[role].external) return err('unknown_role', 'Choose what you are joining as.');
  const id = makeAppId(user.uid, role);

  if (path === 'onboard/submit' && request.method === 'POST') return submit(env, deps, user, role, id, body, request);

  const app = await deps.get('onboarding/' + id);
  if (!app) return err('no_application', 'We could not find your application. Please fill in the form first.', 404);

  if (path === 'onboard/recheck' && request.method === 'POST') {
    const next = await applyDecision(deps, app, { emailVerified: user.emailVerified });
    if (next.stage !== next.previousStage && /^live/.test(next.stage)) await safeMail(deps, app.record.email, stageMail({ name: app.record.fullName, stage: next.stage, roleLabel: ROLES[role].label }));
    return json({ ok: true, stage: next.stage, reasons: next.reasons, missingDocs: next.missingDocs });
  }

  if (path === 'onboard/payout' && request.method === 'POST') {
    const v = validate(role, { ...app.record, ...pick(body, PAYOUT_KEYS), consents: { adult: true, truth: true, mou: true, privacy: true, authority: true, localLaw: true }, signature: app.record.fullName });
    const payoutErrs = v.errors.filter((e) => /UPI|account|IFSC|holder/i.test(e));
    if (payoutErrs.length || !v.record.payoutReady) return err('invalid_payout', payoutErrs.join(' ') || 'Enter a UPI ID, or a bank account with IFSC.', 422);
    const res = await storePayee(deps, app.slug, v.record, app);
    await deps.patch('onboarding/' + id, { payoutReady: true, payoutHint: res.hint, updatedAt: new Date(deps.now()).toISOString() });
    if (res.changed) await safeMail(deps, FOUNDER, { subject: 'CHANGED payout details: ' + app.record.fullName, text: 'Payout details for ' + app.slug + ' (' + role + ') changed. They stay unverified until you confirm by calling a number you already have.' });
    return json({ ok: true, payoutHint: res.hint });
  }

  if (path === 'onboard/docs' && request.method === 'POST') return uploadDoc(env, deps, request, app, role, user);

  if (path === 'onboard/withdraw' && request.method === 'POST') {
    if (body.confirm !== true) return err('confirm', 'Please confirm that you want to leave.');
    const at = new Date(deps.now()).toISOString();
    await deps.patch('onboarding/' + id, { stage: 'withdrawn', listedRole: '', withdrawnAt: at, withdrawReason: clip(body.reason, 300), updatedAt: at, deletionRequested: body.deleteData === true, eraseAfter: body.deleteData === true ? eraseAfterIso(at) : '' });
    let refunds = [];
    try { const orders = (await deps.query('onboardingOrders', 'appId', id, 20)).filter((o) => o.status === 'paid'); for (const o of orders) refunds.push(await refundOrder(env, deps, o, 'withdrawn')); } catch (_) { /* reported in the queue */ }
    await safeMail(deps, app.record.email, stageMail({ name: app.record.fullName, stage: 'withdrawn', roleLabel: ROLES[role].label }));
    return json({ ok: true, stage: 'withdrawn', refunds: refunds.map((r) => r.action) });
  }
  return err('not_found', 'Unknown onboarding action.', 404);
}

const pick = (o, keys) => keys.reduce((a, k) => { if (o && o[k] != null) a[k] = o[k]; return a; }, {});

async function submit(env, deps, user, role, id, body, request) {
  const cfg = await config(deps);
  if (cfg.paused === true) return err('paused', 'New sign-ups are paused for a short while. Please try again tomorrow.', 503);
  const form = { ...(body.form || {}), plan: body.plan, consents: (body.form || {}).consents, signature: (body.form || {}).signature };
  /* Uploaded photos/videos must be this person's own (key = onboard-media/<uid>/<role>/…). */
  form.media = (Array.isArray(form.media) ? form.media : []).map(String).filter((k) => k.split('/')[1] === user.uid);
  /* Quiet human check (captcha.js) whenever the Worker has a secret to sign passes with. */
  if ((env.CAPTCHA_SECRET || env.WALLET_LINK_SECRET) && env.CAPTCHA_REQUIRED !== 'false' && !(await passOk(env, form.captchaPass))) return err('human', 'The quick security check expired. Press "Sign MOU and join" again.', 403);
  delete form.captchaPass;
  if (user.email) form.email = user.email;                                                   // the signed MOU goes to the inbox that signed in
  const v = validate(role, form, { blockDomains: cfg.blockDomains || [] });
  if (!v.ok) return err('invalid', v.errors.join(' '), 422, { errors: v.errors });
  const rec = v.record, plan = priceFor(role, rec.plan, cfg);
  if (!plan) return err('invalid_plan', 'That plan is not available. Please choose another.', 422);

  const nowMs = deps.now(), at = new Date(nowMs).toISOString();
  const old = await deps.get('onboarding/' + id);
  const dup = await duplicateFlags(deps, user.uid, rec);
  const slug = old && old.slug ? old.slug : slugify(rec.businessName || rec.fullName) + '-' + id.slice(0, 5).toLowerCase();

  /* Sign (or keep) the MOU. Re-signing happens only for a new MOU version or after leaving. */
  const resign = !old || !old.mou || old.stage === 'withdrawn' || old.stage === 'erased' || old.mou.version !== mouVersion(role);
  let mou = old && old.mou;
  if (resign) {
    const mouId = mouNumber(role, nowMs, randomId(6));
    const doc = buildMou(role, rec, { mouId, signedAtIso: at, signerName: rec.signature, planLabel: plan.label, planInr: plan.inr });
    const hash = await sha256(mouPlainText(doc));
    const mouFile = mouHtml(doc, { hash });
    const stored = await deps.r2Put('onboarding/mou/' + mouId + '.html', mouFile, 'text/html;charset=utf-8');
    /* Second copy in the founder's private Google Drive vault (needs VAULT_DRIVE_FOLDER_ID; never blocks a signing). */
    let drive = null; try { drive = deps.driveUpload ? await deps.driveUpload({ mouId, role, signedAt: at, hash }, mouFile) : null; } catch (_) { drive = null; }
    mou = { id: mouId, version: doc.version, hash, signedAt: at, signerName: rec.signature, stored, driveFileId: drive ? drive.id : '', ip: clientIp(request), ua: clip(request.headers.get('user-agent'), 200), email: user.email, emailVerified: user.emailVerified };
  }
  const payee = ROLES[role].earns ? await storePayee(deps, slug, rec, { appId: id }) : { stored: false };
  const app = {
    uid: user.uid, appId: id, role, slug, country: rec.countryCode || 'IN', compliance: rec.compliance || null, phone: rec.whatsapp, email: rec.email, handle: dup.handle, record: stripPayout(rec),
    mou, mouHistory: resign && old && old.mou ? [...(old.mouHistory || []), old.mou].slice(-5) : (old && old.mouHistory) || [],
    plan: old && old.plan && old.plan.inr > 0 ? old.plan : { id: 'free', label: 'Free', inr: 0, days: 0, chosen: plan.id },   // a paid plan starts only when Cashfree confirms payment
    payoutName: clip(rec.payoutName, 100) || (old && old.payoutName) || '', payoutReady: payee.stored || !!(old && old.payoutReady), payoutHint: payee.hint || (old && old.payoutHint) || '', docs: (old && old.docs) || {},
    signedAt: resign ? at : old.signedAt, createdAt: (old && old.createdAt) || at, updatedAt: at, remindersSent: resign ? {} : (old && old.remindersSent) || {},
    listedRole: ROLES[role].publicListing ? role : '', ref: rec.ref, src: rec.src, warnings: v.warnings, stage: old && old.stage === 'withdrawn' ? 'new' : (old && old.stage) || 'new', badge: (old && old.badge) || 'none', approvedOverride: !!(old && old.approvedOverride),
  };
  if (old) await deps.patch('onboarding/' + id, app); else await deps.create('onboarding', id, app);
  try { const idx = (await deps.get('meIndex/' + user.uid)) || {}; const roles = [...new Set([...(idx.roles || []), role])]; if (idx.roles) await deps.patch('meIndex/' + user.uid, { roles, updatedAt: at }); else await deps.create('meIndex', user.uid, { roles, updatedAt: at }); } catch (_) { /* status falls back to scanning roles */ }
  let decided = await applyDecision(deps, app, { emailVerified: user.emailVerified, duplicatePhoneOtherUid: dup.duplicatePhoneOtherUid, duplicateHandleOtherUid: dup.duplicateHandleOtherUid });
  /* AI second look at flagged applications: clear low-risk cases are approved with no human. */
  let ai = null;
  if (decided.stage === 'review') {
    ai = await aiTriage(env, deps, { ...app, ...decided }, { others: dup.others });
    await deps.patch('onboarding/' + id, { ai });
    if (ai.action === 'approve') { await deps.patch('onboarding/' + id, { approvedOverride: true }); decided = await applyDecision(deps, { ...app, ...decided, stage: 'new', approvedOverride: true }, { emailVerified: user.emailVerified }); }
  }

  /* A copy in the existing CRM / People Hub so matching, outreach and the roster see the partner at once. */
  try { await deps.create('crm', 'onb_' + id, { seg: role, src: rec.src || 'onboarding', name: rec.fullName, email: rec.email, phone: rec.whatsapp, handle: dup.handle, consent: true, marketingConsent: rec.consents.marketing, source: 'onboarding hub', stage: 'new', tier: 'applied', refSales: 0, refRevenue: 0, code: '', town: rec.town, state: rec.state, note: clip(ROLES[role].label + ' · MOU ' + mou.id + ' · ' + rec.town, 1200), onboardingId: id, createdAt: at }); } catch (_) { /* CRM copy is best-effort */ }

  let payment = null;
  if (plan.inr > 0 && !(app.plan && app.plan.inr > 0 && app.plan.id === plan.id)) {
    payment = await createPlanOrder(env, deps, { ...app, ...decided }, plan, user);
    if (payment.error) payment = { error: payment.error, message: payment.message };
  }
  const mouUrl = await mouLink(env, mou.id);
  if (resign) await safeMail(deps, rec.email, welcomeMail({ name: rec.fullName, roleLabel: ROLES[role].label, mouId: mou.id, mouUrl, stage: decided.stage, missing: decided.missingDocs, planLabel: plan.label, payoutReady: app.payoutReady, earns: ROLES[role].earns, payment: payment && payment.payment_session_id ? { paise: plan.paise, label: plan.label } : null }));
  if (decided.stage === 'review' || payee.changed) await safeMail(deps, FOUNDER, founderAlert({ kind: payee.changed ? 'payout details changed' : 'application review', name: rec.fullName, roleLabel: ROLES[role].label, appId: id, reasons: [...decided.reasons, ...(ai && ai.summary ? ['AI: ' + ai.summary] : [])] }));
  return json({ ok: true, appId: id, stage: decided.stage, reasons: decided.reasons, missingDocs: decided.missingDocs, warnings: v.warnings, mou: { id: mou.id, signedAt: mou.signedAt, hash: mou.hash, url: mouUrl, new: resign }, payment });
}

async function uploadDoc(env, deps, request, app, role, user) {
  const R = ROLES[role];
  let fd; try { fd = await request.formData(); } catch (_) { return err('bad_upload', 'Could not read the file. Please try again.'); }
  const k = String(fd.get('doc') || ''), file = fd.get('file');
  if (!(R.docs || []).find((d) => d.k === k)) return err('unknown_doc', 'Unknown document type.');
  if (!file || typeof file.arrayBuffer !== 'function') return err('no_file', 'Choose a photo or PDF.');
  if (file.size > MAX_DOC) return err('too_large', 'The file is larger than 4 MB. Please upload a smaller photo or PDF.', 413);
  const buf = new Uint8Array(await file.arrayBuffer());
  const type = sniff(buf);
  if (!type) return err('bad_type', 'Upload a JPG, PNG, WebP photo or a PDF.', 415);
  const nowMs = deps.now(), key = 'onboarding/docs/' + app.appId + '/' + k + '-' + nowMs + '.' + DOC_TYPES[type];
  if (!(await deps.r2Put(key, buf, type))) return err('storage_unavailable', 'Uploads are unavailable right now. Please try again later.', 503);
  const label = ((R.docs || []).find((d) => d.k === k) || {}).label || k;
  const check = await aiDocCheck(env, deps, { bytes: buf, type, docLabel: label, fullName: app.record.fullName, businessName: app.record.businessName });
  const docs = { ...(app.docs || {}), [k]: { at: new Date(nowMs).toISOString(), key, type, size: buf.length, sha256: await sha256(buf), ai: { verified: check.verified, checked: check.checked, expiry: check.expiry || '', summary: check.summary, at: new Date(nowMs).toISOString() } } };
  await deps.patch('onboarding/' + app.appId, { docs });
  let next = await applyDecision(deps, { ...app, docs }, { emailVerified: user.emailVerified });
  /* Every required document passed the AI check → Verified badge with no human. Otherwise one look from the founder. */
  const required = (R.docs || []).filter((d) => d.req);
  const allAi = required.length > 0 && required.every((d) => docs[d.k] && docs[d.k].ai && docs[d.k].ai.verified);
  if (next.badge === 'pending' && allAi && /^live/.test(next.stage)) {
    await deps.patch('onboarding/' + app.appId, { badge: 'verified', badgeBy: 'ai', verifiedAt: new Date(nowMs).toISOString() });
    next = { ...next, badge: 'verified' };
    await safeMail(deps, app.record.email, stageMail({ name: app.record.fullName, stage: 'verified', roleLabel: R.label }));
  } else if (next.badge === 'pending' && app.badge !== 'pending') {
    await safeMail(deps, FOUNDER, founderAlert({ kind: 'documents to verify', name: app.record.fullName, roleLabel: R.label, appId: app.appId, reasons: Object.keys(docs).map((d) => d + ': ' + ((docs[d].ai && docs[d].ai.summary) || 'uploaded')) }));
  }
  return json({ ok: true, stage: next.stage, badge: next.badge, missingDocs: next.missingDocs, check: { verified: check.verified, summary: check.summary, expired: !!check.expired } });
}

/* Trust the bytes, not the browser's file type. */
export function sniff(b) {
  if (b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46) return 'application/pdf';
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}
export { RE };

/* Daily: AI second look at review cases that have none yet, and document expiry (badge falls back to pending). */
export async function runOnboardingAI(env, deps) {
  deps = deps || realDeps(env);
  if (!deps.configured()) return { skipped: true };
  const out = { triaged: 0, approved: 0, expired: 0 }, nowMs = deps.now(), today = new Date(nowMs).toISOString().slice(0, 10);
  let apps = []; try { apps = await deps.list('onboarding', 2000); } catch (_) { return out; }
  for (const a of apps) {
    if (a.stage === 'erased') continue;
    try {
      if (a.stage === 'review' && !(a.ai && a.ai.at)) {
        const ai = await aiTriage(env, deps, a, {}); out.triaged++;
        await deps.patch('onboarding/' + a.id, { ai });
        if (ai.action === 'approve') { await deps.patch('onboarding/' + a.id, { approvedOverride: true }); await applyDecision(deps, { ...a, appId: a.id, stage: 'new', approvedOverride: true }, { emailVerified: a.emailVerified !== false }); out.approved++; }
      }
      const exp = Object.keys(a.docs || {}).filter((k) => a.docs[k].ai && a.docs[k].ai.expiry && a.docs[k].ai.expiry <= today && a.docs[k].ai.verified);
      if (exp.length && a.badge === 'verified' && a.badgeBy === 'ai') {
        const docs = { ...a.docs }; exp.forEach((k) => { docs[k] = { ...docs[k], ai: { ...docs[k].ai, verified: false, summary: 'Expired on ' + docs[k].ai.expiry } }; });
        await deps.patch('onboarding/' + a.id, { docs, badge: 'pending', badgeBy: '' }); out.expired++;
        await safeMail(deps, a.record.email, { subject: 'RoamWise: a document has expired', text: 'Hi ' + a.record.fullName + ',\n\n' + exp.join(', ') + ' has expired. Upload the renewed one from your status page to keep the Verified badge: https://roamwise.co.in/onboard/status/\n\nMohit Pandey\nFounder, RoamWise Technologies' });
      }
    } catch (_) { /* next */ }
  }
  return out;
}
