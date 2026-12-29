# Opt-in trip safety emails — founder/Claude handoff (29 Dec 2026)

Additive pilot; existing booking and region-follow alerts are unchanged. No billing, payment,
entitlement, auth-provider, Firebase rule, or Worker binding changes. **No production mail is
enabled by this PR.** The founder should review preview counts and free-quota capacity first.

## What travelers and creators can do

Open RoamWise Settings > Travel safety emails or Creator Studio > Travel safety emails.
Enter destination, district, state, start and end (within 90 days). Explicitly consent to email.
You may explicitly look up the destination in the existing geocoding portal, check the displayed
match, and save an approximately 11-km forecast area. You can separately share a one-time
coarse current location for 24 hours. No background tracking, no precise location, no SMS, no
marketing, no automatic enrollment from bookings, creator applications, or past searches.

The Worker verifies the signed-in Firebase token, writes only an owner-scoped server collection,
and rechecks current verified, enabled Firebase Authentication identity before sending to that
account's current email. Never trusts arbitrary profile email or a client-supplied recipient.
No public reads, no new client Firestore rules; existing deny-by-default applies.
Settings Stop immediately deletes the trip and location. Emails include a signed scoped
unsubscribe link, with confirmation on GET to prevent scanner-triggered deletion. POST stops
only this subscription. Account identity (UID) and trip data are saved until the trip ends;
hashed delivery markers expire after 120 days (no email, coordinates, message text).
The hourly cleanup deletes expired records and clears current location using conditional
Firestore updateTime preconditions to avoid undoing a concurrent opt-out. A backlog can delay
physical cleanup; expired data is never eligible for matching. No user data enters model prompts.

## Sources and safety

* NDMA SACHET all-India public RSS discovery: existing `live:alerts:v1` snapshot.
  RSS titles are NOT alerts sent to customers. Fetch only exact canonical NDMA
  `FetchXMLFile?identifier=...` links. Require Actual/Public, alert/update, explicit expiry,
  severity Moderate/Severe/Extreme, certainty Possible/Likely/Observed, English source
  wording, overlapping trip dates, whole-word district AND state in authority/area.
  Suppress referenced alerts for updates/cancels in the fetched batch. Do not reuse stale
  XML after provider error. Conditional requests reuse ETag/304 with one bounded KV cache
  write per run. The actual 29 Dec 2026 NDMA Uttarakhand weather bulletin was read and its
  XML fields/canonical URL confirmed. The full live end-to-end Worker path is not tested.
  District names are conservative; LGD/polygon-only and non-English notices may be missed.
* Existing RoamWise source-dated conditions feed: only explicit official=true, non-auto,
  government-hosted HTTPS source with real date validity, checked within 7 days and exact
  Uttarakhand region overlap. Closures, weather, transport, restrictions and useful
  official information can qualify. Political or public safety disruption is eligible
  only from attributable official notices meeting these rules. No political sentiment
  predictions, scraping of private communications or assertion that a location is safe.
  Other-state road notices are not covered by the existing static feed.
* MET Norway forecast (existing licensed/cache-backed forecast, 5 days) for optional
  destination/current coarse cell, high-impact flags only, only fresh data intersecting
  trip dates/current day. Approximate weather is labelled, never a high-altitude route
  forecast or certified warning.
* AI: the existing advisory scout can assist official source discovery, but unverified
  AI-picked news cannot trigger this feature. Optional source-only Workers AI picks
  **one** additional allowlisted logistics reminder; it cannot invent facts, classify
  parties, change timing, decide eligibility or suppress source instructions. Default
  OFF, requires explicit tripSafetyAI=true AND BASIC_AI_ENABLED=true AND existing model
  binding/config, and at most one classification per live run. Never enable while the
  provider's zero-cost allowance is unverified. Deterministic templates are the fallback.

[NDMA feeds](https://sachet.ndma.gov.in/CapFeed) ·
[CAP interpretation](https://sachet.ndma.gov.in/docs/CAP_XML_Structure_and_Interpretation_Guide.pdf) ·
[Mandatory ETag integration guide](https://sachet.ndma.gov.in/docs/Integration_Guide_For_Agencies.pdf) ·
[MET Norway terms](https://api.met.no/doc/TermsOfService)

## Rollout

1. Claude: run `npm test`, `npm run check`, and actual app Settings + Creator Studio
   signed-in browser/Android checks in staging. Verify CORS/CSP, worker route, private
   collection deny-by-default, IAM permission for read-only verified-email lookup, Gmail
   relay configuration, and retention. Do not alter IAM/billing without approval.
2. Founder-only POST `/admin/travel-alerts/preview` (Firebase admin bearer); returns
   aggregate counts and backpressure, no recipients or precise location. No sends or
   delivery markers. Set `config/tripNotifySettings.tripSafetyEmailMode = "preview"`
   only after initial review, then monitor actual service quotas. Omit or set "off" to
   disable matching and delivery (cleanup continues).
3. Set "live" only after a verified zero-cost pilot proves consent, identity, urgency,
   privacy, and delivery. Requires pre-existing Gmail relay and EMAIL_UNSUB_SECRET;
   no paid fallback. Live sends atomically claim a per-user alert mark first; provider
   cap/not-configured is deferred; uncertain failure is not automatically retried.
   No email sent in this work.
4. Pilot intentionally bounded: 100 subscriptions (matching pauses if exceeded), up to
   4 CAP documents/run, 3 distinct forecast cells, 6 alert dedupe checks, 2 emails/hour,
   rotating scan order; cleanup at most 2 per collection/field per run. This is NOT
   emergency broadcasting or comprehensive real-time coverage. Backpressure means
   alerts can be missed before expiration. Increase only after measuring actual
   free-tier quotas and dedicated scheduling; current shared Worker cron already has
   other workloads. No paid spend. Production account/service availability not verified.

## Tests performed

`node --test tests/advisory-alerts-run.test.mjs tests/travel-safety.test.mjs tests/live-conditions.test.mjs tests/trip-alert-email.test.mjs` — 28 passed.
New JS syntax checks passed. Tests mock Firebase, mail, and provider data; no real
recipient contacted. Full repo checks require the complete checkout (large public atlas
and unrelated assets not fetched in this sparse checkout); CI and Claude must complete
them before merge. No live email, production deployment or merge performed.
