import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { speakable, phraseSet, audioKey, withinBudget, monthKey } from '../worker/lib/pahari-voice-core.js';
import { handlePahariVoice } from '../worker/handlers/pahari-voice.js';

const book = JSON.parse(readFileSync(new URL('../data/lexicon/phrasebook.json', import.meta.url), 'utf8'));
const lines = JSON.parse(readFileSync(new URL('../villages/voice-lines.json', import.meta.url), 'utf8'));
const kv = () => { const m = new Map(); return { m, get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; };
const r2 = () => { const m = new Map(); return { m, get: async (k) => m.has(k) ? { body: m.get(k) } : null, put: async (k, v) => { m.set(k, v); } }; };
const say = 'मांठुमा्ंठ हिटौ।';
const req = (text, lang = 'kfy') => new Request('https://w/voice/pahari?lang=' + lang + '&text=' + encodeURIComponent(text));
const fakeFetch = (status = 200) => async (url) => {
  if(String(url).endsWith('phrasebook.json')) return new Response(JSON.stringify(book));
  if(String(url).endsWith('voice-lines.json')) return new Response(JSON.stringify(lines));
  fakeFetch.calls = (fakeFetch.calls || 0) + 1;
  return status === 200 ? new Response(JSON.stringify({ audios: [btoa('ID3fake')] })) : new Response('{}', { status });
};
const deps = (status) => ({ fetch: fakeFetch(status), overLimit: async () => false, now: () => new Date('2026-12-05') });

test('speakable drops halants the Hindi voice cannot say', () => {
  assert.equal(speakable('तुमल का्ं जा्ंण छ्?'), 'तुमल कां जांण छ?');
  assert.equal(speakable('  धन ऽ  '), 'धन');
  assert.ok(phraseSet(book, 'kfy').has(speakable(say)));
  assert.ok(book.kfy.length >= 10 && book.gbm.length >= 10);
});

test('budget, keys and months', () => {
  assert.equal(withinBudget(4990, 10, 5000), true);
  assert.equal(withinBudget(4991, 10, 5000), false);
  assert.equal(withinBudget(0, 1, 0), false);
  assert.equal(monthKey(new Date('2026-12-05')), 'sarvam-tts:2026-12');
  assert.match(audioKey('kfy', 'x', 'v'), /^voice\/pahari\/kfy\/[0-9a-f]{8}-\d+\.mp3$/);
  assert.notEqual(audioKey('kfy', 'x', 'v'), audioKey('gbm', 'x', 'v'));
});

test('no key: device fallback, nothing spent', async () => {
  const r = await handlePahariVoice(req(say), { MEDIA: r2(), AI_USAGE: kv() }, deps());
  assert.equal(r.status, 503);
  assert.equal((await r.json()).fallback, 'device');
});

test('phrase is made once, stored in R2, then served free', async () => {
  const env = { MEDIA: r2(), AI_USAGE: kv(), SARVAM_TTS_KEY: 'sk_test_123456' };
  const d = deps(); fakeFetch.calls = 0;
  const a = await handlePahariVoice(req(say), env, d);
  assert.equal(a.status, 200);
  assert.equal(a.headers.get('Content-Type'), 'audio/mpeg');
  assert.equal(env.MEDIA.m.size, 1);
  assert.equal(env.AI_USAGE.m.get('sarvam-tts:2026-12'), String(speakable(say).length));
  const b = await handlePahariVoice(req(say), env, d);
  assert.equal(b.status, 200);
  assert.equal(fakeFetch.calls, 1);
});

test('text not written by RoamWise is never sent to Sarvam', async () => {
  const env = { MEDIA: r2(), AI_USAGE: kv(), SARVAM_TTS_KEY: 'sk_test_123456', DB: { prepare: () => ({ bind: () => ({ first: async () => null }) }) } };
  const r = await handlePahariVoice(req('कुछ भी मनमाना पाठ'), env, deps());
  assert.equal((await r.json()).why, 'not_in_phrasebook');
  assert.equal(env.MEDIA.m.size, 0);
});

test('monthly cap and credits-gone stop Sarvam', async () => {
  const env = { MEDIA: r2(), AI_USAGE: kv(), SARVAM_TTS_KEY: 'sk_test_123456', SARVAM_TTS_MONTHLY_CHARS: '5' };
  assert.equal((await (await handlePahariVoice(req(say), env, deps())).json()).why, 'monthly_cap');
  const env2 = { MEDIA: r2(), AI_USAGE: kv(), SARVAM_TTS_KEY: 'sk_test_123456' };
  assert.equal((await (await handlePahariVoice(req(say), env2, deps(402))).json()).why, 'credits_paused');
  assert.equal(env2.AI_USAGE.m.get('sarvam-tts:off'), '402');
  assert.equal((await (await handlePahariVoice(req('पैलाग'), env2, deps())).json()).why, 'credits_paused');
});

test('bad input is rejected', async () => {
  assert.equal((await handlePahariVoice(req(say, 'hi'), {}, deps())).status, 400);
  assert.equal((await handlePahariVoice(req(''), {}, deps())).status, 400);
  assert.equal((await handlePahariVoice(new Request('https://w/voice/pahari', { method: 'POST' }), {}, deps())).status, 405);
});

test('Village Corner summaries of trek-base villages may be spoken, in both languages', async () => {
  assert.ok(lines.kfy.length >= 50 && lines.kfy.length === lines.gbm.length);
  assert.ok([...lines.kfy, ...lines.gbm].every((l) => l.length <= 300));
  for(const lang of ['kfy', 'gbm']){
    const env = { MEDIA: r2(), AI_USAGE: kv(), SARVAM_TTS_KEY: 'k' };
    const r = await handlePahariVoice(req(lines[lang][0], lang), env, deps());
    assert.equal(r.status, 200, lang);
    assert.equal(r.headers.get('Content-Type'), 'audio/mpeg');
  }
});
