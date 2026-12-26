# ChatGPT handoff: RoamWise Vibe Match (Dec 2026)

**Who does what.** ChatGPT does **research** (Task A, using its logged-in Instagram and the web) and **visual design** (Task B). Claude owns the logic, code, tests and debugging. Send results back to Mohit as files. Claude merges them and runs the tests.

**What's built.** `/vibe/` is an 8-question travel personality quiz. It gives one of 8 personalities, a share card (PNG) and a WhatsApp link that carries the user's referral code. It then matches the user to **group trips with strangers** and **hostels** from `vibe/catalog.json`.
- RoamWise runs no trips and takes no payment. It sends attributed leads (`utm_source=roamwise`).
- Logic: `vibe/vibe-core.mjs`, tested in `tests/vibe-match.test.mjs`. Page: `vibe/index.html`, `vibe/vibe.js`, `vibe/vibe.css`.
- `/vibe/?preview=1` shows the fictional sample entries, so you can see the design with data.

The 8 personalities (ids are fixed): `mountain-monk`, `chai-philosopher`, `trail-hunter`, `night-bus-romantic`, `party-nomad`, `story-collector`, `laptop-yogi`, `comfort-explorer`.

---

## Task A: research group-trip organisers and hostels (Instagram and web)

**Goal:** 25–40 real entries to start, focused on **Uttarakhand first** (Kumaon, Rishikesh, Mussoorie, Nainital, treks), then Himachal.
- **Group trips:** organisers running departures with strangers, like WanderOn, Zostel's Zo Trips, Instagram trip pages and trek companies.
- **Hostels:** branches of chains (Zostel, The Hosteller, goSTOPS, Moustache, and any others you find) in those places.

**Rules (important):**
- Only **public business information**: name, public website or booking URL, place, starting price, trip length, group age and size if they say it, and their public Instagram handle.
- Do **not** copy reviews, comments, photos or any private person's details. Do not include follower DMs or personal phone numbers.
- `url` must be the organiser's or chain's own **https** booking or info page. No Instagram links in `url`; put the handle in `instagram`.
- **`rating`:** leave it out. RoamWise shows only its own reviews. Do not copy Google, Instagram or Booking ratings into it.
- **`safety`:** fill it only if the organiser publicly states a registration (e.g. Uttarakhand Tourism / adventure-tourism registration, or Ministry of Tourism approval) **and** insurance. Otherwise leave it out. Do not guess.
- **`vibe`:** your honest judgement of the trip or hostel's style on five 0–10 scales:
  - `social` (quiet → party)
  - `pace` (slow → packed)
  - `thrill` (calm → adventure)
  - `plan` (loose → fully planned)
  - `comfort` (dorm and tents → hotel comfort)

  Base it on their own itinerary and description.
- **`tags`:** 2–4 from `quiet, spiritual, nature, cafe, culture, trek, adventure, budget, roadtrip, social, party, music, village, food, workation, wellness, comfort, family`.
- Add `"checked": "YYYY-MM-DD"` and `"sourceUrl"` (where you found the price) to every entry.

**Output:** one JSON array, entries in exactly this shape (do not set `sample`):

```json
{ "id": "zostel-nainital", "type": "hostel", "name": "Zostel Nainital", "chain": "Zostel",
  "place": "Nainital, Uttarakhand", "priceFrom": 699, "url": "https://www.zostel.com/...",
  "instagram": "@zostel", "vibe": { "social": 8, "pace": 5, "thrill": 4, "plan": 3, "comfort": 3 },
  "tags": ["social", "budget", "nature"], "features": { "wifi": "fast|ok|weak", "privateRooms": true, "femaleDorm": true, "cafe": true, "workDesk": false },
  "checked": "2026-12-26", "sourceUrl": "https://..." }

{ "id": "wanderon-kumaon-6d", "type": "trip", "name": "Kumaon Backpacking 6D/5N", "operator": "WanderOn",
  "place": "Kumaon, Uttarakhand", "days": 6, "priceFrom": 12999, "url": "https://wanderon.in/...",
  "instagram": "@wanderon.in", "vibe": { "social": 8, "pace": 6, "thrill": 5, "plan": 6, "comfort": 3 },
  "tags": ["social", "nature", "budget"], "groupAge": "20-35", "groupSize": "12-20",
  "checked": "2026-12-26", "sourceUrl": "https://..." }
```

**Also send a short list of 10 organisers to approach first.** These are the ones with frequent Uttarakhand departures and active Instagram, which makes them likely to pay for leads. Give their name, handle, public business contact page and why you picked them. Mohit will contact them; do not message anyone yourself.

---

## Task B: visual design of `/vibe/`

**Goal:** make the quiz feel like something people want to screenshot: playful, premium, Himalayan, mobile-first (390px wide).
- Design the hero, the question screen, the result card and the match cards.
- Also design the **share card** (1080×1350 PNG drawn in `vibe.js`, function `drawCard`).

**You may change:** `vibe/vibe.css` freely, and the text inside `vibe/index.html`.
- Change the share-card colours through the CSS variables `--vb-card-a`, `--vb-card-b`, `--vb-card-ink`, `--vb-card-accent`. The card reads them.
- For share-card layout changes (positions, sizes, adding a mountain silhouette), give Claude a mockup PNG and the measurements. Claude edits `drawCard`.
- Optional: one illustration per personality (8 images, square, 1024px, no text inside the image, consistent style). Name them `vibe/art/<persona-id>.webp`. Claude wires them in.

**You must keep:**
- Every element `id` and class used by `vibe.js`.
- Plain CSS: no frameworks and no build step.
- Readable contrast (WCAG AA).
- Visible focus outlines, and a `prefers-reduced-motion` fallback for any animation.
- The honesty notes under the matches.
- The Outfit font, unless Mohit approves a change.

**Send back:**
1. The full new `vibe.css`.
2. Any `index.html` text changes as a diff.
3. Share-card mockups, if any.
4. Art files, if any.
5. Two screenshots of how it should look: quiz and result.

---

## When it comes back (Claude's checklist)

1. Validate every catalogue entry: `node --test tests/vibe-match.test.mjs`. Invalid entries are dropped by `validEntry`, so fix them rather than ship silent gaps.
2. Spot-check 5 prices against `sourceUrl`.
3. Run the Playwright pass: the quiz flow, `?preview=1`, and download of the share card.
4. Run `npm test` and `npm run check`, then merge.
