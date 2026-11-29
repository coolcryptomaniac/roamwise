/* worker/lib/i18n-core.js — shared rules for multilingual RoamWise (pure; the browser copy is
   features/i18n/auto-translate.js, which must hash exactly the same way: tests/i18n.test.mjs checks).

   engine 'indic': AI4Bharat IndicTrans2 on Workers AI (built for Indian languages; batched; ~1-2 neurons a string).
   engine 'm2m': Meta m2m100 on Workers AI for foreign languages (same price).
   engine 'llm': Llama 3.3 70B on Workers AI for Kumaoni and Garhwali, which no translation model knows yet;
   until a string has its Kumaoni/Garhwali text the browser shows the Hindi one (fallback: 'hi').
   Kumaoni and Garhwali are marked beta: AI drafts, which the founder can correct (/i18n/fix); a correction
   is 'reviewed' and never overwritten. */
export const LANGS = Object.freeze([
  { code: 'en', native: 'English', label: 'English' },
  { code: 'hi', native: 'हिन्दी', label: 'Hindi', engine: 'indic', indic: 'hin_Deva' },
  { code: 'kfy', native: 'कुमाऊँनी', label: 'Kumaoni (beta)', engine: 'llm', name: 'Kumaoni (the language of Kumaon, Uttarakhand, written in Devanagari)', beta: true, fallback: 'hi' },
  { code: 'gbm', native: 'गढ़वळि', label: 'Garhwali (beta)', engine: 'llm', name: 'Garhwali (the language of Garhwal, Uttarakhand, written in Devanagari)', beta: true, fallback: 'hi' },
  { code: 'pa', native: 'ਪੰਜਾਬੀ', label: 'Punjabi', engine: 'indic', indic: 'pan_Guru' },
  { code: 'bn', native: 'বাংলা', label: 'Bengali', engine: 'indic', indic: 'ben_Beng' },
  { code: 'mr', native: 'मराठी', label: 'Marathi', engine: 'indic', indic: 'mar_Deva' },
  { code: 'gu', native: 'ગુજરાતી', label: 'Gujarati', engine: 'indic', indic: 'guj_Gujr' },
  { code: 'ta', native: 'தமிழ்', label: 'Tamil', engine: 'indic', indic: 'tam_Taml' },
  { code: 'te', native: 'తెలుగు', label: 'Telugu', engine: 'indic', indic: 'tel_Telu' },
  { code: 'kn', native: 'ಕನ್ನಡ', label: 'Kannada', engine: 'indic', indic: 'kan_Knda' },
  { code: 'ml', native: 'മലയാളം', label: 'Malayalam', engine: 'indic', indic: 'mal_Mlym' },
  { code: 'or', native: 'ଓଡ଼ିଆ', label: 'Odia', engine: 'indic', indic: 'ory_Orya' },
  { code: 'ne', native: 'नेपाली', label: 'Nepali', engine: 'indic', indic: 'npi_Deva' },
  { code: 'fr', native: 'Français', label: 'French', engine: 'm2m', m2m: 'fr' },
  { code: 'de', native: 'Deutsch', label: 'German', engine: 'm2m', m2m: 'de' },
  { code: 'es', native: 'Español', label: 'Spanish', engine: 'm2m', m2m: 'es' },
  { code: 'it', native: 'Italiano', label: 'Italian', engine: 'm2m', m2m: 'it' },
  { code: 'pt', native: 'Português', label: 'Portuguese', engine: 'm2m', m2m: 'pt' },
  { code: 'ru', native: 'Русский', label: 'Russian', engine: 'm2m', m2m: 'ru' },
  { code: 'ja', native: '日本語', label: 'Japanese', engine: 'm2m', m2m: 'ja' },
  { code: 'ko', native: '한국어', label: 'Korean', engine: 'm2m', m2m: 'ko' },
  { code: 'zh', native: '中文', label: 'Chinese', engine: 'm2m', m2m: 'zh' },
]);
export const LANG = Object.freeze(Object.fromEntries(LANGS.map((l) => [l.code, l])));

/* Normalised source text and its key: FNV-1a 32-bit hex + '-' + length (the browser does the same). */
export function norm(s){ return String(s == null ? '' : s).replace(/\s+/g, ' ').trim(); }
export function keyOf(s){
  const t = norm(s); let h = 0x811c9dc5;
  for(let i = 0; i < t.length; i++){ h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, '0') + '-' + t.length;
}

