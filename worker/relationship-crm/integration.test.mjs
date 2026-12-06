// Runs on Node 22+ with the built-in SQLite API; no production credentials or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from './worker.mjs';
import {istDay} from './core.mjs';
function fixture(){
 const sql=new DatabaseSync(':memory:');for(const migration of ['0001_master.sql','0002_workspace.sql'])sql.exec(readFileSync(new URL('./migrations/'+migration,import.meta.url),'utf8'));
 const wrap=(query,args=[])=>({
  bind(...a){return wrap(query,a);},
  async first(){return sql.prepare(query).get(...args)||null;},
  async all(){return {results:sql.prepare(query).all(...args)};},
  async run(){return {meta:{changes:Number(sql.prepare(query).run(...args).changes)}};}
 });
 const db={prepare:wrap,async batch(stmts){sql.exec('BEGIN');try{const out=[];for(const s of stmts)out.push(await s.run());sql.exec('COMMIT');return out;}catch(e){sql.exec('ROLLBACK');throw e;}}};
 const token='x'.repeat(48),env={CRM_DB:db,CRM_ADMIN_TOKEN:token,CRM_CRON_ENABLED:'true'};
 async function call(path,body){const r=await worker.fetch(new Request('https://crm.example.com'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);const j=await r.json();assert.equal(r.status,200,JSON.stringify(j));return j;}
 return {sql,env,call};
}
test('SQL migration, historical import, consent, birthday dedupe, outbox, erase',async()=>{
 const {sql,call}=fixture(),day=istDay();
 const input={name:'Sample Artist',email:'sample@example.com',role:'artist',source_type:'gmail',source_ref:'synthetic-1',history:[{kind:'gift',source_ref:'gift-1',detail:'Old gift, no permission',occurred_at:'2026-01-01T00:00:00Z'}],birthday_opt_in:1};
 const result=await call('/api/import',[input,input]);const id=result.items[0].id;assert.ok(id);assert.equal(result.items[1].id,id);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM contacts').get().n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM interactions').get().n,1);
 assert.equal(sql.prepare('SELECT birthday_opt_in FROM contacts').get().birthday_opt_in,0);
 assert.equal((await call('/api/import',[{...input,name:'Different Person'}])).items[0].status,'identity_conflict');
 assert.equal((await call('/api/birthdays/plan',{})).planned,0);
 await call('/api/consent',{id,category:'birthday',granted:true,evidence:'Synthetic permission',birthday_md:day.slice(5)});
 assert.equal((await call('/api/birthdays/plan',{})).planned,1);
 assert.equal((await call('/api/birthdays/plan',{})).planned,0);
 const draft=(await call('/api/outbox')).items[0];assert.equal(draft.kind,'birthday');
 assert.equal((await call('/api/approval',{id:draft.id,approve:true})).ok,true);
 await call('/api/suppress',{id});
 assert.equal(sql.prepare('SELECT status FROM outbox').get().status,'cancelled');
 await call('/api/erase',{id});
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM contacts').get().n,0);
 assert.equal((await call('/api/import',[input])).items[0].status,'suppressed');
 sql.close();
});
test('birthday delivery is capped and only sends opted-in, never repeats',async()=>{
 const {sql,env,call}=fixture(),day=istDay();
 for(let i=1;i<=3;i++){const row={name:'Sample '+i,email:'sample'+i+'@example.com',role:'creator',source_type:'test',source_ref:'synthetic-'+i};const id=(await call('/api/import',[row])).items[0].id;if(i!==3)await call('/api/consent',{id,category:'birthday',granted:true,evidence:'Synthetic permission',birthday_md:day.slice(5)});}
 Object.assign(env,{CRM_AUTO_BIRTHDAY:'true',CRM_SEND_ENABLED:'true',CRM_DAILY_CAP:'1',BREVO_API_KEY:'fake',CRM_SENDER_EMAIL:'founder@example.com',CRM_PUBLIC_ORIGIN:'https://crm.example.com'});
 let sent=[];const original=globalThis.fetch;globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://api.brevo.com/v3/smtp/email');sent.push(JSON.parse(opts.body));return new Response(JSON.stringify({messageId:'synthetic'}),{status:201});};
 try{const run=async()=>{let p;await worker.scheduled({scheduledTime:+new Date(day+'T10:00:00+05:30')},env,{waitUntil(v){p=v;}});await p;};await run();await run();assert.equal(sent.length,1);assert.equal(sql.prepare("SELECT COUNT(*) n FROM outbox WHERE status='sent'").get().n,1);assert.equal(sql.prepare('SELECT used FROM daily_budget').get().used,1);assert.equal(sql.prepare('SELECT COUNT(*) n FROM outbox').get().n,2);assert.ok(sent[0].htmlContent.includes('Unsubscribe')||sent[0].htmlContent.includes('unsubscribe'));}finally{globalThis.fetch=original;sql.close();}
});

