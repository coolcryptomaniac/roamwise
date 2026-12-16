/* Admin-only aggregate snapshot. No provider probes, customer data or keys. */
import {grantLedger} from './sarvam-startup-budget.js';
import {readBudget} from './spend-governor.js';

const integer=v=>Number.isSafeInteger(v)&&v>=0?v:null;
export function budgetRow(used,cap){
  used=integer(used);cap=integer(cap);
  return {usedPaise:used,capPaise:cap,remainingPaise:used===null||cap===null?null:Math.max(0,cap-used),
    percent:used===null||cap===null||cap===0?null:Math.round(100*used/cap)};
}
const iso=v=>{const t=Date.parse(v||'');return Number.isFinite(t)?new Date(t).toISOString():null;};
export function operationsSnapshot(env,grant,managed,now=new Date()){
  const limits=grant?.limits||{},buckets=Object.entries(limits.buckets||{}).map(([id,cap])=>({id,...budgetRow(grant?.buckets?.[id],cap)}));
  const total=budgetRow(grant?.totalPaise,limits.total),day=budgetRow(grant?.dayPaise,limits.day),month=budgetRow(grant?.monthPaise,limits.month);
  const expiry=iso(env.SARVAM_GRANT_END),daysLeft=expiry===null?null:Math.max(0,Math.ceil((Date.parse(expiry)-now.getTime())/86400000));
  const feature=(id,flag,ready)=>({id,configured:!!ready,enabled:flag===true,providerVerified:false});
  const key=!!env.SARVAM_STARTUP_KEY,ledger=!!env.SARVAM_STARTUP_BUDGET,auth=!!env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const on=env.SARVAM_STARTUP_ENABLED==='true',active=grant?.active===true;
  const features=[
    feature('startupVoice',on,key&&ledger&&auth),
    feature('editorialAssets',on,key&&ledger&&auth&&env.MEDIA),
    feature('rateCards',on&&env.SARVAM_DOCUMENT_ENABLED==='true',key&&ledger&&auth),
    feature('telegramVoice',on&&env.SARVAM_BOT_VOICE_ENABLED==='true',key&&ledger&&env.BOT_HASH_SALT&&env.TELEGRAM_BOT_TOKEN&&env.TELEGRAM_WEBHOOK_SECRET),
    feature('whatsappVoice',on&&env.SARVAM_BOT_VOICE_ENABLED==='true'&&env.SARVAM_WHATSAPP_VOICE_ENABLED==='true',key&&ledger&&env.BOT_HASH_SALT&&env.WHATSAPP_TOKEN&&env.WHATSAPP_PHONE_NUMBER_ID&&env.WHATSAPP_APP_SECRET&&env.WHATSAPP_VERIFY_TOKEN),
    feature('managedChat',env.MANAGED_AI_ENABLED==='true',auth&&env.AI_USAGE&&(env.AI||env.GROQ_API_KEY||env.SARVAM_API_KEY)),
    feature('paidCreditPacks',env.AI_CREDITS_ENABLED==='true',auth&&env.AI_CREDIT_ACCOUNTS&&env.AI_CREDIT_BUDGET)
  ];
  const warnings=[];
  if(!grant)warnings.push('grant_ledger_unavailable');
  else if(grant.paused)warnings.push('grant_paused');
  else if(!active)warnings.push('grant_inactive');
  if(daysLeft!==null&&daysLeft<=14)warnings.push('grant_expiry_near');
  for(const [name,row] of [['daily',day],['monthly',month],['lifetime',total]])if(row.percent!==null&&row.percent>=80)warnings.push(name+'_budget_80');
  const allocated=buckets.reduce((sum,b)=>sum+(b.capPaise||0),0);
  return {asOf:now.toISOString(),accounting:'conservative_reservations_not_vendor_billing',grant:{active,paused:grant?.paused===true,expiry,daysLeft,total,day,month,buckets,unallocatedPaise:total.capPaise===null?null:Math.max(0,total.capPaise-allocated)},
    managed:managed?.ok===true?{available:true,paidBudget:budgetRow(managed.spent,managed.cap),freeDaily:budgetRow(Math.max(0,managed.freeDaily-managed.freeLeft),managed.freeDaily),revenueBasisPaise:integer(managed.revenue),fixedEstimatePaise:integer(managed.fixed)}:{available:false},
    features,warnings};
}
export async function readOperations(env){
  const [grant,managed]=await Promise.all([
    grantLedger(env,{op:'status'}).catch(()=>null),
    readBudget(env).catch(()=>null)
  ]);
  return operationsSnapshot(env,grant?.ok===true?grant:null,managed);
}
