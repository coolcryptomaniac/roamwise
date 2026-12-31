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

import {readFileSync} from 'node:fs';
import vm from 'node:vm';

test('creator application uses the same consent and applied/zero/code gates', async () => {
  const elements = new Map();
  function byId(id) {
    if (!elements.has(id)) elements.set(id, {value:'', checked:false, selectedOptions:[], addEventListener(_event, fn){this.submit=fn;}});
    return elements.get(id);
  }
  byId('cName').value='Test Creator'; byId('cEmail').value='test@example.invalid';
  byId('cHandle').value='@test'; byId('cConsent').checked=false;
  const saved = [];
  const mockDb = {collection(name) {assert.equal(name,'crm');return {add:async record=>saved.push(record)};}};
  const source=readFileSync(new URL('../creators/index.js',import.meta.url),'utf8');
  vm.runInNewContext(source, {
    firebase:{apps:[],initializeApp(){},firestore:()=>mockDb}, document:{getElementById:byId},
    window:{RWCreatorGrowth:growth}, location:{search:'?invite_channel=instagram&ref=forged'},
    setTimeout(){}, Array, Number, Math, String, Date, Error, JSON, encodeURIComponent
  });
  const submit=()=>byId('creatorApplication').submit({preventDefault(){}});
  await submit();
  assert.equal(saved.length,0);
  byId('cConsent').checked=true; await submit();
  assert.equal(saved.length,1);
  assert.equal(saved[0].inviteChannel,'instagram');
  assert.equal(saved[0].source,'creators page (inbound)');
  assert.equal(saved[0].tier,'applied');
  assert.equal(saved[0].code,'');
  assert.equal(saved[0].refSales,0);
  assert.equal(saved[0].refRevenue,0);
});
