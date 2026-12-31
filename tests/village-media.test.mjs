import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleMediaGet} from '../worker/lib/records.js';

const env = {MEDIA: {get: async () => ({body: 'img', httpEtag: '"x"', writeHttpMetadata() {}})}};
const status = async p => (await handleMediaGet(new Request('https://x' + p), env, p)).status;

test('every image folder used by the village cards is served, private folders are not', async () => {
  const folders = new Set();
  for (const r of ['kumaon', 'garhwal', 'himachal', 'northeast', 'ladakh'])
    for (const v of JSON.parse(readFileSync(`itinerary-library/villages/mcp/${r}.json`, 'utf8')).villages)
      if (v.img) folders.add(new URL(v.img[0]).pathname.split('/').slice(0, -1).join('/'));
  assert.ok(folders.has('/media/r2/villages/maps') && folders.has('/media/r2/villages/photos'));
  for (const f of folders) assert.equal(await status(f + '/gn1.webp'), 200, f);
  for (const p of ['/media/r2/villages/private/a.webp', '/media/r2/records/a.json', '/media/r2/villages/maps/../../records/a.json']) assert.equal(await status(p), 404, p);
});
