# RoamWise creator × property matching

## What the pages do

- `/creators/match.html?role=creator&invite=founding` is the low-friction creator invite. It accepts one Instagram, YouTube, or portfolio link plus collaboration preferences and can be shared through WhatsApp, Instagram, YouTube, email, or the phone share sheet.
- `/creators/match.html?role=property` collects property preferences, stores a short draft on the device, and carries it into `/partner/join/` for the full property and manager verification.
- Signed-in verified accounts can save the same preferences to the Creator Protection worker. Only active profiles that pass trust review can appear in match results.
- Match Autopilot scores niche, destination, platform, deliverable, and budget fit. It can shortlist or invite both sides, but cannot book, publish, or move money. Cash above the review threshold or suspicious profile signals pause for a human decision.

## Collaboration tiers

| Tier | Starting point | Typical use |
| --- | --- | --- |
| Hosted barter | ₹0 cash, agreed room/meals/experiences | Most ordinary stay collaborations |
| Hybrid | Hosted value + ₹3,000–₹15,000 | Travel support or extra production |
| Paid launch | ₹15,000–₹50,000+ | New opening, multi-asset shoot, broad usage rights |
| Custom | Mutually proposed terms | Larger or unusual campaigns |

These are negotiation bands, not platform-fixed creator prices. Both sides see and accept the same dates, inclusions, deliverables, usage rights, cancellation terms, and cash amount.

## Trust and fraud controls

1. Verify email, phone, profile ownership, recent activity, and creator audience signals.
2. Verify property listing, operating identity, and the applicant's authority to offer the rooms.
3. Compare duplicate contact, device, campaign, payout, and abnormal follower-growth signals where legally available.
4. Require an exact written brief and acceptance by both sides before a campaign starts.
5. Route high-cash, conflicting, new-account, unusual-growth, dispute, and payout-change cases to a manual review queue. An admin decision is recorded before the profile can enter introductions.

## Banking and settlements

- A hosted barter has no payment order. RoamWise records the hosted benefits and agreed deliverables so both sides have one source of truth.
- A hybrid or paid campaign creates a shareable campaign/payment link. The amount shown on the server is the amount used to create the provider order; the browser does not decide the charge.
- Provider webhooks are signature-checked and idempotent before the campaign becomes funded.
- Creator payout details belong to a verified provider vendor account. Payout is requested only after the agreed work is approved, with disputes pausing release.
- RoamWise's disclosed service fee and creator settlement are separate ledger amounts. Live collection and split settlement remain disabled until provider onboarding, KYC, contracts, tax treatment, refunds, and dispute operations are approved.

The current worker supports a provider adapter for Cashfree Easy Split and a sandbox provider for testing. This is a technical flow, not a promise that live regulated payments are enabled.


## Matching engine v2 and RoamWise fee

- Scoring (100): deal style 30, theme 25, geography 20, platform 10, budget 10, hosted benefits 5. Themes and places use synonym/region closeness (e.g. yoga ≈ wellness, Almora ⊂ Uttarakhand).
- Hard gates: no shared deal style or an unbridgeable cash gap is incompatible (score capped at 40, action `hold`).
- Thin profiles (completeness < 60%) get `ask_for_details` rather than an introduction.
- `rankMatches(subject, candidates)` returns the best opposite-role partners, de-duplicated, each with reasons, tier and fee quote.
- Fee (`PLATFORM_FEES`, proposal): paid by the property, never deducted from the creator. Cash deals 8% of the cash fee (min ₹99); hosted barter flat ₹299 due only after the stay is completed. No fee unless both sides accept the brief.
- `quoteCollaboration` is disclosure only. The worker's `CREATOR_PLATFORM_FEE_BPS` default is 1500; align it with these defaults in a separate payments review (AI-ROLES rule 7) before live collection.

## RoamWise Match (swipe deck, `/creators/swipe.html`)

- Server: `worker/handlers/match-swipe.js` (`/match/deck`, `/match/me`, `/match/swipe`, `/match/report`, `/match/names`), pure logic in `worker/lib/match-swipe-core.js`.
- Identity is linked automatically the first time: admin link (`ownerListings`) wins; else the caller's self-listed property (`selfListing/{uid}`); else the creator application whose email matches the caller's **verified** sign-in email. A listing already linked to another account is never taken over.
- Cards hold public-safe fields only (no phone, email, WhatsApp, owner uid, notes). Creators show first name + initial.
- Tags are earned from data: Verified, New (30 days), Experienced, Open to creators, Stay included, Paid collabs, Barter-friendly, Founding member, Ambassador, Liked you, Top match (fit ≥ 80), Near you (same state). Exploration "Wildcard" cards keep the deck from becoming an echo chamber.
- Likes are the same `matchInterest` docs; contact cards still unlock only on a mutual yes (firestore.rules unchanged). Mutual likes and priority likes push the other side (category `partner`).
- Plan limits (tier-matrix.js): likes/day 10/25/50/100, priority likes/week 1/3/5/10, rewinds/day 0/3/10/∞, "liked you" revealed first 0/5/20/∞. Founder = Elite. Passes are free and never leave the device.
- On-device learning (`creators/swipe-core.mjs`): every swipe nudges weights for niches, region, deal style, tags and kind; ranking = server fit + learned affinity + ~15% exploration. Streaks and rewinds live on the device.
- Safety: report/block (D1 `match_blocks`, hidden both ways for likes), safety centre, "never pay outside RoamWise", written brief before travel.
- Follow-up for a separate rules review (AI-ROLES rule 7): clients can still create `matchInterest` directly under the old rule, which bypasses the like allowance; tighten to Worker-only writes once Match is the only entry point.
