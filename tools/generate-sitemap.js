#!/usr/bin/env node
/* ============================================================================
   generate-sitemap.js
   ----------------------------------------------------------------------------
   Regenerates sitemap.xml from the actual files on disk in the
   reviewed content directories this task covers (guides/ and blog/),
   plus a small fixed list of top-level pages the sitemap already carried.

   Scope note: this intentionally does NOT try to enumerate every .html
   file in the repo (e.g. about.html, pricing.html, terms.html, account
   pages) — that's a broader decision about what should be publicly
   indexable outside the scope of this pass (blog/guides/content
   directories). See TOP_LEVEL_URLS below for exactly what's carried over.

   This does NOT filter out pages carrying <meta name="robots"
   content="noindex,...">. Google's own guidance is that a noindex'd URL
   shouldn't be in the sitemap — but silently dropping ~32 guides pages and
   all of blog/ here would be a large, undiscussed behavior change. That
   contradiction (noindex pages present in the sitemap) is flagged
   explicitly in the PR description instead, for a human to decide.

   Usage:
     node tools/generate-sitemap.js
     npm run sitemap
   ========================================================================= */
'use strict';

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SITE = 'https://roamwise.co.in';
const OUT = path.join(ROOT, 'sitemap.xml');

// Carried over verbatim from the sitemap as it existed before this task —
// not derived from a directory scan, since deciding what else on the site
// should be publicly indexable is outside this task's scope.
const TOP_LEVEL_URLS = [
  `${SITE}/`,
  `${SITE}/lauhmukut/`,
  `${SITE}/lauhmukut/press/`,
  // Hand-added to sitemap.xml after this script was written; carried here so --check passes again.
  `${SITE}/stays/almora/`,
  `${SITE}/vibe/`,
  `${SITE}/workation/almora/`,
  `${SITE}/stays/tirthan-valley/`,
  `${SITE}/stays/lansdowne/`,
  `${SITE}/home.html`,
  `${SITE}/about.html`,
  `${SITE}/contact.html`,
  `${SITE}/rope/`,
  `${SITE}/editorial-policy.html`,
  `${SITE}/places/`,
  `${SITE}/pricing.html`,
  `${SITE}/terms.html`,
  `${SITE}/refund-policy.html`,
  `${SITE}/privacy.html`,
  `${SITE}/delete-account.html`,
  `${SITE}/bhakti/`,
  `${SITE}/creators/artists.html`,
  `${SITE}/creators/natasha.html`,
  `${SITE}/creators/jagriti.html`,
  `${SITE}/creators/sacred-art.html`,
  `${SITE}/creators/gallery.html`,
  `${SITE}/creators/harry-rawat/`,
  `${SITE}/memories/`,
  `${SITE}/books/`,
  `${SITE}/shop/`,
  `${SITE}/map/`,
  `${SITE}/providers/join/`,
  `${SITE}/onboard/`,
  `${SITE}/onboard/countries/`,
  `${SITE}/compare/`,
  `${SITE}/local-business/`,
  `${SITE}/creators/join-artist.html`,
  `${SITE}/creators/artist-terms.html`,
  `${SITE}/almora-dussehra/`,
  `${SITE}/uttarakhand-travel-rules/`,
  `${SITE}/uttarakhand-road-status/`,
  `${SITE}/booking-safety/`,
  `${SITE}/speak-pahari/`,
  ...['kainchi', 'pilgrimage', 'char-dham', 'panch-kedar', 'kumbh', 'vaishno-devi', 'kashi', 'tirupati', 'ayodhya', 'dwarka-somnath', 'puri-konark', 'amarnath', 'shirdi', 'bodh-gaya', 'rameswaram-madurai', 'kasar-devi-almora', 'jageshwar', 'adi-kailash', 'kailash-mansarovar'].map(slug => `${SITE}/${slug}/`),
];

// Each of these gets its own hub/index URL plus one URL per individual
// content page found in the directory.
const MONTHLY = new Set([`${SITE}/creators/natasha.html`]);

const SECTION_DIRS = ['guides', 'blog'];
const SKIP_FILES = new Set(['index.html', 'read.md', 'readme.md']);

function listContentSlugs(dir) {
  const full = path.join(ROOT, dir);
  if (!fs.existsSync(full)) return [];
  return fs
    .readdirSync(full)
    .filter((f) => f.endsWith('.html') && !SKIP_FILES.has(f.toLowerCase()))
    .sort();
}

// Static artist pages written by tools/build-artist-pages.js. Only pages with real content
// (a bio and at least one available painting with a photo) are listed; the rest carry noindex.
function artistUrls() {
  const { staticArtists, indexable, load } = require('./build-artist-pages.js');
  const d = load();
  return staticArtists(d).filter((a) => indexable(d, a)).map((a) => `${SITE}${a.page}`);
}

function buildUrls() {
  const urls = [...TOP_LEVEL_URLS, ...artistUrls()];
  for (const dir of SECTION_DIRS) {
    if (!fs.existsSync(path.join(ROOT, dir, 'index.html'))) continue;
    urls.push(`${SITE}/${dir}/`);
    for (const file of listContentSlugs(dir)) {
      urls.push(`${SITE}/${dir}/${file}`);
    }
  }
  return urls;
}

// lastmod for editorial articles comes from their source JSON's "updated" date,
// so search engines re-crawl an article when its facts are rechecked.
function editorialLastmod() {
  const dir = path.join(ROOT, 'content', 'editorial', 'articles');
  const map = new Map();
  if (!fs.existsSync(dir)) return map;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const a = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    if (a.updated) map.set(`${SITE}/${a.section}/${a.slug}.html`, a.updated);
  }
  for (const s of SECTION_DIRS) {
    const dates = [...map].filter(([u]) => u.startsWith(`${SITE}/${s}/`)).map(([, d]) => d).sort();
    if (dates.length) map.set(`${SITE}/${s}/`, dates[dates.length - 1]);
  }
  return map;
}

function render(urls) {
  const lastmod = editorialLastmod();
  const body = urls
    .map((u) => `  <url><loc>${u}</loc>${lastmod.has(u) ? `<lastmod>${lastmod.get(u)}</lastmod>` : ''}<changefreq>${MONTHLY.has(u) ? 'monthly' : 'weekly'}</changefreq></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}

function main() {
  const checkOnly = process.argv.includes('--check');
  const urls = buildUrls();
  const xml = render(urls);

  if (checkOnly) {
    const current = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
    if (current !== xml) {
      console.error('generate-sitemap --check: sitemap.xml is out of date. Run `npm run sitemap` to refresh it.');
      process.exit(1);
    }
    console.log(`generate-sitemap --check: OK — sitemap.xml matches ${urls.length} URLs on disk.`);
    return;
  }

  fs.writeFileSync(OUT, xml, 'utf8');
  console.log(`generate-sitemap: wrote ${urls.length} URLs to sitemap.xml`);
}

main();
