'use strict';
/* Shop + media-shop ads (tools/shop-engine/ads.py): files exist, stay small, and both pages show them. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const FILES = ['shop/ads/ad-slogans.webp', 'shop/ads/ad-hair-sweet.webp', 'shop/ads/ad-rave-hoodie.webp', 'shop/ads/ad-kumaon-heaven.webp',
  'shop/ads/banner-shop.webp', 'shop/ads/reel-shop.mp4', 'shop/ads/reel-shop-cover.jpg',
  'media-shop/ads/ad-books.webp', 'media-shop/ads/ad-music.webp', 'media-shop/ads/reel-media.mp4', 'media-shop/ads/reel-media-cover.jpg'];

test('ad files exist and are web-sized', () => {
  for (const f of FILES) {
    const st = fs.statSync(path.join(root, f));
    assert.ok(st.size > 10000, f + ' is not empty');
    assert.ok(st.size < (f.endsWith('.mp4') ? 5e6 : 4e5), f + ' is small enough for mobile');
  }
});

test('shop shows the reel, the banner and in-feed image ads', () => {
  const html = read('shop/index.html'), js = read('shop/shop-plus.js');
  assert.match(html, /<video id="ad-reel" src="\/shop\/ads\/reel-shop\.mp4"[^>]* muted [^>]*playsinline/);
  assert.match(html, /\/shop\/ads\/banner-shop\.webp/);
  assert.match(html, /Models are AI-generated/);
  for (const f of ['ad-slogans', 'ad-rave-hoodie', 'ad-hair-sweet', 'ad-kumaon-heaven']) assert.ok(js.includes('/shop/ads/' + f + '.webp'), f);
});

test('media shop shows its reel and image ads; ad links do not hijack the tab buttons', () => {
  const html = read('media-shop/index.html'), js = read('media-shop/media.js');
  assert.match(html, /\/media-shop\/ads\/reel-media\.mp4/);
  assert.match(html, /ad-books\.webp/); assert.match(html, /ad-music\.webp/);
  assert.doesNotMatch(html, /class="ad-img"[^>]*data-tab=/);
  assert.match(js, /\.tabs \[data-tab\]/);
  assert.match(js, /\/media-shop\/ads\/reel-media\.mp4/);
});

test('all-over-print blanks: traced outlines and openings are well-formed', () => {
  const b = JSON.parse(read('shop/curated-src/blanks.json'));
  for (const [t, v] of Object.entries(b)) {
    if (!v || typeof v !== 'object') continue;
    for (const h of v.holes || []) assert.strictEqual(h.length, 3, t + ' hole is [x, y, r]');
    if (v.poly) {
      const polys = Array.isArray(v.poly[0][0]) ? v.poly : [v.poly];
      for (const p of polys) { assert.ok(p.length >= 3, t); for (const pt of p) assert.strictEqual(pt.length, 2, t); }
    }
  }
  assert.ok(b.cushion.poly && b.scarf.poly && b.headband.convex);
});
