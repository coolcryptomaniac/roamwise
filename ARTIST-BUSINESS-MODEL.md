# Artists gallery: business model and onboarding

Status: **current** (Oct 2026). Introductory model, to be reviewed after the first 10 artists.

## Principles (current, founder decision 2026-10-19)
- **Free for every artist.** For now every artist is a founding artist with all features at no cost. No paid tiers are offered (earlier drafts of 199, 499, 999 and 1,999 were dropped to avoid charging artists).
- **Thank-you contribution only.** If a buyer came through RoamWise, an artist may share a thank-you. Optional, any amount, no fixed percentage, adjusted with time. Never present it as a fee. Not collected through the site.
- **No fixed commission today.** Artists sell directly; RoamWise never handles sale money.
- **Possible future commission.** The founder may later set a standard commission in the 5 to 20% range on sales that come through RoamWise. Do not publish the range. The terms promise written notice before it applies and no effect on earlier sales: change the terms text and tell artists before switching it on.
- **No exclusivity, no lock-in.** Artists edit or remove their page any time. Nothing goes live until the artist approves it.
- **Invited artists:** Natasha (Brand Ambassador) and Jagriti (Featured Artist) have full features.
- **Painting of the week** on the homepage is chosen by RoamWise (`spotlight` in `artists-data.json`), not sold.

## What artists get (`plans.founding` in `creators/artists-data.json`)
Own page (`/creators/<id>/`, a static page written by `npm run artists:build` from `artists-data.json`; noindex until it has a bio and one painting with a photo; the old `artist.html?a=<id>` link redirects there), up to 24 paintings, gallery listing, Kala presenting the work (Sacred art gallery, wall preview, finder, comparison), price tiers, institutional buyer matches where found, enquiry log with CSV export. The old `plan: free` value still exists in the code as a restricted listing (6 paintings, no Kala) but is not used for new artists.

## Onboarding flow (self-serve, no contact; changed 3 Dec 2026)
Nobody at RoamWise has to touch a normal application. The old route (email founder@roamwise.co.in, then `tools/add-artist.js`) is retired for new artists; `tools/add-artist.js` still works for invited artists (Natasha, Jagriti).
1. Artist opens `creators/join-artist.html`, presses Start and lands in the hub `/onboard/?role=artist` (see `onboard/README.md`): sign-in, details, art forms, bio, **one line per work** (`artworkList`: `Title | size | medium | price or "on request"`), a choice to show their WhatsApp to buyers (`showWhatsapp`), photos (3 to 40, uploaded in the form), online agreement signed with server-side evidence.
2. `decide()` in `onboard/core.mjs` takes the artist to `live` once the email is verified. Flags (duplicate phone or profile, third-party payout) go to the founder queue; the artist is told by email. That is the only "special case" contact.
3. The public page is `creators/self-artist.html?s=<slug>`, rendered from `GET /onboard/artist?s=` (`worker/handlers/onboard-artist.js`, shaping in `onboard/artist-page.mjs`). The gallery (`creators/gallery.js`) adds live self-onboarded artists from `GET /onboard/artists` (10 minute KV cache). Photos are served from R2 via `/media/p/<key>`.
4. Private data never leaves the Worker: email, payout, documents and the phone number (shown only if the artist chose Yes). Withdrawing, pausing or rejecting an application removes the page within the cache window.
5. Self-onboarded pages are not static and not in the sitemap or `artists-data.json`; they are not indexed by `npm run artists:build`. Moving an artist into `artists-data.json` (static, crawlable page) stays a founder choice.
6. Spotlight: edit `spotlight` in `artists-data.json` (`artistId`, `artworkId`, `label`, `note`); only curated artists can be spotlighted for now.

## Open items
- Before introducing any commission: update `creators/artist-terms.html` and give artists written notice, then decide how to collect it (needs a separate payment and legal review, see AI-ROLES-AND-HANDOFF rule 7).
- Get each artist's written consent for page, photos and prices (Natasha and Jagriti are still pending).
- Have a CA or lawyer read `artist-terms.html` and the refund-policy artist section.

## Plan for artist 101 onwards (decided 19 Oct 2026)

- First 100 artists: **founding**, every feature free (`launchOffer.limit` = 100). Natasha and Jagriti are invited and free for good. Founding artists keep what they were promised.
- Most artists run on **autopilot**: self-serve and automated, no hands-on support.
  - Free listing: 6 paintings, gallery listing, enquiries to their own WhatsApp.
  - Autopilot ₹199 one-time: 24 paintings, Kala presenting, wall preview, finder, comparison, price tiers, enquiry log.
  - Spotlight add-on ₹499 for 30 days (homepage Painting of the week).
- **Premium ₹1,999 (90 days)** is the only tier with a person helping: setup, bio and photos, collection tour with Kala, buyer research list, priority WhatsApp.
- Thank-you contribution stays optional at every stage. A private 5-20% commission is still only an idea; it needs written notice and updated terms first.
- Before charging: confirm GST with the CA, and have the terms and refund wording reviewed.
- Onboarding: `node tools/add-artist.js file.json [--write]` defaults to founding while spots remain, then requires `--plan`.
