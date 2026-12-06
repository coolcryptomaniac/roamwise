// Runs on Node 22+ with the built-in SQLite API; no production credentials or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import worker from './worker.mjs';
import {istDay} from './core.mjs';
function fixture(){
 const sql=new DatabaseSync(':memory:');sql.exec(readFileSync(new URL('./migrations/0001_master.sql',import.meta.url),'utf8'));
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
