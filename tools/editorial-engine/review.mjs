/* tools/editorial-engine/review.mjs — quality gates every draft must pass before a PR is opened.
   Mechanical gates (cheap, deterministic) + one AI fact-check pass with an automatic repair.
   A draft that still fails is NOT published; its topic is marked failed with the reasons. */
import { ngrams, words, strip, parseJson } from './lib.mjs';

const BANNED = /verified on the ground|guaranteed|as an ai|i visited|we visited|our team visited|during my (trip|visit)|we tested|crowd intensity|travel score|best price guaranteed|100% safe/i;
const UNSAFE = /<script|\son\w+\s*=|javascript:|<iframe|<img/i;

export function mechanicalGates(a, pack, cfg, existing = []) {
  const errors = [], body = a.body || '', w = words(body);
  if (w < cfg.words.min) errors.push(`too short: ${w} words (min ${cfg.words.min})`);
  if (w > cfg.words.max) errors.push(`too long: ${w} words (max ${cfg.words.max})`);
  if (!a.title || a.title.length > 90) errors.push('title missing or too long');
  if (!a.description || a.description.length < 80) errors.push('description too short');
  if ((a.sources || []).length < (cfg.minSources || 3)) errors.push(`only ${(a.sources || []).length} sources`);
  const unresolved = body.match(/\[F\d+\]/g); if (unresolved) errors.push('citations to unknown facts: ' + [...new Set(unresolved)].slice(0, 5).join(', '));
  const cites = (body.match(/class="cite"/g) || []).length; if (cites < Math.max(3, Math.floor(w / 600))) errors.push(`too few citations: ${cites} for ${w} words`);
  if (BANNED.test(strip(body) + ' ' + a.title + ' ' + a.description)) errors.push('banned or unsupported claim wording');
  if (UNSAFE.test(body)) errors.push('unsafe markup');
  /* originality: no 12-word run copied from the research text or from another RoamWise article */
  const mine = ngrams(body), src = ngrams(pack.rawText || '');
  const copied = [...mine].filter((g) => src.has(g)); if (copied.length) errors.push(`copied ${copied.length} passage(s) from sources, e.g. "${copied[0]}"`);
  for (const other of existing) { if (other.slug === a.slug) continue; const o = ngrams(other.body || ''); const dup = [...mine].find((g) => o.has(g)); if (dup) { errors.push(`duplicates text in ${other.slug}: "${dup}"`); break; } }
  /* every rupee amount or percentage is either cited in the same paragraph or in an "Illustrative" paragraph */
  for (const p of body.split(/<\/p>|<\/li>|<\/tr>/)) {
    if (/₹\s?\d|\bRs\.?\s?\d|\d+\s?%/.test(strip(p)) && !/class="cite"|illustrative|example/i.test(p)) { errors.push('unsourced figure: "' + strip(p).slice(0, 90) + '"'); break; }
  }
  return errors;
}

/* AI fact-check: list sentences that state a specific fact not supported by the cited FACTS. */
export async function aiFactCheck(client, cfg, a, pack) {
  const raw = await client.complete({ model: cfg.reviewModel || cfg.model, json: true, maxTokens: 1500,
    system: 'You are a strict fact-checker for a travel publisher. Compare the ARTICLE with the FACTS. List every sentence that states a specific checkable fact (number, date, price, rule, name of a service, distance, opening time) that is NOT supported by the FACTS and is not clearly labelled illustrative. General planning advice is fine. Reply JSON: {"problems":[{"sentence":"...","why":"..."}]}',
    user: 'FACTS:\n' + pack.facts.map((f) => f.id + ': ' + f.text).join('\n') + '\n\nARTICLE:\n' + strip(a.body).slice(0, 60000) });
  const j = parseJson(raw);
  return (j && Array.isArray(j.problems) ? j.problems : []).slice(0, 20);
}

/* One repair pass: rewrite only the offending paragraphs, removing or softening unsupported specifics. */
export async function repair(client, cfg, a, problems) {
  let body = a.body;
  for (const pr of problems) {
    const s = String(pr.sentence || '').trim(); if (s.length < 20) continue;
    const idx = strip(body).indexOf(s.slice(0, 40)); if (idx < 0) continue;
    const paras = body.split(/(?=<p>|<li>)/);
    const k = paras.findIndex((p) => strip(p).includes(s.slice(0, 40))); if (k < 0) continue;
    const fixed = await client.complete({ model: cfg.model, maxTokens: 600, system: 'Rewrite this HTML fragment so it no longer states the unsupported specific fact. Keep the useful advice, keep any <sup class="cite"> links that remain valid, tell the reader to confirm with the official source if needed. Return only the HTML fragment.',
      user: 'Problem: ' + pr.why + '\nSentence: ' + s + '\n\nFRAGMENT:\n' + paras[k] });
    paras[k] = String(fixed).replace(/```html|```/g, '').trim();
    body = paras.join('');
  }
  return { ...a, body };
}

export async function review(client, cfg, a, pack, existing) {
  let art = a, problems = [];
  try { problems = await aiFactCheck(client, cfg, art, pack); if (problems.length) { art = await repair(client, cfg, art, problems); problems = await aiFactCheck(client, cfg, art, pack); } } catch (e) { return { ok: false, article: art, errors: ['fact-check unavailable: ' + e.message] }; }
  const errors = mechanicalGates(art, pack, cfg, existing).concat(problems.length > 2 ? [`${problems.length} unsupported specifics remain after repair`] : []);
  return { ok: errors.length === 0, article: { ...art, engine: { ...(art.engine || {}), factCheckOpenIssues: problems.length } }, errors, problems };
}
