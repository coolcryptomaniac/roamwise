# Kumaoni and Garhwali: working guide for RoamWise translations (30 Nov 2026)

Purpose: give RoamWise's translator (and anyone checking it) the grammar, sound rules and vocabulary sources for
Kumaoni (`kfy`) and Garhwali (`gbm`). Both are Central Pahari languages written in Devanagari. Machine output is
a draft: the founder (a native Kumaoni speaker) corrects strings with `POST /i18n/fix`, and corrections are never
overwritten.

## Data in this repo
| File | What | Size | Licence |
|---|---|---|---|
| `data/lexicon/kumaoni.json` | Hindi → Kumaoni pairs (words, phrases, verb forms, sentences) | 3,838 pairs | CC BY 4.0, from the Hugging Face dataset `swapedoc/hindi-kumaoni-parallel-corpus` (sources: speakkumaoni.com, euttaranchal.com, Wikipedia, an 1894 proverb book) |
| `data/lexicon/garhwali.json` | Garhwali words with Hindi + English meanings, part of speech, topic | 3,619 words | MIT, from the `garhwali` 1.3.0 Python package (Akshat Singh Bisht) |

Not copied, on purpose: song lyrics, modern books and blogs (copyright). Words are taken only from openly
licensed or public-domain sources. Good next sources: the 1894 *Proverbs & Folklore of Kumaun and Garhwal*
(archive.org `cu31924089930774`, public domain; its Devanagari needs clean OCR) and the founder's own lyrics.

## How the Worker uses it
English → Hindi (already translated, or IndicTrans2) → Llama 3.3 70B rewrites the Hindi in Kumaoni/Garhwali,
given the 10 dictionary examples that share the most words with the sentence, plus the grammar notes below
(`worker/lib/pahari-lexicon.js`, `worker/lib/i18n-core.js` `llmPrompt`). Until a string is done, the page shows Hindi.

## Kumaoni grammar (Grierson, *Linguistic Survey of India* IX-IV, 1916, public domain; standard Almora form)
- **Dialects:** the polite/literary standard is used across Kumaon; local dialects include Khasparjiya (around
  Almora, drops final vowels), Kumaiya (Kali Kumaon, keeps them), Phaldakotiya, Pachhai, Chaugarkhiya, Gangola,
  Danpuriya, Soriyali, Askoti, Sirali, Johari. RoamWise writes the polite standard.
- **Nouns:** Hindi -ā nouns end in -o (Hindi *chelā* → *chelo*, son); plural and oblique change -o to -a
  (*chyala*, sons). Two genders, as in Hindi; a few differ (*ā̃kho*, eye, is masculine).
- **Postpositions:** agent *le* (by); accusative/dative *kani*, *kai* (to); ablative *hai*, *bati* (from);
  genitive *ko / ka / ki* (of); locative *ma / me* (in, on), *par* (on); *tai* (up to); *dagari* (with).
- **"To be":** *chhu* (I am), *chha* (is), *chhan* (are), past *chhi*. Example from the dataset: *शब बेकूप छन* (all are fools).
- **Pronouns:** *mai* (I), *mai-le* (by me), *myar/myoro* (my); *tu*, *twe-kani* (to you); demonstratives
  *yo* (this) and *u / wi* (that) also serve as he/she/it, without separate feminine forms.
- **Sound rules:** a final short *a* is silent (*balak*, not *balaka*); **epenthesis**: a vowel changes under the
  next syllable's vowel (*mero* is said *myoro*, *bojo* → *bwojo*); **de-aspiration** (*par* for Hindi *parh*, read);
  an initial *e* is often said *ye/ya* in rural speech, not in polite speech.

## Garhwali notes (used in the translation prompt; for native checking)
- Postpositions: agent *na / n*, dative *tain / thain*, ablative *bitin / bati*, genitive *ku / ki / ka*, locative *ma*.
- "To be": *chhaun* (I am), *chha* (is), *chhan* (are). Masculine nouns often end in -u/-o (*naunu*, boy).
- Dialects (from the garhwali package): Srinagariya (standard, Pauri), Rathwali, Tehri, Salani, Badhani.

## Translation tools and voice, checked 30 Nov 2026
- **Google Translate:** no Kumaoni or Garhwali. Its 2024 expansion added seven Indian languages (Awadhi, Bodo,
  Khasi, Kokborok, Marwadi, Santali, Tulu), not these.
- **Cloudflare Workers AI** (what RoamWise uses): IndicTrans2 covers 22 Indian languages but not Kumaoni/Garhwali,
  hence the Hindi-pivot + dictionary method.
- **Kumaoni translator (Hugging Face Space by swapedoc):** Hindi/Hinglish/English → Central Kumaoni, using retrieval
  over the same corpus; collecting native corrections. A reference point, not an API.
- **`garhwali` Python package (MIT):** rule-based English/Hindi ↔ Garhwali; its "voice" module is a placeholder,
  not real speech.
- **Government:** BHASHINI (MeitY) held a Garhwali-Kumaoni workshop in Dehradun on 17 Dec 2025 for voice and text
  services; Uttarakhand opened an AI voice-collection portal for Garhwali, Kumaoni and Jaunsari in Oct 2026.
- **Speech data:** the IISc/ARTPARK **Vaani** dataset has about 135 h of Garhwali and 27 h of Kumaoni speech
  (Google-funded, to be shared via BHASHINI). No production Kumaoni/Garhwali text-to-speech or speech recognition
  exists yet; RoamWise voice uses Hindi (hi-IN) for both.
- Apps: *Hello Uttarakhand* (phrasebook translator, 2019), *Speak Kumaoni* (learning app), Khabar Uttarakhand
  (news videos in both). None offers an API.

## Voice (added 30 Nov 2026)
- Page: **/speak-pahari/** — Kumaoni and Garhwali traveller phrases (`data/lexicon/phrasebook.json`), each with a play button.
- Worker: `GET /voice/pahari?lang=kfy|gbm&text=...` (`worker/handlers/pahari-voice.js`). It speaks only phrasebook lines
  and translated app strings, makes each one once with **Sarvam Bulbul v3** (Hindi voice, hi-IN, speaker shubh) and keeps
  the MP3 in R2 `MEDIA`, so every later play is free. Client: `features/i18n/pahari-voice.js` (`RWPahariVoice.speak`).
- Free tier only: Sarvam gives ₹100 of credits once (no card); Bulbul v3 costs ₹3 per 1,000 characters, so about
  33,000 characters in all. `SARVAM_TTS_MONTHLY_CHARS` (5,000) caps new audio a month; a 402 pauses Sarvam for 30 days.
- Turn it on: create a free Sarvam account at dashboard.sarvam.ai, copy the API key, add it in GitHub → Settings →
  Secrets and variables → Actions as **`SARVAM_TTS_KEY`** (a separate name, so Sarvam chat stays off). Without it the
  device's own Hindi voice reads the phrases.
- Next: Bulbul v3's pronunciation dictionary (`dict_id`) can teach the voice Kumaoni sounds such as *myoro*; a native
  recording of each phrase by the founder would beat any model.
