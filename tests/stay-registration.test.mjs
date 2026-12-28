import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');

/* Uttarakhand's 2026 tourism rules require every stay to be registered with the state. The join form asks for the
 * number (optional at application), saves it cleaned, and the team's details editor can see and correct it. */
test('the property join form asks for the state tourism registration number and saves it cleaned', () => {
  const html = read('partner/join/index.html');
  assert.match(html, /<input id="tourismRegNo" maxlength="40"/);
  assert.match(html, /<label for="tourismRegNo">State tourism \/ homestay registration number<\/label>/);
  assert.match(html, /'gstin','tourismRegNo','payoutUpi'/, 'the field is part of the saved draft');
  const from = html.indexOf("tourismRegNo:String(d.tourismRegNo||'')"), to = html.indexOf('.slice(0,40),', from);
  assert.ok(from > 0 && to > from && to - from < 200, 'the saved document carries tourismRegNo');
  const clean = new Function('d', 'return ' + html.slice(from + 'tourismRegNo:'.length, to + '.slice(0,40)'.length));
  assert.equal(clean({ tourismRegNo: '  uk/hs/2026 - 0042 <script> ' }), 'UK/HS/2026 - 0042 SCRIPT');
  assert.equal(clean({ tourismRegNo: 'x'.repeat(90) }).length, 40);
  assert.equal(clean({}), '');
  assert.doesNotMatch(html, /id="tourismRegNo"[^>]*required/, 'optional at application: hosts can add it later');
});

test('the details editor shows the number, and Firestore rules do not treat it as a protected field', () => {
  assert.match(read('partner/app.js'), /\['tourismRegNo','State tourism \/ homestay registration no\./);
  const rules = read('firestore.rules');
  const block = rules.slice(rules.indexOf('match /partners/{uid} {'), rules.indexOf('match /partners/{uid}/rooms/{roomId}'));
  assert.ok(block.length > 200 && !block.includes('tourismRegNo'), 'hosts can write their own registration number');
});
