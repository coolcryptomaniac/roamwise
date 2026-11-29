/* worker/lib/pahari-voice-core.js — pure helpers for the Kumaoni/Garhwali voice (no I/O).
   No speech model knows Kumaoni or Garhwali yet, so the voice reads their Devanagari with a Hindi voice
   (Sarvam Bulbul, hi-IN). The source corpus marks short or dropped vowels with a halant after a vowel sign
   (जा्ंण, छ्); a Hindi voice would stumble on those, so speakable() removes the ones it cannot say. */
export const VOICE_LANGS = Object.freeze({ kfy: 'Kumaoni', gbm: 'Garhwali' });
export const MAX_CHARS = 300;            // one phrase or one app string, never a long text

/* Text as the Hindi voice should read it. */
export function speakable(s){
  return String(s || '')
    .normalize('NFC')
    .replace(/([ा-ौंँ])्/g, '$1')   // vowel sign or anusvara + halant: drop the halant
    .replace(/्(?=[\s।?!,.।]|$)/g, '')               // word-final halant (छ्): read as छ
    .replace(/ऽ/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/* Phrasebook lines a voice may speak, per language. */
export function phraseSet(book, lang){
  return new Set(((book && book[lang]) || []).map((p) => speakable(p && p.say)).filter(Boolean));
}

/* FNV-1a over the spoken text: the R2 file name, so each phrase is paid for once and then served free. */
export function audioKey(lang, text, voice){
  let h = 0x811c9dc5;
  const s = lang + '|' + voice + '|' + text;
  for(let i = 0; i < s.length; i++){ h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return 'voice/pahari/' + lang + '/' + h.toString(16).padStart(8, '0') + '-' + s.length + '.mp3';
}

export function monthKey(d = new Date()){ return 'sarvam-tts:' + d.toISOString().slice(0, 7); }

/* Can this many characters still be spent this month? cap = SARVAM_TTS_MONTHLY_CHARS. */
export function withinBudget(used, chars, cap){
  const limit = Math.max(0, Number(cap) || 0);
  return limit > 0 && (Number(used) || 0) + chars <= limit;
}
