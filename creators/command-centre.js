/* Creator Command Centre: one overview and explicit drill-down views. Read-only triage. */
(function(){
'use strict';
var dash=document.getElementById('caDash');if(!dash)return;
var hero=dash.querySelector('.ca-hero');if(!hero)return;
var $=id=>document.getElementById(id);
var nav=document.createElement('nav');nav.id='rwCreatorNav';nav.setAttribute('aria-label','Creator management views');
var names=[['overview','Overview'],['people','People & onboarding'],['matches','Match & offers'],['content','Content review'],['money','Payments & earnings'],['advanced','Advanced'],['all','All tools']];
var view='overview';
var navBtns={};
names.forEach(([k,label])=>{var b=document.createElement('button');b.type='button';b.textContent=label;b.dataset.view=k;b.setAttribute('aria-controls','caDash');b.onclick=()=>select(k);nav.appendChild(b);navBtns[k]=b;});
hero.insertAdjacentElement('afterend',nav);
var panel=document.createElement('section');panel.id='rwOpsOverview';panel.className='ca-panel rw-ops-overview';
panel.innerHTML='<div class="rw-ops-header"><div><small>FOUNDER COMMAND CENTRE</small><h2>Creator network, at a glance</h2><p>Review-first intelligence. Application, registration, activation, submissions and earnings are distinct.</p></div><button type="button" class="ca-action secondary" id="rwOpsRefresh">Refresh dashboard</button></div><p id="rwOpsStatus" role="status">Loading verified creator records…</p><div id="rwOpsMetrics" class="rw-ops-metrics"></div><div id="rwOpsWarnings"></div><div class="rw-ops-columns"><article class="rw-ops-card"><h3>Daily action queue</h3><p>Rules prioritize the next review per candidate. No automatic invitations, approvals or payments.</p><div id="rwOpsQueue"></div><button type="button" data-go="people" class="ca-action secondary">Open creator pipeline</button></article><article class="rw-ops-card"><h3>Money & payout readiness</h3><p>Ledger totals only, not actual bank settlement. No automatic transfer from this view.</p><div id="rwOpsMoney" class="rw-ops-money"></div><ol><li>Verify the creator, agreed brief, approved work and completed, non-refunded sale.</li><li>Reconcile the ledger and confirm verified payout details and applicable tax.</li><li>Review the monthly payrun, then confirm the transfer and record its reference.</li></ol><button type="button" class="ca-action secondary" data-go="money">Open payment checks</button> <a href="../admin/" class="rw-ops-link">Finance admin ↗</a></article></div>';
nav.insertAdjacentElement('afterend',panel);
var banner=document.createElement('div');banner.className='rw-ops-banner';banner.setAttribute('role','note');banner.textContent='Safety: verify creator consent, location and portfolio before offers. The queue prepares decisions; a human approves any legal, financial or publication action.';
panel.insertAdjacentElement('afterend',banner);
function bucket(el){
  var id=el.id||'';
  if(id==='rwOpsOverview')return 'overview';
  if(id==='caStats'||id==='rsPanel'||id==='rwIntelligence'||el.classList.contains('ca-grid'))return 'people';
  if(id==='rwOpportunityDesk'||id==='rwGeoPanel'||id==='bdPanel')return 'matches';
  if(id==='caProtection'||id==='rwCreatorLedgerInsights')return 'money';
  if(id==='caUnified')return 'people content';
  if(id==='rwPublishReview'||id==='rwListingLink')return 'advanced';
  if(el.querySelector('#caContent')&&el.classList.contains('ca-panel'))return 'content';
  return '';
}
function classify(){
  Array.from(dash.children).forEach(el=>{var key=bucket(el);if(key)el.dataset.rwOpsView=key;});
  // Inside the existing unified wrapper, distinguish identity claims from submissions.
  var claims=$('caClaims'),submissions=$('caSubmissions');
  if(claims&&claims.closest('.ca-panel'))claims.closest('.ca-panel').dataset.rwOpsView='people';
  if(submissions&&submissions.closest('.ca-panel'))submissions.closest('.ca-panel').dataset.rwOpsView='content';
}
function select(k){
  if(!navBtns[k])k='overview';view=k;dash.dataset.rwOpsSelected=k;
  nav.querySelectorAll('button').forEach(b=>{if(b.dataset.view===k)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current')});
  classify();document.querySelectorAll('#caDash [data-rw-ops-view]').forEach(el=>{el.classList.toggle('rw-ops-hidden',k!=='all'&&!el.dataset.rwOpsView.split(' ').includes(k));});
}
function number(v){return v==null?'Unavailable':Number(v).toLocaleString('en-IN')}
function money(v){return v==null?'Unavailable':'₹'+Number(v).toLocaleString('en-IN',{maximumFractionDigits:2})}
function add(parent,tag,text,cls){var n=document.createElement(tag);if(cls)n.className=cls;n.textContent=text;parent.appendChild(n);return n}
function metric(parent,label,val,note){var div=add(parent,'div','','rw-ops-metric');add(div,'small',label);add(div,'strong',val);if(note)add(div,'span',note);}
function render(){
  var api=window.RWCreatorAdmin,status=$('rwOpsStatus'),m=$('rwOpsMetrics'),q=$('rwOpsQueue'),w=$('rwOpsWarnings'),moneyArea=$('rwOpsMoney');
  var s=api&&api.getOpsSummary&&api.getOpsSummary();m.replaceChildren();q.replaceChildren();w.replaceChildren();moneyArea.replaceChildren();
  if(!s){status.textContent='Waiting for verified admin data. Refresh if the connection was interrupted.';return;}
  status.textContent=(s.partial?'Some sources unavailable. ':'')+(s.limited?'One or more sources reached the current 250-record read cap; totals are provisional. ':'')+'Last loaded '+(s.updatedAt?new Date(s.updatedAt).toLocaleString('en-IN',{timeZone:'Asia/Kolkata'}):'just now')+' IST.';
  metric(m,'Applications',number(s.applications),'Raw submissions, not verified people');
  metric(m,'Distinct candidate groups',number(s.distinct),number(s.duplicateExtra)+' repeat records; identity review required');
  metric(m,'Verified email identities',number(s.identities),'May include admin/test identities');
  metric(m,'Registered creators',number(s.registered),'Matched to a creator application');
  metric(m,'Complete Studio profiles',number(s.profiles),'Created profiles, not activation');
  metric(m,'Active referral creators',number(s.active),'Verified identities + active referral codes');
  metric(m,'Submitted content',number(s.content),'Legacy and link submissions; not approved');
  metric(m,'Verified sales',number(s.sums&&s.sums.sales),'Reconciled ledger; not subscribers');
  if(s.counts){var c=s.counts;add(w,'p',c.duplicate+' duplicate groups · '+c.conflict+' cross-identity social conflicts · '+c.test+' possible test groups · '+c.missingTown+' groups missing a usable town · '+c.metricsUnchecked+' groups without checked platform metrics.','rw-ops-warning');}
  if(s.queue.length){s.queue.slice(0,12).forEach(x=>{var row=add(q,'div','','rw-ops-row');var info=add(row,'div','');add(info,'strong',x.name);add(info,'span',x.town+' · '+x.records+' application'+(x.records===1?'':'s'));add(row,'b',x.task,'rw-ops-task');});if(s.queue.length>12)add(q,'p','Showing 12 of '+s.queue.length+' candidate groups. Open creator pipeline for the full roster.','rw-ops-muted');}
  else add(q,'p',s.applications===null?'Application data unavailable.':'No application records.','rw-ops-muted');
  metric(moneyArea,'Ledger records',number(s.ledgers),'Not payout-ready recipients');
  metric(moneyArea,'Verified clicks',number(s.sums&&s.sums.clicks),'');
  metric(moneyArea,'Pending commission',money(s.sums&&s.sums.pending),'Await reconciliation');
  metric(moneyArea,'Approved commission',money(s.sums&&s.sums.approved),'Review payrun; not necessarily payable');
  metric(moneyArea,'Recorded paid commission',money(s.sums&&s.sums.paid),'Confirm provider/bank reference');
  if(s.sums&&s.sums.approved===0)add(moneyArea,'p','No approved commission shown in the creator ledger.','rw-ops-muted');
}
panel.addEventListener('click',e=>{var b=e.target.closest('button[data-go]');if(b){select(b.dataset.go);nav.scrollIntoView({block:'start',behavior:'auto'});}});
$('rwOpsRefresh').onclick=()=>{if(window.RWCreatorAdmin)window.RWCreatorAdmin.refresh();};
window.addEventListener('rw-creator-ops-update',render);
var pending=false;new MutationObserver(function(m){if(m.every(x=>panel.contains(x.target)||nav.contains(x.target)||banner.contains(x.target)))return;if(pending)return;pending=true;requestAnimationFrame(()=>{pending=false;select(view);});}).observe(dash,{childList:true,subtree:true});
select(view);render();
})();
