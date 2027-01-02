# Documentation index

Every `.md` file in the repo (root + nested), what it's actually for, and
whether it's still trustworthy. **Read this first, before opening any other
doc**, to avoid burning AI credits re-discovering which of the ~65 docs in
this repo are relevant to your task. Ordered by relevance-priority for a
typical new AI session: architecture/contract docs first, then generated
indexes, then feature-specific and business docs, then historical/superseded
ones — clearly marked so you can skip them unless your task specifically
needs that history.

Verified against the repo at commit `e96082d` (2026-09-05) on `main`. Status
meanings: **current** = actively accurate, keep reading it; **reference** =
accurate but narrow-scope/supplementary, read only if your task touches that
area; **historical** = describes a concluded task or superseded content, skip
unless you specifically need that history; **stale** = contains claims that
no longer match the repo — flagged explicitly below and in the PR summary.

## Core contract & architecture — read these for almost any task

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `CLAUDE.md` | The binding AI working contract: read-first order, modularization rules, extraction methodology, sensitive-code scope. | current (one stale figure — see note) | Every session, first. **Note:** its "app.js is down to ~10,600 lines" line is stale — `app.js` is actually 629 lines as of this commit (see `ARCHITECTURE.md`). Not fixed here per this task's scope (docs-only index, no content edits); flagged for a future update. |
| `ARCHITECTURE.md` | Ground-truthed module map, load order, script-tag dependency order, `js/` structure, "low AI credit usage" workflow. | current (dated 2026-09-05, matches repo) | Before any refactor, before asking "where does X live", before touching `index.html`'s script tags. |
| `SUCCESSION.md` | The founder's standing instruction for keeping RoamWise running for decades: legal structure, company-owned accounts, continuity (safe mode and handover to stewards), company memory, fixed rules. Names no people. Code: `worker/lib/continuity.mjs`, `horizon.mjs`, `chronicle.mjs`, `handlers/autopilot.js`. | current (2026-12-18) | Before touching Autopilot, continuity, the long-view register, or anything about who can run the company. |
| `EMAIL-PUSH-SETUP.md` | Gmail relay + Cloudflare secrets + Firestore switches for booking acknowledgement emails and trip reminders. | current (2026-10-16) | When turning booking emails/reminders on. |
| `lauhmukut/LAUNCH.md` | Paid film page for Lauh-Mukut (/lauhmukut/) on our own Cloudflare storage: protection and its limits, packaging, upload, go-live steps, refunds. | current (2027-01-01) | Working on the cinema, or putting a film on sale. |
| `ADVISORY-ALERTS.md` | Uttarakhand travel-safety pages (rules & permits checker, road & safety status, booking scam checker) and the Worker's automatic advisory alerts to guests, region followers, partners and the team digest; data-honesty rules and how to switch alerts on. | current (2026-10-30) | Editing `conditions-data.js` or `features/travel-safety/**`, or turning advisory alerts on. |
| `ARTIST-BUSINESS-MODEL.md` | Artists gallery: free vs one-time contribution plans, onboarding steps with `tools/add-artist.js`, spotlight, open items before charging. | current (2026-10-19) | Working on the artists gallery, Join page, plans or Painting of the week. |
| `FUTURE-PROOF.md` | Choices that keep RoamWise cheap to change over 10 years, when to move storage up (KV to D1), and honest risks. | current (2026-10-16) | Before changing AI providers, storage, or shared-learning limits. |
| `AI-INTEROP.md` | How Claude, ChatGPT, Gemini, the media tools and Autopilot share work: where each kind of data lives (repository, Google Drive, Cloudflare D1/KV/R2, Firebase), which assistant can reach it, the three handoff channels, the rules every assistant keeps, the dated model list (`worker/lib/model-register.mjs`) and what the backups cover. Names no people. | current (2026-12-18) | Before giving any assistant a task that needs business data, or changing which AI model a path uses. |
| `AI-ROLES-AND-HANDOFF.md` | Repo-wide safety rules shared between ChatGPT/Claude sessions: rule 7 (auth/payments/entitlement/Firestore/deployment need separate review), PR handoff protocol. | current | Before any change touching auth, payments, Pro entitlement, or Firestore rules. |
| `FIREBASE-AUTH-HARDENING.md` | Console and release runbook for provider-safe login, password policy, branded email actions, App Check, referral-rule deployment, founder-seat reconciliation, and the phone-OTP decision. | current | Before deploying or changing Firebase Authentication, App Check, email templates, login UI, referrals, or the public founder counter. |
| `FUNCTION-INDEX.md` | Auto-generated index of all ~877 top-level functions in `app.js`/`js/**` with file + line + purpose. | current (auto-gen, 2026-09-05, regen with `npm run index`) | Before grepping the repo to find where a function is defined — check here first. |
| `CSS-INDEX.md` | Auto-generated index of CSS class selectors, stylesheet links, and `data-include` partials. | current (auto-gen, 2026-09-05, regen with `npm run index:css`) | Before grepping for where a CSS class is styled, or which HTML files link a stylesheet. |
| `FUTURE-ARCHITECTURE-PLAN.md` | Honest staged plan for Cloudflare Pages/Workers, TypeScript, React/Next.js, Python, Capacitor upgrades, mesh networking — what's actionable now vs. real future work. | current, one stale detail | §3 says `TYPESCRIPT-MIGRATION.md` "doesn't exist yet in main" — it has since merged (see next row); everything else in the doc still holds. Read before proposing any hosting/framework/language change. |
| `TYPESCRIPT-MIGRATION.md` | How the JSDoc-based, zero-build-step TypeScript-readiness layer works (`tsc --noEmit`, `// @ts-check`, `js/global.d.ts`) and how to convert another file. | current (matches live `tsconfig.json`/`package.json`) | Before adding type annotations to a `js/` file, or running `npm run typecheck`. |
| `CLOUDFLARE-MIGRATION-SETUP.md` | Literal, dashboard-click-level guide for migrating hosting to Cloudflare Pages/Workers/R2/Workers AI while keeping Firestore. | current (verified line-by-line against `worker/wrangler.toml` — matches exactly) | Before touching Cloudflare Pages/Workers deployment, or `worker/wrangler.toml`. |

