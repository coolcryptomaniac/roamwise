import {geocode,driveTimes,hasMappls,hm,CREDIT} from './mappls.js';
/* Read-only, answer-in-chat tools for the RoamWise MCP connector.
 * plan_roamwise_trip:       full day-by-day plan from RoamWise's 48 published destination routes,
 *                           with local food, transport and etiquette, so the traveller gets the plan
 *                           inside ChatGPT/Claude and opens roamwise.co.in only to save, share or book.
 * explore_roamwise_villages: about 2,800 Himalayan villages (Village Atlas) with photo, elevation, distances,
 *                           monthly climate and why it suits remote work / weddings / treks.
 * Data: itinerary-library (published on roamwise.co.in). No personal data in or out. */
import DESTINATIONS from '../../itinerary-library/data/destinations.json' with { type: 'json' };
import LOCAL from '../../itinerary-library/data/local-intelligence.json' with { type: 'json' };

const SITE='https://roamwise.co.in';
const MEDIA='https://roamwise-api.founder-f53.workers.dev/media/r2/';
const VARIANTS=['essential','signature','deep-dive','expedition'];
const REGIONS=['kumaon','garhwal','himachal','northeast','ladakh'];
const TAGS=['remote-work','wedding','trek','less-visited','temple'];
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const low=v=>String(v||'').toLocaleLowerCase('en').trim();
const READ={readOnlyHint:true,destructiveHint:false,idempotentHint:true,openWorldHint:false};

const THEMES=['trek','temple','monastery','wildlife','culture','peak','food','lake','river','heritage','border','snow','stars','springs','adventure'];
export const EXPLORE_TOOLS=[
 {name:'plan_roamwise_trip',title:'Plan a trip with RoamWise',
  description:'Get a complete day-by-day trip plan from RoamWise\'s published routes for 48 destinations: Indian Himalaya (Kumaon, Ladakh, Spiti, Kashmir, Sikkim, Meghalaya, Char Dham and more), the rest of India (Kerala, Goa, Rajasthan, Varanasi, Hampi, Andaman) and abroad (Bali, Japan, Bhutan, Nepal treks, Switzerland and others). Returns each day\'s morning, afternoon and evening, best season, gateway, local food, getting around and etiquette, plus share and PDF links. Plans are editorial outlines: weather, roads, permits and opening times must be rechecked. Call with no destination to list all destinations.',
  inputSchema:{type:'object',properties:{
   destination:{type:'string',maxLength:80,description:'Place or route, e.g. "Kumaon", "Leh", "Spiti", "Kerala", "Bali"'},
   days:{type:'integer',minimum:1,maximum:21,description:'Trip length; the closest RoamWise route is chosen'},
   style:{type:'string',enum:VARIANTS,description:'essential = shortest highlights, signature = balanced, deep-dive = slower, expedition = longest'}
  },additionalProperties:false},annotations:READ},
 {name:'explore_roamwise_villages',title:'Explore Himalayan villages',
  description:'Find Himalayan villages from RoamWise\'s Village Atlas (about 2,800 villages in Kumaon, Garhwal, Himachal, North East India and Ladakh) by name, district or purpose: remote work, destination wedding, trekking base, less-visited, temple. Set featured to get the about 100 villages famous for something specific (a trek, temple, monastery, wildlife, living culture, food, lake, last-village-before-the-border), each with what it is known for; theme narrows them. Returns a photo with credit, elevation, distance to the nearest town, railhead and airport, nearby lakes, peaks and temples, and typical temperature and rain for a chosen month. Facts are computed from open map and climate data; RoamWise has not visited every village.',
  inputSchema:{type:'object',properties:{
   q:{type:'string',maxLength:80,description:'Village, district or area name, e.g. "Munsiyari", "Pithoragarh", "Kullu"'},
   region:{type:'string',enum:REGIONS},
   purpose:{type:'string',enum:TAGS},
   month:{type:'string',enum:MONTHS,description:'Show typical weather for this month'},
   featured:{type:'boolean',description:'Only featured villages, each with what it is known for'},
   from:{type:'string',maxLength:80,description:'A city or town the traveller starts from, e.g. "Delhi"; adds the real road time and distance to each village (Mappls)'},
   theme:{type:'string',enum:THEMES,description:'Featured villages of one kind, e.g. monastery, wildlife, food'},
   limit:{type:'integer',minimum:1,maximum:8,default:5}
  },additionalProperties:false},annotations:READ}
];

