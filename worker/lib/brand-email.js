/* ============================================================================
   worker/lib/brand-email.js — the ONE RoamWise email look (Dec 2026)
   ============================================================================
   Every email RoamWise sends uses this file. Don't design a new layout per email.
   - brandEmail({...})  builds a full branded email (header, body, signature, footer)
   - render(name, data)  fills one of the 7 scenario templates (TEMPLATES)
   - brandWrap(html)     safety net used by lib/mailer.js: wraps any email
                         that was not built here, so nothing leaves unbranded
   Brand: navy base #10162A, crimson #9B1B30, gold #D7A84E, royal blue #1E3A8A,
   red #C8102E (alerts only). Signed Mohit Pandey, Founder, RoamWise.
   Mirrors project doc claude/email-templates/ (README there lists the rules).
   ========================================================================= */

export const BRAND = Object.freeze({
  navy: '#10162A', blue: '#1E3A8A', crimson: '#9B1B30', red: '#C8102E',
  gold: '#D7A84E', goldLt: '#E8BA6C', ivory: '#F6F1E7', cream: '#FBF6EC',
  line: '#E9DFC9', ink: '#1F2330', muted: '#6B6F7B',
  font: "Outfit,'Segoe UI',Arial,Helvetica,sans-serif",
  logo: 'https://roamwise.co.in/icons/icon-192.png',
  site: 'https://roamwise.co.in',
});
const B = BRAND;
const ACCENT = { gold: B.gold, crimson: B.crimson, blue: B.blue, red: B.red };
export const MARK = 'data-rw-brand="1"';

export const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* ---------------- building blocks (return HTML strings) ---------------- */
export const para = (html) => `<p style="margin:0 0 16px;">${html}</p>`;
export const bullets = (items) => items.map((i) => `• ${esc(i)}`).join('<br>');
export const facts = (pairs) => (Array.isArray(pairs) ? pairs : Object.entries(pairs))
  .filter((r) => r[1] != null && r[1] !== '').map(([k, v]) => `<b>${esc(k)}:</b> ${esc(v)}`).join('<br>');
export function infoBox(html, accent = 'gold') {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.cream};border-left:4px solid ${ACCENT[accent] || accent};border-radius:8px;margin:4px 0 22px;">
<tr><td style="padding:16px 18px;font-size:14px;line-height:1.75;color:${B.ink};">${html}</td></tr></table>`;
}
export function sectionLabel(text) {
  return `<div style="font-size:13px;letter-spacing:1px;color:${B.crimson};font-weight:700;margin:4px 0 8px;">${esc(String(text).toUpperCase())}</div>`;
}
export function button(label, url, accent = 'crimson') {
  const bg = ACCENT[accent] || B.crimson, fg = accent === 'gold' ? B.navy : '#FFFFFF';
  return `<table role="presentation" cellpadding="0" cellspacing="0" style="margin:6px 0 24px;"><tr><td style="background:${bg};border-radius:999px;">
<a href="${esc(url)}" style="display:inline-block;padding:13px 28px;font-family:${B.font};font-size:15px;font-weight:600;color:${fg};text-decoration:none;border-radius:999px;">${esc(label)}</a></td></tr></table>`;
}
export function amountTable(rows, totalLabel, total) {
  const body = rows.filter((r) => r && r[1] != null && r[1] !== '').map(([k, v]) =>
    `<tr><td style="padding:11px 14px;border-bottom:1px solid ${B.line};">${esc(k)}</td><td align="right" style="padding:11px 14px;border-bottom:1px solid ${B.line};">${esc(v)}</td></tr>`).join('');
  const foot = total ? `<tr><td style="padding:12px 14px;background:${B.navy};color:#FFFFFF;font-weight:700;">${esc(totalLabel || 'Total')}</td><td align="right" style="padding:12px 14px;background:${B.navy};color:${B.goldLt};font-weight:700;">${esc(total)}</td></tr>` : '';
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${B.line};border-radius:8px;margin:0 0 22px;font-size:14px;">${body}${foot}</table>`;
}
export function metrics(list) {
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:4px 0 22px;"><tr>${list.map(([n, l]) =>
    `<td align="center" style="padding:12px 6px;border:1px solid ${B.line};border-radius:8px;"><div style="font-size:22px;font-weight:700;color:${B.crimson};">${esc(n)}</div><div style="font-size:12px;color:${B.muted};">${esc(l)}</div></td>`).join('<td width="8"></td>')}</tr></table>`;
}

/* ---------------- the shell every RoamWise email shares ---------------- */
/**
 * @param {object} o
 *  subject, preheader, kicker, headline, accent ('gold'|'crimson'|'blue'|'red'),
 *  greeting (text), bodyHtml (trusted HTML), cta {label,url}, signoff (text | false),
 *  footNote (text, e.g. why they receive it), footHtml (trusted), unsubUrl, investorFooter
 */
export function brandEmail(o) {
  const accent = ACCENT[o.accent] || B.gold;
  const kickerColor = accent === B.gold ? B.goldLt : '#C9CFE0';
  const sign = o.signoff === false ? '' : `
