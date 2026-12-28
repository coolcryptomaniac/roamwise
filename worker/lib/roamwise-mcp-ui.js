/* Premium, accessible MCP Apps cards, using only host tools and approved site links.
 * No card collection, wallet token, personal information, or payment happens here.
 */
export const ROAMWISE_CARDS_URI='ui://roamwise-discovery/cards-v3.html';
export const ROAMWISE_CARDS_HTML=String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>RoamWise · Discovery</title>
<style>
:root{color-scheme:light dark;
 --rw-bg:#f7f6fa;--rw-card:#ffffff;--rw-text:#221d36;--rw-muted:#5f6173;--rw-soft:#7a6b92;--rw-border:#e6e3ee;
 --rw-accent:#372956;--rw-accent-text:#ffffff;--rw-gold:#c99a3d;--rw-chip:#f1eef7;--rw-shadow:0 6px 22px rgba(25,22,62,.07)}
html[data-theme=dark]{--rw-bg:#16151d;--rw-card:#211f2b;--rw-text:#f1eef8;--rw-muted:#b3afc2;--rw-soft:#c7b3e6;--rw-border:#34313f;
 --rw-accent:#e8ba6c;--rw-accent-text:#1b1726;--rw-gold:#e8ba6c;--rw-chip:#2b2836;--rw-shadow:0 6px 22px rgba(0,0,0,.35)}
*{box-sizing:border-box}
html,body{margin:0;background:transparent}
body{font-family:var(--font-sans,Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif);color:var(--color-text-primary,var(--rw-text));-webkit-font-smoothing:antialiased}
button,input,select{font:inherit;color:inherit}
.shell{padding:14px;background:var(--color-background-secondary,var(--rw-bg));border-radius:var(--border-radius-xl,20px);max-width:100%;overflow:hidden}
.top{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:12px}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.mark{width:34px;height:34px;border-radius:11px;background:#262044;display:grid;place-items:center;flex-shrink:0;overflow:hidden}
.mark img{height:100%;width:100%;object-fit:contain}
.eyebrow{font-size:10px;letter-spacing:.12em;font-weight:700;text-transform:uppercase;color:var(--rw-soft)}
h1{font-size:16px;line-height:1.2;letter-spacing:-.02em;margin:2px 0 0;font-weight:700}
.count{font-size:11px;color:var(--color-text-secondary,var(--rw-muted));margin-top:1px}
.nav{display:flex;gap:6px}
button{cursor:pointer;border:1px solid var(--color-border-secondary,var(--rw-border));background:var(--color-background-primary,var(--rw-card));border-radius:12px;min-height:44px;padding:10px 12px;touch-action:manipulation}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid #986ee4;outline-offset:2px}
.nav button{min-width:44px;font-size:18px;line-height:1}
@media(hover:none){.nav{display:none}}
html[data-platform=mobile] .nav{display:none}
.banner{font-size:12px;line-height:1.45;padding:10px 12px;border-radius:12px;margin-bottom:12px;background:var(--rw-chip);color:var(--color-text-secondary,var(--rw-muted));border:1px dashed var(--color-border-secondary,var(--rw-border))}
.rail{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;gap:12px;padding:2px 1px 4px;overscroll-behavior-inline:contain}
.rail::-webkit-scrollbar{display:none}
.card{scroll-snap-align:start;flex:0 0 min(272px,82vw);background:var(--color-background-primary,var(--rw-card));border:1px solid var(--color-border-tertiary,var(--rw-border));border-radius:18px;overflow:hidden;box-shadow:var(--rw-shadow);display:flex;flex-direction:column}
.visual{aspect-ratio:16/10;position:relative;display:grid;place-items:center;background:linear-gradient(160deg,#9d86c2,#4a3f75 55%,#1f1d36);overflow:hidden}
.visual img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.visual .placeholder{display:grid;place-items:center;gap:4px;color:#fff;text-align:center}
.visual .placeholder svg{width:96px;height:auto;opacity:.9}
.visual .placeholder span{font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.8}
.corner{position:absolute;top:10px;left:10px;color:#fff;font-size:10px;font-weight:700;padding:5px 9px;border-radius:99px;background:rgba(18,17,34,.62);backdrop-filter:blur(6px)}
.elev{position:absolute;right:10px;bottom:10px;color:#fff;font-size:12px;font-weight:700;padding:5px 9px;border-radius:99px;background:rgba(18,17,34,.62);backdrop-filter:blur(6px)}
.content{padding:13px 14px 14px;display:flex;flex-direction:column;gap:7px;flex:1}
.kind{color:var(--rw-soft);font-size:10.5px;letter-spacing:.08em;font-weight:700;text-transform:uppercase}
h2{margin:0;font-size:18px;letter-spacing:-.03em;line-height:1.18;font-weight:700}
.location{font-size:12px;color:var(--color-text-secondary,var(--rw-muted))}
.desc{margin:0;color:var(--color-text-secondary,var(--rw-muted));font-size:12.5px;line-height:1.45;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:2px 0}
.fact{background:var(--rw-chip);border-radius:10px;padding:7px 8px;min-width:0}
.fact b{display:block;font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fact small{display:block;font-size:10px;color:var(--color-text-secondary,var(--rw-muted));text-transform:uppercase;letter-spacing:.06em}
.pills{display:flex;gap:5px;flex-wrap:wrap}
.pill.feat{background:var(--rw-gold);color:#1b1726;font-weight:700}
.pill{font-size:10.5px;background:var(--rw-chip);color:var(--color-text-secondary,var(--rw-muted));padding:4px 8px;border-radius:99px}
.price{font-weight:750;font-size:15px;letter-spacing:-.02em}
.small{font-size:11px;color:var(--color-text-secondary,var(--rw-muted))}
.credit{font-size:9.5px;color:var(--color-text-tertiary,var(--rw-muted));opacity:.8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.actions{display:flex;gap:7px;margin-top:auto;padding-top:6px;align-items:stretch}
.actions button{flex:1;font-weight:700;padding:8px;font-size:12.5px}
.primary{background:var(--rw-accent);color:var(--rw-accent-text);border-color:var(--rw-accent)}
.secondary{background:transparent}
.panel{border:1px solid var(--color-border-secondary,var(--rw-border));border-radius:16px;background:var(--color-background-primary,var(--rw-card));margin-top:12px;padding:14px;display:none}
.panel.open{display:block}
.panel h3{font-size:16px;margin:0 0 5px;line-height:1.25}
.panel p{margin:0 0 12px;color:var(--color-text-secondary,var(--rw-muted));font-size:12px}
.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.fields label{display:flex;flex-direction:column;gap:5px;font-size:11px;font-weight:700}
.fields input,.fields select{width:100%;min-width:0;min-height:44px;background:var(--color-background-primary,var(--rw-card));border-radius:10px;border:1px solid var(--color-border-secondary,var(--rw-border));padding:9px;font-size:13px}
.full{grid-column:1/-1}
.panelbuttons{display:flex;gap:8px;margin-top:12px}
.panelbuttons button{flex:1;font-weight:700}
.outcome{margin-top:11px;padding:11px;background:var(--rw-chip);border-radius:10px;white-space:pre-wrap;font-size:12px;line-height:1.45}
.footer{font-size:10.5px;color:var(--color-text-tertiary,var(--rw-muted));margin:10px 2px 0;line-height:1.4}
@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;animation:none!important}}
</style></head>
<body><main class="shell" aria-label="RoamWise interactive discovery">
<header class="top"><div class="brand"><div class="mark"><img src="https://www.roamwise.co.in/assets/img/roamwise-logo-176.webp" width="35" height="35" alt="RoamWise" onerror="this.remove()"></div><div><div class="eyebrow">RoamWise · Curated by people</div><h1 id="headline">Discover the extraordinary.</h1><div class="count" id="count"></div></div></div><div class="nav"><button id="prev" type="button" aria-label="Previous card">‹</button><button id="next" type="button" aria-label="Next card">›</button></div></header>
<div id="banner" class="banner" hidden></div>
<section class="rail" id="rail" aria-label="Listings" aria-live="polite"><p class="small">Loading approved listings…</p></section>
<section id="panel" class="panel" aria-label="Review quote"></section>
<p class="footer" id="footer">Listings don't guarantee availability. Bookings and purchases happen only on roamwise.co.in, after you choose to go there.</p>
</main>
<script>
(()=>{'use strict';
const rail=document.getElementById('rail'),panel=document.getElementById('panel');
const requests=new Map();let serial=10;
const HOSTS=new Set(['www.roamwise.co.in','roamwise.co.in','roamwise-api.founder-f53.workers.dev']);
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=String(text);return n}
function send(method,params,id){parent.postMessage({jsonrpc:'2.0',method,params,...(id!==undefined?{id}:{})},'*')}
function allowedUrl(raw){try{const u=new URL(raw);return u.protocol==='https:'&&HOSTS.has(u.hostname)?u.href:null}catch{return null}}
function open(raw){const url=allowedUrl(raw);if(!url)return;if(window.openai?.openExternal){try{window.openai.openExternal({href:url});return}catch{}}send('ui/open-link',{url},++serial)}
function tool(name,args){if(window.openai?.callTool)return Promise.resolve(window.openai.callTool(name,args)).then(r=>r&&(r.structuredContent||r.content)?r:{structuredContent:r});return new Promise((resolve,reject)=>{const id=++serial;requests.set(id,{resolve,reject});send('tools/call',{name,arguments:args},id);setTimeout(()=>{if(requests.has(id)){requests.delete(id);reject(Error('Chat host did not return a quote. Please continue on RoamWise.'))}},14000)})}
function money(paise){return '₹'+(Number(paise)/100).toLocaleString('en-IN',{maximumFractionDigits:2})}
function kind(i){return i.category==='product'?'Merchandise':i.category==='artist'?'Featured creator':i.category==='stay'?'Handpicked stay':i.category==='package'?'Curated experience':i.category==='itinerary'?'Shareable itinerary':i.category==='village'?'Himalayan village':'Travel copilot'}
function eligibleImage(url){try{const u=new URL(url);return u.protocol==='https:'&&HOSTS.has(u.hostname)}catch{return false}}
function showPanel(){panel.classList.add('open');panel.replaceChildren()}
function titleLine(t,sub){panel.append(el('h3','',t),el('p','',sub))}
function field(name,type,placeholder,required){const label=el('label','',name),control=el('input');control.type=type;control.placeholder=placeholder||'';control.required=!!required;label.append(control);return {label,control}}
function drawQuote(data,pageUrl){
 const previous=panel.querySelector('.outcome');if(previous)previous.remove();
 const outcome=el('div','outcome');
 if(!data?.ok){outcome.textContent='Quote unavailable: '+(data?.message||data?.error||'Please continue at RoamWise.');panel.append(outcome);return}
 if(data.listingId){const v=data.quote||{};outcome.textContent='Payment amount: '+money(v.payNowPaise)+'\n'+(v.totalPaise===null?'Final stay total: to be confirmed':'Total quoted: '+money(v.totalPaise))+'\nAvailability: supplier confirmation pending.\nNo room has been held and no payment has been made.'}
 else {outcome.textContent='Merchandise total: '+money(data.quote.totalPaise)+'\nIncluding delivery: '+money(data.quote.shippingPaise)+'\nNo order has been created.'}
 panel.append(outcome);
 const btn=el('button','primary','View on RoamWise');
 btn.style.width='100%';btn.style.marginTop='9px';btn.onclick=()=>open(data.pageUrl||pageUrl);panel.append(btn);
}
function stayQuote(i){
 showPanel();titleLine('Check dates · '+i.title,'RoamWise calculates the payment amount. The supplier still confirms the room.');
 const fields=el('div','fields');const a=field('Check-in','date','',true),b=field('Check-out','date','',true);const today=new Date().toISOString().slice(0,10);a.control.min=today;b.control.min=today;
 fields.append(a.label,b.label);panel.append(fields);
 const actions=el('div','panelbuttons');const submit=el('button','primary','Get server quote'),cancel=el('button','secondary','Close');actions.append(submit,cancel);panel.append(actions);
 cancel.onclick=()=>panel.classList.remove('open');
 submit.onclick=async()=>{
  if(!a.control.value||!b.control.value||b.control.value<=a.control.value){const o=el('div','outcome','Choose valid check-in and check-out dates.');panel.append(o);return}
  submit.disabled=true;submit.textContent='Checking…';
  try{const res=await tool('quote_roamwise_stay',{listingId:i.id,checkin:a.control.value,checkout:b.control.value,paymentType:'advance'});drawQuote(res.structuredContent||JSON.parse(res.content?.[0]?.text||'{}'),i.url)}
  catch(e){drawQuote({ok:false,message:e.message},i.url)}finally{submit.disabled=false;submit.textContent='Get server quote'}
 };
}
function shopQuote(i){
 showPanel();titleLine('Get delivery quote · '+i.title,'Shipping costs depend on your Indian PIN. No personal address is collected in chat.');
 const fields=el('div','fields');
 const variantWrap=el('label','full','Variant'),select=el('select');for(const v of i.variants||[]){const op=el('option','',v.label);op.value=v.id;select.append(op)}variantWrap.append(select);
 const qty=field('Quantity','number','1',true);qty.control.value='1';qty.control.min='1';qty.control.max=String(i.maxQty||1);
 const pin=field('6-digit PIN','text','e.g. 263601',true);pin.control.maxLength=6;pin.control.inputMode='numeric';pin.label.classList.add('full');
 fields.append(variantWrap,qty.label,pin.label);panel.append(fields);
 const actions=el('div','panelbuttons'),submit=el('button','primary','Check total'),cancel=el('button','secondary','Close');actions.append(submit,cancel);panel.append(actions);cancel.onclick=()=>panel.classList.remove('open');
 submit.onclick=async()=>{
  const q=Number(qty.control.value);
  if(!/^[1-9][0-9]{5}$/.test(pin.control.value)||!Number.isInteger(q)||q<1||q>Number(i.maxQty)||!select.value){panel.append(el('div','outcome','Select a variant, quantity, and six-digit PIN.'));return}
  submit.disabled=true;submit.textContent='Checking…';
  try{const res=await tool('quote_roamwise_shop',{items:[{id:i.id,variant:select.value,qty:q}],pin:pin.control.value});drawQuote(res.structuredContent||JSON.parse(res.content?.[0]?.text||'{}'),i.url)}
  catch(e){drawQuote({ok:false,message:e.message},i.url)}finally{submit.disabled=false;submit.textContent='Check total'}
 };
}
async function sharePublic(i){
 const url=allowedUrl(i.share_url||i.url);if(!url)return;
 try{
  if(navigator.share){await navigator.share({title:i.title,url});return}
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);const notice=el('div','outcome','Public itinerary link copied. It does not contain your private trip details.');showPanel();panel.append(notice);return}
 }catch(e){if(e?.name==='AbortError')return}
 open(url);
}
function showPlan(i){showPanel();titleLine(i.title,(i.days?i.days+' days · ':'')+'Editorial outline; recheck weather, roads and permits.');for(const d of i.plan){const box=el('div','outcome');box.append(el('b','','Day '+d.day+' · '+d.title));for(const k of ['morning','afternoon','evening','focus','tip'])if(d[k])box.append(el('div','small',(k==='tip'?'Tip':k[0].toUpperCase()+k.slice(1))+': '+d[k]));panel.append(box)}}
const MOUNTAIN='<svg viewBox="0 0 120 60" aria-hidden="true"><path d="M0 60 L32 18 L46 34 L66 8 L92 40 L104 28 L120 46 L120 60Z" fill="rgba(255,255,255,.22)"/><path d="M58 18 L66 8 L74 18 L69 16 L66 19 L62 16Z" fill="#fff"/><path d="M0 60 L22 38 L40 52 L60 30 L84 56 L100 44 L120 58 L120 60Z" fill="rgba(255,255,255,.4)"/></svg>';
function placeholder(i){const box=el('div','placeholder');box.innerHTML=MOUNTAIN;box.append(el('span','',i.category==='village'?'Photo coming soon':i.category==='artist'?'Creator':i.category==='product'?'RoamWise shop':'RoamWise'));return box}
function fact(label,value){const f=el('div','fact');f.append(el('b','',value),el('small','',label));return f}
function drawCard(i){
 const card=el('article','card'),visual=el('div','visual');
 if(eligibleImage(i.image_url)){const img=el('img');img.src=i.image_url;img.alt=i.title+' picture';img.loading='lazy';img.onerror=()=>{img.remove();visual.prepend(placeholder(i))};visual.append(img)}
 else{visual.append(placeholder(i))}
 if(i.category==='village'&&i.elevation_m)visual.append(el('span','elev','▲ '+Number(i.elevation_m).toLocaleString('en-IN')+' m'));
 visual.append(el('span','corner',i.category==='stay'?'Enquiry only':i.category==='product'?'New quote required':i.category==='artist'?'Artist profile':i.category==='itinerary'?'Ready-made route':i.category==='village'?(i.image_kind==='map'?'District map':i.image_kind==='photo'&&i.image_km>=1?'Photo '+Number(i.image_km).toLocaleString('en-IN',{maximumFractionDigits:1})+' km away':i.image_kind==='photo'?'Village photo':'Village guide'):'Explore'));
 const body=el('div','content');body.append(el('div','kind',kind(i)),el('h2','',i.title||'RoamWise listing'),el('div','location','⌖ '+(i.subtitle||i.region||'India')));
 if(i.category==='village'){
  if(i.known_for||i.why)body.append(el('p','desc',i.known_for||i.why));
  const grid=el('div','facts');
  if(i.road)grid.append(fact('by road from '+i.road.from,i.road.text));
  if(i.town&&!i.road)grid.append(fact('to '+i.town[0],i.town[1]+' km'));
  else if(i.road)grid.append(fact('road distance',i.road.km+' km'));
  if(i.railhead)grid.append(fact(i.railhead[0]+' rail',i.railhead[1]+' km'));
  if(i.weather)grid.append(fact(String(i.weather.month).toUpperCase()+' temp',i.weather.low_c+'–'+i.weather.high_c+'°C'));
  if(i.weather)grid.append(fact('Rain',i.weather.rain_mm+' mm'));
  else if(i.airport)grid.append(fact('Airport',i.airport[1]+' km'));
  if(grid.childNodes.length)body.append(grid);
 }else if(i.description)body.append(el('p','desc',i.description));
 const tags=el('div','pills');
 if(i.category!=='village')tags.append(el('span','pill',i.category==='stay'?'Partner-listed':i.category==='product'?'RoamWise shop':i.category==='artist'?'Portfolio':'RoamWise'));
 if(i.category==='stay')tags.append(el('span','pill','Availability unconfirmed'));
 if(i.category==='itinerary'){tags.append(el('span','pill',String(i.days||'?')+'-day plan'));tags.append(el('span','pill','Routes need rechecking'))}
 if(i.category==='product')tags.append(el('span','pill','Delivery varies'));
 if(i.category==='village'&&i.featured)tags.append(el('span','pill feat','★ Featured'));
 if(i.category==='village')for(const t of (i.tags||[]).slice(0,i.featured?2:3))tags.append(el('span','pill',({'remote-work':'Remote work','wedding':'Weddings','trek':'Trek base','less-visited':'Less visited','temple':'Temple nearby','snow':'Snow'})[t]||t));
 body.append(tags);
 if(i.credit)body.append(el('div','credit',i.credit));
 if(i.price_text)body.append(el('div','price',i.price_text));
 else if(i.category==='stay')body.append(el('div','small','Quote and dates required'));
 const actions=el('div','actions'),view=el('button','secondary','View details');view.onclick=()=>open(i.url);actions.append(view);
 if(i.category==='stay'&&['milan-heights','soulmate-homestay','woodbook-the-devine','big-bro-hotel'].includes(i.id)){
  const check=el('button','primary','Check dates');check.onclick=()=>stayQuote(i);actions.append(check);
 }else if(i.category==='product'){
  const check=el('button','primary','Check total');check.onclick=()=>shopQuote(i);actions.append(check);
 }else if(i.category==='artist'){view.textContent='Explore portfolio'}
 else if(i.category==='itinerary'){view.textContent='Open on RoamWise';if(Array.isArray(i.plan)&&i.plan.length){const days=el('button','primary','See day by day');days.onclick=()=>showPlan(i);actions.append(days)}const share=el('button','secondary','Share');share.onclick=()=>sharePublic(i);actions.append(share)}
 else if(i.category==='village'){view.textContent='Open village guide'}
 else if(i.category==='package'){view.textContent='Enquire'}
 body.append(actions);card.append(visual,body);return card;
}
function render(data){
 if(!data)return;
 if(data.quote&&!data.cards){showPanel();titleLine('RoamWise price preview','Server-calculated amount; payment still requires your approval.');drawQuote(data,data.pageUrl);return}
 const cards=Array.isArray(data.cards)?data.cards:data.card?[data.card]:[];
 rail.replaceChildren();
 const headline=document.getElementById('headline');
 const banner=document.getElementById('banner'),count=document.getElementById('count');
 if(data.fallback&&data.note){banner.textContent=data.note;banner.hidden=false}else banner.hidden=true;
 count.textContent=data.count>cards.length?'Showing '+cards.length+' of '+Number(data.count).toLocaleString('en-IN'):'';
 if(data.disclaimer)document.getElementById('footer').textContent=data.disclaimer;
 if(data.road_credit){const f=document.getElementById('footer');f.append(' ');const a=el('a','',data.road_credit.text);a.href='#';a.style.color='inherit';a.style.fontWeight='700';a.onclick=e=>{e.preventDefault();send('ui/open-link',{url:data.road_credit.url},++serial)};f.append(a)}
 if(cards.length)headline.textContent=cards[0].category==='village'?'Find your Himalayan village.':cards[0].category==='itinerary'?'Share a beautiful journey.':cards[0].category==='artist'?'Meet remarkable creators.':cards[0].category==='stay'?'Find your next quiet escape.':cards[0].category==='product'?'Curated for the journey.':cards[0].category==='package'?'Journeys worth sharing.':'Discover the extraordinary.';
 if(!cards.length){rail.append(el('p','small','No published listing matched your search.'));return}
 cards.slice(0,12).forEach(c=>rail.append(drawCard(c)));
 rail.scrollLeft=0;reportSize();
}
function reply(id,result){parent.postMessage({jsonrpc:'2.0',id,result},'*')}
function applyContext(ctx){
 if(!ctx)return;const root=document.documentElement;
 if(ctx.theme)root.dataset.theme=ctx.theme;
 const vars=ctx.styles?.variables;if(vars)for(const [k,v] of Object.entries(vars))if(/^--[a-z0-9-]+$/.test(k)&&typeof v==='string')root.style.setProperty(k,v);
 if(ctx.platform)root.dataset.platform=ctx.platform;
}
let lastH=0;
function reportSize(){const h=Math.ceil(document.documentElement.getBoundingClientRect().height);if(h&&h!==lastH){lastH=h;send('ui/notifications/size-changed',{height:h})}}
if(window.matchMedia){const mq=matchMedia('(prefers-color-scheme: dark)');if(!document.documentElement.dataset.theme&&mq.matches)document.documentElement.dataset.theme='dark'}
function accept(reply){if(reply?.structuredContent)render(reply.structuredContent);else if(reply?.content?.[0]?.text){try{render(JSON.parse(reply.content[0].text))}catch{}}}
window.addEventListener('message',e=>{
 if(e.source!==parent||!e.data||e.data.jsonrpc!=='2.0')return;
 const m=e.data;
 if(requests.has(m.id)){const item=requests.get(m.id);requests.delete(m.id);m.error?item.reject(Error(m.error.message||'Quote failed')):item.resolve(m.result);return}
 if(m.id===1&&(m.result||m.error)){if(m.result)applyContext(m.result.hostContext);send('ui/notifications/initialized',{});if(window.ResizeObserver)new ResizeObserver(reportSize).observe(document.body);reportSize();return}
 if(m.method==='ui/notifications/host-context-changed')applyContext(m.params);
 if(m.method==='ui/notifications/tool-input'){const r=document.getElementById('rail');if(!r.querySelector('.card'))r.replaceChildren(el('p','small','Finding the best matches…'))}
 if(m.method==='ui/notifications/tool-result')accept(m.params);
 if(m.method==='ui/resource-teardown'&&m.id!==undefined)reply(m.id,{});
 else if(m.id!==undefined&&m.method)parent.postMessage({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}},'*');
});
document.getElementById('prev').onclick=()=>rail.scrollBy({left:-300,behavior:'smooth'});
document.getElementById('next').onclick=()=>rail.scrollBy({left:300,behavior:'smooth'});
// ChatGPT Apps SDK bridge: data and theme can arrive after load via openai:set_globals.
let seen=null;
function fromOpenAI(g){if(!g)return;if(g.theme)applyContext({theme:g.theme});const out=g.toolOutput;if(out&&out!==seen){seen=out;accept(out.structuredContent||out.content?out:{structuredContent:out})}}
if(window.openai)fromOpenAI(window.openai);
window.addEventListener('openai:set_globals',e=>fromOpenAI(e.detail?.globals||window.openai));
send('ui/initialize',{protocolVersion:'2026-01-26',appInfo:{name:'roamwise-discovery',version:'3.0.0'},appCapabilities:{availableDisplayModes:['inline','fullscreen']}},1);
})();
</script></body></html>`;
