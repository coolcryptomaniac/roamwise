# Self-onboarding hub (`/onboard/`)

One link per person. After it is sent (email or WhatsApp) nobody at RoamWise has to touch it unless the
system flags a real problem.

## Roles
creator · artist · guide · transport · food · operator · wellness · artisan (craft and local goods) · service (photographer, rental, other) · organiser · brand · campus — all defined as
data in `roles.mjs`. `property` points to the older, already-automated `/partner/join/` flow (self-listing,
property MOU V4, payouts) instead of duplicating it. Adding a role = one entry in `roles.mjs`.

## What happens, end to end
1. **Link** — `/onboard/?role=guide&n=Name&p=98…&town=Almora&src=tag` (or `/join/`, which defaults to creator).
   Build links on `/admin/onboarding/` (copy / WhatsApp / email buttons).
2. **Form** — sign in (Google, or email + password with a verification email; both free Firebase Auth), then
   identity → business/tax → role details → plan, payouts, documents. Drafts autosave on the device
   (never payout details). Validation runs live with the same `core.mjs` the Worker uses.
3. **MOU** — rendered from `mou.mjs`; ticks unlock only after scrolling to the end; typed name must match the
   full name. RoamWise's seal, "Mohit Pandey, Founder" and the date are filled automatically. The Worker
   re-builds the MOU with the **server** time, hashes it (SHA-256), stores the executed HTML in R2
   (`RECORDS: onboarding/mou/<id>.html`) with IP, browser and the verified sign-in email as evidence.
   Valid as an electronic record under the IT Act 2000 s.10A. Hindi summary included.
4. **Automatic decision** (`core.decide`):
   - `live` — low-risk roles, everything checks out
   - `live_unverified` — regulated roles (guide, transport, food, operator) listed as "New"; the Verified
     badge needs documents + one tap on the admin queue
   - `verify_email` — goes live by itself once the email is verified
   - `review` — only real flags: phone/profile already used by another account, third-party payout account,
     private car offered for paid trips. The founder gets one email.
5. **Emails** (branded, signed Mohit Pandey, Founder): welcome + signed-MOU link, receipts, refunds, stage
   changes, reminders (email verify day 1/3/7, documents 2/5/10/20, payouts 3/10, unpaid checkout day 1).
6. **Payouts** — UPI or bank go to KV `payee:<slug>`, the same record the stay payout engine already reads
   (never Firestore). Auto-transfers start when `PAYOUTS_AUTO=true` + Cashfree Payouts keys are set;
   until then the founder gets a "mark paid" link per payout, as today. Creators, artists and campus
   ambassadors are capped at ₹10,000 a month (stated in the MOU).
7. **Paid plans** — price only from `priceFor()` (code defaults + Firestore `config/onboarding`). Cashfree
   checkout; activated only when `GET /pg/orders` confirms PAID with the same amount (webhook or return page,
   idempotent). Each payment writes `payments/<order>` so the daily invoice sweep issues the GST invoice.
8. **Refunds** (`core.refundDecision`, all automatic through Cashfree): cancel within 7 days before the benefit
   starts → full; duplicate payment → full; payment for a closed application → full; benefit not delivered in
   7 days → full; benefit already started → admin queue; after 7 days → politely refused.
9. **Daily cron** (`runOnboardingDaily`): reminders, expire unpaid checkouts after 24 h (checking Cashfree
   first), unlist regulated partners still missing required documents after 30 days, end time-limited plans,
   retry failed refunds.
