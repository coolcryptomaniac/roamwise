'use strict';
/* Pahadi slogan collection (tools/shop-engine/slogans.py -> shop/curated-src/slogans/*.png). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const designs = JSON.parse(fs.readFileSync(path.join(root, 'shop/curated-src/designs.json'), 'utf8')).designs;
const slogans = designs.filter((d) => /^auto-\d{8}-slogan-/.test(d.id));

test('slogan collection is listed with art on disk', () => {
  assert.ok(slogans.length >= 25);
  for (const d of slogans) {
    assert.ok(['slogans', 'wedding'].includes(d.collection), d.id + ' is in the slogans shelf or the wedding and honeymoon shelf (7 Dec 2026)');
    assert.strictEqual(d.keep, 'all', d.id + ' keeps every letter, not just the largest shape');
    assert.ok(fs.existsSync(path.join(root, 'shop/curated-src', d.src)), d.src);
  }
});

test('light items and wrap prints are left off (cream type on white would vanish)', () => {
  for (const d of slogans) {
    for (const t of ['white-mug', 'beanie', 'steel-bottle', 'scarf', 'stole', 'scrunchie', 'pet-bandana', 'dog-tee']) {
      assert.ok(!d.products.includes(t), d.id + ' should not list ' + t);
    }
  }
});

test('devotional designs stay off playful accessories; edgy lines stay off kids items', () => {
  for (const id of ['slogan-golu-devta', 'slogan-nanda-devi']) {
    const d = slogans.find((x) => x.id.endsWith(id));
    for (const t of ['bandana', 'headband', 'scrunchie', 'pet-bandana']) assert.ok(!d.products.includes(t), id + ' ' + t);
  }
  for (const id of ['slogan-maal-baal-pataal', 'slogan-out-of-office']) {
    const d = slogans.find((x) => x.id.endsWith(id));
    assert.ok(!d.products.includes('kids-tee') && !d.products.includes('kids-hoodie'), id);
  }
});

test('7 Dec 2026 trend-run designs: listed, on disk, romantic line kept off kids items', () => {
  for (const s of ['le-kauva-bado', 'bukhari-season', 'pahadi-perks', 'saal-naya-pahad-wahi', 'myar-pahadi']) {
    assert.ok(slogans.some((d) => d.id === 'auto-20261207-slogan-' + s), s);
  }
  const myar = slogans.find((d) => d.id.endsWith('slogan-myar-pahadi'));
  assert.ok(!myar.products.some((p) => p.startsWith('kids-')), 'couple hard-launch line stays off kids items');
});

test('14 Dec 2026 trend-run designs: listed, on disk, kids-safe, Pahadi Matrix format built', () => {
  for (const s of ['uttaraini-kautik', 'hit-pahad', 'bring-to-the-table', 'baithki-holi']) {
    const d = slogans.find((x) => x.id === 'auto-20261214-slogan-' + s);
    assert.ok(d, s);
    assert.strictEqual(d.collection, 'slogans', s);
  }
  const viral = fs.readFileSync(path.join(root, 'tools/shop-engine/viral.py'), 'utf8');
  assert.match(viral, /def pahadi_matrix\(/);
  for (const n of [0, 1, 2, 3, 4, 5]) assert.ok(fs.existsSync(path.join(root, 'shop/ads/carousel-pahadi-matrix-' + n + '.jpg')), 'slide ' + n);
  assert.ok(fs.existsSync(path.join(root, 'shop/ads/reel-pahadi-matrix.mp4')));
});

test('21 Dec 2026 trend-run designs: listed, on disk, Valentine line off kids items, Kumaon Japan format built', () => {
  for (const s of ['ghaam', 'arumora-japan', 'myar-gaun', 'buransh-redder']) {
    const d = slogans.find((x) => x.id === 'auto-20261221-slogan-' + s);
    assert.ok(d, s);
    assert.strictEqual(d.collection, 'slogans', s);
    assert.ok(fs.existsSync(path.join(root, 'shop/curated-src', d.src)), s + ' art on disk');
  }
  const red = slogans.find((x) => x.id === 'auto-20261221-slogan-buransh-redder');
  assert.ok(!red.products.some((p) => p.startsWith('kids-')), 'Valentine line stays off kids items');
  const viral = fs.readFileSync(path.join(root, 'tools/shop-engine/viral.py'), 'utf8');
  assert.match(viral, /def kumaon_japan\(/);
  for (const n of [0, 1, 2, 3, 4, 5, 6]) assert.ok(fs.existsSync(path.join(root, 'shop/ads/carousel-kumaon-japan-' + n + '.jpg')), 'slide ' + n);
  assert.ok(fs.existsSync(path.join(root, 'shop/ads/reel-kumaon-japan.mp4')));
});

test('28 Dec 2026 trend-run designs: listed, on disk, kids-safe, Leaving in 2026 format built', () => {
  for (const s of ['packing-list-2027', 'ghughutiya-tyar', 'pingli-basant', 'pahadi-before-trending']) {
    const d = slogans.find((x) => x.id === 'auto-20261228-slogan-' + s);
    assert.ok(d, s);
    assert.strictEqual(d.collection, 'slogans', s);
    assert.ok(fs.existsSync(path.join(root, 'shop/curated-src', d.src)), s + ' art on disk');
    assert.ok(d.products.includes('kids-tee'), s + ' is gentle enough for kids items');
  }
  const viral = fs.readFileSync(path.join(root, 'tools/shop-engine/viral.py'), 'utf8');
  assert.match(viral, /def leaving_2026\(/);
  for (const n of [0, 1, 2, 3, 4, 5, 6]) assert.ok(fs.existsSync(path.join(root, 'shop/ads/carousel-leaving-2026-' + n + '.jpg')), 'slide ' + n);
  assert.ok(fs.existsSync(path.join(root, 'shop/ads/reel-leaving-2026.mp4')));
});

test('shop shows the collection chip and rail', () => {
  assert.match(fs.readFileSync(path.join(root, 'shop/shop.js'), 'utf8'), /slogans: '😂 Pahadi slogans'/);
  assert.match(fs.readFileSync(path.join(root, 'shop/shop-plus.js'), 'utf8'), /rail-slogans/);
});

test('cinematic AI artwork: Suno art for the first four, a prompt for every other design', () => {
  const dir = path.join(root, 'shop/curated-src/slogans/ai');
  for (const f of ['my-hair-is-sweet', 'kumaon-is-heaven', 'guldaar-mode', 'maal-baal-pataal']) assert.ok(fs.existsSync(path.join(dir, f + '.jpg')), f);
  const prompts = fs.readFileSync(path.join(dir, 'PROMPTS.md'), 'utf8');
  const py = fs.readFileSync(path.join(root, 'tools/shop-engine/slogans.py'), 'utf8');
  for (const d of slogans) {
    const short = d.id.split('slogan-')[1];
    assert.ok(prompts.includes('`' + short + '`'), short + ' has a prompt');
    assert.ok(py.includes("'" + short + "': ["), short + ' has AI_LINES');
  }
});
