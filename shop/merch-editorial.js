/* One editorial view over the existing sellable catalogue; no checkout or price logic. */
(function(root) {
  'use strict';
  const collections = [
    {id:'dna',name:'Pahadi DNA',desc:'Kumaoni heritage, mountain pride and nostalgia.',cover:'buransh-season',match:/buransh|bhatt|singori|aipan|bedu|kafal|ghughuti|kauva|jhoda|pichhaura|maal-baal|almora-made|pahadi-chhu|pahadi-by-birth/},
    {id:'problems',name:'Pahadi Problems',desc:'Mountain humour, funny slogans and everyday mischief.',cover:'bandar-chashma',match:/bandar|bro-stole|zero-chill|thand-nahi|pahadi-gps|just-2-km|bhatt-protein|singori-love|too-pahadi|dhaba-noodles/},
    {id:'rave',name:'KumAIonyX — Rave Series',desc:'Ultraviolet mountain nights, music and festival streetwear.',cover:'bass-above-sea-level',match:/rave|bass-above|neon-dreamcode/},
    {id:'main',name:'Main Character Series',desc:'Cinematic hero entries and mountain-film energy.',cover:'hero-ki-entry',match:/hero-ki-entry|main-character|filmy|plot-twist|interval|pahadi-by-birth/},
    {id:'sacred',name:'Sacred Himalaya',desc:'Respectful devotional wall art and framed prints.',cover:'golu-devta',match:/golu-devta|nanda-devi|jaagar|jageshwar|kainchi/,wall:true},
    {id:'escape',name:'Escape the Ordinary',desc:'Remote work, slow travel, chai and Himalayan solitude.',cover:'out-of-office',match:/out-of-office|wifi|chai|born-to-roam|altitude-over|altitude-attitude|less-traffic|emotionally-unavailable|hills-before|no-signal|sukoon/}
  ];
  const design = p => p.id.split('--')[0];
  const sellable = p => p && p.id && p.image && p.pricePaise > 0 && Array.isArray(p.variants) && p.variants.length > 0;
  const belongs = (p,c) => (!c.wall || /poster|canvas|wall art/i.test(p.type)) && (c.match.test(p.id) || (c.id==='rave' && p.collection==='rave') || (c.id==='main' && p.collection==='film'));
  const hero = (products, ordered, limit=100) => {
    const live = products.filter(sellable);
    const rank = new Map((ordered || []).map((id,i)=>[id,i]));
    const key = p => rank.has(p.id) ? rank.get(p.id) : Infinity;
    const sorted = live.slice().sort((a,b)=>(key(a)-key(b)) || ((a.pop<0?Infinity:a.pop)-(b.pop<0?Infinity:b.pop)) || a.order-b.order || a.id.localeCompare(b.id));
    const picked=[], seen=new Set(), counts=new Map();
    // Actual accepted-order products first, then diverse curator picks. Never invent sales.
    for (const pass of [sorted.filter(p=>rank.has(p.id)), sorted]) {
      for (const p of pass) {
        if (picked.length>=limit) return picked;
        if (seen.has(p.id) || (counts.get(design(p))||0)>=2) continue;
        // The first curated pass gives every design one opportunity before adding another format.
        if (pass===sorted && !rank.has(p.id) && (counts.get(design(p))||0)>0) continue;
        seen.add(p.id); counts.set(design(p),(counts.get(design(p))||0)+1); picked.push(p);
      }
    }
    for(const p of sorted){if(picked.length>=limit)break;if(!seen.has(p.id)&&(counts.get(design(p))||0)<3){seen.add(p.id);counts.set(design(p),(counts.get(design(p))||0)+1);picked.push(p);}}
    return picked;
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports={collections,belongs,hero}; return; }
  const S=root.RWShop, doc=root.document;
  if (!S || !doc) return;
  const el=(tag,cls,txt)=>{const n=doc.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n;};
  S.ready.then(()=>{
    const products=S.products().filter(sellable), ordered=S.heroOrders?S.heroOrders():[], rank=new Set(ordered);
    const shelf=doc.getElementById('rw-hero-shelf'), tabs=doc.getElementById('rw-editorial-collections'), grid=doc.getElementById('rw-hero-grid'), title=doc.getElementById('rw-hero-title'), note=doc.getElementById('rw-hero-note'), more=doc.getElementById('rw-hero-more');
    if(!shelf||!tabs||!grid||!title||!note||!more||!products.length)return;
    let chosen=null, visible=12, buttons=[];
    function render(){
      const pool=chosen?hero(products.filter(p=>belongs(p,chosen)),ordered,100):hero(products,ordered,100);
      title.textContent=chosen?chosen.name:'The Hero 100';
      note.textContent=pool.length+' selected products · '+(chosen?chosen.desc:'RoamWise picks: order signals first, then curated discoveries.');
      grid.replaceChildren();
      for(const p of pool.slice(0,visible)){
        const item=el('article','rw-hero-card'), b=el('button','rw-hero-image'), img=el('img');
        b.type='button';b.setAttribute('aria-label','View '+p.full);img.src=p.image;img.alt=p.full;img.loading='lazy';img.width=400;img.height=500;b.append(img);b.addEventListener('click',()=>S.openProduct(p.id));
        const h=el('h3','',p.title), kind=el('small','',p.type), row=el('div','rw-hero-price'), price=el('strong','',S.money(p.pricePaise)), action=el('button','rw-hero-buy','View');action.type='button';action.addEventListener('click',()=>S.openProduct(p.id));row.append(price,action);
        item.append(b,h,kind,row);if(rank.has(p.id))item.append(el('small','rw-order-signal','Ordered before'));grid.append(item);
      }
      if(!pool.length)grid.append(el('p','muted','New products for this collection are being prepared.'));
      more.hidden=visible>=pool.length;
      buttons.forEach(([b,c])=>b.setAttribute('aria-pressed',String(c===chosen)));
    }
    function choose(c){chosen=c;visible=12;render();}
    const all=el('button','rw-collection-all','All hero picks');all.type='button';all.addEventListener('click',()=>choose(null));tabs.append(all);buttons.push([all,null]);
    for(const c of collections){
      const b=el('button','rw-collection-card');b.type='button';
      const matching=products.filter(p=>belongs(p,c)), cover=matching.find(p=>p.id.includes(c.cover))||matching[0];
      if(cover){const img=el('img');img.src=cover.image;img.alt='';img.loading='lazy';img.width=200;img.height=200;b.append(img);}
      const copy=el('span','rw-collection-copy');copy.append(el('strong','',c.name),el('small','',c.desc));b.append(copy);
      b.addEventListener('click',()=>{choose(c);title.scrollIntoView({block:'start'});});tabs.append(b);buttons.push([b,c]);
    }
    more.addEventListener('click',()=>{visible+=12;render();});
    shelf.hidden=false;render();
  });
})(typeof window!=='undefined'?window:globalThis);
