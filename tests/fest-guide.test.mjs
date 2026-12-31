import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { parseSchedule, valid, parseArtists, diff, load, render } from '../tools/fest/refresh-spring-fest.mjs';
import { matchFacts, liveItems } from '../worker/lib/tusk-facts.js';

const DATA = load(fs.readFileSync('js/data/spring-fest-schedule.js', 'utf8'));
const NOW = new Date('2027-01-02T06:00:00Z');
function tusk(){
  const store = new Map(), c = { localStorage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) } };
  c.window = c; vm.createContext(c);
  for(const f of ['js/data/spring-fest-schedule.js', 'js/copilot/fest-guide.js']) vm.runInContext(fs.readFileSync(f, 'utf8'), c);
  return c;
}
const ask = (q, now = NOW, c = tusk()) => c.rwFestAnswer(q, now);
const min = t => t.split(':')[0] * 60 + +t.split(':')[1];

test('answers only Spring Fest questions', () => {
  for(const q of ['plan 4 days in goa', 'music festival in goa', 'train from delhi to kolkata', 'Saarang fest dates', 'spring in kashmir', 'when is holi fest', 'plan a trip to kharagpur']) assert.equal(ask(q), null, q);
  for(const q of ['Plan my Spring Fest', 'springfest fees', 'iit kharagpur fest dates', 'kgp fest kaise jaye']) assert.ok(ask(q), q);
});
test('routes each question to the right answer', () => {
  assert.match(ask('How much is the Spring Fest pass?'), /₹2,449[\s\S]*75% refund/);
  assert.match(ask('spring fest stay rules'), /Reach before 6 pm/);
  assert.match(ask('how do I reach spring fest from Kolkata'), /from Kolkata[\s\S]*free buses/);
  assert.match(ask('who is performing at spring fest'), /Anubhav Night/);
  assert.match(ask('spring fest saturday schedule'), /Saturday 23 January/);
  assert.match(ask('when is nukkad at spring fest'), /Nukkad Finals/);
  assert.match(ask('Spring Fest I like poetry and comedy, arriving saturday'), /data-p=/);
  assert.match(ask('spring fest parking'), /parking areas/);
  assert.match(ask('spring fest tshirts'), /not official/);
  assert.match(ask('spring fest', new Date('2027-02-01')), /is over/);
});
test('follow-up questions work after a fest question and stay out of the way otherwise', () => {
  const c = tusk();
  assert.equal(ask('when is rapmania', NOW, c), null);
  ask('plan my spring fest', NOW, c);
  assert.match(ask('when is rapmania', NOW, c), /Rapmania/);
  assert.equal(ask('plan 3 days in goa', NOW, c), null);
  assert.equal(ask('when is rapmania', new Date(NOW.getTime() + 3600000), c), null);
});
test('the plan follows taste, pace, arrival and the trip after', () => {
  const c = tusk(), p = c.rwFestPrefs('Plan my Spring Fest, I love rap and poetry, night owl, arriving Saturday, beach after');
  assert.deepEqual([...p.v].sort(), ['poetry', 'rap']); assert.equal(p.pace, 'easy'); assert.equal(p.from, 2); assert.equal(p.after, 'beach');
  assert.equal(c.rwFestPrefs('plan my spring fest from kolkata').after, 'none');
  const html = ask('Plan my Spring Fest, I love rap, arriving Saturday, beach after');
  assert.match(html, /Digha/); assert.doesNotMatch(html, /rwFestTab\(this,1\)/); assert.match(html, /rwFestTab\(this,3\)/);
});
test('every plan is possible: real sessions, 90 minutes apart, evening free', () => {
  const c = tusk();
  for(const v of ['dance', 'music', 'rap', 'poetry', 'comedy', 'drama', 'art', 'fashion', 'gaming', 'brain', 'food']) for(const w of ['dance', 'music', 'gaming']) for(const pace of ['easy', 'mid', 'full']) for(let i = 0; i < 4; i++){
    const picks = c.rwFestDay(i, { v: [...new Set([v, w])], pace });
    if(i) assert.ok(picks.length >= 2, [v, w, pace, i].join());
    picks.forEach((r, k) => {
      assert.ok(DATA.days[i].some(x => x.join() === [...r].join()));
      assert.doesNotMatch(r[1], /sound check|lights practice/i);
      if(k) assert.ok(min(r[0]) - min(picks[k - 1][0]) >= 90);
      if(i) assert.ok(min(r[0]) <= 1050);
    });
  }
});
test('no artist is named unless the official page named one', () => {
  const html = ask('spring fest lineup');
  if(DATA.artists.every(a => !a)) assert.equal((html.match(/artist not announced yet/g) || []).length, 3);
});
test('timetable file is valid and bad page content is refused', () => {
  assert.ok(valid(DATA.days)); assert.match(DATA.checkedAt, /^2027-01-\d\d$/);
  assert.deepEqual(parseSchedule('x=1;let j=' + JSON.stringify(DATA.days) + ',k=2'), JSON.parse(JSON.stringify(DATA.days)));
  const evil = JSON.parse(JSON.stringify(DATA.days)); evil[1][0][1] = '<img src=x onerror=alert(1)>';
  assert.equal(valid(evil), false); assert.equal(parseSchedule(JSON.stringify(evil)), null);
  const moved = JSON.parse(JSON.stringify(DATA.days)); moved[1][0][0] = '06:30';
  assert.equal(diff(DATA.days, moved).length, 2); assert.deepEqual(load(render('2027-01-02', moved, ['', '', ''])).days, moved);
});
test('artists are read only when announced', () => {
  const pg = a => `<p>Day</p><p>1</p><p>Anubhav</p><p>Night</p><p>${a}</p><p>Day</p><p>2</p><p>EDM</p><p>Night</p><p>Artist to be announced</p><p>Day</p><p>3</p><p>Pal</p><p>Night</p><p>Artist to be announced</p><p>Close video</p>`;
  assert.deepEqual(parseArtists(pg('Artist to be announced')), ['', '', '']);
  assert.deepEqual(parseArtists(pg('Some Band')), ['Some Band', '', '']);
});
test('server facts cover the fest and expire with it', () => {
  assert.equal(matchFacts('spring fest refund', { now: NOW })[0].id, 'spring-fest-2027');
  assert.ok(!liveItems(undefined, new Date('2027-01-27')).some(i => i.id === 'spring-fest-2027'));
});
test('scripts load before the chat core', () => {
  const h = fs.readFileSync('index.html', 'utf8'), at = s => h.indexOf('src="' + s);
  assert.ok(at('js/data/spring-fest-schedule.js') > 0 && at('js/data/spring-fest-schedule.js') < at('js/copilot/fest-guide.js') && at('js/copilot/fest-guide.js') < at('js/copilot/core.js'));
});
test('the planner page stays separate from the shop', () => {
  const page = fs.readFileSync('fest/index.html', 'utf8');
  assert.match(page, /not run by, or connected to, the organisers/);
  assert.doesNotMatch(page + ask('plan my spring fest'), /<a[^>]*href="\/(campus|shop)/);
});
