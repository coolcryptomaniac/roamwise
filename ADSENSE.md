# AdSense on roamwise.co.in

Publisher ID `ca-pub-4943859484482348`. `/ads.txt` authorises it (checked live on 18 Dec 2026).

## Where ads may appear (enforced by `tests/adsense-placement.test.js`)

| Place | Format | Rule |
|---|---|---|
| `/blog/*.html`, `/guides/*.html` articles | In-article (native) | One before the 4th section heading; a second before the 6th only past 1,500 words. Never above the fold, never right after a photo, never beside the "Plan a trip" box, FAQ or sources. Not on the two hub pages. |
| Web app, **Plan** view | Responsive display | Below the search results. |
| Web app, **Explore** view | Responsive display | Between "Legendary Circuits" and "Hub & Spoke India". |

Never: the app home screen, shop, checkout, payments, wallet, admin, staff, sign-in, legal, 404 or any page with a pay button nearby. Never inside the Android/iOS app (AdSense is websites-only), on Data Saver or on 2G. Every filled ad is labelled "Advertisements"; an unfilled one is hidden.

## Turning ads on

1. AdSense > Ads > By ad unit: create an **In-article** unit and a **Display** unit (responsive).
2. Paste their numeric IDs into `assets/ads/ad-slots.js` (`inArticle`, `display`), then bump its `?v=` in `index.html` and `tools/build-editorial.js` and run `npm run content:build`, so cached copies refresh. Until then no manual ad shows.

## Dashboard settings (only the account owner can change these)

- **Auto ads off** for roamwise.co.in (Ads > By site > edit). If you keep Auto ads, turn off **Overlay formats** (anchor, vignette, side rail) and **Intent-driven formats**, set **Ad load** low, and add page exclusions for `/shop/`, `/pay/`, `/my-payments/`, `/wallet/`, `/admin/`, `/staff/`, `/auth/`, `/onboard/`, `/exitfeedback/`.
- **Blocking controls > Content > Sensitive categories**: block Dating, Gambling & betting, Get rich quick, Astrology & esoteric, Drugs & supplements, Weight loss, Cosmetic procedures & body modification, Sexual & reproductive health and Consumer loans. Leave travel-relevant general categories (Travel & tourism, Hotels, Airlines, Vehicles, Outdoor gear) allowed, which is the default.
- **Blocking controls > Ad review center**: block anything misleading as it shows up.
- **Privacy & messaging > European regulations**: publish Google's certified consent message (privacy.html already promises it).
- If AdSense still shows the site as "Needs attention" or rejected (August 2026: "Low value content"), request a review only after these changes are live.
