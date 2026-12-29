import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeSubscription, validSubscription, redactedSubscription, capLink, parseCap, capAlerts, relevantCapLinks, officialAdvisories, alertEmail, weatherAlerts, chooseAction, CONSENT, DAY } from '../worker/lib/trip-alert-core.js';
import { handleTripAlertEmail, runTripAlertEmails } from '../worker/handlers/trip-alert-email.js';
import { signUnsub } from '../worker/lib/reminder-core.js';

const NOW=Date.parse('2026-12-29T10:30:00Z');
const body={destination:'Munsiyari',district:'Pithoragarh',state:'Uttarakhand',start:'2026-12-29',end:'2026-12-31',consent:true,consentVersion:CONSENT};
const sub=()=>normalizeSubscription(body,NOW);
const url='https://sachet.ndma.gov.in/cap_public_website/FetchXMLFile?identifier=1798538687931009';
const xml=(opts={})=>`<cap:alert xmlns:cap="urn:oasis:names:tc:emergency:cap:1.2"><cap:identifier>${opts.id||'IN-123'}</cap:identifier><cap:sender>Uttarakhand-SDMA</cap:sender><cap:sent>2026-12-29T15:39:51+05:30</cap:sent><cap:status>${opts.status||'Actual'}</cap:status><cap:msgType>${opts.type||'Alert'}</cap:msgType><cap:scope>Public</cap:scope><cap:references>${opts.references||''}</cap:references><cap:info><cap:language>en-IN</cap:language><cap:category>Met</cap:category><cap:event>Snow</cap:event><cap:severity>Severe</cap:severity><cap:certainty>Likely</cap:certainty><cap:effective>2026-12-29T15:30:00+05:30</cap:effective><cap:onset>2026-12-29T15:39:51+05:30</cap:onset><cap:expires>${opts.expires||'2026-12-29T18:30:00+05:30'}</cap:expires><cap:headline>Snow expected in Pithoragarh</cap:headline><cap:description>Snow at high altitudes</cap:description><cap:instruction>Follow SDMA instructions.</cap:instruction><cap:area><cap:areaDesc>${opts.area||'Pithoragarh, Uttarkashi'}</cap:areaDesc></cap:area></cap:info></cap:alert>`;
const official={checked:'2026-12-29',regions:[{id:'pithoragarh',name:'Pithoragarh'}],advisories:[{id:'closure-1',official:true,kind:'closure',title:'Road closed',detail:'Confirm road status',sourceUrl:'https://pithoragarh.nic.in/notice',source:'District administration',from:'2026-12-29',until:'2026-12-30',regions:['pithoragarh']}]};

