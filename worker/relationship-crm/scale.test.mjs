// Synthetic SQLite check: useful for index / rollup regression, NOT a D1 benchmark.
import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
test('large synthetic contact set retains bounded indexed views',()=>{
 const size=process.env.CRM_MILLION_TEST==='1'?1000000:100000;
 const db=new DatabaseSync(':memory:');
 try{
  for(const f of ['0001_master.sql','0002_workspace.sql'])db.exec(readFileSync(new URL('./migrations/'+f,import.meta.url),'utf8'));
  const begin=Date.now();
  db.prepare(`WITH RECURSIVE seq(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM seq WHERE i<?)
   INSERT INTO contacts(email,name,first_name,role,stage,unsub_token,created_at,updated_at)
   SELECT 'synthetic'||i||'@example.com','Synthetic '||i,'Synthetic',CASE WHEN i%2=0 THEN 'creator' ELSE 'customer' END,'prospect','fixture-'||i,'2026-01-01','2026-01-01' FROM seq`).run(size);
  assert.equal(db.prepare('SELECT SUM(n) AS n FROM crm_contact_counts').get().n,size);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM crm_contact_counts').get().n,2);
  const q="SELECT id,name FROM contacts WHERE role=? AND stage=? AND id>? ORDER BY id LIMIT 51";
  const page=db.prepare(q).all('creator','prospect',size-500);
  assert.equal(page.length,51);assert.ok(page[0].id>size-500);
  const plan=db.prepare('EXPLAIN QUERY PLAN '+q).all('creator','prospect',0).map(x=>x.detail).join(' ');
  assert.match(plan,/crm_role_stage_page/);
  const exact=db.prepare('SELECT id FROM contacts WHERE email=?').get('synthetic'+size+'@example.com');
  assert.equal(exact.id,size);
  console.log('Synthetic SQLite contacts:',size,'setup milliseconds:',Date.now()-begin,'indexed page:',plan);
 }finally{db.close();}
});
