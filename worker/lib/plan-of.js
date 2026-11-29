/* Which RoamWise plan is the caller on? Verifies the Firebase ID token (if any) and reads users/{uid}
   once per 10 minutes per data centre (edge cache: no KV writes). Signed-out callers are 'anon'.
   Shared by every plan-limited route (live travel checks, live web search, included AI answers). */
import { verifyFirebaseIdToken } from './firebase-verify.js';
import { getServiceAccountAccessToken, parseServiceAccount } from './service-account.js';
import { getDoc } from './firestore-rest.js';
import { managedAITier } from './ai-entitlements.js';

export async function tierForUid(env, uid, deps){
  deps = deps || {};
  let sa; try{ sa = parseServiceAccount(env); }catch(e){ return 'free'; }
  const cache = typeof caches !== 'undefined' ? caches.default : null, key = new Request('https://plan.roamwise.internal/' + encodeURIComponent(uid));
  if(cache){ const hit = await cache.match(key); if(hit){ const v = await hit.json().catch(() => null); if(v && v.tier) return v.tier; } }
  let tier = 'free';
  try{
    const token = await (deps.token || getServiceAccountAccessToken)(env);
    tier = managedAITier(await (deps.getDoc || getDoc)(env, token, sa.project_id, 'users/' + uid));
  }catch(e){ return 'free'; }
  if(cache) await cache.put(key, new Response(JSON.stringify({ tier }), { headers: { 'Cache-Control': 'public, max-age=600' } }));
  return tier;
}

export async function planOf(request, env, deps){
  deps = deps || {};
  const m = /^Bearer\s+(.+)$/i.exec(request.headers.get('authorization') || '');
  if(!m) return { uid: '', tier: 'anon' };
  let sa; try{ sa = parseServiceAccount(env); }catch(e){ return { uid: '', tier: 'anon' }; }
  let claims; try{ claims = await (deps.verify || verifyFirebaseIdToken)(m[1], sa.project_id); }catch(e){ return { uid: '', tier: 'anon' }; }
  return { uid: claims.uid, tier: await tierForUid(env, claims.uid, deps), claims };
}
