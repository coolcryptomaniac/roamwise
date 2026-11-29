/* worker/handlers/i18n.js — multilingual RoamWise, self-learning and inside the free tier.

   GET  /i18n/langs              the language list + suggested languages for this visitor (from request.cf:
                                 country, state, city; nothing stored). Kumaon -> Kumaoni, Garhwal -> Garhwali,
                                 Punjab -> Punjabi, Kerala -> Malayalam, France -> French, ...
   GET  /i18n/dict?lang=xx       every translated string for a language {key: text} (edge cached 15 min)
   POST /i18n/miss {lang, items} English strings a browser could not find (max 40 a call, rate limited)
   POST /i18n/fix  {lang, src, text}   founder (admin) correction; stored as 'reviewed', never overwritten
   runI18nCron(env)              hourly: translate the most-seen missing strings with Workers AI, within
                                 I18N_DAILY_NEURONS (default 1500 of the 10,000 free a day; Tusk keeps its own 8,000).
   Switch: I18N_ENABLED = "false" turns translation off (pages stay English). */
import { json } from '../lib/http.js';
import { overLimit, clientIp } from '../lib/rate-limit.js';
import { parseServiceAccount } from '../lib/service-account.js';
import { requireAdmin } from './push.js';
import { LANGS, LANG, norm, keyOf, translatable, acceptTranslation, llmPrompt, suggestFor } from '../lib/i18n-core.js';
import { fromKumaoni, fromGarhwali, retrieve } from '../lib/pahari-lexicon.js';

const SITE = 'https://www.roamwise.co.in';
const LEX = {};   // per-isolate cache of the Kumaoni/Garhwali example indexes
async function lexicon(lang, fetcher){
  if(LEX[lang] !== undefined) return LEX[lang];
  try{
    const r = await (fetcher || fetch)(SITE + '/data/lexicon/' + (lang === 'kfy' ? 'kumaoni' : 'garhwali') + '.json', { cf: { cacheTtl: 86400, cacheEverything: true } });
    LEX[lang] = r.ok ? (lang === 'kfy' ? fromKumaoni : fromGarhwali)(await r.json()) : null;
  }catch(_){ LEX[lang] = null; }
  return LEX[lang];
}

const M2M = '@cf/meta/m2m100-1.2b';
const INDIC = '@cf/ai4bharat/indictrans2-en-indic-1B';
const LLM = '@cf/meta/llama-3.3-70b-instruct-fp8-fast';
/* Rough neuron cost per string (Workers AI pricing, Nov 2026): m2m100 ~31k neurons per M tokens; the 70B
   model ~26k in / ~205k out per M tokens. Estimates are deliberately high so the real use stays below. */
const COST = { indic: 2, m2m: 2, llm: 25 };
const DAY = 86400000;

const off = (env) => String(env.I18N_ENABLED || 'true') === 'false';
const pub = () => LANGS.map((l) => ({ code: l.code, native: l.native, label: l.label, beta: !!l.beta }));

async function cached(request, ttl, build){
  const cache = typeof caches !== 'undefined' ? caches.default : null;
  const key = new Request(new URL(request.url).toString(), { method: 'GET' });
  if(cache){ const hit = await cache.match(key).catch(() => null); if(hit) return hit; }
  const res = await build();
  const out = new Response(res.body, res);
  out.headers.set('cache-control', 'public, max-age=' + ttl);
  if(cache && out.status === 200) await cache.put(key, out.clone()).catch(() => null);
  return out;
}

