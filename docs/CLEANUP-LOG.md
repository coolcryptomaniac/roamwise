# Nightly dead-code cleanup log

Written by the nightly cleanup scheduled task. Each run checks ONE area, next in
this rotation after the last entry below:

js/core, js/data, js/pricing, js/audio, js/voice, js/booking, js/social,
js/copilot, js/itinerary, js/ui, js/runtime, js/admin, js/misc, features/,
worker/lib, worker/handlers, tools/, css and HTML partials, .github/workflows

Rules: deletions only; whole-repo grep (including onclick strings, window[...]
lookups, service-worker lists, tests and workflows) before calling anything
unused; never payments/entitlement/auth/Firestore rules/deploy/secrets/Android/
generated data; at most ~400 deleted lines per run.

## 2026-12-29 — area: js/core

- Files checked: 10 (alert-follow, app-utils, dom-utils, error-guard,
  include-partial, overlay-stack, push-notifications, storage-utils, text-utils,
  user-preferences; 742 lines).
- Unused: none. All 59 top-level functions/globals have at least one live
  call site (in their own file or elsewhere); every file is loaded by at least
  three pages/scripts.
- Duplicate globals: none dead. Two look-alikes are intentional and kept:
  `design/celebrate.js` wraps `window.showToast` (decorator, not a copy), and
  `features/i18n/auto-translate.js` keeps private `lsGet`/`lsSet` inside its
  IIFE (not global).
- Removed: 0 lines. Conflicts: none.
- PR: log-only (this entry).

## 2026-12-30 — area: js/data

- Files checked: 8 (atlas-resolver, atlas-world, country-info, destinations,
  iata, india-language-lexicon, place-overrides, regions; 1,461 lines). All 8
  are loaded by `index.html`.
- Unused: nothing removed. Every global is used outside its own file or by
  tests: `DB`, `COUNTRY_INFO`, `ALL_COUNTRIES`, `RW_IATA`/`rwIata`,
  `RW_STATES`/`RW_STATE_ALIAS`/`RW_COUNTRY_ROUTES`, `RW_PLACE_OVERRIDES`,
  `rwPlaceCanonicalName`, `RW_ATLAS`/`rwAtlasFind`, `RW_INDIA_LANG`.
  `RW_PLACE_ALIASES` is only used inside place-overrides.js, by
  `rwPlaceCanonicalName`.
- Kept, noted for a human decision (no runtime caller anywhere in the repo,
  but marked as intentional/staged, so in doubt):
  - `js/data/atlas-world.js` (31 lines): `rwAtlasLoad`/`rwAtlasCountry` have
    no callers. Its header says "nothing else depends on it yet", and
    `tests/atlas-world.test.js` uses `rwAtlasIndex`/`rwAtlasNorm`. Deleting it
    would also mean deleting a test and a script tag.
  - In `js/data/atlas-resolver.js`, the window aliases `rwAtlasExtract`,
    `rwAtlasNearby`, `rwAtlasDistance` and `rwAtlasLoadAll` have no callers
    (callers use `RW_ATLAS.*`). They sit on one export line with live
    aliases, so removing them would be a partial-line edit.
- Duplicate globals: none. Each name is defined in exactly one non-test file.
- Removed: 0 lines. Conflicts: none.
- PR: log-only (this entry).

## 2026-12-31 — area: js/pricing

- Files checked: 5 (founder-seats, one-off-plans, referral, subscription-plans,
  usage-policy; 862 lines). All 5 are loaded by `index.html`.
- Whole area is money/entitlement code (tier lookup and `hasFeature` gating,
  founder-seat counter tied to firestore.rules, referral stamping on payment
  claims; ARCHITECTURE.md also lists `js/pricing/` among the money/identity
  files published byte-for-byte). Under this task's never-touch rule it was
  scanned and reported only; nothing was deleted.
- Unused: every global and `RWPricing.*` member has a caller outside its own
  file (or in tests), except one, kept for a human decision:
  - `RWPricing.estimateMonthlyVariableCost` (`estimateMonthlyCost` in
    `js/pricing/usage-policy.js`, ~8 lines): no caller anywhere in the repo,
    no string-built or `window[...]` reference. It is part of the
    managed-compute pricing contract and sits in the never-touch zone.
- Duplicate globals: none dead. `RW_REFERRERS` / `RW_REFERRAL_TERMS` are
  defined statically in `referral-data.js` and then deliberately refreshed by
  `referral.js` from live data and the local cache (runtime override, not a
  copy). `RWFounderSeats` names in `tests/founder-seats.test.js` are local
  test variables.
- Removed: 0 lines. Conflicts: none.
- PR: log-only (this entry).

## 2027-01-01 — area: js/pricing

- Files checked: 5 (founder-seats, one-off-plans, referral,
  subscription-plans, usage-policy; 862 lines). All 5 are loaded by
  `index.html`.
- Whole area is on the never-touch list: Pro tiers/entitlement
  (`RWPricing.CONFIG.TIERS`, `hasFeature`, usage allowances), the Founder
  seat counter/gate, and referral stamping onto payment claims. Scanned
  read-only; nothing edited.
- Unused: every top-level function and `RWPricing.*` member has a caller
  outside `js/pricing/` (app code or tests), with one exception, kept and
  noted for a human decision:
  - `RWPricing.estimateMonthlyVariableCost` (`js/pricing/usage-policy.js`,
    ~8 lines incl. the local `estimateMonthlyCost`): `git grep` finds it
    only on its own export line. No app or test caller. Pricing code, so
    not removed by this task.
- Duplicate globals: none. `policyFor` also exists in
  `worker/lib/match-swipe-core.js`, but the browser copy is private to the
  usage-policy IIFE and the worker one is server-side, so they never meet.
- Removed: 0 lines. Conflicts: none.
- PR: log-only (this entry).

## 2027-01-02 — area: js/pricing

- Files checked: 5 (founder-seats, one-off-plans, referral,
  subscription-plans, usage-policy; 862 lines). All 5 are loaded by
  `index.html`.
- Whole area is protected: tier config, `hasFeature` Pro gating,
  Founder-seat counting, usage limits and referral stamping onto payment
  claims are entitlement/payment code, so this run only audits it. No
  deletions, whatever the findings.
- Used: every global has live callers outside its file (`RWPricing`,
  `fmtMoney`, `proPriceLabel`, `RWFounderSeats`, all 18 `rwRef*`/referral
  globals, and the `tierById`/`currentTier`/`hasFeature`/`yearlySavingsPct`/
  `FEATURE_LABELS`/`founderOfferOpen`/`founderGate*` members).
- No external caller (kept, protected, noted for a human):
  - `RWPricing.daysSinceLaunch` export alias in one-off-plans.js: the
    function is used inside the file, but nothing reads the exported alias.
  - `RWPricing.estimateMonthlyVariableCost` in usage-policy.js: nothing in
    the repo calls it, tests included. (`USAGE_POLICIES`/`usagePolicyFor`
    are used by tests.)
- Duplicate globals: none dead. `RW_REFERRERS`/`RW_REFERRAL_TERMS` are
  seeded in `referral-data.js` and overwritten on purpose at runtime by
  `referral.js` (Firestore and localStorage refresh). That's a refresh, not
  two competing definitions.
- Removed: 0 lines. Conflicts: none.
- PR: log-only (this entry).
