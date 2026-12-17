import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,emailKey,birthdayKey,rank,eligible,istDay,birthdayKeys,birthdayMessage,brandedMail,nextBestAction} from '../worker/relationship-crm/core.mjs';
import worker from '../worker/relationship-crm/worker.mjs';
import {dashboard,script} from '../worker/relationship-crm/dashboard.mjs';
test('imports require provenance, valid role and never inherit consent',()=>{
 const x=normalize({name:'Sample Person',email:'SAMPLE@EXAMPLE.COM',role:'artist',source_type:'test',source_ref:'fixture',birthday_opt_in:1,updates_opt_in:1});
 assert.equal(x.email,'sample@example.com');assert.equal(x.first_name,'Sample');
 assert.equal(x.birthday_opt_in,undefined);assert.equal(x.updates_opt_in,undefined);
 assert.throws(()=>normalize({name:'Sample',email:'a@example.com',role:'artist'}));
 assert.throws(()=>emailKey('x@example.com\r\nBcc: a@example.com'));
});
test('priority reflects relationship evidence, not demographics',()=>{
 assert.equal(rank({stage:'prospect'}).score,0);
 assert.equal(rank({stage:'active',fit:30,replied:1,verified:1,updates_opt_in:1}).score,100);
 assert.equal(rank({stage:'active',fit:30,suppressed:1}).score,0);
 assert.equal(rank({stage:'declined',fit:30,replied:1}).score,0);
});
test('explicit category permission and suppression',()=>{
 assert.equal(eligible({stage:'engaged',birthday_opt_in:1,updates_opt_in:0},'birthday'),true);
 assert.equal(eligible({stage:'engaged',birthday_opt_in:1,updates_opt_in:0},'update'),false);
 assert.equal(eligible({stage:'engaged',birthday_opt_in:1,suppressed:1},'birthday'),false);
 assert.equal(eligible({stage:'declined',updates_opt_in:1},'update'),false);
 assert.equal(eligible({stage:'active',updates_opt_in:true},'update'),false);
});
test('birthdays use IST and clear leap-day rule',()=>{
 assert.equal(istDay(new Date('2026-12-06T20:00:00Z')),'2026-12-07');
 assert.equal(birthdayKey('02-29'),'02-29');assert.throws(()=>birthdayKey('02-30'));
 assert.deepEqual(birthdayKeys('2027-02-28'),['02-28','02-29']);
 assert.deepEqual(birthdayKeys('2028-02-28'),['02-28']);
});
test('birthday is a greeting not a coupon; HTML escapes imported text',()=>{
 const m=birthdayMessage({first_name:'<script>alert(1)</script>'});
 const h=brandedMail(m.subject,m.body,'https://example.com/preferences?a=1&b=2');
 assert.ok(!h.html.includes('<script>'));assert.ok(h.html.includes('&lt;script&gt;'));
 assert.ok(h.html.includes('&amp;'));assert.ok(!m.body.includes('% off'));
});
test('private endpoints fail closed and dashboard is only shell',async()=>{
 const db={prepare(){throw Error('unauthorized access reached DB');}};
 const r=await worker.fetch(new Request('https://example.com/api/contacts'),{CRM_DB:db,CRM_ADMIN_TOKEN:'a'.repeat(48)});
 assert.equal(r.status,401);
 const r2=await worker.fetch(new Request('https://example.com/api/config',{headers:{Authorization:'Bearer '+'a'.repeat(48)}}),{CRM_DB:db,CRM_ADMIN_TOKEN:'a'.repeat(48)});
 assert.equal(r2.status,200);assert.equal((await r2.json()).sendEnabled,false);
 assert.ok(dashboard.includes('Locked'));assert.doesNotThrow(()=>new Function(script));
});
test('disabled cron does not call the database or send',async()=>{
 await worker.scheduled({scheduledTime:Date.now()},{CRM_DB:{prepare(){throw Error('should not query');}}},{waitUntil(){throw Error('should not run');}});
});

test('next best action uses reviewed relationship state and category, never overrides suppression',()=>{
 assert.match(nextBestAction({role:'athlete',stage:'active'}),/fitness/);
 assert.match(nextBestAction({role:'investor',stage:'prospect'}),/Verify/);
 assert.match(nextBestAction({role:'property',stage:'active',next_action_at:'2026-01-01'},'2026-01-02'),/scheduled follow-up/);
 assert.match(nextBestAction({role:'creator',stage:'active',suppressed:1}),/do not contact/);
});

