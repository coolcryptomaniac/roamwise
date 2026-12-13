/* ============================================================================
   MOUNTAIN CONDITIONS — curated, sourced advisories for the next few weeks
   ----------------------------------------------------------------------------
   Read by js/booking/mountain-conditions.js (Tusk warnings, direct-booking
   reminders, the Quiet Himalaya page). Every entry carries its source and an
   "until" date, and drops out by itself once that date passes. Add new items
   from the weekly scout run; never add an item without a source URL.

   After any edit: bump RW_CONDITIONS_CHECKED and run `npm run conditions:build`, which
   rewrites data/conditions.json. The Worker reads that JSON to send automatic alerts
   (ADVISORY-ALERTS.md); `npm run check` fails while it is stale.

   official:true  = announced by the authority (temple committee, police, IMD).
   official:false = derived (e.g. a festival-calendar date) — shown as "confirm".
   ========================================================================== */
/* Day the list was last reviewed against the news (shown on /uttarakhand-road-status/). Bump on every edit. */
var RW_CONDITIONS_CHECKED = '2026-12-13';
var RW_CONDITIONS = [
  { id: 'badrinath-close-2026', kind: 'closure', official: true,
    match: ['badrinath', 'joshimath', 'jyotirmath', 'mana', 'chamoli', 'char dham', 'chardham'],
    title: 'Badrinath closes for winter on 16 Nov 2026, 9:37 PM',
    detail: 'Date fixed on Vijayadashami (20 Oct 2026) in the presence of the Badrinath-Kedarnath Temple Committee. Plan darshan before 16 Nov.',
    from: '2026-10-20', until: '2026-11-16',
    source: 'Tirtha Yatra', sourceUrl: 'https://www.tirthayatra.org/sri-badrinath-dham-kapaat-to-close-for-winter-on-november-16-2026/' },
  { id: 'kedarnath-close-2026', kind: 'closure', official: false,
    match: ['kedarnath', 'sonprayag', 'gaurikund', 'guptkashi', 'char dham', 'chardham'],
    title: 'Kedarnath expected to close on Bhai Dooj, 11 Nov 2026',
    detail: 'Follows the festival calendar; confirm the exact time with the temple committee before travel.',
    from: '2026-10-20', until: '2026-11-11',
    source: 'Shivganga Travels (calendar-based)', sourceUrl: 'https://www.shivgangatravels.com/blog/char-dham-yatra-closing-dates-2026' },
  { id: 'gangotri-yamunotri-close-2026', kind: 'closure', official: false,
    match: ['gangotri', 'yamunotri', 'uttarkashi', 'harsil', 'janki chatti', 'char dham', 'chardham'],
    title: 'Gangotri expected to close 10 Nov, Yamunotri 11 Nov 2026',
    detail: 'Annakut and Bhai Dooj dates; confirm with the temple committees before travel.',
    from: '2026-10-20', until: '2026-11-11',
    source: 'Shivganga Travels (calendar-based)', sourceUrl: 'https://www.shivgangatravels.com/blog/char-dham-yatra-closing-dates-2026' },
  { id: 'kainchi-crowds-autumn-2026', kind: 'crowd', official: false,
    match: ['kainchi', 'bhowali', 'neem karoli'],
    title: 'Kainchi Dham: very heavy weekend and holiday crowds',
    detail: 'Over 50,000 visitors came on the 2026 Gandhi Jayanti weekend and the Bhowali-Kainchi road jammed for hours. Officials are weighing online pre-registration. Go early on a weekday and expect parking limits on holidays.',
    from: '2026-10-08', until: '2026-11-30',
    source: 'NewsBytes', sourceUrl: 'https://www.newsbytesapp.com/news/india/uttarakhands-kainchi-dham-surge-after-hanuman-ansh-sparks-pre-registration/tldr' },
  { id: 'himalayan-car-rally-2026', kind: 'event', official: true,
    match: ['almora', 'nainital', 'dehradun', 'tehri', 'pauri', 'ranikhet', 'bhowali'],
    title: 'Himalayan Car Rally, 19–21 Nov 2026: expect stage closures',
    detail: 'The Uttarakhand Tourism calendar runs the rally through Dehradun, Tehri, Pauri, Almora and Nainital. Expect short road closures and busy hotels on rally days; check local police diversions.',
    from: '2026-11-12', until: '2026-11-21',
    source: 'Indian Masterminds (UTDB calendar)', sourceUrl: 'https://indianmasterminds.com/news/uttarakhand-tourism-calendar-2026-27-239001/' },
  { id: 'adi-kailash-season-end-2026', kind: 'closure', official: false,
    match: ['adi kailash', 'om parvat', 'gunji', 'jolingkong', 'kalapani', 'dharchula'],
    title: 'Adi Kailash yatra season ends in November',
    detail: 'The 2026 yatra runs May to November with a monsoon pause. Late-season permits and KMVN departures thin out as snow arrives; confirm with the Dharchula SDM office or KMVN before booking.',
    from: '2026-10-20', until: '2026-11-30',
    source: 'News Arena', sourceUrl: 'https://www.newsarenaindia.com/states/adi-kailash-yatra-surpasses-last-year-s-turnout-in-40-days/79561' },
  { id: 'lahaul-snow-oct-2026', kind: 'snow', official: true,
    match: ['lahaul', 'spiti', 'kaza', 'keylong', 'jispa', 'darcha', 'sissu', 'atal tunnel', 'chandratal', 'leh', 'baralacha', 'kunzum', 'shinkula'],
    title: 'Early snow in Lahaul-Spiti: high passes shut',
    detail: 'On 15 Oct 2026 the Leh-Manali highway was closed beyond Darcha, the Manali-Kaza road was closed, and Shinkula, Baralacha La and Kunzum were shut to vehicles. Treat anything past Atal Tunnel as weather-dependent and check with police before setting out.',
    from: '2026-10-15', until: '2026-11-30',
    source: 'ETV Bharat', sourceUrl: 'https://www.etvbharat.com/en/state/snow-rain-herald-onset-of-winter-in-himachal-pradesh-enn26101503615' },
  /* AUTO-SCOUT:START  Written daily by .github/workflows/uttarakhand-advisory-scout.yml from
     Uttarakhand news (tools/advisory-scout). auto:true items are always official:false
     ("confirm locally"), expire within 21 days and are pruned by the scout. To remove one
     early, delete it here; to keep one longer, move it above this block. */
  {"id":"auto-20261212-uttarakhand-weather-school-holiday-updat","kind":"snow","official":false,"auto":true,"match":["dehradun"],"title":"Uttarakhand Weather & School Holiday Update: All Schools Closed Up to Class 12 in…","detail":"Jagran Josh reports this. Check with local police or the district administration before you travel.","from":"2026-12-12","until":"2026-12-15","source":"Jagran Josh","sourceUrl":"https://news.google.com/rss/articles/CBMi5gFBVV95cUxQc1dGcnQ1dXlMc1p2QmRLSE0zQXV0VFBOWGVLLVllbWl0cEV4bUR5bWlNd1paTTlYY3Vfb1ctLTctNHVKR09XYWFydVJjVDZ4b3RTZmhxak5Ia1IzV2pacVZDU3RLNEtwZy1yaFdEWng0Z3VHYlpBa21BOGt2cmlEbHhxV1UxT1Q2MXczazdoWTcxSkZaNEZGSUNCTExnV1E1eUZVbEMzVVRTSm1ReklsUDNWMi1ndk9US0pRdEhNQmVaTjB3UDFXZzJEV2JlTkwtVVhRYlV4V3hoLW5XRlVCVlZFamRrQdIB7AFBVV95cUxPUWF1YzVOTjhyVTNDb0YtTjhkdWlrS1JYYXNqajVVM1h4VFV3TjJBRWlPbnpEUDJRcW40VHcwNVliRFhjV2hVczdGUHVjWUtNOVVXT2tfWFZjTU1VMVNLbTdRbUlRSmNqZlA5YW5iTkZDcEtHWEt5Zk44bl9BWGI5MGgyTG9OT0tMeDJwUkY0ZVFRVXVSYTJ2WERCekM0QlExVUZQTnd1UGZXLUR4enR5UkI1bmpiaTZSbERtOHBUSjRqQkJvVXpvZmh0VlM1UmthMm03SGFGY2R5YWV2eXRnVW01X0UtbFVYS0Y1cA?oc=5","checkedAt":"2026-12-13"},
  {"id":"auto-20261212-heavy-snowfall-blocks-roads-to-adi-kaila","kind":"snow","official":false,"auto":true,"match":["adi kailash"],"title":"Heavy snowfall blocks roads to Adi Kailash; trekking and tourism activities suspended","detail":"The Times of India reports this. Check with local police or the district administration before you travel.","from":"2026-12-12","until":"2026-12-15","source":"The Times of India","sourceUrl":"https://news.google.com/rss/articles/CBMi9wFBVV95cUxOcUlfc2tSNjQyX3B2WGJVVEl5TlBicFRkMUlrUkdYTUs0WGtXV204NFp0X3JQNkxteWVRck9uNXJ6eWU5WmxVYUhfbWQwaUxNaGhNNEMzRDh2T0ZWT2JmWHRXUEhEYnA0MGg2OXBvWXNiNldTYXp0bExlc0FHcEplUVoyV2kxZkJMaHdNNlE5YkZYcTJORjlOZ0Z3azdaOGRtSmFaUTE4VlpRYTJqY3JReTdhSE5heUhNa2RHY0U3ZzlHdTJZdUxHM25NOVV6SDZKaEh3NGFQa3pmSHVEakpodUxPczRkZHJQOUJ2N0VacWkyM1pxN2hr0gH3AUFVX3lxTE5xSV9za1I2NDJfcHZYYlVUSXlOUGJwVGQxSWtSR1hNSzRYa1dXbTg0WnRfclA2TG15ZVFyT241cnp5ZTlabFVhSF9tZDBpTE1oaE00QzNEOHZPRlZPYmZYdFdQSERicDQwaDY5cG9Zc2I2V1NhenRsTGVzQUdwSmVRWjJXaTFmQkxod002UTliRlhxMk5GOU5nRndrN1o4ZG1KYVpRMThWWlFhMmpjclF5N2FITmF5SE1rZEdjRTdnOUd1Mll1TEczbk05VXpINkpoSHc0YVBremZIdURqSmh1TE9zNGRkclA5QnY3RVpxaTIzWnE3aGs?oc=5","checkedAt":"2026-12-13"},
  {"id":"auto-20261212-heavy-snowfall-in-j-k-uttarakhand-two-fe","kind":"snow","official":false,"auto":true,"match":["badrinath"],"title":"Heavy snowfall in J&K, Uttarakhand: Two feet of snow in Badrinath; dense fog in Bihar,…","detail":"Bhaskar English reports this. Check with local police or the district administration before you travel.","from":"2026-12-12","until":"2026-12-15","source":"Bhaskar English","sourceUrl":"https://news.google.com/rss/articles/CBMiuAFBVV95cUxPSDRyX3B0UWwyVW42Ql9ybVpZdVBZRC1QRDNuLXQwNGM3RzRXVTZ1cDV3ZV9Rc05DMjdKYl9IMmhZbEg5LXljeEdueHZZVkhJUi1PenpHZWk1blRoX0RFWk5IRGpRYVc3cExVUE45ZXN6aW1zdEJiYlY0bjVRS3U3S2NOMGgyYklWcm85M3BFeGdBRlo4WWdRTjJUTk41OFhyLWlHNjlFWm9wMHp3UFFfUzllVng4QlNU0gG-AUFVX3lxTFBMdDB4bkEzZHFJMjdCSTd2bTk0eUR2bm90UHF0QVRWWDRKUmNfajVHSjUwYlhoUndvaUlRdjFXZWlGV0JoYzA2VkpGOV9XMFUtQ1NaRS1Ca0hQcGpsLWMyTjZZQ3hIdUpMdlRBNFdVSTJ0a2RGQmJ6YWtLQ0F4SExvdDZUSzFmSzREUmFORUt5dDd6QTdKMFlKODN2RXV2SHNQWlNDODIxOTNON2hocTN5dTFNcE9RVnBlbVBqUnc?oc=5","checkedAt":"2026-12-12"},
  {"id":"auto-20261211-avalanche-blocks-uttarkashi-link-road-as","kind":"road","official":false,"auto":true,"match":["badrinath","uttarkashi"],"title":"Avalanche blocks Uttarkashi link road as Badrinath gets over two feet of snow; schools…","detail":"The New Indian Express reports this. Check with local police or the district administration before you travel.","from":"2026-12-11","until":"2026-12-13","source":"The New Indian Express","sourceUrl":"https://news.google.com/rss/articles/CBMi2AFBVV95cUxQZmlmZFQtQ05sYmoyMEpfdjdKQllfeFZ1RlpodmZBQ093MTZvanpnU2pyZHo1TXphUlpaNVF6UDJXaEhaQ2Y3T1N1bjhIOXViR2ZWdU1WNzlab0p4OGtFRUliaVhtSHE5eTdfRUk2aEdoWjNBM0pFdGs4ZXlaTHc2R3dTcUxXbjR3NTg2VWpNal84VWo3QlVMNDBYU2pfcTZ5ZVJyaVpST0I3c0ZkeGxodGs1WTdfNERUaXczeS1QbHR3bFRQeWxzV0Jla01lVkw2bjZiUlpHVkrSAeYBQVVfeXFMUHFZS2ZIVkJzYzVHaHFqYkdHc3dQdUxWaEVON1BVYUZCeUphN01waTl5S2hPQ2h0cHhvd0NJUzFmczVJZUJ4cjRWLU9oclA0VGhudzJKUndTR2otd1F0eFVkWUFoVnp6WFlMWGpIOUxuamJ2YU8xcHJTOEE0QjVqMzBUUWdUQzdDcG85cFYyZGluLThwdjdMMkc3S3QwdUEzNnR3UU5Wd1E3MFJPMHJXTk1HSUlzZFVJdUNvc1V5cVoyZTEzSlZJOVlObHNJMUp0UENUbkFPcVNWc2l1LVI4d08xaWtkYmc?oc=5","checkedAt":"2026-12-11"},
  {"id":"auto-20261210-heavy-snowfall-blankets-gangotri-dham-ke","kind":"snow","official":false,"auto":true,"match":["kedarnath","gangotri"],"title":"Heavy snowfall blankets Gangotri Dham, Kedarnath as temperatures dip","detail":"Telangana Today reports this. Check with local police or the district administration before you travel.","from":"2026-12-10","until":"2026-12-13","source":"Telangana Today","sourceUrl":"https://news.google.com/rss/articles/CBMimgFBVV95cUxNbWR6Z2NMZFBKSVhXMXRvRm1vcjEwQXpLZ21rb2MtNzZVeTdiMzBnaF9NUkRRTXdxbXRDUnYwSnM0NnJjbUVsRi1yQlZSS2VESTdGV09HVkhzMkg5dkhUVXZkSVlZNzZGVHdRcndUMnZMRVVYNlNpMWJ4VVlvYzNmQ3JaTkdNc1VucFhBWlNOWEVUamdFSndVWVVR?oc=5","checkedAt":"2026-12-10"},
  {"id":"auto-20261204-online-permits-for-adi-kailash-yatra-sus","kind":"closure","official":false,"auto":true,"match":["adi kailash"],"title":"Online permits for Adi Kailash yatra suspended over cold weather","detail":"The Times of India reports this. Check with local police or the district administration before you travel.","from":"2026-12-04","until":"2026-12-18","source":"The Times of India","sourceUrl":"https://news.google.com/rss/articles/CBMi3AFBVV95cUxOSlBuS2d2dW03YndLbTdyYTZIcW1ldjhSUUpITC1HN2duRTBNU0psalZjOEs0UHI1MDJESXJubXpxMEV2eUdLclpfNFhEZzZXZ0w4MkcySk9YeHNUU1hIdkxEU3dxUEx0czI5Z0JQeHFnWFdxVGptVlJET1liMkI0WTdXclgyZnVVdE1TYlBHYWMwNDY1b0VBN3pvbWk3MERtWTYtSnd1Q0pBTU85OUpkR2JWOFZWVnViRFhXUjdOYURiMXhXUnJoVXlQZzVyczVkaUF0SmtTMTV6OGJr0gHcAUFVX3lxTE5KUG5LZ3Z1bTdid0ttN3JhNkhxbWV2OFJRSkhMLUc3Z25FME1TSmxqVmM4SzRQcjUwMkRJcm5tenEwRXZ5R0tyWl80WERnNldnTDgyRzJKT1h4c1RTWEh2TERTd3FQTHRzMjlnQlB4cWdYV3FUam1WUkRPWWIyQjRZN1dyWDJmdVV0TVNiUEdhYzA0NjVvRUE3em9taTcwRG1ZNi1Kd3VDSkFNTzk5SmRHYlY4VlZWdWJEWFdSN05hRGIxeFdScmhVeVBnNXJzNWRpQXRKa1MxNXo4Yms?oc=5","checkedAt":"2026-12-05"},
  /* AUTO-SCOUT:END */
];
if (typeof module !== 'undefined' && module.exports) module.exports = { RW_CONDITIONS: RW_CONDITIONS, RW_CONDITIONS_CHECKED: RW_CONDITIONS_CHECKED };
