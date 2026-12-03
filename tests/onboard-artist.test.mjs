/* Self-onboarded artists: the page data, what stays private, and that the join page no longer asks for email. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parsePrice, parseWorks, publicArtist, artistCard } from '../onboard/artist-page.mjs';
import { handleOnboardArtist } from '../worker/handlers/onboard-artist.js';
import { validate } from '../onboard/core.mjs';

const K = (n) => 'onboard-media/uidAsha1/artist/p-' + String(n).padStart(16, 'A') + '.jpg';
const app = (over = {}, rec = {}) => ({ role: 'artist', stage: 'live', slug: 'asha-bisht-uidas', signedAt: '2026-12-03T05:00:00Z', listedRole: 'artist',
  record: { fullName: 'Asha Bisht', businessName: 'Asha Aipan', email: 'asha@example.com', whatsapp: '+919876543210', town: 'Almora', state: 'Uttarakhand', artForms: ['Aipan', 'Painting'],
    portfolio: 'https://instagram.com/asha', bio: 'Aipan painter.', shipping: 'Yes, across India', commissions: 'Yes', workshops: 'No', showWhatsapp: 'Yes',
    artworkList: 'Shiva dhyan | 24 x 36 in | Acrylic | 30000\nChowki | 12 in | Rice paste | on request', media: [K(1), K(2)], ...rec }, ...over });

test('prices: rupees are normalised, anything else is "Price on request"', () => {
  assert.equal(parsePrice('30000'), '₹30,000'); assert.equal(parsePrice('Rs. 5,000/-'), '₹5,000'); assert.equal(parsePrice('on request'), 'Price on request'); assert.equal(parsePrice('call me 9999'), 'Price on request'); assert.equal(parsePrice(''), 'Price on request');
});
test('works map to photos in order; links are dropped; missing lines get a neutral title', () => {
  const w = parseWorks('A | 1 in | oil | 100\nhttp://spam.example | x', ['u1', 'u2', 'u3']);
  assert.deepEqual(w.map((x) => x.title), ['A', 'Artwork 2', 'Artwork 3']); assert.equal(w[0].price, '₹100'); assert.equal(w[0].image, 'u1');
});
test('public page: only live artists with a photo; private data never appears; WhatsApp only when chosen', () => {
  const a = publicArtist(app(), 'https://m/'); assert.equal(a.artworks.length, 2); assert.equal(a.whatsapp, '919876543210');
  const text = JSON.stringify(a); assert(!text.includes('asha@example.com')); assert(!/payout|\bpan\b|gstin/i.test(text));
  assert.equal(publicArtist(app({}, { showWhatsapp: 'No' }), 'https://m/').whatsapp, '');
  assert.equal(publicArtist(app({ stage: 'review' }), 'https://m/'), null); assert.equal(publicArtist(app({ stage: 'withdrawn' }), 'https://m/'), null);
  assert.equal(publicArtist(app({}, { media: [] }), 'https://m/'), null); assert.equal(publicArtist({ ...app(), role: 'guide' }, 'https://m/'), null);
  assert.deepEqual(Object.keys(artistCard(a)).sort(), ['count', 'id', 'name', 'photo', 'since', 'state', 'studio', 'themes']);
});
function deps(rows) { const kv = {}; return { configured: () => true, now: () => 1e12, async query() { return rows; }, async kvGet(k) { return kv[k] || null; }, async kvPut(k, v) { kv[k] = v; } }; }
const get = (path, qs, d) => handleOnboardArtist(new Request('https://api.test/' + path + (qs || '')), {}, path, d).then(async (r) => ({ status: r.status, data: await r.json() }));
test('worker: list and single page; unknown or non-live artist is 404', async () => {
  const d = deps([app(), app({ stage: 'paused', slug: 'x-1' })]);
  const list = await get('onboard/artists', '', d); assert.equal(list.status, 200); assert.equal(list.data.artists.length, 1);
  const one = await get('onboard/artist', '?s=asha-bisht-uidas', d); assert.equal(one.status, 200); assert.equal(one.data.artist.studio, 'Asha Aipan');
  assert.equal((await get('onboard/artist', '?s=x-1', deps([app({ stage: 'paused', slug: 'x-1' })]))).status, 404);
  assert.equal((await get('onboard/artist', '', d)).status, 400);
});
test('role form: artwork lines and WhatsApp choice are required and accepted', () => {
  const base = { fullName: 'Asha Bisht', email: 'a@example.com', whatsapp: '9876543210', country: 'India', town: 'Almora', state: 'Uttarakhand', pin: '263601', lang: 'English', entity: 'Individual',
    artForms: ['Aipan'], portfolio: 'https://instagram.com/asha', priceBand: '₹1,000–5,000', commissions: 'Yes', shipping: 'Yes, across India', bio: 'Aipan painter from Almora.', consents: { adult: true, truth: true, mou: true, privacy: true }, signature: 'Asha Bisht' };
  const missing = validate('artist', base); assert(missing.errors.some((e) => /Your works/.test(e))); assert(missing.errors.some((e) => /WhatsApp on my page/.test(e)));
  const ok = validate('artist', { ...base, artworkList: 'Chowki | 12 in | Rice paste | 2500', showWhatsapp: 'No' });
  assert(!ok.errors.some((e) => /Your works|WhatsApp on my page/.test(e)), ok.errors.join(' | '));
});
test('join page is self-serve: links to onboarding, no founder email, no email-application form', () => {
  const h = fs.readFileSync('creators/join-artist.html', 'utf8') + fs.readFileSync('creators/join-artist.js', 'utf8');
  assert(h.includes('/onboard/?role=artist')); assert(!/founder@roamwise|mailto:/.test(h.replace(/mailto:support@roamwise\.co\.in/g, ''))); assert(!/joinForm|Prepare my application/.test(h));
});
