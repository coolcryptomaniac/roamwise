/* Private ownership challenge; no biometric inference, payments or registration writes. */
(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.RWVerifyCore=api})(globalThis,function(){
'use strict';
const HOUR=3600000, DAY=24*HOUR;
function canonicalProfile(platform,input){
  let u;try{u=new URL(String(input).trim())}catch(_){throw Error('Enter a public HTTPS profile URL.')}
  if(u.protocol!=='https:'||u.username||u.password||u.port||u.search||u.hash)throw Error('Use the public HTTPS profile link without credentials, query string or fragment.');
  const host=u.hostname.toLowerCase().replace(/^www\./,''),path=u.pathname.replace(/\/$/,'');
  if(platform==='instagram'&&host==='instagram.com'&&/^\/[A-Za-z0-9._]{1,30}$/.test(path)&&!/^\/(p|reels?|stories|accounts|explore)$/i.test(path))return 'https://www.instagram.com'+path.toLowerCase()+'/';
  if(platform==='youtube'&&host==='youtube.com'&&/^\/(@[A-Za-z0-9._-]{3,100}|channel\/UC[A-Za-z0-9_-]{22})$/.test(path))return 'https://www.youtube.com'+(path.startsWith('/@')?path.toLowerCase():path);
  if(platform==='portfolio'&&/^[a-z0-9.-]+$/.test(u.hostname)&&u.hostname.includes('.')&&!/^\d|localhost|\.(local|internal)$/i.test(u.hostname)&&/^\/[A-Za-z0-9/_~.-]*$/.test(u.pathname))return u.origin+u.pathname;
  throw Error('Enter a valid public profile for the selected platform, not an individual post.');
}
function makeCode(random){const a=new Uint8Array(12);random(a);return 'RW-'+Array.from(a,b=>b.toString(16).padStart(2,'0')).join('').toUpperCase()}
function status(doc,now=Date.now()){
 if(!doc)return 'not-started';if(doc.status!=='pending')return ['ownership-confirmed','not-confirmed'].includes(doc.status)?doc.status:'unavailable';
 const start=doc.createdAt&&typeof doc.createdAt.toMillis==='function'?doc.createdAt.toMillis():NaN;
 return !Number.isFinite(start)?'unavailable':now<start+DAY&&now>=start?'pending':'expired';
}
return {canonicalProfile,makeCode,status,DAY};
});
