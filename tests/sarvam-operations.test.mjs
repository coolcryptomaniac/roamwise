import test from 'node:test';
import assert from 'node:assert/strict';
import {budgetRow,operationsSnapshot} from '../worker/lib/sarvam-operations.js';
import {handleSarvamStartup} from '../worker/handlers/sarvam-startup.js';
test('meters preserve unknowns, zero caps and overspend',()=>{
  assert.deepEqual(budgetRow(undefined,100),{usedPaise:null,capPaise:100,remainingPaise:null,percent:null});
  assert.equal(budgetRow(110,100).remainingPaise,0);
  assert.equal(budgetRow(110,100).percent,110);
  assert.equal(budgetRow(0,0).percent,null);
});
test('operations separates grant and other model governor, reports warnings without keys',()=>{
  const env={SARVAM_STARTUP_KEY:'do-not-export',SARVAM_STARTUP_ENABLED:'true',SARVAM_GRANT_END:'2026-12-20T00:00:00Z',SARVAM_STARTUP_BUDGET:{},FIREBASE_SERVICE_ACCOUNT_JSON:'private'};
  const grant={active:true,paused:false,totalPaise:1000,dayPaise:90,monthPaise:1000,buckets:{voice:1000},limits:{total:2500,day:100,month:1200,buckets:{voice:2000}}};
  const out=operationsSnapshot(env,grant,{ok:true,spent:50,cap:200,freeDaily:100,freeLeft:90,revenue:1000,fixed:400},new Date('2026-12-13T00:00:00Z'));
  assert.equal(out.grant.unallocatedPaise,500);assert.equal(out.grant.daysLeft,7);
  assert.ok(out.warnings.includes('daily_budget_80'));assert.ok(out.warnings.includes('grant_expiry_near'));
  assert.equal(out.managed.paidBudget.usedPaise,50);assert.equal(out.managed.freeDaily.usedPaise,10);
  assert.ok(out.features.every(f=>f.providerVerified===false));
  assert.ok(!JSON.stringify(out).includes('do-not-export'));assert.ok(!JSON.stringify(out).includes('private'));
});
test('missing ledgers stay unknown; anonymous operations request rejected',async()=>{
  const out=operationsSnapshot({},null,null);
  assert.equal(out.grant.total.usedPaise,null);assert.equal(out.managed.available,false);
  assert.ok(out.warnings.includes('grant_ledger_unavailable'));
  const r=await handleSarvamStartup(new Request('https://example.test/voice/sarvam/startup/operations'),{},'voice/sarvam/startup/operations');
  assert.equal(r.status,401);
});
