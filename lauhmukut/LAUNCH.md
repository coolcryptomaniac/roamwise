# RoamWise cinema: Lauh-Mukut on our own Cloudflare storage (built 1 Jan 2027, OFF until enabled)

Page: `/lauhmukut/`. Backend: `worker/handlers/cinema.js`, rules and prices in `worker/lib/cinema-core.js`, tests in `tests/cinema.test.mjs`. No new secret and no Firestore rule change (`cinemaOrders` and `cinemaScreens` are written by the Worker only; browsers are denied by default).

## How it protects the film
- Sign in, then pay. The order belongs to that account; access is worked out from paid orders each time.
- The film is stored as short AES-128 encrypted pieces. A new key is needed about every 5 minutes, and a key is given only to the buyer's own sign-in, inside the paid time, on the active screen.
- One screen per account: the newest one plays, the older one stops at its next check (within about 5 minutes, or at its next key).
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


## Tickets, codes, gifts and refunds (rewritten 2 Jan 2027, late evening; replaces older lines below where they differ)
- **Time:** a ticket can be started on any day within 30 days of payment (or of the premiere, if later). The 48 hours start at the first Play (`startedAt` on the order). Someone who is watching when they end can finish, for up to 3.5 hours.
- **Support desk:** `/admin/cinema/` (`worker/handlers/cinema-desk.js`). Someone who paid on WhatsApp, in cash or abroad gets a one-person code and a ready WhatsApp message with a link, `/lauhmukut/#code=…`. A UPI, bank or PayPal reference makes codes once (`cinemaPassRefs`). Check the money in your own app; a screenshot is not proof.
- **Group code:** 2 to 5,000 seats, one per account, film only. Seats are separate records (`cinemaPassSeats`), so a crowd cannot go over the limit.
- **Gift:** "This is a gift" at checkout gives the buyer a code (`LG…`, 180 days) instead of the film.
- **Refund:** Find the buyer, press Refund. It calls Cashfree once per order (the refund id cannot repeat), closes the ticket and any gift or moved code, and emails them. Refunds made in the Cashfree dashboard close the ticket too, if `REFUND_STATUS_WEBHOOK` is sent to `/cinema/cashfree/webhook` (Cashfree > Developers > Webhooks). **Not yet tried with real money.**
- **Refund rule on the page:** full refund if Play was not pressed, within 7 days of paying or any time before the premiere; the second payment if paid twice; anyone it will not play for. To change it, edit "Good to know" in `index.html`.
- **Lost payments:** every 5 minutes the timer asks Cashfree about payments older than 50 minutes that nobody came back to. A payment that arrives after that still opens the ticket. Paying twice shows under "Needs you".
- **Receipts** say no GST was charged. Change `cinema-mail.js` and the line above the Pay button on the day RoamWise registers.

## Advance booking and group passes (added 1 Jan 2027, late night)
- **Advance booking:** once the cinema is enabled, people can pay before the premiere. The film will not play before the premiere time, and the 30 days to start begin at the premiere. The page shows "Booked. Opens …".
- **Group passes:** make them at `/admin/cinema/`.

## Pre-orders, songs, photo and video reviews, buyers abroad (added 2 Jan 2027)
- **Address:** the page moved to `/lauhmukut/`. `/media-shop/cinema/` forwards there and keeps `?order_id=`.
- **Pre-order prices** (`prePaise` in `cinema-core.js`): film Rs 39, film + tutorial Rs 119, film + tutorial + prompts Rs 239, until the premiere. Then Rs 49 / 149 / 299 to 31 January, then Rs 99 / 249 / 499. The private call has no discount.
- **Selling before the film is uploaded:** set `preorders: true` next to `enabled: true` on `config/cinema`. Only the film pack can be sold this way. The page promises a full refund if the film has not opened within 14 days of the premiere date (`PREORDER_REFUND_DAYS`). Refunds are made by hand in Cashfree.
- **If the film will be late, move `premiereAt` BEFORE the old time passes.** People then see the new time at once.
- **Buyers abroad:** set `international: true` on `config/cinema` only after Cashfree has switched on international cards (Dashboard > Settings > Payment Gateway > Payment Methods). Until then a `+country code` number is refused before any payment. The charge is always in rupees.
- **Photos and videos with a review:** up to 3 photos (5 MB) and 1 video (80 MB), buyers only, kept in the private `roamwise-records` bucket under `cinema-reviews/`, 2 GB in total. Photos go up when the image check is clean; videos wait for approval at `/admin/cinema/`. Photos are redrawn in the browser first, which removes the place and time stored in the file; videos are sent as they are.
- **Songs:** `songs.json`. Add a song only after opening its link. Kale Kauwa was not on the stores on 2 Jan 2027.

## Trailers, chat, one-person codes, safer payments (added 2 Jan 2027, afternoon)
- **Trailers:** `show.js` lists them by YouTube id. The silent trailer behind the title is the story trailer; it is skipped on data saver, 2G and reduced motion, and the still stays if YouTube does not start.
- **Premiere chat** (`worker/lib/cinema-chat.js`, Durable Object `CINEMA_CHAT`): opens 30 minutes before the premiere, closes 5 hours after. Ticket holders only. 1,500 people a hall, 12 halls, filled one after another. Links, phone numbers and abuse are refused; one message every 3 seconds. Sign in with an admin account to get Remove and Mute. `config/cinema.chat`: `false` closes it, `true` keeps it open.
- **Reviews** go up by themselves, good or bad. Only spam, contact details, abuse, unclear photos and videos wait. Never hide a review because it is critical; reply to it on `/admin/cinema/`.
- **One-person watch codes:** made on `/admin/cinema/`, for someone abroad who paid another way. Make a code only after the money has arrived.
- **Payments:** a payment window closes after 45 minutes; pressing Pay twice reuses the same payment; opening the page or trying to buy again asks Cashfree about open payments from the last 3 days, so a lost message never loses a ticket.
- **Late film:** if nothing is uploaded when the clock reaches zero, nothing opens and no ticket starts running. If the film arrives within 14 days, the 30 days to start begin at the upload. Moving `premiereAt` early is still better, because people see the new time.

