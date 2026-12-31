import test from 'node:test';
import assert from 'node:assert/strict';
import { screen, planTasks, coach, logFeedback, aiScreen } from '../worker/lib/team-ai.js';

const kv = () => { const m = new Map(); return { get: async (k) => m.get(k) ?? null, put: async (k, v) => { m.set(k, v); } }; };

test('screen: transparent score from the founder rules, never a rejection', () => {
  const strong = screen({ phone: '9876543210', college: 'SSJ University, Almora', note: 'I grew up in Almora and want to work in tourism and sales. I have done field visits to 12 homestays and I am happy to travel across Kumaon for the work.' });
  assert.ok(strong.score >= 70, String(strong.score)); assert.equal(strong.band, 'strong');
  assert.ok(strong.reasons.some((r) => /Kumaon \(almora\)/.test(r)));
  const weak = screen({ name: 'X', note: 'hi' });
  assert.equal(weak.band, 'weak'); assert.ok(weak.reasons.includes('No Kumaon place mentioned'));
  assert.ok(!('reject' in weak));
});

test('plan: 12 dated working days over two weeks, rest days left free', () => {
  const t = planTasks('2027-01-04');
  assert.equal(t.length, 12);
  assert.equal(t[0].due, '2027-01-04'); assert.equal(t.at(-1).due, '2027-01-16');
  assert.ok(!t.some((x) => x.due === '2027-01-10'));
  assert.match(t[0].title, /^Day 1: /);
});

test('AI calls fail closed and respect the daily cap', async () => {
  const off = await logFeedback({}, {}, {}, 'did calls');
  assert.deepEqual(off, { ok: false, reason: 'off' });
  const env = { AI: { run: async () => ({ response: 'x' }) }, RW_KV: kv() }, deps = { now: () => Date.parse('2026-12-29T00:00:00Z'), runAi: async () => 'Good: calls\nTry: ask more\nTomorrow: follow up' };
  assert.equal((await logFeedback(env, deps, { track: 'partnerships' }, '10 calls')).ok, true);
  const boom = await logFeedback(env, { ...deps, runAi: async () => { throw new Error('x'); } }, {}, 'x');
  assert.deepEqual(boom, { ok: false, reason: 'error' });
  let n = 0; const env2 = { AI: { run: async () => ({}) }, RW_KV: kv() }, d2 = { ...deps, runAi: async () => { n++; return 'Pushpa: ji?'; } };
  for (let i = 0; i < 301; i++) await coach(env2, d2, { scene: 'property', msg: 'namaste' });
  assert.equal(n, 300);
  const s = await aiScreen(env, deps, { name: 'A', track: 'general' }, { score: 50, reasons: ['x'] });
  assert.equal(s.ok, true);
});

test('certificate share: LinkedIn add-to-profile carries the verified link', async () => {
  const { certShare } = await import('../worker/handlers/autopilot.js');
  const html = certShare({ role_title: 'Sales Intern', last_day: '2027-03-31' }, 'https://api/team/certificate?m=a&k=b');
  assert.match(html, /linkedin\.com\/profile\/add\?startTask=CERTIFICATION_NAME/);
  assert.match(html, /issueYear=2027&amp;issueMonth=3/);
  assert.match(html, /certUrl=https%3A%2F%2Fapi%2Fteam%2Fcertificate/);
});
