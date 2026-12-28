'use strict';
/* AdSense: ads.txt stays correct, ad code lives only where it belongs, and ads stay
   in content-relevant, non-intrusive spots (see ADSENSE.md). */
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');
const root = path.join(__dirname, '..');
const read = (f) => fs.readFileSync(path.join(root, f), 'utf8');

test('ads.txt authorises exactly the live Google publisher ID', () => {
  assert.strictEqual(read('ads.txt').trim(), 'google.com, pub-4943859484482348, DIRECT, f08c47fec0942fa0');
});

test('ad code appears only on the web app shell and editorial articles', () => {
  const allowed = [/^index\.html$/, /^blog\/[^/]+\.html$/, /^guides\/[^/]+\.html$/, /^js\/misc\/adsense-whatsapp\.js$/,
    /^assets\/ads\//, /^tools\/build-editorial\.js$/, /^tools\/ios-smoke\//, /^tests\//, /\.md$/];
  const files = execSync('git ls-files', { cwd: root, encoding: 'utf8' }).split('\n')
    .filter((f) => /\.(html|js|mjs|cjs)$/.test(f) && !f.startsWith('node_modules/') && !f.startsWith('vendor/'));
  const bad = files.filter((f) => !allowed.some((r) => r.test(f)) && fs.existsSync(path.join(root, f)) &&
    /adsbygoogle/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.deepStrictEqual(bad, [], 'shop, checkout, admin, sign-in, legal and error pages must never carry ad code');
});

test('no overlay or auto-placement formats are requested from code', () => {
  for (const f of ['index.html', 'js/misc/adsense-whatsapp.js', 'assets/ads/rw-ads.js', 'tools/build-editorial.js']) {
    assert.doesNotMatch(read(f), /enable_page_level_ads|overlays\s*:|vignette|data-anchor/i, f);
  }
});

test('the app shows ads only in the Plan and Explore views, never on home next to paid buttons', () => {
  const html = read('index.html');
  const units = html.match(/<ins class="adsbygoogle[^>]*>/g) || [];
  assert.strictEqual(units.length, 2);
  assert.ok(units.every((u) => / v-(plan|explore)"/.test(u)), units.join('\n'));
  assert.doesNotMatch(html, /rw-ad v v-home/);
  assert.ok(html.indexOf('assets/ads/ad-slots.js') < html.indexOf('js/misc/adsense-whatsapp.js'));
});

test('articles carry at most two in-article ads, between sections and well below the fold; hubs carry none', () => {
  for (const dir of ['blog', 'guides']) {
    for (const f of fs.readdirSync(path.join(root, dir)).filter((x) => x.endsWith('.html'))) {
      const html = read(dir + '/' + f);
      const ads = (html.match(/<ins class="adsbygoogle rw-ad"/g) || []).length;
      if (f === 'index.html') { assert.strictEqual(ads, 0, dir + '/index.html'); continue; }
      assert.ok(ads >= 1 && ads <= 2, dir + '/' + f + ' has ' + ads);
      const article = html.slice(html.indexOf('<article>'));
      const firstAd = article.indexOf('<ins class="adsbygoogle rw-ad"');
      const headingsBefore = (article.slice(0, firstAd).match(/<h2\b/g) || []).length;
      assert.ok(headingsBefore >= 3, dir + '/' + f + ': first ad after only ' + headingsBefore + ' sections');
      assert.match(html, /<ins class="adsbygoogle rw-ad"[^>]*data-ad-layout="in-article" data-ad-format="fluid" data-rw-slot="inArticle"><\/ins><h2\b/);
      assert.doesNotMatch(html, /<\/figure><ins class="adsbygoogle/, 'never directly after a photo');
    }
  }
});

test('ads stay hidden until an ad-unit ID is set, and skip apps and Data Saver', () => {
  const js = read('assets/ads/rw-ads.js');
  assert.match(js, /if \(!id \|\| !\/\^\\d\{6,\}\$\/\.test/);
  assert.match(js, /window\.RW/);
  assert.match(js, /saveData/);
  assert.match(js, /IntersectionObserver/);
  assert.match(read('tools/build-editorial.js'), /\.rw-ad\[data-ad-status="unfilled"\]\{display:none!important\}/);
  assert.match(read('css/base/03-features-legacy.css'), /\.rw-ad\.v\[data-ad-status="unfilled"\]\{display:none!important\}/);
});
