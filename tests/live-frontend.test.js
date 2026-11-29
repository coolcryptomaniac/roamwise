const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('jsdom');
const root = path.join(__dirname, '..');

function dom(fetchImpl) {
  const d = new JSDOM('<!doctype html><html lang="en"><body><div id="host"></div></body></html>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' });
  d.window.fetch = fetchImpl;
  return d;
}

test('weather shim sends Open-Meteo forecast requests to the RoamWise Worker (MET Norway) and leaves others alone', async () => {
  const seen = [];
  const d = dom(async (u, init) => { seen.push([String(u), init]); return { ok: true, json: async () => ({}) }; });
  d.window.eval(fs.readFileSync(path.join(root, 'features/live/weather-shim.js'), 'utf8'));
  await d.window.fetch('https://api.open-meteo.com/v1/forecast?latitude=29.6&longitude=79.7&daily=temperature_2m_max&timezone=auto', { cache: 'no-store', credentials: 'include' });
  await d.window.fetch('https://geocoding-api.open-meteo.com/v1/search?name=Almora');
  await d.window.fetch('https://example.org/x');
  assert.equal(seen[0][0], 'https://roamwise-api.founder-f53.workers.dev/live/forecast?latitude=29.6&longitude=79.7&daily=temperature_2m_max&timezone=auto');
  assert.equal(seen[0][1].cache, 'no-store'); assert.equal(seen[0][1].credentials, undefined, 'no cookies to the Worker');
  assert.equal(seen[1][0], 'https://geocoding-api.open-meteo.com/v1/search?name=Almora');
  assert.equal(seen[2][0], 'https://example.org/x');
  d.window.eval(fs.readFileSync(path.join(root, 'features/live/weather-shim.js'), 'utf8')); // loading twice does not double-wrap
  await d.window.fetch('https://api.open-meteo.com/v1/forecast?a=1'); assert.equal(seen[3][0], 'https://roamwise-api.founder-f53.workers.dev/live/forecast?a=1');
  // Every page that calls the Open-Meteo forecast loads the shim before its scripts.
  const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
  const shimAt = html.indexOf('features/live/weather-shim.js');
  assert.ok(shimAt > 0 && shimAt < html.indexOf('<script src='+'"js/') , 'shim loads before app scripts');
});

const LIVE = { at: '2026-11-29T10:00:00Z', weather: { now: { temp: 6.4, feels: 3, wind: 9, code: 2, label: 'Partly cloudy' },
  days: [{ date: '2026-11-29', tmin: 2, tmax: 11, rain: 0, pop: 10, code: 1, label: 'Mostly clear', flags: [] },
    { date: '2026-11-30', tmin: 1, tmax: 7, rain: 32, pop: 90, code: 65, label: 'Heavy rain', flags: ['heavy-rain'] },
    { date: '2026-12-01', tmin: -6, tmax: 0, rain: 4, pop: 60, code: 73, label: 'Snow', flags: ['snow', 'cold'] }] },
  alerts: { sachet: [{ title: 'Heavy snow over Uttarakhand', agency: 'IMD Dehradun', link: 'https://sachet.ndma.gov.in/x' }], quakes: [{ mag: 4.7, km: 120, place: 'Nepal', url: 'https://earthquake.usgs.gov/q' }] },
  roads: [{ title: 'Road closed at Lohaghat', until: '2026-12-02', sourceUrl: 'https://example.gov.in/a' }] };