<p style="margin:8px 0 4px;">${esc(o.signoff || 'Warm regards,')}</p>
<p style="margin:0;line-height:1.6;"><b>Mohit Pandey</b><br><span style="color:${B.muted};">Founder, RoamWise</span><br>
<a href="${B.site}" style="color:${B.crimson};text-decoration:none;">roamwise.co.in</a></p>`;
  const note = [o.footNote ? esc(o.footNote) : '', o.footHtml || '',
    o.unsubUrl ? `<a href="${esc(o.unsubUrl)}" style="color:#9AA3BA;">Unsubscribe</a>` : ''].filter(Boolean).join(' ');
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>${esc(o.subject || o.headline || 'RoamWise')}</title></head>
<body ${MARK} style="margin:0;padding:0;background:${B.ivory};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader || '')}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${B.ivory};"><tr><td align="center" style="padding:24px 10px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#FFFFFF;border:1px solid ${B.line};border-radius:16px;overflow:hidden;font-family:${B.font};">
<tr><td style="padding:0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td height="5" style="background:${B.crimson};font-size:0;line-height:0;">&nbsp;</td><td height="5" style="background:${B.gold};font-size:0;line-height:0;">&nbsp;</td><td height="5" style="background:${B.blue};font-size:0;line-height:0;">&nbsp;</td></tr></table></td></tr>
<tr><td style="background:${B.navy};padding:26px 32px 28px;text-align:center;">
<img src="${B.logo}" width="56" height="56" alt="RoamWise" style="display:block;margin:0 auto 10px;border:0;border-radius:12px;">
<div style="font-size:12px;letter-spacing:4px;color:${B.goldLt};font-weight:600;">ROAMWISE</div>
<div style="font-size:11px;letter-spacing:2px;color:${kickerColor};margin-top:14px;text-transform:uppercase;">${esc(o.kicker || 'RoamWise')}</div>
<div style="font-size:25px;line-height:1.3;color:#FFFFFF;font-weight:600;margin-top:6px;">${esc(o.headline || o.subject || '')}</div>
</td></tr>
<tr><td height="3" style="background:${accent};font-size:0;line-height:0;">&nbsp;</td></tr>
<tr><td style="padding:30px 32px 26px;font-size:15px;line-height:1.7;color:${B.ink};">
${o.greeting ? para(esc(o.greeting)) : ''}${o.bodyHtml || ''}${o.cta && o.cta.url ? button(o.cta.label || 'Open RoamWise', o.cta.url, o.accent === 'gold' ? 'crimson' : (o.accent || 'crimson')) : ''}${sign}
</td></tr>
<tr><td style="background:${B.navy};padding:18px 24px;text-align:center;font-size:12px;line-height:1.7;color:#9AA3BA;">
<a href="${B.site}" style="color:${B.goldLt};text-decoration:none;">roamwise.co.in</a> &nbsp;·&nbsp; <a href="mailto:support@roamwise.co.in" style="color:${B.goldLt};text-decoration:none;">support@roamwise.co.in</a> &nbsp;·&nbsp; <a href="https://wa.me/919987379730" style="color:${B.goldLt};text-decoration:none;">WhatsApp</a><br>
RoamWise · Made in Almora, Uttarakhand${o.investorFooter ? '<br>NVIDIA Inception · Google for Startups Cloud Program · Sarvam Startup Program' : ''}${note ? '<br>' + note : ''}
</td></tr></table></td></tr></table></body></html>`;
}

