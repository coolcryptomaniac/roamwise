import test from 'node:test';
import assert from 'node:assert/strict';
import { buildQueue } from '../tools/editorial-engine/run.mjs';
import { mechanicalGates } from '../tools/editorial-engine/review.mjs';
import { draftArticle, citeFacts } from '../tools/editorial-engine/draft.mjs';
import { ngrams, words } from '../tools/editorial-engine/lib.mjs';

const cfg = { model: 'm', words: { min: 400, target: 800, max: 5000 }, minSources: 2 };
const pack = {
  topic: { slug: 'test-topic', section: 'blog', title: 'Planning a quiet Binsar weekend', tag: 'Uttarakhand' },
  facts: Array.from({ length: 20 }, (_, i) => ({ id: 'F' + (i + 1), text: 'Binsar fact number ' + (i + 1) + ' about the sanctuary forest and the view of the high peaks.', url: i < 10 ? 'https://en.wikivoyage.org/wiki/Binsar' : 'https://en.wikipedia.org/wiki/Binsar', origin: i < 10 ? 'Wikivoyage' : 'Wikipedia' })),
  sources: [{ title: 'Wikivoyage: Binsar', url: 'https://en.wikivoyage.org/wiki/Binsar', supports: 'x', checked: '2026-11-29' }, { title: 'Wikipedia: Binsar', url: 'https://en.wikipedia.org/wiki/Binsar', supports: 'x', checked: '2026-11-29' }],
  rawText: 'The sanctuary is known for its oak and rhododendron forests and a long view of the Himalayan peaks on clear mornings in winter.',
};

test('topic queue skips anything already covered and adds one guide per licensed destination', () => {
  const existing = [{ slug: 'binsar-india', title: 'Binsar from Almora: plan for the forest, not a guaranteed mountain view', body: '' }];
  const q = buildQueue(existing, { topics: [{ slug: 'x', title: 'Binsar from Almora: plan for the forest view', status: 'queued' }, { slug: 'y', title: 'Train vs bus in India', status: 'queued' }, { slug: 'z', title: 'Old', status: 'drafted' }] },
    { assets: { a: { name: 'Munsiyari', region: 'Uttarakhand' }, b: { name: 'Binsar', region: 'Uttarakhand' } } });
  const slugs = q.map((t) => t.slug);
  assert.ok(slugs.includes('y') && slugs.includes('munsiyari-travel-guide'));
  assert.ok(!slugs.includes('x'), 'near-duplicate title skipped');
  assert.ok(!slugs.includes('z'), 'already drafted skipped');
});

test('citations become numbered source links; unknown fact ids are left for the gate', () => {
  const html = citeFacts('<p>Forest [F2] and peaks [F15] and [F99].</p>', pack);
  assert.match(html, /<sup class="cite"><a href="https:\/\/en\.wikivoyage\.org\/wiki\/Binsar"[^>]*>\[1\]<\/a><\/sup>/);
  assert.match(html, /\[2\]/); assert.match(html, /\[F99\]/);
});

const para = (i) => `<p>Plan the forest walk early on day ${i} so the light is soft and the trail is quiet; carry water, a warm layer and a printed map because signal fades under the canopy [F${(i % 20) + 1}].</p>`;
test('quality gates: length, citations, copying, unsourced figures, banned wording, unsafe markup', () => {
  const good = { slug: 's', title: 'A useful title for testing gates', description: 'A description that is long enough to pass the minimum length check for the editorial quality gates here.', sources: pack.sources, body: citeFacts(Array.from({ length: 14 }, (_, i) => para(i)).join(''), pack) };
  assert.deepEqual(mechanicalGates(good, pack, cfg, []), []);
  const bad = { ...good, body: good.body + '<p>The sanctuary is known for its oak and rhododendron forests and a long view of the Himalayan peaks on clear mornings.</p><p>Rooms cost ₹2,500 a night.</p><p>We visited in May.</p><script>x</script>' };
  const e = mechanicalGates(bad, pack, cfg, []).join(' | ');
  for (const s of ['copied', 'unsourced figure', 'banned', 'unsafe']) assert.match(e, new RegExp(s));
  assert.match(mechanicalGates({ ...good, body: '<p>Short.</p>' }, pack, cfg, []).join(' '), /too short/);
  assert.match(mechanicalGates(good, pack, cfg, [{ slug: 'other', body: good.body }]).join(' '), /duplicates text in other/);
  assert.equal(mechanicalGates({ ...good, body: good.body + '<p>Illustrative: a ₹2,500 room for two nights is ₹5,000.</p>' }, pack, cfg, []).length, 0);
});

test('draftArticle assembles outline, intro, sections and FAQs from a (fake) model', async () => {
  const calls = [];
  const client = { calls: 0, async complete({ user, json }) {
    calls.push(user);
    if (json) return JSON.stringify({ title: 'A quiet Binsar weekend, planned properly', description: 'How to plan two calm nights in Binsar: where to stay, when the peaks show, how to get there and what to check before you go.', tags: ['Uttarakhand', 'Forests'], sections: Array.from({ length: 6 }, (_, i) => ({ h2: 'Section ' + (i + 1), goal: 'g', facts: ['F1'] })), faqs: [{ q: 'Is Binsar open all year?', a: 'Check the sanctuary rules [F3].' }], photoQueries: ['Binsar forest'], photoAlts: ['Binsar forest'] });
    return para(calls.length) + para(calls.length + 1);
  } };
  const a = await draftArticle(client, cfg, pack);
  assert.equal(a.slug, 'test-topic'); assert.equal(a.section, 'blog');
  assert.equal((a.body.match(/<h2 id=/g) || []).length, 6);
  assert.match(a.body, /How this was made/);
  assert.match(a.body, /class="cite"/);
  assert.ok(!/\[F\d+\]/.test(a.body));
  assert.equal(a.faqs[0].a.includes('[F3]'), false);
  assert.equal(a.engine.reviewed, false);
  assert.ok(words(a.body) > 300 && ngrams(a.body).size > 50);
});