test('RWLive: card shows now, flagged days, official alerts, roads; traffic is gated by plan; plan B notes', async () => {
  const calls = [];
  const d = dom(async (u, init) => { calls.push([String(u), init]); return { ok: true, json: async () => (/traffic=1/.test(u) ? Object.assign({}, LIVE, { traffic: { status: 'upgrade' } }) : LIVE) }; });
  d.window.openPay = () => { d.window.paid = true; };
  d.window.eval(fs.readFileSync(path.join(root, 'features/live/live.js'), 'utf8'));
  const host = d.window.document.getElementById('host'), place = { la: 29.597, lo: 79.659, name: 'Kotyura', district: 'Almora', state: 'Uttarakhand' };
  let got = null; await d.window.RWLive.attach(host, place, x => { got = x; });
  assert.ok(got);
  assert.match(calls[0][0], /\/live\?lat=29\.597&lon=79\.659&name=Kotyura&district=Almora&state=Uttarakhand$/);
  const text = host.textContent;
  assert.match(text, /Live now/); assert.match(text, /6°C/); assert.match(text, /feels 3°/);
  assert.equal(host.querySelectorAll('.rw-live-day').length, 3); assert.equal(host.querySelectorAll('.rw-live-day.is-flag').length, 2);
  assert.match(text, /Heavy snow over Uttarakhand/); assert.match(text, /official alert/); assert.match(text, /Earthquake M4\.7, ~120 km/); assert.match(text, /Road closed at Lohaghat/);
  assert.match(text, /MET Norway \(CC BY 4\.0\)/);
  await d.window.RWLive.get(place); assert.equal(calls.length, 1, 'remembered for 10 minutes');
  host.querySelectorAll('.rw-live-tbtn')[0].click(); await new Promise(r => setTimeout(r, 20));
  assert.match(calls[1][0], /traffic=1/); assert.match(host.textContent, /for Plus, Pro and Elite members/); assert.equal(host.querySelectorAll('.rw-live-tbtn').length, 2, 'drive time and essentials still offered');
  host.querySelector('.rw-live-up').click(); assert.equal(d.window.paid, true);
  const notes = d.window.RWLive.planNotes(LIVE, 0);
  assert.deepEqual(Array.from(notes, n => n.day), [2, 3]); assert.match(notes[0].planB, /landslides/); assert.match(notes[1].text, /Snow/);
  assert.deepEqual(Array.from(d.window.RWLive.planNotes(LIVE, 2), n => n.day), [1], 'trip starting later shifts the days');
});

test('village taste: learns on device inside Tusk memory, pauses, forgets with style, ranks "For you" with variety', () => {
  const d = new JSDOM('<!doctype html><html><body></body></html>', { url: 'https://roamwise.co.in/', runScripts: 'outside-only' });
  const W = d.window;
  W.eval(fs.readFileSync(path.join(root, 'js/copilot/user-memory.js'), 'utf8'));
  W.eval('window.rwUmLoad=rwUmLoad;window.rwUmSave=rwUmSave;window.rwUmOn=rwUmOn;window.rwUmForget=rwUmForget;window.rwUmCard=rwUmCard;window.rwUmSyncSoon=function(){window.synced=(window.synced||0)+1};window.rwUmRefreshCard=function(){};window.rwUmRemoteDelete=function(){};');
  W.RWTaste = { top: () => ['spiritual'] }; // the Discover-swipe profile keeps its own name
  W.eval(fs.readFileSync(path.join(root, 'features/personal/taste.js'), 'utf8'));
  const T = W.RWVillageTaste, now = Date.parse('2026-11-29T10:00:00Z');
  assert.equal(T.ready(), false, 'no "For you" before there is real signal');
  const trek = { id: 'a', n: 'Khati', r: 'kumaon', d: 'Bageshwar', tags: ['trek', 'less-visited'], s: 8 };
  T.record('village', trek, now); T.record('purpose', 'trek', now); T.record('region', 'kumaon', now);
  assert.equal(T.ready(), true);
  const m = W.rwUmLoad(); assert.ok(m.taste && m.taste.tags.trek > 0, 'stored inside the Tusk memory record'); assert.ok(W.synced >= 3, 'sync hook called (sync itself stays opt-in)');
  assert.equal(JSON.stringify(m.taste).includes('Khati'), false, 'only ids and tags, no names or text');
  const list = [
    { id: 'w1', n: 'Wed1', r: 'garhwal', d: 'Tehri', tags: ['wedding'], s: 9 },
    ...[1, 2, 3, 4].map(i => ({ id: 'k' + i, n: 'K' + i, r: 'kumaon', d: 'Pithoragarh', tags: ['trek'], s: 5 })),
    { id: 'k9', n: 'K9', r: 'kumaon', d: 'Almora', tags: ['trek', 'temple'], s: 5 }, trek];
  const ranked = Array.from(T.rank(list, 6, now), v => v.id);
  assert.equal(ranked[0], 'k9', 'trek + temple (Discover: spiritual) in a liked region ranks first');
  assert.ok(ranked.indexOf('a') > ranked.indexOf('k1'), 'just-opened village steps back');
  assert.equal(ranked.filter(id => /^k[1-4]$/.test(id)).length, 3, 'at most 3 per district');
  assert.match(W.rwUmCard(), /Villages you like/);
  W.localStorage.setItem('rw_um_off', '1'); assert.equal(T.record('purpose', 'wedding', now), false, 'paused: learns nothing');
  W.localStorage.setItem('rw_um_off', '0'); W.rwUmForget('style'); assert.equal(W.rwUmLoad().taste, undefined, 'forget my style clears it');
  assert.equal(W.localStorage.getItem('rw_taste_v1'), null, 'does not touch the Discover profile');
});
