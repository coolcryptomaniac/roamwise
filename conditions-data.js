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
var RW_CONDITIONS_CHECKED = '2026-12-30';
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
  {"id":"auto-20261229-uttarakhand-yamunotri-gangotri-dhams-tur","kind":"road","official":false,"auto":true,"match":["gangotri","yamunotri"],"title":"Uttarakhand: Yamunotri, Gangotri dhams turn white under fresh snowfall; National…","detail":"ANI News reports this. Check with local police or the district administration before you travel.","from":"2026-12-29","until":"2026-12-31","source":"ANI News","sourceUrl":"https://news.google.com/rss/articles/CBMi_AFBVV95cUxOZHNwNDJlQzVzWWxfaTgxYnlzOHNDSDc3THlVNmlfU0lZR181cTl0ZHVNd3JVUFhGd24tSmxzenVOSFQxUEN5SUhLYllPUnFVRHZXQXAxZXBObDEwVmhJMEl6RGtUdHcxakhNTVNnXzdvTGZDNzhFcGpkMm9uUHlENER0bllsN2hfSTFDV0pKdmRJZGp5LVNmMm5FR1dXdXdzb285d2VtQVY5Z0tLVmlBSFhpa3BaTWNTY0V5Tm9EQm1NZUtFUUExb3pQa0tsVzZDQ0NnSHpzQWY0V0YxR2l0ZkppMjVzTFhhZkxmMFNKWU5WdG13MVdJQzRKQXc?oc=5","checkedAt":"2026-12-30"},
  {"id":"auto-20261229-mussoorie-gets-heavy-rain-and-hailstorm-","kind":"snow","official":false,"auto":true,"match":["mussoorie"],"title":"Mussoorie Gets Heavy Rain And Hailstorm; Tourism Sector Upbeat Over Likely Snowfall","detail":"ETV Bharat reports this. Check with local police or the district administration before you travel.","from":"2026-12-29","until":"2027-01-01","source":"ETV Bharat","sourceUrl":"https://news.google.com/rss/articles/CBMizAFBVV95cUxOQ3ViS0ZCcVZLS21Qb1lWdkZSWHMyMnJDd00zRVZCMjZXWHpKeDFXTHQ2TTBwTEJtYWtDUkdpQkh4am5tTEV0aTNoWWliM2lONlBYbTd2Uy1PWG1NcWdJSnJHSFNuNkhYOG5vUVF5dlAyS0pRbGNSWXlqekJVX1JtZmMzbk51TEJfOGdZR0hOY1doRTZDZDh1Yzkzd0E5ZUFuRnF4VzdJQkRRUGpXQV82aWVlQ1ctWWpFLXhXUzMzSGstNVBrVmJLMkdxN2bSAdIBQVVfeXFMT3pSTlJOaGxWTHFrUS13V09LR1B6RUM0YWFpeWo4aGxiSUZndGdKd3FFMTJkZzZKc3c2b2diZXNtX21ZVnRKRHVTbDREUHRqdGxUOTRpazgxNndIU0RielNwY0lEbWZCcDQ3NTZFR05pTkZoVmtSNi1mejVnYUJPbThsa0o4d2RiTldwT0NpLWhiUEJxeFBkVVpodlZKNEtmNHJ3aHF6Wk5wcmIzZ2gtWk1xTUtHV19pNmlDRVV6R25kYXNlanhBMDBjOFhXcVNJOXBB?oc=5","checkedAt":"2026-12-30"},
  {"id":"auto-20261229-fresh-snowfall-blankets-yamunotri-and-ga","kind":"snow","official":false,"auto":true,"match":["gangotri","yamunotri"],"title":"Fresh snowfall blankets Yamunotri and Gangotri dhams","detail":"The News Mill reports this. Check with local police or the district administration before you travel.","from":"2026-12-29","until":"2027-01-01","source":"The News Mill","sourceUrl":"https://news.google.com/rss/articles/CBMijgFBVV95cUxQam4yWkxuQXFpaVRqWUJfdjJKS3l5YlNyUnVXbGRqRmVIeVJvNGppYnp5em5NXzk3ZUREZzEyczNvVUVwR3NOQ1pPVURzRGlpck1BZEdlZHpQWld5ck9kcGsybExsazFsN3dSQS1hcVd4LS1YSmRhLW5Yb25kTG0wT29VNXBpbWRMZlozY1N3?oc=5","checkedAt":"2026-12-29"},
  {"id":"auto-20261228-uttarakhand-mod-releases-over-rs-138-cr-","kind":"road","official":false,"auto":true,"match":["dharchula","gunji"],"title":"Uttarakhand MoD releases over Rs 138 cr to repair landslide zones on Dharchula-Gunji…","detail":"The Week reports this. Check with local police or the district administration before you travel.","from":"2026-12-28","until":"2026-12-30","source":"The Week","sourceUrl":"https://news.google.com/rss/articles/CBMi7gFBVV95cUxOd3NoWm5Scm9vOUtSZ3ZZZk9yemk4Zk5oLThfU2djX1A5cGgxMUg4Sk1uZFFZN0lmSm5UUGhCdDVFelNYcnZPaEJ3bnNWZDNQQXM3bHJnTjhBQmdoN05aV2F2dmxuOEQwSG5TeWJfTldpdDVrLXdHMTNwMkdCU21jNU9HTFAyVDhFcjZuNmhFTzNIdlRwbDU3b0wwbDR3dzNTXzVEMEJYME5Sb3FsQTJJQ2pRWDF4Qy1pT2hoTkc3Q1FFMHpsZXdpYW9uZ2RTZ0pLc3NiRmhxSWdPQ2V1ZGY2RUdsdVhTaDdRUE5PS0pn0gHzAUFVX3lxTE1QVWoyakZKUTlHNXpXeGZMTHp5WWVWUU1GRFVQT2xCRFVUNHBqTzh6THdDazByMmZLcW1yNUN0LUpGVTY2QlZ4OV9KLVRUNEUwdFhqbGEtSUFPU0gxVXcwaHhVZllhbXYzWWV1WXFRRXE5Q0dNby1MY2FEMHhKS2Y3RVdUUmZMV3dQLVhiUl9VaWdVZWtEbnF4N0Z5ZUpfVXNRMUlzNGJxSm9hYTA5Z29KUzlCOVlQc1FWdkhLS0hqak5XZUpoRDMxS1dlbWRDbExPNThxRk5QUTlmeWJNZW8zRVcwVk5TeWxialh4aDBkTVdhUQ?oc=5","checkedAt":"2026-12-29"},
  {"id":"auto-20261227-advisory-issued-for-chopta-tungnath-othe","kind":"snow","official":false,"auto":true,"match":["chopta","tungnath"],"title":"Advisory issued for Chopta, Tungnath & other tourist destinations amid snow | Rain &…","detail":"Inshorts reports this. Check with local police or the district administration before you travel.","from":"2026-12-27","until":"2026-12-30","source":"Inshorts","sourceUrl":"https://news.google.com/rss/articles/CBMiugFBVV95cUxOSmFOcGRwa0lsX2l2eWpvTjlSc2R5a0pWdjJtQXpETG9kNXNrdDBTQkxjM3lnWktYYVdFUUtwRHZGb0U0aENTNGh2ZFRrUmNoUzJWcVpnVG9wYjJ4cU1oTHRiaEhzMjVURGFmb2F0SXpYNGUzYm10ZHpuSWxUa3JYSXU0YlpPM3ItdGRoSThsdlB3LWJhUDhpM19Od0J2Z3ZCTU5PTWo1WFcwdFJpcjk1SUpveUxLaUhITnfSAb8BQVVfeXFMTk5VVEZfcXRNc25PSzhwVzlfaXdLVXNxWXNYMXR3LTQ4dVc3WDZnVElTTXJFT2FFcUhBRWJELXMyVTNuQVIwZkg2VmxMMGNheUNRLV9rd0huWmpfUUVGSXd6MmN0MHRJX1B1alMyNlYxcVdsclhQcFZCS2M2VE9uX1dxX3gwdjJUQW1YQkVOQUlBVjc3V0VQTmdlVUo4N1RkdmJsLTZ5YW81cG9TOHBDYklCNWNSbHhOcEJJbk53ZUk?oc=5","checkedAt":"2026-12-28"},
  {"id":"auto-20261228-not-just-sonamarg-and-auli-19-places-in-","kind":"snow","official":false,"auto":true,"match":["auli"],"title":"Not just Sonamarg and Auli, 19 places in India to experience snowfall in winter","detail":"India Today reports this. Check with local police or the district administration before you travel.","from":"2026-12-28","until":"2026-12-31","source":"India Today","sourceUrl":"https://news.google.com/rss/articles/CBMi3wFBVV95cUxPTUs0aXZBQVNQS0hVdmdUWk16M0didEx1RVV4cGE3ZEl2TzF4eFk2LV9NSTNrdVQ0cmRQQkNBNW1mR3IxNnNxUFFwMzEtb1N1MTJVUnhTWkJERktpN0ExQXJVdEF4aWQyQ2tza2hfdUZyeWxrY2ZXcUNPLUlhc3A1dFBQSUNnMDFkeEVFZUt0cUJlQmkxZzJQMDU0S21oZnJOZTdpZGROMVB0VmttUVExdTdNQ3hkMHMxZHVUQm5wN2hfeERVTkNQa1o1QXRlM1NUQXl4X0hieWY2N1J2N3d30gHkAUFVX3lxTE9GRDRtWUk2UHEyVFE5aWtoVWF0QzliV1BsSFdtZUllUG1QeVYxTnlqdVlLX0VyTFNqakpIVFkwZ2hzTXFmNlBYQnU3NkgxMUM2OEw0SnZfTFV6N3JRREM2V240Y1NhVDlQQnJoa1FOLVplNGxNa09pdzdyY3FkQWF3Ym54MXRiOFRlcjMtWjBrN1hTazZ6eXBLVWF4VF9DSHJ0dGNjWktHeVEwSzB0X1Q1ZXZxOXJlckRTYlBDWTBGbVB3NmVCN25iVkwyeVBFeEtjUmlOdnhpckF3M3NRODZ6a3NKRw?oc=5","checkedAt":"2026-12-28"},
  {"id":"auto-20261227-cabinet-minister-subodh-uniyal-gets-stuc","kind":"crowd","official":false,"auto":true,"match":["mussoorie"],"title":"Cabinet Minister Subodh Uniyal gets stuck in a traffic jam in Mussoorie, arrives late…","detail":"Garhwal Post reports this. Check with local police or the district administration before you travel.","from":"2026-12-27","until":"2026-12-30","source":"Garhwal Post","sourceUrl":"https://news.google.com/rss/articles/CBMi1AFBVV95cUxPZkt2eVhqcVNTenp6U3BBUjlHWkxDV05Ba3d4TnFmLUVRdVNpTnExZm1rczNjQmczUzJnc1c4Z3B5QXpUWXhBelU1bWdxVXgwaWZERU1mcmdMTXg2WWZtWHBMWVAwckFyV0FXMV9TcGxUaWZxODNLYWFCN29QQnJzelRYY2hCVzlXVDFCQnBCbDBtRE5BU3ZLLWlTN2hXMTNhNWU3TkZuOTJTanpwMHlFRHl0YndKWFhTYl9LeWFXSlh6Rm9VS09nbmNuMm9sSVRpanIxTw?oc=5","checkedAt":"2026-12-28"},
  /* AUTO-SCOUT:END */
];
if (typeof module !== 'undefined' && module.exports) module.exports = { RW_CONDITIONS: RW_CONDITIONS, RW_CONDITIONS_CHECKED: RW_CONDITIONS_CHECKED };
