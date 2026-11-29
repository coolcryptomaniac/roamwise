#!/usr/bin/env node
/* tools/shop-readiness.mjs — which shop items are ready to sell, what each concept still lacks, and the
   ChatGPT design brief for each one (shop/DESIGN-PIPELINE.md).
   node tools/shop-readiness.mjs           → report + writes shop/design-briefs.json
   node tools/shop-readiness.mjs --check   → fails if a live item is not ready (used by tests) */
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = new URL('..', import.meta.url).pathname;
const catalog = require('../shop/catalog.js');
const { SHOP_CATALOGUE } = await import('../worker/lib/shop-catalogue.js');
const serverIds = new Set(SHOP_CATALOGUE.products.map((p) => p.id));

const STYLE = {
  wear: 'premium streetwear graphic for a heavyweight oversized garment, screen-print friendly, max 6 flat colours',
  rave: 'bold festival / rave graphic for an oversized black garment, high contrast neon-on-black, max 6 flat colours',
  style: 'small accessory print, clean and legible at small size, max 4 flat colours',
  travel: 'minimal travel-goods print, one or two colours, works on canvas or nylon',
};
const PRODUCT = { tee: 'oversized T-shirt (print area 12 x 16 in, front)', hoodie: 'oversized hoodie (print area 12 x 14 in, back; small chest crest)', tote: 'tote bag (print area 13 x 13 in)', rave: 'oversized black hoodie or tee (print area 12 x 16 in, back)' };

function lacks(p) {
  const out = [];
  if (!p.live) out.push('not switched to live');
  if (!(typeof p.image === 'string' && /\.(jpg|jpeg|png|webp)$/.test(p.image) && fs.existsSync(root + p.image.replace(/^\//, '')))) out.push('real product mockup photo');
  if (!p.price) out.push('price');
  if (!serverIds.has(p.id) && !(p.href && p.live)) out.push('server SKU in worker/lib/shop-catalogue.js (Qikink product + variants)');
  if (!p.description || p.description.length < 40) out.push('full description (material, fit, GSM, care)');
  if (!p.alt || p.alt.length < 10) out.push('image alt text');
  return out;
}

const DIR = JSON.parse(fs.readFileSync(root + 'shop/design-directions.json', 'utf8'));
function brief(p) {
  const d = DIR.items[p.id] || {};
  if (d.sourcing) return { id: p.id, name: p.name, type: p.type, sourcing: true, slogan: d.slogan, note: 'Sourced product, not a print-on-demand design: needs a supplier first (shop/PROVIDERS-AND-CURATION.md). Slogan and detail kept for packaging.', missing: lacks(p) };
  if (d.slogan) {
    const kind = PRODUCT[p.visual] || PRODUCT.tee;
    return { id: p.id, name: p.name, type: p.type, slogan: d.slogan,
      designPrompt: [
        'Design an ORIGINAL, print-ready graphic for a RoamWise ' + kind + '. RoamWise is a travel brand from Almora, Kumaon (Uttarakhand, India).',
        'Main line of text, spelled EXACTLY: "' + d.slogan + '". Secondary small text, exactly: "' + (d.sub || '') + '". No other words, no fake letters.',
        'Culture to draw from (respectfully, accurately): ' + d.culture + '.',
        'Composition: ' + d.look + '. Placement: ' + d.placement + '.',
        'Colours: ' + d.palette + '. Use at most 6 flat colours, crisp vector-like edges, no gradients that cannot print, no tiny details under 2 mm.',
        'Trend cues for 2026 streetwear: ' + DIR.trends2026.slice(0, 4).join('; ') + '.',
        'Rules: completely original artwork; no existing logos, brands, characters, celebrity faces or meme images; humour in words only. Transparent background, the artwork alone (no T-shirt, no mockup, no watermark), 4500 x 5400 px at 300 dpi, centred with 5% margin.',
      ].join('\n'),
      mockupPrompt: 'Now make a photorealistic e-commerce product photo of exactly that artwork printed on a ' + kind.split(' (')[0] + ' (' + d.palette.split(';')[0] + '), worn by a young Indian traveller on a pine-forest ridge in Almora at golden hour, artwork clearly visible and not distorted, natural fabric folds, no other branding, vertical 4:5, 1600 x 2000 px.',
      flatPrompt: 'Also make a clean flat-lay of the same garment on a light stone floor with a brass Kumaoni lota and a sprig of pine, top-down, soft daylight, 1600 x 2000 px.',
      listingFields: ['price (₹, Qikink cost + margin, see claude/shop-product-costs.md)', 'sizes and colours (Qikink variants)', 'material, GSM, fit and care', 'delivery estimate', 'alt text'],
      missing: lacks(p) };
  }
  const kind = PRODUCT[p.visual] || PRODUCT.tee;
  return {
    id: p.id, name: p.name, type: p.type,
    designPrompt: `Create an original, print-ready artwork for a RoamWise ${kind}. Theme: "${p.name}" — ${p.description}. Motif text, if any: "${p.motif || ''}" (spelled exactly, no other text). Style: ${STYLE[p.category] || STYLE.wear}. Rooted in Kumaon, Uttarakhand (Himalayan ridgelines, Aipan folk patterns, buransh rhododendron) without copying any existing logo, character or artwork. Transparent background, centred, 4500 x 5400 px, 300 dpi, no mockup, no watermark, no garment in the image.`,
    mockupPrompt: `Photorealistic product photo of the artwork above printed on a ${kind.split(' (')[0]}, worn or laid flat in natural mountain light in Almora, Kumaon; clean background; no visible brand other than RoamWise; 1600 x 2000 px.`,
    listingFields: ['price (₹, from Qikink cost + margin, see claude/shop-product-costs.md)', 'sizes and colours (Qikink variants)', 'material, GSM, fit and care', 'delivery estimate', 'alt text'],
    missing: lacks(p),
  };
}

const ready = catalog.all.filter((p) => catalog.ready(p));
const notReady = catalog.all.filter((p) => !catalog.ready(p));
const badLive = catalog.all.filter((p) => p.live && !catalog.ready(p));
if (process.argv.includes('--check')) {
  if (badLive.length) { console.error('Live shop items that are not ready (they are hidden from customers until fixed):\n' + badLive.map((p) => '  ' + p.id + ': ' + lacks(p).join(', ')).join('\n')); process.exit(1); }
  console.log('Shop readiness check passed: ' + ready.length + ' ready to sell, ' + notReady.length + ' in the design pipeline.');
  process.exit(0);
}
fs.writeFileSync(root + 'shop/design-briefs.json', JSON.stringify({ generatedAt: new Date().toISOString().slice(0, 10), note: 'Briefs for ChatGPT image generation (shop/DESIGN-PIPELINE.md). Items stay hidden from the shop until tools/shop-readiness.mjs --check passes for them.', items: notReady.map(brief) }, null, 2) + '\n');
console.log('Ready to sell (' + ready.length + '): ' + ready.map((p) => p.id).join(', '));
console.log('In the design pipeline (' + notReady.length + '):');
for (const p of notReady) console.log('  ' + p.id.padEnd(28) + lacks(p).join(', '));
console.log('Wrote shop/design-briefs.json');
