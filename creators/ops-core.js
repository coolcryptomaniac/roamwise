/* Founder-only creator operations summary. No network, writes, messaging or payouts. */
(function(root,factory){
  var api=factory();
  if(typeof module==='object'&&module.exports)module.exports=api;
  else root.RWCreatorOpsCore=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
'use strict';
var clean=v=>String(v==null?'':v).trim();
var norm=v=>clean(v).toLowerCase();
var validEmail=v=>/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(norm(v))?norm(v):'';
function socialKey(v){
  var t=norm(v).replace(/^@/,'');
  if(!t)return '';
  // Only explicit platform URLs; a plain handle can be on multiple platforms.
  try{
    var u=new URL(t),h=u.hostname.replace(/^www\./,''),p=u.pathname.split('/').filter(Boolean);
    if(u.protocol!=='https:')return '';
    if(h==='instagram.com'&&p.length===1&&/^[a-z0-9._]+$/.test(p[0])&&!/^(p|reels?|stories|accounts|explore)$/.test(p[0]))return 'ig:'+p[0];
    if(h==='youtube.com'&&p.length===1&&p[0][0]==='@')return 'yt:'+p[0];
  }catch(_){}
  return '';
}
function town(a){
  var b=a.barter||{},m=a.matchProfile||{},l=b.location||{};
  var t=clean(l.town||a.town||a.city||a.locationName||(typeof a.location==='string'?a.location:'')||(Array.isArray(m.destinations)?m.destinations[0]:''));
  // A state or country is not a reliable town/dispatch point.
  return /^(india|uttarakhand|himachal(?: pradesh)?|goa|maharashtra|unknown|not set)$/i.test(t)?'':t;
}
function checked(a){var b=a.barter||{},ig=b.instagram||{},pc=b.publicCheck||{};return !!((ig.metrics&&ig.ratedAt)||(pc.youtube&&pc.checkedAt))}
function testLooking(a){return /^(test(?: user| creator)?|testing(?: user| creator)?)$/i.test(clean(a.name))}
function num(x){return Number.isFinite(Number(x))&&Number(x)>0?Number(x):0}
function groupApps(apps){
  var groups=new Map(),bySocial=new Map();
  apps.forEach(a=>{
    var e=validEmail(a.email),h=socialKey(a.handle||a.instagram),key=e?'email:'+e:h?'social:'+h:'record:'+clean(a.id||groups.size);
    if(!groups.has(key))groups.set(key,[]);
    groups.get(key).push(a);
    if(h){if(!bySocial.has(h))bySocial.set(h,new Set());bySocial.get(h).add(key)}
  });
  var conflicts=new Set();
  bySocial.forEach(keys=>{if(keys.size>1)keys.forEach(k=>conflicts.add(k))});
  return [...groups.entries()].map(([key,records])=>({records,conflict:conflicts.has(key)}));
}
function buildSummary(s){
  if(!s||!s.authorized||!s.loaded)return null;
  var a=s.appsReadable?s.apps||[]:null,i=s.identityReadable?s.identities||[]:null,p=s.profilesReadable?s.profiles||[]:null,
    l=s.ledgerReadable?s.ledger||{}:null,subs=s.submissionsReadable?s.submissions||[]:null;
  var profiles=new Map((p||[]).map(x=>[x.uid,x])),ids=new Map((i||[]).filter(x=>x.emailVerified&&validEmail(x.email)).map(x=>[validEmail(x.email),x]));
  var verifiedIds=new Set((i||[]).filter(x=>x.emailVerified).map(x=>x.uid));
  var groups=a===null?null:groupApps(a);
  var counts={duplicate:0,test:0,missingTown:0,metricsUnchecked:0,emailPending:0,registration:0,profileMissing:0,activation:0,active:0,conflict:0};
  var queue=[];
  (groups||[]).forEach(g=>{
    var records=g.records,latest=records.slice().sort((x,y)=>clean(y.createdAt).localeCompare(clean(x.createdAt)))[0];
    var e=records.map(x=>validEmail(x.email)).find(Boolean),identity=e&&ids.get(e),profile=identity&&profiles.get(identity.uid),led=identity&&l&&l[identity.uid];
    var name=clean(latest.name)||'Unnamed creator',duplicate=records.length>1,t=records.map(town).find(Boolean),metrics=records.some(checked),isTest=records.some(testLooking);
    if(duplicate)counts.duplicate++;if(g.conflict)counts.conflict++;if(isTest)counts.test++;if(!t)counts.missingTown++;if(!metrics)counts.metricsUnchecked++;
    if(i&&!identity)counts.emailPending++;
    if(identity&&!identity.registered)counts.registration++;
    if(identity&&p&&!profile)counts.profileMissing++;
    if(identity&&identity.registered&&profile&&l&&(!led||!led.referralCode))counts.activation++;
    if(identity&&profile&&led&&led.referralCode&&led.referralActive!==false)counts.active++;
    // One highest-priority task per candidate. No status mutations.
    var task='',priority=0;
    if(isTest){task='Review possible test account';priority=100;}
    else if(g.conflict||duplicate){task='Review duplicate or conflicting identity';priority=95;}
    else if(i===null||p===null||l===null){task='Check unavailable admin data';priority=90;}
    else if(!identity){task='Request verified Creator Studio sign-in';priority=80;}
    else if(!identity.registered){task='Review verified registration claim';priority=85;}
    else if(!profile){task='Ask creator to finish Studio profile';priority=88;}
    else if(!led||!led.referralCode){task='Review referral activation';priority=83;}
    else if(!t){task='Confirm home town';priority=60;}
    else if(!metrics){task='Verify public portfolio and metrics';priority=55;}
    else{task='Review relevant property and content brief';priority=30;}
    queue.push({name,town:t||'Town unconfirmed',task,priority,latest:clean(latest.createdAt),records:records.length});
  });
  queue.sort((x,y)=>y.priority-x.priority||y.latest.localeCompare(x.latest)||x.name.localeCompare(y.name));
  var sums=l===null?null:Object.values(l).reduce((t,x)=>({sales:t.sales+num(x.verifiedSales),clicks:t.clicks+num(x.verifiedClicks),pending:t.pending+num(x.pendingCommission),approved:t.approved+num(x.approvedCommission),paid:t.paid+num(x.paidCommission)}),{sales:0,clicks:0,pending:0,approved:0,paid:0});
  var content=p===null||subs===null?null:(p.reduce((n,x)=>n+(Array.isArray(x.content)?x.content.length:0),0)+subs.length);
  var registered=i===null||a===null?null:i.filter(x=>x.registered&&x.emailVerified&&a!==null&&(a||[]).some(y=>validEmail(y.email)===validEmail(x.email))).length;
  var active=p===null||l===null||i===null?null:p.filter(x=>verifiedIds.has(x.uid)&&l[x.uid]&&l[x.uid].referralCode&&l[x.uid].referralActive!==false).length;
  return {applications:a===null?null:a.length,distinct:groups===null?null:groups.length,duplicateExtra:groups===null?null:a.length-groups.length,
    identities:i===null?null:verifiedIds.size,registered,profiles:p===null?null:p.length,active,content,
    ledgers:l===null?null:Object.keys(l).length,sums,counts:groups===null?null:counts,queue,partial:([a,i,p,l,subs].some(x=>x===null)),limited:!!s.limited,updatedAt:s.updatedAt||''};
}
return {buildSummary,groupApps,town,socialKey};
});
