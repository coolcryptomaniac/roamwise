import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { cell, metDays, metNow, dayFlags, openMeteoCompat, wmoFromSymbol, parseSachetRss, parseUsgs, alertsFor, roadsFor, trafficSummary, utcOffsetHours, MET_UA } from '../worker/lib/live-core.js';
import { reserve, allowance, SERVICES } from '../worker/lib/metered-services.js';
import { handleLive, refreshLiveAlerts } from '../worker/handlers/live.js';

/* Two days of MET-style data for Almora: hourly for 30 h, then 6-hourly. */
function met(){
  const ts = [], t0 = Date.parse('2026-11-30T00:00:00Z');
  for(let h = 0; h < 30; h++){
    const time = new Date(t0 + h * 3600e3).toISOString();
    ts.push({ time, data: { instant: { details: { air_temperature: 5 + (h % 24 < 12 ? h % 12 : 12 - h % 12), wind_speed: 3, relative_humidity: 70 } },
      next_1_hours: { summary: { symbol_code: h >= 6 && h <= 8 ? 'heavyrain' : 'partlycloudy_day' }, details: { precipitation_amount: h >= 6 && h <= 8 ? 10 : 0, probability_of_precipitation: h >= 6 && h <= 8 ? 90 : 10 } },
      next_6_hours: { summary: { symbol_code: 'cloudy' }, details: { precipitation_amount: 99 } } } });
  }
  for(let h = 30; h <= 72; h += 6) ts.push({ time: new Date(t0 + h * 3600e3).toISOString(), data: { instant: { details: { air_temperature: -2, wind_speed: 4 } }, next_6_hours: { summary: { symbol_code: 'snow' }, details: { precipitation_amount: 2, probability_of_precipitation: 60 } } } });
  return { geometry: { coordinates: [79.7, 29.6, 1650] }, properties: { timeseries: ts } };
}

test('cells, offsets and symbol codes', () => {
  assert.deepEqual(cell(29.5971, 79.6591), { la: 29.6, lo: 79.7, key: '29.6,79.7' });
  assert.equal(cell(91, 0), null); assert.equal(cell('x', 1), null);
  assert.equal(utcOffsetHours(29.6, 79.7), 5.5); assert.equal(utcOffsetHours(51.5, -0.1), 0);
  assert.equal(wmoFromSymbol('clearsky_day'), 0); assert.equal(wmoFromSymbol('heavyrainshowers_night'), 82); assert.equal(wmoFromSymbol('lightsnow'), 71); assert.equal(wmoFromSymbol('rainandthunder'), 95);
  assert.match(MET_UA, /^RoamWise\/1\.0 .*support@roamwise\.co\.in/);
});

test('MET forecast -> IST days with rain totals, rain chance, flags and an Open-Meteo-shaped answer', () => {
  const m = met(), days = metDays(m, 29.6, 79.7, 5);
  assert.equal(days[0].date, '2026-11-30'); // 00:00Z is 05:30 IST
  assert.equal(days[0].rain, 30); assert.equal(days[0].pop, 90); // hourly rain counted, the overlapping 6-h block ignored
  assert.ok(dayFlags(days[0]).includes('heavy-rain'));
  const last = days[days.length - 1]; assert.ok(dayFlags(last).includes('snow'), JSON.stringify(last));
  assert.equal(metNow(m).temp, 5);
  const om = openMeteoCompat(m, 29.6, 79.7, { forecast_days: '3' });
  assert.equal(om.elevation, 1650); assert.equal(om.daily.time.length, 3);
  assert.equal(om.daily.precipitation_probability_max[0], 90); assert.equal(typeof om.current.temperature_2m, 'number'); assert.equal(typeof om.current_weather.weathercode, 'number');
  assert.equal(om.timezone, 'Asia/Kolkata'); assert.match(om.source, /MET Norway/);
});

