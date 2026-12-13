# Sarvam startup-credit pilot (13 December 2026)

Status: disabled by default. This PR does not activate credits, buy a subscription, run a paid API request or deploy.

## What ships
- Ailon Settings → Voice provider → Sarvam startup voice (optional, verified Firebase account). 8-second browser microphone turns, canonical PCM WAV, Saaras v4 REST recognition, existing composer and answer pipeline, Bulbul v4 Flash read-aloud. Device and BYOK remain available. Not full duplex; browser/WebView microphone support must be tested.
- Admin button in the same Settings panel: grant status, translate short editorial text and produce downloadable MP3. Repeated identical editorial requests reuse a versioned R2 object; cached assets remain retrievable after grant expiry. Never put personal data, partner contracts, booking details or customer speech in editorial tools. No automatic publishing. Review factual names, numbers and cultural pronunciation before release.
- Separate Durable Object, atomic reserve-before-call accounting in paise, lifetime, month, IST day, category and verified-user limits. ₹100 daily, ₹3,000 monthly initially, ₹3/user/day, at most six vendor operations per verified account daily. Maximum grant ₹25,000; enabled categories: voice ₹12,500, audio ₹4,000, translation ₹2,500. Remaining ₹6,000 held back for future LLM, document and telephony pilots. Estimates include 25% rate buffer; failed calls retain reservations, and 401/402/403 pause new calls. Ledger is not Sarvam's actual balance. No top-up code. Existing separate BYOK/LLM/Pahari credentials are not counted by this ledger: do not share the startup key with them.
- No storage of customer microphone clips or transcripts by this adapter. Existing Ailon conversation handling and vendor policies still apply.

## Before activation
1. Complete onboarding and verify the actual remaining credit balance, expiry, included services, rates, data terms and output reuse/redistribution rights in Sarvam dashboard. Disable any vendor auto recharge if available. Use a dedicated key not shared with other routes. Never paste it in a chat, frontend, repo or wrangler vars.
2. CI must pass. Deploy Worker with the new SQLite Durable Object migration while disabled. Confirm Firebase admin authorization, verified-account requirements and MEDIA R2 access. Confirm frontend changes arrive with the web build and test Android WebView separately.
3. In worker/wrangler.toml set SARVAM_GRANT_PAISE to verified remaining grant in paise (not above 2500000), SARVAM_GRANT_START and SARVAM_GRANT_END to confirmed ISO timestamps (not a guessed expiry), monthly and daily caps as appropriate. Add SARVAM_STARTUP_KEY using wrangler secret put (or Cloudflare dashboard Secret). Set SARVAM_STARTUP_ENABLED=true only after smoke test approval; deploy. Do not reuse the ledger for a new grant without reviewed migration.
4. Verify admin status and zero usage before one approved low-cost test: short speech clip, TTS, translation and repeated editorial cache hit. Check actual dashboard consumption vs reserved amount. Verify device fallback, cancellation, mobile playback, repeated requests, no key leakage, and no debit after expiry. If any discrepancy, turn flag off immediately. A provider-auth/credit pause is intentionally sticky; investigate and explicitly reset through reviewed migration, never automatic.
5. Monitor actual Sarvam balance daily; stop early if pricing changes or other keys consume the same account credits. R2 costs and Worker usage are separate. No payment/wallet changes.

## Follow-on gates
- Document AI: review actual async upload/job contract, page caps, private staging, consent, retention and deletion; no automatic property publication.
- Existing Indic LLM routing: retain its original key and spend policy; don't enable with the startup key until separately budgeted.
- WhatsApp/Telegram audio and phone IVR: require verified webhooks, media retention policy, authenticated account mapping, consent, dedicated budgets, provider activation and real call tests. No auto payment or outbound calls.
- Native Kumaoni/Garhwali support not promised; existing approximate Hindi-based pronunciation remains labeled. Native speaker review and consent for any dataset.
- Keep public editorial audio separate from user conversations; only approved published assets should be linked into destination pages.

References: https://docs.sarvam.ai/api/getting-started/pricing ; https://docs.sarvam.ai/api-reference/speech-to-text/transcribe ; https://docs.sarvam.ai/api-reference/text-to-speech/convert ; https://docs.sarvam.ai/api-reference/text/translate-text