export async function handleI18n(request, env, path, deps = {}){
  const url = new URL(request.url);
  if(path === 'i18n/langs' && request.method === 'GET'){
    return json({ langs: pub(), suggest: suggestFor(request.cf || {}), enabled: !off(env) });
  }
  if(path === 'i18n/dict' && request.method === 'GET'){
    const lang = url.searchParams.get('lang') || '';
    if(!LANG[lang] || lang === 'en') return json({ lang, strings: {} });
    if(!env.DB) return json({ lang, strings: {} });
    return cached(request, 900, async () => {
      const r = await env.DB.prepare('SELECT h, text FROM i18n_strings WHERE lang = ? LIMIT 40000').bind(lang).all();
      const strings = {};
      for(const row of (r && r.results) || []) strings[row.h] = row.text;
      return json({ lang, strings, n: Object.keys(strings).length });
    });
  }
  if(path === 'i18n/miss' && request.method === 'POST'){
    if(off(env) || !env.DB) return json({ ok: true, queued: 0 });
    if(await (deps.overLimit || overLimit)('i18n-miss', clientIp(request), 30, 600)) return json({ ok: true, queued: 0, limited: true });
    let b; try{ b = await request.json(); }catch(_){ return json({ error: 'bad_request' }, 400); }
    const lang = b && b.lang;
    if(!LANG[lang] || lang === 'en') return json({ error: 'bad_lang' }, 400);
    const seen = new Set(), stmts = [], now = deps.now || Date.now();
    for(const raw of (Array.isArray(b.items) ? b.items : []).slice(0, 40)){
      const src = norm(raw);
      if(!translatable(src)) continue;
      const h = keyOf(src);
      if(seen.has(h)) continue; seen.add(h);
      stmts.push(env.DB.prepare('INSERT INTO i18n_miss (lang, h, src, n, first) VALUES (?, ?, ?, 1, ?) ON CONFLICT(lang, h) DO UPDATE SET n = n + 1').bind(lang, h, src, now));
    }
    if(stmts.length) await env.DB.batch(stmts);
    return json({ ok: true, queued: stmts.length });
  }
  if(path === 'i18n/fix' && request.method === 'POST'){
    const auth = deps.requireAdmin ? await deps.requireAdmin(request) : await requireAdmin(request, env, parseServiceAccount(env).project_id);
    if(auth.error) return auth.error;
    let b; try{ b = await request.json(); }catch(_){ return json({ error: 'bad_request' }, 400); }
    const lang = b && b.lang, src = norm(b && b.src), text = norm(b && b.text);
    if(!LANG[lang] || lang === 'en' || !src || !text || text.length > 600) return json({ error: 'bad_request' }, 400);
    await env.DB.prepare("INSERT INTO i18n_strings (lang, h, src, text, status, created) VALUES (?, ?, ?, ?, 'reviewed', ?) ON CONFLICT(lang, h) DO UPDATE SET text = excluded.text, status = 'reviewed'")
      .bind(lang, keyOf(src), src, text, Date.now()).run();
    return json({ ok: true });
  }
  if(path === 'i18n/review' && request.method === 'GET'){
    const auth = deps.requireAdmin ? await deps.requireAdmin(request) : await requireAdmin(request, env, parseServiceAccount(env).project_id);
    if(auth.error) return auth.error;
    const lang = url.searchParams.get('lang') || 'kfy';
    const r = await env.DB.prepare("SELECT src, text, status FROM i18n_strings WHERE lang = ? ORDER BY status = 'reviewed', created DESC LIMIT 300").bind(lang).all();
    return json({ lang, rows: (r && r.results) || [] });
  }
  return json({ error: 'not_found' }, 404);
}

/* IndicTrans2 takes a batch; returns translations[] in order. */
async function translateIndic(lang, srcs, run){
  const out = await run(INDIC, { text: srcs, target_language: LANG[lang].indic });
  let list = (out && (out.translations || (out.result && out.result.translations))) || [];
  if(!Array.isArray(list)) list = [list];
  return srcs.map((s, i) => acceptTranslation(s, typeof list[i] === 'string' ? list[i] : list[i] && (list[i].translation || list[i].text)));
}

async function translateOne(env, lang, src, run){
  const L = LANG[lang];
  if(L.engine === 'indic') return (await translateIndic(lang, [src], run))[0];
  if(L.engine === 'm2m'){
    const out = await run(M2M, { text: src, source_lang: 'en', target_lang: L.m2m });
    return acceptTranslation(src, out && (out.translated_text || out.result && out.result.translated_text));
  }
  /* Kumaoni/Garhwali: Hindi first (already translated, or IndicTrans2), then rewrite with dictionary examples. */
  let hindi = '';
  if(L.fallback === 'hi'){
    const have = env.DB ? await env.DB.prepare("SELECT text FROM i18n_strings WHERE lang = 'hi' AND h = ?").bind(keyOf(src)).first().catch(() => null) : null;
    hindi = (have && have.text) || (await translateIndic('hi', [src], run).catch(() => ['']))[0] || '';
  }
  const examples = retrieve(await lexicon(lang, env.__fetch), hindi, src);
  const out = await run(LLM, { messages: llmPrompt(L, src, { hindi, examples }), max_tokens: Math.min(400, 40 + src.length * 3), temperature: 0.2 });
  return acceptTranslation(src, out && (out.response || (out.result && out.result.response)));
}

