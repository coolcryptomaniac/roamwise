/* tools/editorial-engine/draft.mjs — outline → sections → FAQs, grounded in the research pack.
   The model may only state specific facts that are in the pack (cited as [F12]); planning advice is
   RoamWise's own reasoning; any number not from the pack must be labelled illustrative. */
import { parseJson, slugify, today } from './lib.mjs';

const VOICE = 'You write for RoamWise, an Indian travel planning app from Almora, Uttarakhand. Audience: Indian and international travellers planning a real trip. Voice: clear, practical, warm, honest, British English spelling, no hype, no emojis. Never claim a visit, interview, test or measurement happened. Never invent prices, timings, phone numbers, dates, distances or rules: state a specific fact ONLY if it appears in the FACTS list, and cite it immediately as [F<number>]. Planning advice and reasoning in your own words needs no citation. If you give a worked example with numbers that are not in FACTS, put the word "Illustrative" at the start of that paragraph. Do not copy sentences from FACTS; paraphrase. Tell readers to confirm time-sensitive details with the official source.';

const factList = (facts) => facts.map((f) => f.id + ': ' + f.text).join('\n');

export async function outline(client, cfg, pack) {
  const t = pack.topic;
  const raw = await client.complete({ model: cfg.model, json: true, maxTokens: 2200, system: VOICE,
    user: `Plan an in-depth, genuinely useful article.\nTOPIC: ${t.title}\nSECTION: ${t.section}\nTARGET LENGTH: about ${cfg.words.target} words, only as long as the topic truly needs.\n\nFACTS:\n${factList(pack.facts)}\n\nReturn JSON: {"title": "<60–70 chars, specific>", "description": "<140–155 chars>", "tags": ["2–4 short tags"], "intro_goal": "...", "sections": [{"h2": "...", "goal": "what the reader can decide or do after this section", "facts": ["F3","F9"]}], "faqs": [{"q": "...", "a": "<2–3 sentences, cite facts as [F#] when used>"}], "photoQueries": ["3 specific Wikimedia Commons search phrases for real photos of the place/subject"], "photoAlts": ["3 short alt texts"]}. Use 7–11 sections; include one section titled "Worked example" (labelled illustrative if numbers are not from FACTS) and a final section about limits and what to check before going.` });
  const o = parseJson(raw);
  if (!o || !Array.isArray(o.sections) || o.sections.length < 5) throw new Error('bad_outline');
  return o;
}

export async function section(client, cfg, pack, o, s, words) {
  return client.complete({ model: cfg.model, maxTokens: 2400, system: VOICE,
    user: `Article: ${o.title}\nWrite ONLY the body of the section "${s.h2}" (do not repeat the heading). Goal: ${s.goal}\nLength: about ${words} words. HTML only: <p>, <ul>/<ol>/<li>, <table> with <thead>, <h3>, <strong>. No links, no images, no scripts.\nCite facts as [F#] right after the claim.\n\nFACTS:\n${factList(pack.facts)}` });
}

export async function intro(client, cfg, pack, o) {
  return client.complete({ model: cfg.model, maxTokens: 700, system: VOICE,
    user: `Write a 90–140 word opening for the article "${o.title}" (${o.intro_goal || ''}). Say plainly what the reader will be able to decide, and what the article does not do. HTML <p> only. Cite facts as [F#] if you use any.\n\nFACTS:\n${factList(pack.facts.slice(0, 40))}` });
}

const clean = (h) => String(h || '').replace(/```html|```/g, '').replace(/<\/?(html|body|head|h1|h2|script|style|iframe|img|a)[^>]*>/gi, '').trim();

/* [F12] → a numbered superscript linking to that fact's source; unknown ids are left for the review gate to catch. */
export function citeFacts(html, pack) {
  const byId = Object.fromEntries(pack.facts.map((f) => [f.id, f]));
  const srcIndex = (url) => pack.sources.findIndex((s) => s.url === url) + 1;
  return html.replace(/\[(F\d+)\]/g, (m, id) => { const f = byId[id]; if (!f) return m; const n = srcIndex(f.url); return n ? `<sup class="cite"><a href="${f.url}" rel="noopener noreferrer" title="${f.origin}">[${n}]</a></sup>` : m; });
}

export async function draftArticle(client, cfg, pack) {
  const o = await outline(client, cfg, pack);
  const per = Math.max(250, Math.round((cfg.words.target - 150) / o.sections.length));
  const parts = [clean(await intro(client, cfg, pack, o))];
  for (const s of o.sections) {
    const id = slugify(s.h2).slice(0, 40) || 'section';
    parts.push(`<h2 id="${id}">${String(s.h2).replace(/[<>]/g, '')}</h2>` + clean(await section(client, cfg, pack, o, s, per)));
  }
  const t = pack.topic, body = '<p class="note"><strong>How this was made:</strong> researched from the sources listed at the end, drafted with AI assistance, and checked by RoamWise before publishing. Confirm time-sensitive details with the official source.</p>\n' + citeFacts(parts.join('\n'), pack);
  return {
    slug: t.slug || slugify(o.title), section: t.section || 'blog', title: o.title, description: String(o.description || '').slice(0, 160),
    published: today(), updated: today(), tags: (o.tags || [t.tag || 'Planning']).slice(0, 4), body,
    sources: pack.sources, faqs: (o.faqs || []).slice(0, 7).map((f) => ({ q: String(f.q), a: citeFacts(String(f.a), pack).replace(/<[^>]+>/g, '') })),
    photoQueries: (o.photoQueries || []).slice(0, 3), photoAlts: (o.photoAlts || []).slice(0, 3),
    engine: { model: cfg.model, drafted: today(), research: pack.sources.map((s) => s.url), reviewed: false },
  };
}
