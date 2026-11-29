/* ============================================================================
   worker/lib/onboard-ai.js — the AI layer that keeps onboarding founder-free
   ============================================================================
   Runs on Cloudflare Workers AI (the Worker's existing `AI` binding, free daily
   allocation). Three jobs, each with a hard daily cap so automated use stays a
   small share of the free allowance (founder rule: ≤ ~15%):
     triage  — looks at an application the rules flagged for review and approves
               the clear low-risk cases; everything else goes to the founder with a
               one-paragraph AI summary and recommendation.
     doc     — reads an uploaded photo of a document (licence, RC, FSSAI, ID):
               right type? legible? name matches? not expired? → automatic Verified
               badge when all required documents pass; otherwise a person looks.
     ask     — partner help desk on the status page, answering only from RoamWise's
               own rules and the partner's own status; anything else is forwarded.
   Fails CLOSED: no AI, over the cap, an error or low confidence → a person decides,
   exactly as before. AI never rejects anyone and never moves money.
   Switches: ONBOARD_AI=false turns it off. ONBOARD_AI_MODEL / ONBOARD_VISION_MODEL
   pick models. ONBOARD_AI_CAPS='{"triage":60,"doc":40,"ask":150}' sets daily caps.
   ========================================================================= */
import { looseNameMatch } from '../../onboard/core.mjs';
import { ROLES, REFUND_WINDOW_DAYS, EARNINGS_CAP_INR } from '../../onboard/roles.mjs';
import { BLOCKED, COUNTRY_NAMES } from '../../compliance/countries.mjs';

export const AI_APPROVABLE = new Set(['Third-party payout account.', 'This WhatsApp number is already used by another account.', 'This profile link is already claimed by another account.']);
const DEFAULT_CAPS = { triage: 60, doc: 40, ask: 150 };
const TEXT_MODEL = (env) => env.ONBOARD_AI_MODEL || env.WORKERS_AI_MODEL || '@cf/google/gemma-4-26b-a4b-it';
const VISION_MODEL = (env) => env.ONBOARD_VISION_MODEL || '@cf/meta/llama-3.2-11b-vision-instruct';

export const aiEnabled = (env) => !!(env && env.AI && typeof env.AI.run === 'function' && env.ONBOARD_AI !== 'false');

/* Daily cap per job (KV counter; a rare over-count by one is harmless). */
export async function takeBudget(env, deps, kind) {
  let caps = DEFAULT_CAPS; try { if (env.ONBOARD_AI_CAPS) caps = { ...DEFAULT_CAPS, ...JSON.parse(env.ONBOARD_AI_CAPS) }; } catch (_) { /* defaults */ }
  const key = 'onb:ai:' + new Date(deps.now()).toISOString().slice(0, 10) + ':' + kind;
  const used = Number((await deps.kvGet(key)) || 0);
  if (used >= (caps[kind] || 0)) return false;
  await deps.kvPut(key, used + 1);
  return true;
}

export function parseJson(text) {
  const s = String(text || ''), i = s.indexOf('{'), j = s.lastIndexOf('}');
  if (i < 0 || j <= i) return null;
  try { return JSON.parse(s.slice(i, j + 1)); } catch (_) { return null; }
}
const outText = (r) => (r && (r.response || r.result || (r.choices && r.choices[0] && r.choices[0].message && r.choices[0].message.content))) || '';

async function runText(env, system, user, maxTokens = 400) {
  const r = await Promise.race([env.AI.run(TEXT_MODEL(env), { messages: [{ role: 'system', content: system }, { role: 'user', content: user }], max_tokens: maxTokens }), new Promise((_, rej) => setTimeout(() => rej(new Error('ai_timeout')), 20000))]);
  return outText(r);
}

/* ---------------- triage ---------------- */
export async function aiTriage(env, deps, app, context = {}) {
  const reasons = app.reasons || [];
  const base = { action: 'escalate', confidence: 0, summary: '', model: TEXT_MODEL(env), at: new Date(deps.now()).toISOString() };
  if (!aiEnabled(env) || !reasons.length) return { ...base, summary: 'AI not available.' };
  if (!(await takeBudget(env, deps, 'triage'))) return { ...base, summary: 'Daily AI cap reached.' };
  const r = app.record || {};
  const facts = {
    role: (ROLES[app.role] || {}).label, flags: reasons, fullName: r.fullName, businessName: r.businessName || '', payoutAccountName: app.payoutName || '',
    country: COUNTRY_NAMES[r.countryCode] || r.country, town: r.town, signupEmailDomain: String(app.email || '').split('@')[1] || '',
    otherAccounts: (context.others || []).map((o) => ({ name: o.record && o.record.fullName, role: o.role, emailDomain: String(o.email || '').split('@')[1] || '', stage: o.stage })),
  };
  let j = null;
  try {
    j = parseJson(await runText(env,
      'You review partner applications for RoamWise, an Indian travel platform. Decide only from the facts given. Approve only when every flag has an innocent, consistent explanation in the facts, e.g. payout account in the name of the partner\'s own business or a family member sharing the surname, or the "other account" is clearly the same person (same name) signing up again. If anything is unclear, suspicious or missing, escalate. Never invent facts. Reply with JSON only: {"action":"approve"|"escalate","confidence":0-1,"summary":"one or two plain sentences for the founder"}',
      JSON.stringify(facts)));
  } catch (_) { return { ...base, summary: 'AI error; needs a person.' }; }
  if (!j) return { ...base, summary: 'AI gave no clear answer; needs a person.' };
  const allowed = reasons.every((x) => AI_APPROVABLE.has(x));
  const approve = j.action === 'approve' && Number(j.confidence) >= 0.85 && allowed;
  return { ...base, action: approve ? 'approve' : 'escalate', confidence: Math.max(0, Math.min(1, Number(j.confidence) || 0)), summary: String(j.summary || '').slice(0, 400) + (j.action === 'approve' && !allowed ? ' (A flag of this kind always needs a person.)' : '') };
}

