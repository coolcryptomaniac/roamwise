'use strict';
/* iPhone / iPad / Mac Safari guard.
   Every browser on an iPhone or iPad (Safari, Chrome, Edge, Firefox, in-app browsers like
   Instagram and WhatsApp) is Apple's WebKit, so one Safari-only problem breaks all of them
   while Android keeps working. This test fails CI before such a problem can ship again.

   1. No JavaScript syntax that older iOS cannot parse. One unsupported token is a
      SyntaxError that kills the WHOLE file on those phones. Regex lookbehind (?<= / (?<!
      needs iOS 16.4+ (iPhone 6s/7/SE-1 are stuck on iOS 15), class static blocks need 16.4+,
      the regex `v` flag needs 17+.
   2. The head safety net in index.html stays in place: the old-browser gate (sends phones
      that cannot run the app to /lite/), the API fills for older WebKit, and the watchdog
      that shows help instead of a dark screen when a script crashes.

   Browser-side code only: worker/, tools/, tests/ run in Node/Cloudflare and are skipped. */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const SKIP_DIRS = new Set(['node_modules', '.git', '.github', 'tests', 'tools', 'worker', 'android', 'ios', 'scripts', 'cloudflare', 'evals', 'firestore-rules-history']);

function walk(dir, out) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name.startsWith('.') && e.name !== '.') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (!SKIP_DIRS.has(e.name)) walk(p, out); }
    else if (/\.(js|mjs|html)$/.test(e.name)) out.push(p);
  }
  return out;
}

/* JavaScript a browser will run: whole .js files, and inline <script> blocks of .html pages
   (skipping JSON-LD and other non-JS script types). */
