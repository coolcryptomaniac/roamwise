/* Private, opt-in alert subscriptions. This module does not deploy, provision or send
 * unless the founder explicitly enables tripSafetyEmailMode=live AFTER staging review.
 * No arbitrary destination emails; only verified Firebase account email at send time. */
import { json } from '../lib/http.js';
import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
import { getServiceAccountAccessToken, parseServiceAccount } from '../lib/service-account.js';
import { getDoc, updateDoc, deleteDocument, listDocs, queryBeforeTimestamp, createDocIfAbsent } from '../lib/firestore-rest.js';
import { mailerKind, sendMail } from '../lib/mailer.js';
import { signUnsub, verifyUnsub } from '../lib/reminder-core.js';
import { validEmail, parseFeed } from '../lib/advisory-alerts-core.js';
import { cell } from '../lib/live-core.js';
import { metForecast } from './live.js';
import { safeUid, normalizeSubscription, validSubscription, redactedSubscription, officialAdvisories, weatherAlerts, alertEmail, relevantCapLinks, parseCap, capAlerts, choicePrompt, DAY, HOUR } from '../lib/trip-alert-core.js';
import { sha256Hex } from '../lib/rate-limit.js';
import { requireAdmin } from './push.js';

const PREFS='tripSafetyEmails', MARKS='tripSafetyEmailMarks';
const API='https://roamwise-api.founder-f53.workers.dev';
const FEED='https://roamwise.co.in/data/conditions.json';
const MODE='config/tripNotifySettings';
const MAX_SCAN=100, MAX_SEND=2, MAX_CELLS=3, MAX_CHECKS=6, MAX_CLEAN=2;
const CAP_CACHE='trip-safety:cap-cache:v1';
function reply(data,status=200){ const r=json(data,status);r.headers.set('Cache-Control','private, no-store');return r; }
function depsFor(env) {
  const p=parseServiceAccount(env).project_id;
  let token;
  const t=async()=>token||(token=await getServiceAccountAccessToken(env));
  return {
    verify:x=>verifyFirebaseIdToken(x,p),
    get:async path=>getDoc(env,await t(),p,path),
    put:async(path,v)=>updateDoc(env,await t(),p,path,v),
    remove:async path=>deleteDocument(env,await t(),p,path),
    list:async(col,max)=>listDocs(env,await t(),p,col,max),
    expired:async(col,now,field='expiresAt')=>queryBeforeTimestamp(env,await t(),p,col,field,new Date(now).toISOString(),MAX_CLEAN),
    claim:async(id,v)=>createDocIfAbsent(env,await t(),p,MARKS,id,v),
    cleanup:async (row,col,field,now)=>{
      // Conditional cleanup cannot recreate a recently deleted subscription or remove an edited trip.
      const path=col+'/'+row.id;
      const url='https://firestore.googleapis.com/v1/projects/'+encodeURIComponent(p)+'/databases/(default)/documents/'+path;
      const headers={authorization:'Bearer '+await t(),'content-type':'application/json'};
      const fresh=await fetch(url,{headers});
      if(fresh.status===404)return false;
      if(!fresh.ok)throw new Error('cleanup_read');
      const doc=await fresh.json(), deadline=Date.parse(doc.fields?.[field]?.timestampValue);
      if(!doc.updateTime||!Number.isFinite(deadline)||deadline>now)return false;
      const pre='currentDocument.updateTime='+encodeURIComponent(doc.updateTime);
      const clear=field==='currentUntil';
      const r=await fetch(url+'?'+pre+(clear?'&updateMask.fieldPaths=currentCell&updateMask.fieldPaths=currentUntil':''),{
        method:clear?'PATCH':'DELETE',headers,...(clear?{body:JSON.stringify({fields:{currentCell:{nullValue:null},currentUntil:{nullValue:null}}})}:{})});
      if([404,409,412].includes(r.status))return false;
      if(!r.ok)throw new Error('cleanup_write');
      return true;
    },
    lookup:async uid=>{
      const authToken=await getServiceAccountAccessToken(env,'https://www.googleapis.com/auth/cloud-platform');
      const r=await fetch('https://identitytoolkit.googleapis.com/v1/projects/'+encodeURIComponent(p)+'/accounts:lookup',{method:'POST',headers:{authorization:'Bearer '+authToken,'content-type':'application/json'},body:JSON.stringify({localId:[uid]})});
      if(!r.ok) return null;
      const u=((await r.json()).users||[]).find(x=>x.localId===uid);
      return u && u.emailVerified===true && !u.disabled && validEmail(u.email) ? u.email : null;
    },
    feed:async()=>{const r=await fetch(FEED,{cf:{cacheTtl:300}});return r.ok?parseFeed(await r.json()):null;},
    forecast:p=>metForecast(cell(p.lat,p.lon)),
    cap:async (subscriptions,now)=>{
      if(!env.RW_KV)return [];
      const snap=await env.RW_KV.get('live:alerts:v1','json');
      const links=relevantCapLinks(snap,subscriptions,now,4);
      if(!links.length)return [];
      const old=await env.RW_KV.get(CAP_CACHE,'json')||{}, cache={}, out=[];
      for(const url of links){
        try{
          const prev=old[url],headers={'User-Agent':'RoamWise/1.0 (+https://roamwise.co.in; support@roamwise.co.in)',Accept:'application/xml,text/xml'};
          if(prev?.etag)headers['If-None-Match']=prev.etag;
          const r=await fetch(url,{headers,redirect:'error'});
          let xml,etag;
          if(r.status===304&&prev){xml=prev.xml;etag=prev.etag;}
          else if(r.ok){xml=await r.text();etag=r.headers.get('ETag');}
          else continue;
          if(xml.length>160000)continue;
          const parsed=parseCap(xml,url,now);
          if(parsed)out.push(parsed);
          if(etag)cache[url]={xml,etag};
        }catch(_){/* no stale XML fallback after provider failure */}
      }
      // One consolidated cache write per hour, not one per recipient or message.
      if(Object.keys(cache).length)await env.RW_KV.put(CAP_CACHE,JSON.stringify(cache),{expirationTtl:2*86400});
      return out;
    },
    // Explicit pilot gate; no paid generation is enabled now. Use just one source-only
    // classification per run, and never allow model output to create/cancel a warning.
    suggest:async alert=>{
      if(env.BASIC_AI_ENABLED!=='true'||!env.AI||typeof env.AI.run!=='function'||!env.WORKERS_AI_MODEL)return null;
      const out=await env.AI.run(env.WORKERS_AI_MODEL,{messages:[{role:'system',content:'Return only one allowed identifier.'},{role:'user',content:choicePrompt(alert)}],max_tokens:12});
      return typeof out?.response==='string'?out.response:null;
    },
    mail:m=>sendMail(env,{...m,channel:'manual'}), mailer:()=>env.GMAIL_RELAY_URL&&env.GMAIL_RELAY_SECRET&&mailerKind(env,{channel:'manual'})==='gmail'
  };
}
const optPath=uid=>PREFS+'/'+uid;
function unsubPage(message, status=200, form=false) {
  // GET never changes consent: mail scanners prefetch links.
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>RoamWise travel emails</title><main><h1>Travel safety emails</h1><p>'+message+'</p>'+(form?'<form method="post"><button>Stop travel safety emails</button></form>':'')+'</main></html>',{status,headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'private, no-store','Referrer-Policy':'no-referrer','Content-Security-Policy':"default-src 'none'; form-action 'self'; frame-ancestors 'none'"}});
}
export async function handleTripAlertEmail(request,env,path, injected=null,now=Date.now()) {
  let d;try{d=injected||depsFor(env);}catch(_){return reply({error:'unavailable'},503);}
  try {
    if(path==='travel-alerts/unsubscribe'){
      const q=new URL(request.url).searchParams, uid=q.get('u');
      if(!safeUid(uid)||!await verifyUnsub(env.EMAIL_UNSUB_SECRET,'trip-safety:'+uid,q.get('t')))return unsubPage('Invalid unsubscribe link.',400);
      if(request.method==='GET')return unsubPage('Confirm to stop only date-based travel safety emails. Your other RoamWise preferences are unchanged.',200,true);
      if(request.method!=='POST')return unsubPage('Not found.',405);
      await d.remove(optPath(uid));return unsubPage('Your trip alert subscription has been removed.');
    }
    const match=/^Bearer (\S+)$/.exec(request.headers.get('Authorization')||'');
    let claims;try{claims=match&&await d.verify(match[1]);}catch(_){claims=null;}
    if(!safeUid(claims?.uid)||claims.email_verified!==true)return reply({error:'verified_sign_in_required'},401);
    const uid=claims.uid, key=optPath(uid);
    if(request.method==='GET')return reply({subscription:redactedSubscription(await d.get(key),now)});
    if(request.method==='DELETE'){await d.remove(key);return reply({subscription:null});}
    if(request.method!=='POST')return reply({error:'method'},405);
    const raw=await request.text();if(raw.length>4000)return reply({error:'too_large'},413);
    let b;try{b=JSON.parse(raw);}catch(_){return reply({error:'bad_json'},400);}
    const s=normalizeSubscription(b,now);
    if(!s)return reply({error:'invalid_subscription'},400);
    // A new subscription replaces all previous fields. No profile email, arbitrary UID or exact GPS retained.
    await d.put(key,s);
    return reply({subscription:redactedSubscription(s,now)});
  }catch(_){return reply({error:'temporary_unavailable'},503);}
}

