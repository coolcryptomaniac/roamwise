/* tools/editorial-engine/research.mjs — a research pack for one topic, from free open sources.
   Wikipedia (facts, history, geography) and Wikivoyage (practical travel info), both CC BY-SA,
   used only as RESEARCH: the draft must be written in RoamWise's own words (the review gate
   rejects any 12-word passage copied from this pack). Every fact keeps its source URL so the
   article can cite it, and the sources list records what each link supports and when it was checked.
   Optional `officialLinks` on a topic add primary sources (operators, governments). */
import { getJson, strip, today } from './lib.mjs';

const WP = 'https://en.wikipedia.org/w/api.php', WV = 'https://en.wikivoyage.org/w/api.php';

async function searchTitles(api, q, n = 3) {
  const d = await getJson(api + '?' + new URLSearchParams({ action: 'query', list: 'search', srsearch: q, srlimit: String(n), format: 'json', origin: '*' }));
  return ((d && d.query && d.query.search) || []).map((x) => x.title);
}
async function extract(api, title, chars = 9000) {
  const d = await getJson(api + '?' + new URLSearchParams({ action: 'query', prop: 'extracts|info', inprop: 'url', explaintext: '1', exchars: String(chars), titles: title, format: 'json', origin: '*', redirects: '1' }));
  const p = d && d.query && d.query.pages && Object.values(d.query.pages)[0];
  return p && p.extract ? { title: p.title, url: p.fullurl, text: p.extract } : null;
}

/* Split long extracts into short numbered facts the model can cite as [F12]. */
function toFacts(doc, origin, start) {
  return doc.text.split(/\n+/).map((s) => s.trim()).filter((s) => s.length > 60 && !/^=+/.test(s))
    .flatMap((para) => para.match(/[^.!?]+[.!?]+/g) || [para]).map((s) => s.trim()).filter((s) => s.length > 40 && s.length < 400)
    .slice(0, 60).map((text, i) => ({ id: 'F' + (start + i), text, url: doc.url, origin }));
}

export async function researchPack(topic) {
  const q = topic.research || topic.title;
  const [wpT, wvT] = await Promise.all([searchTitles(WP, q, 2), searchTitles(WV, q, 2)]);
  const docs = [];
  for (const t of wvT) { const d = await extract(WV, t); if (d) docs.push({ ...d, origin: 'Wikivoyage' }); }
  for (const t of wpT) { const d = await extract(WP, t); if (d) docs.push({ ...d, origin: 'Wikipedia' }); }
  let facts = [];
  docs.forEach((d) => { facts = facts.concat(toFacts(d, d.origin, facts.length + 1)); });
  const sources = docs.map((d) => ({ title: d.origin + ': ' + d.title, url: d.url, supports: 'Background facts cited in the article (' + d.origin + ', CC BY-SA; summarised in our own words).', checked: today() }));
  for (const l of topic.officialLinks || []) sources.push({ title: l.title, url: l.url, supports: l.supports || 'Official rules or operator information referenced in the article.', checked: today() });
  return { topic, facts: facts.slice(0, 120), sources, rawText: docs.map((d) => d.text).join('\n'), checked: today() };
}
export { strip };
