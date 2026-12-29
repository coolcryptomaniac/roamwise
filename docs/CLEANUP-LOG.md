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