## AI copilot (Ailon Tusk) — read when touching `js/copilot/`

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `AILON-TUSK-ROADMAP.md` | Honest scoping of what "self-learning AI" can and can't mean for an LLM-API-based product with no training infrastructure of its own; documents the eval-harness wiring (`npm run evals`), the `destination_facts` agent tool, and the `rwAgentCall` timeout/fallback fix, plus what's proposed-but-not-built and why. | current | Before proposing or implementing any "self-improving"/"learning"/"AI engine" change to `js/copilot/*.js` — read this first to avoid re-deriving (or overclaiming) what's actually feasible here. |

## Worker (Cloudflare) — read when touching `worker/`

`docs/ai-credit-packs.md` — current implementation, 18 November 2026, sales disabled: INR 10–1,000 prepaid AI packs, model/service tariffs, SQLite balance integrity, Cashfree reconciliation, managed access versus BYOK, and staging/release requirements. Read before changing AI credit checkout, pricing, the financial ledger or Gateway enablement. The included free allowance is documented separately in `docs/INCLUDED-AI-STAGED-ROLLOUT.md` and `docs/INCLUDED-AI-UI-ROLLOUT.md`.

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `worker/WHATS-LEFT.md` | Current wiring status of the Worker: what's deployed vs. not, `rw-config.js`'s `backend`/`workerUrl` state. | current (verified: `rw-config.js` still has `backend:'firebase'`, `workerUrl:''` — Worker is still disconnected exactly as this doc says) | Before deploying or wiring up the Worker — this is the "what actually needs doing" doc. |
| `worker/SETUP.md` | CLI (`wrangler`)-based Worker deploy guide, the `backend` switch, GitHub Actions auto-deploy. | current | Deploying the Worker from a computer with Node. |
| `worker/SETUP-STEP-BY-STEP.md` | Same CLI deploy path, more detailed/beginner-oriented, plus the free-tier CDN-caching math. | current | Same as above, if you want the fuller walkthrough + cost explanation. |
| `worker/TUTORIAL.md` | Condensed, phone-only (Cloudflare dashboard, no terminal) deploy walkthrough. | current — supersedes `SETUP-ON-ANDROID.md` | Deploying the Worker from a phone with no computer access. |
| `PUSH-NOTIFICATIONS-SETUP.md` | Literal setup guide for push notifications (web PWA + Android via Firebase Cloud Messaging): enabling Cloud Messaging, generating a VAPID key + a service-account key, wiring `wrangler secret put FIREBASE_SERVICE_ACCOUNT_JSON`, and testing the admin-only `POST /push/send` Worker route end-to-end. | current | Before enabling push notifications, touching `js/core/push-notifications.js`, or `worker/handlers/push.js`. |

