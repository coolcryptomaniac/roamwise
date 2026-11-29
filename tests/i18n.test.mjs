import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { LANGS, keyOf, norm, translatable, acceptTranslation, suggestFor } from '../worker/lib/i18n-core.js';
import { handleI18n, runI18nCron } from '../worker/handlers/i18n.js';

test('language list covers India + foreign majors, and the browser list matches the server', () => {
  const codes = LANGS.map((l) => l.code);
  for(const c of ['en', 'hi', 'kfy', 'gbm', 'pa', 'ml', 'ta', 'te', 'kn', 'bn', 'mr', 'gu', 'fr', 'de', 'es', 'ja', 'ko', 'zh']) assert.ok(codes.includes(c), c);
  const src = readFileSync(new URL('../features/i18n/auto-translate.js', import.meta.url), 'utf8');
  const client = [...src.matchAll(/\['([a-z]{2,3})', '/g)].map((m) => m[1]);
  assert.deepEqual(client, codes);
});

test('regional suggestions: Kumaon, Garhwal, Punjab, Kerala, abroad', () => {
  assert.equal(suggestFor({ country: 'IN', regionCode: 'UT', city: 'Almora' })[0], 'kfy');
  assert.equal(suggestFor({ country: 'IN', regionCode: 'UT', city: 'Dehradun' })[0], 'gbm');
  assert.equal(suggestFor({ country: 'IN', regionCode: 'PB', city: 'Amritsar' })[0], 'pa');
  assert.equal(suggestFor({ country: 'IN', regionCode: 'KL', city: 'Kochi' })[0], 'ml');
  assert.deepEqual(suggestFor({ country: 'IN', regionCode: 'DL' }), ['hi', 'en']);
  assert.equal(suggestFor({ country: 'FR' })[0], 'fr');
  assert.deepEqual(suggestFor({ country: 'US' }), ['en']);
});

test('keys, filters and output checks', () => {
  assert.equal(keyOf('  Plan   my trip '), keyOf('Plan my trip'));
  assert.ok(translatable('Plan my trip') && !translatable('https://roamwise.co.in') && !translatable('₹899') && !translatable('हिन्दी'));
  assert.equal(acceptTranslation('Only ₹899 today', 'आज सिर्फ़ ₹899'), 'आज सिर्फ़ ₹899');
  assert.equal(acceptTranslation('Only ₹899 today', 'आज सिर्फ़ ₹999'), '', 'numbers must survive');
  assert.equal(norm(' a \n b '), 'a b');
});

test('browser translator swaps text, attributes and new content, reports misses, restores English', async () => {
  const dom = new JSDOM('<!doctype html><body><h1>Plan my trip</h1><input placeholder="Where to?"><p data-who="tusk">Plan my trip</p><button title="Close">Close</button><span>₹899</span></body>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' });
  const W = dom.window, posts = [];
  const dict = { [keyOf('Plan my trip')]: 'मेरी यात्रा प्लान करें', [keyOf('Where to?')]: 'कहाँ जाना है?' };
  W.fetch = async (url, o) => {
    if(String(url).includes('/i18n/dict')) return { json: async () => ({ strings: dict }) };
    if(String(url).includes('/i18n/miss')) { posts.push(JSON.parse(o.body)); return { json: async () => ({ ok: true }) }; }
    return { json: async () => ({ suggest: [] }) };
  };
  W.eval(readFileSync(new URL('../features/i18n/auto-translate.js', import.meta.url), 'utf8'));
  await W.RWI18n.set('hi');
  const d = W.document;
  assert.equal(d.querySelector('h1').textContent, 'मेरी यात्रा प्लान करें');
  assert.equal(d.querySelector('input').getAttribute('placeholder'), 'कहाँ जाना है?');
  assert.equal(d.querySelector('[data-who]').textContent, 'Plan my trip', 'chat messages untouched');
  const p = d.createElement('div'); p.textContent = 'Plan my trip'; d.body.appendChild(p);
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(p.textContent, 'मेरी यात्रा प्लान करें', 'new content translated');
  await W.RWI18n.set('en');
  assert.equal(d.querySelector('h1').textContent, 'Plan my trip');
  assert.equal(d.querySelector('input').getAttribute('placeholder'), 'Where to?');
});

function fakeDB(){
  const strings = new Map(), miss = new Map(), usage = new Map();
  const st = (sql, a) => ({
    async run(){
      if(/^INSERT INTO i18n_miss/.test(sql)){ const k = a[0] + '|' + a[1]; const r = miss.get(k); if(r) r.n++; else miss.set(k, { lang: a[0], h: a[1], src: a[2], n: 1, first: a[3], tries: 0 }); }
      else if(/^INSERT OR IGNORE INTO i18n_strings/.test(sql)){ const k = a[0] + '|' + a[1]; if(!strings.has(k)) strings.set(k, { lang: a[0], h: a[1], src: a[2], text: a[3], status: a[4] }); }
      else if(/^INSERT INTO i18n_strings/.test(sql)){ strings.set(a[0] + '|' + a[1], { lang: a[0], h: a[1], src: a[2], text: a[3], status: 'reviewed' }); }
      else if(/^DELETE FROM i18n_miss WHERE lang/.test(sql)) miss.delete(a[0] + '|' + a[1]);
      else if(/^UPDATE i18n_miss/.test(sql)){ const r = miss.get(a[0] + '|' + a[1]); if(r) r.tries++; }
      else if(/service_usage/.test(sql)) usage.set(a[0], (usage.get(a[0]) || 0) + a[1]);
      return {};
    },
    async first(){ if(/service_usage/.test(sql)) return usage.has(a[0]) ? { n: usage.get(a[0]) } : null; if(/FROM i18n_strings/.test(sql)) return strings.has(a[0] + '|' + a[1]) ? { x: 1 } : null; return null; },
    async all(){ if(/FROM i18n_miss/.test(sql)) return { results: [...miss.values()].filter((r) => r.tries < 3).sort((x, y) => y.n - x.n) }; if(/FROM i18n_strings/.test(sql)) return { results: [...strings.values()].filter((r) => r.lang === a[0]) }; return { results: [] }; },
  });
  return { strings, miss, usage, prepare(sql){ const o = { bind: (...a) => st(sql, a), ...st(sql, []) }; return o; }, async batch(list){ for(const s of list) await s.run(); } };
}

test('misses are queued, translated within budget by the cron, and served; founder fixes win', async () => {
  const env = { DB: fakeDB() };
  const post = (body) => handleI18n(new Request('https://x/i18n/miss', { method: 'POST', body: JSON.stringify(body) }), env, 'i18n/miss', { overLimit: async () => false });
  assert.equal((await (await post({ lang: 'pa', items: ['Plan my trip', 'Plan my trip', 'https://x.y', '₹5'] })).json()).queued, 1);
  await post({ lang: 'kfy', items: ['Plan my trip'] });
  const calls = [];
  const run = async (model, input) => { calls.push(model); return model.includes('indic') ? { translations: ['ਮੇਰੀ ਯਾਤਰਾ ਦੀ ਯੋਜਨਾ ਬਣਾਓ'] } : { response: 'म्यर यात्रा क प्लान बणाओ' }; };
  const out = await runI18nCron(env, { run, now: Date.parse('2026-11-30T06:00:00Z') });
  assert.equal(out.done, 2);
  assert.ok(calls.some((m) => m.includes('indic')) && calls.some((m) => m.includes('llama')));
  assert.ok(out.neurons > 0 && out.neurons <= 75);
  const dict = await (await handleI18n(new Request('https://x/i18n/dict?lang=pa'), env, 'i18n/dict')).json();
  assert.equal(dict.strings[keyOf('Plan my trip')], 'ਮੇਰੀ ਯਾਤਰਾ ਦੀ ਯੋਜਨਾ ਬਣਾਓ');
  const fix = await handleI18n(new Request('https://x/i18n/fix', { method: 'POST', body: JSON.stringify({ lang: 'kfy', src: 'Plan my trip', text: 'म्यर जात्रा क प्लान बणौ' }) }), env, 'i18n/fix', { requireAdmin: async () => ({ uid: 'a' }) });
  assert.equal(fix.status, 200);
  assert.equal([...env.DB.strings.values()].find((r) => r.lang === 'kfy').status, 'reviewed');
  const noAdmin = await handleI18n(new Request('https://x/i18n/fix', { method: 'POST', body: '{}' }), env, 'i18n/fix', { requireAdmin: async () => ({ error: new Response('no', { status: 403 }) }) });
  assert.equal(noAdmin.status, 403);
  const capped = await runI18nCron({ DB: env.DB, I18N_DAILY_NEURONS: '1' }, { run, now: Date.parse('2026-11-30T07:00:00Z') });
  assert.equal(capped.neurons, 0, 'budget respected');
});

test('Kumaoni shows Hindi until its own text exists, and asks for the Kumaoni text', async () => {
  const dom = new JSDOM('<!doctype html><body><h1>Plan my trip</h1><h2>Book a stay</h2></body>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' });
  const W = dom.window, posts = [];
  W.fetch = async (url, o) => {
    const u = String(url);
    if(u.includes('lang=kfy')) return { json: async () => ({ strings: { [keyOf('Book a stay')]: 'ठौर बुक करौ' } }) };
    if(u.includes('lang=hi')) return { json: async () => ({ strings: { [keyOf('Plan my trip')]: 'मेरी यात्रा प्लान करें' } }) };
    if(u.includes('/i18n/miss')) { posts.push(JSON.parse(o.body)); return { json: async () => ({}) }; }
    return { json: async () => ({ suggest: [] }) };
  };
  W.eval(readFileSync(new URL('../features/i18n/auto-translate.js', import.meta.url), 'utf8'));
  await W.RWI18n.set('kfy');
  assert.equal(W.document.querySelector('h1').textContent, 'मेरी यात्रा प्लान करें');
  assert.equal(W.document.querySelector('h2').textContent, 'ठौर बुक करौ');
  await new Promise((r) => setTimeout(r, 4300));
  assert.ok(posts.some((p) => p.lang === 'kfy' && p.items.includes('Plan my trip')));
});

test('Indian languages use IndicTrans2 in batches', async () => {
  const env = { DB: fakeDB() };
  for(const s of ['Hello', 'Book now', 'Plan my trip']) await handleI18n(new Request('https://x/i18n/miss', { method: 'POST', body: JSON.stringify({ lang: 'ml', items: [s] }) }), env, 'i18n/miss', { overLimit: async () => false });
  const calls = [];
  const run = async (model, input) => { calls.push([model, input]); return { translations: input.text.map((t) => 'ML:' + t) }; };
  const out = await runI18nCron(env, { run, now: Date.parse('2026-11-30T06:00:00Z') });
  assert.equal(out.done, 3);
  assert.equal(calls.length, 1, 'one batched call');
  assert.equal(calls[0][0], '@cf/ai4bharat/indictrans2-en-indic-1B');
  assert.equal(calls[0][1].target_language, 'mal_Mlym');
});
