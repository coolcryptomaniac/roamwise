// @ts-nocheck
/* ==================== COPILOT: SPRING FEST GUIDE ====================
   Fixed, no-AI answers and a taste-based planner for Spring Fest 2027, IIT Kharagpur (21-24 January 2027).
   Timetable and artists: js/data/spring-fest-schedule.js (refreshed from springfest.in, tentative).
   Fees, stay and travel facts: springfest.in/accommodation, read on 1 January 2027. The same facts sit in
   worker/data/tusk-facts.js for answers that do use the AI. Independent guide: never claims to be official,
   never invents an artist, an end time, a prize or a fare.
   rwFestAnswer(text, now) -> html or null. Classic-script globals, no modules. */
(function(root){
  var DAY=['Thursday','Friday','Saturday','Sunday'],SHORT=['Thu 21','Fri 22','Sat 23','Sun 24'],NIGHT=[null,'Anubhav Night','EDM Night','Pal Night'];
  var SITE='https://springfest.in/',KEY='rwFestPrefs';
  var VIBES={
    dance:{l:'💃 Dance',re:/\bdanc(e|ing|er)\b|shuffle|hip ?hop|choreo/i,g:['Dance'],n:/dance cypher/i},
    music:{l:'🎸 Live music',re:/\bmusic\b|\bbands?\b|\brock\b|sing(ing|er)?\b|guitar|acoustic|unplugged|classical/i,g:['Music'],x:/rap/i,n:/wildfire|lakeside|yuva band|classical night/i},
    rap:{l:'🎤 Rap',re:/\brap(per|ping)?\b|cypher|hip ?hop|desi ?hip/i,g:[],n:/\brap|rapmania/i},
    poetry:{l:'📝 Poetry & words',re:/poet|poem|shayar|kavi|writ(e|ing|er)|literar|debate|words\b/i,g:['Literary'],n:/poetry|kavi|debate/i},
    comedy:{l:'😂 Comedy',re:/comed|funny|humou?r|stand ?up|laugh|masti|\bfun\b/i,g:['Humor Fest'],n:/hilarity|banter|dumb/i},
    drama:{l:'🎭 Drama & film',re:/drama|theat|natak|nukkad|acting|film|cinema|movie/i,g:['Dramatics','Film Fest'],n:/nukkad finals|rangmanch finals/i},
    art:{l:'🎨 Art',re:/\barts?\b|paint|sketch|craft|rangoli|creative/i,g:['Fine Arts'],n:/workshop$|rangoli|coffee painting/i},
    fashion:{l:'🕶️ Fashion',re:/fashion|ramp|model|outfit|style/i,g:['Fashion'],n:/panache|navyata|mr and ms/i},
    gaming:{l:'🎮 Gaming',re:/gam(e|es|ing|er)\b|esport|bgmi|valorant|\bfifa\b/i,g:['Gaming','Game Fest'],n:/gaming/i},
    brain:{l:'🧠 Quiz & talks',re:/quiz|trivia|anime|otaku|talks?\b|lecture|workshop|learn|nerd/i,g:['Quiz','Workshops and Talks'],n:/otakon|biztech|workshop/i},
    food:{l:'🍜 Food',re:/\bfood|foodie|eat|chai|cook/i,g:['Culinary Arts'],n:/chef/i}
  };
  var PACE={easy:{l:'😴 Late riser',from:11,re:/late ris|sleep in|night owl|lazy|not a morning|wake up late|chill|relax/i},full:{l:'⚡ Do it all',from:7,re:/do it all|pack(ed)?\b|everything|early bird|maximum|non ?stop/i},mid:{l:'🙂 Balanced',from:9,re:/balanced/i}};
  var AFTER={
    none:{l:'🏠 Straight home'},
    beach:{l:'🌊 Beach',re:/beach|\bsea\b|digha|mandarmani|ocean/i,t:'Digha by the sea',b:['<b>Mon 25 Jan:</b> check out and head to Digha. Direct trains take about 3 hours but run only on some days, so check IRCTC first; a bus or shared cab is the backup.','Evening walk at Old Digha, seafood by the shore. <b>Tue 26 Jan:</b> sunrise, New Digha, then back to Kharagpur or Kolkata.']},
    heritage:{l:'🏰 Palace & forest',re:/palace|forest|jungle|jhargram|nature|heritage|quiet|peace/i,t:'Jhargram: palace and sal forest',b:['<b>Mon 25 Jan:</b> the easy one. Jhargram is 39 km away, about 40 minutes by train from Kharagpur.','See the Rajbari (palace) area and the forest roads. Works as a day trip, or stay the night and return on Tue 26 Jan.']},
    city:{l:'🌆 Kolkata',re:/kolkata|calcutta|\bcity\b|park street|cafe/i,t:'Kolkata on the way home',b:['<b>Mon 25 Jan:</b> train to Howrah, about 2 hours. Tram-and-ghat evening: Howrah Bridge, Prinsep Ghat, then dinner on Park Street.','<b>Tue 26 Jan:</b> College Street and Coffee House area, then your train or flight. Museums often shut on Mondays and on Republic Day, so check first.']},
    culture:{l:'🎶 Shantiniketan',re:/shantiniketan|santiniketan|bolpur|tagore|baul|culture/i,t:'Shantiniketan slow days',b:['<b>Mon 25 Jan:</b> train to Bolpur Shantiniketan, roughly 4.5 to 5 hours, and not every train runs daily.','<b>Tue 26 Jan:</b> Visva-Bharati area, local craft and Baul music country, then travel on. Check holiday closures before you go.']}
  };
  var ORDER=['dance','music','rap','comedy','poetry','drama','art','fashion','gaming','brain','food'];
  var FEST=/spring\s*fest|\bsf\s*(20)?27\b|(\biit\s*)?\b(kgp|kharagpur)\b.{0,40}\bfest\b|\bfest\b.{0,40}\b(kgp|kharagpur)\b/i;
  var OTHER=/\b(kshitij|saarang|mood ?indigo|oasis|rendezvous|techfest|antaragni|shaastra)\b/i;

  function data(){ return root.RW_SPRING_FEST||null; }
  function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];}); }
  function has(o,k){ return Object.prototype.hasOwnProperty.call(o,k); }
  function mins(t){ var p=t.split(':'); return p[0]*60+ +p[1]; }
  function clock(t){ var p=t.split(':'),h=+p[0]; return (h%12||12)+':'+p[1]+(h<12?' am':' pm'); }
  function ist(now){ return new Date((now||new Date()).getTime()+19800000); }
  function dayNow(now){ var d=ist(now); return Math.floor((Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),d.getUTCDate())-Date.UTC(2027,0,21))/86400000); }
  function link(u,l){ return '<a class="tact" target="_blank" rel="noopener" href="'+u+'">'+l+'</a>'; }
  function backstage(r){ return /sound check|lights practice/i.test(r[1]); }
  function foot(){ var d=data(); return '<div class="ff-foot">Independent RoamWise guide, not run by Spring Fest. Timetable from '+link(SITE+'schedule','springfest.in')+', read '+niceDate(d.checkedAt)+'. The organisers call it tentative, so check on the day.</div>'; }
  function niceDate(s){ var m=/^(\d{4})-(\d\d)-(\d\d)$/.exec(s||''); return m?(+m[3])+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][m[2]-1]+' '+m[1]:'recently'; }
  function artist(i){ var a=(data().artists||[])[i-1]; return a?esc(a):'artist not announced yet'; }

  /* ---- planner ---- */
  function defaults(){ return {v:['music','dance','comedy'],pace:'mid',from:1,after:'none'}; }
  function clean(p){
    var d=defaults(); p=p||{};
    var v=(Array.isArray(p.v)?p.v:[]).filter(function(k,i,a){return has(VIBES,k)&&a.indexOf(k)===i;});
    return {v:v.length?v:d.v,pace:has(PACE,p.pace)?p.pace:d.pace,from:[0,1,2,3].indexOf(p.from)>=0?p.from:d.from,after:has(AFTER,p.after)?p.after:d.after};
  }
  function saved(){ try{ return clean(JSON.parse(localStorage.getItem(KEY)||'null')); }catch(e){ return defaults(); } }
  function save(p){ try{ localStorage.setItem(KEY,JSON.stringify(p)); }catch(e){ /* preferences are optional */ } }
  function rwFestPrefs(t,base){
    var p=clean(base),v=ORDER.filter(function(k){return VIBES[k].re.test(t);}),m; if(v.length)p.v=v;
    ['easy','full','mid'].forEach(function(k){ if(PACE[k].re.test(t))p.pace=k; });
    ['beach','heritage','culture','city'].forEach(function(k){ var hit=AFTER[k].re.exec(t); if(hit&&(k!=='city'||!/from\s+(kolkata|calcutta)/i.test(t)))p.after=k; });
    if((m=/(?:arriv\w*|reach\w*|coming|land\w*|from|on)\s+(?:on\s+)?(thu|fri|sat|sun)/i.exec(t)))p.from=['thu','fri','sat','sun'].indexOf(m[1].toLowerCase());
    else if((m=/(?:arriv\w*|reach\w*|coming)\D{0,12}(2[1-4])\b/i.exec(t)))p.from=+m[1]-21;
    return p;
  }
  function score(r,v){
    var s=0; v.forEach(function(k){ var x=VIBES[k]; if(x.x&&x.x.test(r[1]))return; if(x.g.indexOf(r[2])>=0)s=Math.max(s,10); if(x.n&&x.n.test(r[1]))s=Math.max(s,14); });
    if(!s)return 0;
    if(/finals$/i.test(r[1])&&!/prefinals$/i.test(r[1]))s+=5; else if(/prelims$/i.test(r[1]))s-=2;
    return s;
  }
  function tagOf(r,v){ return v.filter(function(k){return score(r,[k])>0;})[0]||''; }
  /* Pick a day: best matches first, at least 90 minutes between starts (end times are not published),
     spread over the chosen tastes, always leaving 5 pm onward free on star nights. */
  function rwFestDay(i,p){
    var from=PACE[p.pace].from*60,max=p.pace==='full'?6:p.pace==='easy'?3:4,used={},names={},out=[];
    var pool=data().days[i].filter(function(r){ var m=mins(r[0]); return !backstage(r)&&r[2]!=='Pronites'&&m>=from&&(i===0?true:m<=1050); });
    while(out.length<max){
      var best=null,bs=0;
      pool.forEach(function(r){
        if(names[r[1]]||out.some(function(o){return Math.abs(mins(o[0])-mins(r[0]))<90;}))return;
        var s=score(r,p.v); if(s<=0)return; s-=6*(used[tagOf(r,p.v)]||0); if(s>bs){bs=s;best=r;}
      });
      if(!best)break; out.push(best); names[best[1]]=1; var tg=tagOf(best,p.v); used[tg]=(used[tg]||0)+1;
    }
    /* A thin day gets up to two sessions outside the chosen tastes, shown as "worth a look". */
    if(i>0)[/^(?!.*prefinals).*finals$|perpz|yuva band|hilarity|banter|centrifuge|cypher/i,/^(?!.*(prelims|prefinals|lecture)).*$/i].forEach(function(re){ pool.forEach(function(r){
      if(out.length<2&&re.test(r[1])&&!names[r[1]]&&!out.some(function(o){return Math.abs(mins(o[0])-mins(r[0]))<90;})){out.push(r);names[r[1]]=1;}
    }); });
    return out.sort(function(a,b){return mins(a[0])-mins(b[0]);});
  }
  function clash(i,r,p,picked){
    var c=data().days[i].filter(function(o){ return !backstage(o)&&o[2]!=='Pronites'&&o[1]!==r[1]&&Math.abs(mins(o[0])-mins(r[0]))<=30&&score(o,p.v)>0&&picked.indexOf(o)<0; });
    c.sort(function(a,b){return score(b,p.v)-score(a,p.v);}); return c[0]||null;
  }
  function row(t,name,sub,cls){ return '<li'+(cls?' class="'+cls+'"':'')+'><time>'+t+'</time><div><b>'+name+'</b>'+(sub?'<span>'+sub+'</span>':'')+'</div></li>'; }
  function dayHtml(i,p){
    var picks=rwFestDay(i,p),h='',lunch=false;
    if(i===p.from)h+=row(i===0?'By 5 pm':'By '+(p.pace==='easy'?'10 am':'8 am'),'Reach and register','Free fest bus from Kharagpur station to campus. Report near the CSE department and Main Building. The desk shuts from 6 pm to 11 pm.','ff-do');
    picks.forEach(function(r){
      if(!lunch&&i>0&&mins(r[0])>=750){lunch=true;h+=row('Lunch','Eat before the queue does','Hall canteens and campus stalls. Meals are not part of the registration fee.','ff-do');}
      var c=clash(i,r,p,picks); h+=row(clock(r[0]),esc(r[1]),esc(r[3])+(score(r,p.v)>0?'':' · worth a look')+(c?' · or '+esc(c[1])+', '+clock(c[0])+', '+esc(c[3]):''));
    });
    if(i===0){ if(!picks.some(function(r){return r[1]==='Classical Night';}))h+=row('6:00 pm','Classical Night','Netaji Auditorium'); }
    else{
      h+=row('6:15 pm','Charge, layer up, regroup','January nights get cold in an open ground. Fix a meeting spot before the network gives up.','ff-do');
      h+=row('7:00 pm',NIGHT[i],'Pronites Ground · '+artist(i),'ff-star');
      if(p.v.indexOf('gaming')>=0||p.pace==='full')h+=row('10:30 pm','Gaming Fest, late session','Gaming Arena (LLR Court)');
    }
    return '<ol class="ff-list">'+h+'</ol>';
  }
  function chip(k,id,l,on){ return '<button type="button" class="ff-chip'+(on?' on':'')+'" aria-pressed="'+!!on+'" onclick="rwFestSet(this,\''+k+'\',\''+id+'\')">'+l+'</button>'; }
  function chips(k,obj,ids,sel){ return '<div class="ff-chips">'+ids.map(function(id){ return chip(k,id,k==='from'?SHORT[id]:obj[id].l,Array.isArray(sel)?sel.indexOf(id)>=0:sel===id); }).join('')+'</div>'; }
  function title(p){ return p.v.slice(0,3).map(function(k){return VIBES[k].l.replace(/^\S+\s/,'');}).join(' + ')+(p.v.length>3?' + more':''); }
  function planText(p){
    var o=['My Spring Fest plan ('+title(p)+')'];
    for(var i=p.from;i<4;i++){ o.push('','*'+DAY[i]+' '+(21+i)+' Jan*'); rwFestDay(i,p).forEach(function(r){o.push(clock(r[0])+' '+r[1]+' - '+r[3]);}); if(i)o.push('7:00 pm '+NIGHT[i]+' - Pronites Ground'); }
    if(p.after!=='none')o.push('','After: '+AFTER[p.after].t);
    o.push('','Times are tentative. Make your own: https://roamwise.co.in/fest/'); return o.join('\n');
  }
  function body(p,day){
    var tabs='',i; for(i=p.from;i<4;i++)tabs+='<button type="button" role="tab" class="ff-tab'+(i===day?' on':'')+'" aria-selected="'+(i===day)+'" onclick="rwFestTab(this,'+i+')">'+SHORT[i]+'</button>';
    var a=AFTER[p.after];
    return '<div class="ff-head"><small>Spring Fest 2027 · 21 to 24 January</small><b>'+esc(title(p))+'</b></div>'
      +'<p class="ff-q">What are you there for?</p>'+chips('v',VIBES,ORDER,p.v)
      +'<p class="ff-q">Pace</p>'+chips('pace',PACE,['easy','mid','full'],p.pace)
      +'<p class="ff-q">Arriving</p>'+chips('from',SHORT,[0,1,2,3],p.from)
      +'<div class="ff-tabs" role="tablist">'+tabs+'</div>'+dayHtml(day,p)
      +'<p class="ff-q">After the fest</p>'+chips('after',AFTER,['none','beach','heritage','city','culture'],p.after)
      +(a.b?'<div class="ff-after"><b>'+a.t+'</b><p>'+a.b.join('</p><p>')+'</p><span>Tue 26 Jan is Republic Day, so trains and stays fill early. Hostel rooms must be empty by the end of Mon 25 Jan.</span></div>':'')
      +'<div class="ff-acts"><a class="tact ff-wa" target="_blank" rel="noopener" href="https://wa.me/?text='+encodeURIComponent(planText(p))+'">Send to squad on WhatsApp</a>'+link(SITE+'events','Register for events')+'</div>'+foot();
  }
  function planner(p,day){ p=clean(p); css(); if(!(day>=p.from&&day<4))day=Math.max(1,p.from); return '<div class="ff" data-p="'+esc(JSON.stringify(p))+'" data-d="'+day+'">'+body(p,day)+'</div>'; }
  function redraw(el,p,day,focus){
    var box=el.closest('.ff'); if(!box)return; if(!(day>=p.from&&day<4))day=Math.max(1,p.from);
    box.setAttribute('data-p',JSON.stringify(p)); box.setAttribute('data-d',day); box.innerHTML=body(p,day);
    var same=[].filter.call(box.querySelectorAll('button'),function(b){return b.textContent===focus;})[0]; if(same)same.focus({preventScroll:true});
  }
  function state(el){ try{ return clean(JSON.parse(el.closest('.ff').getAttribute('data-p'))); }catch(e){ return defaults(); } }
  root.rwFestSet=function(el,k,id){
    var p=state(el),d=+el.closest('.ff').getAttribute('data-d');
    if(k==='v'){ var at=p.v.indexOf(id); if(at<0)p.v.push(id); else if(p.v.length>1)p.v.splice(at,1); } else if(k==='from')p.from=+id; else p[k]=id;
    p=clean(p); save(p); redraw(el,p,k==='from'?Math.max(1,p.from):d,el.textContent);
  };
  root.rwFestTab=function(el,i){ redraw(el,state(el),i,el.textContent); };

  /* ---- short answers ---- */
  function card(h){ css(); return '<div class="ff">'+h+foot()+'</div>'; }
  function list(a){ return '<ul class="ff-ul"><li>'+a.join('</li><li>')+'</li></ul>'; }
  var STAY=link(SITE+'accommodation','Official stay page');
  function fee(){ return card('<b>₹2,449 per person</b>'+list(['Includes 3 star night passes, shared accommodation and the SF Kit, from 8 am on 21 January to 25 January.','Meals are extra. Buy them at hall canteens and stalls.','Cancel by 15 January 2027 for a 75% refund, paid within 10 working days after the fest. Nothing back after that.','Pay only on the official site. RoamWise does not sell fest passes.'])+'<div class="ff-acts">'+STAY+'</div>'); }
  function stay(){ return card('<b>Your stay on campus</b>'+list(['Shared hostel rooms come with the ₹2,449 registration. Men and women stay in separate hostels.','Check in between 6 am and 10 pm, but the desk is shut from 6 pm to 11 pm on fest nights. <b>Reach before 6 pm.</b>','Late anyway? The organisers say you may wait at the Old Badminton Court, Gymkhana.','You may have to share a mattress. Blankets need a ₹100 refundable deposit each.','Carry your college ID. No smoking, alcohol or drugs in hostels.','Rooms must be empty by the end of 25 January. Overstaying can cost ₹500 per person.'])+'<div class="ff-acts">'+STAY+'</div>'); }
  function reach(t){
    var m=/\bfrom\s+([a-z][a-z ]{2,24}?)(?=\s+(?:to|for|on|by|and|in)\b|[,.?!]|$)/i.exec(t||''),o=m?m[1].trim():'',local=/^(kolkata|calcutta|howrah)$/i.test(o);
    return card('<b>Getting to IIT Kharagpur'+(o?' from '+esc(o.replace(/\b[a-z]/g,function(c){return c.toUpperCase();})):'')+'</b>'+list([
      local?'Take a local or express train from Howrah to Kharagpur (KGP), about 2 hours. By car it is about 3 hours.':'Look for a direct train to Kharagpur Junction (KGP) or Hijli (HIJ) first. Otherwise reach Howrah and take a local or express train, about 2 hours.',
      'Flying? Kolkata (CCU) is the nearest airport, 120 to 140 km away. Cab to Howrah, then train, is the cheaper way.',
      'Spring Fest runs <b>free buses</b> from Kharagpur station to campus, about 5 km. Hijli station is roughly a 5-minute walk from the institute.',
      'Driving? There are parking areas near the hostels for participants.',
      'Go first to the registration desk near the CSE department and Main Building, before 6 pm.'])+'<p>Check seats and timings on IRCTC. I don\'t quote live fares.</p><div class="ff-acts">'+link('https://www.irctc.co.in/','IRCTC')+STAY+'</div>');
  }
  function artists(){ return card('<b>Star nights, 7 pm at the Pronites Ground</b>'+list([1,2,3].map(function(i){return '<b>'+DAY[i]+' '+(21+i)+' Jan:</b> '+NIGHT[i]+', '+artist(i);}))+'<p>Three star night passes come with registration.'+((data().artists||[]).some(function(a){return !a;})?' I won\'t guess names. The organisers say artists will be announced on their Instagram and Facebook.':'')+'</p><div class="ff-acts">'+link(SITE+'artist','Official artist page')+'</div>'); }
  function timetable(i,from){
    var rows=data().days[i].filter(function(r){return !backstage(r)&&(!from||mins(r[0])>=from);});
    return card('<b>'+DAY[i]+' '+(21+i)+' January'+(from?', coming up':'')+'</b>'+(rows.length?'<ol class="ff-list">'+rows.map(function(r){return row(clock(r[0]),esc(r[1]),esc(r[3])+(r[2]==='Pronites'?' · '+artist(i):''),r[2]==='Pronites'?'ff-star':'');}).join('')+'</ol>':'<p>Nothing more is listed for today.</p>'));
  }
  function norm(s){ return String(s).toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); }
  function stem(n){ return norm(n).replace(/ (prelims|prefinals|finals|solo|team|groups)$/,''); }
  function findEvent(t){
    var q=' '+norm(t)+' ',best='',generic={workshop:1,'guest lecture':1,'sound check':1};
    data().days.forEach(function(d){d.forEach(function(r){ var s=stem(r[1]); if(!generic[s]&&s.length>4&&q.indexOf(' '+s+' ')>=0&&s.length>best.length)best=s; });});
    if(!best)return null; var hits=[];
    data().days.forEach(function(d,i){d.forEach(function(r){ if(stem(r[1])===best)hits.push('<b>'+SHORT[i]+' Jan, '+clock(r[0])+'</b> · '+esc(r[1])+' · '+esc(r[3])); });});
    return card('<b>When and where</b>'+list(hits)+'<div class="ff-acts">'+link(SITE+'events','Official event page')+'</div>');
  }

  var askedAt=0;
  root.rwFestAnswer=function(text,now){
    var t=String(text||''),n=now||new Date(); if(!data()||!t||t.length>600)return null;
    var about=FEST.test(t)&&!OTHER.test(t),recent=askedAt&&n.getTime()-askedAt<900000,ev;
    if(!about){
      if(!recent||t.length>120||OTHER.test(t))return null;
      if((ev=findEvent(t)))return ev;
      if(!/\b(pro ?nites?|star ?ni(te|ght)s?|(my|the|this) fest|fest)\b/i.test(t))return null;
    }
    askedAt=n.getTime(); var dn=dayNow(n);
    if(dn>4)return card('<b>Spring Fest 2027 is over.</b><p>It ran from 21 to 24 January. See the official site for the next edition.</p>');
    if(/\b(t-?shirts?|tees?|merch\w*|hoodies?|mugs?|kits?|caps?)\b/i.test(t)&&!/sf kit/i.test(t))return card('<b>Fest tees, hoodies, mugs and kits</b><p>RoamWise makes its own fest designs, with group prices from 5 pieces. These are not official Spring Fest merch.</p><div class="ff-acts">'+link('/campus/','Open the campus shop')+'</div>');
    if(/\b(plan|itinerary|schedule for me|recommend|suggest|what should i|taste|vibe|i (really )?(like|love|enjoy)|i'?m into|arriving)\b/i.test(t)){ var p=rwFestPrefs(t,saved()); save(p); return planner(p,dn>=0&&dn<4?dn:undefined); }
    if(/refund|cancel|\bfees?\b|price|cost|ticket|\bpass(es)?\b|how much|registration charge|paisa|kitna/i.test(t))return fee();
    if(/artist|line ?up|who.{0,12}(perform|play|coming)|pro ?nites?|star ?ni(te|ght)s?|headlin/i.test(t))return artists();
    if(/how.{0,12}(reach|get|go)\b|reach|train|flight|airport|station|\bbus\b|travel|route|kaise|park(ing)?\b|\bcar\b|drive/i.test(t))return reach(t);
    if(/stay|hostel|accommodat|room|sleep|check ?-?in|blanket|rules?\b|\bid\b/i.test(t))return stay();
    if((ev=findEvent(t)))return ev;
    if(/\b(now|today|right now|next)\b/i.test(t)&&dn>=0&&dn<4){ var d=ist(n); return timetable(dn,/today/i.test(t)?0:d.getUTCHours()*60+d.getUTCMinutes()-30); }
    var m=/\b(thu|fri|sat|sun)(?:rs|urs)?(?:day|urday)?\b/i.exec(t)||/\b(2[1-4])(?:st|nd|rd|th)?\b/i.exec(t.replace(/2027/g,''));
    if(m){ var x=m[1].toLowerCase(),i=/\d/.test(x)?+x-21:['thu','fri','sat','sun'].indexOf(x); if(i>=0)return timetable(i); }
    if(/\b(when|dates?|where|kab|what is)\b/i.test(t))return card('<b>21 to 24 January 2027, IIT Kharagpur</b><p>Spring Fest is the institute\'s yearly social and cultural festival, now in its 68th edition. Students from colleges across India can take part.</p><p>Ask me to <b>plan my Spring Fest</b>, or ask about fees, stay, travel or any event.</p>');
    var q=rwFestPrefs(t,saved()); save(q); return planner(q,dn>=0&&dn<4?dn:undefined);
  };
  /* /fest/ page: the planner plus a small question box, inside el. */
  root.rwFestMount=function(el){
    if(!el||!data())return; var dn=dayNow(); if(dn>3){el.innerHTML=root.rwFestAnswer('spring fest')||'';return;}
    el.innerHTML=planner(saved(),dn>=0?dn:undefined)+'<form class="ff-ask"><label for="ff-q">Ask about the fest</label><div><input id="ff-q" maxlength="200" autocomplete="off" placeholder="When is Rapmania?"><button class="btn gold">Ask</button></div></form><div class="ff-chips ff-quick">'+['Fees and refund','Stay rules','How to reach','Star night artists'].map(function(q){return '<button type="button" class="ff-chip" data-q="'+q+'">'+q+'</button>';}).join('')+'</div><div class="ff-out" role="status"></div>';
    var out=el.querySelector('.ff-out'),inp=el.querySelector('#ff-q');
    function go(q){
      q=String(q||'').trim(); if(!q)return; var h=root.rwFestAnswer('Spring Fest '+q);
      if(h&&h.indexOf('data-p=')<0){ out.innerHTML=h; return; }
      if(ORDER.some(function(k){return VIBES[k].re.test(q);})){ var p=rwFestPrefs(q,saved()); save(p); el.querySelector('.ff').outerHTML=planner(p); out.innerHTML='<p>Done. Your plan above now follows that.</p>'; return; }
      out.innerHTML='<p>I don\'t have a checked answer for that here. '+link('/?ask='+encodeURIComponent('Spring Fest: '+q),'Ask the full Ailon Tusk')+'</p>';
    }
    el.querySelector('form').addEventListener('submit',function(e){e.preventDefault();go(inp.value);});
    el.querySelector('.ff-quick').addEventListener('click',function(e){var b=e.target.closest('[data-q]');if(b)go(b.getAttribute('data-q'));});
  };
  root.rwFestDay=rwFestDay; root.rwFestPrefs=rwFestPrefs;

  function css(){
    if(typeof document==='undefined'||!document.head||document.getElementById('rwFestCss'))return;
    var s=document.createElement('style'); s.id='rwFestCss';
    s.textContent='.ff,.ff-quick{--ffg:var(--gold2,#E8BA6C)}.festpage .ff,.festpage .ff-quick{--ffg:var(--gold)}.ff{color:var(--t1);font-size:15px;line-height:1.5;max-width:560px}.ff p{margin:8px 0}.ff-head small,.ff-foot,.ff-list span,.ff-after span{color:var(--t2)}.ff-head small{display:block;font-size:13px}.ff-head b{font-size:21px;line-height:1.25;color:var(--ffg)}'
      +'.ff .ff-q{margin:14px 0 6px;font-weight:700}.ff-chips{display:flex;flex-wrap:wrap;gap:6px}.ff-chip,.ff-tab{font:inherit;font-size:14px;min-height:44px;padding:8px 12px;border-radius:12px;border:1px solid var(--b2,var(--line));background:var(--bg3);color:var(--t1);cursor:pointer}.ff-chip.on{border-color:var(--ffg);box-shadow:inset 0 0 0 1px var(--ffg);font-weight:700}'
      +'.ff-tabs{display:grid;grid-auto-flow:column;grid-auto-columns:1fr;gap:4px;margin:18px 0 10px}.ff-tab{padding:8px 2px;border-radius:10px}.ff-tab.on{background:var(--ffg);color:#0B1020;font-weight:800}.ff-chip:focus-visible,.ff-tab:focus-visible{outline:2px solid var(--ffg);outline-offset:2px}'
      +'.ff-list{list-style:none;margin:8px 0;padding:0}.ff-list li{display:grid;grid-template-columns:76px 1fr;gap:10px;padding:10px 0;border-top:1px solid var(--b2,var(--line))}.ff-list li:first-child{border-top:0}.ff-list time{font-variant-numeric:tabular-nums;font-size:14px;color:var(--t2);padding-top:1px}.ff-list b,.ff-list span{display:block}.ff-list span{font-size:14px}.ff-do b{font-weight:500}.ff-star b{color:var(--ffg);font-size:18px}'
      +'.ff-ul{margin:8px 0;padding-left:18px}.ff-ul li{margin:6px 0}.ff-after{margin-top:10px;padding:12px 14px;border-radius:14px;background:var(--bg3)}.ff-after span{font-size:14px}.ff-acts{display:flex;flex-wrap:wrap;gap:8px;margin:16px 0 10px}.ff .tact{text-decoration:none}.ff-foot{font-size:13px;margin-top:10px}.ff-foot .tact{all:unset;color:inherit;text-decoration:underline;cursor:pointer}'
      +'.festpage .ff-acts .tact{display:inline-block;min-height:44px;padding:9px 15px;border:1px solid var(--line);border-radius:12px;color:var(--t1);font-weight:700}'
      +'.ff-acts .tact.ff-wa,.festpage .ff-acts .tact.ff-wa{background:var(--ffg);color:#0B1020;border-color:transparent;font-weight:800}.ff-ask{margin:22px 0 10px;max-width:560px}.ff-ask label{display:block;font-weight:700;margin-bottom:6px}.ff-ask div{display:flex;gap:8px}.ff-ask input{flex:1;min-width:0;font:inherit;font-size:16px;padding:11px 14px;border-radius:12px;border:1px solid var(--line);background:var(--bg3);color:var(--t1)}.ff-out{margin-top:14px;max-width:560px}';
    document.head.appendChild(s);
  }
})(typeof window!=='undefined'?window:globalThis);