test('alerts: SACHET titles matched on whole place words; quakes by distance; road advisories by date', () => {
  const now = Date.parse('2026-11-29T12:00:00Z');
  const rss = `<rss><channel><item><title>Heavy snowfall very likely over Uttarakhand &amp; Himachal Pradesh</title><category>Met</category><link>https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1</link><author>x (IMD Dehradun)</author><pubDate>Sun, 29 Nov 2026 08:00:00 GMT</pubDate></item>
    <item><title>Thunderstorm over Tamil Nadu</title><link>https://evil.example/</link><author>x (IMD Chennai)</author><pubDate>Sun, 29 Nov 2026 09:00:00 GMT</pubDate></item>
    <item><title>Old alert Uttarakhand</title><pubDate>Mon, 23 Nov 2026 09:00:00 GMT</pubDate></item></channel></rss>`;
  const sachet = parseSachetRss(rss, now, 24);
  assert.equal(sachet.length, 2); assert.equal(sachet[0].agency, 'IMD Dehradun'); assert.match(sachet[0].title, /Uttarakhand & Himachal/); assert.equal(sachet[1].link, 'https://sachet.ndma.gov.in/');
  const quakes = parseUsgs({ features: [
    { properties: { mag: 4.8, place: 'Nepal', time: now - 3600e3, url: 'https://earthquake.usgs.gov/x' }, geometry: { coordinates: [80.6, 29.9, 10] } },
    { properties: { mag: 5, place: 'Chile', time: now, url: 'https://earthquake.usgs.gov/y' }, geometry: { coordinates: [-70, -30, 10] } }] }, now, 72);
  assert.equal(quakes.length, 1);
  const a = alertsFor({ sachet, quakes }, { la: 29.6, lo: 79.7, name: 'Kotyura', district: 'Almora', state: 'Uttarakhand' });
  assert.equal(a.sachet.length, 1); assert.ok(a.quakes[0].km < 150);
  assert.equal(alertsFor({ sachet, quakes }, { la: 13, lo: 80, name: 'Utta', district: '', state: '' }).sachet.length, 0, 'no partial-word match');
  const cond = JSON.parse(readFileSync(new URL('../data/conditions.json', import.meta.url), 'utf8'));
  const adv = cond.advisories.find(x => x.until && x.match && x.match.length);
  const word = adv.match.find(w => w.length >= 4);
  assert.ok(roadsFor(cond, { name: word }, adv.until).some(r => r.title === adv.title));
  assert.equal(roadsFor(cond, { name: word }, '2099-01-01').filter(r => r.title === adv.title).length, 0, 'expired advisories drop out');
  assert.deepEqual(trafficSummary({ incidents: [{ properties: { iconCategory: 8, events: [{ description: 'Closed' }], from: 'A', to: 'B', roadNumbers: ['NH109'], delay: 600 } }] })[0], { kind: 'Road closed', what: 'Closed', from: 'A', to: 'B', road: 'NH109', delayMin: 10 });
});

/* In-memory D1 that understands the two meter statements. */
function fakeDB(){
  const rows = new Map();
  return { rows, prepare(sql){ return { bind(...a){ return {
    async first(){ const k = a.slice(0, 3).join('|'); if(/^INSERT/.test(sql)){ rows.set(k, (rows.get(k) || 0) + 1); return { n: rows.get(k) }; } return rows.has(k) ? { n: rows.get(k) } : null; },
    async run(){ const k = a.slice(0, 3).join('|'); if(rows.get(k) > 0) rows.set(k, rows.get(k) - 1); return {}; } }; } }; } };
}

test('tiered quota: signed-out and free get none, paid tiers get more, provider cap never exceeded', async () => {
  assert.equal(allowance('tomtom', 'free'), 0); assert.ok(allowance('tomtom', 'elite') > allowance('tomtom', 'pro'));
  assert.ok(SERVICES['tomtom'].providerDailyCap < 2500, 'below TomTom free daily quota');
  const env = { DB: fakeDB() }, date = new Date('2026-11-29T10:00:00Z');
  assert.equal((await reserve(env, { service: 'tomtom', uid: '', tier: 'anon', date })).reason, 'signin_required');
  assert.equal((await reserve(env, { service: 'tomtom', uid: 'u1', tier: 'free', date })).reason, 'upgrade_required');
  const lim = allowance('tomtom', 'founder');
  for(let i = 0; i < lim; i++) assert.equal((await reserve(env, { service: 'tomtom', uid: 'u2', tier: 'founder', date })).ok, true);
  assert.equal((await reserve(env, { service: 'tomtom', uid: 'u2', tier: 'founder', date })).reason, 'daily_limit');
  assert.equal(env.DB.rows.get('2026-11-29|u:u2|tomtom'), lim, 'refused call rolled back');
  env.DB.rows.set('2026-11-29|provider|tomtom', SERVICES['tomtom'].providerDailyCap);
  const capped = await reserve(env, { service: 'tomtom', uid: 'u3', tier: 'elite', date });
  assert.equal(capped.reason, 'provider_cap'); assert.equal(env.DB.rows.get('2026-11-29|u:u3|tomtom'), 0, 'user not charged when provider cap hit');
  assert.equal((await reserve({}, { service: 'tomtom', uid: 'u4', tier: 'pro', date })).reason, 'meter_not_configured', 'fails closed without D1');
});

