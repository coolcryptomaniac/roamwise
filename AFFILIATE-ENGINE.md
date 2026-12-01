# Partner (affiliate) engine

*Added 2 Dec 2026. First live programme: VideoGen (founder link `fp_ref=roamwise`).*

RoamWise earns a commission when a visitor buys from a partner after following our link.
This engine decides **which offer to show, where, and to whom**, sends every click through
one counted, disclosed hop, and shows the totals in an admin dashboard. It extends the
older travel-link registry (`affiliate-config.js`, `js/booking/affiliate-links.js`), which
still builds stay/flight/activity links from `AFF_*` ids; nothing there changed.

## The pieces

| Piece | File | What it does |
|---|---|---|
| Catalogue | `data/partner-offers.json` | Every programme. `status: "live"` = joined, with the real tracking link. `status: "apply"` = not joined: no link, never shown to travellers, listed only on the dashboard's "to join next" board. |
| Offer engine | `js/ui/partner-offers.js` | Matches a live offer to a Tusk question or a page context, renders the labelled card, counts views. |
| Counted hop | `go/index.html` | `/go/?o=<id>&p=<placement>&c=<campaign>` counts the click, shows the disclosure for a moment, then opens the partner link **from the catalogue only**. |
| Counters | `worker/handlers/aff.js`, migration `0011_aff.sql` | `POST /aff/event` (public, rate limited), `GET /aff/stats` (admin), `GET/POST /aff/config` (switches). |
| Dashboard | `admin/affiliates/` | Clicks, card views, click rate, by placement / programme / campaign, what-if calculator, counted-link builder, switches, programmes to join next. `?demo=1` shows labelled sample numbers. |
| Banner slide | `data/promos.json` (`partner-videogen`) | A slide in the existing homepage Spotlight banner. Edit or remove it at `/admin/promos/` like any other slide. |

## Where an offer appears

| Placement | When | Counted |
|---|---|---|
| `tusk` | Under an Ailon Tusk answer, only when the question is about what the offer does (e.g. "how do I make a reel of my trip"). At most twice a session. | views + clicks |
| `inline` | A page that asks for one: `<div data-rw-offer="memories" data-placement="inline"></div>` plus the script tag. Today: `/memories/` and `/nomads/`. | views + clicks |
| `spotlight` | Homepage banner slide. | clicks |
| `email`, `push`, `social`, `direct` | Links you share yourself, built on the dashboard. | clicks |

Matching (`match()` in the engine): an offer's `keywords` count on their own; its `weak`
words (`video`, `youtube`…) count only when the question also has a making verb (make, create,
edit…), so "show me videos of Almora" shows nothing. Emergency, medical, payment and account
questions never show an offer.

## Rules that are built in (do not remove)

1. **Never invent a link, an id or a commission figure.** A programme gets a `url` only after
   RoamWise has joined it, copied from that programme's own dashboard. `tests/partner-offers.test.mjs`
   fails if a programme that is not joined carries a link.
2. **Always disclosed.** Every card has a "Partner" badge and the catalogue's `disclosure` line;
   links carry `rel="sponsored"`; the `/go/` page repeats the disclosure.
3. **The traveller can say no.** "Hide partner suggestions" removes all cards for 30 days.
4. **Anonymous totals only.** A count is: day, offer, placement, view or click, campaign label.
   No account id, no IP, no device id, no question text. No Firestore rule was changed.
5. **No open redirect.** `/go/` ignores everything in the address bar except an offer id that
   is live in the catalogue.
6. **Email and push only with consent.** Nothing in this engine sends a message. Use a counted
   link in a message only for people who opted in to offers, and include the disclosure line.
7. **Follow each programme's own rules.** They are stored per offer in `rules`. VideoGen: no plan
   prices in promotional copy, no income promises, no unsolicited messages, no self-referral.

## Add or switch on a programme

1. Join the programme yourself (account, tax and payout details are the founder's).
2. In `data/partner-offers.json` set `status: "live"`, paste the tracking `url`, and fill
   `title`, `text`, `cta`, `keywords`, `weak`, `contexts`, `rules`, `source`, `checked`.
3. If the id is new, add it to `OFFER_IDS` in `worker/handlers/aff.js` (a test keeps the two in sync).
4. `npm test`, then a PR. The offer shows wherever its keywords or contexts match.

To stop a placement or a programme at once without a release: `/admin/affiliates/` → Switches
(takes effect within 5 minutes).

## What this engine does not know

Sales, approvals and commission are recorded by each programme, not by RoamWise. The dashboard
counts views and clicks; "what could this earn" is a calculator on the founder's own assumptions,
not a forecast. Reconcile real earnings in the programme's dashboard.

## Tests

`tests/partner-offers.test.mjs` (catalogue rules, matcher, page card and Tusk card in jsdom, `/go/`
safety, Worker counters, admin-only stats and switches) and `tests/partner-offers-admin.test.mjs`
(dashboard maths).