/* ---------- trips ---------- */
function findDestination(q){
 const n=low(q);if(!n)return null;
 let best=null,score=0;
 for(const d of DESTINATIONS){
  const names=[d.slug,d.name,d.region,d.gateway,...(d.aliases||[]),...(d.stops||[]).map(s=>s.name)].map(low).filter(Boolean);
  let s=0;
  if(names.includes(n))s=100;
  else if(low(d.name).includes(n)||low(d.region)===n)s=80;
  else if(names.some(x=>x.includes(n)||(n.length>3&&n.includes(x)&&x.length>3)))s=50;
  else{const w=n.split(/\s+/).filter(x=>x.length>3);s=w.filter(x=>names.some(y=>y.includes(x))).length*10;}
  if(s>score){score=s;best=d;}
 }
 return score>=10?best:null;
}
function pickVariant(d,days,style){
 if(style&&VARIANTS.includes(style))return style;
 if(!days)return 'signature';
 let best='signature',gap=99;
 VARIANTS.forEach((v,i)=>{const len=(d.days||[])[i];if(len&&Math.abs(len-days)<gap){gap=Math.abs(len-days);best=v;}});
 return best;
}
const strip=h=>String(h).replace(/<[^>]+>/g,' ').replace(/&#x27;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
export function parsePresetDays(html){
 const out=[];
 for(const m of String(html).matchAll(/<article class="day[^"]*">([\s\S]*?)<\/article>/g)){
  const a=m[1],title=strip((a.match(/<h3>([\s\S]*?)<\/h3>/)||[])[1]||'');
  const phase=name=>strip(((a.match(new RegExp('<b>'+name+'</b>([\\s\\S]*?)</div>'))||[])[1])||'');
  const intel=strip(((a.match(/<b>Field intel<\/b>([\s\S]*?)<\/div>/)||[])[1])||'');
  if(title)out.push({day:out.length+1,title,morning:phase('Morning'),afternoon:phase('Afternoon'),evening:phase('Evening'),...(intel?{tip:intel}:{})});
 }
 return out.slice(0,21);
}
export async function planTrip(args,deps={}){
 if(!args.destination){
  return {ok:true,count:DESTINATIONS.length,destinations:DESTINATIONS.map(d=>({destination:d.name,ask_with:d.slug,region:d.region,country:d.country,days:d.days,season:d.season})),
   note:'Ask plan_roamwise_trip with one of these destinations, optionally with days.'};
 }
 const d=findDestination(args.destination);
 if(!d)return {ok:false,error:'no_route_yet',message:'RoamWise has no ready-made route for "'+String(args.destination).slice(0,60)+'" yet. Call plan_roamwise_trip with no destination to see all 48, or explore_roamwise_villages for Himalayan villages.',
  nearest_ideas:DESTINATIONS.filter(x=>x.country==='India').slice(0,8).map(x=>x.name)};
 const variant=pickVariant(d,args.days,args.style),idx=VARIANTS.indexOf(variant),len=(d.days||[])[idx]||null;
 const page=SITE+'/itinerary-library/presets/'+d.slug+'/'+variant+'.html';
 let plan=[];
 try{
  const get=deps.fetch||fetch;
  const r=await get(page,{cf:{cacheTtl:86400,cacheEverything:true}});
  if(r.ok)plan=parsePresetDays(await r.text());
 }catch{}
 if(!plan.length)plan=(d.stops||[]).slice(0,len||6).map((s,i)=>({day:i+1,title:s.name,focus:s.focus}));
 const local=LOCAL[d.slug]||null;
 const other=VARIANTS.map((v,i)=>({style:v,days:(d.days||[])[i]})).filter(x=>x.days&&x.style!==variant);
 const card={id:'trip-'+d.slug+'-'+variant,title:d.name,subtitle:(len?len+'-day ':'')+variant.replace('-',' ')+' route · '+d.region,
  description:'Best: '+(d.season||'check locally')+'. Start: '+(d.gateway||'nearest hub')+'. '+(local?.signature?local.signature+'. ':'')+(d.notes||''),
  image_url:null,url:page,share_url:page,pdf_url:page.replace(/\.html$/,'.pdf'),category:'itinerary',region:d.region+', '+d.country,days:len,plan,booking_mode:'external_handoff'};
 return {ok:true,destination:d.name,region:d.region,country:d.country,style:variant,days:len,season:d.season,gateway:d.gateway,
  plan,local:local?{food:local.food,getting_around:local.movement,etiquette:local.etiquette}:undefined,
  other_lengths:other,caution:d.notes||'Recheck weather, roads, permits and opening times before travelling.',
  share_url:page,pdf_url:card.pdf_url,cards:[card],
  disclaimer:'Editorial RoamWise route outline, not a booking. Conditions change; verify locally.'};
}

/* ---------- villages ---------- */
const VCACHE=new Map();
// Raise when code and data must change together; otherwise new village data shows within about an hour or two.
const DATA_VERSION=2;
async function loadRegion(region,deps){
 const hit=VCACHE.get(region);if(hit&&Date.now()-hit.t<3600000)return hit.rows;
 const get=deps.fetch||fetch;
 const r=await get(SITE+'/itinerary-library/villages/mcp/'+region+'.json?v='+DATA_VERSION,{cf:{cacheTtl:3600,cacheEverything:true}});
 if(!r.ok)throw new Error('village_data_unavailable');
 const rows=(await r.json()).villages||[];
 VCACHE.set(region,{t:Date.now(),rows});
 return rows;
}
const HOST_URL=SITE+'/partner/join/?source=village';
/* Reasons use this village's own numbers, so two villages never read the same. */
const km=x=>Number(x).toLocaleString('en-IN',{maximumFractionDigits:1})+' km';
const metres=x=>Number(x).toLocaleString('en-IN')+' m';
const closest=(v,kinds,max)=>(v.near||[]).find(z=>kinds.includes(z[0])&&z[2]<=max);
const beds=v=>v.hotels>0?v.hotels+' mapped hotel'+(v.hotels===1?'':'s')+' within 10 km':v.k?'an established destination, so ask for current hotels':'guests would stay in '+(v.town?v.town[0]:'the nearest town')+' or local homestays';
const WHY={
 'remote-work':v=>'Remote work: '+metres(v.e)+(v.town?', '+km(v.town[1])+' from '+v.town[0]:'')+'; test the mobile network before a long stay',
 'wedding':v=>'Weddings: '+(v.rail?v.rail[0]+' railhead '+km(v.rail[1])+' away, ':'')+beds(v),
 'trek':v=>{const f=closest(v,['peak','pass','glacier'],20);return f?'Trekking: '+f[1]+' ('+f[0]+') '+km(f[2])+' away':'Trekking: base village at '+metres(v.e);},
 'less-visited':v=>'Less visited: '+(v.town?km(v.town[1])+' from '+v.town[0]+', ':'')+'no mapped hotel within 10 km',
 'temple':v=>{const f=closest(v,['temple'],8);return f?f[1]+(/temple|mandir|devalaya/i.test(f[1])?' ':' temple ')+km(f[2])+' away':'Temple within 8 km';}
};
const flat=(a,b,c,d)=>{const y=(c-a)*111,x=(d-b)*111*Math.cos((a+c)*Math.PI/360);return Math.sqrt(x*x+y*y);};
/* Browsing a district by score alone returned eight neighbours of the best-mapped town. Well-known villages come
   first, then each next pick must be at least SPREAD_KM from every earlier one; near-duplicates fill leftover places. */
const SPREAD_KM=8;
export function spread(rows,max){
 const picked=[],rest=[];
 for(const x of rows){
  if(picked.length>=max)break;
  const v=x.v;
  if(v.la!==undefined&&picked.some(p=>p.v.la!==undefined&&flat(v.la,v.lo,p.v.la,p.v.lo)<SPREAD_KM))rest.push(x);else picked.push(x);
 }
 return picked.concat(rest).slice(0,max);
}
export async function exploreVillages(args,deps={}){
 const regions=args.region?[args.region]:REGIONS;
 const n=low(args.q).replace(/^naini tal$/,'nainital').replace(/\s+(district|zila)$/,''),max=Math.max(1,Math.min(8,args.limit||5)),mi=args.month?MONTHS.indexOf(args.month):-1;
 let rows=[];
 for(const reg of regions){
  try{for(const v of await loadRegion(reg,deps))rows.push({reg,v});}catch{}
 }
 if(!rows.length)return {ok:false,error:'village_data_unavailable',message:'The Village Atlas could not be loaded right now. Try again shortly.'};
 const total=rows.length;
 if(args.purpose)rows=rows.filter(x=>(x.v.tags||[]).includes(args.purpose));
 // feat: [themes, known for, 'editorial'|'data']
 if(args.featured||args.theme)rows=rows.filter(x=>x.v.feat&&(!args.theme||x.v.feat[0].includes(args.theme)));
 if(n){
  const exact=rows.filter(x=>low(x.v.n)===n||low(x.v.hi)===n),inDistrict=rows.filter(x=>low(x.v.d)===n);
  rows=exact.length?exact:inDistrict.length?inDistrict:rows.filter(x=>low(x.v.n).includes(n)||low(x.v.d).includes(n)||low(x.v.st).includes(n)||(x.v.near||[]).some(z=>low(z[1]).includes(n))||low(x.v.town?.[0]).includes(n));
 }
 const fame=x=>x.v.feat?.[2]==='editorial'?3:x.v.k?2:x.v.feat?1:0;
 rows.sort((a,b)=>fame(b)-fame(a)||(b.v.s||0)-(a.v.s||0));
 const pick=spread(rows,max).map(({reg,v})=>{
  const facts=[v.e?v.e.toLocaleString('en-IN')+' m':null,v.town?v.town[1]+' km to '+v.town[0]:null,v.rail?'Railhead: '+v.rail[0]+' ('+v.rail[1]+' km)':null,v.air?'Airport: '+v.air[0]+' ('+v.air[1]+' km)':null].filter(Boolean);
  const weather=mi>=0&&v.cl?{month:args.month,high_c:v.cl.tx[mi],low_c:v.cl.tn[mi],rain_mm:v.cl.p[mi]}:undefined;
  // The purpose the traveller asked for is explained first.
  const order=args.purpose?[args.purpose,...(v.tags||[]).filter(t=>t!==args.purpose)]:(v.tags||[]);
  const why=order.map(t=>WHY[t]?.(v)).filter(Boolean);
  const url=SITE+(v.u||'/?village='+v.id);
  // img: [url, credit, kind 'photo'|'map', km from the village|null, district]  (legacy ph: [r2 key, author, licence])
  const photo=v.img?{image_url:v.img[0],credit:v.img[1],image_kind:v.img[2],image_km:v.img[3]??null,image_district:v.img[4]||null}
   :v.ph?{image_url:MEDIA+v.ph[0],credit:'Photo: '+v.ph[1]+', '+v.ph[2]+', via Wikimedia Commons',image_kind:'photo',image_km:null}:{image_url:null,credit:null};
  return {id:v.id,name:v.n,hindi:v.hi||undefined,district:v.d,region:reg,state:v.st||({kumaon:'Uttarakhand',garhwal:'Uttarakhand',himachal:'Himachal Pradesh',ladakh:'Ladakh'})[reg]||'',
   elevation_m:v.e,tags:v.tags,why,nearby:(v.near||[]).map(z=>z[1]+' ('+z[0]+', '+z[2]+' km)'),
   town:v.town,railhead:v.rail,airport:v.air,mapped_hotels:v.hotels,roamwise_stays:v.stays,weather,facts,url,...photo,
   featured:!!v.feat,known_for:v.feat?.[1]||undefined,themes:v.feat?.[0]||undefined};
 });
 let roadNote;
 if(args.from&&pick.length){
  const env=deps.env||{};
  if(!hasMappls(env))roadNote='Road times are not switched on yet.';
  else{
   const g=await geocode(env,args.from,{},deps);
   const pts=pick.map(p=>{const src=rows.find(x=>x.v.id===p.id);return src&&typeof src.v.la==='number'?{lat:src.v.la,lng:src.v.lo}:null});
   const t=g.ok?await driveTimes(env,g.place,pts.map(x=>x||{lat:0,lng:0}),{},deps):g;
   if(t.ok)pick.forEach((p,i)=>{const r=pts[i]&&t.times[i];if(r){p.road={...r,text:hm(r.minutes),from:g.place.name};p.facts.unshift(hm(r.minutes)+' by road from '+g.place.name+' ('+r.km+' km)')}});
   else roadNote=t.message||'Road times could not be loaded right now.';
  }
 }
 if(!pick.length)return {ok:true,count:0,villages:[],cards:[],note:'No village matched. Try a district (e.g. Pithoragarh, Kullu) or a purpose such as remote-work, wedding or trek.',total_villages:total};
 return {ok:true,count:rows.length,showing:pick.length,villages:pick,
  cards:pick.map(p=>({id:p.id,title:p.name,subtitle:[p.district,p.state].filter(Boolean).join(' · '),description:[args.purpose?p.why[0]:(p.known_for||p.why[0])?.replace(/\.$/,''),p.facts.slice(0,2).join(' · ')].filter(Boolean).join('. ')+(p.weather?'. '+p.weather.month.toUpperCase()+': '+p.weather.low_c+'–'+p.weather.high_c+'°C, '+p.weather.rain_mm+' mm rain':''),
   image_url:p.image_url,credit:p.credit,image_kind:p.image_kind||null,image_km:p.image_km??null,image_district:p.image_district||null,url:p.url,category:'village',region:p.state,booking_mode:'external_handoff',
   elevation_m:p.elevation_m,why:p.why[0]||null,featured:p.featured,known_for:p.known_for||null,themes:p.themes||null,road:p.road||null,tags:p.tags,town:p.town,railhead:p.railhead,airport:p.airport,weather:p.weather})),
  for_hosts:{message:'Run a homestay in one of these villages? Listing on RoamWise is free.',url:HOST_URL},
  disclaimer:'Computed from GeoNames, OpenStreetMap and TerraClimate (1991-2020) data. Distances are straight-line unless shown as by road; hill roads are longer. Hotel counts come from open maps and miss many places. RoamWise has not visited every village: check access, stays and permits locally.'+(pick.some(p=>p.road)?' Road times: © MAPPLS (mappls.world).':''),
  ...(pick.some(p=>p.road)?{road_credit:CREDIT}:{}),...(roadNote?{road_note:roadNote}:{})};
}

export function explainExploreArgs(name,a){
 if(!a||typeof a!=='object'||Array.isArray(a))return 'Arguments must be an object.';
 const allowed=name==='plan_roamwise_trip'?['destination','days','style']:['q','region','purpose','month','featured','theme','from','limit'];
 const extra=Object.keys(a).filter(k=>!allowed.includes(k));
 if(extra.length)return 'Unknown argument(s): '+extra.join(', ')+'. Allowed: '+allowed.join(', ')+'.';
 if(name==='plan_roamwise_trip'){
  if(a.destination!==undefined&&(typeof a.destination!=='string'||a.destination.length>80))return 'destination must be text of at most 80 characters.';
  if(a.days!==undefined&&(!Number.isInteger(a.days)||a.days<1||a.days>21))return 'days must be a whole number from 1 to 21.';
  if(a.style!==undefined&&!VARIANTS.includes(a.style))return 'style must be one of: '+VARIANTS.join(', ')+'.';
  return '';
 }
 if(a.q!==undefined&&(typeof a.q!=='string'||a.q.length>80))return 'q must be text of at most 80 characters.';
 if(a.region!==undefined&&!REGIONS.includes(a.region))return 'region must be one of: '+REGIONS.join(', ')+'.';
 if(a.purpose!==undefined&&!TAGS.includes(a.purpose))return 'purpose must be one of: '+TAGS.join(', ')+'.';
 if(a.month!==undefined&&!MONTHS.includes(a.month))return 'month must be a three-letter month such as "oct".';
 if(a.featured!==undefined&&typeof a.featured!=='boolean')return 'featured must be true or false.';
 if(a.from!==undefined&&(typeof a.from!=='string'||a.from.length<2||a.from.length>80))return 'from must be a city or town name of 2 to 80 characters.';
 if(a.theme!==undefined&&!THEMES.includes(a.theme))return 'theme must be one of: '+THEMES.join(', ')+'.';
 if(a.limit!==undefined&&(!Number.isInteger(a.limit)||a.limit<1||a.limit>8))return 'limit must be a whole number from 1 to 8.';
 return '';
}
export async function runExplore(name,args,deps){
 const why=explainExploreArgs(name,args);
 if(why)return {ok:false,error:'invalid_arguments',message:why};
 try{return name==='plan_roamwise_trip'?await planTrip(args,deps):await exploreVillages(args,deps);}
 catch{return {ok:false,error:'temporarily_unavailable',message:'RoamWise could not load this right now. Try again shortly.'};}
}
