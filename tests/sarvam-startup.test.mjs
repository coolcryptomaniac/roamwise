import test from 'node:test';
import assert from 'node:assert/strict';
import {grantConfig,quotePaise,decide,periodKeys} from '../worker/lib/sarvam-startup-budget.js';
import {wavSeconds,handleSarvamStartup} from '../worker/handlers/sarvam-startup.js';
const now=Date.parse('2026-12-13T00:00:00Z');
const env={SARVAM_STARTUP_ENABLED:'true',SARVAM_STARTUP_KEY:'fake',SARVAM_GRANT_START:'2026-12-01T00:00:00Z',SARVAM_GRANT_END:'2027-05-31T00:00:00Z',SARVAM_GRANT_PAISE:'2500000'};
test('grant fails closed without explicit dates, balance and enable flag',()=>{
  assert.equal(grantConfig({},now).active,false);assert.equal(grantConfig(env,now).active,true);
  assert.equal(grantConfig({...env,SARVAM_GRANT_PAISE:'2500001'},now).active,false);
  assert.equal(grantConfig(env,Date.parse('2027-06-01')).active,false);
});
test('conservative pricing, limits, pause and IST reset',()=>{
  const c=grantConfig(env,now);assert.equal(quotePaise('tts',500),125);assert.equal(quotePaise('stt',15),16);
  assert.equal(decide({},c,'voice',125),true);assert.equal(decide({user:250},c,'voice',125),false);
  assert.equal(decide({day:9999},c,'voice',125),false);assert.equal(decide({paused:true},c,'voice',1),false);
  assert.equal(decide({bucket:400000},c,'audio',1,true),false);
  assert.equal(decide({},c,'audio',1,false),false);
  assert.equal(periodKeys(Date.parse('2026-12-12T19:00:00Z')).day,'2026-12-13');
});
test('canonical PCM WAV duration is determined on server',()=>{
  const a=new Uint8Array(32044),d=new DataView(a.buffer);
  for(const [i,s] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']])a.set(new TextEncoder().encode(s),i);
  d.setUint32(4,a.length-8,true);d.setUint32(16,16,true);d.setUint16(20,1,true);d.setUint16(22,1,true);d.setUint32(24,16000,true);d.setUint32(28,32000,true);d.setUint16(32,2,true);d.setUint16(34,16,true);d.setUint32(40,a.length-44,true);
  assert.equal(wavSeconds(a),1);d.setUint32(40,1,true);assert.equal(wavSeconds(a),0);
});
test('anonymous requests never reach provider',async()=>{
  const r=await handleSarvamStartup(new Request('https://example.test/voice/sarvam/startup/tts',{method:'POST'}),env,'voice/sarvam/startup/tts',{fetch:()=>{throw Error('unexpected vendor call');}});
  assert.equal(r.status,401);
});
