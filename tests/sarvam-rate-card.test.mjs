import test from 'node:test';
import assert from 'node:assert/strict';
import {imageType,RATE_SCHEMA} from '../worker/handlers/sarvam-rate-card.js';
import {decide} from '../worker/lib/sarvam-startup-budget.js';
const jpeg=Uint8Array.from([255,216,255,224,0,4,0,0,255,218,0,8,0,0,0,0,0,0,5,6,7,8,9,10,255,217]);
test('rate cards reject PDF, concatenated JPEGs and unknown input',()=>{
  assert.equal(imageType(new TextEncoder().encode('%PDF-1.7'+'x'.repeat(100))),'');
  assert.equal(imageType(jpeg),'image/jpeg');
  assert.equal(imageType(Uint8Array.from([...jpeg,...jpeg])),'');
  assert.equal(imageType(new Uint8Array(64)),'');
});
test('document reservations are separate and admin-only',()=>{
  const c={active:true,cap:2500000,daily:10000,monthly:300000};
  assert.equal(decide({},c,'document',125,true),true);
  assert.equal(decide({},c,'document',125,false),false);
  assert.equal(decide({bucket:149900},c,'document',125,true),false);
  assert.ok(RATE_SCHEMA.properties.rate_rows.items.properties.tax);
});
