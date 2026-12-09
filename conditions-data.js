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
var RW_CONDITIONS_CHECKED = '2026-12-09';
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
  {"id":"auto-20261208-fresh-snowfall-covers-badrinath-dham-in-","kind":"snow","official":false,"auto":true,"match":["badrinath"],"title":"Fresh Snowfall Covers Badrinath Dham In Uttarakhand","detail":"The Times of India reports this. Check with local police or the district administration before you travel.","from":"2026-12-08","until":"2026-12-11","source":"The Times of India","sourceUrl":"https://news.google.com/rss/articles/CBMi0AFBVV95cUxQXzU1SW1qS01EcWRFZmdTZE1JZmIwX0JSNUxPd0pJb0hLVzFrWm5oRXV0UEhfS19yYnU2d2RnT0V0NXJJZU5oc04wVkZvNzRQamVvQXR5YWgtR1Q3WmM1VGowWHF5bndqejdTdDZzS0YxNFhZTWV0WXMyTzNCLW1uWXpfY3RRaE1lN2JOUGVFWWVJcmlwaVM3Y0VuN2daYVlBYnpqY3hjbnJfWFhlVkxONzRxU2xZUkM5eVVSX185c2hia2VqcnJfbXFfSk55T3pO0gHQAUFVX3lxTFBfNTVJbWpLTURxZEVmZ1NkTUlmYjBfQlI1TE93SklvSEtXMWtabmhFdXRQSF9LX3JidTZ3ZGdPRXQ1ckllTmhzTjBWRm83NFBqZW9BdHlhaC1HVDdaYzVUajBYcXlud2p6N1N0NnNLRjE0WFlNZXRZczJPM0ItbW5Zel9jdFFoTWU3Yk5QZUVZZUlyaXBpUzdjRW43Z1phWUFiempjeGNucl9YWGVWTE43NHFTbFlSQzl5VVJfXzlzaGJrZWpycl9tcV9KTnlPek4?oc=5","checkedAt":"2026-12-09"},
  {"id":"auto-20261209-uttarakhand-weather-alert-imd-issues-rai","kind":"snow","official":false,"auto":true,"match":["nainital","dehradun","mussoorie"],"title":"Uttarakhand Weather Alert: IMD Issues Rain & Heavy Snowfall Warning For 5 Districts On…","detail":"The Sunday Guardian reports this. Check with local police or the district administration before you travel.","from":"2026-12-09","until":"2026-12-12","source":"The Sunday Guardian","sourceUrl":"https://news.google.com/rss/articles/CBMi0gJBVV95cUxNRnVWeFREQU9hN0k0WEl2N2h2bGNjcEg4cDk3TF9EeW0tUXpRMDJrY0p1Zk5FRnhyRlJ3ZHRHUlJseFBIY0hnQVBBYk5sYm1VRG1oeGdYeElvaFBBTEQwZzJDWG40R2RqRDE4djhReDRfTFlzZ1BrX2RSc3J0XzRBWFlSZkI4bGxteW1lNUtneFA1ZWRqa241VWx4QU5xa25EOHc3b3RZZlJ1VTg1UjZSS3lOaC1MVF9RdUtmMnhwSWdYd0lQekJhaDRmQXk2TlFLSU5qOUkxal9od1U3VTZtY2FsR1pENEUtS1BCbEtFdFN0bXMxUDNrVDBMc0lpYzVEU3VmMFhzOFdrQjVZclFTUm9pLTliSlZGRE9nYWhwejFZaF9ZMlhIUm5DME9uUEsyVmdGWkkxYXJ4eG1oNW90UjcyZVhwSnR5NnBYOHhHMTJ6UdIB0gJBVV95cUxNRnVWeFREQU9hN0k0WEl2N2h2bGNjcEg4cDk3TF9EeW0tUXpRMDJrY0p1Zk5FRnhyRlJ3ZHRHUlJseFBIY0hnQVBBYk5sYm1VRG1oeGdYeElvaFBBTEQwZzJDWG40R2RqRDE4djhReDRfTFlzZ1BrX2RSc3J0XzRBWFlSZkI4bGxteW1lNUtneFA1ZWRqa241VWx4QU5xa25EOHc3b3RZZlJ1VTg1UjZSS3lOaC1MVF9RdUtmMnhwSWdYd0lQekJhaDRmQXk2TlFLSU5qOUkxal9od1U3VTZtY2FsR1pENEUtS1BCbEtFdFN0bXMxUDNrVDBMc0lpYzVEU3VmMFhzOFdrQjVZclFTUm9pLTliSlZGRE9nYWhwejFZaF9ZMlhIUm5DME9uUEsyVmdGWkkxYXJ4eG1oNW90UjcyZVhwSnR5NnBYOHhHMTJ6UQ?oc=5","checkedAt":"2026-12-09"},
  {"id":"auto-20261206-tourists-thrilled-as-fresh-snowfall-cove","kind":"snow","official":false,"auto":true,"match":["munsiyari"],"title":"Tourists Thrilled as Fresh Snowfall Covers Munsiyari in Uttarakhand","detail":"Asianet Newsable reports this. Check with local police or the district administration before you travel.","from":"2026-12-06","until":"2026-12-09","source":"Asianet Newsable","sourceUrl":"https://news.google.com/rss/articles/CBMizwFBVV95cUxNd2ZHYTVUdC1uSjVzLW4wV2s3V2g3X21ETXR2TE5mYlprc3hxWlFsZ3ZRay02UF9QcU1qNmRyejFCb1cyS2VMaVk0LVh2NDJwMjlINE8zZ0M4aGVEZWs5MTRPWTd3VzlqMk96b09wTjB0bEU1LUswcERMLUVoSTQ2U1J4eG1JTVJkWm1saXRkTU5xU2xveWk5N2pUV0RmZWxkNm52dGwzRk16ZXY5Qm55LUFqWXItZGw2NG03bWNkM2JILUhpQ091blVDWFN6WDTSAdQBQVVfeXFMUExDdlBaSWlDZ0p6bDU3TERUdEdHV21YVmJVc2lnVmpESFR1Nk9Sb0RiSEFvWGZ1ZjduMEU3SlNNZV9wcXU4aFlMSmgwemlna1h0elUwYnh5Y08xY3VDX0dtZzZ1R2pYLWl3UVN5Y3ZUQU56SmhhdV9SVzA5a0d2SVVRUDRLQ1Z3VFBMNUFrcU5ZYjhBVlJ6OEE5NUo2V0tjNUs0bnZITEpySi1DWGNlZmxYbXdSVVNycklzQUJGbmNUSVBEcUxFSEl3bXNOeUx0UXNYSHI?oc=5","checkedAt":"2026-12-07"},
  {"id":"auto-20261204-online-permits-for-adi-kailash-yatra-sus","kind":"closure","official":false,"auto":true,"match":["adi kailash"],"title":"Online permits for Adi Kailash yatra suspended over cold weather","detail":"The Times of India reports this. Check with local police or the district administration before you travel.","from":"2026-12-04","until":"2026-12-18","source":"The Times of India","sourceUrl":"https://news.google.com/rss/articles/CBMi3AFBVV95cUxOSlBuS2d2dW03YndLbTdyYTZIcW1ldjhSUUpITC1HN2duRTBNU0psalZjOEs0UHI1MDJESXJubXpxMEV2eUdLclpfNFhEZzZXZ0w4MkcySk9YeHNUU1hIdkxEU3dxUEx0czI5Z0JQeHFnWFdxVGptVlJET1liMkI0WTdXclgyZnVVdE1TYlBHYWMwNDY1b0VBN3pvbWk3MERtWTYtSnd1Q0pBTU85OUpkR2JWOFZWVnViRFhXUjdOYURiMXhXUnJoVXlQZzVyczVkaUF0SmtTMTV6OGJr0gHcAUFVX3lxTE5KUG5LZ3Z1bTdid0ttN3JhNkhxbWV2OFJRSkhMLUc3Z25FME1TSmxqVmM4SzRQcjUwMkRJcm5tenEwRXZ5R0tyWl80WERnNldnTDgyRzJKT1h4c1RTWEh2TERTd3FQTHRzMjlnQlB4cWdYV3FUam1WUkRPWWIyQjRZN1dyWDJmdVV0TVNiUEdhYzA0NjVvRUE3em9taTcwRG1ZNi1Kd3VDSkFNTzk5SmRHYlY4VlZWdWJEWFdSN05hRGIxeFdScmhVeVBnNXJzNWRpQXRKa1MxNXo4Yms?oc=5","checkedAt":"2026-12-05"},
  /* AUTO-SCOUT:END */
];
if (typeof module !== 'undefined' && module.exports) module.exports = { RW_CONDITIONS: RW_CONDITIONS, RW_CONDITIONS_CHECKED: RW_CONDITIONS_CHECKED };
