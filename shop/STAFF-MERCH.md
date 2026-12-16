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

## Designs

Three team designs, made in ChatGPT on the founder's Mac (15 Dec 2026), lifelike and cinematic, all with the title
lettering in the art; `roamwise.co.in` and the RoamWise logo (`icons/app-icon-source.png`) go under the title:

1. **ROAMWISE TEAM**: three trekkers on a ridge above Almora under a compass-rose sun, buransh and vultures.
2. **ROAMWISE CREW**: a traveller with red headphones on a carved Almora balcony at night.
3. **TEAM ROAMWISE**: four friends with a map on a cliff road, a monal overhead.

All three are sold two ways, both team-only:

- **General team tee**: the design as it is (back print, RoamWise logo on the chest), at the team price above. Each is a
  curated design with `"collection": "staff"` in `shop/curated-src/designs.json`; add them **after** this change is
  live on the Worker, so they are never public even for a minute.
- **Your own team tee** (the studio on `/shop/staff/`): the design plus the buyer's name, a role line and an optional
  photo, printed on the front (oversized tee, classic tee, hoodie or sweatshirt). Price: team price + the ₹100
  personalisation fee, no discounts, at most 3. It uses the shop's personalised-order route (`POST /shop/personal`,
  occasion `team`): the same word blocklist, the photo safety check, and the founder's review of every personal design
  before it prints. Role lines are limited to the buyer's own: their staff-portal title (e.g. "Founder's Associate"),
  their portal role (Marketing, Finance, Operations, ...), and "Team" / "Crew". Only the founder can print "Founder".

**Art files:** `shop/staff/art/*.png` are screen captures for now. Replace them with the full-size ChatGPT PNGs before
going live (see `shop/staff/art/README.md`); the curated (general) tees also need those full-size files.

## Who counts as team, and which role lines they can print

Every kind of team member (`worker/lib/shop-staff.js` `staffOf`):

- **Staff portal:** a Firebase sign-in whose `staff/{uid}` has a role (not `none`), is not `offboarded` and does not
  have `accessActive: false`. Every role they hold counts (`role` plus `roles[]`).
- **Team portal:** an `active` or `onboarding` row in `team_members` for their verified Google email (interns and
  employees), even before they get a staff portal role. `exiting`, `alumni` and `declined` close the store for them.
- **Founder:** `admins/{uid}`.

Role lines (`printTitles`): their own title (staff portal title or team portal role title, e.g. "Founder's
Associate", "Finance Intern"), one line for every role or track they hold (Admin, Finance, Marketing, Growth,
Support, Operations, Partnerships, Business Development, Content Creator, Design, Engineering, Quality, Product,
Research, Investor Relations), "Intern" or "Team Member" for their kind, and the general "Team" and "Crew". Only
the founder can print "Founder"; a title or role that claims it is dropped for anyone else.

## Ordering in a few taps

- Sign in once (same Google account as the staff portal). Name and role line come filled in from the portal.
- Pick a design and size, check the live preview, tap **Add my team tee to bag**: the design is saved, checked
  and put straight in the bag in that size.
- Size, delivery details (if "Remember my delivery details" stays ticked), the last design and role line are kept
  on that device only, so the next order is: open, tap, pay.
- **Order again** (top of the store) refills the bag with the last order from that device, including their own
  personalised team tee. The server only returns a personalised tee to the person who made it (`staffUid`).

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