/* Worth translating: has Latin letters, not a URL/email/code-looking token, sensible length. */
export function translatable(s){
  const t = norm(s);
  if(t.length < 2 || t.length > 300) return false;
  if(!/[A-Za-z]{2}/.test(t)) return false;
  if(/^(https?:\/\/|www\.)\S+$/i.test(t) || /^[\w.+-]+@[\w-]+\.[\w.]+$/.test(t)) return false;
  if(/^[A-Z0-9_\-:./#]+$/.test(t) && !/\s/.test(t) && t.length > 3 && /\d|_/.test(t)) return false;
  return true;
}

/* Safety on AI output: same numbers kept, no runaway length, no prompt chatter. */
export function acceptTranslation(src, out){
  const o = norm(String(out || '').replace(/^["'«“]+|["'»”]+$/g, ''));
  if(!o || o.length > Math.max(40, src.length * 4)) return '';
  const nums = (src.match(/\d+(?:[.,]\d+)*/g) || []);
  for(const n of nums) if(!o.includes(n) && !o.includes(n.replace(/,/g, ''))) return '';
  if(/translation|translate|here is|सुविधा अनुवाद/i.test(o) && !/translat/i.test(src)) return '';
  return o.slice(0, 600);
}

const KEEP = ['RoamWise', 'Ailon Tusk', 'Tusk', 'KumAIonyX', 'Kumaon', 'Garhwal', 'Uttarakhand', 'Almora', 'UPI', 'Pro', 'Elite', 'Plus'];
export function llmPrompt(lang, src, ctx = {}){
  const ex = (ctx.examples || []).length ? '\nReal examples from a ' + lang.label.replace(/ \(beta\)/, '') + ' dictionary (use these words and endings where they fit):\n' + ctx.examples.join('\n') : '';
  const grammar = lang.code === 'kfy' ? '\nKumaoni grammar: postpositions le (by), kani/kai (to), bati/hai (from), ko/ka/ki (of), ma (in); "is/are" = chha/chhan, "am" = chhu; nouns ending -o in Hindi -a (chelo, son); polite imperative ends -o/-la.'
    : lang.code === 'gbm' ? '\nGarhwali grammar: postpositions le/na (by, agent), tain/thain (to), bati/bitin (from), ku/ki/ka (of), ma (in); "is/are" = chha/chhan, "am" = chhaun; masculine nouns end -u/-o.' : '';
  return [
    { role: 'system', content: 'You translate short user-interface text for an Indian travel app into ' + lang.name + '. Use natural, everyday words a local person would say, the purest native vocabulary rather than Hindi where the language differs. Keep these names unchanged: ' + KEEP.join(', ') + '. Keep numbers, ₹ amounts and emoji exactly. Write in Devanagari. Reply with the translation only, no quotes, no notes.' + grammar + ex },
    { role: 'user', content: ctx.hindi ? 'English: ' + src + '\nHindi: ' + ctx.hindi + '\nNow write it in ' + lang.label.replace(/ \(beta\)/, '') + ':' : src },
  ];
}

/* Suggested languages for a visitor, from Cloudflare's request.cf (country, region code, city). */
const KUMAON = /almora|nainital|haldwani|kathgodam|pithoragarh|bageshwar|champawat|rudrapur|kashipur|ranikhet|munsiyari|lohaghat|bhimtal|kausani|mukteshwar|udham singh nagar|khatima|sitarganj|jaspur/i;
const STATE = { PB: 'pa', CH: 'pa', KL: 'ml', TN: 'ta', PY: 'ta', KA: 'kn', AP: 'te', TG: 'te', TS: 'te', WB: 'bn', TR: 'bn', MH: 'mr', GA: 'mr', GJ: 'gu', OR: 'or', OD: 'or', SK: 'ne' };
const COUNTRY = { FR: 'fr', BE: 'fr', CH: 'de', DE: 'de', AT: 'de', ES: 'es', MX: 'es', AR: 'es', CO: 'es', CL: 'es', PE: 'es', IT: 'it', PT: 'pt', BR: 'pt', RU: 'ru', JP: 'ja', KR: 'ko', CN: 'zh', TW: 'zh', HK: 'zh', SG: 'zh', NP: 'ne', BD: 'bn' };
export function suggestFor(cf = {}){
  const c = String(cf.country || '').toUpperCase(), r = String(cf.regionCode || '').toUpperCase(), city = String(cf.city || '');
  if(c === 'IN'){
    if(r === 'UT' || r === 'UK') return [KUMAON.test(city) ? 'kfy' : 'gbm', 'hi', 'en'];
    if(STATE[r]) return [STATE[r], 'hi', 'en'];
    return ['hi', 'en'];
  }
  if(COUNTRY[c]) return [COUNTRY[c], 'en'];
  return ['en'];
}