function fetcher(log){
  return async (url, init) => {
    log.push({ url: String(url), ua: init && init.headers && init.headers['User-Agent'] });
    if(/api\.met\.no/.test(url)) return new Response(JSON.stringify(met()), { status: 200 });
    if(/conditions\.json/.test(url)) return new Response(readFileSync(new URL('../data/conditions.json', import.meta.url)), { status: 200 });
    if(/tomtom/.test(url)) return new Response(JSON.stringify({ incidents: [{ properties: { iconCategory: 6, events: [{ description: 'Queuing traffic' }], from: 'Bhowali', to: 'Kainchi', delay: 900 } }] }), { status: 200 });
    if(/sachet/.test(url)) return new Response('<rss><item><title>Snow over Uttarakhand</title><pubDate>' + new Date().toUTCString() + '</pubDate></item></rss>', { status: 200 });
    if(/usgs/.test(url)) return new Response(JSON.stringify({ features: [] }), { status: 200 });
    return new Response('', { status: 404 });
  };
}

test('GET /live: weather, alerts, roads; traffic only for paid plans; /live/forecast keeps the Open-Meteo shape', async () => {
  const log = [], kv = { v: { at: '2026-11-29T10:00:00Z', sachet: [{ title: 'Heavy snow over Uttarakhand', agency: 'IMD', at: '2026-11-29T09:00:00Z', link: 'https://sachet.ndma.gov.in/' }], quakes: [] }, async get(){ return this.v; }, async put(k, v){ this.v = JSON.parse(v); this.puts = (this.puts || 0) + 1; } };
  const env = { RW_KV: kv, DB: fakeDB(), TOMTOM_KEY: 'k', FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'p', client_email: 'x@p.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----x' }) };
  const deps = { fetch: fetcher(log), verify: async () => ({ uid: 'pro1' }), token: async () => 't', getDoc: async () => ({ pro: true, tier: 'pro' }) };
  let res = await handleLive(new Request('https://w/live?lat=29.59&lon=79.66&name=Kotyura&district=Almora&state=Uttarakhand'), env, null, deps);
  let body = await res.json();
  assert.equal(body.cell, '29.6,79.7'); assert.equal(body.weather.days[0].flags.includes('heavy-rain'), true); assert.equal(body.alerts.sachet.length, 1);
  assert.equal(res.headers.get('Cache-Control'), 'public, max-age=600'); assert.equal(body.traffic, undefined);
  assert.ok(log.find(l => /api\.met\.no/.test(l.url)).ua.startsWith('RoamWise/1.0'), 'identifying User-Agent');
  res = await handleLive(new Request('https://w/live?lat=29.4&lon=79.5&traffic=1'), env, null, { fetch: fetcher(log) });
  body = await res.json(); assert.equal(body.traffic.status, 'signin'); assert.equal(res.headers.get('Cache-Control'), null, 'traffic answers are never edge-cached');
  res = await handleLive(new Request('https://w/live?lat=29.4&lon=79.5&traffic=1', { headers: { authorization: 'Bearer abc' } }), env, null, Object.assign({}, deps, { getDoc: async () => ({}) }));
  assert.equal((await res.json()).traffic.status, 'upgrade', 'free plan: no traffic');
  res = await handleLive(new Request('https://w/live?lat=29.4&lon=79.5&traffic=1', { headers: { authorization: 'Bearer abc' } }), env, null, deps);
  body = await res.json(); assert.equal(body.traffic.status, 'ok'); assert.equal(body.traffic.incidents[0].kind, 'Jam'); assert.equal(body.traffic.left, allowance('tomtom', 'pro') - 1);
  res = await handleLive(new Request('https://w/live?lat=29.4&lon=79.5&traffic=1'), Object.assign({}, env, { TOMTOM_KEY: '' }), null, deps);
  assert.equal((await res.json()).traffic.status, 'off');
  res = await handleLive(new Request('https://w/live/forecast?latitude=29.59&longitude=79.66&daily=temperature_2m_max&forecast_days=2'), env, null, deps);
  body = await res.json(); assert.equal(body.daily.time.length, 2); assert.ok('temperature_2m' in body.current);
  assert.equal((await handleLive(new Request('https://w/live?lat=abc&lon=1'), env, null, deps)).status, 400);
  const r = await refreshLiveAlerts(env, { fetch: fetcher(log) });
  assert.equal(r.ok, true); assert.equal(kv.puts, 1); assert.equal(kv.v.sachet[0].title, 'Snow over Uttarakhand');
});

