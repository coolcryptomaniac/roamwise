import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { sanitisePromos, handlePromos } from '../worker/handlers/promos.js';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('promos: Worker sanitises slides (safe links/images only, clamps, drops disabled and broken)', () => {
  const out = sanitisePromos({ interval: 99, items: [
    { id: 'ok', title: 'Join', href: '/onboard/', image: '/media/destinations/almora.webp', priority: 500, weight: 0, theme: 'neon', kind: 'x', audience: { countries: ['in', 'zzz'], signedIn: true } },
    { title: 'Bad link', href: 'javascript:alert(1)' }, { title: 'Off', href: '/', enabled: false }, { title: 'Ext', href: 'https://roamwise.co.in/shop/', image: 'http://evil/x.png' },
    { title: '<b>x</b>', href: '//evil.com' },
  ] });
  assert.equal(out.interval, 15);
  assert.deepEqual(out.items.map((p) => p.title), ['Join', 'Ext']);
  const j = out.items[0];
  assert.equal(j.priority, 100); assert.equal(j.weight, 1); assert.equal(j.theme, 'gold'); assert.equal(j.kind, 'promo');
  assert.deepEqual(j.audience, { views: [], countries: ['IN'], signedIn: true });
  assert.equal(out.items[1].image, '');
});

test('promos endpoint serves sanitised config and survives a missing config', async () => {
  globalThis.caches = { default: { match: async () => null, put: async () => {} } };
  const res = await handlePromos(new Request('https://api.test/promos'), {}, { waitUntil() {} }, async () => ({ items: [{ title: 'Hi', href: '/shop/' }] }));
  assert.equal((await res.json()).items[0].href, '/shop/');
  const empty = await handlePromos(new Request('https://api.test/promos'), {}, null, async () => { throw new Error('down'); });
  assert.deepEqual((await empty.json()).items, []);
});

test('spotlight picks by schedule, audience and priority and tags links for measurement', () => {
  const ctx = { window: {}, document: { getElementById: () => null }, navigator: {}, console };
  vm.createContext(ctx); vm.runInContext(read('js/ui/rw-spotlight.js'), ctx);
  /* the script exits early without #rwSpotlight; load the pure helpers through a host stub instead */
  const host = { hidden: false, style: { setProperty() {} }, innerHTML: '', querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, classList: { add() {}, remove() {} } };
  const ctx2 = { window: { matchMedia: () => ({ matches: true }) }, document: { getElementById: () => host, body: { dataset: {} }, addEventListener() {} }, navigator: { language: 'en-IN' }, fetch: () => new Promise(() => {}), setTimeout, clearTimeout, console };
  ctx2.window.document = ctx2.document; vm.createContext(ctx2); vm.runInContext(read('js/ui/rw-spotlight.js'), ctx2);
  const { pick, tag } = ctx2.window.RWSpotlight;
  const items = [
    { id: 'a', title: 'A', href: '/a', priority: 10 }, { id: 'b', title: 'B', href: '/b', priority: 90 },
    { id: 'old', title: 'Old', href: '/o', end: '2026-01-01' }, { id: 'later', title: 'Later', href: '/l', start: '2027-01-01' },
    { id: 'ae', title: 'UAE', href: '/u', audience: { countries: ['AE'] } }, { id: 'me', title: 'Me', href: '/me/', audience: { signedIn: true } },
  ];
  const got = pick(items, { today: '2026-11-29', country: 'IN', signedIn: false, view: 'home' }).map((p) => p.id);
  assert.equal(JSON.stringify(got), '["b","a"]');
  assert.ok(pick(items, { today: '2026-11-29', country: 'IN', signedIn: true, view: 'home' }).some((p) => p.id === 'me'));
  assert.equal(tag('/shop/', 'x'), '/shop/?utm_source=spotlight&utm_medium=banner&utm_content=x');
  assert.equal(tag('https://example.com/', 'x'), 'https://example.com/');
});

test('default promos file is valid and every slide links somewhere real on the site', () => {
  const d = JSON.parse(read('data/promos.json'));
  const out = sanitisePromos(d);
  assert.equal(out.items.length, d.items.length);
  for (const p of out.items) { const f = p.href.replace(/^\//, '').replace(/\/$/, '/index.html').split('?')[0]; assert.ok(fs.existsSync(new URL('../' + f, import.meta.url)), p.href); assert.ok(fs.existsSync(new URL('..' + p.image, import.meta.url)), p.image); }
});

test('homepage: Spotlight sits above the hero, one join section, no duplicate join forms', () => {
  const h = read('index.html');
  assert.ok(h.indexOf('id="rwSpotlight"') > 0 && h.indexOf('id="rwSpotlight"') < h.indexOf('id="copilotHero"'));
  assert.equal((h.match(/id="rwPartnerFrontdoors"/g) || []).length, 1);
  assert.ok(!h.includes('id="rwPartnerHub"') && !h.includes('partner-hub.js'));
  assert.ok(!/href="\/?partner\/join\/[^"]*"/.test(h), 'stay joining goes through /onboard/');
  assert.ok(!/href="\/?creators\/join-artist\.html/.test(h));
  assert.match(h, /href="\/onboard\/\?src=home-join"/); assert.match(h, /href="\/me\/"/);
});

test('My RoamWise page reads only the signed-in person\'s own records', () => {
  const js = read('me/me.js');
  for (const p of ["'users/' + u.uid", "'staff/' + u.uid", "'partners/' + u.uid", "'admins/' + u.uid"]) assert.ok(js.includes(p), p);
  assert.ok(!/\.collection\(|\.where\(|orderBy|limit\(/.test(js), 'no queries or lists');
  assert.match(read('me/index.html'), /roamwise-logo-176\.webp/);
});

test('every form page carries the RoamWise brand kit', () => {
  const out = execFileSync(process.execPath, ['tools/apply-brand.mjs', '--check'], { cwd: new URL('..', import.meta.url).pathname }).toString();
  assert.match(out, /Brand check passed/);
});

test('home (30 Nov 2026): featured partners live in the Spotlight, a second banner sits above one footer', () => {
  const h = read('index.html');
  assert.ok(!h.includes('id="rwFeatured"') && !h.includes('featured-strip.js'), 'no separate Featured strip');
  assert.ok(!h.includes('creator-property-board.js'), 'no duplicate Creators x Stays board');
  const foot = h.indexOf('id="rwSpotlightFoot"');
  assert.ok(foot > 0 && foot < h.indexOf('id="rwHomeFooter"'), 'foot banner just above the footer');
  const d = JSON.parse(read('data/promos.json'));
  const byId = Object.fromEntries(d.items.map((p) => [p.id, p]));
  assert.equal(byId['be-featured'].href, '/feature/'); assert.equal(byId['be-featured'].pinned, true);
  assert.ok(d.items.filter((p) => p.slot === 'foot').length >= 3, 'foot banner has slides');
  const js = read('js/ui/rw-spotlight.js');
  assert.match(js, /rwSpotlightFoot/); assert.match(js, /\/featured\/featured\.json/); assert.match(js, /be-featured/);
  const out = sanitisePromos({ items: [{ id: 'x', title: 'X', href: '/shop/', slot: 'foot', pinned: true }, { id: 'y', title: 'Y', href: '/shop/', slot: 'nope' }] });
  assert.equal(out.items[0].slot, 'foot'); assert.equal(out.items[0].pinned, true); assert.equal(out.items[1].slot, 'top');
});
