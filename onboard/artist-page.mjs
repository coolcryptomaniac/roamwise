/* Public artist page built from a live self-onboarding application (role "artist").
   Pure functions, shared by worker/handlers/onboard-artist.js and its tests. Never exposes email, payout,
   documents or the phone number (the WhatsApp number is shown only when the artist chose "Yes"). */
import { clip } from './core.mjs';

export const MAX_WORKS = 24;
const LINK = /(https?:\/\/|www\.)/i;

/* "₹30,000", "Rs 30000/-", "30000" -> "₹30,000"; anything else (or "on request") -> "Price on request". */
export function parsePrice(raw) {
  const t = String(raw || '').trim();
  const m = /^(?:₹|rs\.?|inr)?\s*([\d,]{1,12})\s*(?:\/-)?$/i.exec(t);
  if (!m) return 'Price on request';
  const n = Number(m[1].replace(/,/g, ''));
  return n > 0 ? '₹' + n.toLocaleString('en-IN') : 'Price on request';
}

/* One line per photo: Title | size | medium | price. Lines map to photos in upload order. */
export function parseWorks(text, photoUrls) {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  return photoUrls.slice(0, MAX_WORKS).map((image, i) => {
    const [title, size, medium, price] = (lines[i] || '').split('|').map((x) => x.trim());
    const safe = (v, n) => (v && !LINK.test(v) ? clip(v, n) : null);
    return { id: 'work-' + (i + 1), title: safe(title, 80) || 'Artwork ' + (i + 1), size: safe(size, 40), medium: safe(medium, 60), price: parsePrice(price), status: 'Available', type: 'Original', image };
  });
}

export function photoKeys(app) { return ((app.record || {}).media || []).filter((k) => /\/p-/.test(k)); }

/* null unless the artist is live with at least one photo. */
export function publicArtist(app, mediaBase) {
  if (!app || app.role !== 'artist' || app.stage !== 'live') return null;
  const r = app.record || {}, keys = photoKeys(app);
  if (!keys.length) return null;
  const artworks = parseWorks(r.artworkList, keys.map((k) => mediaBase + k));
  const wa = String(r.whatsapp || '').replace(/\D/g, '');
  const link = String(r.portfolio || '');
  return {
    id: app.slug, name: r.fullName, studio: r.businessName || r.fullName, town: r.town || '', state: r.state || '',
    themes: (r.artForms || []).slice(0, 6), bio: clip(r.bio || '', 600), shipping: r.shipping || '', commissions: r.commissions || '', workshops: r.workshops || '',
    portfolio: /^https:\/\//.test(link) ? link : '', whatsapp: r.showWhatsapp === 'Yes' && /^\d{10,15}$/.test(wa) ? wa : '',
    photo: artworks[0].image, artworks, since: String(app.signedAt || '').slice(0, 10), plan: 'founding',
  };
}
/* Card for the gallery grid: no bio, no contact. */
export function artistCard(a) { return { id: a.id, name: a.name, studio: a.studio, state: a.state, themes: a.themes, photo: a.photo, count: a.artworks.length, since: a.since }; }
