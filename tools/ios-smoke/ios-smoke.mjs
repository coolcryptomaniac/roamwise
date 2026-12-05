#!/usr/bin/env node
/* iPhone / iPad / Mac Safari smoke test, in Apple's WebKit engine (Playwright).
 *
 * Why: every browser on iPhone and iPad (Safari, Chrome, Edge, Firefox, Instagram/WhatsApp
 * in-app browsers) is WebKit, so a WebKit-only bug breaks all of them while Android works.
 * Desktop WebKit is more forgiving than a real iPhone, so each iPhone profile also removes
 * what real iPhones lack:
 *   - every iPhone: no Notification / PushManager in a browser tab (only home-screen apps get them)
 *   - "iPhone iOS 15" also removes APIs added in iOS 15.4-17 (Array.at, findLast, structuredClone,
 *     Object.hasOwn, Object.groupBy, Promise.withResolvers, toSorted, AbortSignal.timeout/any)
 * Syntax older iOS cannot parse is caught separately by tests/ios-safari-compat.test.js.
 *
 * Usage:  node tools/ios-smoke/ios-smoke.mjs [baseUrl]      (default http://localhost:8765)
 * Fails (exit 1) on: a page that does not answer 200, an uncaught script error from this site,
 * an empty page, or the home page not starting (window.__RW_BOOTED) with its loading veil gone.
 */
import { webkit, devices } from 'playwright';

const BASE = (process.argv[2] || 'http://localhost:8765').replace(/\/$/, '');
const PAGES = ['/', '/partner/join/', '/partner/', '/shop/', '/invest/', '/deck/', '/creators/', '/staff/',
  '/onboard/', '/lite/', '/about.html', '/blog/', '/books/', '/nomads/'];

const PROFILES = [
  { name: 'iPhone (current iOS)', device: 'iPhone 14', strip: 'ios' },
  { name: 'iPhone (iOS 15)', device: 'iPhone SE', strip: 'ios15' },
  { name: 'iPad', device: 'iPad Pro 11', strip: 'ios' },
  { name: 'Mac Safari', device: 'Desktop Safari', strip: '' },
];

function stripApis(mode) {
  const del = (o, k) => { try { delete o[k]; } catch (e) { /* ignore */ } };
  if (mode === 'ios' || mode === 'ios15') { del(window, 'Notification'); del(window, 'PushManager'); }
  if (mode === 'ios15') {
    for (const k of ['at', 'findLast', 'findLastIndex', 'toSorted', 'toReversed', 'toSpliced', 'with']) del(Array.prototype, k);
    del(String.prototype, 'at'); del(window, 'structuredClone');
    del(Object, 'hasOwn'); del(Object, 'groupBy'); del(Map, 'groupBy'); del(Promise, 'withResolvers');
    if (window.AbortSignal) { del(AbortSignal, 'timeout'); del(AbortSignal, 'any'); }
  }
}

/* Third-party fetches failing (CORS, rate limits, offline CI) are not app crashes. */
const NOISE = /access control checks|Load failed|NetworkError|Failed to fetch|openverse|googlesyndication|adsbygoogle|gstatic|firebase|recaptcha|youtube/i;

const browser = await webkit.launch();
const failures = [];
for (const prof of PROFILES) {
  for (const pg of PAGES) {
    const ctx = await browser.newContext({ ...devices[prof.device] });
    await ctx.addInitScript(stripApis, prof.strip);
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', (e) => {
      const where = String(e.stack || '');
      if (NOISE.test(e.message) || (where && !where.includes(new URL(BASE).host) && /https?:\/\//.test(where))) return;
      errors.push(e.message.slice(0, 200));
    });
    let status = 0;
    try {
      const res = await page.goto(BASE + pg, { waitUntil: 'load', timeout: 60000 });
      status = res ? res.status() : 0;
    } catch (e) { errors.push('navigation: ' + e.message.slice(0, 120)); }
    let state = { text: 0 };
    if (pg === '/') {
      // the home page must actually start, not just render HTML
      try {
        await page.waitForFunction(() => window.__RW_BOOTED === true && !document.getElementById('rwVeil'), null, { timeout: 30000 });
      } catch (e) { errors.push('home page did not start within 30 s (window.__RW_BOOTED / loading veil)'); }
      // first visit: the opening film must never freeze the screen. It closes by itself and no dark cover is left.
      try {
        await page.waitForFunction(() => !document.getElementById('rwOpening') && /rw-opening-(mounted|skip)/.test(document.documentElement.className), null, { timeout: 20000 });
      } catch (e) { errors.push('opening screen still covering the page after 20 s (Safari freeze)'); }
    } else {
      await page.waitForTimeout(2500);
    }
    state = await page.evaluate(() => ({
      text: document.body ? document.body.innerText.trim().length : 0,
      stall: !!document.getElementById('rwStall'),
    })).catch(() => state);
    if (status !== 200) errors.push('HTTP ' + status);
    if (!state.text) errors.push('page is blank');
    if (state.stall) errors.push('"did not start" help banner is showing');
    const line = `${prof.name.padEnd(22)} ${pg.padEnd(16)} ${status}`;
    if (errors.length) { failures.push(line + '  ' + [...new Set(errors)].join(' | ')); console.log('FAIL ' + line + '  ' + [...new Set(errors)].join(' | ')); }
    else console.log('ok   ' + line);
    await ctx.close();
  }
}
await browser.close();
if (failures.length) {
  console.error(`\n${failures.length} iPhone/iPad/Mac Safari failure(s):\n` + failures.join('\n'));
  process.exit(1);
}
console.log('\nAll pages work in WebKit on iPhone, iPad and Mac Safari profiles.');
