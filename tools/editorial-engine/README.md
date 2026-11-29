# Editorial engine

Grows `/blog/` and `/guides/` every day and keeps old articles current, at zero recurring cost.

## What runs, and when

`.github/workflows/editorial-engine.yml` runs daily at 06:11 IST (and on demand from the Actions tab):

1. **Queue** (`run.mjs`). Topics come from `content/editorial/topic-seeds.json` plus one destination guide for every place in `media/destinations/manifest`. A topic is skipped if an article with the same slug exists or its title is ≥ 60 % similar to one.
2. **Research** (`research.mjs`). Facts are pulled from Wikipedia and Wikivoyage (free, no key) and numbered `F1, F2…` with their source URL. Optional `officialLinks` on a seed add government or operator pages.
3. **Draft** (`draft.mjs`). GitHub Models (`openai/gpt-4.1-mini`, free with the workflow's own token) writes an outline, then the intro, then each section, citing facts as `[F#]`. Those become numbered source links. Every article opens with a "How this was made" note.
4. **Review** (`review.mjs`). Mechanical gates: length, at least `minSources` sources, citation density, no 12-word phrase copied from a source, and unsourced figures flagged. Then an AI fact-check against the facts, with one repair pass. Anything that still fails is dropped and logged, not published.
5. **Refresh.** Articles older than `refreshAfterDays` (365), or with dead source links, are re-researched and rewritten the same way.
6. **Photos** (`tools/editorial_photos.py`). Freely licensed Wikimedia Commons images (CC0, PD, CC BY, CC BY-SA) are matched to each article's `photoQueries`. Both leading keywords must appear in the file's own title or description. Images are saved as WebP under `assets/editorial/<slug>/`, and their alt text, author, licence and source go into the article. Credits print under every article. This step also fills in any older article that still has no photo.
7. **Build and PR.** `npm run content:build`, the sitemap and `check-editorial` run, then **one pull request** opens with the day's work and the report (`editorial-engine-report.md`). Merging the PR publishes.

## Settings — `content/editorial/engine.json`

| key | meaning |
| --- | --- |
| `dailyNew` / `dailyRefresh` | articles written / refreshed per run |
| `words.min/target/max` | length gates (articles are as long as the topic needs, not padded) |
| `minSources` | minimum distinct sources per article |
| `model` | GitHub Models model id |
| `autoPublish` | `false` = a person merges the PR (today's policy). `true` merges automatically. |

**Before switching `autoPublish` on**, update `editorial-policy.html` and `content/editorial/README.md`. Both currently promise readers that a person checks each article before it goes live.

## Why not thousands of articles a day

Search engines treat mass-produced pages as "scaled content abuse", and AdSense has already rejected the site once for low-value content. So volume grows by a few well-sourced articles a day. The free GitHub Models limits cap it there anyway. At two new articles a day that is roughly 700 a year, each with real sources and photos.

## Run locally

```bash
GITHUB_TOKEN=<token with models:read> node tools/editorial-engine/run.mjs --new 1 --refresh 0
python3 tools/editorial_photos.py            # fill photos for any article without one
npm run content:build && npm run content:check
```
