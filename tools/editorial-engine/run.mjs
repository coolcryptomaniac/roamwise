#!/usr/bin/env node
/* tools/editorial-engine/run.mjs — the daily editorial engine.
   node tools/editorial-engine/run.mjs [--new N] [--refresh N] [--dry]
   1. Topic queue: content/editorial/topic-seeds.json + one destination guide per licensed destination
      photo set (media/destinations/manifest.json) not yet covered. Topics too close to an existing
      article are skipped (no duplicates, no thin variants).
   2. New: research pack → outline/sections/FAQs → AI fact-check + repair → mechanical gates.
   3. Refresh: articles older than `refreshAfterDays`, or with a dead source link, are re-researched
      and revised; facts that changed are updated, claims no longer valid are removed.
   4. Passing drafts are written to content/editorial/articles/; the workflow adds photos, builds
      the HTML and opens ONE pull request for review (or merges it if engine.json autoPublish=true).
   Writes editorial-engine-report.md and sets `changed` for the workflow. */
import fs from 'node:fs';
import path from 'node:path';
import { ART, ROOT, config, readJson, writeJson, articles, slugify, similarity, today, modelClient, words } from './lib.mjs';
import { researchPack } from './research.mjs';
import { draftArticle } from './draft.mjs';
import { review } from './review.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? Number(process.argv[i + 1]) : d; };

export function buildQueue(existing, seeds, manifest) {
  const covered = (t) => existing.some((a) => a.slug === t.slug || similarity(a.title, t.title) >= 0.6);
  const topics = (seeds.topics || []).filter((t) => t.status !== 'drafted' && t.status !== 'failed');
  for (const d of Object.values((manifest && manifest.assets) || {})) {
    if (!d || !d.name) continue;
    const t = { slug: slugify(d.name + ' travel guide'), section: 'guides', title: `${d.name}: how to plan a trip that suits you`, research: d.name + (d.region && d.region !== d.name ? ' ' + d.region : ''), tag: d.region || 'India', kind: 'destination', status: 'queued' };
    if (!topics.some((x) => x.slug === t.slug)) topics.push(t);
  }
  return topics.filter((t) => !covered(t));
}

export async function refreshOne(client, cfg, a) {
  const pack = await researchPack({ title: a.title, research: (a.engine && a.engine.research && a.title) || a.title, section: a.section, slug: a.slug });
  const raw = await client.complete({ model: cfg.model, maxTokens: 6000, system: 'You update an existing travel article for RoamWise. Keep its structure, voice and all still-valid content. Using ONLY the FACTS for specifics, correct anything that has changed, delete claims that are no longer valid or no longer supported, and add short new sections only where a fact clearly requires it. Keep existing <sup class="cite"> links; cite new facts as [F#]. Return JSON {"body":"<full revised HTML>","changes":["one line per change"]}.',
    user: 'FACTS:\n' + pack.facts.map((f) => f.id + ': ' + f.text).join('\n') + '\n\nARTICLE HTML:\n' + a.body, json: true });
  let j; try { j = JSON.parse(raw); } catch (_) { j = null; }
  if (!j || !j.body || words(j.body) < words(a.body) * 0.6) return { ok: false, errors: ['refresh produced no usable revision'] };
  const { citeFacts } = await import('./draft.mjs');
  const revised = { ...a, body: citeFacts(j.body, pack), updated: today(), sources: mergeSources(a.sources, pack.sources), changeLog: [...(a.changeLog || []), { on: today(), changes: (j.changes || []).slice(0, 12) }].slice(-10) };
  return review(client, cfg, revised, pack, articles());
}
const mergeSources = (old, fresh) => { const m = new Map((old || []).map((s) => [s.url, s])); fresh.forEach((s) => m.set(s.url, s)); return [...m.values()]; };