## Emails, live numbers and big-screen shows (added 2 Jan 2027, evening)
- **Emails** (`worker/lib/cinema-mail.js`, sent by the 5-minute timer): a thank-you right after payment; for people who booked early also the day before, on the day, and "it is open". Each goes once (`cinemaMail`). A refused email is tried three more times. At most 40 reminders go out every 5 minutes, and the mail provider's own daily limit still applies. If more than about 400 people pre-order, move the Worker to a provider plan with a higher daily limit first.
- **Live numbers:** `GET /cinema/live`. A number below 10 is not shown to the public (`config/cinema.showFrom` changes that). Only real paid tickets are counted, never free passes. The founder sees every number at `/admin/cinema/`.
- **Big-screen shows:** make a code at `/admin/cinema/`; the venue opens `/lauhmukut/screen/`. One code = one venue, one computer (a signing key its browser cannot export), one time window of up to 14 days. Before the doors only the first 5 minutes play. Doors open 15 minutes early; the code dies 30 minutes after the end. "Stop this code" ends a running show within about 10 minutes, when its next key is refused and the pieces already loaded run out. The venue's name is on the picture. Opens are logged in `cinemaScreenLog`.
- **Projector copy:** `package.mjs` also makes a 1080p version when the source is 1080p. Only screenings get it.
- **Permission:** a public show in India needs a CBFC certificate or an exemption under section 9 of the Cinematograph Act, 1952. The form asks for its number. The organiser normally applies for the exemption.

## Two copies of the finished film (added 2 Jan 2027)
1. **RoamWise copy**, for our page and big-screen shows: `node tools/cinema/promote.mjs "final cut.mp4" roamwise.mp4`, then `package.mjs`. It adds a 6-second opening card, a small corner note as three songs start and at the interval, and a 25-second end card with a QR code to `/lauhmukut/?via=film`. If a copy leaks, the promotion goes with it. Set the times in `tools/cinema/cards/plan.json` from the final cut first, and use the shifted chapters file the tool writes.
2. **Store copy**, for Filmhub, Prime Video and other stores: no cards, no links, no QR, no burned-in subtitles through the film, at most 2 seconds of black at each end, and a separate English SDH subtitle file. Export it from the edit as ProRes 422 HQ, 1080p. Filmhub refuses a film with links or promotion in it.

**When a copy turns up online:** save the link, a screenshot and the date. On YouTube, use the Copyright Match Tool or the removal form. To keep a copy up and take its advertising money, YouTube needs Content ID, which we do not have; a Content ID service may apply it for a share. On Facebook and Instagram, apply for Rights Manager. Never claim a review, a reaction or a short quote.

## Hardware protection (DRM), optional and not bought yet
Our own encryption does not stop screen recording. Only hardware DRM does, and only on some devices: Safari on a Mac, iPhones, many Android phones, and Windows 11 with PlayReady. Nothing stops a camera pointed at the screen, or an HDMI recorder that ignores copy protection.
Big-screen shows are ready for VdoCipher: buy a plan, ask them to switch on FairPlay, upload the film and a five-minute test clip, set the Worker secret `VDOCIPHER_API_SECRET`, then on `config/cinema` set `drmVideo` and `drmTestVideo` to the two video ids. From then on a show opens only in Safari on a Mac. Written from their documentation; **not tested with a real account**. A DRM player asks for its licence at the start, so "Stop this code" cannot end a DRM show that is already playing.
A cinema with a digital projector usually wants an encrypted DCP and a KDM (a key for one projector and one time window). A post-production lab makes both. That is the strongest protection there is, and it is a file, not a stream.

## How many people it can take
Tested on 2 Jan 2027 in Cloudflare's own runtime (workerd) on one small machine: 2,999 people bought and started the film within about a minute with no server error; 2,001 were in the chat together with messages arriving in about half a second. Live traffic is spread over many machines.
What stops first is the plan, not the code. One full viewing of a 92-minute film is about 600 Worker requests and about 80 Firestore reads:
- Cloudflare **free** plan, 100,000 requests a day for the whole site: about **160 full viewings a day**. Then the site's API stops until 5:30 am IST. The founder said on 2 Jan 2027 that the account is on the USD 5 plan: 10 million requests a month included, about 16,000 viewings, then a small charge per million. Check Cloudflare > Workers > Plans once before the premiere.
- Firestore free quota, 50,000 reads a day: about **600 viewings a day**. Check that the Firebase project is on Blaze (pay as you go).
- Firebase allows 100 **new** accounts an hour from one internet address. A hostel or college sharing one Wi-Fi should sign in before the evening, or ask for a higher limit in the Firebase console.

## Limits
Every piece is one Worker request: about 600 to 1,000 for a full viewing.

## Decide before enabling
GST on digital sales, refund wording, the online age rating, a censor certificate for any public screening, and whether festivals on the list accept a film that is already online. Launch prices end 31 Jan 2027 23:59 IST (`FEST_ENDS_MS`); move that date if the film comes out later.
