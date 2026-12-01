# Multilingual RoamWise (30 Nov 2026)

Founder brief: many users are more comfortable in their own language. RoamWise now runs in 23 languages:
English and Hindi as the main pair; Kumaoni and Garhwali (beta); Punjabi, Bengali, Marathi, Gujarati, Tamil, Telugu,
Kannada, Malayalam, Odia, Nepali; French, German, Spanish, Italian, Portuguese, Russian, Japanese, Korean, Chinese.

## How it works
- English stays the source in HTML and scripts. `features/i18n/auto-translate.js` swaps visible text, placeholders,
  titles and aria-labels from `/i18n/dict?lang=xx` and keeps watching new content. Chat messages (`data-who`),
  inputs, code and `translate="no"` / `.notranslate` / `data-no-i18n` are never touched. English restores exactly.
- Missing strings are reported (`/i18n/miss`, batched, rate limited). The Worker's hourly cron (`runI18nCron`)
  translates the most-seen ones first with Workers AI: IndicTrans2 (batched) for Indian languages, m2m100 for
  foreign ones, Llama 3.3 70B for Kumaoni/Garhwali. Budget `I18N_DAILY_NEURONS` (default 1,500 of the free 10,000;
  Tusk keeps its own 8,000). Numbers and ₹ amounts must survive or the translation is rejected.
- Kumaoni and Garhwali show the Hindi text until their own text exists.
- Founder corrections: `POST /i18n/fix {lang, src, text}` (admin token) stores a `reviewed` string that AI never
  overwrites; `GET /i18n/review?lang=kfy` lists the newest machine strings to check.
- First visit: a one-time prompt suggests the visitor's language from Cloudflare's country/state/city (nothing stored):
  Kumaon -> Kumaoni, Garhwal -> Garhwali, Punjab/Chandigarh -> Punjabi, Kerala -> Malayalam, abroad -> their language.

## Limits, honestly
- Coverage grows with use: the most-seen text of a language fills in first (roughly 700 strings a day across all
  languages at the default budget). Raise `I18N_DAILY_NEURONS` to go faster while Tusk's use is low.
- Machine translation; Kumaoni/Garhwali especially need a native check. Right-to-left languages (Urdu, Arabic) are not
  included yet. Tusk answers in the language the traveller writes in.

## Whole site (1 Dec 2026, PR #979)
- `auto-translate.js` + `site-picker.js` now load on every public page (343 pages, plus the editorial and artist page
  generators), not only the main app. Pages without their own menu get a small 🌐 button (bottom-left) with all 23
  languages; the choice is shared through `localStorage.rw_lang`.
- Left out on purpose: the 23 pilgrimage/policy pages with a locked CSP (`connect-src 'none'`, own EN/HI toggle),
  payment and sign-in pages (`pay/`, `my-payments/`, `wallet/`, `auth/`, `bhakti/checkout.html`), the self-contained
  `lite/`, `nmims/` and `bhakti/` pages (their tests require no extra requests), and internal tools (`admin/`, `staff/`, `ops/`).
- Hand-reviewed text wins: a page can set `window.RWLocalLang = { handles(code), apply(code) }`; `RWI18n.set()` then hands
  those languages to it and keeps machine translation off. `partner/join/lang.js` does this for Hindi, Kumaoni and Garhwali.
