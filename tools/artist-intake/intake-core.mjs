// Artist intake core: pure functions that turn an application email into a verdict and the reply emails.
// Used by tools/artist-intake/cli.mjs and the scheduled "artist intake" task (see README.md in this folder).
import { slugify, validateArtist } from '../../creators/artist-core.mjs';
import { render } from '../../worker/lib/brand-email.js';

const SITE = 'https://roamwise.co.in';
const IMG = /\.(jpe?g|png|webp)$/i;

/** The join form appends "DATA: {json}" to the email. Returns the parsed object or null. */
export function parseApplication(text) {
  const t = String(text || '').replace(/^[ \t]*>+[ \t]?/gm, ''), i = t.indexOf('DATA:');
  if (i < 0) return null;
  const start = t.indexOf('{', i); if (start < 0) return null;
  let depth = 0, inStr = false, esc = false;
  for (let k = start; k < t.length; k++) {
    const c = t[k];
    if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
    if (c === '"') inStr = true; else if (c === '{') depth++; else if (c === '}' && --depth === 0) {
      try { return JSON.parse(t.slice(start, k + 1).replace(/\n/g, '')); } catch (e) { return null; }
    }
  }
  return null;
}
export function normaliseWhatsapp(v) {
  const d = String(v || '').replace(/\D/g, '');
  if (d.length === 10) return '91' + d;
  if (d.length === 11 && d[0] === '0') return '91' + d.slice(1);
  return /^\d{10,15}$/.test(d) ? d : '';
}
export function titleFromFilename(f) {
  let s = String(f || '').replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ');
  s = s.replace(/\s+(original|watercolou?r|acrylic|oil|painting|artwork|by|joy|photo|img)\b.*$/i, '').trim();
  return s.replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 80) || 'Untitled';
}
const short = (s, n) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '.'; };

/**
 * assess(app, { attachments: [filenames actually attached], existingIds: [], foundingOpen: true })
 * -> { verdict: 'complete'|'missing'|'manual', missing: [...], reasons: [...], submission }
 * 'manual' means a person must look (unreadable, duplicate id, founding spots full). 'missing' means auto-reply asking for details.
 */
export function assess(app, { attachments = [], existingIds = [], existing = [], foundingOpen = true } = {}) {
  if (!app || typeof app !== 'object') return { verdict: 'manual', missing: [], reasons: ['No readable DATA block in the email'], submission: null };
  const missing = [], reasons = [];
  const photos = (app.photoFiles || []).filter((f) => IMG.test(f)).filter((f) => attachments.includes(f));
  const extra = attachments.filter((f) => IMG.test(f) && !photos.includes(f));
  const useFiles = photos.length ? photos : extra;
  if (!app.name) missing.push('your name');
  if (!app.studio && !app.name) missing.push('your studio or artist name');
  if (!app.state) missing.push('your city and state');
  if (!Array.isArray(app.themes) || !app.themes.length) missing.push('1 to 6 themes (for example Himalaya, Aipan, watercolour)');
  if (app.consent !== true) missing.push('your confirmation that you made these paintings and agree to RoamWise showing them (reply "I confirm")');
  if (!useFiles.length) missing.push('at least one clear photo of a painting, attached to the email, with its title, size and price');
  const id = slugify(app.studio && app.studio.length > 3 ? app.studio : app.name);
  const wa = normaliseWhatsapp(app.whatsapp), same = existing.find((x) => (x.instagram && x.instagram === app.instagram) || (wa && x.whatsapp === wa) || (x.name && app.name && x.name.toLowerCase() === String(app.name).toLowerCase()));
  if (existingIds.includes(id) || same) reasons.push('Already registered' + (same ? ' as ' + same.id : '') + ': treat as an update, not a new artist');
  if (!foundingOpen) reasons.push('Founding spots are full: needs a plan decision');
  const submission = {
    id, name: app.name, studio: app.studio || app.name, state: app.state, website: app.portfolio && /^https:/.test(app.portfolio) ? app.portfolio : undefined,
    instagram: app.instagram && /^https:/.test(app.instagram) ? app.instagram : undefined, whatsapp: normaliseWhatsapp(app.whatsapp) || undefined,
    themes: (app.themes || []).map((t) => String(t).trim()).filter(Boolean).slice(0, 6), bio: short(app.bio, 590) || undefined, consent: app.consent === true,
    artworks: useFiles.map((f, i) => ({ title: (useFiles.length === 1 && app.artworkTitle) || titleFromFilename(f), type: 'Original', status: 'Confirm availability', price: app.price || 'Price on request', image: '/assets/img/' + id + '/' + slugify(titleFromFilename(f) || 'work-' + (i + 1)) + '.jpg', _sourceFile: f })),
  };
  if (!missing.length) { const errs = validateArtist({ ...submission, artworks: submission.artworks.map(({ _sourceFile, ...w }) => w) }, []); errs.forEach((e) => reasons.push('Validation: ' + e)); }
  const verdict = reasons.length ? 'manual' : missing.length ? 'missing' : 'complete';
  return { verdict, missing, reasons, submission };
}

const base = { accent: 'gold' };
export function welcomeMail({ name, pageUrl, hasPrice }) {
  const first = String(name || 'there').trim().split(/\s+/)[0];
  const subject = 'Your RoamWise artist page is live, ' + first;
  const steps = ['Your page: ' + pageUrl.replace('https://', ''),
    'Reply with any correction' + (hasPrice ? '' : ', a price for each painting') + ', or more paintings (up to 24, each with title, size and price). We update the page.',
    'To remove or pause your page, just reply and we will do it.',
    'To manage your profile yourself, sign in with the email you applied from and open your status page.'];
  const html = render('partner_welcome', { subject, preheader: 'Your founding artist page is live', headline: 'Your artist page is live', greeting: 'Hi ' + first + ',',
    intro: 'Thank you for sending everything in. Your founding artist page is now live on RoamWise. Please have a look and tell us if anything needs changing.', steps,
    closing: 'Buyers will enquire on your WhatsApp or Instagram and you agree prices with them directly. Founding artists get every feature free, with no fixed fee on sales.', cta: { label: 'View my artist page', url: pageUrl } });
  const text = ['Hi ' + first + ',', '', 'Your founding artist page is now live: ' + pageUrl, '', ...steps.map((s) => '- ' + s), '', 'Manage your profile: ' + SITE + '/onboard/status/', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise', 'roamwise.co.in | support@roamwise.co.in'].join('\n');
  return { subject, html, text };
}
export function missingMail({ name, missing }) {
  const first = String(name || 'there').trim().split(/\s+/)[0];
  const subject = 'RoamWise artist application: one more thing needed';
  const html = render('partner_welcome', { subject, preheader: 'We have your application and need a little more', headline: 'We have your application', kicker: 'Almost there', greeting: 'Hi ' + first + ',',
    intro: 'Thank you for applying to be a RoamWise artist. To publish your page we still need:', steps: missing,
    closing: 'Just reply to this email with these details and your page goes live automatically. You can also use the form at ' + SITE + '/creators/join-artist.html', cta: { label: 'Open the artist form', url: SITE + '/creators/join-artist.html' } });
  const text = ['Hi ' + first + ',', '', 'Thank you for applying to be a RoamWise artist. To publish your page we still need:', ...missing.map((m) => '- ' + m), '', 'Just reply to this email with these details and your page goes live automatically.', '', 'Warm regards,', 'Mohit Pandey', 'Founder, RoamWise', 'roamwise.co.in | support@roamwise.co.in'].join('\n');
  return { subject, html, text };
}
