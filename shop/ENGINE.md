# Shop engine: auto design → auto catalogue → sales-led promotion

Mohit's brief (27 Nov 2026): an AI shop that designs, lists and promotes print-on-demand products by itself, so he rarely has to check it. Promotion decision (same day): **no paid ads; promote in-house on the site**, featuring the products that get the most clicks or purchases. This builds on the existing shop: server-priced checkout (Cashfree/UPI), Qikink fulfilment and the D1/R2 storage added in #916.

## How a design becomes a sale
| Step | Where | What happens |
|---|---|---|
| 1. Theme queue | `shop/engine/themes.json` | Curated themes: Raveverse songs, Kumaon AIverse, travel, and trend songs such as *Paanch Sitaare*. The trend autopilot may append themes. |
| 2. Design (daily 09:10 IST) | `.github/workflows/shop-engine-design.yml` → `tools/shop-engine/design.py` | Workers AI emblem on black → 4× FSRCNN upscale → background keyed out → title typography → 3600×4200 px print PNG (12×14 in at 300 dpi) → garment preview. |
| 3. Automatic QC | same | Exact print size; ink coverage 10–80 %; bright enough for a dark garment; no AI-garbled text in the art (OCR); brand/franchise blocklist on the theme. Up to 3 tries, then the design is recorded as `rejected`. |
| 4. Register | `tools/shop-engine/publish.py` | Print file and mockup go to R2 `roamwise-media/shop/designs/<id>/`, served at `/media/r2/shop/...`. A row goes into D1 `shop_designs` with status `review`. |
| 5. Go live (daily 11:00 IST) | Worker cron → `runShopEngineCron` | With `SHOP_ENGINE_AUTOPUBLISH=true`, up to 3 QC-passed designs per day go `live`, with at most 24 live at once. |
| 6. Sell | `/shop/catalogue`, `/shop/quote`, `/shop/order` | Live designs join the catalogue. **Prices come only from `PRODUCT_TYPES` in `worker/lib/shop-engine-core.js`.** The shop page shows them under "New drops". |
| 7. Fulfil | `worker/lib/shop-fulfil.js` | A paid order goes to Qikink as a blank SKU plus `design_link` (`search_from_my_products: 0`). Retired designs stay resolvable for old orders. |
| 8. Learn | D1 `shop_sales_lines` | Every order accepted by Qikink is recorded once per line. |
| 9. Retire | Worker cron | A design that sells nothing in 45 days, or nothing for 90 days after its last sale, is retired. |
| 10. Promote in-site | `POST /shop/click`, `/shop/catalogue` → `popular` | Product-card and Buy-now clicks are counted anonymously, one per visitor per product per hour, with no personal data stored. Purchases weigh 40× (last 14 days) and clicks 1×. The top 4 products, static or engine-made, appear in "Popular now" at the top of the shop. New drops are ordered by the same score. |

## Switches
`SHOP_ENGINE_ENABLED` and `SHOP_ENGINE_AUTOPUBLISH` are on in `wrangler.toml` (27 Nov 2026). They are safe before setup: no design can go live or be bought until its product type has blank SKUs. Until then, "Popular now" ranks the existing live products by clicks.
| Switch | Where | Effect |
|---|---|---|
| `SHOP_ENGINE_ENABLED=true` | Worker variable | Engine products can be listed and bought; the daily cron runs. |
| `SHOP_ENGINE_AUTOPUBLISH=true` | Worker variable | QC-passed designs go live without a human look. |
| `SHOP_ENGINE_DESIGN=off` | Repository variable | Pauses the daily design workflow, which is on by default. It can always be run by hand. |
| `CF_AI_TOKEN` | Repository secret (optional) | A Cloudflare token with Workers AI permission, if the deploy token lacks it. |

## Qikink autosetup (29 Nov 2026)
`worker/lib/qikink-autosetup.js` proves the blank SKUs by itself with free **sandbox** test orders (hourly until credentials work, then daily until every product type is proven). Proven blanks are saved to R2 `shop-engine/qikink-blanks.json` and the engine sells on them automatically; entries in `shop-engine-blanks.js` still win. Progress and the next human step: `GET /shop/qikink/status`.
Human steps, once each: GitHub secrets `QIKINK_CLIENT_ID` and `QIKINK_SANDBOX_CLIENT_SECRET` → run "Deploy Worker"; after ≥3 accepted sandbox orders tap **Request Live API Credentials** in Qikink; when approved add `QIKINK_LIVE_CLIENT_SECRET` → run "Deploy Worker".

