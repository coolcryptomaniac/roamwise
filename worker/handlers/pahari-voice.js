/* worker/handlers/pahari-voice.js — Kumaoni and Garhwali read aloud.

   GET /voice/pahari?lang=kfy|gbm&text=...   -> audio/mpeg, or JSON {fallback:'device'} (status 503)

   - Speaks only text RoamWise wrote: a line of data/lexicon/phrasebook.json, a Village Corner summary in
     villages/voice-lines.json (trek-base and well-known villages only), or a translated app string in i18n_strings. Anything else gets the device-voice fallback, so the key cannot be used as a free TTS.
   - Each phrase is made once with Sarvam Bulbul v3 (Hindi voice, hi-IN) and kept in R2 (MEDIA) forever;
     every later play is a free R2 read with a long edge cache.
   - Key: the SARVAM_TTS_KEY secret, separate from SARVAM_API_KEY so that turning the voice on never turns on
     Sarvam chat. Without it, or when PAHARI_VOICE_ENABLED = "false", the browser's own Hindi voice speaks.
   - Free tier only: Sarvam gives Rs 100 of credits once (Bulbul v3: Rs 3 per 1,000 characters, about 33,000
     characters). SARVAM_TTS_MONTHLY_CHARS (default 5000, about 15%) caps new audio a month. A 402 (credits
     gone) or 401/403 switches Sarvam off for 30 days; RoamWise never adds credits. */
import { json, CORS } from '../lib/http.js';
import { overLimit, clientIp } from '../lib/rate-limit.js';
import { VOICE_LANGS, MAX_CHARS, speakable, phraseSet, audioKey, monthKey, withinBudget } from '../lib/pahari-voice-core.js';

const SITE = 'https://www.roamwise.co.in';
const VOICE = 'bulbul:v3/shubh';
let BOOK = null, LINES = null;

const fallback = (why) => new Response(JSON.stringify({ fallback: 'device', voice: 'hi-IN', why }),
  { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS } });
const mp3 = (body) => new Response(body, { headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=2592000, immutable', ...CORS } });

async function phrasebook(fetcher){
  if(BOOK) return BOOK;
  try{
    const r = await (fetcher || fetch)(SITE + '/data/lexicon/phrasebook.json', { cf: { cacheTtl: 3600, cacheEverything: true } });
    BOOK = r.ok ? await r.json() : {};
  }catch(e){ BOOK = {}; }
  return BOOK;
}

async function villageLines(fetcher){
  if(LINES) return LINES;
  try{
    const r = await (fetcher || fetch)(SITE + '/villages/voice-lines.json', { cf: { cacheTtl: 3600, cacheEverything: true } });
    const d = r.ok ? await r.json() : {};
    LINES = {};
    for(const lang of Object.keys(VOICE_LANGS)) LINES[lang] = (Array.isArray(d[lang]) ? d[lang] : []).map((say) => ({ say }));
  }catch(e){ LINES = {}; }
  return LINES;
}

async function allowed(env, lang, raw, spoken, fetcher){
  if(phraseSet(await phrasebook(fetcher), lang).has(spoken)) return true;
  if(phraseSet(await villageLines(fetcher), lang).has(spoken)) return true;
  if(!env.DB) return false;
  try{
    const row = await env.DB.prepare('SELECT 1 AS ok FROM i18n_strings WHERE lang = ? AND text = ? LIMIT 1').bind(lang, raw).first();
    return !!(row && row.ok);
  }catch(e){ return false; }
}

async function sarvam(env, text, fetcher){
  const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 13000);
  try{
    const r = await (fetcher || fetch)('https://api.sarvam.ai/text-to-speech', {
      method: 'POST', signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', 'api-subscription-key': env.SARVAM_TTS_KEY },
      body: JSON.stringify({ text, language_code: 'hi-IN', model: 'bulbul:v3', speaker: 'shubh', pace: 0.9, output_audio_codec: 'mp3' }),
    });
    if(!r.ok) return { status: r.status };
    const d = await r.json();
    const b64 = (d && d.audios || []).join('');
    if(!b64 || b64.length > 3500000 || !/^[A-Za-z0-9+/=]+$/.test(b64)) return { status: 502 };
    const bin = atob(b64), bytes = new Uint8Array(bin.length);
    for(let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { status: 200, bytes };
  }catch(e){ return { status: 503 }; }
  finally{ clearTimeout(timer); }
}

export async function handlePahariVoice(request, env, deps = {}){
  if(request.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if(request.method !== 'GET') return json({ error: 'GET only' }, 405);
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang') || '';
  const raw = String(url.searchParams.get('text') || '').trim();
  if(!VOICE_LANGS[lang]) return json({ error: 'lang must be kfy or gbm' }, 400);
  const spoken = speakable(raw);
  if(!spoken || spoken.length > MAX_CHARS) return json({ error: 'text must be 1-' + MAX_CHARS + ' characters' }, 400);
  if(String(env.PAHARI_VOICE_ENABLED || 'true') === 'false') return fallback('off');

  const key = audioKey(lang, spoken, VOICE);
  if(env.MEDIA){
    try{ const hit = await env.MEDIA.get(key); if(hit) return mp3(hit.body); }catch(e){ /* fall through */ }
  }
  if(!env.SARVAM_TTS_KEY || !env.MEDIA || !env.AI_USAGE) return fallback('not_configured');
  if(!(await allowed(env, lang, raw, spoken, deps.fetch))) return fallback('not_in_phrasebook');
  if(await (deps.overLimit || overLimit)('pahari-voice', clientIp(request), 20, 3600)) return fallback('rate_limited');
  if(await env.AI_USAGE.get('sarvam-tts:off')) return fallback('credits_paused');
  const mk = monthKey(deps.now ? deps.now() : new Date());
  const used = parseInt(await env.AI_USAGE.get(mk) || '0', 10) || 0;
  if(!withinBudget(used, spoken.length, env.SARVAM_TTS_MONTHLY_CHARS || 5000)) return fallback('monthly_cap');
  await env.AI_USAGE.put(mk, String(used + spoken.length), { expirationTtl: 3456000 });

  const out = await sarvam(env, spoken, deps.fetch);
  if(out.status === 402 || out.status === 401 || out.status === 403){
    await env.AI_USAGE.put('sarvam-tts:off', String(out.status), { expirationTtl: 2592000 });
    return fallback('credits_paused');
  }
  if(out.status !== 200) return fallback('provider_unavailable');
  await env.MEDIA.put(key, out.bytes, { httpMetadata: { contentType: 'audio/mpeg' }, customMetadata: { lang, voice: VOICE } });
  return mp3(out.bytes);
}

/* For /voice/pahari/status (founder): how much of this month's cap is used. */
export async function pahariVoiceStatus(env, now = new Date()){
  const used = env.AI_USAGE ? parseInt(await env.AI_USAGE.get(monthKey(now)) || '0', 10) || 0 : 0;
  const paused = env.AI_USAGE ? !!(await env.AI_USAGE.get('sarvam-tts:off')) : false;
  return { sarvam: !!env.SARVAM_TTS_KEY, used, cap: Number(env.SARVAM_TTS_MONTHLY_CHARS || 5000), paused };
}
