import test from 'node:test';
import assert from 'node:assert/strict';
import {buildOpenAIFeed,openAIFeedResponse} from '../worker/lib/shop-openai-feed.js';
import {runCommercePreview,validateCommerceArgs} from '../worker/lib/roamwise-commerce-preview.js';
const p={id:'auto-20261206-drop-monkey--hd',name:'Monkey hoodie',description:'Pahadi design',type:'Hoodie',image:'https://roamwise-api.founder-f53.workers.dev/media/r2/shop/designs/monkey/mockup.jpg',pricePaise:89900,variants:[{id:'black-m',label:'Black · M'},{id:'black-l',label:'Black · L'}],maxQty:50};
const pub={checkoutOpen:true,products:[p,{...p,id:'private-book',name:'Other item'}]};
const verified={products:[{id:p.id,fulfilment:'qikink',qikinkSku:'private'}]};
test('merchant feed is variant-specific, discovery-only, no private SKU, honest availability',()=>{
 const rows=buildOpenAIFeed(pub,verified).trim().split('\n').map(JSON.parse);
 assert.equal(rows.length,2);assert.equal(rows[0].price,'899.00 INR');assert.equal(rows[0].availability,'unknown');assert.equal(rows[0].group_id,p.id);assert.notEqual(rows[0].item_id,rows[1].item_id);assert.match(rows[0].url,/variant=black-m/);assert.ok(!JSON.stringify(rows).includes('qikinkSku'));assert.equal(rows[0].store_country,'IN');
 assert.match(buildOpenAIFeed({...pub,checkoutOpen:false},verified),/out_of_stock/);
});
test('empty or failed feed fails closed',async()=>{const r=await openAIFeedResponse(new Request('https://example.test'),{},async()=>Response.json({products:[]}),async()=>verified);assert.equal(r.status,503);});
test('MCP searches beyond initial items, with price cap and exact product links',async()=>{
 const products=Array.from({length:30},(_,i)=>({...p,id:'other-'+i,name:'Plain tee',description:'Cotton',type:'Tee'})).concat(p);
 const r=await runCommercePreview('browse_roamwise_shop',{q:'monkey hoodies',maxPricePaise:90000},{},{shopCatalogue:async()=>Response.json({products,checkoutOpen:true})});
 assert.equal(r.totalMatches,1);assert.equal(r.products[0].id,p.id);assert.match(r.products[0].url,/buy=auto-/);assert.equal(r.products[0].maxQty,10);assert.equal(validateCommerceArgs('browse_roamwise_shop',{limit:25}),false);assert.equal(validateCommerceArgs('browse_roamwise_shop',{limit:24}),true);
});
