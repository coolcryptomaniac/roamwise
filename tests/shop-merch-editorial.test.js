'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {collections,belongs,hero}=require('../shop/merch-editorial.js');
const product=(id,extra={})=>({id,image:'/mock.jpg',pricePaise:59900,variants:[{id:'m'}],pop:-1,order:0,type:'Oversized tee',...extra});
test('all six editorial collections are present and sacred is wall art only',()=>{
  assert.equal(collections.length,6);
  const sacred=collections.find(c=>c.id==='sacred');
  assert.equal(belongs(product('auto-20261203-slogan-golu-devta'),sacred),false);
  assert.equal(belongs(product('auto-20261203-slogan-golu-devta--fp',{type:'Framed poster'}),sacred),true);
  assert.equal(belongs(product('auto-20261206-drop-bro-stole-my-shades'),collections.find(c=>c.id==='problems')),true);
  assert.equal(belongs(product('auto-20261206-drop-bass-above-sea-level'),collections.find(c=>c.id==='rave')),true);
});
test('hero picks prioritize real orders, reject missing variants and diversify designs',()=>{
  const all=[product('new', {pop:0}),product('sold'),product('unavailable',{variants:[]}),product('sold--hd'),product('sold--mg'),product('other'),...Array.from({length:150},(_,i)=>product('item-'+i,{order:i+1}))];
  const result=hero(all,['unavailable','sold','sold--hd','sold--mg'],100);
  assert.equal(result.length,100);
  assert.equal(result[0].id,'sold');
  assert.equal(result[1].id,'sold--hd');
  assert.ok(!result.some(p=>p.id==='unavailable'));
  assert.equal(new Set(result.map(p=>p.id)).size,100);
  assert.ok(result.filter(p=>p.id.split('--')[0]==='sold').length<=3);
  assert.equal(hero([product('one')],[],100).length,1);
});