## Payments & marketplace — read when touching `payments/` or `partner/`

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `payments/README.md` | The server-side Smart Payment Router (separate Worker): provider routing, `/v1/payments/*` API, webhook signature verification, secrets list. | current | Before touching payment-provider routing/webhooks. Payments/entitlement code — separate review per `AI-ROLES-AND-HANDOFF.md` rule 7. |
| `PAYMENT-GATEWAY-ARCHITECTURE.md` | The client-side pluggable payment adapter (`js/payments/gateway-adapter.js` + `js/payments/providers/*`): the provider interface, how `RW_PAYMENT_PROVIDER`/`config/app.PAYMENT_PROVIDER` selects a provider, and the step-by-step guide for adding a new gateway. Corrects an earlier assumption that this checkout was Razorpay-based — it's actually the plain manual-UPI/UTR flow; see `REVENUE-INTEGRATIONS.md`/`BUSINESS-FINANCE-SETUP.md` (Razorpay is still a *future* option, not live). | current | Before touching `js/payments/**` or adding a second payment provider to this client checkout flow. Payments/entitlement code — separate review per `AI-ROLES-AND-HANDOFF.md` rule 7. |
| `partner/MARKETPLACE.md` | Canonical runtime contract for `/partner/`: trust/booking-integrity invariants, Host Studio fields, script load order. | current | Before touching anything under `/partner/`. |
| `partner/README.md` | `/partner/` overview: host/traveller lifecycle, data model, security-rules pointer. | current | Same as above — read alongside `MARKETPLACE.md`. |
| `partner/TEST-CHECKLIST.md` | Manual regression checklist (demo mode + live-account smoke test + provider setup) for the partner marketplace. | current | Before/after changing `/partner/` code, as a manual verification checklist. |
| `PARTNER-LIVE-OPS.md` | How a signed Stay & do property goes live (booking route, photos, policy), pre-book/refund numbers, and the weekly health check. | current | Onboarding or fixing a Stay & do listing, or touching `partner/app.js` / `js/booking/routes.js`. |
| `docs/MONTHLY-PAYOUTS.md` | Monthly creator/artist/partner payouts: automatic limit, TDS table, Cashfree Payouts setup. Read this when touching payrun or turning payouts on. |
| `onboard/README.md` | Self-onboarding hub for every partner role: form, self-signed MOU with seal, automatic decisions, emails, payouts, Cashfree plan payments, automatic refunds, daily lifecycle, admin queue. | current (2026-11-29) | Touching `onboard/`, `worker/handlers/onboard*.js`, join links, partner MOUs or partner plan refunds. |
| `compliance/README.md` | Country-aware law register with official sources and review dates; one public blocked-country list (GitLab-style), local-law self-certification for partners abroad, Indian PAN/TDS, GDPR notice; weekly compliance check + regulator feed watch. | current (2026-11-29) | Expanding to a new country, touching payments/payouts/refunds/TDS/privacy, or when the weekly [Compliance] issue opens. |
| `NOMAD-MATCH.md` | Nomad Match page (`/nomads/`): seeker and host matching for 15-day to 3-month work stays, tiers, how to make a space live. | current | Touching `nomads/` or adding a `nomad` profile to a partner. |
| `CHATGPT-HANDOFF-VIBE-MATCH.md` | Vibe Match (`/vibe/`): travel personality quiz, share card, group-trip and hostel matching; ChatGPT research (catalogue) and design tasks, entry schema and rules. | current, Dec 2026 | Touching `vibe/`, adding organisers or hostels to `vibe/catalog.json`. |
| `CREATOR-SOURCING.md` | Per-property creator terms (Milan open, Soulmate closed, New Himank pending), the terms-aware matching engine, how AI adjustment is bounded, and how to find low-ask creators honestly. | current | Touching `creators/property-terms-core.mjs`, `creators/sourcing-core.mjs`, or onboarding creators to a property. |
| `PRESENCE-STRATEGY.md` | Where RoamWise should be present (messaging, Indic languages, AI search, short video), with the few India internet figures that could be verified and what could not. | current | Planning marketing, bots, Hindi copy, or any claim about where Indian traffic is going. |
| `COMPLIANCE-FIRST-BUSINESS-MODEL.md` | Why RoamWise never holds guest money in Phase 1, the dated GST rates table and yearly review (`features/finance-tax/gst-rules.js`, `npm run gst:review`), the stay ledger (codes, guest confirmation, monthly statement), GST/TDS/RBI/CCI/DPDP notes, and the plan for creators, artists, events, agencies and drivers. | current | Touching `js/booking/stay-code.js`, `worker/handlers/stay-ledger.js`, `admin/stay-ledger.js`, or planning marketplace fees or Phase 2 split settlement. |
| `features/invoicing/README.md` | Per-payment invoices (gap-free numbering, hash-chained, GST only when registered), sales register, GST summary, P&L, bank matching, CA handoff; admin page `/admin/invoices.html`. | current | Touching invoices, `worker/lib/invoice-sweep.js`, the `invoices`/`invoiceNumbers`/`invoiceConfig` rules, or preparing books for the CA. |
- `REMINDER-EMAILS.md` — current. Inactivity reminder emails (7+ days away): policy, Resend setup, dry run, unsubscribe. Read when touching reminders or email sending.

