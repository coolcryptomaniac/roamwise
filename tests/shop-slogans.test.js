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
    assert.strictEqual(d.collection, 'slogans');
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

test('shop shows the collection chip and rail', () => {
  assert.match(fs.readFileSync(path.join(root, 'shop/shop.js'), 'utf8'), /slogans: '😂 Pahadi slogans'/);
  assert.match(fs.readFileSync(path.join(root, 'shop/shop-plus.js'), 'utf8'), /rail-slogans/);
});
