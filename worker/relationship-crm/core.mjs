export const ROLES=Object.freeze(['customer','creator','artist','athlete','property','trek','wellness','investor','mentor','team','vendor','community','media','other']);
export const STAGES=Object.freeze(['prospect','contacted','engaged','active','dormant','declined']);
export const clean=(v,n=240)=>String(v??'').trim().slice(0,n);
export function emailKey(v){const e=clean(v,254).toLowerCase();if(!/^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$/i.test(e))throw Error('Invalid email');return e;}
export function birthdayKey(v){const b=clean(v,5);if(!b)return '';if(!/^\d\d-\d\d$/.test(b))throw Error('Use MM-DD');const d=new Date('2000-'+b+'T00:00:00Z');if(!Number.isFinite(+d)||d.toISOString().slice(5,10)!==b)throw Error('Invalid birthday');return b;}
export function normalize(row){
 const name=clean(row.name,120);if(!name)throw Error('Name required');
 if(!ROLES.includes(row.role))throw Error('Choose a role');
 if(row.stage&&!STAGES.includes(row.stage))throw Error('Invalid stage');
 const first_name=clean(row.first_name,60)||name.split(/\s+/)[0];
 const source_type=clean(row.source_type,60),source_ref=clean(row.source_ref,500);
 if(!source_type||!source_ref)throw Error('Source type and reference required');
 return {email:emailKey(row.email),name,first_name,role:row.role,stage:row.stage||'prospect',organization:clean(row.organization,120),city:clean(row.city,80),country:clean(row.country,80),website:clean(row.website,300),social:clean(row.social,120),interests:clean(row.interests,300),notes:clean(row.notes,800),owner:clean(row.owner,80),source_type,source_ref};
}
export function rank(p){
 if(p.suppressed||p.stage==='declined')return {score:0,reason:'Not eligible for outreach',action:'Respect preference'};
 const parts=[];let score=0;const add=(n,s)=>{score+=n;if(n)parts.push(s+' +'+n);};
 add(Math.max(0,Math.min(30,Number(p.fit)||0)),'Reviewed strategic fit');
 add(p.stage==='active'?30:p.stage==='engaged'?20:p.stage==='contacted'?5:0,'Relationship stage');
 add(p.replied?20:0,'Confirmed reply');add(p.verified?10:0,'Verified relationship');
 add(p.updates_opt_in||p.birthday_opt_in?10:0,'Recorded communication preference');
 return {score:Math.min(100,score),reason:parts.join(' · ')||'Insufficient evidence',action:p.stage==='active'?'Review mutual opportunities':p.replied?'Follow up personally':'Review relevance and permission'};
}
export function eligible(p,kind){return !!p&&!p.suppressed&&p.stage!=='declined'&&(kind==='birthday'?p.birthday_opt_in===1:kind==='update'&&p.updates_opt_in===1);}
export function istDay(now=new Date()){return new Date(+now+19800000).toISOString().slice(0,10);}
export function birthdayKeys(day){const md=day.slice(5);const y=Number(day.slice(0,4));return md==='02-28'&&new Date(Date.UTC(y,1,29)).getUTCMonth()!==1?[md,'02-29']:[md];}
export const escapeHtml=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function birthdayMessage(p){return {subject:'Happy birthday, '+p.first_name+' — warm wishes from RoamWise',body:'Dear '+p.first_name+',\n\nWishing you a joyful birthday, good health and a wonderful year ahead. May it bring meaningful journeys and moments that make you smile.\n\nWith warm wishes from the Himalayas,\nMohit Pandey · RoamWise'};}
export function brandedMail(subject,body,unsub){const text=body+'\n\nManage email preferences: '+unsub;return {subject,text,html:'<!doctype html><html><body style="background:#f2ece3;font:16px Arial;color:#222;padding:16px"><div style="max-width:600px;margin:auto;background:white;border-radius:14px;overflow:hidden"><header style="background:#14101c;color:#e8ba6c;padding:28px;text-align:center;font:28px Georgia">RoamWise · From the Himalayas</header><main style="padding:26px;line-height:1.65;white-space:pre-wrap">'+escapeHtml(body)+'</main><footer style="padding:20px;background:#f2ece3;font-size:12px"><a href="'+escapeHtml(unsub)+'">Manage email preferences / unsubscribe</a></footer></div></body></html>'};}

const NEXT_ACTIONS=Object.freeze({
 customer:'Ask what would make their next trip or shop experience better',
 creator:'Discuss an authentic story, Reel or useful destination guide',
 artist:'Explore a gallery, artwork or merchandise collaboration',
 athlete:'Explore an authentic fitness or lifestyle collaboration',
 property:'Review booking readiness, availability and guest experience',
 trek:'Review safe, verified departures and booking opportunities',
 wellness:'Explore a suitable retreat venue or wellness experience',
 investor:'Prepare a relevant founder update or specific introduction request',
 mentor:'Ask a focused question or request feedback',
 team:'Check workload, support needs and next milestone',
 vendor:'Review fulfilment quality, reliability and current terms',
 community:'Explore a useful local initiative or mutual introduction',
 media:'Offer a relevant, factual story idea',
 other:'Clarify their interests and mutual opportunities'
});
export function nextBestAction(p,day=istDay()){
 if(p.suppressed||p.stage==='declined')return 'Respect communication preferences; do not contact';
 if(!p.verified&&p.stage==='prospect')return 'Verify the source and relevance before outreach';
 if(p.next_action_at&&p.next_action_at<=day)return 'Review scheduled follow-up: '+(NEXT_ACTIONS[p.role]||NEXT_ACTIONS.other);
 if(p.stage==='dormant')return 'Review whether a respectful reconnection makes sense';
 return NEXT_ACTIONS[p.role]||NEXT_ACTIONS.other;
}

const SOURCE_EVENTS=Object.freeze({
 'gmail:sent':{kind:'sent',stage:'contacted'},'gmail:reply':{kind:'reply',stage:'contacted'},
 'website:registered':{role:'customer'},'creators:applied':{role:'creator'},
 'partners:applied':{role:'property'},'bookings:completed':{role:'customer',kind:'booking'},
 'shop:completed':{role:'customer',kind:'purchase'}
});
// This adapter accepts only selected contact metadata from trusted, authorized
// connectors. It never accepts raw email bodies, birthday/consent or financial fields.
export function fromSourceEvent(event){
 if(!event||typeof event!=='object')throw Error('Event required');
 const source=clean(event.source,40),type=clean(event.event,40),policy=SOURCE_EVENTS[source+':'+type],ref=clean(event.reference,350);
 if(!policy||!ref)throw Error('Supported source event and stable reference required');
 const at=clean(event.occurred_at,30);if(!Number.isFinite(Date.parse(at)))throw Error('Event timestamp required');
 const c=event.contact||{},role=policy.role||c.role||'other';
 const out=normalize({name:c.name,email:c.email,first_name:c.first_name,role,organization:c.organization,city:c.city,country:c.country,website:c.website,social:c.social,stage:policy.stage||'prospect',source_type:source,source_ref:type+':'+ref});
 const occurred_at=new Date(at).toISOString();
 if(policy.kind)out.history=[{kind:policy.kind,source_ref:source+':'+type+':'+ref,occurred_at,detail:'Imported '+source+' '+type+' event; review source for context.'}];
 return out;
}
