/* Private, explicitly opted-in travel voice-note pilot. No general AI chat,
   transcripts, files, payments or write-capable commands are persisted. */
import {grantConfig,grantLedger,quotePaise} from './sarvam-startup-budget.js';
const MAX=512*1024;
const enabled=(env,channel)=>env.SARVAM_BOT_VOICE_ENABLED==='true'&&
  (channel==='telegram'||channel==='whatsapp'&&env.SARVAM_WHATSAPP_VOICE_ENABLED==='true')&&!!env.BOT_HASH_SALT;
async function hash(env,value){
  const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.BOT_HASH_SALT),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value))),b=>b.toString(16).padStart(2,'0')).join('');
}
export function validMetaMediaURL(raw){
  try{const u=new URL(raw);return u.protocol==='https:'&&u.hostname==='lookaside.fbsbx.com'&&!u.username&&!u.password&&!u.port&&u.pathname.startsWith('/whatsapp_business/attachments/');}catch(e){return false;}
}
export function validTelegramPath(p){return typeof p==='string'&&/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.oga$/.test(p)||typeof p==='string'&&/^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+\.ogg$/.test(p);}
export function oggOpusSeconds(bytes){
  // Single logical stream, bounded page count, OpusHead, monotonic granule positions, final EOS.
  if(!(bytes instanceof Uint8Array)||bytes.length<47||bytes.length>MAX)return 0;
  const d=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let i=0,serial=null,seq=0,last=0,pre=0,eos=false;
  while(i<bytes.length){
    if(eos||seq>4096||i+27>bytes.length||bytes[i]!==79||bytes[i+1]!==103||bytes[i+2]!==103||bytes[i+3]!==83||bytes[i+4]!==0)return 0;
    const flags=bytes[i+5],s=d.getUint32(i+14,true),num=d.getUint32(i+18,true),n=bytes[i+26];
    if(i+27+n>bytes.length||num!==seq||serial!==null&&s!==serial)return 0;
    let payload=0;for(let j=0;j<n;j++)payload+=bytes[i+27+j];
    const start=i+27+n,end=start+payload;if(end>bytes.length)return 0;
    if(seq===0){
      if(flags!==2||payload!==19||String.fromCharCode(...bytes.subarray(start,start+8))!=='OpusHead'||bytes[start+8]!==1||bytes[start+9]!==1)return 0;
      pre=d.getUint16(start+10,true);serial=s;
    }else if(flags&2)return 0;
    const low=d.getUint32(i+6,true),high=d.getUint32(i+10,true);
    if(high===0&&low!==0xffffffff){if(low<last||low>1440000+pre)return 0;last=low;}
    else if(!(high===0xffffffff&&low===0xffffffff))return 0;
    eos=!!(flags&4);i=end;seq++;
  }
  return eos&&seq>=3&&last>pre?Math.ceil((last-pre)/48000):0;
}
async function limitedBytes(r){
  if(!r.ok||Number(r.headers.get('content-length')||0)>MAX||!r.body)throw Error('media');
  const reader=r.body.getReader(),parts=[];let total=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX){await reader.cancel();throw Error('size');}parts.push(value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(total);let off=0;for(const p of parts){bytes.set(p,off);off+=p.length;}return bytes;
}
async function request(fetcher,url,options,consume){
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(),12000);
  try{return await consume(await fetcher(url,{...options,signal:ctl.signal,redirect:'error'}));}
  finally{clearTimeout(timer);}
}
async function smallJSON(r){if(!r.ok)throw Error('upstream');return JSON.parse(new TextDecoder().decode(await limitedBytes(r)));}
export async function downloadNote(env,channel,media,fetcher){
  if(channel==='telegram'){
    if(!/^[A-Za-z0-9_-]{5,512}$/.test(media.file_id||'')||!Number.isInteger(media.duration)||media.duration<1||media.duration>30||Number(media.file_size||0)>MAX)throw Error('format');
    const token=env.TELEGRAM_BOT_TOKEN;
    const info=await request(fetcher,'https://api.telegram.org/bot'+token+'/getFile',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({file_id:media.file_id})},smallJSON);
    if(!info.ok||!validTelegramPath(info.result?.file_path)||Number(info.result?.file_size||0)>MAX)throw Error('format');
    return request(fetcher,'https://api.telegram.org/file/bot'+token+'/'+info.result.file_path,{},limitedBytes);
  }
  if(!/^\d{5,30}$/.test(media.id||'')||!/^audio\/ogg(?:;|$)/i.test(media.mime_type||''))throw Error('format');
  const headers={Authorization:'Bearer '+env.WHATSAPP_TOKEN};
  const meta=await request(fetcher,'https://graph.facebook.com/v20.0/'+media.id+'?phone_number_id='+encodeURIComponent(env.WHATSAPP_PHONE_NUMBER_ID),{headers},smallJSON);
  if(!validMetaMediaURL(meta.url)||Number(meta.file_size||0)>MAX||!/^audio\/ogg(?:;|$)/i.test(meta.mime_type||''))throw Error('format');
  return request(fetcher,meta.url,{headers},limitedBytes);
}
export function voiceTravelCommand(text){
  // Only a read-only stays lookup. Never pass arbitrary speech into bot answer/admin/join/enquire.
  const s=String(text||'').trim();
  const m=/^(?:\/stays|stays in|hotels in|homestays in|find (?:a )?stay in|find hotels in)\s+([\p{L}\p{M} .'-]{2,60})[.!?]?$/iu.exec(s);
  return m?'/stays '+m[1].replace(/[. ]+$/,''):null;
}
export async function voiceConsentCommand(env,channel,chat,text){
  if(!['/voice','/voice-on','/voice-off'].includes(String(text||'').trim().toLowerCase()))return undefined;
  const command=text.trim().toLowerCase();
  if(!env.BOT_HASH_SALT)return 'Voice notes are not configured. You can use text.';
  const uid='bot-'+await hash(env,channel+':'+chat);
  if(command==='/voice-off'){await grantLedger(env,{op:'bot_consent',uid,allow:false});return 'Voice processing disabled for this chat.';}
  if(!enabled(env,channel))return 'Voice notes are not enabled. Use text.';
  if(command==='/voice')return 'Optional RoamWise travel voice notes: audio is sent to Sarvam for recognition. Do not include payment, ID or sensitive information. We do not save audio or transcripts in this adapter; provider policies apply. Send /voice-on to consent for 30 days, /voice-off to withdraw. Up to 30 seconds per note, three per day. Only stay discovery; no booking or payment.';
  await grantLedger(env,{op:'bot_consent',uid,allow:true});
  return 'Voice consent saved for 30 days. Your next voice note is sent to Sarvam for recognition; provider retention terms apply. Do not include IDs, payment or sensitive details. Send a short note such as “stays in Almora”, or /voice-off to withdraw before sending audio.';
}
export async function processTravelVoice(env,channel,chat,id,media,fetcher,lookup){
  if(!enabled(env,channel)||!grantConfig(env).active)return undefined;
  if(typeof id!=='string'||!id||id.length>256)return undefined;
  const uid='bot-'+await hash(env,channel+':'+chat);
  const receipt=await hash(env,channel+':'+chat+':'+id);
  // Atomic consent check, duplicate claim and worst-case 30-second charge before media fetch.
  const slot=await grantLedger(env,{op:'bot_reserve',uid,receipt,kind:'botvoice',amount:quotePaise('bot_stt',30)});
  if(!slot.ok)return slot.error==='duplicate'?null:slot.error==='consent'?'Send /voice for details and consent before using voice notes.':'Voice pilot limit reached. Please type your request.';
  try{
    const bytes=await downloadNote(env,channel,media,fetcher);
    if(!oggOpusSeconds(bytes))return 'Please send one short Ogg/Opus voice note, up to 30 seconds, or type your request.';
    const form=new FormData();form.append('file',new Blob([bytes],{type:'audio/ogg'}),'note.ogg');form.append('model','saaras:v4');form.append('mode','translate');form.append('language_code','unknown');
    const out=await request(fetcher,'https://api.sarvam.ai/speech-to-text',{method:'POST',headers:{'api-subscription-key':env.SARVAM_STARTUP_KEY},body:form},async r=>{
      if([401,402,403].includes(r.status)){await grantLedger(env,{op:'pause'});throw Error('paused');}
      return smallJSON(r);
    });
    const cmd=voiceTravelCommand(out.transcript);
    if(cmd)return await lookup(cmd);
    return 'I can use voice for RoamWise stay discovery. Please say “stays in Almora” or type /stays followed by the town. For booking, visit https://roamwise.co.in/.';
  }catch(e){return 'Voice recognition is temporarily unavailable. Please type /stays and your destination.';}
}
