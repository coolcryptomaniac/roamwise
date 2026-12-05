import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('service worker serves pages and code network-first, never stale-first', () => {
  const sw = read('sw.js');
  assert.match(sw, /fetch\(req, \{ cache: 'no-cache' \}\)/);
  assert.doesNotMatch(sw, /< 300000/, 'the 5-minute stale code window must be gone');
  assert.doesNotMatch(sw, /if \(hit\) \{ e\.waitUntil\(refresh\); return hit; \}/, 'cached copy must not be returned before the network');
  assert.match(sw, /NET_WAIT_MS/);
});

test('service worker version and freshness BUILD stay in sync', () => {
  const v = /var VERSION = '(rw-v\d+-[a-z0-9-]+)'/.exec(read('sw.js'));
  const b = /var BUILD = '(rw-v\d+-[a-z0-9-]+)'/.exec(read('js/runtime/freshness.js'));
  assert.ok(v && b);
  assert.equal(v[1], b[1]);
});

test('opening: the cinematic owns first launch so the legacy opener cannot race it', () => {
  const o = read('js/ui/opening.js');
  assert.match(o, /rwCinematicOwnsFirstLaunch/);
  assert.match(o, /atlasIntroV5/);
});

test('atlas opening bails out cleanly and has a hard stop', () => {
  const a = read('platform-v5/atlas-shinobi.js');
  assert.match(a, /hardStop/);
  assert.match(a, /finishBoot\(\)/);
});

test('boot veil can never stay: CSS fade after 5 s and a script failsafe', () => {
  const c = read('rw-config.js');
  assert.match(c, /rwBootVeilGone/);
  assert.match(c, /5s forwards/);
  assert.match(c, /setTimeout\(function\(\)\{ try \{ document\.documentElement\.classList\.add\('rw-opening-mounted'\)/);
});

test('build-dist stamps every deploy and rewrites the script cache-buster', () => {
  const { buildDist } = require('../tools/build-dist.cjs');
  const esbuild = { transformSync: (t) => ({ code: t }) };
  const out = fs.mkdtempSync('/tmp/rw-dist-');
  const src = fs.mkdtempSync('/tmp/rw-src-');
  fs.writeFileSync(src + '/rw-config.js', "var build='rw-v129-local-maps';");
  fs.writeFileSync(src + '/index.html', '<html></html>');
  const s = buildDist({ src, out, esbuild, stamp: 'abc123def456' });
  assert.equal(s.stamp, 'abc123def456');
  assert.equal(JSON.parse(fs.readFileSync(out + '/build.json', 'utf8')).build, 'abc123def456');
  assert.match(fs.readFileSync(out + '/rw-config.js', 'utf8'), /abc123def456/);
  assert.doesNotMatch(fs.readFileSync(out + '/rw-config.js', 'utf8'), /rw-v129/);
});

test('freshness shows a dismissible new-version notice and never reloads by itself', () => {
  const f = read('js/runtime/freshness.js');
  assert.match(f, /build\.json/);
  assert.match(f, /rwNewVersion/);
  assert.match(f, /A newer version of RoamWise is ready/);
  assert.doesNotMatch(f, /checkBuild[^;]*location\.reload/);
});
