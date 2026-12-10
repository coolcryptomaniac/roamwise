/* ============================================================================
   worker/lib/partner-email.js — RoamWise-branded HTML emails for partners
   ============================================================================
   One template for every automated partner message (creators now; artists and
   properties use the same shell). Plain-text twin always included. Never puts
   prices, supplier rates, phone numbers or other partners' contacts in mail.
   Named exports only. */
const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { brandEmail, para, infoBox } from './brand-email.js';
const SITE = 'https://roamwise.co.in';

/* The promotion strip rotates weekly so repeat readers see something new. */
export const PROMOS = Object.freeze([
  { title: 'Founding Traveller Credit', text: 'Prepay travel credit and get bonus value on future RoamWise trips.', url: SITE + '/credit/' },
  { title: 'Ailon Tusk, our AI trip planner', text: 'Plan a Himalayan trip in a minute and book signed stays.', url: SITE + '/' },
  { title: 'Signed stays in the Himalaya', text: 'Hand-picked stays in Kumaon, Corbett, Himachal and Gir.', url: SITE + '/escapes/' },
]);
export function promoFor(date = new Date()){
  const week = Math.floor(date.getTime() / (7 * 864e5));
  return PROMOS[week % PROMOS.length];
}

export function firstName(name){ return String(name || '').trim().split(/\s+/)[0].slice(0, 30) || 'there'; }

/** kind: 'match' | 'profile'. Returns { subject, html, text }. */
export function partnerEmail({ kind, name, propertyName, unsubUrl, now = new Date() }){
  const hi = firstName(name), promo = promoFor(now);
  const copy = kind === 'match' ? {
    subject: `A stay collaboration for you at ${propertyName}`.slice(0, 90),
    lead: `Good news, ${hi}: ${propertyName} is looking for creators like you, and our matcher put you near the top.`,
    body: 'It is a hosted stay in exchange for honest content. Reply to this email and we will share the dates, what the stay includes and what they would like you to create. Nothing is booked until you say yes.',
    cta: 'Reply to say interested', ctaUrl: 'mailto:support@roamwise.co.in?subject=' + encodeURIComponent('Interested: ' + propertyName),
  } : {
    subject: 'One detail to start matching you with stays',
    lead: `Thanks for joining the RoamWise creator network, ${hi}.`,
    body: 'We match creators with partner stays nearest them first, and your profile has no home town yet. Reply with your town (and your WhatsApp number if you would like quicker updates), and we will start sending you collaborations that fit.',
    cta: 'Reply with your town', ctaUrl: 'mailto:support@roamwise.co.in?subject=' + encodeURIComponent('My home town'),
  };
  /* Dec 2026: one RoamWise look for every email (lib/brand-email.js). */
  const html = brandEmail({ subject: copy.subject, headline: kind === 'match' ? 'A stay collaboration for you' : 'Welcome to the creator network',
    kicker: 'Creator network', accent: 'gold', greeting: `Hi ${hi},`,
    bodyHtml: para(esc(copy.lead)) + para(esc(copy.body)) + infoBox(`<b style="color:#9B1B30">${esc(promo.title)}</b><br>${esc(promo.text)} <a href="${esc(promo.url)}" style="color:#9B1B30">Take a look</a>`, 'gold'),
    cta: { label: copy.cta, url: copy.ctaUrl }, signoff: 'Regards,',
    footNote: 'You are receiving this because you applied to the RoamWise creator network and agreed to be contacted.', unsubUrl });
  const text = `${copy.lead}\n\n${copy.body}\n\n${copy.cta}: reply to this email or write to support@roamwise.co.in\n\n${promo.title}: ${promo.text} ${promo.url}\n\nRegards,\nMohit Pandey\nFounder, RoamWise\nroamwise.co.in\n\nYou are receiving this because you applied to the RoamWise creator network and agreed to be contacted.${unsubUrl ? ' Unsubscribe: ' + unsubUrl : ''}`;
  return { subject: copy.subject, html, text };
}
