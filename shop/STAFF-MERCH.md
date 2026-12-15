# RoamWise Team Store (staff merch)

Founder's ask (15 Dec 2026): "we need in merch our roamwise staff branding merch which is hidden from normal users".
First user: Priyanshu, joining 19 Dec 2026.

## What the team gets

| Item | Product (Qikink blank) | Team price | Shop price for the same blank | Profit at team price |
|---|---|---|---|---|
| Team oversized tee | Oversized Classic T-Shirt, black | ₹899 | ₹1,299 | ≥ 20% |
| Team hoodie | TriLayer oversized hoodie, black | ₹1,699 | ₹2,549 | ≥ 20% |
| Team sweatshirt | TriLayer crewneck sweatshirt, black | ₹1,149 | ₹1,699 | ≥ 20% |
| Team cap | Classic snapback, black | ₹599 | ₹899 | ≥ 20% |
| Team mug | Black 11 oz mug | ₹449 | ₹649 | ≥ 20% |
| Team tote | Large tote bag, black | ₹549 | ₹799 | ≥ 20% |

- Every price comes from `priceFor(type, 'staff')` in `worker/lib/shop-engine-core.js`: the lowest price that still keeps
  the founder's 20% profit floor after the Qikink blank, printing (back print + chest badge on apparel), 5% / 18% GST,
  courier and the 2.36% payment fee. Change the cost model there and the team prices follow.
- No code, member price, bulk price or Coins can take a team item lower (`maxDiscount` 0). Delivery as in the shop:
  ₹99 under ₹1,000, free from ₹1,000.
- At most 3 of each item per order (team kit, not stock for resale). Each order records the team member (`staffUid`).
- Pay by card / UPI (Cashfree), our UPI ID, or **RoamWise Cash** (wallet credit): giving a team member RoamWise Cash is
  how to give them kit as a perk.

## Design

House style, not code-drawn: cinematic AI art for the back print, with the title lettering in the art, plus the
small chest badge on the front (founder layout, 30 Nov 2026). Three directions are queued for the free cloud art
engine (`shop/engine/cloud-art-queue.json`, keys `staff-*`, collection `staff`):

1. **ROAMWISE TEAM**: three travellers on a Panchachuli ridge at first light, a compass-rose sun, buransh in front.
2. **ROAMWISE CREW**: a hooded traveller on an old Almora rooftop at night, gold route lines joining villages in the stars.
3. **TEAM ROAMWISE**: a team of four on a cliff-road switchback at golden hour, a monal overhead.

Run "Shop — cloud art engine" with `only` = `staff-team-dawn,staff-crew-night,staff-trail-builders` (free-tier
Workers AI; candidates land on the branch `shop-art/candidates`, nothing is listed). Pick one (or ask for redraws),
then add the picked PNG to `shop/curated-src/` with a `designs.json` entry like:

```json
{ "id": "auto-20261215-roamwise-team", "src": "roamwise-team.png", "title": "RoamWise Team",
  "tagline": "Team kit, made in the hills.", "collection": "staff", "keep": "largest",
  "pocket": [x0, y0, x1, y1], "products": ["hoodie", "sweatshirt", "cap", "mug", "tote-bag"] }
```

`collection: "staff"` is what makes it team-only. Add it **after** this change is live on the Worker, so the
design is never listed publicly even for a minute.

## Who counts as team

A Firebase sign-in whose `staff/{uid}` record has a role (not `none`), is not `offboarded` and does not have
`accessActive: false`, or a founder admin (`admins/{uid}`). This is the same test the staff portal uses, so:
activate someone in the staff portal and the Team Store opens for them; offboard them and it closes.

## How it stays hidden

- Server side (the real lock): staff designs are skipped in the public catalogue, product feed, search, click
  counts, "Popular now", hero rails and the ChatGPT shop tools. Only `POST /shop/staff/catalogue` lists them, and only
  for an active team member (403 for anyone else). `/shop/quote` and `/shop/order` accept staff items only with
  `{ staff: true, idToken }` from an active team member.
- Page: `/shop/staff/` is `noindex`, not in the sitemap and not linked from the shop. The staff portal links to it.
  The page and its art files are public files on the site; they show nothing to a non-member, because the products
  come only from the Worker.

## Files

`worker/lib/shop-staff.js` (rules), `worker/lib/shop-engine-core.js` (staff price, staff rows skipped by default),
`worker/handlers/shop-order.js` (staff catalogue, quote/order gate), `shop/staff/` (page), `staff/index.html`
(portal link), `tests/shop-staff.test.mjs`.
