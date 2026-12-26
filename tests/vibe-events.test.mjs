import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { cleanVibeEvent, summarise, handleVibeEvents } from '../worker/handlers/vibe-events.js';
import { learnBoosts, learnedBoost, isStale, eventPayload, matchCatalogue, profileFrom, personaById, LEARN } from '../vibe/vibe-core.mjs';

const cache = () => { const m = new Map(); return { match: async k => (m.has(k.url) ? new Response(m.get(k.url)) : undefined), put: async (k, r) => { m.set(k.url, await r.text()); } }; };
function fakeDb() {
  const rows = new Map();
  return { rows, prepare(sql) { return { bind(...a) { return {
    run: async () => { const key = a.slice(0, 4).join('|'); rows.set(key, (rows.get(key) || 0) + 1); },
    all: async () => ({ results: [...rows].map(([k, n]) => { const [, persona, item, kind] = k.split('|'); return { persona, item, kind, n }; }) })
  }; } }; } };
}
const post = body => new Request('https://w.dev/vibe/event', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) });

test('events accept only known personas and kinds; clicks need a clean listing id', () => {
  assert.deepEqual(cleanVibeEvent({ p: 'trail-hunter', k: 'click', i: 'go4explore-kedarkantha' }), { persona: 'trail-hunter', kind: 'click', item: 'go4explore-kedarkantha' });
  assert.deepEqual(cleanVibeEvent({ p: 'party-nomad', k: 'result', i: 'ignored' }), { persona: 'party-nomad', kind: 'result', item: '' });
  for (const bad of [null, {}, { p: 'hacker', k: 'click', i: 'x' }, { p: 'trail-hunter', k: 'buy' }, { p: 'trail-hunter', k: 'click', i: '<script>' }, { p: 'trail-hunter', k: 'click' }])
    assert.equal(cleanVibeEvent(bad), null);
  assert.deepEqual(eventPayload('click', 'laptop-yogi', 'the-hosteller-kasar-devi'), { p: 'laptop-yogi', k: 'click', i: 'the-hosteller-kasar-devi' });
  assert.equal(eventPayload('click', 'laptop-yogi', 'Bad Id'), null);
  assert.equal(eventPayload('result', 'nobody'), null);
});

test('worker counts events, rejects junk and publishes only totals of 3 or more', async () => {
  const env = { DB: fakeDb() }, deps = { cache: cache(), now: Date.UTC(2026, 11, 27) };
  for (let i = 0; i < 3; i++) await handleVibeEvents(post({ p: 'trail-hunter', k: 'click', i: 'a-trek' }), env, 'vibe/event', null, deps);
  await handleVibeEvents(post({ p: 'trail-hunter', k: 'click', i: 'rare-trek' }), env, 'vibe/event', null, deps);
  await handleVibeEvents(post({ p: 'trail-hunter', k: 'result' }), env, 'vibe/event', null, deps);
  assert.equal((await handleVibeEvents(post('x'.repeat(500)), env, 'vibe/event', null, deps)).status, 400);
  assert.equal((await handleVibeEvents(post({ p: 'nope', k: 'result' }), env, 'vibe/event', null, deps)).status, 400);
  const res = await handleVibeEvents(new Request('https://w.dev/vibe/stats?days=30'), env, 'vibe/stats', null, deps);
  const j = await res.json();
  assert.equal(j.personas['trail-hunter'].result, 1);
  assert.deepEqual(j.personas['trail-hunter'].clicks, { 'a-trek': 3 });
  assert.match(res.headers.get('Cache-Control'), /max-age=3600/);
  const noDb = await (await handleVibeEvents(post({ p: 'trail-hunter', k: 'result' }), {}, 'vibe/event', null, { cache: cache() })).json();
  assert.equal(noDb.counted, false);
  assert.deepEqual(summarise([{ persona: 'x', kind: 'click', item: 'a', n: 9 }]), {});
});

test('learning is bounded, needs enough results, and favours what a persona opens', () => {
  assert.deepEqual(learnBoosts({ 'trail-hunter': { result: 5, clicks: { a: 5 } } }), {});
  const L = learnBoosts({ 'trail-hunter': { result: 400, share: 30, clicks: { loved: 120, ok: 20, ignored: 3 } }, fake: { result: 999, clicks: { a: 9 } } });
  assert.deepEqual(Object.keys(L), ['trail-hunter']);
  const b = L['trail-hunter'].boosts;
  assert.ok(b.loved > 0 && b.loved <= LEARN.maxUp);
  assert.ok((b.ignored || 0) <= 0 && (b.ignored || 0) >= LEARN.maxDown);
  assert.ok(b.loved > (b.ok || 0));
});

test('fresh listings get an exploration nudge; old price checks are nudged down and flagged', () => {
  const learned = { personas: { 'trail-hunter': { boosts: { seen: 5 } } } };
  assert.equal(learnedBoost(learned, 'trail-hunter', { id: 'seen', checked: '2026-12-20' }, '2026-12-27'), 5);
  assert.equal(learnedBoost(learned, 'trail-hunter', { id: 'new', checked: '2026-12-20' }, '2026-12-27'), LEARN.newBoost);
  assert.equal(learnedBoost(null, 'trail-hunter', { id: 'old', checked: '2026-10-01' }, '2026-12-27'), -LEARN.stalePenalty);
  assert.equal(isStale({ checked: '2026-10-01' }, '2026-12-27'), true);
  assert.equal(isStale({ checked: 'soon' }, '2026-12-27'), false);
});

test('a learned boost can reorder close listings but not override vibe fit', () => {
  const per = personaById('trail-hunter'), prof = profileFrom({ q1: 'd', q2: 'c', q3: 'b', q4: 'c', q5: 'c', q6: 'c', q7: 'b', q8: 'c' });
  const mk = (id, v) => ({ id, type: 'trip', name: id, url: 'https://x.in/' + id, vibe: v, tags: ['trek'], checked: '2026-11-01' });
  const close1 = mk('close-a', { social: 6, pace: 8, thrill: 8, plan: 6, comfort: 3 }), close2 = mk('close-b', { social: 6, pace: 8, thrill: 8, plan: 6, comfort: 3 });
  const far = mk('far', { social: 1, pace: 1, thrill: 1, plan: 9, comfort: 10 });
  const learned = { personas: { 'trail-hunter': { boosts: { 'close-b': 8, far: 8 } } } };
  const order = matchCatalogue(prof, per, [close1, close2, far], {}, false, learned, '2026-12-27').map(m => m.e.id);
  assert.deepEqual(order, ['close-b', 'close-a', 'far']);
});

test('vibe-learn writes boosts from a saved stats response and is idempotent', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'vibe-learn-'));
  const statsFile = path.join(dir, 'stats.json');
  writeFileSync(statsFile, JSON.stringify({ ok: true, personas: { 'party-nomad': { result: 300, share: 12, clicks: { 'hot-hostel': 90, 'meh-hostel': 4 } } } }));
  const out = path.resolve('vibe/learned.json'), backup = path.join(dir, 'learned.bak');
  copyFileSync(out, backup);
  try {
    const first = execFileSync(process.execPath, ['tools/vibe-learn.mjs', '--stats=' + statsFile]).toString();
    assert.match(first, /updated: 1 personas/);
    const doc = JSON.parse(readFileSync(out, 'utf8'));
    assert.ok(doc.personas['party-nomad'].boosts['hot-hostel'] > 0);
    assert.match(execFileSync(process.execPath, ['tools/vibe-learn.mjs', '--stats=' + statsFile]).toString(), /unchanged/);
  } finally { copyFileSync(backup, out); }
});
