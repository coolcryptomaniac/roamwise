import { parseServiceAccount,getServiceAccountAccessToken } from '../../worker/lib/service-account.js';
// Never log project config, API keys, service account data, or OAuth tokens.
const env={FIREBASE_SERVICE_ACCOUNT_JSON:process.env.FIREBASE_SERVICE_ACCOUNT};
const project='roamwisepro';
try{
 if(parseServiceAccount(env).project_id!==project)throw Error('Project mismatch');
 const token=await getServiceAccountAccessToken(env);
 const endpoint='https://identitytoolkit.googleapis.com/admin/v2/projects/'+project+'/config';
 const headers={Authorization:'Bearer '+token,'X-Goog-User-Project':project,'Content-Type':'application/json'};
 const read=async()=>{const r=await fetch(endpoint,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok)throw Error('Config read HTTP '+r.status);return r.json();};
 const cfg=await read();
 if(cfg.subtype!=='IDENTITY_PLATFORM'){console.log('TOTP not configured: project is not confirmed as existing Identity Platform. No upgrade or billing change performed.');process.exit(0);}
 const mfa=cfg.mfa||{},providers=Array.isArray(mfa.providerConfigs)?mfa.providerConfigs:[];
 if(mfa.state==='ENABLED'&&providers.some(p=>p.totpProviderConfig&&p.state==='ENABLED')){console.log('TOTP already enabled. No changes.');process.exit(0);}
 // Preserve phone and every other provider. Enable only optional TOTP; do not enroll any user.
 if(mfa.state!=='ENABLED'&&(mfa.enabledProviders?.length||providers.some(p=>!p.totpProviderConfig&&p.state==='ENABLED'))){console.log('TOTP setup requires owner review: enabling MFA would reactivate another configured provider. No changes.');process.exit(0);}
 const next={...mfa,state:'ENABLED',providerConfigs:[...providers.filter(p=>!p.totpProviderConfig),{state:'ENABLED',totpProviderConfig:{adjacentIntervals:1}}]};
 const r=await fetch(endpoint+'?updateMask=mfa',{method:'PATCH',headers,body:JSON.stringify({mfa:next}),signal:AbortSignal.timeout(15000)});
 if(!r.ok)throw Error('TOTP config update HTTP '+r.status);
 const actual=await read();
 if(actual.mfa?.state!=='ENABLED'||!actual.mfa?.providerConfigs?.some(p=>p.state==='ENABLED'&&p.totpProviderConfig))throw Error('TOTP verification failed');
 if((mfa.enabledProviders||[]).some(p=>!actual.mfa.enabledProviders?.includes(p)))throw Error('Previous provider verification failed');
 console.log('Optional TOTP enabled on existing Identity Platform project; no SMS or plan change.');
}catch(e){console.error('TOTP setup blocked: '+(/^(Project mismatch|Config read HTTP \d+|TOTP config update HTTP \d+|TOTP verification failed|Previous provider verification failed)$/.test(e.message)?e.message:'credential or configuration unavailable'));process.exitCode=1;}