/* ---------------- documents ---------------- */
function b64(bytes) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); return btoa(s); }
export async function aiDocCheck(env, deps, { bytes, type, docLabel, fullName, businessName }) {
  const none = (why) => ({ verified: false, checked: false, summary: why });
  if (!aiEnabled(env)) return none('AI not available.');
  if (!/^image\//.test(type)) return none('PDF — a person checks it.');
  if (!(await takeBudget(env, deps, 'doc'))) return none('Daily AI cap reached.');
  const prompt = 'This should be a photo of: ' + docLabel + ' belonging to ' + fullName + (businessName ? ' or ' + businessName : '') + '. Reply with JSON only: {"isRequestedDocument":true|false,"legible":true|false,"nameOnDocument":"","expiryDate":"YYYY-MM-DD or empty","looksEdited":true|false,"confidence":0-1}';
  let j = null;
  const call = () => env.AI.run(VISION_MODEL(env), { messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:' + type + ';base64,' + b64(bytes) } }] }], max_tokens: 200 });
  try {
    let r;
    try { r = await call(); } catch (e) { if (/agree/i.test(String(e && e.message))) { await env.AI.run(VISION_MODEL(env), { prompt: 'agree' }); r = await call(); } else throw e; }
    j = parseJson(outText(r));
  } catch (_) { return none('AI could not read the image; a person checks it.'); }
  if (!j) return none('AI gave no clear answer; a person checks it.');
  const today = new Date(deps.now()).toISOString().slice(0, 10), exp = /^\d{4}-\d{2}-\d{2}$/.test(String(j.expiryDate || '')) ? j.expiryDate : '';
  const nameOk = !!j.nameOnDocument && (looseNameMatch(j.nameOnDocument, fullName) || (businessName && looseNameMatch(j.nameOnDocument, businessName)));
  const verified = j.isRequestedDocument === true && j.legible === true && j.looksEdited !== true && nameOk && (!exp || exp > today) && Number(j.confidence) >= 0.8;
  const why = verified ? 'AI-checked: right document, name matches' + (exp ? ', valid until ' + exp : '') + '.' : [!j.isRequestedDocument && 'not the requested document', !j.legible && 'not legible', j.looksEdited && 'may be edited', !nameOk && 'name does not match', exp && exp <= today && 'expired', Number(j.confidence) < 0.8 && 'low confidence'].filter(Boolean).join(', ');
  return { verified, checked: true, expiry: exp, summary: why, expired: !!(exp && exp <= today) };
}

/* ---------------- help desk ---------------- */
export function handbook() {
  return [
    'RoamWise partner rules (answer ONLY from these and the partner status):',
    '- Joining is free. Paid plans are optional; cancel within ' + REFUND_WINDOW_DAYS + ' days (14 for EU/UK consumers) before the benefit starts for a full automatic refund from the status page. Refunds go to the original payment method in 5–7 working days.',
    '- The signed MOU can be downloaded from the status page at any time. A new MOU version is re-signed from the join form.',
    '- Documents: JPG/PNG/WebP/PDF up to 4 MB, uploaded from the status page. Guides, drivers, food places and operators are listed as "New" until documents are checked; then they get the Verified badge.',
    '- Payouts in India go to UPI or bank automatically after the service is delivered; changed bank details are confirmed first. Creators, artists and campus ambassadors are paid at most ₹' + EARNINGS_CAP_INR.toLocaleString('en-IN') + ' a month for now. Indian partners: tax is deducted at source above the legal thresholds (Income-tax Act 2025 s.393); add PAN to avoid the higher rate.',
    '- Partners outside India follow their own country\'s laws and taxes (RoamWise cannot advise on them) and are paid by international bank transfer in INR.',
    '- Not available from: ' + Object.keys(BLOCKED).map((c) => COUNTRY_NAMES[c]).join(', ') + ', Crimea, Donetsk, Luhansk.',
    '- Leaving: "Leave RoamWise" on the status page; confirmed bookings are honoured; eligible plan payments are refunded automatically.',
    '- Creators: RoamWise never promises paid work; every brief is approved by the creator first; collaborations must be disclosed (#ad / #collab).',
    '- Human help: support@roamwise.co.in.',
  ].join('\n');
}
export async function aiAsk(env, deps, app, question) {
  const fallback = { answer: 'I could not answer that automatically, so I have passed your question to the RoamWise team. You will get an email reply.', escalate: true, ai: false };
  if (!aiEnabled(env) || !(await takeBudget(env, deps, 'ask'))) return fallback;
  const status = app ? { role: (ROLES[app.role] || {}).label, stage: app.stage, badge: app.badge, missingDocuments: app.missingDocs || [], plan: app.plan && app.plan.label, payoutsAdded: !!app.payoutReady, country: app.record && app.record.country } : { note: 'not joined yet' };
  try {
    const j = parseJson(await runText(env,
      'You are the RoamWise partner help desk. Answer in the same language as the question, in at most 4 short sentences, using ONLY the rules and status below. Never give legal or tax advice about another country, never promise money, never invent features. If the rules do not answer it, or the person is upset, reports a safety issue, a payment problem, or asks for an exception, set escalate true. Reply JSON only: {"answer":"...","escalate":true|false}\n\n' + handbook() + '\n\nPartner status: ' + JSON.stringify(status),
      String(question).slice(0, 600), 300));
    if (!j || !j.answer) return fallback;
    return { answer: String(j.answer).slice(0, 900), escalate: j.escalate === true, ai: true };
  } catch (_) { return fallback; }
}
