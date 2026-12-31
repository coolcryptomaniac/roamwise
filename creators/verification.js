/* Human review only. All records remain private; Firestore rules are authoritative. */
(function(){'use strict';
var CFG={apiKey:'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU',authDomain:'roamwisepro.firebaseapp.com',projectId:'roamwisepro',storageBucket:'roamwisepro.firebasestorage.app',messagingSenderId:'299014744987',appId:'1:299014744987:web:d5c316743e6d7a10904f3e'};
if(!firebase.apps.length)firebase.initializeApp(CFG);
const db=firebase.firestore(),auth=firebase.auth(),C=RWVerifyCore,$=id=>document.getElementById(id),col=db.collection('creatorVerification'),stamp=()=>firebase.firestore.FieldValue.serverTimestamp();
let uid=null,admin=false,generation=0;
function status(t){$('status').textContent=t}
function add(p,tag,t){const e=document.createElement(tag);e.textContent=t;p.append(e);return e}
function btn(p,t,f){const e=add(p,'button',t);e.type='button';e.onclick=f;return e}
function disable(f){return async e=>{const t=e.currentTarget;t.disabled=true;try{await f(e)}catch(err){status('Could not complete the request. '+(err.code||err.message||'Try again.'))}finally{t.disabled=false}}}
function checkLink(d){try{return C.canonicalProfile(d.platform,d.profile)===d.profile}catch(_){return false}}
function still(u,g){return auth.currentUser&&auth.currentUser.uid===u&&uid===u&&generation===g}
async function own(){const u=uid,g=generation;if(!u)return;const snap=await col.doc(u).get({source:'server'});if(!still(u,g))return;const d=snap.exists?snap.data():null,box=$('result');box.replaceChildren();$('request').hidden=!!d;
 if(!d){add(box,'p','No request yet. Generate a temporary public proof code.');return}
 const st=C.status(d);add(box,'p','Status: '+st);add(box,'p',d.profile);
 if(st==='pending'){add(box,'p','Add this exact code to your own profile bio/About page temporarily and keep it visible until review:');add(box,'code',d.code);add(box,'p','Expires '+new Date(d.createdAt.toMillis()+C.DAY).toLocaleString()+'. Remove the code after review or expiry.');}
 if(st==='ownership-confirmed')add(box,'p','Control of this exact profile was confirmed at review time. This is not a KYC, audience, registration, referral or payment approval. Remove the code from your public profile.');
 btn(box,'Withdraw and delete this request',disable(async()=>{if(!still(u,g))throw Error('Sign in again.');if(!confirm('Delete this private request and any ownership review result?'))return;await col.doc(u).delete();await own()}));
}
$('request').onsubmit=async e=>{e.preventDefault();const u=uid,g=generation,b=e.submitter;if(!still(u,g))return;b.disabled=true;try{
 if(!$('consent').checked)throw Error('Consent is needed for this optional check.');
 const platform=$('platform').value,profile=C.canonicalProfile(platform,$('profile').value),code=C.makeCode(a=>crypto.getRandomValues(a)),ref=col.doc(u);
 await db.runTransaction(async tx=>{const snap=await tx.get(ref);if(snap.exists)throw Error('Withdraw your current request before generating a new code.');tx.set(ref,{platform,profile,code,consent:true,status:'pending',createdAt:stamp()})});
 $('consent').checked=false;$('profile').value='';await own();if(still(u,g))status('Private proof request created. A human review is still required.');
 }catch(err){status('Could not create request: '+(err.message||err.code||'Try again.'))}finally{b.disabled=false}};
$('refresh').onclick=disable(own);
async function reviews(){const u=uid,g=generation;if(!admin||!still(u,g))return;const snapshot=await col.where('status','==','pending').limit(100).get({source:'server'});if(!still(u,g))return;
 const node=$('reviews');node.replaceChildren();add(node,'p',snapshot.size+' pending requests shown (up to 100).');
 const counts=new Map();snapshot.docs.forEach(s=>{const p=s.data().profile;counts.set(p,(counts.get(p)||0)+1)});
 snapshot.docs.forEach(s=>{const d=s.data(),a=add(node,'article','');add(a,'p',d.platform+' · '+C.status(d));add(a,'p',d.profile);add(a,'code',d.code);
 if(checkLink(d)){const l=add(a,'a','Open exact public profile ↗');l.href=d.profile;l.target='_blank';l.rel='noopener noreferrer'}
 if(counts.get(d.profile)>1)add(a,'p','Duplicate profile in this review batch. Resolve the conflict before confirming.');
 const review=async next=>{if(!still(u,g)||!admin)throw Error('Admin session changed.');if(next==='ownership-confirmed'){const other=await col.where('profile','==',d.profile).limit(101).get({source:'server'});if(!still(u,g)||other.size>=101||other.docs.some(x=>x.id!==s.id&&x.data().status!=='not-confirmed'))throw Error('Conflicting ownership request. Resolve before approval.')}if(next==='ownership-confirmed'&&!confirm('I personally checked the exact live profile, saw this code and checked conflicts. This does not approve registration or money.'))return;
 await db.runTransaction(async tx=>{const fresh=await tx.get(s.ref);if(!fresh.exists||fresh.data().code!==d.code||fresh.data().profile!==d.profile||fresh.data().status!=='pending')throw Error('Claim changed; refresh.');
 tx.update(s.ref,{status:next,reviewedAt:stamp(),reviewedBy:u})});await reviews()};
 if(C.status(d)==='pending'&&checkLink(d)&&counts.get(d.profile)===1)btn(a,'Confirm account control',disable(()=>review('ownership-confirmed')));
 btn(a,'Not confirmed',disable(()=>review('not-confirmed')));
 });
}
$('reloadAdmin').onclick=disable(reviews);
auth.onAuthStateChanged(async u=>{const g=++generation;uid=u&&u.uid;admin=false;$('own').hidden=true;$('admin').hidden=true;$('result').replaceChildren();$('reviews').replaceChildren();$('profile').value='';$('consent').checked=false;
 if(!u||!u.emailVerified){status('Sign in to Creator Studio with your verified application email first.');return}
 try{await u.getIdToken(true);const a=await db.collection('admins').doc(u.uid).get(),c=await db.collection('creatorAccounts').doc(u.uid).get();if(!still(u.uid,g))return;
 admin=a.exists;if(admin){$('admin').hidden=false;await reviews()}
 if(c.exists&&c.data().email===u.email){$('own').hidden=false;await own()}
 if(still(u.uid,g))status(admin?'Founder review access confirmed.':!$('own').hidden?'Verified email confirmed; profile control is separate.':'Open Creator Studio first to record your verified email claim.');
 }catch(err){if(still(u.uid,g))status('Access or rules unavailable. No changes made. '+(err.code||''))}
});
})();