## Itinerary / cinematic preset library

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `itinerary-library/README.md` | The preset library's own behavior/integration contract: what's in it, decision rule for when to use a cached preset vs. live planner, integration snippet. | historical task, but **content is still the accurate integration contract** — see `CLAUDE.md`'s "History" section, which explicitly keeps this one live as a reference | Before touching `itinerary-library/` or its `preset-loader.js` integration. |
| `itinerary-library/CLAUDE-CODE-MERGE-NOTES.md` | One-time merge checklist used to land `itinerary-library/` into `main`. | historical — task complete (PR #63 merged) | Only for historical context on how the initial merge was done. |
| `CLAUDE-ITINERARY-DEBUG-TEST.md` | The original task brief that scoped an earlier Claude session to debugging/validating the itinerary preset library + Cinematic v2 on `feature/itinerary-library-v1.1` (PR #63). | historical/superseded — explicitly closed out in `CLAUDE.md`'s own "History" section | Skip for current work; only relevant if you need to see what that specific verification task originally required. |

## Business / growth / operations docs

`features/kainchi-yatra/docs/DAILY-UPDATES.md` — current, 9 October 2026: dated public-source hub, collector, freshness rules, artwork provenance, separate daily-deployment review and AI maintenance.

`features/kainchi-yatra/docs/CHATGPT-BRIEF.md` — original Phase 0 scope, October 2026: brief for ChatGPT on the Kainchi Dham visit planner (graphics, Hindi/Kumaoni copy, sourced rate cards, constraints, handoff). Module map: `features/kainchi-yatra/AGENTS.md`. Server-side ideas: `features/kainchi-yatra/docs/FIRESTORE-PROPOSAL.md` (proposal only).

`features/business-travel/docs/INTEGRATION.md` — current, September 2026: local business-travel
workspace, deterministic reconciliation, opt-in Worker API, signed webhooks,
pilot rollout and the exact vendor/SSO capabilities still requiring setup.
Read `features/business-travel/AGENTS.md` first for the module map and targeted checks.

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `ADS-CHATGPT-LAUNCH.md` | ChatGPT Ads test plan, UTM rules (never `utm_content`), ad-copy drafts, crawler pre-flight | Current, Sep 2026 (draft, needs owner approval) | Running paid ads, or changing robots.txt / ad attribution |
| `ADSENSE.md` | Where AdSense ads may appear, how to set ad-unit IDs, and the AdSense dashboard settings for relevant, non-spammy ads | Current, Dec 2026 | Changing ad placement, ads.txt or AdSense settings |
| `PROJECT-STATE.md` | Rolling dev diary (v52→v76+ feature-by-feature history) plus Android build/signing/Gradle notes. Written so a reset sandbox can recover context. | reference/rolling changelog — genuinely current as a log, but Android build paths (`/home/claude/rw2/...`) refer to an external build environment, not this repo's tree | Need feature history ("why does X work this way"), or doing an Android/Gradle build in that external environment. |
| `PRICING-REFERRAL-MATH.md` | Worked arithmetic for the pricing ladder + referral/creator commission economics, sourced from live `app.js`/`referral-data.js`/`finance-data.js` config. | current, most rigorously cross-checked doc in the repo | Before proposing any pricing or referral-commission change. |
| `PERPETUAL-INDEPENDENCE-PLAN.md` | Ten-year founder-independence contract: preserved lifetime promises, managed-AI cost boundary, automated revenue stack, concentration guardrails and crore milestone arithmetic. | current | Before changing lifetime copy, AI allowances, B2B add-ons, founder-time products or the 10-year admin model. |
| `AUTOPILOT-PLAYBOOK.md` | Weekly solo-founder operating rhythm (product/marketing/SEO/finance/research/community) and the "$1M/yr" revenue-stack math. | current | Planning the weekly cadence of founder work. |
| `BUSINESS-FINANCE-SETUP.md` | Practical India-specific business banking/UPI/bookkeeping setup (Udyam, current account, Zoho Books, intern access). | current (dated July 2026) | Setting up or explaining the business-finance stack. |
| `REVENUE-INTEGRATIONS.md` | Concrete affiliate/POD/payment programmes to sign up for, with rates and a priority order. | current (rates dated July 2026 — confirm on signup) | Adding or evaluating a revenue integration. |
| `AFFILIATE-ENGINE.md` | The partner (affiliate) engine: catalogue (`data/partner-offers.json`), contextual offer cards (`js/ui/partner-offers.js`), the counted and disclosed `/go/` hop, Worker counters (`/aff/*`), the `/admin/affiliates/` dashboard, and the built-in rules (no invented links, always disclosed, anonymous totals, consent for email/push). | current (2026-12-02) | Adding or switching on a partner programme, placing an offer on a page, or reading the affiliate dashboard. |
| `shop/STAFF-MERCH.md` | The team-only Team Store: staff range and team prices (20% profit floor), who counts as team, how the range stays out of the public shop, and how to add the picked team art. | current (2026-12-15) | Changing the staff range, team prices, or who can see the Team Store. |
| `CREATOR-OUTREACH.md` | Legitimate (non-scraping) creator discovery + outreach process, the Applied/Partner/Featured commission ladder, founder-offer hard cap. | current, one stale figure | Its worked example uses a ₹2,999 Pro-yearly price; live Pro yearly is ₹2,499 per `RWPricing.CONFIG` (`PRICING-REFERRAL-MATH.md` §3 already notes and re-derives this at the correct price — read that section alongside this doc). |
| `YOGA-WELLNESS-PARTNER-PROGRAM.md` | Self-serve program for yoga instructors/studios/retreat hosts: reuses the `CREATOR-OUTREACH.md` 25%→30%→lifetime-Pro ladder unchanged, adds a bookable Certified Experience listing (`experiences-data.js` schema, new `tier:'wellness'` value, 12% commission) as a second distribution channel, and explicitly declines to invent a new free-Pro perk. | current | Before touching `/yoga/`, the `crm` collection's `seg:'yogapreneur'` create rule, or the Certified Experience catalog's `wellness` tier. |
| `CONTENT-GROWTH-PLAN.md` | 3-month content/growth plan for Febin: pillars, weekly cadence, metrics, guardrails, cross-referenced to `SEO-BRAND-PLAN.md`/`CREATOR-OUTREACH.md`/`COMPETITOR-WATCH.md`. | current — appears to be the later, integrated version | Planning or executing content/growth work. |
| `COMPETITOR-WATCH.md` | Why there's no scraping agent for competitor research, the legitimate manual method, and a standing competitor assessment. | current (dated July 2026, self-flagged "re-verify each quarter") | Doing competitor research, or asked to build a scraper (the doc explains why not to). |
| `SEO-BRAND-PLAN.md` | Brand/entity-SEO plan for owning "RoamWise" search results — structured data, Search Console, canonical domain, backlinks. | current | Any SEO/brand-search work. |
| `GROWTH-AND-MARKET-INTEL.md` | Dated (2026-08-28) market/competitive intel digest (Naval Ravikant, YC, travel-AI M&A) plus two concrete action items (unused config keys, a referral-sharing product decision). | current, explicitly self-flagged as decaying — re-run its own research prompt periodically | Needing outside-market context, or picking up its two flagged action items. |
| `BLOCKCHAIN-ASSESSMENT.md` | Per-idea verdict on blockchain/crypto features (payments, NFTs, loyalty tokens) — mostly "no", with reasoning and revisit conditions. | current | Asked to evaluate or build any blockchain/crypto feature — read this first. |
| `ROADMAP-AGENT.md` | How the weekly automated roadmap-review GitHub Actions agent works (two modes, boundaries, local testing). | current (verified against `tools/roadmap-agent/*` and `.github/workflows/roadmap-agent.yml`, both present) | Touching the roadmap-agent tooling or workflow. |
| `SETUP.md` (root) | 10-minute setup guide for the daily-ops GitHub Actions agent (health/funnel reports, SEO page publisher). | current (verified against `.github/workflows/roamwise-agent-daily.yml` / `roamwise-agent-weekly-seo.yml`, both present) | Setting up or explaining the daily ops agent. Note: shares its exact content with `agent/` conceptually but there is no separate `agent/readme.md` content — that file is an empty stub. |
| `firestore-rules-history/README.md` | How to snapshot and deploy `firestore.rules`: full-replace-only publishing, `meta/rulesVersion` bump. | current | Before deploying/publishing Firestore security rules. |
| `MESH-NETWORK-PLAN.md` | Planning-only spec for Android Nearby Connections API (offline device-to-device mesh) — blocked on access to a separate `roamwiseapkaabbuild` repo. | current (explicitly spec-only, no implementation expected here) | Only relevant once access to `roamwiseapkaabbuild` exists; otherwise skip. |
| `PUBLIC-PRIVATE-INVENTORY.md` | Full inventory of public vs. private URLs/collections and who can read what, per Firestore rules. | current (dated 24 July 2026) | Before exposing/hiding a route, or auditing what's public. |

## Build / setup guides (companion Android build project)

These describe a **separate Capacitor/Android build package** (a `capacitor-roamwise`/`www/` folder distributed outside this repo's own `.github/workflows/`, which has no Android build workflow). Treat as reference for that companion build process, not for this repo's CI.

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `BUILD-STEPS.md` | Direct CLI commands (`npx cap ...`, `gradlew bundleRelease`) to build the Capacitor Android app on a computer. | reference — accurate for its own companion-project scope, not part of this repo's tracked build tooling | Building the Android APK/AAB from a computer. |
| `HOW-TO-BUILD-ON-PHONE.md` | Same Android build, via a phone-only GitHub Actions workflow in a **different** repo the user creates. | reference — same scope note as above; the workflow it describes is not `roamwise`'s own `.github/workflows/` | Building the Android APK/AAB from a phone with no computer. |

## Small / stub docs (still real content)

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `generator/README.md` | One-line note: this folder is the auto-SEO page generator for `/guide/`. | current | Touching `generator/`. |
| `icons/readme.md` | One-line note: canonical master icon source + which files are auto-generated from it. | current | Regenerating or replacing app icons. |

## Root README — flagged as orphaned/stale

| File | Purpose | Status | Read this when... |
|---|---|---|---|
| `README.md` (root) | Describes integrating a standalone "RoamWise Opening Bundle" (an intro-animation loader: `roamwise-opening.css`/`.js`, poster/video assets). | **stale/orphaned** — none of `roamwise-opening.css`, `roamwise-opening.js`, or any reference to them exist anywhere in the current repo (`index.html` included); this bundle was never integrated, or was removed, and the doc was never updated or replaced | Do not treat this as "the repo README" — it isn't a project overview. Flagged for the repo owner: either the bundle should be integrated, or this file should be rewritten to actually introduce the repo, or removed. Not changed here per this task's scope (docs-only index, no content edits/deletions). |

## Empty placeholder files (no content — directory git-keepers)

These are all 1-byte (effectively empty) `readme.md`/`Read.md` files that exist only to make otherwise-asset-only directories visible in git. None contain documentation.

`agent/readme.md`, `assets/readme.md`, `assets/audio/readme.md`, `blog/readme.md`, `career/Readme.md`, `careers/readme.md`, `data/readme.md`, `deck/readme.md`, `guides/Read.md`, `help/readme.md`, `invest/readme.md`, `legal/readme.md`, `nmims/readme.md`, `nmims/mou/readme.md`, `nmims/proposal/readme.md`, `partner/readme.md`, `staff/readme.md`, `team/readme.md`, `tools/readme.md`, `trips/readme.md`, `worker/readme.md`.

**Status: skip always** — opening any of these costs a tool call for zero information.

---

## Summary of meaningfully stale content found (beyond "historical by design")

Flagged here for the repo owner's attention — none of these were edited by this
docs-index PR (out of scope; see task notes), but they may be worth a
follow-up content fix:

1. **`CLAUDE.md`** — the "app.js is down to ~10,600 lines" claim in its
   "Current architecture" section is stale. Actual `app.js` is **629 lines**
   as of this commit (`ARCHITECTURE.md`'s own ground-truthed figure).
2. **`FIRESTORE-RULES-CHANGES.md`** — written against a 141-line
   `firestore.rules`; the live file is now 1,416 lines. Line numbers and the
   block list no longer correspond to the deployed rules at all. The most
   out-of-date doc found in this audit.
3. **`README.md`** (root) — describes an "Opening Bundle" integration
   (`roamwise-opening.css`/`.js`) that does not exist anywhere in the current
   repo or `index.html`. Either never integrated or since removed; the root
   README doesn't describe the project at all.
4. **`FUTURE-ARCHITECTURE-PLAN.md`** §3 — says `TYPESCRIPT-MIGRATION.md`
   "doesn't exist yet in main"; it has since merged (verified: `tsconfig.json`,
   `npm run typecheck`, and the doc itself are all present on `main`).
5. **`CREATOR-OUTREACH.md`** — its margin worked-example uses a ₹2,999
   Pro-yearly price; live config prices Pro yearly at ₹2,499
   (`PRICING-REFERRAL-MATH.md` §3 already carries the corrected figures).

- `staff/B2B-DESK.md`: the staff B2B desk (deals, MOU send / sign / download, package quotes, reported payments), who may do what, and the daily home feed (`GET /home/daily`). Read this when touching `staff/b2b-*.js`, `b2bDeals` / `b2bTxns` rules, `worker/handlers/b2b-mou.js` or `worker/handlers/home-daily.js`.
- `data/home-promo.json` and `memories/seed.json` (not docs): homepage promo config (stay cards and Natasha paintings; set `from` for an indicative nightly rate) and hand-curated Memories events. `tools/build-memories.js` builds `memories/data.json`; the `memories-sync` workflow keeps it current from `assets/memories/YYYY-MM-DD-name/` folders and new @mohucool event videos.

- `docs/design-engine.md` — current. Signature gradients, cards, catalogue validation, existing-KV persistence, preview collection and release/rollback steps. Read before changing design tokens or animation recipes.

- `docs/voice-stay-booking.md` — deterministic voice quote selection, explicit checkout handoff and the server requirements before automatic wallet deduction can be enabled.