/* Hourly: translate the most-wanted missing strings, cheapest engine first, inside the daily neuron budget. */
export async function runI18nCron(env, opts = {}){
  const out = { done: 0, failed: 0, neurons: 0, skipped: false };
  if(off(env) || !env.DB || !(opts.run || (env.AI && env.AI.run))) return { ...out, skipped: true };
  const run = opts.run || ((m, i) => env.AI.run(m, i));
  const now = opts.now || Date.now(), day = new Date(now).toISOString().slice(0, 10);
  const budget = Math.max(0, Math.min(5000, Number(env.I18N_DAILY_NEURONS) || 1500));
  const used = Number(((await env.DB.prepare("SELECT n FROM service_usage WHERE day = ? AND scope = 'provider' AND service = 'i18n-neurons'").bind(day).first()) || {}).n) || 0;
  let left = budget - used;
  if(left <= 0) return out;
  const hourCap = Math.ceil(budget / 20);   // spread over the day so the first hours do not take it all
  const rows = ((await env.DB.prepare('SELECT lang, h, src, n, tries FROM i18n_miss WHERE tries < 3 ORDER BY n DESC, first ASC LIMIT 400').all()).results) || [];
  let spent = 0;
  /* Indian languages go in batches of up to 16 per call (one model call instead of 16). */
  const pre = {}, cap = Math.min(left, hourCap);
  const byLang = {};
  for(const r of rows){ const L = LANG[r.lang]; if(L && L.engine === 'indic') (byLang[r.lang] = byLang[r.lang] || []).push(r); }
  let planned = 0;
  for(const [lang, list] of Object.entries(byLang)){
    for(let i = 0; i < list.length; i += 16){
      const chunk = list.slice(i, i + 16).filter((r) => (planned += COST.indic) <= cap);
      if(!chunk.length) break;
      try{ const res = await translateIndic(lang, chunk.map((r) => r.src), run); chunk.forEach((r, k) => { pre[r.lang + '|' + r.h] = res[k] || ''; }); }
      catch(_){ chunk.forEach((r) => { pre[r.lang + '|' + r.h] = ''; }); }
    }
  }
  for(const r of rows){
    const L = LANG[r.lang];
    if(!L || r.lang === 'en'){ await env.DB.prepare('DELETE FROM i18n_miss WHERE lang = ? AND h = ?').bind(r.lang, r.h).run(); continue; }
    const cost = COST[L.engine];
    if(spent + cost > Math.min(left, hourCap)) continue;   // cheaper languages may still fit
    spent += cost;
    const exists = await env.DB.prepare('SELECT 1 AS x FROM i18n_strings WHERE lang = ? AND h = ?').bind(r.lang, r.h).first();
    let text = '';
    const key = r.lang + '|' + r.h;
    if(!exists){
      if(key in pre) text = pre[key];
      else if(L.engine === 'indic') { spent -= cost; continue; }   // over this hour's batch plan: next hour
      else { try{ text = await translateOne(env, r.lang, r.src, run); }catch(_){ text = ''; } }
    }
    if(exists || text){
      if(text) await env.DB.prepare('INSERT OR IGNORE INTO i18n_strings (lang, h, src, text, status, created) VALUES (?, ?, ?, ?, ?, ?)').bind(r.lang, r.h, r.src, text, 'machine', now).run();
      await env.DB.prepare('DELETE FROM i18n_miss WHERE lang = ? AND h = ?').bind(r.lang, r.h).run();
      out.done++;
    } else {
      await env.DB.prepare('UPDATE i18n_miss SET tries = tries + 1 WHERE lang = ? AND h = ?').bind(r.lang, r.h).run();
      out.failed++;
    }
  }
  if(spent) await env.DB.prepare("INSERT INTO service_usage (day, scope, service, n) VALUES (?, 'provider', 'i18n-neurons', ?) ON CONFLICT (day, scope, service) DO UPDATE SET n = n + excluded.n").bind(day, spent).run();
  out.neurons = spent;
  /* Old misses nobody asked for again are dropped after 30 days (keeps the table small). */
  await env.DB.prepare('DELETE FROM i18n_miss WHERE first < ? AND n < 3').bind(now - 30 * DAY).run().catch(() => null);
  return out;
}
