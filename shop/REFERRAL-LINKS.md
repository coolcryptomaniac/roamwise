# Shop referral links

*Added 15 Dec 2026.* A person who sells for RoamWise (an intern, a campus seller) shares a link like

    https://roamwise.co.in/shop/?via=priyanshu

Every shop order paid from that link is tagged with `priyanshu`. Once a month you open the report and pay
what is due by hand, as money or as RoamWise Cash.

## How it works

- **The link never changes the price.** It only tags the order. Discount codes still work as before.
- **The device remembers the link for 30 days** (`shop/checkout.js`), so a buyer who comes back later is still tagged.
- **Only live referrers tag orders.** The Worker checks the slug against the `SHOP_REFERRERS` secret.
- **Paid orders only.** A sale is recorded when payment is confirmed (`worker/lib/shop-referrers.js`, called from
  the same place as the Creator Circle tally in `worker/handlers/shop-order.js`).
- **Own orders don't count.** An order whose email or mobile matches the referrer's is shown but not counted.
- **Refunds don't count.** The report reads each order's current status, so an order refunded later drops out.
- **Base:** what the buyer paid for the goods (order total minus delivery).
- **Due:** base × rate (default 20%), rounded down, never above the monthly cap (default ₹20,000).
- You get an email for each tagged sale, with the link to the month's report (valid 90 days).

## Add a referrer (no code change)

Names, emails and phones stay out of this public repo. Either add a GitHub repository secret named
`SHOP_REFERRERS` (Settings → Secrets and variables → Actions) and run the **Deploy Worker** workflow, which copies
it to the Worker, or set the Worker secret yourself:

    npx wrangler secret put SHOP_REFERRERS

and paste one line of JSON, for example:

    [{"slug":"priyanshu","name":"Priyanshu Queera","emails":["their@email"],"phones":["10-digit mobile"],"ratePct":20,"capRupees":20000}]

To stop a link, set `"active": false` on that entry (or remove it). Already recorded sales stay in the report.

## Profit check

The shop keeps at least 20% profit after printing, GST, delivery and any discount. A 20% commission comes on top
of that, so on a low-margin product, or one sold with a discount code, a referred sale can earn little or nothing.
Check the shop KPI page (`/admin/shop/kpis`) against the report before paying in a month with big discounts.

## Storage

Private R2 `RECORDS`: `shop-referrers/sales.json`. Tests: `tests/shop-referrers.test.mjs`.
