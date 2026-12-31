# RoamWise cinema: Lauh-Mukut on our own Cloudflare storage (built 1 Jan 2027, OFF until enabled)

Page: `/media-shop/cinema/`. Backend: `worker/handlers/cinema.js`, rules and prices in `worker/lib/cinema-core.js`, tests in `tests/cinema.test.mjs`. No new secret and no Firestore rule change (`cinemaOrders` and `cinemaScreens` are written by the Worker only; browsers are denied by default).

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

## Refunds
Refund in Cashfree, then set the order's `status` in `cinemaOrders` to `refunded`. Access closes at once.

## Limits
Every piece is one Worker request: about 600 to 1,000 for a full viewing. The free plan's 100,000 a day is shared with the whole site, so plan for the paid plan on a busy day.

## Decide before enabling
GST on digital sales, refund wording, the online age rating, a censor certificate for any public screening, and whether festivals on the list accept a film that is already online. Launch prices end 31 Jan 2027 23:59 IST (`FEST_ENDS_MS`); move that date if the film comes out later.
