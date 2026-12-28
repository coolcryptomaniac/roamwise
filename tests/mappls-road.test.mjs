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
  await geocode(env, 'Delhi Cantt', {}, { fetch: fakeMappls(log, 'no-store'), cache });
  assert.equal(store.size, 0);
  await geocode(env, 'Delhi Cantt', {}, { fetch: fakeMappls(log, 'public, max-age=600'), cache });
  assert.equal(store.size, 1);
  const before = log.length;
  const again = await geocode(env, 'Delhi Cantt', {}, { fetch: fakeMappls(log), cache });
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

test('places resolve to towns, never to a shop that shares the name', async () => {
  let calls = 0;
  const fetch = async (url, init = {}) => {
    if (url.includes('/mcp/')) return new Response(JSON.stringify({ villages: url.includes('kumaon') ? [{ n: 'Kausani', d: 'Bageshwar', la: 29.84, lo: 79.6, s: 9 }] : [] }));
    if (url.includes('/v1/geocode')) {
      calls++;
      const q = new URL(url).searchParams.get('q');
      if (q.startsWith('Kasar Devi')) return new Response(JSON.stringify({ items: [
        { name: 'State Bank of India ATM', kind: 'poi', location: { lat: 29.62, lng: 79.67 }, address: { locality: 'Kasar Devi', district: 'Almora', state: 'Uttarakhand', countryCode: 'IN' } }] }));
      return new Response(JSON.stringify({ items: [
        { name: 'Dilli Haat INA', kind: 'poi', location: { lat: 28.57, lng: 77.2 } },
        { name: 'Mussoorie', kind: 'city', location: { lat: 30.45, lng: 78.07 }, address: { district: 'Dehradun', state: 'Uttarakhand' } }] }));
    }
    const n = JSON.parse(init.body).destinations.length;
    return new Response(JSON.stringify({ durationsS: [Array(n).fill(33240)], distancesM: [Array(n).fill(426700)] }));
  };
  const d = await geocode(env, 'Delhi', {}, { fetch, cache: null });
  assert.equal(d.place.name, 'Delhi'); assert.equal(calls, 0);           // built-in city list, no quota used
  const m = await geocode(env, 'Mussoorie', {}, { fetch, cache: null });
  assert.equal(m.place.name, 'Mussoorie');                               // a city by that name beats the shop
  const k = await geocode(env, 'Kasar Devi', {}, { fetch, cache: null });
  assert.equal(k.place.name, 'Kasar Devi');                              // the traveller's words, never "State Bank of India ATM"
  const r = await (await handleRoad(new Request('https://x/road/times?from=Delhi&to=Kausani'), env, 'road/times', { fetch, cache: null })).json();
  assert.equal(r.to.name, 'Kausani'); assert.equal(r.to.lat, 29.84);    // atlas village coordinates, no geocode
  assert.equal(r.from.name, 'Delhi'); assert.equal(r.times[0].text, '9 h 14 min');
});

test('creator briefs: far villages skipped, real routes (<= 9 cells) for the final picks', async () => {
  const sizes = [];
  const villages = Array.from({ length: 30 }, (_, i) => ({ id: 'v' + i, n: 'V' + i, d: 'D', r: 'kumaon', themes: ['peak'], why: 'View.', la: 29 + i * 0.05, lo: 79.5 }));
  villages.push({ id: 'far', n: 'Tawang', d: 'Tawang', r: 'northeast', themes: ['monastery'], why: 'Monastery.', la: 27.59, lo: 91.86 });
  const fetch = async (url, init = {}) => {
    if (url.includes('featured.json')) return new Response(JSON.stringify({ villages }));
    if (url.includes('/mcp/')) return new Response(JSON.stringify({ villages: [] }));
    const body = JSON.parse(init.body); sizes.push(body.destinations.length);
    const t = body.destinations.map(p => Math.round((p.lat - 28) * 9000));
    return new Response(JSON.stringify({ durationsS: [t], distancesM: [t.map(x => x * 15)] }));
  };
  const b = await (await handleRoad(new Request('https://x/creator/brief?city=Delhi&hours=9'), env, 'creator/brief', { fetch, cache: null })).json();
  assert.equal(b.ok, true);
  assert.ok(b.briefs.length > 0 && b.briefs.length <= 8);
  assert.ok(b.briefs.every(x => /^V\d+$/.test(x.village)));            // the 31 villages of this test, not a cached list
  assert.ok(!b.briefs.some(x => x.village === 'Tawang'));              // 2,000 km away: never sent to Mappls
  assert.ok(sizes.slice(1).every(n => n <= 9));                         // exact calls are real routes
});
