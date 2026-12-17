// The parent page never passes an ID token in URLs or storage. Each request
// gets a current Firebase credential through an exact-origin/source handshake.
const ORIGIN='https://roamwise-relationship-crm.founder-f53.workers.dev';
const CFG={apiKey:'AIzaSyDlrtpzpOb1VEmVSd9tHmu7OpmvwWosYsU',authDomain:'roamwisepro.firebaseapp.com',projectId:'roamwisepro',storageBucket:'roamwisepro.firebasestorage.app',messagingSenderId:'299014744987',appId:'1:299014744987:web:d5c316743e6d7a10904f3e'};
const $=id=>document.getElementById(id),frame=$('atlas');let unlocked=false,authGeneration=0;
firebase.apps.length||firebase.initializeApp(CFG);
const auth=firebase.auth();
function lock(message){unlocked=false;frame.hidden=true;frame.removeAttribute('src');$('gate').hidden=false;$('message').textContent=message;$('unlock').hidden=true;}
async function verifiedToken(){
 const user=auth.currentUser;if(!user)return null;const result=await user.getIdTokenResult();
 if(!result.claims.email_verified||!(result.claims.firebase?.sign_in_second_factor||result.claims.firebase?.sign_in_provider==='google.com'))return null;
 return result.token;
}
async function check(){
 const generation=++authGeneration;try{const token=await verifiedToken();if(generation!==authGeneration)return;
 if(!token){lock('Sign in with your existing verified Google administrator account for viewing, or use an enrolled authenticator for editing.');return;}
 $('message').textContent='Verified session found. Google sessions allow viewing; MFA is required for changes. Admin membership is checked server-side.';$('unlock').hidden=false;
 }catch{if(generation===authGeneration)lock('Unable to verify session. Sign in again through the admin console.');}
}
$('google').onclick=async()=>{try{await auth.signInWithPopup(new firebase.auth.GoogleAuthProvider());}catch(e){$('message').textContent=e.code==='auth/multi-factor-auth-required'?'Complete authenticator sign-in via Unlock editing above.':String(e.message||e);}};
$('unlock').onclick=()=>{unlocked=true;$('gate').hidden=true;frame.hidden=false;frame.src=ORIGIN+'/';};
auth.onAuthStateChanged(()=>{lock('Checking admin session…');void check();});
window.addEventListener('message',async e=>{
 if(!unlocked||e.origin!==ORIGIN||e.source!==frame.contentWindow)return;
 if(e.data?.type==='rw-crm-lock'){lock('Relationship Atlas locked.');void check();return;}
 if(e.data?.type!=='rw-crm-auth-request'||typeof e.data.nonce!=='string'||!(/^[a-f0-9-]{36}$/i.test(e.data.nonce)))return;
 const source=e.source,generation=authGeneration,nonce=e.data.nonce;
 let token=null;try{token=await verifiedToken();}catch{}
 if(!unlocked||generation!==authGeneration||source!==frame.contentWindow)return;
 source.postMessage({type:'rw-crm-auth-response',nonce,token},ORIGIN);
});
