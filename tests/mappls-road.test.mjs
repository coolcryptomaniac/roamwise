import test from 'node:test';
import assert from 'node:assert/strict';
import { matrixUnits, mappls, driveTimes, geocode, hm, CREDIT } from '../worker/lib/mappls.js';
import { handleRoad, briefs } from '../worker/handlers/road.js';

const env = { MAPPLS_API_KEY: 'msk_test' };
function fakeMappls(log, cc = 'max-age=300') {
  return async (url, init = {}) => {
    log.push({ url, init });
    if (url.includes('featured.json')) return new Response(JSON.stringify({ villages: [
      { id: 'gn1', n: 'Kausani', d: 'Almora', r: 'kumaon', themes: ['peak'], why: 'Trishul view.', la: 29.84, lo: 79.6 },
      { id: 'gn2', n: 'Milam', d: 'Pithoragarh', r: 'kumaon', themes: ['trek'], why: 'Old trade village.', la: 30.43, lo: 80.15 }] }));
    if (url.includes('/v1/geocode')) return new Response(JSON.stringify({ items: [{ name: 'Delhi', location: { lat: 28.61, lng: 77.21 }, address: { state: 'Delhi' } }] }), { headers: { 'Cache-Control': cc } });
    if (url.includes('/v1/matrix')) {
      const n = JSON.parse(init.body).destinations.length;
      return new Response(JSON.stringify({ durationsS: [[28800, 72000, 1200].slice(0, n)], distancesM: [[400000, 620000, 9000].slice(0, n)] }), { headers: { 'Cache-Control': cc } });
    }
    return new Response('{}', { status: 404 });
  };
}

test('quota units follow the Mappls counting rules', () => {
  assert.equal(matrixUnits(1, 3), 3);
  assert.equal(matrixUnits(3, 3), 9);
  assert.equal(matrixUnits(1, 200), 4);
  assert.equal(matrixUnits(200, 12), 40);
  assert.equal(hm(75), '1 h 15 min'); assert.equal(hm(45), '45 min');
});

test('secret key goes in X-Mappls-Key; matrix body and times are parsed', async () => {
  const log = [];
  const r = await driveTimes(env, { lat: 28.6, lng: 77.2 }, [{ lat: 29.8, lng: 79.6 }, { lat: 30.4, lng: 80.1 }], {}, { fetch: fakeMappls(log), cache: null });
  assert.equal(r.ok, true);
  assert.deepEqual(r.times[0], { minutes: 480, km: 400 });
  assert.equal(log[0].init.headers['X-Mappls-Key'], 'msk_test');
  assert.equal(JSON.parse(log[0].init.body).profile, 'car');
});

test('answers are cached only when Cache-Control allows it', async () => {
  const store = new Map();
  const cache = { match: async (k) => store.get(k.url)?.clone(), put: async (k, v) => { store.set(k.url, v); } };
  const log = [];
  await geocode(env, 'Delhi', {}, { fetch: fakeMappls(log, 'no-store'), cache });
  assert.equal(store.size, 0);
  await geocode(env, 'Delhi', {}, { fetch: fakeMappls(log, 'public, max-age=600'), cache });
  assert.equal(store.size, 1);
  const before = log.length;
  const again = await geocode(env, 'Delhi', {}, { fetch: fakeMappls(log), cache });
  assert.equal(again.ok, true); assert.equal(log.length, before);
});

test('daily budget stops calls before the free quota is reached', async () => {
  const kv = new Map();
  const e = { ...env, RW_KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => { kv.set(k, v); } } };
  kv.set('mappls:units:' + new Date().toISOString().slice(0, 10), '1500');
  const r = await mappls(e, { path: '/v1/geocode?q=x' }, { fetch: fakeMappls([]), cache: null });
  assert.equal(r.ok, false); assert.equal(r.error, 'budget');
});

test('road endpoints: times, reachable featured villages and creator briefs carry © MAPPLS', async () => {
  const deps = { fetch: fakeMappls([]), cache: null };
  const t = await (await handleRoad(new Request('https://x/road/times?from=Delhi&to=29.84,79.6'), env, 'road/times', deps)).json();
  assert.equal(t.ok, true); assert.equal(t.times[0].text, '8 h'); assert.deepEqual(t.credit, CREDIT);
  const f = await (await handleRoad(new Request('https://x/road/featured?from=Delhi&hours=10'), env, 'road/featured', deps)).json();
  assert.deepEqual(f.villages.map(v => v.name), ['Kausani']);
  const b = await (await handleRoad(new Request('https://x/creator/brief?city=Delhi&hours=24&code=NATASHA10'), env, 'creator/brief', deps)).json();
  assert.equal(b.briefs.length, 2);
  assert.match(b.briefs[0].hook, /Delhi to Kausani in 8 h/);
  assert.match(b.briefs[0].caption, /NATASHA10/); assert.match(b.briefs[0].caption, /#Collaboration/);
  const off = await handleRoad(new Request('https://x/road/times?from=Delhi&to=1,1'), {}, 'road/times', deps);
  assert.equal(off.status, 503);
});

test('a city wins over a shop or market with the same name, and to= can be a place name', async () => {
  const fetch = async (url, init = {}) => {
    if (url.includes('/v1/geocode')) {
      const q = new URL(url).searchParams.get('q');
      if (q.startsWith('Delhi')) return new Response(JSON.stringify({ items: [
        { name: 'Dilli Haat INA', kind: 'poi', location: { lat: 28.57, lng: 77.2 } },
        { name: 'Delhi', kind: 'locality', location: { lat: 28.65, lng: 77.23 } }] }));
      return new Response(JSON.stringify({ items: [{ name: 'Kausani', kind: 'village', location: { lat: 29.84, lng: 79.6 } }] }));
    }
    const n = JSON.parse(init.body).destinations.length;
    return new Response(JSON.stringify({ durationsS: [Array(n).fill(33240)], distancesM: [Array(n).fill(426700)] }));
  };
  const d = await geocode(env, 'Delhi', {}, { fetch, cache: null });
  assert.equal(d.place.name, 'Delhi');
  const r = await (await handleRoad(new Request('https://x/road/times?from=Delhi&to=Kausani'), env, 'road/times', { fetch, cache: null })).json();
  assert.equal(r.to.name, 'Kausani'); assert.equal(r.times[0].text, '9 h 14 min'); assert.equal(r.times[0].km, 426.7);
});
