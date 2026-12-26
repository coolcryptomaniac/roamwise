#!/usr/bin/env node
/* tools/apply-brand.mjs — every page with a form carries the RoamWise brand kit
   (assets/brand/rw-brand.css + rw-brand.js: logo, ROAMWISE wordmark, blog/homepage colours).
   node tools/apply-brand.mjs          add the two tags to any form page missing them
   node tools/apply-brand.mjs --check  fail (CI) if a form page is missing them */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TAGS = '<link rel="stylesheet" href="/assets/brand/rw-brand.css"><script src="/assets/brand/rw-brand.js" defer></script>';
/* Generated, embedded or editorial pages: their own builders/templates own the header. */
const SKIP = /^(blog|guides|tests|node_modules|itinerary-library|docs|www|android|gradleapp|destinations|e2e|fixtures|tools|worker|vendor|lite|nomads|vibe|villages)\//;
const SKIP_FILES = new Set(['index.html', 'home.html']);   // the homepage has its own full brand header

const files = execFileSync('git', ['ls-files', '*.html'], { cwd: ROOT }).toString().split('\n').filter(Boolean)
  .filter((f) => !SKIP.test(f) && !SKIP_FILES.has(f));
const check = process.argv.includes('--check'), missing = [], changed = [];
for (const f of files) {
  const p = path.join(ROOT, f), s = fs.readFileSync(p, 'utf8');
  if (!/<form\b|<input\b|<textarea\b|<select\b/i.test(s) || !/<\/head>/i.test(s)) continue;
  if (/http-equiv=["']?Content-Security-Policy/i.test(s)) continue;   // strict-CSP pages curate their own assets and design
  if (s.includes('/assets/brand/rw-brand.js') || s.includes('roamwise-logo-176.webp')) continue;   // already branded (kit, or its own logo header)
  if (check) { missing.push(f); continue; }
  fs.writeFileSync(p, s.replace(/<\/head>/i, TAGS + '</head>'));
  changed.push(f);
}
if (check && missing.length) { console.error('Form pages missing the RoamWise brand kit (run: node tools/apply-brand.mjs):\n' + missing.join('\n')); process.exit(1); }
console.log(check ? 'Brand check passed: every form page carries the RoamWise brand kit.' : `Brand kit added to ${changed.length} form pages.`);
