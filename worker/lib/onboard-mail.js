/* ============================================================================
   worker/lib/onboard-mail.js — every automatic email of the self-onboarding flow
   ============================================================================
   RoamWise-branded HTML (logo, gold on night) with a plain-text twin. Signed as
   Mohit Pandey, Founder (founder preference: corporate format, founder's
   authority, nothing confidential). Pure builders: they return
   { subject, html, text }; the caller sends with lib/mailer.js.
   ========================================================================= */
const SITE = 'https://roamwise.co.in';
const LOGO = SITE + '/icons/icon-192.png';
const STATUS = SITE + '/onboard/status/';
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rs = (paise) => '₹' + (Math.round(Number(paise) || 0) / 100).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const first = (name) => String(name || 'there').trim().split(/\s+/)[0];

function shell(title, bodyHtml, cta) {
  const button = cta ? '<p style="margin:22px 0"><a href="' + esc(cta.url) + '" style="background:#E8BA6C;color:#1b1324;text-decoration:none;font-weight:700;padding:12px 20px;border-radius:12px;display:inline-block">' + esc(cta.label) + '</a></p>' : '';
  return '<!doctype html><html><body style="margin:0;background:#f4efe6;font-family:Arial,Helvetica,sans-serif;color:#1b1722">' +
    '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="100%" style="max-width:600px;background:#fff;border-radius:18px;overflow:hidden" cellpadding="0" cellspacing="0">' +
    '<tr><td style="background:#0d0a14;padding:18px 24px"><img src="' + LOGO + '" width="36" height="36" alt="RoamWise" style="vertical-align:middle;border-radius:9px"> <span style="color:#fff;font-size:20px;font-weight:800;vertical-align:middle">Roam<span style="color:#E8BA6C">Wise</span></span></td></tr>' +
    '<tr><td style="padding:26px 28px 8px"><h1 style="font:700 21px Georgia,serif;margin:0 0 12px;color:#2a1d07">' + esc(title) + '</h1>' + bodyHtml + button + '</td></tr>' +
    '<tr><td style="padding:6px 28px 24px;font-size:14px;line-height:1.5">Warm regards,<br><b>Mohit Pandey</b><br>Founder, RoamWise Technologies<br>Almora, Uttarakhand · <a href="' + SITE + '" style="color:#9a6a12">roamwise.co.in</a></td></tr>' +
    '<tr><td style="background:#faf6ee;padding:14px 28px;font-size:12px;color:#6b6257">You are receiving this because you joined the RoamWise partner network. Track everything, add documents, change payout details, get a refund or leave at <a href="' + STATUS + '" style="color:#9a6a12">your status page</a>. Questions: support@roamwise.co.in</td></tr>' +
    '</table></td></tr></table></body></html>';
}
const p = (t) => '<p style="font-size:15px;line-height:1.55;margin:0 0 12px">' + t + '</p>';
const list = (items) => '<ul style="font-size:15px;line-height:1.55;padding-left:20px;margin:0 0 12px">' + items.map((i) => '<li>' + esc(i) + '</li>').join('') + '</ul>';
const txt = (lines) => lines.filter((l) => l != null).join('\n') + '\n\nWarm regards,\nMohit Pandey\nFounder, RoamWise Technologies\nAlmora, Uttarakhand · roamwise.co.in\n\nYour status page: ' + STATUS;

const STAGE_LINE = {
  live: 'You are live on RoamWise now.',
  live_unverified: 'You are listed on RoamWise as "New". The Verified badge appears after a one-time document check.',
  verify_email: 'One step left: verify your email (we sent a separate link) and you go live automatically.',
  needs_docs: 'Your listing is paused until the required documents are added.',
  review: 'A member of the RoamWise team is giving your application a quick look. You do not need to do anything.',
};

export function welcomeMail({ name, roleLabel, mouId, mouUrl, stage, missing = [], planLabel, payoutReady, earns, payment }) {
  const next = [];
  if (stage === 'verify_email') next.push('Verify your email from the link we sent.');
  if (missing.length) next.push('Upload: ' + missing.join(', ') + '.');
  if (earns && !payoutReady) next.push('Add your UPI ID or bank account so payouts reach you.');
  if (payment) next.push('Complete the ' + rs(payment.paise) + ' payment for ' + payment.label + ' (the link is on your status page).');
  const html = p('Hi ' + esc(first(name)) + ',') + p('Welcome to RoamWise as a <b>' + esc(roleLabel) + '</b>. Your Memorandum of Understanding is signed by you and countersigned by RoamWise with our seal. Your MOU number is <b>' + esc(mouId) + '</b>.') +
    p(esc(STAGE_LINE[stage] || '')) + (next.length ? p('<b>To finish:</b>') + list(next) : p('Nothing else is needed from you right now.')) +
    p('Plan: ' + esc(planLabel || 'Free') + '. You can download your signed MOU any time.');
  return { subject: 'Welcome to RoamWise — your signed MOU ' + mouId, html: shell('You are part of RoamWise', html, { url: mouUrl || STATUS, label: 'Download your signed MOU' }),
    text: txt(['Hi ' + first(name) + ',', '', 'Welcome to RoamWise as a ' + roleLabel + '. Your MOU ' + mouId + ' is signed and countersigned with the RoamWise seal.', STAGE_LINE[stage] || '', next.length ? 'To finish:\n- ' + next.join('\n- ') : 'Nothing else is needed from you right now.', 'Download your MOU: ' + (mouUrl || STATUS)]) };
}

