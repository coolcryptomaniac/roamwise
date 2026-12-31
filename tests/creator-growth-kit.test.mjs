import { test } from 'node:test';
import assert from 'node:assert/strict';
import growth from '../creators/growth-kit.js';
test('anonymous invite link forwards only allowlisted channels', () => {
  for (const c of ['peer','instagram','youtube','linkedin','whatsapp','property','community']) {
    const url = new URL(growth.invite(c));
    assert.equal(url.origin, 'https://roamwise.co.in');
    assert.equal(url.pathname, '/creators/');
    assert.equal(url.hash, '#apply');
    assert.deepEqual([...url.searchParams], [['invite_channel', c]]);
    assert.equal(growth.fromSearch(url.search), c);
  }
});
test('PII and arbitrary referral codes are ignored; unknown source is direct', () => {
  assert.equal(growth.fromSearch('?invite_channel=joe%40example.com&ref=FREE'), 'direct');
  assert.equal(growth.fromSearch('?ref=FREE&email=person@example.com'), 'direct');
  assert.equal(growth.invite('https://bad.example/?email=test'), 'https://roamwise.co.in/creators/#apply');
  assert.equal(growth.fromSearch('?invite_channel=instagram&email=example@x.test'), 'instagram');
});