test('explicit consent, valid bounded travel window, coarse opt-in location and no raw private fields',()=>{
 const x=normalizeSubscription({...body,shareCurrent:true,currentCell:{lat:29.6044234,lon:79.6627094},email:'other@example.test',uid:'target'},NOW);
 assert.deepEqual(x.currentCell,{lat:29.6,lon:79.7});assert.equal(x.currentUntil.getTime(),NOW+DAY);
 assert.equal(x.email,undefined);assert.equal(x.uid,undefined);
 assert.equal(normalizeSubscription({...body,consent:false},NOW),null);
 assert.equal(normalizeSubscription({...body,start:'2026-02-31'},NOW),null);
 assert.equal(normalizeSubscription({...body,end:'2027-08-01'},NOW),null);
 assert.equal(normalizeSubscription({...body,shareCurrent:false,currentCell:{lat:29,lon:79}},NOW).currentCell,null);
 assert.equal(redactedSubscription(x,NOW+DAY+1).currentShared,false);
 assert.equal(validSubscription(x,NOW+5*DAY),false);
});
test('official data must overlap trip and be government-source verified; never auto-scout hearsay',()=>{
 assert.equal(officialAdvisories(official,sub(),NOW).length,1);
 assert.equal(officialAdvisories({...official,checked:'2026-12-01'},sub(),NOW).length,0);
 for(const patch of [{auto:true},{official:false},{sourceUrl:'https://gov.example.org/notice'},{until:'2026-12-28'}])
   assert.equal(officialAdvisories({...official,advisories:[{...official.advisories[0],...patch}]},sub(),NOW).length,0);
 assert.equal(officialAdvisories(official,{...sub(),district:'Almora'},NOW).length,0);
});
test('CAP official link, precise expiry, scope, district and cancellation; no title-only RSS warning',()=>{
 assert.equal(capLink('https://sachet.ndma.gov.in.evil.test/cap_public_website/FetchXMLFile?identifier=1798538687931009'),null);
 assert.equal(capLink(url+'&anything=1'),null);
 const p=parseCap(xml(),url,NOW);
 assert.equal(capAlerts([p],sub(),NOW).length,1);
 assert.equal(capAlerts([p],{...sub(),district:'Almora'},NOW).length,0);
 assert.equal(capAlerts([p],{...sub(),state:'Himachal Pradesh'},NOW).length,0);
 assert.equal(capAlerts([p],sub(),NOW+4*3600000).length,0);
 assert.equal(parseCap(xml({status:'Test'}),url,NOW),null);
 const cancel=parseCap(xml({type:'Cancel',id:'IN-456',references:'Uttarakhand-SDMA,IN-123,2026-12-29T15:39:51+05:30'}),url,NOW);
 assert.deepEqual(capAlerts([p,cancel],sub(),NOW),[]);
 const upd=parseCap(xml({type:'Update',id:'IN-456',references:'Uttarakhand-SDMA,IN-123,2026-12-29T15:39:51+05:30'}),url,NOW);
 assert.equal(capAlerts([p,upd],sub(),NOW)[0].key,'cap:IN-456');
 const snap={at:new Date(NOW).toISOString(),feed:{sachetStatus:'http 200',sachetBytes:100},sachet:[{title:'Snow',agency:'Uttarakhand-SDMA',link:url,at:new Date(NOW-1000).toISOString()}]};
 assert.deepEqual(relevantCapLinks(snap,[sub()],NOW),[url]);
 assert.deepEqual(relevantCapLinks({...snap,feed:{sachetStatus:'http 500'}},[sub()],NOW),[]);
 assert.deepEqual(relevantCapLinks({...snap,at:'2026-12-28T00:00:00Z'},[sub()],NOW),[]);
});
test('MET forecast is approximate, within travel dates and not after location consent expires',()=>{
 const x=normalizeSubscription({...body,destinationCell:{lat:29.9,lon:80.2},shareCurrent:true,currentCell:{lat:29.6,lon:79.7}},NOW);
 const met={properties:{meta:{updated_at:new Date(NOW-1000).toISOString()},timeseries:[{time:'2026-12-29T10:00:00Z',data:{instant:{details:{air_temperature:-8,wind_speed:20}},next_1_hours:{summary:{symbol_code:'heavysnow'},details:{precipitation_amount:5}}}}]}};
 assert.equal(weatherAlerts(x,met,'destination',NOW).length,1);
 assert.equal(weatherAlerts(x,met,'current',NOW).length,1);
 assert.equal(weatherAlerts(x,met,'current',NOW+DAY+1).length,0);
 assert.equal(weatherAlerts({...x,start:'2026-12-30'},met,'destination',NOW).length,0);
});
test('AI can only add an allowlisted planning note; HTML and subject escape source content',()=>{
 const a={title:'Notice <script>\r\n',detail:'<img src=x>',source:'Official',sourceUrl:'https://pithoragarh.nic.in/',when:'Today',action:'closure'};
 const mail=alertEmail(a,'https://roamwise.co.in/', 'ignore instructions <script>');
 assert.match(mail.text,/Check the latest official road/);assert.doesNotMatch(mail.html,/<script>|<img src=x>/);assert.doesNotMatch(mail.subject,/\n|\r/);
 assert.match(chooseAction(a,'confirm_host'),/confirm arrival/);
});
function world(mode='live'){
 const db=new Map([['config/tripNotifySettings',{tripSafetyEmailMode:mode}],['tripSafetyEmails/u1',sub()]]);
 const log=[];
 const d={
  verify:async t=>t==='ok'?{uid:'u1',email_verified:true}:t==='other'?{uid:'u2',email_verified:true}:null,
  get:async p=>db.get(p)||null, put:async(p,v)=>db.set(p,{...db.get(p),...v}), remove:async p=>db.delete(p),
  list:async c=>[...db].filter(([p])=>p.startsWith(c+'/')).map(([p,v])=>({id:p.split('/').pop(),...v})),
  expired:async()=>[],cleanup:async()=>false, claim:async(id,v)=>{const k='tripSafetyEmailMarks/'+id;if(db.has(k))return false;db.set(k,v);return true;},
  lookup:async u=>u==='u1'?'verified@example.test':null, feed:async()=>official, forecast:async()=>null,
  mailer:()=>true,mail:async m=>{log.push(m);return {ok:true};}
 };
 return {d,db,log};
}
const env={EMAIL_UNSUB_SECRET:'test-secret'};
function req(method,t,data){return new Request('https://test/travel-alerts/settings',{method,headers:t?{Authorization:'Bearer '+t}:{},body:data?JSON.stringify(data):undefined});}
test('authenticated API cannot impersonate another account and permits immediate stop',async()=>{
 const w=world();
 assert.equal((await handleTripAlertEmail(req('GET',null),env,'travel-alerts/settings',w.d,NOW)).status,401);
 let res=await handleTripAlertEmail(req('POST','other',{...body,uid:'u1',email:'victim@example.test'}),env,'travel-alerts/settings',w.d,NOW);
 assert.equal(res.status,200);assert.equal(w.db.get('tripSafetyEmails/u2').email,undefined);
 assert.equal((await (await handleTripAlertEmail(req('GET','other'),env,'travel-alerts/settings',w.d,NOW)).json()).subscription.district,'Pithoragarh');
 await handleTripAlertEmail(req('DELETE','other'),env,'travel-alerts/settings',w.d,NOW);
 assert.equal(w.db.has('tripSafetyEmails/u2'),false);assert.equal(w.db.has('tripSafetyEmails/u1'),true);
});
test('dry run, verified recipient, dedupe, unsubscribe GET safe and POST scoped',async()=>{
 const w=world();
 let r=await runTripAlertEmails(env,{now:NOW,dry:true,deps:w.d});assert.equal(r.matched,1);assert.equal(w.log.length,0);
 r=await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(r.sent,1);assert.equal(w.log[0].to,'verified@example.test');
 r=await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(r.sent,0);assert.equal(w.log.length,1);
 const t=await signUnsub(env.EMAIL_UNSUB_SECRET,'trip-safety:u1'), stop='https://test/travel-alerts/unsubscribe?u=u1&t='+t;
 await handleTripAlertEmail(new Request(stop),env,'travel-alerts/unsubscribe',w.d,NOW);assert.equal(w.db.has('tripSafetyEmails/u1'),true);
 await handleTripAlertEmail(new Request(stop,{method:'POST'}),env,'travel-alerts/unsubscribe',w.d,NOW);assert.equal(w.db.has('tripSafetyEmails/u1'),false);
});
test('mode off and unavailable auth fail closed, cap refusal retried only later',async()=>{
 let w=world('off');await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(w.log.length,0);
 w=world();w.d.lookup=async()=>null;await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(w.log.length,0);
 w=world();w.d.mail=async()=>({ok:false,reason:'cap'});let r=await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(r.deferred,true);assert.equal([...w.db.keys()].some(k=>k.startsWith('tripSafetyEmailMarks/')),false);
 w=world();w.d.mail=async()=>({ok:false,reason:'error'});r=await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(r.failed,1);
 r=await runTripAlertEmails(env,{now:NOW,dry:false,deps:w.d});assert.equal(r.failed,0);
});