function browserCode(file) {
  const src = fs.readFileSync(file, 'utf8');
  if (!file.endsWith('.html')) return [{ code: src, offset: 0 }];
  const blocks = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(src))) {
    const attrs = m[1];
    if (/\bsrc\s*=/.test(attrs)) continue;
    const type = (attrs.match(/\btype\s*=\s*["']?([^"'\s>]+)/i) || [])[1];
    if (type && !/^(text\/javascript|application\/javascript|module)$/i.test(type)) continue;
    blocks.push({ code: m[2], offset: m.index });
  }
  return blocks;
}

const lineOf = (text, idx) => text.slice(0, idx).split('\n').length;
const files = walk(root, []);

const RULES = [
  { name: 'regex lookbehind (?<= or (?<! — SyntaxError on iOS < 16.4', re: /\(\?<[=!]/g },
  { name: 'class static block `static {` — SyntaxError on iOS < 16.4', re: /(^|[;{}\s])static\s*\{/g },
  { name: 'regex literal with the `v` flag — SyntaxError on iOS < 17', re: /\/(?:[^/\\\n]|\\.)+\/[dgimsuy]*v[dgimsuy]*(?=\s*[.,;)\]}]|\s*$)/gm },
];

test('no JavaScript syntax that older iPhones/iPads cannot parse', () => {
  const problems = [];
  for (const f of files) {
    const full = fs.readFileSync(f, 'utf8');
    for (const { code, offset } of browserCode(f)) {
      for (const rule of RULES) {
        rule.re.lastIndex = 0;
        let m;
        while ((m = rule.re.exec(code))) {
          // the `v`-flag pattern can match division like `a/b/v`; only flag it inside a regex-looking context
          if (rule.name.includes('`v` flag') && !/[=(,:!&|?{};\s]\s*$/.test(code.slice(Math.max(0, m.index - 3), m.index))) continue;
          problems.push(`${path.relative(root, f)}:${lineOf(full, offset + m.index)}  ${rule.name}`);
        }
      }
    }
  }
  assert.deepEqual(problems, [], 'Rewrite these without the unsupported syntax (see the comment at the top of this test):\n' + problems.join('\n'));
});

test('index.html keeps its iPhone/iPad safety net', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  // gate: browsers that cannot parse the app's syntax are sent to the light page, never left blank
  assert.match(html, /<script id="rw-oldbrowser">[\s\S]*new Function\('var o=\{a:\{b:1\}\};return o\?'\+'\.a\?'\+'\.b\?\?0;'\)[\s\S]*location\.replace\('\/lite\/'\)/);
  // fills for APIs older WebKit lacks, loaded before any app script
  const compat = html.indexOf('<script id="rw-compat">');
  assert.ok(compat > 0, 'rw-compat script missing');
  assert.ok(compat < html.indexOf('<script src='), 'rw-compat must come before the first external script');
  for (const api of ['AbortSignal.timeout', 'requestIdleCallback', "'findLast'", "'hasOwn'", 'structuredClone', "'at'"]) {
    assert.ok(html.slice(compat, compat + 4000).includes(api), 'rw-compat lost its fill for ' + api);
  }
  // watchdog: a crashed script shows Reload / Repair / Light version within seconds, and lifts the veil
  assert.match(html, /w\.addEventListener\('error',function\(e\)\{if\(e&&e\.target&&e\.target!==w&&e\.target\.nodeType===1\)return;errs\+\+;\},true\)/);
  assert.match(html, /if\(!booted\(\)&&errs\)\{banner\(\);lift\(\);\}/);
  assert.match(html, /\['Light version',function\(\)\{w\.location\.href='\/lite\/';\}\]/);
  // iOS < 14.5 ignores `inset`; full-screen layers need explicit edges as well
  assert.match(html, /#rwVeil\{position:fixed;top:0;right:0;bottom:0;left:0;/);
});

test('the compat fills behave like the real APIs', () => {
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const code = html.match(/<script id="rw-compat">([\s\S]*?)<\/script>/)[1];
  // run the fills in a fresh JS realm with the modern APIs removed, as on an older iPhone
  const vm = require('node:vm');
  const ctx = vm.createContext({ setTimeout, clearTimeout, DOMException, AbortController });
  vm.runInContext('var window=this;delete Array.prototype.at;delete String.prototype.at;delete Array.prototype.findLast;' +
    'delete Array.prototype.findLastIndex;delete Object.hasOwn;delete this.structuredClone;this.AbortSignal=function(){};', ctx);
  vm.runInContext(code, ctx);
  const r = vm.runInContext(`({
    at: [1,2,3].at(-1), atOut: [1,2,3].at(5), sat: 'abc'.at(-1),
    fl: [1,2,3,4].findLast(function(x){return x%2;}), fli: [1,2,3,4].findLastIndex(function(x){return x>9;}),
    ho: Object.hasOwn({a:1},'a'), ric: typeof requestIdleCallback, ast: typeof AbortSignal.timeout,
    sc: JSON.stringify(structuredClone({a:[1,{b:2}]}))
  })`, ctx);
  assert.deepEqual({ ...r }, { at: 3, atOut: undefined, sat: 'c', fl: 3, fli: -1, ho: true, ric: 'function', ast: 'function', sc: '{"a":[1,{"b":2}]}' });
});

test('Android push pictures load fast: no redirecting URLs, small fallback banner', () => {
  const push = fs.readFileSync(path.join(root, 'worker/handlers/push.js'), 'utf8');
  const brand = push.slice(push.indexOf('RW_PUSH_BRAND'), push.indexOf('});', push.indexOf('RW_PUSH_BRAND')));
  assert.doesNotMatch(brand, /https:\/\/www\.roamwise\.co\.in/, 'www. redirects (301); Android allows a push picture ~5 s to download');
  const m = brand.match(/androidLogo:\s*'https:\/\/roamwise\.co\.in\/([^']+)'/);
  assert.ok(m, 'androidLogo must be a roamwise.co.in URL');
  const size = fs.statSync(path.join(root, m[1])).size;
  assert.ok(size < 120 * 1024, `push fallback picture is ${size} bytes; keep it under 120 KB so it downloads in time`);
});
