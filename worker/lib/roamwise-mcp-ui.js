/* RoamWise MCP card view v3 (Dec 2026) — one widget for ChatGPT (window.openai) and every MCP Apps host (Claude, etc.).
 * What it does: brand look (navy/crimson/gold/blue, light + dark), inline carousel and fullscreen grid, in-card search,
 * category filters, "load more", shortlist + in-card compare table, Hindi labels (host locale or Devanagari input), stay/shop server quotes, day-by-day plans, and "Ask" chips that hand
 * the conversation back to the assistant (so other apps — maps, trains, calendar — can take over).
 * Safety: never collects payment, card, wallet or address data; links open only RoamWise hosts; every follow-up message
 * and tool call starts from a user tap. The previous widget is frozen in roamwise-mcp-ui-v2.js for the approved version.
 * NOTE: this is a String.raw template — never use backticks or dollar-brace inside the HTML/JS below.
 */
export const ROAMWISE_CARDS_URI='ui://roamwise-discovery/cards-v3.html';
export const ROAMWISE_UI_DOMAINS=['https://www.roamwise.co.in','https://roamwise.co.in','https://roamwise-api.founder-f53.workers.dev'];
export const ROAMWISE_CARDS_HTML=String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark">
<title>RoamWise</title>
<style>
:root{--navy:#10162A;--crimson:#9B1B30;--gold:#D7A84E;--goldlt:#E8BA6C;--blue:#1E3A8A;--bg:#F6F1E7;--surface:#FFFFFF;--soft:#FBF6EC;--line:#E9DFC9;--ink:#1F2330;--muted:#5E6270;--chip:#FFFFFF;--shadow:0 10px 30px rgba(16,22,42,.08);
 font-family:Outfit,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:transparent}
