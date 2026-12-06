import { verifyFirebaseIdToken } from '../lib/firebase-verify.js';
export const PROJECT='roamwisepro';
export const PORTAL='https://roamwise.co.in';
// Only signed, second-factor-authenticated Firebase admins. A Firestore lookup
// using the caller's ID token reads only their own admins/{uid} doc under rules.
// No copied service-account credential, shared admin password or browser pin.
export async function firebaseAdmin(request,{verify=verifyFirebaseIdToken,fetcher=fetch,allowView=false,includeAccess=false}={}){
 const header=request.headers.get('Authorization')||'';
 if(!header.startsWith('Bearer ')||header.length>8192)return null;
 const token=header.slice(7);
 try{
  const c=await verify(token,PROJECT);
  if(!c.uid||c.email_verified!==true)return null;
  const mfa=!!c.firebase?.sign_in_second_factor;
  if(!mfa&&!(allowView&&c.firebase?.sign_in_provider==='google.com'))return null;
  const r=await fetcher('https://firestore.googleapis.com/v1/projects/'+PROJECT+'/databases/(default)/documents/admins/'+encodeURIComponent(c.uid),{headers:{Authorization:'Bearer '+token},signal:AbortSignal.timeout(8000)});
  if(!r.ok)return null;
  const d=await r.json();
  if(d.name!=='projects/'+PROJECT+'/databases/(default)/documents/admins/'+c.uid)return null;
  return includeAccess?{uid:c.uid,write:mfa}:c.uid;
 }catch{return null;}
}
