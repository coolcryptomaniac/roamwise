const {test} = require('node:test');
const assert = require('node:assert/strict');
const SP = require('../shop/spell.js');

const titles = ['Guldaar Mode: On Oversized graphic tee', 'Almora After Dark Oversized Hoodie', 'Ghughuti Classic tee', 'Kumaon Sweatshirt', 'Buransh Mug'];
const vocab = SP.vocabulary(titles);
const has = (w) => titles.some((t) => t.toLowerCase().includes(w));

test('two-word spellings become the word our titles use', () => {
  assert.equal(SP.normalise('Sweat Shirt'), 'sweatshirt');
  assert.equal(SP.normalise('black  track pants'), 'black bottoms');
  assert.equal(SP.normalise('kids t shirt'), 'kids tee');
  assert.equal(SP.normalise('makar sankranti gift'), 'ghughuti gift');
  assert.equal(SP.normalise('phone case'), 'phone');
  assert.equal(SP.normalise('sweatshirt'), 'sweatshirt'); /* untouched */
});

test('"Showing results for": one typo fixed on short words, two on long ones', () => {
  assert.deepEqual(SP.correct(['hodie'], vocab, has), ['hoodie']);
  assert.deepEqual(SP.correct(['guldar'], vocab, has), ['guldaar']);
  assert.deepEqual(SP.correct(['sweatshrit'], vocab, has), ['sweatshirt']);
});

test('no correction when the word already matches, is too short, or nothing is close', () => {
  assert.equal(SP.correct(['hoodie'], vocab, has), null);
  assert.equal(SP.correct(['xyz'], vocab, has), null);
  assert.equal(SP.correct(['kurta'], vocab, has), null);
});

test('edit distance stops early past the limit', () => {
  assert.equal(SP.lev('hoodie', 'hodie', 1), 1);
  assert.ok(SP.lev('hoodie', 'poster', 1) > 1);
});

test('festival chip: Ghughutiya shows only while the latest arrival is before 14 Jan', () => {
  const inTime = () => ({late: new Date(2027, 0, 6)});
  const late = () => ({late: new Date(2027, 0, 15)});
  const c = SP.festivalChip(new Date(2026, 11, 24, 10), inTime);
  assert.ok(c); assert.equal(c.term, 'ghughuti'); assert.match(c.label, /Ghughutiya/); assert.equal(c.day.getDate(), 14);
  assert.equal(SP.festivalChip(new Date(2027, 0, 5, 10), late), null); /* would arrive after the day */
  assert.equal(SP.festivalChip(new Date(2026, 10, 1, 10), inTime), null); /* more than 30 days out */
});
