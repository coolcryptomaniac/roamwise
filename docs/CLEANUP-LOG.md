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