## Product line-up (29 Nov 2026, from Qikink's own SKU sheet)
Each passing design is sold as up to 6 products, all black blanks, all made on demand:
| Type | Qikink product | SKU pattern | Print file |
|---|---|---|---|
| oversized-tee | Oversized Classic T-Shirt, UC22 | `UOsMRnHs-Bk-<size>` | print.png |
| hoodie | TriLayer Comfort Oversized Hoodie, UH32 | `UOsHd-Bk-<size>` | print.png |
| sweatshirt | TriLayer Comfort Sweatshirt, UH26 | `USs-Bk-<size>` | print.png |
| classic-tee | Classic Crew T-Shirt | `MRnHs-Bk-<size>` | print.png |
| tote | Everyday Large Tote bag | `ULargeTb-Bk-NA` | print.png |
| mug | Black Coffee Mug 11 oz | `UBCM-Bk-11 OZ` | mug.png (`tools/shop-engine/extras.py`) |
| framed-poster | Framed Poster A3 | `UFPos-Bk-A3 Frame poster` | poster.png |
| phone-case | Glass phone case (iPhone models) | `iPhGlCs-Bk-<model>` (to confirm) | case.png |
| cap | Classic Snapback Cap, SB30 | `USb-Bk-NA` / `SB30-Bk-NA` (to confirm) | cap.png (KumAIonyX badge) |
| tote-bag | Everyday Large Tote bag (same blank as tote) | `ULargeTb-Bk-NA` | tote.png |
The autosetup proves each SKU and its print type with sandbox orders before anything is sold. The phone-case and cap codes are guesses until checked against Qikink's SKU sheet: add the exact code to R2 `shop-engine/qikink-candidates.json` (no deploy needed) and the next run proves it.

## Curated designs on every product (30 Nov 2026)
Curated (founder-made) designs are sold on a product only when they were photographed on it. `shop/curated-src/blanks.json` holds the photographed blanks (made once in the cloud by `shop-blank-photos.yml`, free-tier Workers AI) and their print areas. `tools/shop-engine/curated.py` writes each product's print file and photo mockup (`mockup-<short>.jpg`); the curated workflow marks it `ph-<short>` in the D1 row and the Worker lists it. Full-bleed paintings use `"kind": "painting"` with a `crop` for the back print. Designs with deity imagery are wall art, mugs and phone cases only (`"type": "framed-poster"`). Costs and margins are kept outside this public repo.

## One-time setup before switching on
1. **Blank SKUs.** In the Qikink dashboard, copy the blank SKUs for each colour and size into `worker/lib/shop-engine-blanks.js`. A product type with no blanks is never sold.
2. **Sandbox order.** Place one order per product type in Qikink **sandbox** to confirm the design-line fields: `design_code`, `width_inches`, `height_inches`, `placement_sku` (`fr`/`bk`), `design_link`, `mockup_link`. These follow Qikink's create-order API but have not yet been run against it.
3. **Prices.** Check the prices in `PRODUCT_TYPES`: tee ₹899, hoodie ₹1,999, tote ₹599. They must cover blank + print + shipping + gateway fees.
4. **Deploy.** Run "Deploy Worker (manual)". Migration `0002_shop_engine.sql` is applied automatically.
5. **Design workflow.** Runs daily by default; set `SHOP_ENGINE_DESIGN=off` to pause it.

## Guardrails
- Original art only. Themes may not name a franchise, brand or game; the blocklist in `design.py` enforces this. No deity imagery on apparel. Kumaoni text only after a native-speaker check.
- The browser never sends a price. Design rows cannot set a price.
- Engine failures never break the static shop: every D1 error falls back to the static catalogue.
- No paid advertising. Promotion is on roamwise.co.in only.

## Not in v1
- Dropshipping of non-printed goods. These stay on the affiliate route in `PROVIDERS-AND-CURATION.md` until a product passes its scoring gates.
- Photographic mockups. v1 draws an honest garment preview.

## Free listings beyond the shop page
- **Product feed:** `https://roamwise-api.founder-f53.workers.dev/shop/feed.xml`. It lists every buyable product, with the same server prices as checkout.
- **Google Merchant Center:** free listings in Google Search and Shopping. Add the feed as a scheduled fetch (daily). Shipping is ₹99, or free from ₹1,000.
- **Meta Commerce Manager:** Instagram/Facebook catalogue for product tags on posts and Reels. Add the same feed URL as a data source.
- **Marketplaces:**
  - Amazon, Flipkart and Meesho need a GST registration first.
  - Myntra also needs brand/trademark proof and a ₹15,000 growth fee, and its model is stocked inventory, not on-demand printing.
  - Blinkit and Zepto (quick commerce) need stock in their dark stores, so they are not a fit for print on demand.

## Curated-only listing (29 Nov 2026)
Founder decision: the shop shows only products with proper art **and** a real photo of the garment they are sold on.
- `SHOP_CURATED_ONLY = "true"` (wrangler.toml): the catalogue, checkout and feed list only D1 designs whose `source` starts with `curated:`, and only on their own garment (no hoodie/sweatshirt/mug companions that would show a tee picture). Auto-drawn designs stay in D1 (old orders still resolve) but are not shown or sold.
- New designs: add the transparent PNG to `shop/curated-src/` and an entry to `designs.json`. `.github/workflows/shop-curated.yml` builds the print file (FSRCNN x4, 3600×4200) and a mockup on the photographed black oversized tee (`tools/shop-engine/curated.py`), uploads both to R2 and lists the design live. `"status": "hidden"` takes one off sale.
- The daily auto-design workflow is now off unless the repository variable `SHOP_ENGINE_DESIGN` is `on`.
