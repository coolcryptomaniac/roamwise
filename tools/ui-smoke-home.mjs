/* tools/ui-smoke-home.mjs — rendered UI smoke pass for the homepage Spotlight, the join
   section, /me/ and the brand bar on a form page. Serves the repo locally; third-party
   requests are blocked so the pass exercises the offline fallbacks.
   Usage: node tools/ui-smoke-home.mjs  (needs: npm i -D playwright, or a global install) */
const { chromium } = await import('playwright').catch(() => import(process.env.PLAYWRIGHT_PATH || 'playwright/index.mjs'));
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(new URL('..', import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const srv = http.createServer((q, s) => {
  let f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!f.startsWith(root)) { s.writeHead(403); return s.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); }
  s.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s);
}).listen(0);
const base = `http://localhost:${srv.address().port}`;
const out = {}, errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
page.on('pageerror', (e) => errors.push(page.url().replace(base, '') + ' ' + String(e).slice(0, 160)));
await page.route((u) => !u.href.startsWith(base), (r) => r.abort());

await page.goto(base + '/index.html', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#rwSpotlight .rws-slide', { timeout: 8000 }).catch(() => {});
out.slides = await page.$$eval('#rwSpotlight .rws-slide', (a) => a.length);
const active = () => page.$eval('#rwSpotlight', (h) => [...h.querySelectorAll('.rws-slide')].findIndex((d) => d.classList.contains('is-on')));
await page.waitForFunction(() => !document.querySelector('#rwOpening:not([hidden])') || getComputedStyle(document.querySelector('#rwOpening')).pointerEvents === 'none', null, { timeout: 12000 }).catch(() => page.evaluate(() => document.getElementById('rwOpening')?.remove()));   // let the opening animation finish
out.before = await active();
await page.click('#rwSpotlight .rws-next').catch((e) => errors.push('next: ' + e.message));
await page.waitForTimeout(700);
out.after = await active();
out.joinLinks = await page.$$eval('#rwPartnerFrontdoors a', (a) => a.map((x) => x.getAttribute('href')));
await page.screenshot({ path: '/tmp/smoke-home.png' });

await page.goto(base + '/me/', { waitUntil: 'domcontentloaded' });
await page.waitForTimeout(1200);
out.me = (await page.textContent('body')).replace(/\s+/g, ' ').trim().slice(0, 140);
await page.screenshot({ path: '/tmp/smoke-me.png' });

await page.goto(base + '/verify.html', { waitUntil: 'domcontentloaded' }).catch(() => {});
await page.waitForTimeout(800);
out.brandBar = await page.$$eval('[class^="rwb"], [class*=" rwb"]', (a) => a.length);
await page.screenshot({ path: '/tmp/smoke-form.png' });

await browser.close(); srv.close();
console.log(JSON.stringify({ ...out, errors }, null, 1));
const ok = out.slides > 0 && out.after !== out.before && out.joinLinks.length > 0 && errors.length === 0;
process.exit(ok ? 0 : 1);
