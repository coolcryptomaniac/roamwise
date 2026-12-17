/* Dedicated grant ledger. All reservations are serialized in one Durable Object.
   Conservative estimates are never refunded on ambiguous vendor failures. */
export const BUCKETS=Object.freeze({voice:1250000,audio:400000,translation:250000,document:150000,botvoice:50000});
export function grantConfig(env,now=Date.now()){
  const start=Date.parse(env.SARVAM_GRANT_START||''),end=Date.parse(env.SARVAM_GRANT_END||'');
  const cap=Number(env.SARVAM_GRANT_PAISE),monthly=Number(env.SARVAM_GRANT_MONTHLY_PAISE||300000);
  const daily=Number(env.SARVAM_GRANT_DAILY_PAISE||10000);
  const valid=[cap,monthly,daily].every(n=>Number.isSafeInteger(n)&&n>0)&&cap<=2500000&&monthly<=416700&&daily<=15000;
  return {active:env.SARVAM_STARTUP_ENABLED==='true'&&!!env.SARVAM_STARTUP_KEY&&valid&&Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&end-start<=184*86400000,cap,monthly,daily};
}
export function quotePaise(kind,units){
  if(!Number.isSafeInteger(units)||units<1)throw Error('invalid_units');
  // PAYG plus 25% buffer for tax/rounding; reserve full clip duration.
  if(kind==='bot_stt'&&units<=30)return Math.ceil(units*49/60*1.25);
  if(kind==='stt'&&units<=15)return Math.ceil(units*49/60*1.25);
  if(['tts','audio','translation'].includes(kind)&&units<=2000)return Math.ceil(units*0.2*1.25);
  throw Error('invalid_units');
}
export function periodKeys(now){
  const iso=new Date(now+19800000).toISOString();
  return {day:iso.slice(0,10),month:iso.slice(0,7)};
}
export function decide({total=0,day=0,month=0,bucket=0,user=0,count=0,paused=false},cfg,kind,amount,admin=false){
  const limit=BUCKETS[kind];
  if(!cfg.active||paused||!limit||!Number.isSafeInteger(amount)||amount<=0)return false;
  return total+amount<=cfg.cap&&day+amount<=cfg.daily&&month+amount<=cfg.monthly&&bucket+amount<=limit&&
    (admin||(kind==='voice'&&user+amount<=300&&count<6)||(kind==='botvoice'&&user+amount<=96&&count<3));
}
export class SarvamStartupBudget{
  constructor(ctx,env){this.storage=ctx.storage;this.env=env;}
  async fetch(request){
    const body=await request.json(),now=Date.now(),cfg=grantConfig(this.env,now),p=periodKeys(now);
    const result=await this.storage.transaction(async tx=>{
      const total=await tx.get('total')||0,day=await tx.get('day:'+p.day)||0,month=await tx.get('month:'+p.month)||0;
      const paused=!!await tx.get('paused');
      if(body.op==='status'){
        const buckets={};for(const k of Object.keys(BUCKETS))buckets[k]=await tx.get('bucket:'+k)||0;
        return {ok:true,active:cfg.active&&!paused,paused,totalPaise:total,dayPaise:day,monthPaise:month,buckets,limits:{total:Number.isFinite(cfg.cap)?cfg.cap:0,day:cfg.daily,month:cfg.monthly,buckets:BUCKETS}};
      }
      if(body.op==='pause'){await tx.put('paused',true);return {ok:true};}
      if(body.op==='bot_consent'){
        if(!/^bot-[a-f0-9]{64}$/.test(body.uid||''))return {ok:false};
        if(body.allow===true)await tx.put('consent:'+body.uid,now+30*86400000);
        else await tx.delete('consent:'+body.uid);
        return {ok:true};
      }
      const bot=body.op==='bot_reserve';
      if((body.op!=='reserve'&&!bot)||typeof body.uid!=='string'||!body.uid||body.uid.length>128)return {ok:false};
      if(bot){
        if(!/^bot-[a-f0-9]{64}$/.test(body.uid)||!(/^[a-f0-9]{64}$/.test(body.receipt||''))||body.kind!=='botvoice'||body.amount!==quotePaise('bot_stt',30))return {ok:false};
        if(await tx.get('note:'+body.receipt))return {ok:false,error:'duplicate'};
        if((await tx.get('consent:'+body.uid)||0)<=now)return {ok:false,error:'consent'};
      }else if(body.kind==='botvoice')return {ok:false};
      const k=body.kind,amount=body.amount,uk='user:'+p.day+':'+body.uid,ck='count:'+p.day+':'+body.uid;
      const bucket=await tx.get('bucket:'+k)||0,user=await tx.get(uk)||0,count=await tx.get(ck)||0;
      if(!decide({total,day,month,bucket,user,count,paused},cfg,k,amount,!bot&&body.admin===true))return {ok:false,error:'grant_limit'};
      await tx.put({'total':total+amount,['day:'+p.day]:day+amount,['month:'+p.month]:month+amount,['bucket:'+k]:bucket+amount,[uk]:user+amount,[ck]:count+1});
      if(bot)await tx.put('note:'+body.receipt,true);
      return {ok:true};
    });return Response.json(result);
  }
}
export async function grantLedger(env,body){
  if(!env.SARVAM_STARTUP_BUDGET)throw Error('ledger_missing');
  const stub=env.SARVAM_STARTUP_BUDGET.get(env.SARVAM_STARTUP_BUDGET.idFromName('startup-grant-v1'));
  const r=await stub.fetch('https://grant.internal/',{method:'POST',body:JSON.stringify(body)});
  if(!r.ok)throw Error('ledger_unavailable');return r.json();
}
