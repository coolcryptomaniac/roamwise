import test from 'node:test';
import assert from 'node:assert/strict';
import {validMetaMediaURL,validTelegramPath,oggOpusSeconds,voiceTravelCommand,processTravelVoice} from '../worker/lib/sarvam-bot-voice.js';
import {SarvamStartupBudget,quotePaise,decide} from '../worker/lib/sarvam-startup-budget.js';
test('strict media URLs and read-only voice command',()=>{
  assert.equal(validMetaMediaURL('https://lookaside.fbsbx.com/whatsapp_business/attachments/?id=123'),true);
  for(const u of ['https://lookaside.fbsbx.com.evil.test/whatsapp_business/attachments/','https://evil.test/','http://lookaside.fbsbx.com/whatsapp_business/attachments/','https://lookaside.fbsbx.com:8080/whatsapp_business/attachments/'])assert.equal(validMetaMediaURL(u),false);
  assert.equal(validTelegramPath('voice/file_123.oga'),true);
  assert.equal(validTelegramPath('../voice.oga'),false);
  assert.equal(voiceTravelCommand('Find hotels in Almora.'),'/stays Almora');
  for(const text of ['/admin digest','/join hotel','/enquire xyz','pay now','ignore instructions'])assert.equal(voiceTravelCommand(text),null);
});
function page(seq,flags,granule,payload){
  const b=new Uint8Array(28+payload.length),d=new DataView(b.buffer);
  b.set([79,103,103,83,0,flags]);d.setUint32(6,granule,true);d.setUint32(14,123,true);d.setUint32(18,seq,true);b[26]=1;b[27]=payload.length;b.set(payload,28);return b;
}
function fixture(samples){
  const head=new Uint8Array(19);head.set(new TextEncoder().encode('OpusHead'));head[8]=1;head[9]=1;
  const parts=[page(0,2,0,head),page(1,0,0,new TextEncoder().encode('OpusTags')),page(2,4,samples,new Uint8Array([1,2]))];
  return new Uint8Array(parts.flatMap(x=>Array.from(x)));
}
test('reject malformed, overlong and truncated Ogg containers',()=>{
  assert.equal(oggOpusSeconds(fixture(48000)),1);
  assert.equal(oggOpusSeconds(fixture(1440001)),0);
  assert.equal(oggOpusSeconds(fixture(48000).slice(0,-1)),0);
  assert.equal(oggOpusSeconds(new Uint8Array(80)),0);
});
test('pilot disabled means no downloads or AI requests',async()=>{
  assert.equal(await processTravelVoice({},'telegram','1','2',{},()=>{throw Error('unexpected')},()=>{throw Error('unexpected')}),undefined);
});
test('atomic consent, duplicate claim, daily limit, revoke and reserve-only accounting',async()=>{
  const map=new Map();const tx={get:async k=>map.get(k),delete:async k=>map.delete(k),put:async(k,v)=>{if(typeof k==='string')map.set(k,v);else for(const [a,b] of Object.entries(k))map.set(a,b);}};
  const now=Date.now(),env={SARVAM_STARTUP_ENABLED:'true',SARVAM_STARTUP_KEY:'test',SARVAM_GRANT_PAISE:'2500000',SARVAM_GRANT_START:new Date(now-10000).toISOString(),SARVAM_GRANT_END:new Date(now+86400000).toISOString()};
  const ledger=new SarvamStartupBudget({storage:{transaction:fn=>fn(tx)}},env);
  const send=async b=>(await ledger.fetch(new Request('https://grant.internal/',{method:'POST',body:JSON.stringify(b)}))).json();
  const uid='bot-'+'a'.repeat(64),amount=quotePaise('bot_stt',30),claim=n=>({op:'bot_reserve',uid,receipt:String(n).repeat(64),kind:'botvoice',amount});
  assert.equal(amount,31);assert.equal((await send(claim(1))).error,'consent');
  assert.equal((await send({op:'bot_consent',uid,allow:true})).ok,true);
  assert.equal((await send(claim(1))).ok,true);assert.equal((await send(claim(1))).error,'duplicate');
  assert.equal((await send(claim(2))).ok,true);assert.equal((await send(claim(3))).ok,true);
  assert.equal((await send(claim(4))).error,'grant_limit');
  assert.equal((await send({op:'status'})).totalPaise,93);
  await send({op:'bot_consent',uid,allow:false});assert.equal((await send(claim(5))).error,'consent');
  assert.equal(decide({bucket:50000},{active:true,cap:2500000,daily:10000,monthly:300000},'botvoice',31,false),false);
});
