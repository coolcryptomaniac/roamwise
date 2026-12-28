import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MODELS, IN_CODE, KEPT_OLD, CHECKED, normId, lookup, codeDrift, registerReview, reviewSection } from '../worker/lib/model-register.mjs';
import { routeAiTask, policyTasks } from '../worker/lib/ai-autopilot-policy.js';
import { modelCandidates } from '../worker/lib/multimodel-autopilot.js';

const RX = /\b(claude-(?:fable|opus|sonnet|haiku)-\d[a-z0-9.-]*|gpt-\d[a-z0-9.-]*|gemini-\d[a-z0-9.-]*)/g;
function idsInCode() {
  const found = new Set();
  for (const root of ['worker', 'tools', 'js', 'admin']) {
    for (const rel of readdirSync(root, { recursive: true })) {
      const f = join(root, String(rel));
      if (/node_modules|\.wrangler/.test(f) || !/\.(js|mjs|toml)$/.test(f) || f.endsWith('model-register.mjs')) continue;
      let text; try { text = readFileSync(f, 'utf8'); } catch (_) { continue; }
      for (const hit of text.matchAll(RX)) found.add(normId(hit[1]));
    }
  }
  return [...found].sort();
}

test('the list is well formed: known statuses, unique ids, a real check date', () => {
  assert.match(CHECKED, /^\d{4}-\d{2}-\d{2}$/);
  const ids = MODELS.filter((x) => x.api).map((x) => x.api);
  assert.equal(new Set(ids).size, ids.length, 'no model id twice');
  for (const x of MODELS) {
    assert.ok(['current', 'superseded', 'retired', 'unchecked'].includes(x.status), x.name);
    assert.ok(['text', 'image', 'video', 'music'].includes(x.kind), x.name);
    if (x.by) assert.ok(lookup(x.by) || x.status === 'retired', x.name + ' points at a model the list knows');
  }
  for (const kind of ['text', 'image', 'video', 'music']) assert.ok(MODELS.some((x) => x.kind === kind && x.status === 'current'), 'a current ' + kind + ' model');
});

test('gateway spellings resolve to the same model', () => {
  assert.equal(normId('anthropic/claude-sonnet-5.5'), 'claude-sonnet-5-5');
  assert.equal(normId('openai/gpt-6.2-sol'), 'gpt-6.2-sol');
  assert.equal(lookup('google/gemini-3.8-flash').status, 'current');
  assert.equal(lookup('gpt-99-nope'), null);
});

test('every Claude, GPT and Gemini id named in the code is on the list, and none is retired', () => {
  assert.deepEqual(idsInCode(), Object.keys(IN_CODE).sort(), 'IN_CODE must match the ids the code really names: add the new id to MODELS and IN_CODE');
  for (const id of Object.keys(IN_CODE)) {
    const hit = lookup(id);
    assert.ok(hit, id + ' is on the list');
    assert.notEqual(hit.status, 'retired', id + ' is retired: move that path to ' + (hit.by || 'a current model'));
    if (hit.status !== 'current') assert.ok(KEPT_OLD[id], id + ' is an older model: record why it is kept in KEPT_OLD, or move the path');
  }
  assert.deepEqual(Object.keys(KEPT_OLD).sort(), codeDrift().map((d) => d.id), 'KEPT_OLD lists exactly the older models still in the code');
});

test('the planning policies name only current models', () => {
  for (const task of policyTasks()) {
    const r = routeAiTask({ task, verified: true });
    assert.equal(lookup(r.model).status, 'current', task + ' -> ' + r.model);
  }
  for (const tier of ['routine', 'engineering', 'independent']) {
    for (const id of modelCandidates(tier)) { const hit = lookup(id); if (hit) assert.notEqual(hit.status, 'retired', id); }
  }
});

test('review: quiet while fresh, asks after five weeks, and a retired model in the code is said at once', () => {
  const fresh = registerReview('2026-12-19');
  assert.equal(fresh.due, false); assert.equal(fresh.days, 1); assert.equal(reviewSection(fresh), null);
  const late = registerReview('2027-01-23');
  assert.equal(late.due, true);
  const note = reviewSection(late);
  assert.equal(note.title, 'AI model list: monthly check'); assert.equal(note.urgent, false);
  assert.match(note.items.join(' '), /last checked on 2026-12-18 \(36 days ago\)/);
  assert.match(note.items.join(' '), /claude-sonnet-4-5 \(newer: claude-sonnet-5-5\)/);
  const dead = registerReview('2026-12-19', { ids: ['gemini-2.5-pro', 'gpt-6-luna', 'made-up-1'] });
  assert.deepEqual(dead.retired.map((d) => d.id), ['gemini-2.5-pro', 'made-up-1']);
  const alarm = reviewSection(dead);
  assert.equal(alarm.urgent, true); assert.equal(alarm.daily, true);
  assert.match(alarm.items[0], /gemini-2\.5-pro \(use gemini-3\.8-flash\)/);
});