[data-theme="dark"]{--bg:#0E1322;--surface:#161C30;--soft:#1C2340;--line:#2A3150;--ink:#F1EDE4;--muted:#A8AEC0;--chip:#1C2340;--shadow:0 10px 30px rgba(0,0,0,.35)}
*{box-sizing:border-box}body{margin:0;background:transparent;padding:var(--sat,0px) var(--sar,0px) var(--sab,0px) var(--sal,0px)}button,input,select{font:inherit;color:inherit}
.shell{background:var(--bg);border:1px solid var(--line);border-radius:22px;padding:14px;overflow:hidden;position:relative}
.top{display:flex;align-items:center;justify-content:space-between;gap:10px}
.brand{display:flex;align-items:center;gap:10px;min-width:0}
.mark{width:38px;height:38px;border-radius:12px;background:var(--navy);flex-shrink:0;overflow:hidden;display:grid;place-items:center;border:1px solid #ffffff14}
.mark img{width:100%;height:100%;object-fit:cover}
.eyebrow{font-size:10px;letter-spacing:.16em;font-weight:700;text-transform:uppercase;color:var(--crimson)}
[data-theme="dark"] .eyebrow{color:var(--goldlt)}
h1{font-size:16px;line-height:1.2;margin:2px 0 0;letter-spacing:-.01em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tools{display:flex;gap:6px;flex-shrink:0}
button{cursor:pointer;border:1px solid var(--line);background:var(--chip);border-radius:12px;min-height:40px;padding:8px 12px;touch-action:manipulation;transition:transform .12s ease,background .12s ease}
button:active{transform:scale(.97)}button:disabled{opacity:.55;cursor:default}
button:focus-visible,input:focus-visible,select:focus-visible{outline:3px solid var(--gold);outline-offset:2px}
.icon{min-width:40px;padding:8px}
.bar{display:flex;gap:8px;margin:12px 0 10px;align-items:center}
.search{flex:1;display:flex;gap:6px;min-width:0}
.search input{flex:1;min-width:0;min-height:40px;border-radius:12px;border:1px solid var(--line);background:var(--surface);padding:8px 12px}
.chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin-bottom:10px}
.chips::-webkit-scrollbar{display:none}
.chip{min-height:32px;padding:5px 12px;border-radius:99px;font-size:12px;font-weight:600;white-space:nowrap}
.chip[aria-pressed="true"]{background:var(--navy);color:#fff;border-color:var(--navy)}
[data-theme="dark"] .chip[aria-pressed="true"]{background:var(--gold);color:var(--navy);border-color:var(--gold)}
.rail{display:flex;gap:12px;overflow-x:auto;scroll-snap-type:x mandatory;scroll-padding-inline:var(--sal,0px) var(--sar,0px);padding:2px 2px 12px;scrollbar-width:thin;overscroll-behavior-inline:contain}
.full .rail{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));overflow:visible;scroll-snap-type:none}
.card{scroll-snap-align:start;flex:0 0 min(290px,84vw);background:var(--surface);border:1px solid var(--line);border-radius:18px;overflow:hidden;box-shadow:var(--shadow);display:flex;flex-direction:column;animation:rise .28s ease both}
@keyframes rise{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
.visual{height:168px;position:relative;background:linear-gradient(135deg,var(--blue),var(--navy) 60%,var(--crimson));display:grid;place-items:center;overflow:hidden}
.visual img{width:100%;height:100%;object-fit:cover}
.visual:after{content:"";position:absolute;inset:auto 0 0 0;height:55%;background:linear-gradient(transparent,#10162acc);pointer-events:none}
.ph{font-size:50px;filter:drop-shadow(0 6px 12px #0005)}
.badge{position:absolute;z-index:1;top:10px;left:10px;color:#fff;font-size:10px;font-weight:700;letter-spacing:.04em;padding:5px 9px;border-radius:99px;background:#10162ab3;backdrop-filter:blur(6px)}
.heart{position:absolute;z-index:1;top:8px;right:8px;min-height:36px;min-width:36px;padding:0;border-radius:99px;background:#ffffffe6;color:var(--crimson);border:0;font-size:17px}
.heart[aria-pressed="true"]{background:var(--crimson);color:#fff}
.price-tag{position:absolute;z-index:1;bottom:10px;left:12px;color:#fff;font-weight:700;font-size:16px;text-shadow:0 2px 8px #0008}
.body{padding:13px 14px 14px;display:flex;flex-direction:column;gap:7px;flex:1}
.kind{font-size:10px;letter-spacing:.12em;font-weight:700;text-transform:uppercase;color:var(--blue)}
[data-theme="dark"] .kind{color:var(--goldlt)}
h2{margin:0;font-size:17px;line-height:1.2;letter-spacing:-.02em}
.loc{font-size:12px;color:var(--muted)}
.desc{margin:0;font-size:12px;line-height:1.45;color:var(--muted);display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
.pills{display:flex;gap:5px;flex-wrap:wrap}
.pill{font-size:10px;padding:3px 8px;border-radius:99px;border:1px solid var(--line);color:var(--muted)}
.pill.feat{background:var(--gold);border-color:var(--gold);color:var(--navy);font-weight:700}
.elev{position:absolute;z-index:1;right:10px;bottom:10px;color:#fff;font-size:12px;font-weight:700;padding:5px 9px;border-radius:99px;background:#10162ab3;backdrop-filter:blur(6px)}
.facts{display:grid;grid-template-columns:1fr 1fr;gap:6px;margin:2px 0}
.fact{background:var(--soft);border-radius:10px;padding:7px 8px;min-width:0}
.fact b{display:block;font-size:12.5px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.fact small{display:block;font-size:10px;color:var(--muted);text-transform:uppercase;letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.credit{font-size:9.5px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.count{font-size:11px;color:var(--muted);margin-top:1px}
.actions{display:flex;gap:7px;margin-top:auto;padding-top:4px}
.actions button{flex:1;font-size:12px;font-weight:700;padding:8px 6px}
.primary{background:var(--crimson);border-color:var(--crimson);color:#fff}
.gold{background:var(--gold);border-color:var(--gold);color:var(--navy)}
.ask{display:flex;gap:6px;flex-wrap:wrap;border-top:1px dashed var(--line);padding-top:8px}
.ask button{min-height:30px;padding:4px 10px;border-radius:99px;font-size:11px;font-weight:600;color:var(--blue);background:transparent}
[data-theme="dark"] .ask button{color:var(--goldlt)}
.more{width:100%;margin-top:4px;font-weight:700}
.sheet{display:none;margin-top:10px;background:var(--surface);border:1px solid var(--line);border-radius:16px;padding:14px;box-shadow:var(--shadow)}
.sheet.open{display:block;animation:rise .2s ease both}
.sheet h3{margin:0 0 4px;font-size:16px}.sheet p{margin:0 0 10px;font-size:12px;color:var(--muted)}
.fields{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.fields label{display:flex;flex-direction:column;gap:5px;font-size:11px;font-weight:700}
.fields input,.fields select{min-height:42px;border-radius:10px;border:1px solid var(--line);background:var(--soft);padding:8px}
.span2{grid-column:1/-1}
.row{display:flex;gap:8px;margin-top:12px}.row button{flex:1;font-weight:700}
.out{margin-top:10px;padding:11px;border-radius:12px;background:var(--soft);border-left:4px solid var(--gold);font-size:12px;line-height:1.55;white-space:pre-wrap}
.out.err{border-left-color:var(--crimson)}
.day{margin-top:8px;padding:10px 12px;border-radius:12px;background:var(--soft);border-left:4px solid var(--blue);font-size:12px;line-height:1.5}
.day b{display:block;font-size:13px;margin-bottom:3px}
.tray{position:sticky;bottom:0;margin-top:10px;display:none;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;background:var(--navy);color:#fff}
.tray.open{display:flex}.tray span{flex:1;font-size:12px;font-weight:600}
.tray button{min-height:34px;font-size:12px;font-weight:700;background:var(--gold);color:var(--navy);border:0}
.tray .ghost{background:transparent;color:#fff;border:1px solid #ffffff40}
.skeleton{flex:0 0 min(290px,84vw);height:330px;border-radius:18px;background:linear-gradient(90deg,var(--soft),var(--line),var(--soft));background-size:200% 100%;animation:shimmer 1.2s infinite}
@keyframes shimmer{to{background-position:-200% 0}}
.empty{padding:18px;text-align:center;font-size:13px;color:var(--muted)}
.foot{margin:8px 2px 0;font-size:10.5px;line-height:1.45;color:var(--muted)}
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.net{margin:0 0 10px;padding:9px 12px;border-radius:12px;background:var(--soft);border:1px solid var(--line);border-left:4px solid var(--gold);font-size:12px;line-height:1.45}
.sheet h3:focus{outline:none}
.cmpwrap{overflow-x:auto;margin-top:6px;border:1px solid var(--line);border-radius:12px}
.cmp{width:100%;border-collapse:collapse;font-size:12px;min-width:420px}
.cmp caption{text-align:left;padding:8px 10px;font-size:11px;color:var(--muted)}
.cmp th,.cmp td{padding:8px 10px;text-align:left;border-top:1px solid var(--line);vertical-align:top}
.cmp thead th{font-size:10px;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);background:var(--soft)}
.cmp tbody th{font-weight:700}
.cmp td button{min-height:32px;padding:4px 10px;font-size:11px;font-weight:700}
@media(pointer:coarse){button,.search input,.fields input,.fields select{min-height:44px}.ask button,.tray button{min-height:44px;padding-inline:14px}.heart{min-height:44px;min-width:44px}.ask{gap:8px}}
@media(prefers-reduced-motion:reduce){*{animation:none!important;transition:none!important;scroll-behavior:auto!important}}
</style></head>
<body><main class="shell" id="shell" aria-label="RoamWise interactive cards">
<header class="top"><div class="brand"><div class="mark"><img src="https://www.roamwise.co.in/assets/img/roamwise-logo-176.webp" width="38" height="38" alt="RoamWise"></div>
<div style="min-width:0"><div class="eyebrow">RoamWise · Himalayan travel</div><h1 id="headline">Discover the extraordinary.</h1><div class="count" id="count"></div></div></div>
<div class="tools"><button class="icon" id="prev" type="button" aria-label="Previous cards">‹</button><button class="icon" id="next" type="button" aria-label="Next cards">›</button><button class="icon" id="expand" type="button" aria-label="Open full view">⤢</button></div></header>
<div class="bar"><form class="search" id="searchForm" role="search"><label class="sr" for="q" id="qlabel">Search RoamWise</label><input id="q" type="search" maxlength="120" placeholder="Search stays, villages, merch, routes…" autocomplete="off"><button type="submit" class="primary" id="go">Search</button></form></div>
<nav class="chips" id="chips" aria-label="Filter by type"></nav>
<p class="net" id="net" role="status" hidden></p>
<p class="net" id="banner" hidden></p>
<p class="sr" id="status" role="status" aria-live="polite"></p>
<section class="rail" id="rail" aria-label="RoamWise results" aria-busy="true"><div class="skeleton"></div><div class="skeleton"></div></section>
<button type="button" class="more" id="more" hidden>Show more</button>
<section class="sheet" id="sheet" role="region" aria-label="Details"></section>
<div class="tray" id="tray" role="region" aria-label="Saved picks"><span id="trayText"></span><button type="button" id="compareHere" hidden>Compare here</button><button type="button" id="compare">Compare in chat</button><button type="button" class="ghost" id="clear">Clear</button></div>
<p class="foot" id="foot">Prices are previews until RoamWise confirms them. No room is held and nothing is paid here — bookings and purchases happen on roamwise.co.in only after you choose to go there.</p>
</main>
<script>
(()=>{'use strict';
const OA=window.openai||null;
const $=id=>document.getElementById(id);
const rail=$('rail'),sheet=$('sheet'),chips=$('chips'),more=$('more'),shell=$('shell');
const HOSTS=new Set(['www.roamwise.co.in','roamwise.co.in','roamwise-api.founder-f53.workers.dev']);
const QUOTE_STAYS=new Set(['milan-heights','soulmate-homestay','woodbook-the-devine','big-bro-hotel']);
const LABEL={stay:'Stays',product:'Shop',itinerary:'Routes',village:'Villages',artist:'Artists',package:'Experiences',assistant:'Copilot'};
const KIND={stay:'Handpicked stay',product:'RoamWise shop',itinerary:'Ready-made route',village:'Village guide',artist:'Featured creator',package:'Curated experience',assistant:'Travel copilot'};
const ICON={stay:'🏡',product:'🛍️',itinerary:'🗺️',village:'🏔️',artist:'🎨',package:'🌄',assistant:'✦'};
let cards=[],filter='all',last=null,nextOffset=null,serial=100;
const pending=new Map();
let state={saved:[]};
try{if(OA&&OA.widgetState&&Array.isArray(OA.widgetState.saved))state={saved:OA.widgetState.saved.slice(0,6)}}catch(e){}

/* ---------- Hindi labels: used when the host locale is hi-* or the user types in Devanagari. Card content stays as the server sends it. ---------- */
const HI={'Discover the extraordinary.':'असाधारण को खोजें।','Find your next quiet escape.':'अपना अगला सुकून भरा ठिकाना खोजें।','Carry the mountains with you.':'पहाड़ों को साथ ले जाएँ।','A route, ready to go.':'तैयार रूट, बस निकल पड़ें।','Villages worth the detour.':'ऐसे गाँव जो देखने लायक हैं।','Meet remarkable creators.':'अनोखे कलाकारों से मिलें।','Journeys worth sharing.':'यादगार यात्राएँ।',
 'Search':'खोजें','Search RoamWise':'RoamWise में खोजें','Search stays, villages, merch, routes…':'ठहरने की जगह, गाँव, सामान, रूट खोजें…','Show more':'और दिखाएँ','Compare in chat':'चैट में तुलना करें','Compare here':'यहीं तुलना करें','Ask about it':'इसके बारे में पूछें','Clear':'हटाएँ','saved':'सेव किए',
 'Details':'विवरण','Check dates':'तारीखें देखें','View':'देखें','Check total':'कुल राशि देखें','Open':'खोलें','Day by day':'दिन-ब-दिन','Share':'शेयर करें','Portfolio':'पोर्टफ़ोलियो','Village guide':'गाँव गाइड','Enquire':'पूछताछ करें','View details':'विवरण देखें','Try again':'फिर कोशिश करें','Close':'बंद करें',
 'Stays':'ठहरने की जगहें','Shop':'शॉप','Routes':'रूट','Villages':'गाँव','Artists':'कलाकार','Experiences':'अनुभव','Copilot':'कोपायलट','All':'सभी','Pick':'पसंद','Type':'प्रकार','Place':'जगह','Price':'कीमत','Your saved picks':'आपकी सेव की गई पसंद',
 'Handpicked stay':'चुनी हुई ठहरने की जगह','RoamWise shop':'RoamWise शॉप','Ready-made route':'तैयार रूट','Featured creator':'चुने हुए कलाकार','Curated experience':'ख़ास अनुभव','Travel copilot':'यात्रा कोपायलट','RoamWise':'RoamWise',
 'Instant quote':'तुरंत कोटेशन','Enquiry':'पूछताछ','Ships across India':'पूरे भारत में डिलीवरी','Route':'रूट','-day route':' दिन का रूट','Partner-listed':'पार्टनर की लिस्टिंग','Availability confirmed by host':'उपलब्धता होस्ट पक्की करेंगे','Delivery quote by PIN':'PIN से डिलीवरी कोटेशन','Recheck roads & weather':'सड़क और मौसम दोबारा देखें','Open-data facts':'ओपन-डेटा तथ्य',
 'Plan a trip here':'यहाँ की यात्रा बनाएँ','How do I get there?':'वहाँ कैसे पहुँचें?','Stays nearby':'पास में ठहरने की जगहें','Workation here?':'यहाँ वर्केशन?','Customise it':'अपने हिसाब से बदलें','Add to my calendar':'मेरे कैलेंडर में जोड़ें','Is it a good gift?':'क्या यह अच्छा तोहफ़ा है?','About the artist':'कलाकार के बारे में','Right for me?':'क्या यह मेरे लिए सही है?',
 'Searching RoamWise…':'RoamWise में खोज रहे हैं…','Loading RoamWise…':'RoamWise लोड हो रहा है…','Previous cards':'पिछले कार्ड','Next cards':'अगले कार्ड','Open full view':'पूरा व्यू खोलें',
 'Nothing matched. Try a town (Almora, Munsyari), a style (quiet, treehouse) or a product (hoodie, mug).':'कुछ नहीं मिला। कोई शहर (अल्मोड़ा, मुनस्यारी), अंदाज़ (शांत, ट्रीहाउस) या सामान (हुडी, मग) आज़माएँ।',
 'You are offline. Cards already shown still work; search, Show more and quotes need a connection.':'आप ऑफ़लाइन हैं। दिखाए गए कार्ड चलते रहेंगे; खोज, और दिखाएँ और कोटेशन के लिए इंटरनेट चाहिए।',
 'Prices are previews until RoamWise confirms them. No room is held and nothing is paid here — bookings and purchases happen on roamwise.co.in only after you choose to go there.':'कीमतें तब तक अनुमान हैं जब तक RoamWise पुष्टि न करे। यहाँ न कोई कमरा रोका जाता है, न कोई भुगतान होता है — बुकिंग और ख़रीद roamwise.co.in पर ही होती है, जब आप वहाँ जाना चुनें।',
 'Featured':'ख़ास','Remote work':'रिमोट वर्क','Weddings':'शादी के लिए','Trek base':'ट्रेक बेस','Less visited':'कम भीड़','Temple nearby':'पास में मंदिर','Snow':'बर्फ़','District map':'ज़िले का नक्शा','Photo':'फ़ोटो','km away':'किमी दूर','Village photo':'गाँव की फ़ोटो','by road from':'सड़क से, यहाँ से:','road distance':'सड़क दूरी','to':'तक:','rail':'रेलवे','temp':'तापमान','Rain':'बारिश','Airport':'हवाई अड्डा','Village facts':'गाँव की जानकारी','Elevation':'ऊँचाई','How do I get there?':'वहाँ कैसे पहुँचें?'};
let lang='en';
function t(en){return lang==='hi'&&HI[en]||en}
const DEVANAGARI=/[\u0900-\u097F]/;
function pickLang(locale,text){if((typeof locale==='string'&&/^hi\b/i.test(locale))||(typeof text==='string'&&DEVANAGARI.test(text)))setLang('hi')}
function setLang(l){if(l===lang)return;lang=l;applyLang()}

/* ---------- host bridge: ChatGPT (window.openai) or MCP Apps (postMessage JSON-RPC) ---------- */
function post(msg){try{parent.postMessage(msg,'*')}catch(e){}}
function notify(method,params){post({jsonrpc:'2.0',method,params})}
function request(method,params,ms){return new Promise((resolve,reject)=>{const id=++serial;pending.set(id,{resolve,reject});post({jsonrpc:'2.0',id,method,params});setTimeout(()=>{if(pending.has(id)){pending.delete(id);reject(new Error('The chat app did not answer. Please try again or continue on RoamWise.'))}},ms||15000)})}
const bridge={
 call(name,args){if(OA&&typeof OA.callTool==='function')return OA.callTool(name,args);return request('tools/call',{name,arguments:args})},
 open(raw){const url=safeUrl(raw);if(!url)return;if(OA&&typeof OA.openExternal==='function'){OA.openExternal({href:url});return}request('ui/open-link',{url}).catch(()=>{})},
 say(text){if(lang==='hi')text+=' (Please reply in Hindi.)';if(OA&&typeof OA.sendFollowUpMessage==='function')return OA.sendFollowUpMessage({prompt:text});return request('ui/message',{role:'user',content:[{type:'text',text}]}).catch(()=>{})},
 context(text,data){if(OA&&typeof OA.setWidgetState==='function'){try{OA.setWidgetState(Object.assign({},state,{context:text}))}catch(e){}return}request('ui/update-model-context',{content:[{type:'text',text}],structuredContent:data||{}}).catch(()=>{})},
 full(){if(OA&&typeof OA.requestDisplayMode==='function')return OA.requestDisplayMode({mode:'fullscreen'});return request('ui/request-display-mode',{mode:'fullscreen'}).then(r=>setMode(r&&r.mode)).catch(()=>{})}
};
function safeUrl(raw){try{const u=new URL(raw);return u.protocol==='https:'&&HOSTS.has(u.hostname)?u.href:null}catch(e){return null}}
function safeImg(raw){try{const u=new URL(raw);return u.protocol==='https:'&&HOSTS.has(u.hostname)?u.href:null}catch(e){return null}}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined&&text!==null)n.textContent=String(text);return n}
function btn(text,cls,fn,label){const b=el('button',cls,text);b.type='button';if(label)b.setAttribute('aria-label',label);b.onclick=fn;return b}
function announce(t){const s=$('status');s.textContent='';setTimeout(()=>{s.textContent=t},40)}
function offline(){return typeof navigator!=='undefined'&&navigator.onLine===false}
function failText(e){return offline()?'You seem to be offline. Reconnect, then tap Try again — your saved picks are kept.':(e&&e.message)||'RoamWise could not load this right now.'}
function ph(cat){const s=el('span','ph',ICON[cat]||'✦');s.setAttribute('aria-hidden','true');return s}
function money(p){return '₹'+(Number(p)/100).toLocaleString('en-IN',{maximumFractionDigits:2})}
function setTheme(th){const d=th==='dark'?'dark':'light';document.documentElement.dataset.theme=d;document.documentElement.style.colorScheme=d}
function setInsets(a){if(!a||typeof a!=='object')return;const r=document.documentElement.style;[['top','--sat'],['right','--sar'],['bottom','--sab'],['left','--sal']].forEach(([k,v])=>{const n=Number(a[k]);r.setProperty(v,(Number.isFinite(n)?Math.max(0,Math.min(n,200)):0)+'px')});resize()}
function setMode(m){shell.classList.toggle('full',m==='fullscreen');$('expand').hidden=m==='fullscreen';resize()}
let sizeQueued=false,lastHeight=0;
function resize(){if(sizeQueued)return;sizeQueued=true;(window.requestAnimationFrame||setTimeout)(()=>{sizeQueued=false;const h=Math.ceil(document.documentElement.scrollHeight);if(h===lastHeight)return;lastHeight=h;notify('ui/notifications/size-changed',{height:h})})}
function parseResult(r){if(!r)return null;if(r.structuredContent)return r.structuredContent;try{const txt=r.content&&r.content[0]&&r.content[0].text;return txt?JSON.parse(txt):r}catch(e){return r}}

/* ---------- shortlist (saved picks) ---------- */
function isSaved(id){return state.saved.some(s=>s.id===id)}
function toggleSave(c,b){
 if(isSaved(c.id))state.saved=state.saved.filter(s=>s.id!==c.id);
 else{if(state.saved.length>=6)state.saved.shift();state.saved.push({id:c.id,title:c.title,category:c.category,region:c.region||c.subtitle||'',price:c.price_text||'',url:c.url})}
 b.setAttribute('aria-pressed',String(isSaved(c.id)));b.textContent=isSaved(c.id)?'♥':'♡';
 saveState();
}
function saveState(){
 const list=state.saved.map((s,i)=>(i+1)+'. '+s.title+(s.region?' ('+s.region+')':'')+(s.price?' — '+s.price:'')).join('; ');
 bridge.context(state.saved.length?'The user saved these RoamWise picks in the card view: '+list+'.':'The user cleared their saved RoamWise picks.',{saved:state.saved});
 drawTray();
}
function drawTray(){const n=state.saved.length;$('tray').classList.toggle('open',n>0);$('trayText').textContent='♥ '+n+' '+t('saved');$('compareHere').hidden=n<2;$('compareHere').textContent=t('Compare here');$('compare').textContent=n>1?t('Compare in chat'):t('Ask about it');$('clear').textContent=t('Clear');resize()}
$('compareHere').onclick=()=>compareView();
$('compare').onclick=()=>{const s=state.saved;if(!s.length)return;
 const list=s.map((x,i)=>(i+1)+') '+x.title+(x.region?', '+x.region:'')+(x.price?' — '+x.price:'')).join('\n');
 bridge.say(s.length>1?'Compare these RoamWise picks for me side by side (price, location, best for, how to get there) and recommend one:\n'+list:'Tell me more about this RoamWise pick and whether it suits me:\n'+list)};
$('clear').onclick=()=>{state.saved=[];saveState();rail.querySelectorAll('.heart').forEach(h=>{h.setAttribute('aria-pressed','false');h.textContent='♡'})};

/* ---------- "Ask" chips: hand the conversation back to the assistant (other apps can take over) ---------- */
function gettingThere(c){
 const nm=c.title||'this village',where=[c.subtitle,c.region].filter(Boolean)[0]||'the Himalaya';
 const hints=[Array.isArray(c.railhead)?'nearest railhead '+c.railhead[0]+' ('+c.railhead[1]+' km)':'',Array.isArray(c.airport)?'nearest airport '+c.airport[0]+' ('+c.airport[1]+' km)':'',Array.isArray(c.town)?'nearest town '+c.town[0]+' ('+c.town[1]+' km)':''].filter(Boolean).join(', ');
 return 'How do I reach '+nm+' ('+where+') from my city by train, flight, bus or taxi? '+(hints?'RoamWise lists the '+hints+'. ':'')+'Give the last road stretch, travel time and rough cost, and whether the road is open in the month I travel.';
}
function askChips(c){
 const where=c.region||c.subtitle||'India',nm=c.title||'this';
 const list={
  stay:[['Plan a trip here','Plan a 3-day trip around '+nm+' in '+where+' with RoamWise: what to do nearby, food, and the best season.'],['How do I get there?','What is the best way to reach '+where+' from my city by train, bus, flight or taxi? Include travel time and rough cost.']],
  village:[['Stays nearby',null],['How do I get there?',gettingThere(c)],['Workation here?','Is '+nm+' ('+where+') good for a remote-work stay? Check internet, weather, road access and what a week would cost.']],
  itinerary:[['Customise it','Customise the RoamWise route "'+nm+'" for my dates, budget and travel pace.'],['Add to my calendar','Add the RoamWise route "'+nm+'" to my calendar, one event per day.']],
  product:[['Is it a good gift?','Is "'+nm+'" from the RoamWise shop a good gift? Who would it suit and what pairs well with it?']],
  artist:[['About the artist','Tell me about '+nm+' and what kind of artwork or commission I can ask for through RoamWise.']],
  package:[['Right for me?','Is the RoamWise experience "'+nm+'" right for me? Ask me a few questions and then suggest dates.']]
 }[c.category]||[];
 if(!list.length)return null;
 const row=el('div','ask');
 for(const [label,prompt] of list){
  if(prompt===null)row.append(btn('✦ '+t(label),'',()=>runSearch({q:nm},'search_roamwise',{q:(c.subtitle||c.region||nm).split(/[·,]/)[0].trim(),type:'stay'}),label+' — searches RoamWise'));
  else row.append(btn('✦ '+t(label),'',()=>bridge.say(prompt),label+' — asks the assistant'));
 }
 return row;
}

/* ---------- cards ---------- */
const TAGS={'remote-work':'Remote work','wedding':'Weddings','trek':'Trek base','less-visited':'Less visited','temple':'Temple nearby','snow':'Snow'};
function villageBadge(c){return c.image_kind==='map'?t('District map'):c.image_kind==='photo'&&c.image_km>=1?t('Photo')+' '+Number(c.image_km).toLocaleString('en-IN',{maximumFractionDigits:1})+' '+t('km away'):c.image_kind==='photo'?t('Village photo'):t('Village guide')}
function fact(label,value){const f=el('div','fact');f.setAttribute('role','listitem');f.setAttribute('aria-label',label+': '+value);const b=el('b','',value),s=el('small','',label);b.setAttribute('aria-hidden','true');s.setAttribute('aria-hidden','true');f.append(b,s);return f}
function villageFacts(c){
 const g=el('div','facts');g.setAttribute('role','list');g.setAttribute('aria-label',t('Village facts'));
 if(c.road&&c.road.text)g.append(fact(t('by road from')+' '+(c.road.from||''),c.road.text));
 if(c.road&&c.road.km)g.append(fact(t('road distance'),c.road.km+' km'));else if(Array.isArray(c.town))g.append(fact(t('to')+' '+c.town[0],c.town[1]+' km'));
 if(Array.isArray(c.railhead))g.append(fact(c.railhead[0]+' '+t('rail'),c.railhead[1]+' km'));
 if(c.weather){g.append(fact(String(c.weather.month).toUpperCase()+' '+t('temp'),c.weather.low_c+'–'+c.weather.high_c+'°C'),fact(t('Rain'),c.weather.rain_mm+' mm'))}
 else if(Array.isArray(c.airport))g.append(fact(t('Airport'),c.airport[1]+' km'));
 return g.childNodes.length?g:null;
}
function card(c,idx){
 const a=el('article','card'),v=el('div','visual');a.setAttribute('aria-label',(c.title||'RoamWise listing')+', '+(KIND[c.category]||'RoamWise'));
 const img=safeImg(c.image_url);
 if(img){const i=el('img');i.width=290;i.height=168;i.decoding='async';i.loading=idx<2?'eager':'lazy';if(idx===0)i.setAttribute('fetchpriority','high');i.src=img;i.alt=c.title||'RoamWise';i.onerror=()=>{i.remove();v.prepend(ph(c.category))};v.append(i)}else v.append(ph(c.category));
 v.append(el('span','badge',c.category==='stay'?t(QUOTE_STAYS.has(c.id)?'Instant quote':'Enquiry'):c.category==='product'?t('Ships across India'):c.category==='itinerary'?(c.days?c.days+t('-day route'):t('Route')):c.category==='village'?villageBadge(c):t(KIND[c.category]||'RoamWise')));
 if(c.category==='village'&&c.elevation_m){const m=Number(c.elevation_m).toLocaleString('en-IN')+' m',e=el('span','elev'),g=el('span','','▲ ');g.setAttribute('aria-hidden','true');e.append(g,document.createTextNode(m));e.setAttribute('aria-label',t('Elevation')+' '+m);e.setAttribute('role','img');v.append(e)}
 const heart=btn(isSaved(c.id)?'♥':'♡','heart',()=>toggleSave(c,heart),'Save '+(c.title||'this pick'));heart.setAttribute('aria-pressed',String(isSaved(c.id)));v.append(heart);
 if(c.price_text)v.append(el('span','price-tag',c.price_text));
 const b=el('div','body');
 b.append(el('div','kind',t(KIND[c.category]||'RoamWise')),el('h2','',c.title||'RoamWise listing'),(()=>{const l=el('div','loc'),g=el('span','','⌖ ');g.setAttribute('aria-hidden','true');l.append(g,document.createTextNode(c.subtitle||c.region||'India'));return l})());
 if(c.category==='village'){const d=c.known_for||c.why||c.description;if(d)b.append(el('p','desc',d));const g=villageFacts(c);if(g)b.append(g)}
 else if(c.description)b.append(el('p','desc',c.description));
 const p=el('div','pills');
 if(c.category==='stay')p.append(el('span','pill',t('Partner-listed')),el('span','pill',t('Availability confirmed by host')));
 if(c.category==='product')p.append(el('span','pill',t('Delivery quote by PIN')));
 if(c.category==='itinerary')p.append(el('span','pill',t('Recheck roads & weather')));
 if(c.category==='village'){if(c.featured){const f=el('span','pill feat'),st=el('span','','★ ');st.setAttribute('aria-hidden','true');f.append(st,document.createTextNode(t('Featured')));p.append(f)};for(const g of (c.tags||[]).slice(0,c.featured?2:3))p.append(el('span','pill',t(TAGS[g]||g)));if(!p.childNodes.length)p.append(el('span','pill',t('Open-data facts')))}
 if(c.credit&&c.category!=='village')p.append(el('span','pill',c.credit));
 if(p.childNodes.length)b.append(p);
 if(c.credit&&c.category==='village')b.append(el('div','credit',c.credit));
 const act=el('div','actions');
 if(c.category==='stay'&&QUOTE_STAYS.has(c.id))act.append(btn(t('Details'),'',()=>bridge.open(c.url)),btn(t('Check dates'),'primary',()=>stayQuote(c)));
 else if(c.category==='product')act.append(btn(t('View'),'',()=>bridge.open(c.url)),btn(t('Check total'),'primary',()=>shopQuote(c)));
 else if(c.category==='itinerary'){act.append(btn(t('Open'),'',()=>bridge.open(c.url)));if(Array.isArray(c.plan)&&c.plan.length)act.append(btn(t('Day by day'),'primary',()=>showPlan(c)));act.append(btn(t('Share'),'',()=>share(c)))}
 else act.append(btn(t(c.category==='artist'?'Portfolio':c.category==='village'?'Village guide':c.category==='package'?'Enquire':'View details'),'primary',()=>bridge.open(c.url)));
 b.append(act);
 const ask=askChips(c);if(ask)b.append(ask);
 a.append(v,b);return a;
}
function headline(list){const k=list[0]&&list[0].category;$('headline').textContent=t(k==='stay'?'Find your next quiet escape.':k==='product'?'Carry the mountains with you.':k==='itinerary'?'A route, ready to go.':k==='village'?'Villages worth the detour.':k==='artist'?'Meet remarkable creators.':k==='package'?'Journeys worth sharing.':'Discover the extraordinary.')}
function drawChips(){
 const kinds=[...new Set(cards.map(c=>c.category).filter(Boolean))];
 chips.replaceChildren();chips.hidden=kinds.length<2;if(kinds.length<2){filter='all';return}
 const mk=(k,label)=>{const b=btn(label,'chip',()=>{filter=k;drawChips();drawRail();filterContext()});b.setAttribute('aria-pressed',String(filter===k));return b};
 chips.append(mk('all',t('All')+' '+cards.length));for(const k of kinds)chips.append(mk(k,t(LABEL[k]||k)+' '+cards.filter(c=>c.category===k).length));
}
function filterContext(){
 const show=filter==='all'?cards:cards.filter(c=>c.category===filter),names=show.slice(0,8).map(c=>c.title).filter(Boolean);
 bridge.context('In the RoamWise card view the user is looking at '+(filter==='all'?'all results':(LABEL[filter]||filter).toLowerCase())+(names.length?': '+names.join(', '):'')+'.',{filter,shown:show.slice(0,8).map(c=>({id:c.id,title:c.title,category:c.category}))});
}
function drawRail(){
 rail.setAttribute('aria-busy','false');
 const show=filter==='all'?cards:cards.filter(c=>c.category===filter),frag=document.createDocumentFragment();
 if(!show.length){frag.append(el('div','empty',t('Nothing matched. Try a town (Almora, Munsyari), a style (quiet, treehouse) or a product (hoodie, mug).')))}
 show.forEach((c,i)=>frag.append(card(c,i)));rail.replaceChildren(frag);
 announce(show.length?show.length+' RoamWise '+(show.length===1?'result':'results')+' shown.':'No RoamWise results.');
 more.hidden=nextOffset===null||nextOffset===undefined;more.textContent=t('Show more');resize();
}
function loading(text){rail.setAttribute('aria-busy','true');rail.replaceChildren(el('div','skeleton'),el('div','skeleton'));if(text)$('headline').textContent=text;sheet.classList.remove('open');more.hidden=true}
function errorState(msg,retry){rail.setAttribute('aria-busy','false');const box=el('div','empty',msg||'RoamWise could not load this right now.');box.setAttribute('role','alert');if(retry)box.append(el('br'),btn(t('Try again'),'primary',retry));rail.replaceChildren(box);resize()}

/* ---------- render a tool result (from the host, or from a call made inside the card) ---------- */
function render(data,append){
 if(!data)return;
 if(data.ok===false&&!data.cards){errorState(data.message||'That did not work: '+(data.error||'unknown error')+'.',last?()=>runSearch(null,last.name,last.args):null);return}
 if(data.quote&&!data.cards){openSheet('RoamWise price preview','Server-calculated; nothing is booked or paid.');drawQuote(data,data.pageUrl);return}
 const list=Array.isArray(data.cards)?data.cards:data.card?[data.card]:[];
 nextOffset=data.nextOffset===undefined?null:data.nextOffset;
 if(!append)resultMeta(data,list.length);
 if(!list.length&&!append){cards=[];drawChips();errorState(data.found===false?'That listing is not public on RoamWise.':data.note||'No published RoamWise listing matched.');return}
 cards=append?cards.concat(list):list.slice(0,24);
 if(!append){filter='all';headline(cards)}
 drawChips();drawRail();
}
let footText=null;
function resultMeta(d,n){
 const bn=$('banner');if(d.fallback&&d.note){bn.textContent=d.note;bn.hidden=false}else{bn.hidden=true;bn.textContent=''}
 const tot=Number(d.count).toLocaleString('en-IN');$('count').textContent=Number(d.count)>n?(lang==='hi'?tot+' में से '+n+' दिखाए गए':'Showing '+n+' of '+tot):'';
 footText=typeof d.disclaimer==='string'&&d.disclaimer?d.disclaimer.slice(0,600):null;drawFoot();
}
function drawFoot(){$('foot').textContent=footText||t('Prices are previews until RoamWise confirms them. No room is held and nothing is paid here — bookings and purchases happen on roamwise.co.in only after you choose to go there.')}
async function runSearch(_ui,name,args){
 last={name,args};loading(t('Searching RoamWise…'));
 try{const r=await bridge.call(name,args);render(parseResult(r))}catch(e){errorState(failText(e),()=>runSearch(null,name,args))}
}
$('searchForm').onsubmit=e=>{e.preventDefault();const q=$('q').value.trim().slice(0,120);if(!q)return;pickLang(null,q);
 const shop=/\b(hoodie|tee|t-?shirt|mug|cap|tote|merch|gift|book|poster|sticker|bottle|shop)s?\b/i.test(q);
 runSearch(null,shop?'browse_roamwise_shop':'search_roamwise',shop?{q}:{q});
 bridge.context('In the RoamWise card view the user searched for "'+q+'".',{search:q})};
more.onclick=async()=>{if(!last||nextOffset===null)return;more.disabled=true;more.textContent='Loading…';
 try{const r=await bridge.call(last.name,Object.assign({},last.args,{offset:nextOffset}));render(parseResult(r),true)}catch(e){more.textContent=offline()?'Offline — reconnect and tap to retry':'Could not load more — tap to retry'}finally{more.disabled=false;if(more.textContent==='Loading…')more.textContent='Show more'}};

/* ---------- sheets: quotes, plans ---------- */
let opener=null;
function openSheet(title,sub){const a=document.activeElement;if(a&&a!==document.body&&!sheet.contains(a))opener=a;const h=el('h3','',title);h.tabIndex=-1;sheet.replaceChildren(h,el('p','',sub));sheet.setAttribute('aria-label',title);sheet.classList.add('open');setTimeout(()=>{sheet.scrollIntoView({block:'nearest',behavior:'smooth'});try{h.focus({preventScroll:true})}catch(e){}resize()},30)}
function closeSheet(){sheet.classList.remove('open');if(opener&&document.contains(opener))try{opener.focus()}catch(e){}opener=null;resize()}
function closeRow(primary){const r=el('div','row');if(primary)r.append(primary);r.append(btn(t('Close'),'',closeSheet));return r}
function field(label,type,ph){const l=el('label','',label),i=el('input');i.type=type;i.placeholder=ph||'';l.append(i);return {l,i}}
function out(text,err){const o=el('div','out'+(err?' err':''),text);sheet.querySelectorAll('.out').forEach(x=>x.remove());sheet.append(o);resize();return o}
function drawQuote(d,pageUrl){
 if(!d||!d.ok){out('Quote unavailable: '+((d&&(d.message||d.error))||'please continue on RoamWise.'),true);return}
 let text,summary;
 if(d.listingId){const q=d.quote||{};text='Pay now to request: '+money(q.payNowPaise)+'\n'+(q.totalPaise==null?'Final stay total: confirmed by the host':'Total for the stay: '+money(q.totalPaise))+'\nDates: '+d.checkin+' → '+d.checkout+'\nNo room is held and nothing has been paid.';summary='RoamWise quoted '+(d.property||d.listingId)+' for '+d.checkin+' to '+d.checkout+': '+money(q.payNowPaise)+' to pay now'+(q.totalPaise==null?'':', '+money(q.totalPaise)+' total')+'.'}
 else{const q=d.quote||{};text='Items + delivery: '+money(q.totalPaise)+'\nDelivery: '+money(q.shippingPaise)+'\nNo order has been created.';summary='RoamWise shop quote: '+money(q.totalPaise)+' including '+money(q.shippingPaise)+' delivery.'}
 out(text);bridge.context(summary,{quote:d});
 const r=el('div','row');r.append(btn(d.listingId?'Continue on RoamWise':'Go to checkout','primary',()=>bridge.open(d.pageUrl||pageUrl)),btn('Discuss in chat','',()=>bridge.say(summary+' Help me decide — is this good value, and what should I check before paying?')));sheet.append(r);resize();
}
function stayQuote(c){
 openSheet('Check dates · '+c.title,'RoamWise works out the amount; the host still confirms the room.');
 const f=el('div','fields'),a=field('Check-in','date'),b=field('Check-out','date'),today=new Date().toISOString().slice(0,10);
 a.i.min=today;b.i.min=today;a.i.onchange=()=>{if(!b.i.value||b.i.value<=a.i.value){const d=new Date(a.i.value);d.setDate(d.getDate()+2);b.i.value=d.toISOString().slice(0,10)}};
 f.append(a.l,b.l);sheet.append(f);
 const go=btn('Get server quote','primary',async()=>{
  if(!a.i.value||!b.i.value||b.i.value<=a.i.value){out('Choose a check-out date after check-in.',true);return}
  go.disabled=true;go.textContent='Checking…';
  try{drawQuote(parseResult(await bridge.call('quote_roamwise_stay',{listingId:c.id,checkin:a.i.value,checkout:b.i.value,paymentType:'advance'})),c.url)}
  catch(e){drawQuote({ok:false,message:failText(e)},c.url)}finally{go.disabled=false;go.textContent='Get server quote'}
 });
 sheet.append(closeRow(go));resize();
}
function shopQuote(c){
 openSheet('Delivery quote · '+c.title,'Only your 6-digit PIN is used — no name or address is collected in chat.');
 const f=el('div','fields'),vw=el('label','span2','Size / colour'),sel=el('select');
 for(const v of (c.variants||[])){const o=el('option','',v.label);o.value=v.id;sel.append(o)}vw.append(sel);
 const qty=field('Quantity','number','1');qty.i.value='1';qty.i.min='1';qty.i.max=String(c.maxQty||1);
 const pin=field('Delivery PIN','text','e.g. 263601');pin.i.inputMode='numeric';pin.i.maxLength=6;
 f.append(vw,qty.l,pin.l);sheet.append(f);
 const go=btn('Check total','primary',async()=>{
  const q=Number(qty.i.value);
  if(!sel.value||!/^[1-9][0-9]{5}$/.test(pin.i.value)||!Number.isInteger(q)||q<1||q>Number(c.maxQty||1)){out('Pick a size/colour, a quantity up to '+(c.maxQty||1)+' and a 6-digit PIN.',true);return}
  go.disabled=true;go.textContent='Checking…';
  try{drawQuote(parseResult(await bridge.call('quote_roamwise_shop',{items:[{id:c.id,variant:sel.value,qty:q}],pin:pin.i.value})),c.url)}
  catch(e){drawQuote({ok:false,message:failText(e)},c.url)}finally{go.disabled=false;go.textContent='Check total'}
 });
 sheet.append(closeRow(go));resize();
}
function showPlan(c){
 openSheet(c.title,(c.days?c.days+' days · ':'')+'Editorial outline — recheck weather, roads and permits before you go.');
 for(const d of c.plan||[]){const box=el('div','day');box.append(el('b','','Day '+d.day+' · '+(d.title||'')));for(const k of ['morning','afternoon','evening','focus','tip'])if(d[k])box.append(el('div','',(k==='tip'?'Tip':k[0].toUpperCase()+k.slice(1))+': '+d[k]));sheet.append(box)}
 sheet.append(closeRow(btn('Customise in chat','primary',()=>bridge.say('Customise the RoamWise route "'+c.title+'" for my dates, budget and pace.'))));resize();
}
function compareView(){
 const s=state.saved;if(s.length<2)return;
 openSheet(t('Your saved picks'),s.length+' · '+(lang==='hi'?'कीमतें अनुमान हैं; यहाँ कुछ बुक नहीं होता।':'Prices are previews; nothing is booked here.'));
 const wrap=el('div','cmpwrap'),tb=el('table','cmp'),cap=el('caption','',lang==='hi'?'सेव की गई पसंद की तुलना':'Saved RoamWise picks side by side'),head=el('thead'),hr=el('tr'),body=el('tbody');
 wrap.tabIndex=0;wrap.setAttribute('role','region');wrap.setAttribute('aria-label',t('Your saved picks'));
 for(const h of ['Pick','Type','Place','Price','']){const th=el('th','',t(h));th.scope='col';hr.append(th)}
 head.append(hr);
 for(const x of s){const tr=el('tr'),th=el('th','',x.title||'RoamWise');th.scope='row';
  tr.append(th,el('td','',KIND[x.category]?t(KIND[x.category]):'—'),el('td','',x.region||'—'),el('td','',x.price||'—'));
  const td=el('td');const u=safeUrl(x.url);if(u)td.append(btn(t('Open'),'',()=>bridge.open(u),t('Open')+' '+(x.title||'')));tr.append(td);body.append(tr)}
 tb.append(cap,head,body);wrap.append(tb);sheet.append(wrap);
 sheet.append(closeRow(btn(t('Compare in chat'),'primary',()=>$('compare').onclick())));resize();
}
async function share(c){const url=safeUrl(c.share_url||c.url);if(!url)return;
 try{if(navigator.share){await navigator.share({title:c.title,url});return}if(navigator.clipboard&&navigator.clipboard.writeText){await navigator.clipboard.writeText(url);openSheet('Link copied','The public route link is on your clipboard. It holds no private trip details.');sheet.append(closeRow());return}}catch(e){if(e&&e.name==='AbortError')return}
 bridge.open(url)}

/* ---------- wiring ---------- */
$('prev').onclick=()=>rail.scrollBy({left:-300,behavior:'smooth'});
$('next').onclick=()=>rail.scrollBy({left:300,behavior:'smooth'});
$('expand').onclick=()=>bridge.full();
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&sheet.classList.contains('open')){closeSheet();return}if(e.target&&(e.target.tagName==='INPUT'||e.target.tagName==='SELECT'))return;if(e.key==='ArrowRight')rail.scrollBy({left:300});if(e.key==='ArrowLeft')rail.scrollBy({left:-300})});
function toolInput(args,name){if(name)last={name,args:args||{}};const q=args&&(args.q||args.destination||args.region||args.district);pickLang(null,q);loading(q?(lang==='hi'?q+' खोज रहे हैं…':'Finding '+q+'…'):t('Loading RoamWise…'))}
window.addEventListener('message',e=>{
 if(e.source!==parent||!e.data||e.data.jsonrpc!=='2.0')return;const m=e.data;
 if(m.id!==undefined&&pending.has(m.id)&&!m.method){const p=pending.get(m.id);pending.delete(m.id);m.error?p.reject(new Error(m.error.message||'Request failed')):p.resolve(m.result);return}
 if(m.id===1&&m.error&&!m.result){notify('ui/notifications/initialized',{});return}
 if(m.id===1&&m.result){const h=m.result.hostContext||{};pickLang(h.locale);setTheme(h.theme);setMode(h.displayMode);setInsets(h.safeAreaInsets);notify('ui/notifications/initialized',{});return}
 if(m.method==='ui/notifications/tool-input'){toolInput(m.params&&m.params.arguments,m.params&&m.params.name);return}
 if(m.method==='ui/notifications/tool-result'){render(parseResult(m.params));return}
 if(m.method==='ui/notifications/tool-cancelled'){errorState('Cancelled.');return}
 if(m.method==='ui/notifications/host-context-changed'){const h=m.params||{};pickLang(h.locale);if(h.theme)setTheme(h.theme);if(h.displayMode)setMode(h.displayMode);if(h.safeAreaInsets)setInsets(h.safeAreaInsets);return}
 if(m.method==='ui/resource-teardown'&&m.id!==undefined){post({jsonrpc:'2.0',id:m.id,result:{}});return}
 if(m.method==='ping'&&m.id!==undefined){post({jsonrpc:'2.0',id:m.id,result:{}});return}
 if(m.method&&m.id!==undefined)post({jsonrpc:'2.0',id:m.id,error:{code:-32601,message:'Method not found'}});
});
if(OA){
 pickLang(OA.locale);setTheme(OA.theme);setMode(OA.displayMode);setInsets(OA.safeArea&&OA.safeArea.insets);
 if(OA.toolInput)toolInput(OA.toolInput);
 if(OA.toolOutput)render(OA.toolOutput);
 window.addEventListener('openai:set_globals',e=>{const g=(e.detail&&e.detail.globals)||{};if('locale' in g)pickLang(g.locale);if('theme' in g)setTheme(g.theme);if('displayMode' in g)setMode(g.displayMode);if('safeArea' in g)setInsets(g.safeArea&&g.safeArea.insets);if('toolInput' in g&&g.toolInput&&!g.toolOutput)toolInput(g.toolInput);if('toolOutput' in g&&g.toolOutput)render(g.toolOutput)},{passive:true});
}else{
 setTheme(window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light');
 post({jsonrpc:'2.0',id:1,method:'ui/initialize',params:{protocolVersion:'2026-01-26',appInfo:{name:'roamwise-discovery',version:'3.0.0'},appCapabilities:{availableDisplayModes:['inline','fullscreen']}}});
}
function netBanner(){const n=$('net');if(offline()){n.textContent=t('You are offline. Cards already shown still work; search, Show more and quotes need a connection.');n.hidden=false}else{n.hidden=true;n.textContent=''}resize()}
window.addEventListener('offline',netBanner);window.addEventListener('online',()=>{netBanner();if(rail.querySelector('.empty[role="alert"] button'))announce('Back online. Tap Try again to reload.')});netBanner();
function applyLang(){
 document.documentElement.lang=lang;
 $('q').placeholder=t('Search stays, villages, merch, routes…');$('qlabel').textContent=t('Search RoamWise');$('go').textContent=t('Search');
 $('prev').setAttribute('aria-label',t('Previous cards'));$('next').setAttribute('aria-label',t('Next cards'));$('expand').setAttribute('aria-label',t('Open full view'));
 drawFoot();
 more.textContent=t('Show more');
 if(cards.length){headline(cards);drawChips();drawRail()}else if(!rail.querySelector('.skeleton'))$('headline').textContent=t('Discover the extraordinary.');
 if(!$('net').hidden)netBanner();drawTray();
}
drawTray();
if(window.ResizeObserver)new ResizeObserver(()=>resize()).observe(document.body);
})();
</script></body></html>`;
