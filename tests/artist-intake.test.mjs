import test from 'node:test';
import assert from 'node:assert/strict';
import { parseApplication, assess, welcomeMail, missingMail, normaliseWhatsapp, titleFromFilename } from '../tools/artist-intake/intake-core.mjs';

const joy = { name: 'Joy Mukhopadhyay', studio: 'ARTBYJOY', state: 'Baidyabati, West Bengal', themes: ['Shiva', 'Himalaya'], instagram: 'https://www.instagram.com/watercolor_by_j/', whatsapp: '8777344779', bio: 'An independent watercolour artist.', consent: true, portfolio: 'https://www.artbyjoy.shop/en/gallery', photoFiles: ['morning-in-kumaon-2-original-watercolor-painting-joy-mukherjee.jpg'] };
const body = 'Hello RoamWise\n\n> DATA: ' + JSON.stringify(joy).replace(/,/g, ',\n> ') + '\n\nJoy';

test('parses the DATA block even when quoted and wrapped', () => assert.deepEqual(parseApplication(body), joy));
test('no DATA block is null', () => assert.equal(parseApplication('hello'), null));
test('whatsapp gets the 91 prefix', () => { assert.equal(normaliseWhatsapp('8777344779'), '918777344779'); assert.equal(normaliseWhatsapp('+91 87773 44779'), '918777344779'); assert.equal(normaliseWhatsapp('12'), ''); });
test('title comes from the file name', () => assert.equal(titleFromFilename('morning-in-kumaon-2-original-watercolor-painting-joy-mukherjee.jpg'), 'Morning In Kumaon 2'));
test('complete application with its photo attached', () => {
  const v = assess(joy, { attachments: joy.photoFiles, existingIds: [] });
  assert.equal(v.verdict, 'complete'); assert.equal(v.submission.whatsapp, '918777344779'); assert.equal(v.submission.artworks.length, 1);
});
test('missing photo and consent asks the artist, does not need a person', () => {
  const v = assess({ ...joy, consent: false }, { attachments: [] });
  assert.equal(v.verdict, 'missing'); assert.ok(v.missing.length >= 2);
});
test('duplicate artist or full founding spots go to a person', () => {
  assert.equal(assess(joy, { attachments: joy.photoFiles, existingIds: ['artbyjoy'] }).verdict, 'manual');
  assert.equal(assess(joy, { attachments: joy.photoFiles, existing: [{ id: 'art-by-joy', name: 'Joy Mukhopadhyay', whatsapp: '918777344779' }] }).verdict, 'manual');
  assert.equal(assess(joy, { attachments: joy.photoFiles, foundingOpen: false }).verdict, 'manual');
  assert.equal(assess(null).verdict, 'manual');
});
test('mails are branded, signed by the founder and carry no phone number or foreign email', () => {
  const w = welcomeMail({ name: 'Joy Mukhopadhyay', pageUrl: 'https://roamwise.co.in/creators/artbyjoy/', hasPrice: false }), m = missingMail({ name: 'Joy', missing: ['a photo'] });
  for (const x of [w, m]) { assert.match(x.html, /data-rw-brand/); assert.match(x.text, /Mohit Pandey/); assert.ok(!/\d{10}/.test(x.text)); }
  assert.match(w.subject, /live, Joy/);
});
