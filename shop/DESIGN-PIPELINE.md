# Shop design pipeline

Only items that are **ready to buy** appear on roamwise.co.in/shop (rule in `shop/catalog.js` → `ready()`):

- `live: true`
- a real product photo (`/shop/img/*.jpg|png|webp`)
- a price
- an order link
- a full description (40+ characters)
- alt text

Everything else stays in `RWShopCatalogAll` and is hidden from customers.

## Steps for each concept

1. **Brief.** Run `node tools/shop-readiness.mjs`. It writes `shop/design-briefs.json`, with one ChatGPT design prompt and one mockup prompt per concept, plus what each concept still lacks.
2. **Design (ChatGPT Plus, free image generation).** Run this on Mohit's Mac through Claude in Chrome.
   - Paste the `designPrompt` and download the transparent PNG (4500 × 5400).
   - Then paste the `mockupPrompt` and download the product photo.
3. **Check the art.**
   - The motif text must be spelled exactly.
   - It must not copy a logo, character or artwork.
   - It must still read clearly at phone size.
4. **Set up the product with Qikink.**
   - Upload the PNG and create the product and its variants.
   - Add the product and its variant SKUs to `worker/lib/shop-catalogue.js`. Price comes from Qikink cost plus margin (`claude/shop-product-costs.md`).
5. **Add the listing.**
   - Save the mockup as `shop/img/<id>.webp`.
   - Add `price`, `image`, `alt`, `href` and the full description, then set `live: true` in `shop/catalog.js`.
6. **Gate.** `npm test` runs `tools/shop-readiness.mjs --check`, which refuses any live item that is not ready. The item appears on the shop only after it passes.
