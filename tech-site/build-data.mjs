// Builds the self-contained data for the .tech planner from the roamwise repo.
import fs from 'node:fs'; import path from 'node:path';
const [,, repo, out] = process.argv;
const lib = path.join(repo,'itinerary-library');
const D = JSON.parse(fs.readFileSync(path.join(lib,'data/destinations.json'),'utf8'));
const L = JSON.parse(fs.readFileSync(path.join(lib,'data/local-intelligence.json'),'utf8'));
const V = ['essential','signature','deep-dive','expedition'];
const strip=h=>String(h).replace(/<[^>]+>/g,' ').replace(/&#x27;/g,"'").replace(/&#39;/g,"'").replace(/&quot;/g,'"').replace(/&amp;/g,'&').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/\s+/g,' ').trim();
function parse(html){const o=[];for(const m of html.matchAll(/<article class="day[^"]*">([\s\S]*?)<\/article>/g)){const a=m[1],t=strip((a.match(/<h3>([\s\S]*?)<\/h3>/)||[])[1]||'');const ph=n=>strip(((a.match(new RegExp('<b>'+n+'</b>([\\s\\S]*?)</div>'))||[])[1])||'');const tip=strip(((a.match(/<b>Field intel<\/b>([\s\S]*?)<\/div>/)||[])[1])||'');if(t)o.push({t,m:ph('Morning'),a:ph('Afternoon'),e:ph('Evening'),...(tip?{tip}:{})});}return o;}
const index=[]; let dayCount=0;
for(const d of D){
  const plans={};
  V.forEach((v,i)=>{const f=path.join(lib,'presets',d.slug,v+'.html');if(fs.existsSync(f)){const p=parse(fs.readFileSync(f,'utf8'));if(p.length){plans[v]=p;dayCount+=p.length;}}});
  const l=L[d.slug]||{};
  fs.writeFileSync(path.join(out,'data/plans',d.slug+'.json'),JSON.stringify({slug:d.slug,name:d.name,plans,stops:d.stops||[],food:l.food,move:l.movement,etiquette:l.etiquette,signature:l.signature}));
  index.push({slug:d.slug,name:d.name,country:d.country,region:d.region,category:d.category,days:d.days,gateway:d.gateway,season:d.season,notes:d.notes||'',aliases:d.aliases||[]});
}
fs.writeFileSync(path.join(out,'data/destinations.json'),JSON.stringify(index));
let vc=0;
for(const r of ['kumaon','garhwal','himachal','northeast','ladakh']){const j=JSON.parse(fs.readFileSync(path.join(lib,'villages/mcp',r+'.json'),'utf8'));vc+=j.villages.length;fs.writeFileSync(path.join(out,'data/villages',r+'.json'),JSON.stringify({region:r,label:j.label,villages:j.villages}));}
console.log(JSON.stringify({destinations:index.length,india:index.filter(x=>x.country==='India').length,days:dayCount,villages:vc}));
