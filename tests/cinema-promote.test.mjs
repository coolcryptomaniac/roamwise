import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkPlan, graph, shiftChapters } from '../tools/cinema/promote.mjs';
const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8'), plan = JSON.parse(read('tools/cinema/cards/plan.json'));
test('promotion notes: the saved plan fits the film; bad plans are refused; chapters move by the opening card', () => {
  const p = checkPlan(plan, 7232); assert.equal(p.notes.length, 4); assert.match(graph(p, 1920, 1080, '24/1'), /concat=n=3/);
  for (const notes of [[{ at: 7230, card: 'song' }], [{ at: 5, card: 'ad' }], [{ at: 10, card: 'song' }, { at: 40, card: 'song' }]]) assert.throws(() => checkPlan({ notes }, 7232));
  assert.deepEqual(shiftChapters({ 'lauh-mukut': [[102, 'Opening theme']] }, 6)['lauh-mukut'], [[108, 'Opening theme']]);
});
test('the code inside the film opens a page that is ready for it', () => {
  assert.match(read('tools/cinema/cards/build.py'), /lauhmukut\/\?via=film/); assert.match(read('lauhmukut/show.js'), /via=film/); assert.match(read('lauhmukut/index.html'), /id="found"/);
});
