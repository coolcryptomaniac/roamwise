import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPushMessage, ANDROID_PRESENTATION, RW_PUSH_BRAND } from '../worker/handlers/push.js';
test('all supported categories use private lock-screen visibility, finite expiry, and a brand status icon',()=>{
 for(const [category,p] of Object.entries(ANDROID_PRESENTATION)){
  const m=buildPushMessage('synthetic',{title:'RoamWise: Booking update',body:'Open for details'},{rw_category:category},'https://roamwise.co.in/');
  assert.equal(m.notification.title,'Booking update');
  assert.equal(m.android.notification.visibility,'PRIVATE');
  assert.equal(m.android.notification.icon,'ic_stat_roamwise');
  assert.equal(m.android.notification.channel_id,p.channel);
  assert.equal(m.android.priority,category==='safety'?'HIGH':'NORMAL');
  assert.equal(m.android.ttl,p.ttl+'s');
  assert.equal(m.android.notification.image,['shop','travel','offers'].includes(category)?RW_PUSH_BRAND.banner:undefined);
  assert.equal(m.android.notification.color,'#C8102E');
  assert.equal(m.android.notification.sticky,false);
 }
});
test('only relevant first-party imagery is displayed; no external deep links',()=>{
 const make=(category,image,url)=>buildPushMessage('synthetic',{title:'New item',body:'View',image},{rw_category:category,rw_url:url},url);
 assert.equal(make('shop','https://roamwise.co.in/shop/img/tee.jpg','/shop/').android.notification.image,'https://roamwise.co.in/shop/img/tee.jpg');
 assert.equal(make('account','https://roamwise.co.in/shop/img/tee.jpg','/').android.notification.image,undefined);
 const bad=make('travel','https://evil.example/a.jpg','https://evil.example/');assert.equal(bad.notification.image,RW_PUSH_BRAND.banner);assert.equal(bad.data.rw_url,undefined);assert.equal(bad.webpush.fcm_options,undefined);
});
test('event-specific tags replace only the relevant previous notification',()=>{
 const m=buildPushMessage('synthetic',{title:'Booking updated',body:'View'},{rw_category:'booking',rw_tag:'booking-123'},'/');
 assert.equal(m.android.notification.tag,'rw:booking:booking-123');
 assert.equal(buildPushMessage('synthetic',{title:'Update'},{rw_category:'booking'},'/').android.notification.tag,undefined);
});
