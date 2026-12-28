#!/usr/bin/env node
'use strict';
/* Renders content/editorial/articles/*.json into blog/ and guides/ HTML.
   SEO per article: canonical, robots, Open Graph + Twitter card with a share image
   (assets/og/<slug>.jpg, made by tools/build-og-images.py), article dates, and one
   JSON-LD @graph (BlogPosting/Article, Organization, Person or editorial author,
   BreadcrumbList, optional FAQPage and ItemList). Related articles are linked
   automatically from the same section, preferring shared tags.
   Optional article fields: seoTitle, published, author{name,role,url}, keywords[],
   image, imageAlt, faqs[{q,a}], itemList[{name,anchor}], ogTitle, ogKicker. */
const fs=require('fs'),path=require('path');
const ROOT=path.resolve(__dirname,'..'), SRC=path.join(ROOT,'content/editorial/articles');
const SITE='https://roamwise.co.in';
const CHECK=process.argv.includes('--check'), changed=[];
function output(file,content){if(CHECK){if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)changed.push(path.relative(ROOT,file));}else fs.writeFileSync(file,content);}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const words=s=>(String(s).replace(/<[^>]+>/g,' ').match(/[\p{L}\p{N}][\p{L}\p{N}'’-]*/gu)||[]).length;
const abs=u=>/^https?:\/\//.test(u)?u:SITE+(u.startsWith('/')?u:'/'+u);
const articles=fs.readdirSync(SRC).filter(f=>f.endsWith('.json')).sort().map(f=>JSON.parse(fs.readFileSync(path.join(SRC,f),'utf8')));
const CSS=`@font-face{font-family:'Outfit';font-style:normal;font-weight:300 800;font-display:swap;src:url(/assets/fonts/outfit-latin-wght.woff2) format('woff2')}
:root{--bg:#080B18;--bg2:#10162A;--bg3:#18213B;--glass:rgba(16,22,42,.62);--b1:rgba(141,164,255,.10);--b2:rgba(232,186,108,.28);--gold:#C8913E;--gold2:#E8BA6C;--t1:#F2EEF7;--t2:#B4B1C4;--t3:#7A7C94;--red:#EA5A50}
*{box-sizing:border-box}html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--t1);font:17px/1.75 'Outfit',system-ui,-apple-system,"Segoe UI",sans-serif;-webkit-font-smoothing:antialiased;overflow-x:hidden}
body:before,body:after{content:"";position:fixed;z-index:-1;pointer-events:none;border-radius:50%;filter:blur(90px)}
body:before{width:520px;height:720px;left:-260px;top:-120px;background:radial-gradient(closest-side,rgba(98,72,200,.30),transparent)}
body:after{width:560px;height:560px;right:-240px;bottom:-200px;background:radial-gradient(closest-side,rgba(200,145,62,.20),transparent)}
.sky{position:fixed;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(closest-side,rgba(32,201,180,.10),transparent) 60% -10%/700px 420px no-repeat,radial-gradient(1px 1px at 12% 22%,rgba(255,255,255,.55),transparent),radial-gradient(1px 1px at 78% 14%,rgba(255,255,255,.45),transparent),radial-gradient(1px 1px at 42% 68%,rgba(255,255,255,.35),transparent),radial-gradient(1px 1px at 88% 58%,rgba(255,255,255,.4),transparent),radial-gradient(1px 1px at 24% 88%,rgba(255,255,255,.3),transparent)}
a{color:var(--gold2);text-underline-offset:3px;text-decoration-thickness:1px}a:hover{color:#F4D08F}
.top{position:sticky;top:0;z-index:20;background:rgba(8,11,24,.72);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);border-bottom:1px solid var(--b1)}
.top-in{max-width:1080px;margin:auto;padding:12px 20px;display:flex;align-items:center;gap:22px}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--t1);font-weight:800;letter-spacing:.2em;font-size:13px}
.logo img{width:34px;height:34px;border-radius:10px;border:1px solid var(--gold2);box-shadow:0 0 18px rgba(232,186,108,.25)}
.links{display:flex;gap:18px;font-size:14px;flex:1}.links a{color:var(--t2);text-decoration:none}.links a:hover,.links a[aria-current]{color:var(--gold2)}
.pill{white-space:nowrap;text-decoration:none;font-weight:700;font-size:14px;color:#140d02;background:linear-gradient(135deg,#F2C76E,#C8913E);padding:9px 16px;border-radius:999px;box-shadow:0 6px 22px rgba(200,145,62,.28)}.pill:hover{color:#140d02;filter:brightness(1.07)}
.wrap{max-width:780px;margin:auto;padding:10px 20px 80px}.wide{max-width:1080px}
.crumb{color:var(--t3);margin:34px 0 14px;font-size:13.5px}.crumb a{color:var(--t3);text-decoration:none}.crumb a:hover{color:var(--gold2)}
.eyebrow{display:block;color:var(--gold2);font-size:12px;font-weight:800;letter-spacing:.22em;text-transform:uppercase;margin:0 0 12px}
h1{font-size:clamp(34px,6.4vw,56px);line-height:1.06;letter-spacing:-.03em;font-weight:800;margin:0 0 18px}h1 em{font-style:normal;color:var(--gold2)}
h2{font-size:clamp(24px,3.6vw,30px);line-height:1.2;letter-spacing:-.02em;font-weight:750;margin:56px 0 14px;color:var(--t1)}
h2:before{content:"";display:block;width:34px;height:3px;border-radius:3px;background:linear-gradient(90deg,var(--gold2),transparent);margin-bottom:14px}
h3{font-size:21px;font-weight:700;margin:34px 0 8px;color:var(--gold2)}
p{margin:0 0 18px;color:#D4D1DF}strong{color:var(--t1)}
.dek{font-size:clamp(18px,2.6vw,21px);color:var(--t2);line-height:1.55;font-weight:400}
.meta{display:flex;align-items:center;gap:12px;flex-wrap:wrap;font-size:13.5px;color:var(--t3);padding:18px 0 26px}
.meta img{width:38px;height:38px;border-radius:50%;border:1px solid var(--b2)}.meta b{color:var(--t1);font-weight:600}.meta a{color:var(--t1);text-decoration:none}.dot{opacity:.5}
.photo{margin:4px 0 30px}.photo img{display:block;width:100%;height:auto;max-height:620px;object-fit:cover;border-radius:22px;border:1px solid var(--b2);box-shadow:0 30px 80px rgba(0,0,0,.45)}.photo figcaption{font-size:12.5px;color:var(--t3);margin-top:8px;line-height:1.45}.photo figcaption a{color:var(--t2)}.photo:not(.lead){margin:30px 0}
.hero{display:block;width:100%;height:auto;border-radius:22px;border:1px solid var(--b2);box-shadow:0 30px 80px rgba(0,0,0,.45),0 0 0 6px rgba(232,186,108,.04);margin:4px 0 34px}
ol,ul{padding-left:24px;color:#D4D1DF}li{margin:9px 0}li::marker{color:var(--gold2)}
.note,.toc,.faq details,.sources,.card,.dream,.tablebox{background:var(--glass);border:1px solid var(--b1);backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px)}
.note{border-radius:16px;border-left:3px solid var(--gold2);padding:18px 20px;margin:26px 0}
.toc{border-radius:16px;padding:16px 22px;margin:28px 0;font-size:15px}.toc ol{margin:8px 0 0}.toc li{margin:5px 0}.toc a{text-decoration:none;color:var(--t2)}.toc a:hover{color:var(--gold2)}
table{border-collapse:separate;border-spacing:0;width:100%;margin:24px 0;font-size:15px;border:1px solid var(--b1);border-radius:16px;overflow:hidden;background:var(--glass)}
caption{caption-side:bottom;text-align:left;color:var(--t3);font-size:13px;padding:10px 4px}
th,td{text-align:left;vertical-align:top;padding:12px 14px;border-bottom:1px solid var(--b1)}tr:last-child td{border-bottom:0}
th{background:rgba(232,186,108,.08);color:var(--gold2);font-weight:700;font-size:13px;letter-spacing:.04em;text-transform:uppercase}
tbody tr:first-child td{background:rgba(232,186,108,.05)}tbody tr:hover td{background:rgba(141,164,255,.05)}
.faq details{border-radius:16px;padding:14px 18px;margin:10px 0;transition:border-color .2s}.faq details[open]{border-color:var(--b2)}
.faq summary{cursor:pointer;font-weight:700;color:var(--t1);list-style:none;display:flex;justify-content:space-between;gap:12px}.faq summary::-webkit-details-marker{display:none}
.faq summary:after{content:"+";color:var(--gold2);font-size:22px;line-height:1}.faq details[open] summary:after{content:"–"}.faq details p{margin:10px 0 2px}
.dream{display:block;text-decoration:none;text-align:center;border-radius:26px;padding:34px 22px;margin:56px 0;border-color:var(--b2);background:radial-gradient(120% 140% at 50% 0%,rgba(98,72,200,.22),transparent 60%),var(--glass)}
.dream img{width:64px;height:64px;border-radius:16px;border:1px solid var(--gold2);box-shadow:0 0 30px rgba(232,186,108,.3)}
.dream .t{display:block;font-size:clamp(26px,4.6vw,34px);font-weight:800;letter-spacing:-.02em;color:var(--t1);margin:14px 0 18px;line-height:1.15}.dream .t em{font-style:normal;color:var(--gold2)}
.dream .box{display:flex;align-items:center;gap:10px;max-width:460px;margin:auto;border:1px solid var(--b2);border-radius:18px;padding:8px 8px 8px 18px;background:rgba(8,11,24,.6);color:var(--t3);text-align:left}
.dream .box>span:first-child{flex:1}.dream .go{flex:none;width:46px;height:46px;border-radius:13px;display:grid;place-items:center;font-size:20px;color:#140d02;background:linear-gradient(135deg,#F2C76E,#C8913E)}
.dream small{display:block;color:var(--t3);margin-top:12px;font-size:13px}.dream:hover .box{border-color:var(--gold2)}
.sources{border-radius:18px;padding:22px 24px;margin-top:48px}.sources h2{margin-top:0}.sources li{margin:14px 0}.supports{display:block;color:var(--t3);font-size:14px}
.cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:16px;margin-top:22px}
.card{display:flex;flex-direction:column;border-radius:18px;overflow:hidden;text-decoration:none;transition:transform .25s,border-color .25s,box-shadow .25s}
.card:hover{transform:translateY(-3px);border-color:var(--b2);box-shadow:0 18px 44px rgba(0,0,0,.4)}
.card img{width:100%;height:auto;aspect-ratio:1200/630;object-fit:cover;display:block;border-bottom:1px solid var(--b1)}
.card .in{padding:16px 18px 18px}.card b{display:block;color:var(--t1);font-size:18px;line-height:1.3;font-weight:700}.card span{display:block;color:var(--t2);font-size:14px;margin-top:8px;line-height:1.5}
.tag{font-size:11px!important;color:var(--gold2)!important;text-transform:uppercase;letter-spacing:.14em;font-weight:800;margin:0 0 8px!important}
.feature{display:grid;grid-template-columns:1.15fr 1fr;align-items:stretch}.feature img{aspect-ratio:auto;height:100%;min-height:240px;border-bottom:0;border-right:1px solid var(--b1)}.feature .in{padding:26px 28px;display:flex;flex-direction:column;justify-content:center}.feature b{font-size:clamp(22px,3vw,30px);letter-spacing:-.02em}
.hubhead{text-align:center;padding:40px 0 10px}.hubhead img{width:72px;height:72px;border-radius:18px;border:1px solid var(--gold2);box-shadow:0 0 34px rgba(232,186,108,.3)}.hubhead .eyebrow{margin:14px 0 14px;color:var(--t3);letter-spacing:.32em}.hubhead .dek{max-width:620px;margin:0 auto}
footer{border-top:1px solid var(--b1);margin-top:60px;padding:26px 0 0;color:var(--t3);font-size:13.5px;display:flex;flex-wrap:wrap;gap:8px 18px;align-items:center}footer a{color:var(--t2);text-decoration:none}footer a:hover{color:var(--gold2)}footer .made{flex-basis:100%;color:var(--t3)}
.rw-ad{position:relative;margin:58px 0 40px!important;min-height:0}.rw-ad[data-ad-status="unfilled"]{display:none!important}.rw-ad[data-ad-status="filled"]:before{content:"Advertisements";position:absolute;top:-22px;left:0;right:0;text-align:center;font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:var(--t3)}
@media(max-width:760px){.links{display:none}.top-in{justify-content:space-between}.feature{grid-template-columns:1fr}.feature img{border-right:0;border-bottom:1px solid var(--b1);aspect-ratio:1200/630}}
@media(max-width:620px){body{font-size:16px}.wrap{padding:6px 16px 64px}table{display:block;overflow-x:auto}th,td{min-width:140px}.hero{border-radius:16px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}`;
const ORG={'@type':'Organization','@id':`${SITE}/#org`,name:'RoamWise',legalName:'Roamwise Technologies',url:`${SITE}/`,logo:`${SITE}/icons/icon-512.png`,email:'support@roamwise.co.in',address:{'@type':'PostalAddress',addressLocality:'Almora',addressRegion:'Uttarakhand',addressCountry:'IN'}};
const DEFAULT_IMAGE=`${SITE}/icons/icon-512.png`;
function imageFor(a){if(a.image)return abs(a.image);const p=path.join(ROOT,'assets/og',a.slug+'.jpg');return fs.existsSync(p)?`${SITE}/assets/og/${a.slug}.jpg`:null;}
function layout(m,inner){const t=m.seoTitle||m.title,img=m.image||DEFAULT_IMAGE,large=!!m.image;const extra=[
`<meta name="robots" content="index,follow,max-image-preview:large,max-snippet:-1">`,
m.keywords?`<meta name="keywords" content="${esc(m.keywords.join(', '))}">`:'',
m.author?`<meta name="author" content="${esc(m.author)}">`:'',
`<meta property="og:site_name" content="RoamWise"><meta property="og:locale" content="en_IN"><meta property="og:image" content="${img}">`,
large?`<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630"><meta property="og:image:alt" content="${esc(m.imageAlt||m.title)}">`:'',
m.published?`<meta property="article:published_time" content="${m.published}"><meta property="article:modified_time" content="${m.updated}">`:'',
`<meta name="twitter:card" content="${large?'summary_large_image':'summary'}"><meta name="twitter:title" content="${esc(t)}"><meta name="twitter:description" content="${esc(m.desc)}"><meta name="twitter:image" content="${img}">`].join('');
return `<!doctype html>\n<html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t)} | RoamWise</title><meta name="description" content="${esc(m.desc)}"><link rel="canonical" href="${m.canonical}"><link rel="alternate" hreflang="en-IN" href="${m.canonical}"><meta name="google-adsense-account" content="ca-pub-4943859484482348"><script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-4943859484482348" crossorigin="anonymous"></script>${m.ads?'<script src="/assets/ads/ad-slots.js?v=20261218" defer></script><script src="/assets/ads/rw-ads.js?v=20261218" defer></script>':''}<meta name="theme-color" content="#07090f"><meta property="og:type" content="${m.ogType||'article'}"><meta property="og:title" content="${esc(t)}"><meta property="og:description" content="${esc(m.desc)}"><meta property="og:url" content="${m.canonical}">${extra}<script type="application/ld+json">${JSON.stringify(m.ld).replace(/</g,'\\u003c')}</script><link rel="preload" href="/assets/fonts/outfit-latin-wght.woff2" as="font" type="font/woff2" crossorigin><style>${CSS}</style></head><body><div class="sky" aria-hidden="true"></div><header class="top"><div class="top-in"><a class="logo" href="/"><img src="/assets/img/roamwise-logo-176.webp" width="34" height="34" alt="">ROAMWISE</a><div class="links"><a href="/guides/"${m.active==='guides'?' aria-current="page"':''}>Guides</a><a href="/blog/"${m.active==='blog'?' aria-current="page"':''}>Planning notes</a><a href="/pricing.html">Pricing</a><a href="/editorial-policy.html">Editorial policy</a></div><a class="pill" href="/?utm_source=editorial&utm_medium=nav">Plan a trip →</a></div></header><div class="wrap${m.wide?' wide':''}">${inner}<footer><a href="/about.html">About</a><a href="/contact.html">Contact</a><a href="/pricing.html">Pricing</a><a href="/privacy.html">Privacy</a><a href="/editorial-policy.html">Editorial policy</a><a href="/llms.txt">llms.txt</a><span class="made">© 2026 RoamWise · Made in Almora, Uttarakhand · Published by Mohit Pandey, Founder</span></footer></div><script src="/features/i18n/auto-translate.js?v=20261201" defer></script><script src="/features/i18n/site-picker.js?v=20261201" defer></script></body></html>\n`;}
function related(a){const pool=articles.filter(x=>x!==a);const score=x=>(x.section===a.section?2:0)+x.tags.filter(t=>a.tags.includes(t)).length;return pool.map(x=>[score(x),x]).sort((p,q)=>q[0]-p[0]||p[1].slug.localeCompare(q[1].slug)).slice(0,3).map(p=>p[1]);}
const sectionName=s=>s==='guides'?'Travel guides':'Planning notes';
const accent=(t,a)=>a&&t.includes(a)?esc(t).replace(esc(a),`<em>${esc(a)}</em>`):esc(t);
const readMins=b=>Math.max(1,Math.round(words(b)/220));
const thumb=a=>a.photos&&a.photos.length?`<img src="${esc(a.photos[0].src)}" width="1200" height="630" alt="" loading="lazy" style="object-fit:cover;aspect-ratio:1200/630">`:fs.existsSync(path.join(ROOT,'assets/og',a.slug+'.jpg'))?`<img src="/assets/og/${esc(a.slug)}.jpg" width="1200" height="630" alt="" loading="lazy">`:'';
const cardHtml=(x,cls='')=>`<a class="card${cls}" href="/${x.section}/${x.slug}.html">${thumb(x)}<div class="in"><span class="tag">${esc(x.tags.slice(0,2).join(' · '))}</span><b>${esc(x.title)}</b><span>${esc(x.description)}</span></div></a>`;
const DREAM=`<a class="dream" href="/?utm_source=editorial&utm_medium=article"><img src="/assets/img/roamwise-logo-176.webp" width="64" height="64" alt=""><span class="t">Where do you <em>dream</em> of going?</span><span class="box"><span>a city that stays up late</span><span class="go">→</span></span><small>One line is enough. Ailon Tusk plans the rest, with real Indian road times.</small></a>`;
/* Photos (tools/editorial_photos.py): freely licensed Wikimedia Commons images with author + licence.
   photos[0] is the hero; the rest go after the 2nd, 4th and 6th section headings, each with a visible credit. */
const credit=p=>`Photo: <a href="${esc(p.source)}" rel="noopener noreferrer">${esc(p.author)}</a>, <a href="${esc(p.licenseUrl||p.source)}" rel="noopener noreferrer license">${esc(p.license)}</a>, via Wikimedia Commons`;
const figure=(p,first)=>`<figure class="photo${first?' lead':''}"><img src="${esc(p.src)}" width="${p.width||1600}" height="${p.height||1000}" alt="${esc(p.alt)}"${first?' fetchpriority="high"':' loading="lazy" decoding="async"'}><figcaption>${first?'':esc(p.alt)+'. '}${credit(p)}</figcaption></figure>`;
function withFigures(body,photos){const rest=(photos||[]).slice(1);if(!rest.length)return body;let n=0,k=0;return body.replace(/<h2\b/g,m=>{n++;if(n>=3&&n%2===1&&k<rest.length)return figure(rest[k++],false)+m;return m;})+rest.slice(k).map(p=>figure(p,false)).join('');}
/* Ads (assets/ads/rw-ads.js fills them; IDs live in assets/ads/ad-slots.js). Only article pages, only between
   sections: the first before the 4th section heading (well below the fold), a second before the 6th only when the
   article runs past 1,500 words. Never on hub pages, never next to a photo (photos sit before headings 3, 5, 7),
   the call to action, the FAQ or the sources. In-article (native) format only: no anchors, pop-ups or interstitials. */
const AD_CLIENT='ca-pub-4943859484482348';
const AD=`<ins class="adsbygoogle rw-ad" style="display:none;text-align:center" data-ad-client="${AD_CLIENT}" data-ad-layout="in-article" data-ad-format="fluid" data-rw-slot="inArticle"></ins>`;
const adPositions=w=>w>=1500?[4,6]:w>=600?[4]:[];
function withAds(body,w){const at=adPositions(w),total=(body.match(/<h2\b/g)||[]).length;let n=0;return body.replace(/<h2\b/g,m=>{n++;return at.includes(n)&&n<=total?AD+m:m;});}
function renderArticle(a){const dir=path.join(ROOT,a.section);fs.mkdirSync(dir,{recursive:true});const url=`${SITE}/${a.section}/${a.slug}.html`;const img=imageFor(a);const published=a.published||a.updated;
const src=a.sources.map(s=>`<li><a href="${esc(s.url)}" rel="noopener noreferrer">${esc(s.title)}</a><span class="supports">Used for: ${esc(s.supports)} Checked ${esc(s.checked)}.</span></li>`).join('');
const author=a.author?{'@type':'Person','@id':`${SITE}/about.html#${a.author.name.toLowerCase().replace(/\W+/g,'-')}`,name:a.author.name,jobTitle:a.author.role,url:abs(a.author.url||'/about.html'),worksFor:{'@id':`${SITE}/#org`}}:{'@type':'Organization',name:'RoamWise Editorial',url:`${SITE}/editorial-policy.html`};
const post={'@type':a.section==='blog'?'BlogPosting':'Article','@id':`${url}#article`,headline:a.title,description:a.description,datePublished:published,dateModified:a.updated,author:author['@id']?{'@id':author['@id']}:author,publisher:{'@id':`${SITE}/#org`},mainEntityOfPage:url,inLanguage:'en-IN',wordCount:words(a.body),articleSection:sectionName(a.section),keywords:(a.keywords||a.tags).join(', ')};
if(img)post.image=[{'@type':'ImageObject',url:img,width:1200,height:630},...(a.photos||[]).map(p=>({'@type':'ImageObject',url:abs(p.src),width:p.width,height:p.height,caption:p.alt,creditText:p.author,license:p.licenseUrl||p.source,acquireLicensePage:p.source}))];
const graph=[ORG,post,{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'RoamWise',item:`${SITE}/`},{'@type':'ListItem',position:2,name:sectionName(a.section),item:`${SITE}/${a.section}/`},{'@type':'ListItem',position:3,name:a.title,item:url}]}];
if(author['@id'])graph.push(author);
if(a.itemList)graph.push({'@type':'ItemList',name:a.title,numberOfItems:a.itemList.length,itemListElement:a.itemList.map((it,i)=>({'@type':'ListItem',position:i+1,name:it.name,url:`${url}#${it.anchor}`}))});
let faqHtml='';if(a.faqs&&a.faqs.length){graph.push({'@type':'FAQPage',mainEntity:a.faqs.map(f=>({'@type':'Question',name:f.q,acceptedAnswer:{'@type':'Answer',text:f.a}}))});faqHtml=`<section class="faq" id="faq"><h2>Frequently asked questions</h2>${a.faqs.map((f,i)=>`<details${i===0?' open':''}><summary>${esc(f.q)}</summary><p>${esc(f.a)}</p></details>`).join('')}</section>`;}
const byline=`<img src="/assets/img/roamwise-logo-176.webp" width="38" height="38" alt="">${a.author?`<span>By <a href="${esc(a.author.url||'/about.html')}" rel="author"><b>${esc(a.author.name)}</b></a>${a.author.role?`, ${esc(a.author.role)}`:''}</span>`:'<span>By <b>RoamWise Editorial</b></span>'}<span class="dot">•</span><span>${a.updated!==published?`Updated ${esc(a.updated)}`:`Published ${esc(published)}`}</span><span class="dot">•</span><span>${readMins(a.body)} min read</span><span class="dot">•</span><span>Facts checked ${esc(a.updated)}</span>`;
const hero=a.photos&&a.photos.length?figure(a.photos[0],true):img?`<img class="hero" src="/assets/og/${esc(a.slug)}.jpg" width="1200" height="630" alt="${esc(a.imageAlt||a.title)}" fetchpriority="high">`:'';
const rel=related(a).map(x=>cardHtml(x)).join('');
const inner=`<div class="crumb"><a href="/">RoamWise</a> / <a href="/${a.section}/">${sectionName(a.section)}</a> / ${esc(a.tags[0]||'Travel')}</div><article><span class="eyebrow">${esc((a.tags||[]).slice(0,2).join(' · '))}</span><h1>${accent(a.title,a.titleAccent)}</h1><p class="dek">${esc(a.description)}</p><div class="meta">${byline}</div>${hero}${withAds(withFigures(a.body,a.photos),words(a.body))}${faqHtml}${DREAM.replace('utm_medium=article','utm_medium=article&utm_campaign='+esc(a.slug))}<section class="sources"><h2>Sources and verification</h2><p>These links support the limited claims described below. Prices and example arithmetic in the article are illustrations unless explicitly labelled as a current quote. Recheck time-sensitive rules before paying.</p><ul>${src}</ul>${a.photos&&a.photos.length?`<h3>Photo credits</h3><ul>${a.photos.map(p=>`<li>${esc(p.alt)}: ${credit(p)} (${esc(p.file||'')})</li>`).join('')}</ul>`:''}<p><a href="/editorial-policy.html">How RoamWise researches and corrects articles</a></p></section><section><h2>Keep planning</h2><div class="cards">${rel}</div></section></article>`;
output(path.join(dir,a.slug+'.html'),layout({title:a.title,seoTitle:a.seoTitle,desc:a.description,canonical:url,ld:{'@context':'https://schema.org','@graph':graph},image:img,imageAlt:a.imageAlt,keywords:a.keywords,author:a.author&&a.author.name,published,updated:a.updated,active:a.section,ads:true},inner));}
function hub(section,title,desc){const items=articles.filter(a=>a.section===section).sort((p,q)=>(q.updated||'').localeCompare(p.updated||'')||p.slug.localeCompare(q.slug));const url=`${SITE}/${section}/`;const ld={'@context':'https://schema.org','@graph':[ORG,{'@type':section==='blog'?'Blog':'CollectionPage',name:title,description:desc,url,inLanguage:'en-IN',publisher:{'@id':`${SITE}/#org`},[section==='blog'?'blogPost':'hasPart']:items.map(a=>({'@type':a.section==='blog'?'BlogPosting':'Article',headline:a.title,url:`${SITE}/${section}/${a.slug}.html`,dateModified:a.updated}))},{'@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'RoamWise',item:`${SITE}/`},{'@type':'ListItem',position:2,name:title,item:url}]}]};const [first,...rest]=items;const inner=`<main><div class="hubhead"><img src="/assets/img/roamwise-logo-176.webp" width="72" height="72" alt=""><span class="eyebrow">RoamWise ${section==='guides'?'guides':'planning notes'}</span><h1>${esc(title)}</h1><p class="dek">${esc(desc)}</p></div><div class="note"><strong>How these are different:</strong> each article names its sources, labels illustrative calculations and records the date facts were checked. We publish only after manual review.</div>${first?cardHtml(first,' feature'):''}<div class="cards">${rest.map(x=>cardHtml(x)).join('')}</div>${DREAM}</main>`;fs.mkdirSync(path.join(ROOT,section),{recursive:true});output(path.join(ROOT,section,'index.html'),layout({title,desc,canonical:url,ld,ogType:'website',wide:true,active:section},inner));}
for(const a of articles) renderArticle(a);
hub('guides','Travel guides you can audit','Specific routes and budgeting decisions with primary sources, transparent examples and explicit limits.');
hub('blog','Travel planning notes','Methods for booking transport, comparing dates and protecting your budget without fake hacks or invented precision.');
if(CHECK&&changed.length){console.error(`Editorial HTML is stale: ${changed.join(', ')}`);process.exit(1)}
console.log(`${CHECK?'Checked':'Built'} ${articles.length} reviewed articles.`);