const REMIND = {
  verify_email: ['Please verify your email', 'Your RoamWise listing goes live as soon as your email is verified. Open the status page and press "Resend verification".'],
  docs: ['A document is still missing', 'These documents are still needed: '],
  payout: ['Add your payout details', 'Add your UPI ID or bank account so any money RoamWise owes you reaches you without delay.'],
  payment: ['Your payment is not complete', 'Your plan payment did not complete, so you are on the free plan. You can pay again any time from your status page — nothing was charged.'],
};
export function reminderMail({ name, kind, missing = [] }) {
  const [title, body] = REMIND[kind] || REMIND.docs;
  const line = kind === 'docs' ? body + missing.join(', ') + '. Upload a clear photo or PDF from your status page.' : body;
  return { subject: 'RoamWise: ' + title.toLowerCase(), html: shell(title, p('Hi ' + esc(first(name)) + ',') + p(esc(line)), { url: STATUS, label: 'Open my status page' }), text: txt(['Hi ' + first(name) + ',', '', line]) };
}

export function receiptMail({ name, label, paise, orderId, days }) {
  const html = p('Hi ' + esc(first(name)) + ',') + p('We received <b>' + rs(paise) + '</b> for <b>' + esc(label) + '</b>' + (days ? ' (' + days + ' days)' : '') + '. It is active now. Order reference: ' + esc(orderId) + '.') +
    p('Your GST invoice is emailed separately once it is issued. You can cancel within 7 days for a full automatic refund, provided the paid benefit has not started.');
  return { subject: 'Payment received — ' + label, html: shell('Payment received, thank you', html, { url: STATUS, label: 'View my plan' }), text: txt(['Hi ' + first(name) + ',', '', 'We received ' + rs(paise) + ' for ' + label + '. Order ' + orderId + '. Cancel within 7 days for a full automatic refund if the benefit has not started.']) };
}

export function refundMail({ name, label, paise, outcome, why }) {
  const title = outcome === 'refund' ? 'Your refund is on its way' : outcome === 'review' ? 'We are checking your refund request' : 'About your refund request';
  const line = outcome === 'refund' ? rs(paise) + ' for ' + label + ' is going back to the way you paid. UPI and card refunds usually show within 5 to 7 working days.' : why;
  return { subject: 'RoamWise: ' + title.toLowerCase(), html: shell(title, p('Hi ' + esc(first(name)) + ',') + p(esc(line)) + (outcome === 'refund' ? p(esc(why)) : '') + (outcome === 'review' ? p('You will hear from us within 2 working days.') : ''), { url: STATUS, label: 'Open my status page' }), text: txt(['Hi ' + first(name) + ',', '', line, outcome === 'refund' ? why : '']) };
}

export function stageMail({ name, stage, roleLabel, reason }) {
  const titles = { live: 'You are live on RoamWise', live_unverified: 'You are listed on RoamWise', verified: 'You are now RoamWise Verified', needs_docs: 'Your listing is paused for documents', withdrawn: 'You have left RoamWise', paused: 'Your listing is paused' };
  const lines = { live: 'Your ' + roleLabel + ' profile is active. Matches and enquiries now reach you automatically.', live_unverified: STAGE_LINE.live_unverified, verified: 'Your documents are checked and the Verified badge now shows on your listing.', needs_docs: 'We have not received the required documents within 30 days, so the listing is hidden until you add them. Your MOU stays valid.', withdrawn: 'Your partnership has ended as you asked. Confirmed bookings are still honoured. Your data is deleted after the period the law requires us to keep records.', paused: reason || 'Your listing is paused. We will write to you within 48 hours.' };
  const t = titles[stage] || 'Update on your RoamWise partnership';
  return { subject: 'RoamWise: ' + t.toLowerCase(), html: shell(t, p('Hi ' + esc(first(name)) + ',') + p(esc(lines[stage] || reason || '')), { url: STATUS, label: 'Open my status page' }), text: txt(['Hi ' + first(name) + ',', '', lines[stage] || reason || '']) };
}

/* Founder alert: only the small share that genuinely needs a person (stage review, doc check, refund review). */
export function founderAlert({ kind, name, roleLabel, appId, reasons = [] }) {
  const lines = [kind + ': ' + name + ' (' + roleLabel + ')', 'Application ' + appId, ...reasons.map((r) => '- ' + r), '', 'One-tap queue: ' + SITE + '/admin/onboarding/'];
  return { subject: 'RoamWise onboarding needs you: ' + kind + ' — ' + name, text: lines.join('\n'), html: shell('Needs one look: ' + kind, p(esc(name) + ' · ' + esc(roleLabel)) + list(reasons) + p('Application ' + esc(appId)), { url: SITE + '/admin/onboarding/', label: 'Open the onboarding queue' }) };
}