test('workspace summary stays correct through import, edits, consent, suppression and erase',async()=>{
 const {sql,call}=fixture(),input={name:'Sample Alpha',email:'alpha@example.com',role:'creator',source_type:'test',source_ref:'alpha'};
 const id=(await call('/api/import',[input,{...input,name:'Sample Beta',email:'beta@example.com',source_ref:'beta'}])).items[0].id;
 let o=await call('/api/overview');assert.equal(o.summary.total,2);assert.equal(o.summary.roles.creator,2);assert.equal(o.sendEnabled,false);
 await call('/api/profile',{id,name:'Sample Alpha',first_name:'Sample',role:'artist',organization:'Studio',city:'Almora'});
 const c=(await call('/api/contact?id='+id)).contact;assert.equal(c.role,'artist');assert.equal(c.city,'Almora');assert.equal(c.email,'alpha@example.com');
 await call('/api/contact',{id,stage:'active',fit:30,verified:true,replied:true,next_action_at:istDay()});
 await call('/api/consent',{id,category:'update',granted:true,evidence:'test consent'});
 o=await call('/api/overview');assert.equal(o.summary.total,2);assert.equal(o.summary.roles.artist,1);assert.equal(o.summary.roles.creator,1);assert.equal(o.summary.active,1);assert.equal(o.summary.verified,1);assert.equal(o.summary.replied,1);assert.equal(o.summary.updates,1);assert.equal(o.due[0].id,id);assert.equal(o.priorities[0].id,id);
 assert.equal((await call('/api/contacts?role=artist&stage=active')).items.length,1);
 assert.equal((await call('/api/contacts?name=sample%20al')).items[0].id,id);
 assert.equal((await call('/api/contacts?name=%25')).items.length,0);
 await call('/api/suppress',{id});o=await call('/api/overview');assert.equal(o.summary.suppressed,1);assert.equal(o.summary.active,0);assert.equal(o.summary.updates,0);assert.equal(o.due.length,0);
 await call('/api/erase',{id});o=await call('/api/overview');assert.equal(o.summary.total,1);assert.equal(o.summary.suppressed,0);sql.close();
});
test('workspace pages use stable bounded results, name search signals truncation',async()=>{
 const {sql,call}=fixture();for(let i=0;i<3;i++)await call('/api/import',Array.from({length:25},(_,j)=>{const n=i*25+j;return {name:'Sample '+n,email:'sample'+n+'@example.com',role:'creator',source_type:'test',source_ref:String(n)};}));
 const a=await call('/api/contacts?role=creator&stage=prospect');assert.equal(a.items.length,50);assert.ok(a.next);
 const b=await call('/api/contacts?role=creator&stage=prospect&after='+a.next);assert.equal(b.items.length,25);assert.equal(b.next,null);assert.ok(b.items[0].id>a.items[49].id);
 const names=await call('/api/contacts?name=Sample');assert.equal(names.items.length,50);assert.equal(names.truncated,true);
 assert.equal((await call('/api/overview')).summary.total,75);sql.close();
});

test('write-only source ingestion is opt-in, scoped, idempotent and does not grant consent',async()=>{
 const {sql,env,call}=fixture(),secret='z'.repeat(48);
 const event={source:'gmail',event:'reply',reference:'synthetic-message',occurred_at:'2026-01-02T00:00:00Z',contact:{name:'Synthetic Creator',email:'synthetic@example.com',role:'creator',birthday_opt_in:1,updates_opt_in:1}};
 const request=(path,body)=>worker.fetch(new Request('https://crm.example.com'+path,{method:body===undefined?'GET':'POST',headers:{Authorization:'Bearer '+secret,'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)}),env);
 env.CRM_INGEST_TOKEN=secret;
 assert.equal((await request('/api/ingest',[event])).status,401);
 env.CRM_INGEST_ENABLED='true';
 const response=await request('/api/ingest',[event,event]);assert.equal(response.status,200);
 assert.deepEqual((await response.json()).outcomes.map(x=>x.status),['recorded','recorded']);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM contacts').get().n,1);
 assert.equal(sql.prepare('SELECT COUNT(*) n FROM interactions').get().n,1);
 const c=(await call('/api/contacts?email=synthetic%40example.com')).items[0];assert.equal(c.replied,1);assert.equal(c.updates_opt_in,0);assert.equal(c.birthday_opt_in,0);
 assert.equal((await request('/api/contacts')).status,401);
 await call('/api/suppress',{id:c.id});const retry=await request('/api/ingest',[event]);assert.equal((await retry.json()).outcomes[0].status,'suppressed');sql.close();
});