/* ---------------- the 7 scenario templates ---------------- */
const need = (name, d, keys) => {
  const miss = keys.filter((k) => d[k] == null || d[k] === '');
  if (miss.length) throw new Error(`brand template ${name} missing: ${miss.join(', ')}`);
};
export const TEMPLATES = Object.freeze({
  partner_outreach: { use: 'Outreach and follow-ups to properties, homestays, creators, artists, transport', build: (d) => {
    need('partner_outreach', d, ['subject', 'headline', 'greeting', 'intro', 'why', 'cta']);
    return brandEmail({ ...d, accent: 'gold', kicker: d.kicker || 'Partner invitation',
      bodyHtml: para(esc(d.intro)) + sectionLabel('Why RoamWise') + infoBox(bullets(d.why), 'gold') + (d.closing ? para(esc(d.closing)) : '') }); } },
  partner_welcome: { use: 'Partner joined, MOU signed, listing live', build: (d) => {
    need('partner_welcome', d, ['subject', 'headline', 'greeting', 'intro', 'steps']);
    return brandEmail({ ...d, accent: 'gold', kicker: d.kicker || 'Welcome aboard',
      bodyHtml: para(esc(d.intro)) + sectionLabel('What happens next') + infoBox(bullets(d.steps), 'gold') + (d.closing ? para(esc(d.closing)) : '') }); } },
  investor: { use: 'VCs, angels, incubators, accelerators', build: (d) => {
    need('investor', d, ['subject', 'headline', 'greeting', 'intro', 'ask']);
    return brandEmail({ ...d, accent: 'blue', kicker: d.kicker || 'Investor update', investorFooter: true,
      bodyHtml: para(esc(d.intro)) + (d.metrics ? metrics(d.metrics) : '') + infoBox(`<b style="color:${B.blue};">The ask</b><br>${esc(d.ask)}`, 'blue') + (d.closing ? para(esc(d.closing)) : '') }); } },
  booking_confirmation: { use: 'Stay/package bookings, shop orders, receipts', build: (d) => {
    need('booking_confirmation', d, ['subject', 'headline', 'greeting', 'intro', 'reference']);
    return brandEmail({ ...d, accent: 'crimson', kicker: d.kicker || 'Booking confirmed',
      bodyHtml: para(esc(d.intro)) + infoBox(facts([['Reference', d.reference], ...(d.details || [])]), 'crimson') + (d.items ? amountTable(d.items, d.totalLabel || 'Total paid', d.total) : '') + (d.closing ? para(esc(d.closing)) : '') }); } },
  promotion: { use: 'Offers, festival campaigns, newsletters, shop drops (needs unsubscribe)', build: (d) => {
    need('promotion', d, ['subject', 'headline', 'greeting', 'intro', 'offer', 'cta', 'unsubUrl']);
    return brandEmail({ ...d, accent: 'crimson', kicker: d.kicker || 'Offer',
      bodyHtml: (d.heroImage ? `<img src="${esc(d.heroImage)}" width="536" alt="${esc(d.heroAlt || 'RoamWise')}" style="display:block;width:100%;max-width:536px;height:auto;border-radius:12px;margin:0 0 20px;border:0;">` : '') + para(esc(d.intro)) + infoBox(esc(d.offer), 'crimson') + (d.closing ? para(esc(d.closing)) : '') }); } },
  alert: { use: 'Payment failed, action required, deadlines, security/policy notices (red only here)', build: (d) => {
    need('alert', d, ['subject', 'headline', 'greeting', 'intro', 'action']);
    return brandEmail({ ...d, accent: 'red', kicker: d.kicker || 'Action needed',
      bodyHtml: para(esc(d.intro)) + infoBox(`<b style="color:${B.red};">Action needed</b><br>${esc(d.action)}`, 'red') + (d.closing ? para(esc(d.closing)) : '') }); } },
  team_hr: { use: 'Offers, appreciation, farewell/relieving, settlement notices', build: (d) => {
    need('team_hr', d, ['subject', 'headline', 'greeting', 'intro', 'facts']);
    return brandEmail({ ...d, accent: 'gold', kicker: d.kicker || 'RoamWise team',
      bodyHtml: para(esc(d.intro)) + infoBox(facts(d.facts), 'gold') + (d.closing ? para(esc(d.closing)) : '') }); } },
});
export function render(name, data) {
  const t = TEMPLATES[name];
  if (!t) throw new Error(`Unknown brand template: ${name}`);
  return t.build(data || {});
}

/* ---------------- safety net for mailer.js ---------------- */
export const isBranded = (html) => typeof html === 'string' && html.includes(MARK);
const ALERT_RE = /\b(fail|failed|declined|action needed|action required|urgent|overdue|expir|suspend|security|refund pending|payment not)/i;
/** Wraps an email that was not built with brandEmail(), so every outgoing mail shares one look. */
export function brandWrap(html, { subject = '', unsubUrl = '' } = {}) {
  if (typeof html !== 'string' || !html.trim() || isBranded(html)) return html;
  const m = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  let inner = (m ? m[1] : html).replace(/<!doctype[^>]*>|<\/?html[^>]*>|<head[\s\S]*?<\/head>/gi, '');
  // Strip legacy outer page backgrounds so the old card doesn't sit inside the new one.
  inner = inner.replace(/background:\s*#(f4efe6|f6f3ef|f2ece3|f7f5f1)/gi, 'background:transparent');
  return brandEmail({ subject, headline: subject, kicker: 'RoamWise update', accent: ALERT_RE.test(subject) ? 'red' : 'gold',
    bodyHtml: inner, signoff: false, unsubUrl: html.includes(unsubUrl || '\u0000') ? '' : unsubUrl });
}

/** Plain text (paragraphs separated by blank lines) → branded HTML. Signature is assumed to be in the text. */
export function brandFromText(subject, text, opts = {}) {
  const blocks = String(text || '').trim().split(/\n{2,}/).map((b) => para(esc(b).replace(/\n/g, '<br>'))).join('');
  return brandEmail({ subject, headline: opts.headline || subject, kicker: opts.kicker || 'RoamWise', accent: opts.accent || 'gold',
    bodyHtml: blocks, signoff: false, unsubUrl: opts.unsubUrl, footNote: opts.footNote });
}
