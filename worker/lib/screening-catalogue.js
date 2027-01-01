/* Screening room catalogue: films that can be watched on RoamWise, and how.
 *   - Rent: a 48-hour pass bought through the music store checkout (music-order.js, kind 'watch').
 *   - Subscribers: any paid RoamWise plan (plan-of.js tier other than free) watches every film and streams every song
 *     in full quality at no extra cost.
 * Lauh-Mukut is NOT here: it is sold on its own in /media-shop/cinema/ (lib/cinema-core.js) and is not part of any plan.
 * Video lives in private R2 (binding MEDIA): films/<id>.mp4. Songs for subscribers: stream/tracks/<music id>.mp3.
 * A film shows as "coming soon" until its file is uploaded; nothing else needs changing to open it. */
export const RENT_HOURS = 48;
export const SCREENINGS = Object.freeze([
  Object.freeze({
    id: 'lauh-jaagar', title: 'Lauh Jaagar', kind: 'film', rentPaise: 9900,
    tagline: 'A Kumaoni night of the dhol, the bells and a blood-red moon. An original RoamWise film by Mohit Pandey.',
    poster: '/media/destinations/jageshwar.webp', language: 'Kumaoni and Hindi, English subtitles',
  }),
  Object.freeze({
    id: 'ghughu', title: 'Ghughu · director’s cut', kind: 'film', rentPaise: 4900,
    tagline: 'An owl-masked guardian, Tara and old Almora by moonlight. The full director’s cut of our short film.',
    poster: '/media/destinations/almora.webp', language: 'Hindi',
  }),
]);
export const screeningById = (id) => SCREENINGS.find((s) => s.id === id) || null;

/* Price a 48-hour rental. Prices only ever come from here. */
export function priceWatch(item) {
  const s = screeningById(item && item.releaseId);
  if (!s) return { error: 'unknown_film', message: 'That film is not available.' };
  return { item: { kind: 'watch', releaseId: s.id, releaseTitle: s.title, label: RENT_HOURS + '-hour rental' }, totalPaise: s.rentPaise };
}