10. **Deletion and deboarding** (`retention.mjs`, `worker/handlers/onboard-erase.js`, daily cron): leaving unlists at once. If the partner also ticked "delete my data", nothing is erased for 7 days (cooling-off, refund window). Then, unless a payment or refund is open or a `legalHold` is set, the profile, CRM copy, documents, photos, payout details and the role in `meIndex` are erased and the profile is replaced by a **tombstone**: ids, role, dates, MOU reference and hash, order ids. No name, phone, email, handle, address or payout detail. The executed MOU file (R2, and the Drive copy) and payment/invoice records are kept `RETAIN_YEARS` (8, a default for the CA to confirm), then the MOU file is deleted and only id + role + date remain. Properties keep their own admin-reviewed deboarding in `/partner/` (open bookings and settlement must clear first).
11. **Drive vault copy** (`worker/lib/drive-vault.js`): each executed MOU is also uploaded to the founder's private Drive vault folder when `VAULT_DRIVE_FOLDER_ID` is set and the folder is shared with the service account (Drive API on, scope `drive.file`). R2 stays the primary record; a Drive failure never blocks a signing.
12. **Partner self-service** at `/onboard/status/`: download MOU, upload documents (JPG/PNG/WebP/PDF ≤ 4 MB,
    checked by file bytes), change payout details (changes are re-verified), buy/cancel plans, re-sign a new
    MOU version, leave (with optional data deletion request, carried out after 7 days; eligible plans refunded automatically).

## AI layer (`worker/lib/onboard-ai.js`, Workers AI free tier, daily caps)
- **Triage:** flagged applications get an AI second look. It may approve only low-risk flags: a payout account in the partner's own business or family name, or the same person signing up again. Anything else goes to the founder with a one-paragraph summary and recommendation. The AI never rejects anyone.
- **Documents:** photos of ID, driving licence, RC, FSSAI and similar are read by a vision model. It checks the document type, legibility, that the name matches and the expiry date. When every required document passes, the Verified badge is given automatically (`badgeBy: 'ai'`). Expired documents drop the badge and email the partner. PDFs and unclear photos go to a person.
- **Help desk:** "Ask RoamWise" on the status page answers in any language, only from the partner rules and the partner's own status. Payment problems, complaints and exceptions are forwarded to support.
- **Fails closed:** with no AI, over the daily cap, on an error or at low confidence, a person decides. Switch it off with `ONBOARD_AI=false`. Caps: `ONBOARD_AI_CAPS`.

## Founder: one-time setup
Nothing new is required — the hub uses the Worker secrets already in place (`FIREBASE_SERVICE_ACCOUNT_JSON`,
`CASHFREE_APP_ID/SECRET_KEY/ENV`, `WALLET_LINK_SECRET`, the mailer, the `RECORDS` R2 bucket and `RW_KV`).
Optional Firestore `config/onboarding`:
```json
{ "paused": false,
  "blockDomains": ["example-spam.com"],
  "plans": { "artist": { "autopilot": { "on": true }, "spotlight": { "on": true } },
             "guide":  { "featured": { "label": "Featured guide (30 days)", "inr": 499, "days": 30, "on": true, "benefits": ["Top of the map"] } } } }
```
Paid artist tiers stay off until you switch them on (decision 19 Oct 2026: founding artists free).

## Still needs a person (by design)
Checking that an uploaded document is genuine, deciding refunds after a benefit has started, and the flagged
`review` cases. Everything lands on `/admin/onboarding/` with one-tap buttons.

## Storage (server-only, firestore.rules default-deny, no client access)
`onboarding/{uid__role}`, `onboardingOrders/{order}`, `crm/onb_{uid__role}` (copy for People Hub),
`payments/{order}`; R2 `onboarding/mou/*`, `onboarding/docs/*`; KV `payee:*`, `onb:dir:*`.

Entry points that used to end in email or WhatsApp now hand over to this hub: `/providers/join/` (category maps to a role), `/local-business/` (brand), `/organisers/` (organiser), `/creators/join-artist.html` (artist; the email form stays only for people who cannot sign in).

Tests: `tests/onboard-core.test.mjs`, `tests/onboard-worker.test.mjs` (end-to-end with fakes), `tests/onboard-erase.test.mjs` (retention, erasure, Drive vault).
