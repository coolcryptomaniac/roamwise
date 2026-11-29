import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { tokens, fromKumaoni, fromGarhwali, retrieve } from '../worker/lib/pahari-lexicon.js';
import { LANGS, llmPrompt } from '../worker/lib/i18n-core.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/lexicon/' + f, import.meta.url), 'utf8'));

test('tokens drop stop words and single letters', () => {
  assert.deepEqual(tokens('आपका होटल में स्वागत है'), ['आपका', 'होटल', 'स्वागत']);
  assert.deepEqual(tokens(''), []);
});

test('lexicon files load with licences and enough entries', () => {
  const k = load('kumaoni.json'), g = load('garhwali.json');
  assert.ok(k.pairs.length > 3000 && g.entries.length > 3000);
  assert.match(JSON.stringify(k.licence || k.license), /CC BY 4\.0/);
  assert.match(JSON.stringify(g.licence || g.license), /MIT/);
});

test('retrieve returns up to 10 examples that share words', () => {
  const idx = fromKumaoni({ pairs: [['पानी पियो', 'पाणि पि ल्यो', 'phrase'], ['घर जाओ', 'घर जाओ', 'phrase'], ['मेरा घर', 'म्यर घर', 'phrase']] });
  const out = retrieve(idx, 'मेरा घर कहाँ');
  assert.equal(out[0], 'मेरा घर → म्यर घर');
  assert.ok(out.every((l) => l.includes('घर')));
  assert.deepEqual(retrieve(idx, 'zzz'), []);
  assert.deepEqual(retrieve(null, 'x'), []);
  const real = retrieve(fromKumaoni(load('kumaoni.json')), 'पानी', 'water');
  assert.ok(real.length > 0 && real.length <= 10);
});

test('garhwali index matches on Hindi or English meaning', () => {
  const idx = fromGarhwali({ entries: [['पाणी', 'पानी', 'water', 'noun', 'nature'], ['ब्वारी', 'बहू', 'daughter-in-law', 'noun', 'family']] });
  assert.equal(retrieve(idx, 'water')[0], 'पानी (water) → पाणी');
});

test('prompt carries Hindi pivot, examples and both Garhwali variants', () => {
  const gbm = LANGS.find((l) => l.code === 'gbm'), kfy = LANGS.find((l) => l.code === 'kfy');
  const m = llmPrompt(gbm, 'Book now', { hindi: 'अभी बुक करें', examples: ['बुक → बुक'] });
  assert.match(m[0].content, /le\/na/);
  assert.match(m[0].content, /bati\/bitin/);
  assert.match(m[0].content, /बुक → बुक/);
  assert.match(m[1].content, /Hindi: अभी बुक करें/);
  assert.match(llmPrompt(kfy, 'Hi')[0].content, /chhu/);
  assert.equal(llmPrompt(kfy, 'Hi')[1].content, 'Hi');
});
