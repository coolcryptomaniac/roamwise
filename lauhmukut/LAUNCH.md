# RoamWise cinema: Lauh-Mukut on our own Cloudflare storage (built 1 Jan 2027, OFF until enabled)

Page: `/lauhmukut/`. Backend: `worker/handlers/cinema.js`, rules and prices in `worker/lib/cinema-core.js`, tests in `tests/cinema.test.mjs`. No new secret and no Firestore rule change (`cinemaOrders` and `cinemaScreens` are written by the Worker only; browsers are denied by default).

## How it protects the film
- Sign in, then pay. The order belongs to that account; access is worked out from paid orders each time.
- The film is stored as short AES-128 encrypted pieces. A new key is needed about every 5 minutes, and a key is given only to the buyer's own sign-in, inside the paid time, on the active screen.
- One screen per account: the newest one plays, the older one stops at its next check (within about 2 minutes, or at its next key).
- The buyer's email moves across the picture; prompts text is stamped with it too.
- **It is not DRM.** A buyer with technical skill can still save what their browser plays, and screen recording is not blocked. VdoCipher or similar can replace the player later.

## To go live, in this order
1. On a computer with ffmpeg: `node tools/cinema/package.mjs "final cut.mp4" lauh-mukut`, and the same with `lauh-mukut-tutorial`.
2. `npx wrangler login`, then `node tools/cinema/upload.mjs`. Keep the `cinema-out/records` folder private and never commit it.
3. Prompts: upload a text file to the `roamwise-records` bucket as `cinema-notes/lauh-mukut.md`.
4. In Firestore create `config/cinema`: `{ enabled: true, environment: "live" }`. It must match the Worker's `CASHFREE_ENV`; otherwise the shop stays closed.
5. Buy the film once with a real ₹49 payment and watch it on an Android phone, an iPhone and a laptop.
A pack can be bought only when every part of it is uploaded. To close sales, set `enabled: false`; people who paid keep their access.

## Reviews, private calls and enquiries (added 1 Jan 2027, evening)
- **Reviews:** only an account that has paid for the film can post; one review per account (posting again replaces it). Shown as first name and last initial. A review with a link, an email address or a phone number is saved as `pending` and stays hidden until its `status` in `cinemaReviews` is set to `published`. To remove one, set `status` to `hidden`.
- **Private video Q&A:** the `meet` pack (everything + one 20-minute call) is ₹9,999 with no launch discount, and at most 8 are sold in any 30 days (`CALL_MONTHLY_MAX`). After paying, the buyer sends times and a question; it lands in `cinemaCalls/<order id>` with `status: requested`. Nothing is emailed automatically: check that collection, then write to the buyer to fix the time. Refund = Cashfree refund + order `status: refunded`, as below.
- **Enquiry address:** the page shows `films@roamwise.co.in` (`ENQUIRY_EMAIL`). **Create that address (or an alias to the founder inbox) at the mail provider before enabling the cinema**, or change the constant.
- **Chapters:** `chapters.json` holds jump points for the player. The times are for the v19 cut; rebuild it from the final cut's edit list before launch.
- `cinemaReviews` and `cinemaCalls` are Worker-written only, like the other cinema collections (browsers denied by default).

## Premiere page (added 1 Jan 2027, night)
- The page is now a premiere page: film-still hero, countdown, story teasers, cast and scene rails, song list, ticket-style packs, share button and a sticky ticket bar on phones. Stills in `img/` were taken from the v19 cut; replace any that change in the final cut.
- **Premiere: Friday 15 January 2027 (Uttarayani), 6 pm IST** (`PREMIERE_AT` in `worker/lib/cinema-core.js`). To move it without a deploy: set `premiereAt` (an ISO time, e.g. `2027-01-15T18:00:00+05:30`) on Firestore `config/cinema`. It only shows the clock; it does not open sales. Without it no clock is shown.
- Search engines may index the page (the `noindex` line was removed on 2 Jan 2027).


Refund in Cashfree, then set the order's `status` in `cinemaOrders` to `refunded`. Access closes at once.

## Advance booking and group passes (added 1 Jan 2027, late night)
- **Advance booking:** once the cinema is enabled, people can pay before the premiere. The film will not play before the premiere time, and a ticket bought early gets its 48 hours from the premiere, not from payment. The page shows "Booked. Opens …".
- **Group passes (a fest, a school, a village hall):** create Firestore `cinemaPasses/<CODE>` with `{ active: true, pack: "film", max: 500, label: "Spring Fest pass", expiresAt: "2027-01-31T23:59:59+05:30" }`. CODE is 6 to 16 capital letters and digits. A signed-in viewer types it under "Have a pass code?" and gets the film once; the code stops at `max`. Each use is a `cinemaOrders` row at Rs 0 with `passCode`. To stop a code set `active: false`. A pass gives the film only, never the tutorial or a call.
- Counting uses of a code: query `cinemaOrders` where `passCode == <CODE>` and `status == paid`.

## Pre-orders, songs, photo and video reviews, buyers abroad (added 2 Jan 2027)
- **Address:** the page moved to `/lauhmukut/`. `/media-shop/cinema/` forwards there and keeps `?order_id=`.
- **Pre-order prices** (`prePaise` in `cinema-core.js`): film Rs 39, film + tutorial Rs 119, film + tutorial + prompts Rs 239, until the premiere. Then Rs 49 / 149 / 299 to 31 January, then Rs 99 / 249 / 499. The private call has no discount.
- **Selling before the film is uploaded:** set `preorders: true` next to `enabled: true` on `config/cinema`. Only the film pack can be sold this way. The page promises a full refund if the film has not opened within 14 days of the premiere date (`PREORDER_REFUND_DAYS`). Refunds are made by hand in Cashfree.
- **If the film will be late, move `premiereAt` BEFORE the old time passes.** Otherwise the 48 hours of every pre-ordered ticket start running with nothing to watch.
- **Buyers abroad:** set `international: true` on `config/cinema` only after Cashfree has switched on international cards (Dashboard > Settings > Payment Gateway > Payment Methods). Until then a `+country code` number is refused before any payment. The charge is always in rupees.
- **Photos and videos with a review:** up to 3 photos (5 MB) and 1 video (80 MB), buyers only, kept in the private `roamwise-records` bucket under `cinema-reviews/`, 2 GB in total. They always wait for approval at `/admin/cinema/`. Photos are redrawn in the browser first, which removes the place and time stored in the file; videos are sent as they are.
- **Songs:** `songs.json`. Add a song only after opening its link. Kale Kauwa was not on the stores on 2 Jan 2027.

## Limits
Every piece is one Worker request: about 600 to 1,000 for a full viewing. The free plan's 100,000 a day is shared with the whole site, so plan for the paid plan on a busy day.

## Decide before enabling
GST on digital sales, refund wording, the online age rating, a censor certificate for any public screening, and whether festivals on the list accept a film that is already online. Launch prices end 31 Jan 2027 23:59 IST (`FEST_ENDS_MS`); move that date if the film comes out later.
