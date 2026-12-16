/* Authenticated grant pilot. No provider credentials or raw vendor errors in responses. */
import {CORS} from '../lib/http.js';
import {verifyFirebaseIdToken} from '../lib/firebase-verify.js';
import {parseServiceAccount} from '../lib/service-account.js';
import {requireAdmin} from './push.js';
import {readOperations} from '../lib/sarvam-operations.js';
import {grantConfig,grantLedger,quotePaise} from '../lib/sarvam-startup-budget.js';
const LANGS=new Set('en hi kn ta te bn mr ml gu pa od'.split(' ').map(x=>x+'-IN'));
const reply=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{...CORS,'Content-Type':'application/json','Cache-Control':'private, no-store'}});
const voices={ 'hi-IN':'kavya_hi_conversational','en-IN':'deven_en_conversation' };
export function wavSeconds(bytes){
  // Canonical PCM16 mono 16 kHz WAV (44-byte header). Never trust a client duration.
  if(bytes.length<46||bytes.length>480044)return 0;
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  const tag=(offset,s)=>[...s].every((c,i)=>bytes[offset+i]===c.charCodeAt(0));
  if(!tag(0,'RIFF')||!tag(8,'WAVE')||!tag(12,'fmt ')||!tag(36,'data')||
    d.getUint32(4,true)!==bytes.length-8||d.getUint32(16,true)!==16||
    d.getUint16(20,true)!==1||d.getUint16(22,true)!==1||d.getUint32(24,true)!==16000||
    d.getUint32(28,true)!==32000||d.getUint16(32,true)!==2||d.getUint16(34,true)!==16||
    d.getUint32(40,true)!==bytes.length-44||(bytes.length-44)%2)return 0;
  return Math.ceil((bytes.length-44)/32000);
}
async function boundedJson(request){
  const reader=request.body?.getReader();if(!reader)throw Error('missing_body');
  let n=0,parts=[];try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>650000){await reader.cancel();throw Error('too_large');}parts.push(value);}}
  finally{reader.releaseLock();}
  const all=new Uint8Array(n);let off=0;for(const p of parts){all.set(p,off);off+=p.length;}
  return JSON.parse(new TextDecoder().decode(all));
}
async function vendor(env,path,body,form=false,fetcher=fetch){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),20000);
  try{
    const headers={'api-subscription-key':env.SARVAM_STARTUP_KEY};
    if(!form)headers['Content-Type']='application/json';
    const r=await fetcher('https://api.sarvam.ai/'+path,{method:'POST',headers,body:form?body:JSON.stringify(body),signal:ctl.signal,redirect:'error'});
    if([401,402,403].includes(r.status)){await grantLedger(env,{op:'pause'});throw Error('grant_paused');}
    if(!r.ok)throw Error('provider_unavailable');
    return await r.json();
  }finally{clearTimeout(timer);}
}
async function digest(value){return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');}
export async function handleSarvamStartup(request,env,path,deps={}){
  try{
    const origin=request.headers.get('Origin');
    if(origin&&!['https://roamwise.co.in','https://www.roamwise.co.in','https://localhost','http://localhost','capacitor://localhost'].includes(origin))return reply({error:'origin'},403);
    const op=path.split('/').pop(),admin=['status','operations','audio','translate'].includes(op);
    if(!['status','operations','audio','translate','tts','stt'].includes(op))return reply({error:'not_found'},404);
    if(request.method!==(['status','operations'].includes(op)?'GET':'POST'))return reply({error:'method'},405);
    const auth=/^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization')||'');
    if(!auth)return reply({error:'sign_in'},401);
    let sa,claims;
    try{sa=parseServiceAccount(env);claims=await verifyFirebaseIdToken(auth[1],sa.project_id);}catch(e){return reply({error:'sign_in'},401);}
    if(admin){const a=await requireAdmin(request,env,sa.project_id);if(a.error)return reply({error:'admin_only'},403);}
    else if(!claims.email_verified&&claims.firebase?.sign_in_provider!=='phone')return reply({error:'verified_account_required'},403);
    if(op==='operations')return reply(await readOperations(env));
    if(op==='status')return reply(await grantLedger(env,{op:'status'}));
    if(!admin&&!grantConfig(env).active)return reply({error:'grant_inactive'},503);
    let b;try{b=await boundedJson(request);}catch(e){return reply({error:'invalid_body'},400);}
    if(!b||typeof b!=='object')return reply({error:'invalid_body'},400);
    let kind=admin?(op==='audio'?'audio':'translation'):'voice',units,body,endpoint,form=false,cacheKey;
    if(op==='stt'){
      if(typeof b.wav!=='string'||b.wav.length>640060||!/^[A-Za-z0-9+/=]+$/.test(b.wav))return reply({error:'invalid_wav'},400);
      let bytes;try{bytes=Uint8Array.from(atob(b.wav),x=>x.charCodeAt(0));}catch(e){return reply({error:'invalid_wav'},400);}
      units=wavSeconds(bytes);if(!units)return reply({error:'invalid_wav'},400);
      body=new FormData();body.append('file',new Blob([bytes],{type:'audio/wav'}),'clip.wav');body.append('model','saaras:v4');body.append('mode','transcribe');body.append('language_code','unknown');body.append('keyterms',JSON.stringify(['RoamWise','Ailon Tusk','Almora','Kasar Devi','Kainchi Dham','Nainital','Ranikhet','Bhimtal','Kausani','Panchachuli']));
      endpoint='speech-to-text';form=true;
    }else{
      const text=typeof b.text==='string'?b.text.trim():'',lang=b.language_code;
      if(!text||text.length>(op==='tts'?650:2000)||!LANGS.has(lang))return reply({error:'invalid_text_or_language'},400);
      units=text.length;
      if(op==='translate'){
        if(!LANGS.has(b.source_language_code)||b.source_language_code===lang)return reply({error:'invalid_source'},400);
        body={input:text,source_language_code:b.source_language_code,target_language_code:lang,model:'sarvam-translate:v1',mode:'formal',numerals_format:'international'};endpoint='translate';
      }else{
        body={text,language_code:lang,model:'bulbul:v4-flash',speaker:voices[lang]||voices['hi-IN'],output_audio_codec:'mp3',pace:1};endpoint='text-to-speech';
      }
      // Only explicit admin-approved, non-personal editorial content is eligible for private reuse.
      if(admin){
        if(b.editorial!==true||!env.MEDIA)return reply({error:'editorial_confirmation_or_storage_required'},400);
        cacheKey='sarvam-editorial/v1/'+await digest(JSON.stringify(body));
        const hit=await env.MEDIA.get(cacheKey);
        if(hit)return reply({...await hit.json(),cached:true});
      }
    }
    if(!grantConfig(env).active)return reply({error:'grant_inactive'},503);
    const amount=quotePaise(op==='translate'?'translation':op,units);
    const res=await grantLedger(env,{op:'reserve',uid:claims.uid,kind,amount,admin});
    if(!res.ok)return reply({error:'grant_limit'},429);
    const out=await vendor(env,endpoint,body,form,deps.fetch||fetch);
    let result;
    if(op==='stt'){
      if(typeof out.transcript!=='string'||!out.transcript.trim()||out.transcript.length>4000)throw Error('invalid_output');
      result={text:out.transcript,language:out.language_code||null};
    }else if(op==='translate'){
      if(typeof out.translated_text!=='string'||!out.translated_text.trim()||out.translated_text.length>12000)throw Error('invalid_output');
      result={text:out.translated_text,reviewRequired:true};
    }else{
      const audio=out.audios?.[0];
      if(typeof audio!=='string'||!audio||audio.length>3500000||!/^[A-Za-z0-9+/=]+$/.test(audio))throw Error('invalid_output');
      result={audio,codec:'mp3'};
    }
    if(cacheKey)await env.MEDIA.put(cacheKey,JSON.stringify(result),{httpMetadata:{contentType:'application/json'}});
    return reply({...result,reservedPaise:amount,cached:false});
  }catch(e){return reply({error:'startup_voice_unavailable'},503);}
}
