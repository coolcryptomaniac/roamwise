import { firebaseAdmin, PORTAL } from './auth.mjs';
import { ROLES, STAGES, clean, normalize, emailKey, birthdayKey, rank, eligible, istDay, birthdayKeys, birthdayMessage, brandedMail, escapeHtml, nextBestAction, fromSourceEvent } from './core.mjs';
import { dashboard, script } from './dashboard.mjs';
const json=(v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
const html=(v,embed=false)=>new Response(v,{headers:{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer',...(embed?{}:{'X-Frame-Options':'DENY'}),'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; form-action 'self'; frame-ancestors "+(embed?PORTAL:"'none'")+"; base-uri 'none'"}});
const now=()=>new Date().toISOString();
const stmt=(db,sql,...args)=>db.prepare(sql).bind(...args);
const one=(db,sql,...args)=>stmt(db,sql,...args).first();
const all=async(db,sql,...args)=>(await stmt(db,sql,...args).all()).results;
const run=(db,sql,...args)=>stmt(db,sql,...args).run();
const rows=r=>Number(r?.meta?.changes||0);
async function allowed(req,env,key='CRM_ADMIN_TOKEN'){
 const s=String(env[key]||'');if(s.length<40)return false;
 const t=req.headers.get('Authorization')||'';if(!t.startsWith('Bearer ')||t.length>512)return false;
 const bytes=v=>new TextEncoder().encode(v);
 const [a,b]=await Promise.all([crypto.subtle.digest('SHA-256',bytes(s)),crypto.subtle.digest('SHA-256',bytes(t.slice(7)))]);
 let diff=0;const x=new Uint8Array(a),y=new Uint8Array(b);for(let i=0;i<x.length;i++)diff|=x[i]^y[i];return diff===0;
}
async function payload(req){if(!req.headers.get('Content-Type')?.includes('application/json'))throw Error('JSON required');const v=await req.text();if(v.length>200000)throw Error('Request too large');return JSON.parse(v);}
const idOf=s=>{const n=Number(s);if(!Number.isSafeInteger(n)||n<1)throw Error('Invalid ID');return n;};
const fields='id,email,name,first_name,role,organization,city,country,website,social,interests,notes,stage,owner,fit,replied,verified,score,score_reason,last_contact_at,next_action_at,birthday_md,birthday_opt_in,updates_opt_in,suppressed,created_at,updated_at';
async function updateScore(db,id){const c=await one(db,'SELECT * FROM contacts WHERE id=?',id);if(!c)return;const r=rank(c);await run(db,'UPDATE contacts SET score=?,score_reason=? WHERE id=?',r.score,r.reason,id);}
async function ingest(db,raw){
 const p=normalize(raw),at=now();
 if(await one(db,'SELECT email FROM suppressions WHERE email=?',p.email))return {email:p.email,status:'suppressed'};
 let c=await one(db,'SELECT id,name FROM contacts WHERE email=?',p.email);
 if(c&&c.name.toLowerCase()!==p.name.toLowerCase())return {email:p.email,status:'identity_conflict',id:c.id};
 if(!c){await run(db,'INSERT OR IGNORE INTO contacts(email,name,first_name,role,organization,city,country,website,social,interests,notes,stage,owner,unsub_token,created_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',p.email,p.name,p.first_name,p.role,p.organization,p.city,p.country,p.website,p.social,p.interests,p.notes,p.stage,p.owner,crypto.randomUUID()+crypto.randomUUID(),at,at);c=await one(db,'SELECT id,name FROM contacts WHERE email=?',p.email);if(!c||c.name.toLowerCase()!==p.name.toLowerCase())return {email:p.email,status:'identity_conflict'};}
 await run(db,'INSERT OR IGNORE INTO sources(contact_id,source_type,source_ref,observed_at) VALUES(?,?,?,?)',c.id,p.source_type,p.source_ref,at);
 // Import historical sends only as evidence, never as consent or an instruction to send.
 const history=Array.isArray(raw.history)?raw.history.slice(0,10):[];
 for(const h of history){
  const kind=clean(h.kind,40),ref=clean(h.source_ref,500),occurred=clean(h.occurred_at,30);
  if(!['sent','reply','meeting','purchase','booking','gift','note'].includes(kind)||!ref||!Number.isFinite(Date.parse(occurred)))continue;
  const at2=new Date(occurred).toISOString();
  await db.batch([stmt(db,'INSERT OR IGNORE INTO interactions(contact_id,kind,detail,source_ref,occurred_at) VALUES(?,?,?,?,?)',c.id,kind,clean(h.detail,800),ref,at2),stmt(db,"UPDATE contacts SET last_contact_at=MAX(last_contact_at,?),replied=CASE WHEN ?='reply' THEN 1 ELSE replied END WHERE id=?",at2,kind,c.id)]);
 }
 await updateScore(db,c.id);return {email:p.email,status:'recorded',id:c.id};
}
async function scheduleBirthdays(env,day){
 const db=env.CRM_DB,year=Number(day.slice(0,4)),at=now();let planned=0;
 for(const md of birthdayKeys(day)){
  const list=await all(db,"SELECT id,first_name FROM contacts WHERE birthday_md=? AND birthday_opt_in=1 AND suppressed=0 AND birthday_year_planned<? AND stage!='declined' ORDER BY birthday_year_planned,id LIMIT 50",md,year);
  for(const p of list){const m=birthdayMessage(p),status=env.CRM_AUTO_BIRTHDAY==='true'?'approved':'draft';
   const res=await db.batch([stmt(db,"INSERT OR IGNORE INTO outbox(contact_id,dedupe_key,kind,subject,body,status,due_at,created_at,updated_at) SELECT id,?,'birthday',?,?,?,?,?,? FROM contacts WHERE id=? AND birthday_opt_in=1 AND suppressed=0 AND stage!='declined' AND birthday_year_planned<?",'birthday:'+year+':'+p.id,m.subject,m.body,status,at,at,at,p.id,year),stmt(db,'UPDATE contacts SET birthday_year_planned=? WHERE id=? AND EXISTS(SELECT 1 FROM outbox WHERE dedupe_key=?)',year,p.id,'birthday:'+year+':'+p.id)]);
   planned+=rows(res[0]);
  }
 }return planned;
}
async function sendDue(env,day){
 if(env.CRM_AUTH_MODE==='firebase'||env.CRM_SEND_ENABLED!=='true'||!env.BREVO_API_KEY||!env.CRM_SENDER_EMAIL||!env.CRM_PUBLIC_ORIGIN)return {sent:0,mode:'disabled'};
 const origin=new URL(env.CRM_PUBLIC_ORIGIN);if(origin.protocol!=='https:'||origin.pathname!=='/'||origin.search||origin.hash||origin.username||origin.password)throw Error('Invalid CRM origin');
 const db=env.CRM_DB,parsed=Number(env.CRM_DAILY_CAP??10),cap=Number.isFinite(parsed)?Math.max(0,Math.min(50,Math.floor(parsed))):0;let sent=0;
 if(cap===0)return {sent:0,mode:'cap_zero'};
  // Cancel expired birthday approvals/drafts; they must not be delivered on a different day.
 await run(db,"UPDATE outbox SET status='cancelled',updated_at=? WHERE kind='birthday' AND status IN ('draft','approved') AND due_at<?",now(),new Date(day+'T00:00:00+05:30').toISOString());

 const list=await all(db,"SELECT o.id FROM outbox o JOIN contacts c ON c.id=o.contact_id WHERE o.status='approved' AND o.due_at<=? AND c.suppressed=0 AND c.stage!='declined' AND c.last_attempt_day!=? AND ((o.kind='birthday' AND c.birthday_opt_in=1) OR (o.kind='update' AND c.updates_opt_in=1)) ORDER BY o.due_at,o.id LIMIT 20",now(),day);
 for(const item of list){const claim=crypto.randomUUID(),at=now();
  const result=await db.batch([
   stmt(db,'INSERT OR IGNORE INTO daily_budget(day,used) VALUES(?,0)',day),
   stmt(db,"UPDATE outbox SET status='sending',claim=?,updated_at=? WHERE id=? AND status='approved' AND (SELECT used FROM daily_budget WHERE day=?)<? AND EXISTS(SELECT 1 FROM contacts c WHERE c.id=outbox.contact_id AND c.suppressed=0 AND c.stage!='declined' AND c.last_attempt_day!=? AND ((outbox.kind='birthday' AND c.birthday_opt_in=1 AND substr(outbox.dedupe_key,10,4)=? AND c.birthday_md IN (?,?)) OR (outbox.kind='update' AND c.updates_opt_in=1)))",claim,at,item.id,day,cap,day,day.slice(0,4),...([birthdayKeys(day)[0],birthdayKeys(day)[1]||birthdayKeys(day)[0]])),
   stmt(db,"UPDATE daily_budget SET used=used+1 WHERE day=? AND EXISTS(SELECT 1 FROM outbox WHERE id=? AND claim=? AND status='sending')",day,item.id,claim),
   stmt(db,"UPDATE contacts SET last_attempt_day=? WHERE id=(SELECT contact_id FROM outbox WHERE id=? AND claim=? AND status='sending')",day,item.id,claim)
  ]);if(!rows(result[1]))continue;
  const m=await one(db,'SELECT o.*,c.email,c.unsub_token,c.suppressed,c.stage,c.birthday_opt_in,c.updates_opt_in FROM outbox o JOIN contacts c ON c.id=o.contact_id WHERE o.id=? AND o.claim=?',item.id,claim);
  if(!eligible(m,m.kind)){await run(db,"UPDATE outbox SET status='cancelled',updated_at=? WHERE id=? AND claim=?",now(),item.id,claim);continue;}
  let status='uncertain',ref='';
  try{const unsub=origin.origin+'/unsubscribe?token='+encodeURIComponent(m.unsub_token),mail=brandedMail(m.subject,m.body,unsub);
   const r=await fetch('https://api.brevo.com/v3/smtp/email',{method:'POST',headers:{'api-key':env.BREVO_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({sender:{email:env.CRM_SENDER_EMAIL,name:'RoamWise'},to:[{email:m.email}],subject:mail.subject,htmlContent:mail.html,textContent:mail.text}),signal:AbortSignal.timeout(15000)});
   if(r.ok){status='sent';ref=clean((await r.json().catch(()=>({}))).messageId,200);sent++;}else if(r.status>=400&&r.status<500&&r.status!==408&&r.status!==429){status='rejected';}
  }catch{/* uncertain: never automatically retry after a possible provider acceptance */}
  await run(db,'UPDATE outbox SET status=?,provider_ref=?,updated_at=? WHERE id=? AND claim=?',status,ref,now(),item.id,claim);
 }return {sent,mode:'enabled'};
}
async function suppress(db,c){const at=now();await db.batch([stmt(db,'INSERT OR IGNORE INTO suppressions(email,recorded_at) VALUES(?,?)',c.email,at),stmt(db,"UPDATE contacts SET suppressed=1,birthday_opt_in=0,updates_opt_in=0,score=0,score_reason='Suppressed',updated_at=? WHERE id=?",at,c.id),stmt(db,"UPDATE outbox SET status='cancelled',updated_at=? WHERE contact_id=? AND status IN ('draft','approved')",at,c.id),stmt(db,"INSERT INTO consent_events(contact_id,category,granted,evidence,occurred_at) VALUES(?,'all',0,'Suppression requested',?)",c.id,at)]);}
export default {
 async fetch(req,env){
  const u=new URL(req.url),p=u.pathname,db=env.CRM_DB,method=req.method;
  if(p==='/'&&method==='GET')return html(dashboard,env.CRM_AUTH_MODE==='firebase');
  if(p==='/dashboard.js'&&method==='GET'){return new Response(script,{headers:{'Content-Type':'text/javascript; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});}
  if(!db)return json({error:'CRM database not configured'},503);
  if(p==='/unsubscribe'&&(method==='GET'||method==='POST')){
   const token=u.searchParams.get('token')||'';if(!/^[a-f0-9-]{72}$/.test(token))return html('<h1>Invalid preference link</h1>');
   const c=await one(db,'SELECT id,email FROM contacts WHERE unsub_token=?',token);if(!c)return html('<h1>Invalid preference link</h1>');
   if(method==='POST'){await suppress(db,c);return html('<h1>Your email preferences have been updated.</h1><p>No more CRM marketing or birthday emails.</p>');}
   return html('<h1>RoamWise email preferences</h1><form method="post"><button>Unsubscribe from CRM birthday and update emails</button></form>');
  }
  if(p==='/api/ingest'&&method==='POST'){
   if(env.CRM_INGEST_ENABLED!=='true'||!await allowed(req,env,'CRM_INGEST_TOKEN'))return json({error:'Unauthorized'},401);
   try{const events=await payload(req);if(!Array.isArray(events)||!events.length||events.length>25)throw Error('Provide 1–25 source events');
    const outcomes=[];for(const ev of events){try{const result=await ingest(db,fromSourceEvent(ev));outcomes.push({status:result.status});}catch{outcomes.push({status:'invalid_or_failed'});}}
    return json({outcomes});
   }catch(e){return json({error:clean(e.message,150)},400);}
  }
  const access=env.CRM_AUTH_MODE==='firebase'?await firebaseAdmin(req,{allowView:method==='GET',includeAccess:true}):await allowed(req,env)?{uid:'local-admin',write:true}:null;
  const actor=access?.uid;
  if(!actor)return json({error:'Unauthorized — sign in through the RoamWise admin console with Firebase MFA'},401);
  if(method==='POST'&&env.CRM_AUTH_MODE==='firebase')await run(db,'INSERT INTO crm_admin_audit(actor,action,occurred_at) VALUES(?,?,?)',actor,p,now());
  try{
   if(p==='/api/config'&&method==='GET')return json({roles:ROLES,stages:STAGES,writeAllowed:access.write,sendEnabled:env.CRM_AUTH_MODE!=='firebase'&&env.CRM_SEND_ENABLED==='true',birthdayAuto:env.CRM_AUTO_BIRTHDAY==='true',ingestEnabled:env.CRM_INGEST_ENABLED==='true'});
   if(p==='/api/overview'&&method==='GET'){
    const counts=await all(db,'SELECT * FROM crm_contact_counts WHERE n>0');
    const summary={total:0,active:0,verified:0,replied:0,suppressed:0,birthday:0,updates:0,roles:{},stages:{}};
    for(const c of counts){const n=Number(c.n);summary.total+=n;summary.roles[c.role]=(summary.roles[c.role]||0)+n;summary.stages[c.stage]=(summary.stages[c.stage]||0)+n;summary.active+=c.stage==='active'&&!c.suppressed?n:0;summary.verified+=c.verified?n:0;summary.replied+=c.replied?n:0;summary.suppressed+=c.suppressed?n:0;summary.birthday+=c.birthday_opt_in&&!c.suppressed?n:0;summary.updates+=c.updates_opt_in&&!c.suppressed?n:0;}
    const today=istDay(),due=await all(db,"SELECT id,name,role,next_action_at FROM contacts WHERE next_action_at!='' AND next_action_at<=? AND suppressed=0 AND stage!='declined' ORDER BY next_action_at,id LIMIT 6",today);
    const upcoming=[];for(let i=0;i<7;i++){const day=istDay(new Date(Date.now()+i*86400000));for(const md of birthdayKeys(day)){const list=await all(db,"SELECT id,name,role,birthday_md FROM contacts WHERE birthday_md=? AND birthday_opt_in=1 AND suppressed=0 AND stage!='declined' LIMIT 6",md);upcoming.push(...list.map(c=>({...c,day})));}}
    const queue=await all(db,"SELECT id,kind,status,subject FROM outbox WHERE status='draft' ORDER BY due_at,id LIMIT 6");
    const priorities=await all(db,"SELECT id,name,role,score,score_reason FROM contacts WHERE suppressed=0 AND score>0 AND stage!='declined' ORDER BY score DESC,id LIMIT 6");
    const budget=await one(db,'SELECT used FROM daily_budget WHERE day=?',today);
    return json({summary,due,upcoming:upcoming.slice(0,20),queue,priorities,today,used:budget?.used||0,cap:Math.max(0,Math.min(50,Math.floor(Number(env.CRM_DAILY_CAP??10)||0))),cronEnabled:env.CRM_CRON_ENABLED==='true',sendEnabled:env.CRM_SEND_ENABLED==='true',birthdayAuto:env.CRM_AUTO_BIRTHDAY==='true'});
   }
   if(p==='/api/contacts'&&method==='GET'){
    const after=Math.max(0,Math.floor(Number(u.searchParams.get('after'))||0)),role=u.searchParams.get('role')||'',stage=u.searchParams.get('stage')||'',q=clean(u.searchParams.get('email'),254).toLowerCase(),name=clean(u.searchParams.get('name'),120);
    if(role&&!ROLES.includes(role))throw Error('Invalid role');if(stage&&!STAGES.includes(stage))throw Error('Invalid stage');
    if(q){const c=await one(db,'SELECT '+fields+' FROM contacts WHERE email=?',emailKey(q));return json({items:c?[c]:[],next:null});}
    if(name){const prefix=name.replace(/[!%_]/g,c=>'!'+c)+'%';const items=await all(db,"SELECT "+fields+" FROM contacts WHERE name LIKE ? ESCAPE '!' ORDER BY name COLLATE NOCASE,id LIMIT 51",prefix);return json({items:items.slice(0,50),next:null,truncated:items.length>50});}
    const clauses=['id>?'],args=[after];if(role){clauses.push('role=?');args.push(role);}if(stage){clauses.push('stage=?');args.push(stage);}
    const list=await all(db,'SELECT '+fields+' FROM contacts WHERE '+clauses.join(' AND ')+' ORDER BY id LIMIT 51',...args);
    return json({items:list.slice(0,50),next:list.length>50?list[49].id:null});
   }
   if(p==='/api/contact'&&method==='GET'){const c=await one(db,'SELECT '+fields+' FROM contacts WHERE id=?',idOf(u.searchParams.get('id')));return c?json({contact:{...c,next_action:nextBestAction(c)}}):json({error:'Not found'},404);}
   if(p==='/api/profile'&&method==='POST'){
    const v=await payload(req),id=idOf(v.id),c=await one(db,'SELECT * FROM contacts WHERE id=?',id);if(!c)return json({error:'Not found'},404);
    const profile=normalize({...v,email:c.email,stage:c.stage,source_type:'manual',source_ref:'profile-edit'});
    await run(db,'UPDATE contacts SET name=?,first_name=?,role=?,organization=?,city=?,country=?,website=?,social=?,interests=?,updated_at=? WHERE id=?',profile.name,profile.first_name,profile.role,profile.organization,profile.city,profile.country,profile.website,profile.social,profile.interests,now(),id);
    return json({ok:true});
   }
   if(p==='/api/followups'&&method==='GET')return json({items:await all(db,"SELECT "+fields+" FROM contacts WHERE next_action_at!='' AND next_action_at<=? AND suppressed=0 AND stage!='declined' ORDER BY next_action_at,id LIMIT 50",istDay())});
   if(p==='/api/priority'&&method==='GET')return json({items:await all(db,"SELECT "+fields+" FROM contacts WHERE suppressed=0 AND score>0 AND stage!='declined' ORDER BY score DESC,id LIMIT 50")});
   if(p==='/api/import'&&method==='POST'){const input=await payload(req);if(!Array.isArray(input)||input.length>25)throw Error('Import 1–25 records per request');const out=[];for(const r of input){try{out.push(await ingest(db,r));}catch(e){out.push({email:clean(r?.email),error:'Invalid record: '+clean(e.message,140)});}}return json({items:out});}
   if(p==='/api/contact'&&method==='POST'){
    const v=await payload(req),id=idOf(v.id),c=await one(db,'SELECT * FROM contacts WHERE id=?',id);if(!c)return json({error:'Not found'},404);
    if(!STAGES.includes(v.stage))throw Error('Invalid stage');const fit=Number(v.fit);if(!Number.isInteger(fit)||fit<0||fit>30)throw Error('Fit must be 0–30');
    const follow=clean(v.next_action_at,30);if(follow&&!/^\d{4}-\d{2}-\d{2}$/.test(follow))throw Error('Follow-up date must be YYYY-MM-DD');
    await run(db,'UPDATE contacts SET stage=?,fit=?,replied=?,verified=?,owner=?,notes=?,next_action_at=?,updated_at=? WHERE id=?',v.stage,fit,v.replied===true?1:0,v.verified===true?1:0,clean(v.owner,80),clean(v.notes,800),follow,now(),id);
    if(v.stage==='declined')await suppress(db,c);await updateScore(db,id);return json({ok:true});
   }
   if(p==='/api/consent'&&method==='POST'){
    const v=await payload(req),id=idOf(v.id),c=await one(db,'SELECT * FROM contacts WHERE id=?',id);if(!c)return json({error:'Not found'},404);
    const col=v.category==='birthday'?'birthday_opt_in':v.category==='update'?'updates_opt_in':null,evidence=clean(v.evidence,500);
    if(!col||!evidence||typeof v.granted!=='boolean')throw Error('Explicit category, decision and evidence required');
    if(v.granted&&(c.suppressed||c.stage==='declined'))throw Error('Suppressed contact cannot be opted in here');
    const md=v.category==='birthday'?birthdayKey(v.birthday_md||c.birthday_md):c.birthday_md;if(v.granted&&v.category==='birthday'&&!md)throw Error('Self-provided birthday MM-DD required');
    const at=now();await db.batch([stmt(db,'UPDATE contacts SET '+col+'=?,birthday_md=?,updated_at=? WHERE id=?',v.granted?1:0,md,at,id),stmt(db,'INSERT INTO consent_events(contact_id,category,granted,evidence,occurred_at) VALUES(?,?,?,?,?)',id,v.category,v.granted?1:0,evidence,at)]);
    if(!v.granted)await run(db,"UPDATE outbox SET status='cancelled',updated_at=? WHERE contact_id=? AND kind=? AND status IN ('draft','approved')",at,id,v.category);await updateScore(db,id);return json({ok:true});
   }
   if(p==='/api/suppress'&&method==='POST'){const v=await payload(req),c=await one(db,'SELECT id,email FROM contacts WHERE id=?',idOf(v.id));if(!c)return json({error:'Not found'},404);await suppress(db,c);return json({ok:true});}
   if(p==='/api/erase'&&method==='POST'){const v=await payload(req),c=await one(db,'SELECT id,email FROM contacts WHERE id=?',idOf(v.id));if(!c)return json({error:'Not found'},404);await suppress(db,c);await run(db,'DELETE FROM contacts WHERE id=?',c.id);return json({ok:true,retained:'Email suppression only'});}
   if(p==='/api/interaction'&&method==='POST'){
    const v=await payload(req),id=idOf(v.id),kind=clean(v.kind,40),ref=clean(v.source_ref,500),at=clean(v.occurred_at,30)||now();if(!['sent','reply','meeting','purchase','booking','gift','note'].includes(kind)||!ref||!Number.isFinite(Date.parse(at)))throw Error('Invalid interaction');
    await db.batch([stmt(db,'INSERT OR IGNORE INTO interactions(contact_id,kind,detail,source_ref,occurred_at) VALUES(?,?,?,?,?)',id,kind,clean(v.detail,800),ref,at),stmt(db,"UPDATE contacts SET last_contact_at=MAX(last_contact_at,?),replied=CASE WHEN ?='reply' THEN 1 ELSE replied END,updated_at=? WHERE id=?",at,kind,now(),id)]);await updateScore(db,id);return json({ok:true});
   }
   if(p==='/api/history'&&method==='GET'){const id=idOf(u.searchParams.get('id'));return json({sources:await all(db,'SELECT source_type,source_ref,observed_at FROM sources WHERE contact_id=? ORDER BY id DESC LIMIT 50',id),interactions:await all(db,'SELECT kind,detail,source_ref,occurred_at FROM interactions WHERE contact_id=? ORDER BY occurred_at DESC,id DESC LIMIT 50',id),consent:await all(db,'SELECT category,granted,evidence,occurred_at FROM consent_events WHERE contact_id=? ORDER BY id DESC LIMIT 50',id)});}
   if(p==='/api/outbox'&&method==='GET'){const status=u.searchParams.get('status')||'draft';if(!['draft','approved','sending','sent','rejected','uncertain','cancelled'].includes(status))throw Error('Invalid status');return json({items:await all(db,'SELECT o.id,o.kind,o.subject,o.body,o.status,o.due_at,o.provider_ref,c.name,c.email FROM outbox o JOIN contacts c ON c.id=o.contact_id WHERE o.status=? ORDER BY o.due_at,o.id LIMIT 50',status)});}
   if(p==='/api/draft'&&method==='POST'){const v=await payload(req),id=idOf(v.id),c=await one(db,'SELECT * FROM contacts WHERE id=?',id),subject=clean(v.subject,180),body=clean(v.body,6000);if(!eligible(c,'update')||!subject||!body)throw Error('Recorded update opt-in and content required');const at=now();await run(db,"INSERT INTO outbox(contact_id,dedupe_key,kind,subject,body,status,due_at,created_at,updated_at) VALUES(?,?,'update',?,?,'draft',?,?,?)",id,'update:'+crypto.randomUUID(),subject,body,at,at,at);return json({ok:true});}
   if(p==='/api/approval'&&method==='POST'){const v=await payload(req),id=idOf(v.id),status=v.approve===true?'approved':'cancelled';const r=await run(db,"UPDATE outbox SET status=?,updated_at=? WHERE id=? AND status='draft' AND EXISTS(SELECT 1 FROM contacts c WHERE c.id=outbox.contact_id AND c.suppressed=0 AND c.stage!='declined' AND ((kind='birthday' AND c.birthday_opt_in=1) OR (kind='update' AND c.updates_opt_in=1)))",status,now(),id);return json({ok:rows(r)===1});}
   if(p==='/api/birthdays/plan'&&method==='POST')return json({planned:await scheduleBirthdays(env,istDay())});
   return json({error:'Not found'},404);
  }catch(e){return json({error:clean(e.message,200)},400);}
 },
 async scheduled(event,env,ctx){if(!env.CRM_DB||env.CRM_CRON_ENABLED!=='true')return;const day=istDay(new Date(event.scheduledTime));const hour=new Date(event.scheduledTime+19800000).getUTCHours();if(hour<9||hour>=19)return;ctx.waitUntil((async()=>{await scheduleBirthdays(env,day);await sendDue(env,day);})());}
};
