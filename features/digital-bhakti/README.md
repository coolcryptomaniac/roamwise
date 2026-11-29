# Digital Bhakti Studio — 13 October 2026

Standalone `/bhakti/` presentation and curated content, reusing the existing cancellation-safe
Kainchi player and voice controls. No new voice service or video-avatar service is connected.
The v2 guide is an original fictional photorealistic AI portrait; WebGL mesh motion, gaze,
breathing, eyelids, speech-driven jaw, damped offering gestures and particles are approximate
animation. This is not a live human, exact phoneme lip-sync or a physical temple ritual.

Six one-time digital tiers: ₹10 mantra, ₹30 aarti, ₹60 complete Chalisa, ₹100 eight-chapter original
katha, ₹200 symbolic 108-ahuti yajna and ₹300 symbolic Parthiv Shiva programme. Higher purchases
include lower programmes. Existing Pro keeps mantra, standard/custom aarti. Full scripts can be
read before purchase; the free welcome and user-tapped synthesised bell do not need Pro.
Dedication names are memory-only, never sent in payment metadata. No real donations, priests,
food delivery, temple interior footage or guaranteed spiritual effects are offered.

Content reviewed 13 October: traditional Tulsidas prayer, all 40 chaupais plus dohas, against
https://nkbashram.org/hanuman-chalisa (traditional text only; no modern translation/commentary
copied). Existing traditional aarti: https://www.drikpanchang.com/lyrics/aarti/lord-hanuman/shree-hanuman-aarti.html.
Shiva aarti (all 12 verses and refrain): https://www.drikpanchang.com/lyrics/aarti/lord-shiva/shiva-aarti.html,
checked 13 October. Traditional public-domain hymn only; no modern audio, imagery or translations.
Original katha history references https://shreekainchimandirtrust.org/about. Katha is clearly
RoamWise commentary rather than scripture; digital yajna/Parthiv are complete configured symbolic
sequences, not claims of complete Vedic ritual authority. No physical-fire instructions.

Artwork: built-in image generation, 13 October, `ui/art/digital-panditji-v2.webp` under Kainchi
(768×802, 66,760 bytes). Prompt: original fictional photorealistic Indian panditji, natural skin
and grey beard, saffron cotton/cream dhoti/maroon shawl, rudraksha, front-facing cross-legged
namaste, soft natural light, transparent background, no halo/logo/text/temple or real-person likeness.
Encoded as WebP; original kept. Portrait rig landmarks adjusted to the new eyes and mouth.

Payments and authoritative access are a separate review per AI-ROLES-AND-HANDOFF rule 7.
This presentation commit collects no payment. Check programmes, English/Hindi, 360px/mobile,
names as text, preview, voice opt-in, stopping on tab/language/account changes and reduced motion.
This environment lacks the supported control-browser skill; no real-device voice or browser
layout QA is claimed. Automated jsdom coverage exercises real page scripts.

## Immersive mandir — 29 November 2026 (`mandir/`)

Additive section `#mandir` on `/bhakti/`. The page ships only `mandir/boot.js` (+ `mandir.css`); the other
mandir scripts (~28 KB gzip) load when the section nears the screen or on the first tap inside it, and the
3-D engine (self-hosted three.js r180 from `vendor/kala3d`, ~180 KB gzip) loads only on "Enter the mandir".
The page stays inside the existing 128 KB gzip first-load budget and the strict `script-src 'self'` CSP.

| Module | Role |
|---|---|
| `physics.js` | Fixed-step (120 Hz) maths: ghanta bell + clapper pendulums with strike detection, Verlet petals with drag/wind/pile-up, aarti thali spring follower (clockwise turn counting), diya flicker, dhoop smoke, abhishek water. Pure, unit-tested. |
| `audio.js` | Web Audio synthesis only (no recordings): inharmonic bronze bell partials, shankh, manjira, tanpura-style drone, HRTF 3-D placement, stone-hall reverb. Listener follows the camera/headset. |
| `voice.js` | Panditji speech via device TTS (device voices by default; online voices only after opt-in), sentence chunking for long text, Hindi/Hinglish/English voice commands ("ghanti", "aarti", "शिव की आरती", "ruko"). Recognition is opt-in and disclosed. |
| `temples.js` | Data registry of 6 procedural temple styles (hill, Himalayan stone, Nagara, cave, Dravida, home). Validated; `register()` for new ones. |
| `pooja.js` | Pooja on demand: manas pooja, Panchopachara (free) or Shodashopachara (level ≥ 2), 5 deities, 11–108 japa, dedication text sanitised and memory-only. |
| `katha.js` | Six original bilingual retellings + AI-composed katha through the existing metered `/ai` Worker route, from a fixed topic list only (no free-text prompt), labelled and length-capped. |
| `scene.mjs` / `engine.mjs` | three.js scene builder and render loop: drag/gyro look-around, tap bell/deity, drag the thali, WebXR `immersive-vr` with controller rays, phone-in-viewer stereo mode, pause when hidden, low-power and reduced-motion paths. |
| `ui.js`, `strings.js`, `boot.js` | Page wiring, English/Hindi copy, lazy loader. |

