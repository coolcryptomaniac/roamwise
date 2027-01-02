'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildSummary,groupApps,town,socialKey}=require('../creators/ops-core.js');
const base={authorized:true,loaded:true,appsReadable:true,identityReadable:true,profilesReadable:true,ledgerReadable:true,submissionsReadable:true,apps:[],identities:[],profiles:[],submissions:[],ledger:{}};
test('does not return an overview before verified admin load or after logout',()=>{
 assert.equal(buildSummary({...base,authorized:false}),null);assert.equal(buildSummary({...base,loaded:false}),null);
});
test('40 applications, 10 extras, test candidates, identity claims and payout ledger are separate',()=>{
 const apps=Array.from({length:30},(_,n)=>({id:String(n),name:n===0?'Test User':'Creator '+n,email:'user'+n+'@example.test',city:n===1?'Almora':'',createdAt:'2026-12-30'}));
 for(let i=1;i<=10;i++)apps.push({...apps[i],id:'duplicate-'+i,createdAt:'2026-12-31'});
 const identities=[1,2,3,101,102].map(n=>({uid:'uid'+n,email:'user'+n+'@example.test',emailVerified:true,registered:n<=3}));
 const ledger={uid1:{verifiedSales:0,verifiedClicks:0,approvedCommission:0},uid2:{},uid3:{}};
 const x=buildSummary({...base,apps,identities,ledger});
 assert.equal(x.applications,40);assert.equal(x.distinct,30);assert.equal(x.duplicateExtra,10);assert.equal(x.counts.test,1);
 assert.equal(x.identities,5);assert.equal(x.registered,3);assert.equal(x.profiles,0);assert.equal(x.active,0);assert.equal(x.ledgers,3);assert.equal(x.content,0);assert.equal(x.sums.approved,0);
 assert.equal(x.queue.length,30);assert.equal(x.queue[0].task,'Review possible test account');assert.equal(x.counts.profileMissing,3);
});
test('unknown values and truncation do not become zero',()=>{
 const x=buildSummary({...base,appsReadable:false,identityReadable:false,profilesReadable:false,ledgerReadable:false,submissionsReadable:false,limited:true});
 for(const k of ['applications','distinct','identities','registered','profiles','active','content','ledgers','sums'])assert.equal(x[k],null,k);
 assert.equal(x.partial,true);assert.equal(x.limited,true);
});
test('normalized email dedupe, cross-identity handle conflicts, never merge same names',()=>{
 const apps=[{id:'a',name:'S',email:' A@Example.com ',handle:'https://instagram.com/testname/'},{id:'b',name:'S',email:'a@example.com'},{id:'c',name:'S',email:'b@example.com',handle:'https://www.instagram.com/testname?x=1'},{id:'d',name:'S'},{id:'e',name:'S'}];
 const g=groupApps(apps);assert.equal(g.length,4);assert.equal(g.filter(x=>x.conflict).length,2);assert.deepEqual(g.map(x=>x.records.length),[2,1,1,1]);
 assert.equal(socialKey('https://instagram.com/p/abc'),'');assert.equal(socialKey('https://youtube.com/@creator'),'yt:@creator');
 assert.equal(town({city:'Himachal Pradesh'}),'');assert.equal(town({city:'Almora'}),'Almora');
});
test('only actual active verified profiles count; paid, pending and approved never conflated',()=>{
 const apps=[{id:'a',email:'a@example.com',name:'A',city:'Almora'},{id:'b',email:'b@example.com',name:'B',city:'Almora'}];
 const identities=[{uid:'a',email:'a@example.com',emailVerified:true,registered:true},{uid:'b',email:'b@example.com',emailVerified:true,registered:true}];
 const profiles=[{uid:'a',content:[{}]},{uid:'b',content:[]}];
 const ledger={a:{referralCode:'codeA',referralActive:true,verifiedSales:2,verifiedClicks:5,pendingCommission:30,approvedCommission:20,paidCommission:10},b:{referralCode:'codeB',referralActive:false,verifiedSales:1,approvedCommission:5}};
 const x=buildSummary({...base,apps,identities,profiles,ledger,submissions:[{}]});
 assert.equal(x.active,1);assert.equal(x.content,2);assert.deepEqual(x.sums,{sales:3,clicks:5,pending:30,approved:25,paid:10});
 assert.equal(x.queue[0].name,'A');assert.ok(!JSON.stringify(x.queue).includes('@example.com'));
});