test('Firebase production mode rejects shared bearer token and allows only the canonical portal to frame the shell',async()=>{
 const db={prepare(){throw Error('unauthorized request reached database');}};
 const env={CRM_DB:db,CRM_AUTH_MODE:'firebase',CRM_ADMIN_TOKEN:'a'.repeat(48)};
 const r=await worker.fetch(new Request('https://crm.example.com/api/contacts',{headers:{Authorization:'Bearer '+'a'.repeat(48)}}),env);
 assert.equal(r.status,401);
 const shell=await worker.fetch(new Request('https://crm.example.com/'),env);
 assert.match(shell.headers.get('Content-Security-Policy'),/frame-ancestors https:\/\/roamwise\.co\.in/);
 assert.equal(shell.headers.get('X-Frame-Options'),null);
 assert.ok(!((await shell.text()).includes('sample@example.com')));
});
test('Firebase authorization requires verified email, MFA, and live matching admin document',async()=>{
 const {firebaseAdmin}=await import('../worker/relationship-crm/auth.mjs');
 const req=new Request('https://crm.example.com/api/contacts',{headers:{Authorization:'Bearer synthetic-token'}});
 const claims={uid:'synthetic',email_verified:true,firebase:{sign_in_second_factor:'phone'}};
 let reads=0;
 const fetcher=async(url,opts)=>{reads++;assert.ok(url.endsWith('/admins/synthetic'));assert.equal(opts.headers.Authorization,'Bearer synthetic-token');return Response.json({name:'projects/roamwisepro/databases/(default)/documents/admins/synthetic'});};
 assert.equal(await firebaseAdmin(req,{verify:async()=>({...claims,firebase:{}}),fetcher}),null);
 assert.equal(await firebaseAdmin(req,{verify:async()=>({...claims,email_verified:false}),fetcher}),null);assert.equal(reads,0);
 assert.equal(await firebaseAdmin(req,{verify:async()=>claims,fetcher:async()=>new Response('',{status:404})}),null);
 assert.equal(await firebaseAdmin(req,{verify:async()=>claims,fetcher}), 'synthetic');
 assert.equal(await firebaseAdmin(req,{verify:async()=>{throw Error('invalid signature')},fetcher}),null);
});

test('Google admin viewing is limited to explicit read authorization; writes require MFA',async()=>{
 const {firebaseAdmin}=await import('../worker/relationship-crm/auth.mjs');
 const req=new Request('https://crm.example.com/api/contacts',{headers:{Authorization:'Bearer synthetic'}});
 const claims={uid:'synthetic',email_verified:true,firebase:{sign_in_provider:'google.com'}};
 const opts={verify:async()=>claims,fetcher:async()=>Response.json({name:'projects/roamwisepro/databases/(default)/documents/admins/synthetic'})};
 assert.equal(await firebaseAdmin(req,opts),null);
 assert.equal(await firebaseAdmin(req,{...opts,allowView:true}),'synthetic');
 assert.equal(await firebaseAdmin(req,{...opts,allowView:true,fetcher:async()=>new Response('',{status:403})}),null);
 assert.equal(await firebaseAdmin(req,{...opts,allowView:true,verify:async()=>({...claims,firebase:{sign_in_provider:'password'}})}),null);
});

test('authenticator setup uses modular Firebase and admin links, not compat TOTP',async()=>{
 const {readFileSync}=await import('node:fs');
 const read=p=>readFileSync(new URL('../'+p,import.meta.url),'utf8');
 const js=read('admin/atlas-authenticator.js'),html=read('admin/atlas-authenticator.html'),admin=read('admin/index.html');
 assert.match(js,/firebase-auth\.js/);assert.match(js,/TotpMultiFactorGenerator\.generateSecret/);
 assert.match(js,/TotpMultiFactorGenerator\.assertionForEnrollment/);assert.match(js,/TotpMultiFactorGenerator\.assertionForSignIn/);
 assert.ok(!js.includes('verifyPhoneNumber'));assert.ok(html.includes('atlas-authenticator.js'));
 assert.ok(admin.includes('href="atlas-authenticator.html"'));assert.ok(!admin.includes('firebase.auth.TotpMultiFactorGenerator'));
 assert.ok(dashboard.includes('Relationship Atlas'));assert.ok(script.includes('Your CRM is ready for its first contacts'));
});