Access only READS `RWBhaktiAccess.allowed()` / existing Pro (never grants): 16-offering pooja needs level 2;
full katha library and AI katha need level 4 (first katha part is a free preview). No payment, entitlement,
auth or Firestore rule was changed.

Honest limits: scenes are procedural evocations of architectural styles, not replicas, scans or live
footage, and imply no temple affiliation; deities are aniconic/symbolic (sindoor shila, lingam, pindis,
name plaques). To make a specific temple truly photoreal later, obtain the temple trust's written permission,
shoot an equirectangular 360° photo (or photogrammetry), self-host it under `features/digital-bhakti/mandir/panos/`
and set `pano` on that temple entry — props, physics, sound, voice and VR keep working on top of it.
Verified: 76 Bhakti/Kainchi tests, full `npm test` (2,050 pass), and a headless-Chrome smoke run of all
six temples, pooja start, Hindi switch and stereo mode with no CSP or console errors. Real-device VR
headset and gyro testing has not been done.

## Mandir Vision — learned visuals, 29 November 2026 (`mandir/director.js`, `vision.mjs`, `post.mjs`, `profiles.mjs`, `tools/mandir-ai/`)

The look is now learned from real, openly licensed photos instead of flat colours:
- **Seeds**: five Wikimedia Commons photos (CC BY / CC BY-SA / public domain), found and licence-checked with
  Firecrawl (35 credits, the per-run cap), stored in `tools/mandir-ai/seeds/`. Credits: `mandir/assets/CREDITS.md`,
  shown in-app beside the scene. CC BY-SA derivatives stay CC BY-SA.
- **`tools/mandir-ai/build_assets.py`** (offline, deterministic): de-lit tileable albedo + normal maps from stone/rock
  crops, k-means palettes, and painterly backdrop plates (exteriors only — no temple interior or idol is used as a plate).
  `--check` verifies the committed output. Budgets: textures < 110 KB, plates < 260 KB, loaded only on "Enter".
- **`director.js`**: rule-based scene director (device clock → dawn/day/sandhya/night; Dec–Feb snow on Himalayan stone;
  utsav decor for Diwali/Navratri/Mahashivratri) with Hindi/English voice words ("raat", "दीपावली", "barf").
- **`vision.mjs` + `post.mjs`**: shader sky with stars and image-based lighting, soft shadows, backdrop plate, catenary
  marigold toran, diya rows, rangoli, snowfall; hand-written bloom, light shafts, ACES filmic grade, vignette and grain
  (skipped in WebXR/stereo and on low-power phones).
- **ChatGPT plates (free route)**: `tools/mandir-ai/chatgpt-prompts.md` + `ingest.py <style> <image>` replace any plate with
  a ChatGPT-generated backdrop; provenance goes to `assets/plates.json`; the builder never overwrites an ingested plate.
This is not a neural model running in the browser: it is a learned-asset + generative-scene engine, free on every phone.
Verified: Bhakti/Kainchi suites, headless-Chrome render of all six temples across eight looks with no CSP/console errors.

## Sacred travel → Digital Bhakti offers, 29 November 2026

- **Map**: `itinerary-library/data/sacred-temples.json` — 31 famous Hindu temple destinations (Kedarnath, Badrinath,
  Kashi, Ayodhya, Kainchi, Jageshwar, Vaishno Devi, Amarnath, Somnath, Mahakaleshwar, Tirupati, Puri, Dwarka, Rameswaram,
  Madurai…) with aliases (English + Devanagari), deity, matching mandir, itinerary-library presets and the temple's
  **official** site (only links verified on 29 Nov 2026; `null` otherwise). It lives in the itinerary library, so
  `.github/workflows/r2-mirror-site-media.yml` mirrors it to R2 (`roamwise-media`) on every push — no new bucket or secret.
  Sikh, Buddhist, Jain, Muslim and Christian holy places are deliberately not mapped.
- **Engine**: `features/digital-bhakti/sacred-offer.js` (pure): pilgrimage places always match; mixed cities (Mumbai,
  Nainital, Kashmir, Rishikesh…) only when the plan/question shows spiritual intent. Prices are read live from `catalog.js`.
- **Where it shows**: `js/ui/bhakti-offer.js` adds one dismissible card under planner results, Ailon Tusk itinerary cards and
  Tusk answers (Tusk replies are tagged `data-who="tusk"` in `js/copilot/core.js`). Additive: it never changes the plan.
  Shiva → Parthiv ₹300, Hanuman → Chalisa ₹60, Ram → mantra ₹10, Devi/Ganesha/Vishnu → free 5-offering pooja
  (16-offering from ₹30). Every card says it is RoamWise digital content, not affiliated with the temple, and links the
  official site for real puja/darshan. **Disabled when `PLAY_MODE` is on** (Play billing policy).
- **Deep link**: `/bhakti/?mandir=…&deity=…&for=<temple>&product=…#mandir` preselects the mandir, deity and programme and
  shows "Prepared for your … yatra" with the official link. New deity Shri Hari (Vishnu) with two mandirs (`badri`, `tirumala`).
