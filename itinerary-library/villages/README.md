# Village Atlas (Village Corner data)

2,680 hill villages — Kumaon 750, Garhwal 750, Himachal 600, North East 420, Ladakh 160 — built from open data,
mirrored to R2 (`roamwise-media`) by `.github/workflows/r2-mirror-site-media.yml`, refreshed yearly by
`.github/workflows/village-atlas.yml`, with dated snapshots kept in `roamwise-records/village-atlas/<date>/`.

| File | What |
|---|---|
| `manifest.json` | regions, counts, sources, notes; `photos` appears after the first photo run |
| `<region>.json` | compact records: `id` (GeoNames id), `n` name, `hi`, `d` district, `la`/`lo`, `e` elevation m, `tags`, `near` [kind, name, km], `town`/`rail`/`air` [name, km], `hotels`, `s` score, `known` |
| `photos.json` | per village: up to 10 Commons photos (closest first; widened to 8 km when fewer than 3), author, licence, file page, distance `km`, Commons thumb, `r2` key for the best 3 (written by CI) |
| `cl` in each record | monthly high/low °C and rain mm, TerraClimate 1991–2020, CC0, ~4 km grid (added by `enrich_climate.py` in CI) |
| `curated.json` | **the team's file**: homestay partners, verified notes, better photos, name fixes, Hindi names, hide |

**Facts are computed, not written:** distances are straight-line from GeoNames points; tags come from elevation and
mapped nearby features (remote-work = 1,200–2,600 m within 30 km of a town; wedding = ≤2,400 m, ≤25 km from a town,
≤160 km from a railhead; trek = ≥2,200 m or a peak/pass/glacier/lake nearby; less-visited = ≥25 km from a town and no
hotel mapped within 10 km). RoamWise has not visited each village; the app says so and lists what to verify.

**Adding a homestay after a meeting** (e.g. with the rural incubation team): find the village id in the app (Village
Corner → Run a homestay here?), add to `curated.json`:
`"gn1263123": {"homestays": [{"name": "…", "partnerId": "…"}], "verified": "2026-12-05", "note": "…", "hiFix": "मुनस्यारी"}`
then push — the workflow rebuilds and opens a pull request. Only public business contacts, with the owner's consent.
Run locally: `python3 tools/village-atlas/build_atlas.py` (downloads GeoNames) and `--check`.

**Culture, permits and cost** come from `features/village-atlas/region-guide.js` — one profile per region / North-East
state, labelled "regional" in the app. Cost ranges quote RoamWise's own sourced research (date in `COST_CHECKED`);
regions without research say so. Edit that file once and every village in the region updates.
The refresh job runs yearly in full and every Sunday until every village has been checked for photos.
