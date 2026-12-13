/* Admin-only rate-card extraction. Single static PNG/JPEG page; no contracts or personal data.
   Never stores originals/results in RoamWise storage, never publishes rates. */
import {CORS} from '../lib/http.js';
import {parseServiceAccount} from '../lib/service-account.js';
import {requireAdmin} from './push.js';
import {grantConfig,grantLedger} from '../lib/sarvam-startup-budget.js';

const MAX=3*1024*1024;
const ID=/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const json=(o,s=200)=>new Response(JSON.stringify(o),{status:s,headers:{...CORS,'Content-Type':'application/json','Cache-Control':'private, no-store'}});
const field=(description)=>({type:'string',description:description+'; copy exactly as printed; leave empty when absent. Never infer.'});
export const RATE_SCHEMA={type:'object',properties:{
  property_name:field('Property or hotel name'),
  locality:field('Property location'),
  currency:field('Printed currency'),
  validity:field('Printed rate validity dates or season'),
  rate_rows:{type:'array',items:{type:'object',properties:{
    room_type:field('Room or package name'),rate:field('Printed price including any range'),
    rate_basis:field('Per night, room, person or package as printed'),
    meal_plan:field('Included meals'),occupancy:field('Occupancy or guest count'),
    tax:field('Tax inclusion or exclusion'),conditions:field('Restrictions and date conditions')
  }}},
  cancellation:field('Cancellation terms'), inclusions:field('Other explicitly stated inclusions')
}};
export function imageType(a){
  if(a.length<24||a.length>MAX)return '';
  // Reject PNG animation chunks. A valid static image must end at IEND.
  if([137,80,78,71,13,10,26,10].every((x,i)=>a[i]===x)){
    const d=new DataView(a.buffer,a.byteOffset,a.byteLength);
    if(d.getUint32(8)!==13||String.fromCharCode(...a.slice(12,16))!=='IHDR')return '';
    const w=d.getUint32(16),h=d.getUint32(20);
    if(!w||!h||w*h>24000000)return '';
    let p=8,seenData=false;
    while(p+12<=a.length){
      const n=d.getUint32(p),t=String.fromCharCode(...a.slice(p+4,p+8));
      if(n>a.length-p-12||['acTL','fcTL','fdAT'].includes(t))return '';
      if(t==='IDAT')seenData=true;
      p+=12+n;
      if(t==='IEND')return n===0&&p===a.length&&seenData?'image/png':'';
    }
    return '';
  }
  // Only one JPEG SOI/EOI image. Reject MPO multi-picture files and trailing payload.
  if(a[0]===255&&a[1]===216&&a[a.length-2]===255&&a[a.length-1]===217){
    let p=2;
    while(p+4<a.length&&a[p]===255){
      while(a[p]===255)p++;
      const marker=a[p++];
      if(marker===218){
        for(let i=p;i<a.length-2;i++)if(a[i]===255&&(a[i+1]===216||a[i+1]===217))return '';
        return 'image/jpeg';
      }
      if(marker===216||marker===217||p+2>a.length)return '';
      const n=(a[p]<<8)|a[p+1];if(n<2||p+n>a.length)return '';
      if(marker===226&&String.fromCharCode(...a.slice(p+2,p+6))==='MPF\0')return '';
      p+=n;
    }
  }
  return '';
}
async function readImage(request){
  const reader=request.body?.getReader();if(!reader)throw Error('no_body');
  let size=0,chunks=[];
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX){await reader.cancel();throw Error('too_large');}chunks.push(value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return bytes;
}
async function signature(env,value){
  const k=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.SARVAM_STARTUP_KEY),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',k,new TextEncoder().encode('rw-rate-card-v1:'+value))),b=>b.toString(16).padStart(2,'0')).join('');
}
function equal(a,b){if(a.length!==b.length)return false;let d=0;for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i);return d===0;}
async function vendor(env,path,method,body,fetcher,idem){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  try{
    const headers={'api-subscription-key':env.SARVAM_STARTUP_KEY};if(idem)headers['Idempotency-Key']=idem;
    const r=await fetcher('https://api.sarvam.ai/doc-ai/v1/job/'+path,{method,headers,body,redirect:'error',signal:ctl.signal});
    if([401,402,403].includes(r.status))await grantLedger(env,{op:'pause'});
    if(!r.ok)throw Error('document_provider_unavailable');
    return await r.json();
  }finally{clearTimeout(timer);}
}
export async function handleRateCard(request,env,path,deps={}){
  try{
    const origin=request.headers.get('Origin');
    if(origin&&!['https://roamwise.co.in','https://www.roamwise.co.in'].includes(origin))return json({error:'origin'},403);
    const auth=await (deps.admin||requireAdmin)(request,env,parseServiceAccount(env).project_id);
    if(auth.error)return json({error:'admin_only'},403);
    if(env.SARVAM_DOCUMENT_ENABLED!=='true'||!env.SARVAM_STARTUP_KEY)return json({error:'document_pilot_off'},503);
    const op=path.split('/').pop(),url=new URL(request.url),fetcher=deps.fetch||fetch;
    if(op==='submit'&&request.method==='POST'){
      if(!grantConfig(env).active)return json({error:'grant_inactive'},503);
      if(request.headers.get('X-Editorial-Consent')!=='public-rate-card')return json({error:'consent_required'},400);
      const bytes=await readImage(request),type=imageType(bytes);if(!type)return json({error:'static_single_page_image_required'},400);
      const lang=url.searchParams.get('lang')==='hi-IN'?'hi-IN':'en-IN';
      const idem=crypto.randomUUID();
      const form=new FormData();form.append('file',new Blob([bytes],{type}),type==='image/png'?'rate-card.png':'rate-card.jpg');
      form.append('schema',JSON.stringify(RATE_SCHEMA));form.append('language',lang);form.append('output_format','json');form.append('mode','basic');
      const reserved=await grantLedger(env,{op:'reserve',uid:auth.uid,kind:'document',amount:125,admin:true});
      if(!reserved.ok)return json({error:'grant_limit'},429);
      const out=await vendor(env,'extract','POST',form,fetcher,idem);
      if(!ID.test(String(out.job_id||'')))throw Error('job_id');
      const expiry=Date.now()+86400000,claim=out.job_id+'.'+expiry;
      return json({job:claim+'.'+await signature(env,auth.uid+':'+claim),status:'pending',reservedPaise:125,reviewRequired:true});
    }
    if(op==='status'&&request.method==='GET'){
      const token=url.searchParams.get('job')||'',parts=token.split('.');
      if(parts.length!==3||!ID.test(parts[0])||!/^\d{13}$/.test(parts[1])||Number(parts[1])<=Date.now()||!equal(parts[2],await signature(env,auth.uid+':'+parts.slice(0,2).join('.'))))return json({error:'invalid_job'},400);
      const id=parts[0],out=await vendor(env,id+'/status','GET',undefined,fetcher);
      const status=String(out.status||'unknown');
      if(!['completed','partially_completed'].includes(status))return json({status,reviewRequired:true});
      const result=await vendor(env,id+'/results','GET',undefined,fetcher);
      return json({status,result:result.result??null,annotations:result.annotations??null,reviewRequired:true});
    }
    return json({error:'not_found'},404);
  }catch(e){return json({error:'document_unavailable'},503);}
}
