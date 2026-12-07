'use strict';
/* Shop + media-shop ads (tools/shop-engine/ads.py): files exist, stay small, and both pages show them. */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const root = path.join(__dirname, '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const FILES = ['shop/ads/ad-slogans.webp', 'shop/ads/ad-hair-sweet.webp', 'shop/ads/ad-rave-hoodie.webp', 'shop/ads/ad-kumaon-heaven.webp',
  'shop/ads/banner-shop.webp', 'shop/ads/banner-couple.webp', 'shop/ads/banner-squad.webp', 'shop/ads/ad-couple.webp', 'shop/ads/ad-squad.webp', 'shop/ads/ad-mirror.webp', 'shop/ads/ad-shoulder.webp', 'shop/ads/reel-shop.mp4', 'shop/ads/reel-shop-cover.jpg',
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

test('fashion poses: every lifestyle photo exists, its boxes sit inside it, and the Worker knows its key', () => {
  const L = JSON.parse(read('shop/curated-src/lifestyle.json'));
  const core = read('worker/lib/shop-engine-core.js');
  for (const [k, v] of Object.entries(L)) {
    if (k === 'note') continue;
    assert.match(k, /^[a-z]{2}$/, k);
    assert.ok(fs.existsSync(path.join(root, 'shop/curated-src/_blank/lifestyle', v.file)), v.file);
    for (const b of v.boxes || [v.box]) assert.strictEqual(b.length, 4, k);
    assert.ok(new RegExp('\\b' + k + ": \\[").test(core), k + ' in LIFESTYLE map');
  }
  assert.ok(L.cb.boxes.length === 2 && L.sq.boxes.length === 3, 'couple and squad wear matching sets');
});

test('shop banner rotates between three campaigns', () => {
  const html = read('shop/index.html');
  for (const b of ['banner-shop', 'banner-couple', 'banner-squad']) assert.ok(html.includes('/shop/ads/' + b + '.webp'), b);
  assert.match(read('shop/shop-plus.js'), /function banners\(\)/);
});

test('viral pieces: couple pan, pahadi vs plains, which-one carousel, Ghughutiya drop (ends on its own)', () => {
  for (const f of ['reel-couple.mp4', 'reel-pahadi-vs-plains.mp4', 'reel-ghughutiya.mp4', 'banner-ghughutiya.webp', 'ad-ghughutiya.webp',
    ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => 'carousel-which-one-' + n + '.jpg')]) {
    const st = fs.statSync(path.join(root, 'shop/ads', f));
    assert.ok(st.size > 10000 && st.size < (f.endsWith('.mp4') ? 5e6 : 4e5), f);
  }
  assert.match(read('shop/index.html'), /data-until="2027-01-15"><img src="\/shop\/ads\/banner-ghughutiya\.webp"/);
  assert.match(read('shop/shop-plus.js'), /a\[data-until\]/);
});

test('Saal Ka Hisaab year-end recap: 9-slide carousel and a mobile-sized reel, built from slogan art on disk', () => {
  for (const f of ['reel-saal-ka-hisaab.mp4', 'reel-saal-ka-hisaab-cover.jpg', ...[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => 'carousel-saal-ka-hisaab-' + n + '.jpg')]) {
    const st = fs.statSync(path.join(root, 'shop/ads', f));
    assert.ok(st.size > 10000 && st.size < (f.endsWith('.mp4') ? 5e6 : 4e5), f);
  }
  const py = read('tools/shop-engine/viral.py');
  for (const m of py.matchAll(/\('(auto-\d{8}-slogan-[a-z0-9-]+)'/g)) {
    assert.ok(fs.existsSync(path.join(root, 'shop/curated-src/slogans', m[1] + '.png')), m[1]);
  }
  assert.doesNotMatch(py.split('Saal Ka Hisaab')[1], /spotify|wrapped/i, 'own name and look, no streaming-app branding');
});
