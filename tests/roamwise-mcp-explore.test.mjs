import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleRoamwiseMcp} from '../worker/handlers/roamwise-discovery.js';
import {parsePresetDays} from '../worker/lib/roamwise-mcp-explore.js';
import {ROAMWISE_CARDS_HTML} from '../worker/lib/roamwise-mcp-ui.js';

// Serve the site's own files to the tools, as roamwise.co.in does in production.
const siteFetch = async (url) => {
  const path = new URL(url).pathname.replace(/^\//, '');
  try { return new Response(readFileSync(path, 'utf8'), {status: 200}); } catch { return new Response('nf', {status: 404}); }
};
const call = async (name, args) => (await (await handleRoamwiseMcp(new Request('https://x/mcp', {method: 'POST', headers: {'Content-Type': 'application/json'},
  body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {name, arguments: args}})}), {}, {fetch: siteFetch})).json()).result;

test('new tools are listed, read-only, with the card widget', async () => {
  const r = await (await handleRoamwiseMcp(new Request('https://x/mcp', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({jsonrpc: '2.0', id: 1, method: 'tools/list'})}))).json();
  for (const n of ['plan_roamwise_trip', 'explore_roamwise_villages']) {
    const t = r.result.tools.find(x => x.name === n);
    assert.ok(t, n);
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.openWorldHint, false);
    assert.ok(t._meta.ui.resourceUri);
  }
});

test('preset HTML parses into days with morning, afternoon and evening', () => {
  const days = parsePresetDays(readFileSync('itinerary-library/presets/kumaon/signature.html', 'utf8'));
  assert.equal(days.length, 6);
  assert.equal(days[0].title, 'Almora → Binsar');
  assert.match(days[0].morning, /Kathgodam/);
  assert.ok(days[0].evening && days[0].tip);
});

test('plan_roamwise_trip answers in chat with the full plan and local tips', async () => {
  const r = (await call('plan_roamwise_trip', {destination: 'Kumaon', days: 6})).structuredContent;
  assert.equal(r.ok, true);
  assert.equal(r.days, 6);
  assert.equal(r.plan.length, 6);
  assert.ok(r.local.food);
  assert.equal(r.cards[0].plan.length, 6);
  const leh = (await call('plan_roamwise_trip', {destination: 'leh', days: 10})).structuredContent;
  assert.equal(leh.style, 'expedition');
  const list = (await call('plan_roamwise_trip', {})).structuredContent;
  assert.equal(list.count, 48);
  const none = await call('plan_roamwise_trip', {destination: 'Antarctica'});
  assert.equal(none.isError, true);
  assert.match(none.structuredContent.message, /no ready-made route/);
});

test('explore_roamwise_villages finds villages with photo credit and month weather', async () => {
  const r = (await call('explore_roamwise_villages', {region: 'kumaon', purpose: 'remote-work', month: 'oct', limit: 3})).structuredContent;
  assert.equal(r.ok, true);
  assert.equal(r.villages.length, 3);
  for (const v of r.villages) {
    assert.ok(v.tags.includes('remote-work'));
    assert.equal(typeof v.weather.high_c, 'number');
    if (v.image_url) { assert.match(v.image_url, /^https:\/\/roamwise-api\.founder-f53\.workers\.dev\/media\/r2\/villages\/(photos|maps)\//); assert.match(v.credit, v.image_kind === 'map' ? /geoBoundaries/ : /Wikimedia Commons/); }
  }
  const m = (await call('explore_roamwise_villages', {q: 'Munsiyari'})).structuredContent;
  assert.ok(m.villages.some(v => v.name === 'Munsiyari'));
  const bad = await call('explore_roamwise_villages', {purpose: 'party'});
  assert.match(bad.structuredContent.message, /purpose must be one of/);
});

test('widget allows the API image host and renders village and day-plan cards', () => {
  assert.match(ROAMWISE_CARDS_HTML, /roamwise-api\.founder-f53\.workers\.dev/);
  assert.match(ROAMWISE_CARDS_HTML, /showPlan/);
  assert.match(ROAMWISE_CARDS_HTML, /Village guide/);
});

test('explore_roamwise_villages returns featured villages with what they are known for', async () => {
  const r = (await call('explore_roamwise_villages', {featured: true, region: 'himachal', limit: 8})).structuredContent;
  assert.equal(r.ok, true);
  assert.ok(r.villages.length >= 5);
  for (const v of r.villages) { assert.equal(v.featured, true); assert.ok(v.known_for.length > 10); }
  assert.ok(r.cards.every(c => c.featured && c.known_for));
  const m = (await call('explore_roamwise_villages', {theme: 'monastery', limit: 8})).structuredContent;
  assert.ok(m.villages.some(v => v.name === 'Tabo'));
  assert.ok(m.villages.every(v => v.themes.includes('monastery')));
  const bad = await call('explore_roamwise_villages', {theme: 'party'});
  assert.match(bad.structuredContent.message, /theme must be one of/);
});

test('browsing a district leads with known places, spreads out and gives each village its own reason', async () => {
  const r = (await call('explore_roamwise_villages', {q: 'Nainital', limit: 8})).structuredContent;
  const names = r.villages.map(v => v.name);
  for (const n of ['Pangot', 'Ramgarh', 'Mukteshwar']) assert.ok(names.includes(n), n + ' missing from ' + names);
  assert.ok(r.villages.every(v => v.district === 'Nainital'));
  assert.ok(r.villages.filter(v => v.town[0] === 'Nainital' && v.town[1] < 5).length <= 2, 'not all beside the town');
  const why = r.villages.flatMap(v => v.why);
  assert.equal(new Set(why).size, why.length, 'reasons repeat');
  assert.match(r.for_hosts.url, /^https:\/\/roamwise\.co\.in\/partner\/join\//);
  const old = (await call('explore_roamwise_villages', {q: 'Naini Tal', limit: 8})).structuredContent;
  assert.deepEqual(old.villages.map(v => v.id), r.villages.map(v => v.id));
  const w = (await call('explore_roamwise_villages', {q: 'Nainital', purpose: 'wedding'})).structuredContent;
  assert.ok(w.villages.every(v => /^Weddings:/.test(v.why[0])));
  const b = (await call('explore_roamwise_villages', {q: 'Barechhina'})).structuredContent;
  assert.equal(b.villages[0].district, 'Almora'); assert.match(b.villages[0].known_for, /Lakhudiyar/);
});
