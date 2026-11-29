import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const book = JSON.parse(read('data/lexicon/phrasebook.json'));

test('Speak Pahari page lists phrases and falls back to the device Hindi voice', async () => {
  const dom = new JSDOM(read('speak-pahari/index.html').replace(/<script[^>]*src=[^>]*><\/script>/g, ''), { runScripts: 'outside-only', url: 'https://roamwise.co.in/speak-pahari/' });
  const w = dom.window, spoke = [];
  w.fetch = async (u) => String(u).includes('phrasebook')
    ? { json: async () => book }
    : { ok: false, headers: { get: () => 'application/json' } };
  w.SpeechSynthesisUtterance = function(t){ this.text = t; };
  w.speechSynthesis = { cancel(){}, getVoices: () => [], speak(u){ spoke.push([u.text, u.lang]); setTimeout(() => u.onend(), 0); } };
  w.eval(read('features/i18n/pahari-voice.js'));
  w.eval(read('speak-pahari/speak.js'));
  await new Promise((r) => setTimeout(r, 20));
  const items = w.document.querySelectorAll('.sp-item');
  assert.equal(items.length, book.kfy.length);
  items[0].querySelector('.sp-play').click();
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(spoke[0], [w.RWPahariVoice.speakable(book.kfy[0].say), 'hi-IN']);
  w.document.querySelector('[data-lang=gbm]').click();
  assert.equal(w.document.querySelector('.sp-say').textContent, book.gbm[0].say);
  assert.equal(w.document.querySelector('[data-lang=gbm]').getAttribute('aria-selected'), 'true');
});
