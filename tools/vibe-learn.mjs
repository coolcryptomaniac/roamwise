#!/usr/bin/env node
/* tools/vibe-learn.mjs — weekly Vibe Match learning step.
   Reads anonymous totals from the Worker (GET /vibe/stats), turns them into bounded per-persona
   ranking boosts (learnBoosts in vibe/vibe-core.mjs) and writes vibe/learned.json.
   Writes only when the boosts actually change, so the weekly job does not churn commits.
   node tools/vibe-learn.mjs [--stats=<file.json>] [--days=60]   (--stats reads a saved response, for tests) */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { learnBoosts } from '../vibe/vibe-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'vibe', 'learned.json');
const arg = k => (process.argv.find(a => a.startsWith('--' + k + '=')) || '').split('=').slice(1).join('=');
const days = Math.max(7, Math.min(180, parseInt(arg('days') || '60', 10) || 60));
const URL_ = 'https://roamwise-api.founder-f53.workers.dev/vibe/stats?days=' + days;

let stats;
if (arg('stats')) stats = JSON.parse(fs.readFileSync(arg('stats'), 'utf8'));
else {
  const r = await fetch(URL_, { headers: { 'User-Agent': 'roamwise-vibe-learn' } });
  if (!r.ok) { console.error('stats fetch failed: HTTP ' + r.status); process.exit(1); }
  stats = await r.json();
}
if (!stats || !stats.ok || typeof stats.personas !== 'object') { console.error('unexpected stats response'); process.exit(1); }
if (stats.note) console.log('worker note: ' + stats.note);

const personas = learnBoosts(stats.personas);
const sorted = Object.fromEntries(Object.keys(personas).sort().map(k => [k, { ...personas[k], boosts: Object.fromEntries(Object.entries(personas[k].boosts).sort()) }]));
let prev = {};
try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')).personas || {}; } catch { /* first run */ }
if (JSON.stringify(prev) === JSON.stringify(sorted)) { console.log('learned.json unchanged'); process.exit(0); }
const doc = { about: 'Built weekly by tools/vibe-learn.mjs from anonymous /vibe/stats totals. Do not edit by hand.', updated: new Date().toISOString().slice(0, 10), windowDays: days, personas: sorted };
fs.writeFileSync(OUT, JSON.stringify(doc, null, 1) + '\n');
const n = Object.values(sorted).reduce((a, p) => a + Object.keys(p.boosts).length, 0);
console.log('learned.json updated: ' + Object.keys(sorted).length + ' personas, ' + n + ' boosts');
