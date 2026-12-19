/* OpenAI discovery-only JSONL from the public checkout catalogue and verified Qikink product IDs. */
const SITE='https://roamwise.co.in';
const ID=/^[a-z0-9][a-z0-9-]{1,79}$/;
const goodImage=(value)=>{try{const u=new URL(value);return u.protocol==='https:'&&(['roamwise.co.in','www.roamwise.co.in'].includes(u.hostname)||(u.hostname==='roamwise-api.founder-f53.workers.dev'&&u.pathname.startsWith('/media/r2/shop/')));}catch{return false;}};
export function buildOpenAIFeed(publicCatalogue, verifiedCatalogue){
 const verified=new Set((verifiedCatalogue?.products||[]).filter(p=>p.fulfilment==='qikink').map(p=>p.id));
 const rows=[], seen=new Set();
 for(const p of publicCatalogue?.products||[]){
  if(!p||!verified.has(p.id)||!ID.test(p.id)||!goodImage(p.image)||!p.name||!p.description||!Number.isSafeInteger(p.pricePaise)||p.pricePaise<=0)continue;
  const variants=(p.variants||[]).filter(v=>v&&ID.test(v.id)&&typeof v.label==='string'&&v.label.trim());
  for(const v of variants){
   const item_id=p.id+'::'+v.id;
   if(seen.has(item_id))continue;seen.add(item_id);
   const grouped=variants.length>1;
   rows.push({item_id,title:p.name+(grouped?' — '+v.label:''),description:p.description,url:SITE+'/shop/?buy='+encodeURIComponent(p.id)+'&variant='+encodeURIComponent(v.id),brand:'RoamWise',seller_name:'RoamWise',image_url:p.image,price:(p.pricePaise/100).toFixed(2)+' INR',availability:publicCatalogue.checkoutOpen===true?'unknown':'out_of_stock',target_countries:['IN'],store_country:'IN',condition:'new',...(grouped?{group_id:p.id,listing_has_variations:true,variant_dict:{option:v.label}}:{})});
  }
 }
 return rows.map(x=>JSON.stringify(x)).join('\n')+(rows.length?'\n':'');
}
export async function openAIFeedResponse(request,env,loadPublic,loadVerified){
 try{
  const [response,verified]=await Promise.all([loadPublic(request,env),loadVerified(env)]);
  if(!response.ok)throw Error('catalogue');
  const data=await response.json();
  const feed=buildOpenAIFeed(data,verified);
  if(!feed)throw Error('empty feed');
  return new Response(feed,{headers:{'Content-Type':'application/x-ndjson; charset=utf-8','Cache-Control':'public, max-age=60'}});
 }catch{return new Response('Catalogue temporarily unavailable',{status:503,headers:{'Cache-Control':'no-store'}});}
}