test('TomTom drive time and nearby essentials: paid plans only, shared allowance, grouped by returned category', async () => {
  const { routeSummary, nearbySummary } = await import('../worker/lib/live-core.js');
  assert.deepEqual(routeSummary({ routes: [{ summary: { lengthInMeters: 61234, travelTimeInSeconds: 6000, trafficDelayInSeconds: 900, noTrafficTravelTimeInSeconds: 5100, arrivalTime: 'x' } }] }), { km: 61.2, minutes: 100, delayMin: 15, noTrafficMin: 85, arrival: 'x' });
  const nb = nearbySummary({ results: [
    { poi: { name: 'HP Petrol', classifications: [{ code: 'PETROL_STATION' }] }, position: { lat: 29.65, lon: 79.66 }, address: { freeformAddress: 'Almora' } },
    { poi: { name: 'Base Hospital', phone: '+91', classifications: [{ code: 'HOSPITAL_POLYCLINIC' }] }, position: { lat: 29.6, lon: 79.66 } },
    { poi: { name: 'Odd', classifications: [{ code: 'RESTAURANT' }] }, position: { lat: 29.6, lon: 79.66 } }] }, 29.6, 79.66);
  assert.equal(nb.fuel[0].name, 'HP Petrol'); assert.equal(nb.hospital[0].km, 0); assert.equal(nb.atm.length, 0); assert.equal(JSON.stringify(nb).includes('Odd'), false);
  const calls = [], env = { DB: fakeDB(), TOMTOM_KEY: 'k', FIREBASE_SERVICE_ACCOUNT_JSON: JSON.stringify({ project_id: 'p', client_email: 'x@p.iam.gserviceaccount.com', private_key: '-----BEGIN PRIVATE KEY-----x' }) };
  const f = async (u) => { calls.push(String(u)); return /calculateRoute/.test(u) ? new Response(JSON.stringify({ routes: [{ summary: { lengthInMeters: 1000, travelTimeInSeconds: 600, trafficDelayInSeconds: 60 } }] })) : new Response(JSON.stringify({ results: [] })); };
  const paid = { fetch: f, verify: async () => ({ uid: 'e1' }), token: async () => 't', getDoc: async () => ({ pro: true, tier: 'elite' }) }, auth = { headers: { authorization: 'Bearer x' } };
  let r = await (await handleLive(new Request('https://w/live/route?from=29.6,79.66&to=29.39,79.13'), env, null, { fetch: f })).json();
  assert.equal(r.status, 'signin'); assert.equal(calls.length, 0, 'no TomTom call for signed-out visitors');
  r = await (await handleLive(new Request('https://w/live/route?from=29.6,79.66&to=29.39,79.13', auth), env, null, Object.assign({}, paid, { getDoc: async () => ({}) }))).json();
  assert.equal(r.status, 'upgrade'); assert.equal(calls.length, 0, 'no TomTom call for free plan');
  r = await (await handleLive(new Request('https://w/live/route?from=29.6,79.66&to=29.39,79.13', auth), env, null, paid)).json();
  assert.equal(r.status, 'ok'); assert.equal(r.minutes, 10); assert.equal(r.delayMin, 1); assert.match(calls[0], /calculateRoute\/29\.6,79\.7:29\.4,79\.1\/json\?key=k&traffic=true/);
  r = await (await handleLive(new Request('https://w/live/nearby?lat=29.6&lon=79.66', auth), env, null, paid)).json();
  assert.equal(r.status, 'ok'); assert.match(calls[1], /nearbySearch\/\.json\?key=k&lat=29\.6&lon=79\.7&radius=25000/); assert.equal(r.left, allowance('tomtom', 'elite') - 2, 'one shared allowance');
  assert.equal(allowance('tomtom', 'founder'), allowance('tomtom', 'elite'), 'founder offer = Elite features');
  assert.equal((await handleLive(new Request('https://w/live/route?from=29.6,79.66&to=12.9,77.6', auth), env, null, paid)).status, 400, 'over 1,500 km refused before any call');
});