async function deadLinks(a) {
  const dead = [];
  for (const s of (a.sources || []).slice(0, 15)) {
    try { const r = await fetch(s.url, { method: 'HEAD', redirect: 'follow', signal: AbortSignal.timeout(15000) }); if (r.status === 404 || r.status === 410) dead.push(s.url); } catch (_) { /* network blip ≠ dead */ }
  }
  return dead;
}

async function main() {
  const cfg = config(), client = modelClient(), dry = process.argv.includes('--dry');
  const nNew = arg('--new', cfg.dailyNew || 1), nRefresh = arg('--refresh', cfg.dailyRefresh || 0);
  const seedsPath = 'content/editorial/topic-seeds.json', seeds = readJson(seedsPath, { topics: [] });
  const existing = articles(), queue = buildQueue(existing, seeds, readJson('media/destinations/manifest.json', {}));
  const report = ['# Editorial engine — ' + today(), '', `Queue: ${queue.length} topics waiting. Settings: ${nNew} new, ${nRefresh} refresh, autoPublish=${!!cfg.autoPublish}.`, ''];
  const changed = [];

  for (const t of queue.slice(0, nNew)) {
    try {
      const pack = await researchPack(t);
      if (pack.facts.length < 15) { report.push(`- ⏭️ ${t.title}: not enough sourced material (${pack.facts.length} facts) — skipped`); mark(seeds, t, 'failed', 'thin research'); continue; }
      const draft = await draftArticle(client, cfg, pack);
      const res = await review(client, cfg, draft, pack, existing);
      if (!res.ok) { report.push(`- ❌ ${t.title}: ${res.errors.join('; ')}`); mark(seeds, t, 'failed', res.errors.join('; ')); continue; }
      if (!dry) writeJson(path.join(ART, res.article.slug + '.json'), res.article);
      changed.push(res.article.slug); mark(seeds, t, 'drafted');
      report.push(`- ✅ new: **${res.article.title}** (${words(res.article.body)} words, ${res.article.sources.length} sources, ${res.problems.length} open fact-check notes)`);
    } catch (e) { report.push(`- ⚠️ ${t.title}: ${e.message}`); if (e.message === 'model_quota') break; }
  }

  const stale = existing.filter((a) => (Date.now() - Date.parse(a.updated || '2000-01-01')) / 86400000 > (cfg.refreshAfterDays || 365));
  const candidates = [...stale];
  if (candidates.length < nRefresh) for (const a of existing) { if (candidates.length >= nRefresh * 3) break; if (!candidates.includes(a) && (await deadLinks(a)).length) candidates.push(a); }
  for (const a of candidates.slice(0, nRefresh)) {
    try {
      const res = await refreshOne(client, cfg, a);
      if (!res.ok) { report.push(`- ❌ refresh ${a.slug}: ${res.errors.join('; ')}`); continue; }
      if (!dry) writeJson(path.join(ART, a.slug + '.json'), res.article);
      changed.push(a.slug); report.push(`- 🔄 refreshed: **${a.title}** — ${((res.article.changeLog || []).slice(-1)[0] || { changes: [] }).changes.join(' · ') || 'checked, no changes'}`);
    } catch (e) { report.push(`- ⚠️ refresh ${a.slug}: ${e.message}`); if (e.message === 'model_quota') break; }
  }

  if (!dry) writeJson(seedsPath, seeds);
  report.push('', `Model calls used: ${client.calls}.`);
  fs.writeFileSync(path.join(ROOT, 'editorial-engine-report.md'), report.join('\n') + '\n');
  if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, 'changed=' + changed.join(' ') + '\n');
  console.log(report.join('\n'));
}
function mark(seeds, t, status, why) { seeds.topics = seeds.topics || []; let s = seeds.topics.find((x) => x.slug === t.slug); if (!s) { s = { ...t }; seeds.topics.push(s); } s.status = status; s.on = today(); if (why) s.why = why.slice(0, 300); }

if (import.meta.url === 'file://' + process.argv[1]) main().catch((e) => { console.error(e); process.exit(1); });
