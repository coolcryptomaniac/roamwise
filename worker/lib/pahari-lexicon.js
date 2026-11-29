/* worker/lib/pahari-lexicon.js — examples and glossary for Kumaoni and Garhwali translations (pure).
   Data: data/lexicon/kumaoni.json (Hindi->Kumaoni pairs, CC BY 4.0) and data/lexicon/garhwali.json
   (Garhwali words with Hindi/English meanings, MIT). No model knows these languages well, so the Worker
   first gets the Hindi, then asks the model to rewrite it in Kumaoni/Garhwali, shown real examples whose
   words overlap the sentence (retrieval, like a small dictionary lookup). */
const STOP = new Set(['है', 'हैं', 'का', 'की', 'के', 'को', 'में', 'से', 'और', 'पर', 'यह', 'वह', 'एक', 'भी', 'नहीं', 'तो', 'ही', 'कि', 'ना', 'the', 'a', 'an', 'of', 'to', 'and', 'in', 'on', 'for', 'is', 'are', 'your', 'you', 'with']);
export function tokens(s){ return String(s || '').toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).filter((t) => t && t.length > 1 && !STOP.has(t)); }

/* rows: [{a: matchText (Hindi[/English]), out: 'हिन्दी → कुमाऊँनी' line}] -> {rows, inv} */
export function buildIndex(rows){
  const inv = new Map();
  rows.forEach((r, i) => { for(const t of new Set(tokens(r.a))) { if(!inv.has(t)) inv.set(t, []); inv.get(t).push(i); } });
  return { rows, inv };
}
export function fromKumaoni(json){
  return buildIndex(((json && json.pairs) || []).filter((p) => p[0] && p[1]).map((p) => ({ a: p[0], out: p[0] + ' → ' + p[1], len: p[0].length })));
}
export function fromGarhwali(json){
  return buildIndex(((json && json.entries) || []).filter((e) => e[0]).map((e) => ({ a: [e[1], e[2]].join(' '), out: (e[1] || e[2]) + ' (' + e[2] + ') → ' + e[0], len: String(e[1] || '').length })));
}
/* Up to n examples sharing the most words with the Hindi (and English) text; short ones first on ties. */
export function retrieve(index, ...texts){
  if(!index) return [];
  const n = 10, score = new Map();
  for(const t of new Set(texts.flatMap(tokens))) for(const i of index.inv.get(t) || []) score.set(i, (score.get(i) || 0) + 1);
  return [...score.entries()].sort((x, y) => y[1] - x[1] || index.rows[x[0]].len - index.rows[y[0]].len).slice(0, n).map(([i]) => index.rows[i].out);
}