/* This preview intentionally sends nothing by default. Hourly job shares the existing
 * mailer and source cache. A verified opt-in record is reloaded before delivery. */
export async function runTripAlertEmails(env,{now=Date.now(),dry=true,deps=null,preview=false}={}){
  const report={dry,scanned:0,matched:0,sent:0,failed:0,expired:0,locationErased:0};
  const d=deps||depsFor(env), cfg=await d.get(MODE);
  const mode=cfg?.tripSafetyEmailMode;
  const live=mode==='live' && !dry && !!env.EMAIL_UNSUB_SECRET && !!d.mailer();
  report.dry=!live;
  // Preview still performs no cleanup writes. Hourly production invocation can clear data while delivery is disabled.
  if(!dry){
    for(const row of await d.expired(PREFS,now)){if(await d.cleanup(row,PREFS,'expiresAt',now))report.expired++;}
    for(const row of await d.expired(MARKS,now)){await d.cleanup(row,MARKS,'expiresAt',now);}
    for(const row of await d.expired(PREFS,now,'currentUntil')){
      if(await d.cleanup(row,PREFS,'currentUntil',now))report.locationErased++;
    }
  }
  if(!preview&&mode!=='live'&&mode!=='preview')return {...report,off:true};
  const rows=await d.list(PREFS,MAX_SCAN+1);
  if(rows.length>MAX_SCAN)return {...report,paused:'pilot_capacity_exceeded'}; // do not silently starve users
  const feed=await d.feed().catch(()=>null), cache=new Map();
  const caps=d.cap?await d.cap(rows,now).catch(()=>[]):[];
  async function forecast(p){
    if(!p)return null;
    const c=cell(p.lat,p.lon);if(!c)return null;
    if(!cache.has(c.key)){
      if(cache.size>=MAX_CELLS){report.forecastDeferred=true;return null;}
      cache.set(c.key,d.forecast(p).catch(()=>null));
    }return cache.get(c.key);
  }
  // Rotate scan ordering each hour, so the forecast cell budget does not always favour the first accounts.
  const shift=rows.length?Math.floor(now/HOUR)%rows.length:0;
  let aiUsed=false, checks=0;
  for(const row of rows.slice(shift).concat(rows.slice(0,shift))){
    if(checks>=MAX_CHECKS){report.backpressure=true;break;}
    if(!safeUid(row.id))continue;
    report.scanned++;
    const s=row; // list snapshot; authoritative consent is re-read before every delivery
    if(!validSubscription(s,now))continue;
    const candidates=[...capAlerts(caps,s,now),...officialAdvisories(feed,s,now)];
    // Nearby forecast covers only next 5 days so skip out-of-window lookups.
    if(Date.parse(s.start+'T00:00:00Z')<=now+5*DAY && s.destinationCell)
      candidates.push(...weatherAlerts(s,await forecast(s.destinationCell),'destination',now));
    if(s.currentCell&&Date.parse(s.currentUntil)>now)
      candidates.push(...weatherAlerts(s,await forecast(s.currentCell),'current',now));
    const seen=new Set();
    for(const a of candidates){
      if(seen.has(a.key))continue;seen.add(a.key);
      if(checks>=MAX_CHECKS){report.backpressure=true;break;}
      checks++;
      const id=await sha256Hex(row.id+'|'+a.key);
      if(await d.get(MARKS+'/'+id))continue;
      report.matched++;
      if(!live || report.sent+report.failed>=MAX_SEND)continue;
      const email=await d.lookup(row.id);
      if(!email)continue; // IAM unavailable, unverified or disabled identity: fail closed
      const latest=await d.get(optPath(row.id));
      if(!validSubscription(latest,now)||latest.consentAt!==s.consentAt)continue;
      const stopUrl=API+'/travel-alerts/unsubscribe?u='+encodeURIComponent(row.id)+'&t='+await signUnsub(env.EMAIL_UNSUB_SECRET,'trip-safety:'+row.id);
      // Atomic pre-send claim. An uncertain provider failure remains claimed (never replay automatically).
      if(!await d.claim(id,{expiresAt:new Date(now+120*DAY)}))continue;
      // Avoid sending if a stop/replacement raced the claims lookup.
      const final=await d.get(optPath(row.id));
      if(!validSubscription(final,now)||final.consentAt!==s.consentAt)continue;
      let choice=null;
      // Never send user-specific forecasts/current location or destination to the model.
      if(!aiUsed&&cfg?.tripSafetyAI===true&&d.suggest&&!a.key.startsWith('forecast:')){aiUsed=true;choice=await d.suggest(a).catch(()=>null);}
      if(choice){const finalAI=await d.get(optPath(row.id));if(!validSubscription(finalAI,now)||finalAI.consentAt!==s.consentAt)continue;}
      const r=await d.mail({...alertEmail(a,stopUrl,choice),to:email});
      if(r.ok)report.sent++;
      else if(r.reason==='cap'||r.reason==='not_configured'){await d.remove(MARKS+'/'+id);return {...report,deferred:true};}
      else report.failed++;
    }
  }
  return report;
}

export async function previewTripAlertEmails(request,env){
  if(request.method!=='POST')return reply({error:'method'},405);
  try{
    const gate=await requireAdmin(request,env,parseServiceAccount(env).project_id);
    if(gate.error)return gate.error;
    return reply(await runTripAlertEmails(env,{dry:true,preview:true}));
  }catch(_){return reply({error:'temporary_unavailable'},503);}
}
