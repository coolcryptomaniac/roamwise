import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = (path) => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const contestIds = ['referral-race', 'best-itinerary', 'village-story', 'creator-reel'];
const origin = 'https://roamwise.co.in';

function spotlightTag() {
  const host = {};
  const context = {
    window: { matchMedia: () => ({ matches: true }) },
    document: { getElementById: () => host, body: { dataset: {} }, addEventListener() {} },
    navigator: { language: 'en-IN' },
    fetch: () => new Promise(() => {}), setTimeout, clearTimeout, console,
  };
  context.window.document = context.document;
  vm.runInNewContext(read('js/ui/rw-spotlight.js'), context);
  return context.window.RWSpotlight.tag;
}

test('all four homepage contest links preserve tracking and the destination card', () => {
  const tag = spotlightTag();
  const promos = JSON.parse(read('data/promos.json')).items;
  for (const id of contestIds) {
    const promo = promos.find((p) => p.id === 'contest-' + id);
    assert.ok(promo, id);
    const url = new URL(tag(promo.href, promo.id), origin);
    assert.equal(url.pathname, '/contests/');
    assert.equal(url.hash, '#' + id);
    assert.equal(url.searchParams.get('utm_source'), 'spotlight');
    assert.equal(url.searchParams.get('utm_medium'), 'banner');
    assert.equal(url.searchParams.get('utm_content'), promo.id);
  }

  const queried = new URL(tag('/contests/?view=all#referral-race', 'x'), origin);
  assert.equal(queried.searchParams.get('view'), 'all');
  assert.equal(queried.searchParams.get('utm_content'), 'x');
  assert.equal(queried.hash, '#referral-race');
  assert.equal(tag('/shop/', 'x'), '/shop/?utm_source=spotlight&utm_medium=banner&utm_content=x');
  assert.equal(tag('https://example.com/#other', 'x'), 'https://example.com/#other');
});

async function openedCards(hash) {
  const scrolled = [];
  const nodes = { list: {}, ends: {}, meMsg: {} };
  const contests = contestIds.map((id) => ({ id, kind: 'referral', prizes: [] }));
  const get = (id) => nodes[id] || (nodes.list.innerHTML?.includes('id="' + id + '"')
    ? { scrollIntoView: () => scrolled.push(id) } : null);
  const context = {
    window: {},
    document: { getElementById: get, querySelectorAll: () => [] },
    location: { hash },
    fetch: async () => ({ json: async () => ({ enabled: true, contests }) }),
  };
  vm.runInNewContext(read('contests/contests.js'), context);
  await new Promise(setImmediate);
  assert.match(nodes.list.innerHTML, /id="referral-race"/);
  return scrolled;
}

test('contest page opens the right card for both clean and already-shared links', async () => {
  for (const id of contestIds) {
    assert.deepEqual(await openedCards('#' + id), [id]);
    assert.deepEqual(await openedCards('#' + id + '?utm_source=spotlight&utm_medium=banner&utm_content=contest-' + id), [id]);
  }
  assert.deepEqual(await openedCards('#not-a-contest'), []);
  assert.deepEqual(await openedCards('#referral-race<script>'), []);
  assert.deepEqual(await openedCards('#'), []);
});
