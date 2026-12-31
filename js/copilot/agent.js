// @ts-nocheck
/* ============================================================================
   AILON TUSK AGENT — a real ReAct tool-calling loop (rw-v52)
   ============================================================================
   Until now Tusk could only TALK about RoamWise's features. This makes it
   OPERATE them: the model is given a JSON tool schema of real app functions,
   picks one, we execute it against live app state, feed the result back, and
   loop until the objective is met or we hit the step ceiling.

   Design notes (the parts that actually matter in an agent):
     - BOUNDED: hard max-step ceiling, so a confused model can't spin forever.
     - OBSERVABLE: every thought/action/observation is recorded in a trace the
       user (and you, in a demo) can actually read.
     - RECOVERABLE: a tool that throws returns {ok:false,error} INTO the model's
       context rather than crashing, so it can self-correct and try another path.
     - HONEST: tools only expose things the app can genuinely do. No tool
       pretends to book, pay, or fetch data we don't have.
   ========================================================================== */

var RW_AGENT_TOOLS = [
  {type:'function',function:{name:'trip_desk',description:'Read the traveller device trip summary, free dates, budget, pending inquiries and shortlist, or open the editable trip desk. This does not confirm reservations or buy anything.',parameters:{type:'object',properties:{open:{type:'boolean'}}}}},
  { type:'function', function:{ name:'search_stays',
    description:'Find RoamWise stay listings in a city, including shown price where available and whether instant payment is actually enabled. Never imply live availability unless the returned room says paymentReady:true.',
    parameters:{ type:'object', properties:{ zone:{type:'string', description:'City, e.g. "Manali"'}, maxPrice:{type:'number'} }, required:['zone'] } } },
  { type:'function', function:{ name:'find_partners',
    description:'Find verified RoamWise partner stays and adventure operators in a place, ranked by how much we can vouch for them.',
    parameters:{ type:'object', properties:{ zone:{type:'string'}, cat:{type:'string', enum:['stay','adventure']} }, required:['zone'] } } },
  { type:'function', function:{ name:'open_booking',
    description:'Open the booking screen for a specific room so the traveller can book it. Use after search_stays when they choose one.',
    parameters:{ type:'object', properties:{ roomId:{type:'string'} }, required:['roomId'] } } },
  { type:'function', function:{ name:'quote_stay',
    description:'Price a stay for a solo traveller or a group: nights, rooms, total, advance, cancellation and each person\u2019s share. Only works for rooms with a listed price (search_stays). Never quote a price for a property that has none.',
    parameters:{ type:'object', properties:{ roomId:{type:'string'}, nights:{type:'number'}, rooms:{type:'number'}, people:{type:'number', description:'How many people split the cost'} }, required:['roomId','nights'] } } },
  { type:'function', function:{ name:'enquire_stay',
    description:'For a verified partner that books by WhatsApp (from find_partners): open a WhatsApp enquiry with the dates, group size and budget filled in, carrying a RoamWise booking code. Ask the traveller for dates and group size first. This does not book or pay.',
    parameters:{ type:'object', properties:{ partnerId:{type:'string'}, checkIn:{type:'string', description:'YYYY-MM-DD'}, nights:{type:'number'}, guests:{type:'number'}, rooms:{type:'number'}, budget:{type:'number'}, note:{type:'string'} }, required:['partnerId','checkIn','guests'] } } },
  {type:'function',function:{name:'prepare_roamwise_checkout',description:'Propose a specific RoamWise shop product, stay or package using its actual catalogue ID. Does not open a payment or set a price. The traveller must tap Review and approve the server quote.',parameters:{type:'object',properties:{kind:{type:'string',enum:['shop','stay','package']},id:{type:'string'}},required:['kind','id']}}},
  { type:'function', function:{ name:'open_roamwise_checkout',
    description:'Open the official RoamWise category checkout or offer page for the traveller. Never submit payment, set a price, claim availability, or book automatically. The traveller must approve payment on the official checkout.',
    parameters:{type:'object',properties:{category:{type:'string',enum:['shop','stays','packages','treks','pro','music']}},required:['category']} } },
  { type:'function', function:{ name:'my_bookings',
    description:'Look up the travellers own bookings and their status.',
    parameters:{ type:'object', properties:{} } } },
  { type:'function', function:{ name:'share_to_whatsapp',
    description:'Share a booking, itinerary, split-up or any text to WhatsApp. Use whenever the traveller wants to send something to friends or to a property.',
    parameters:{ type:'object', properties:{ text:{type:'string'}, kind:{type:'string', enum:['booking','plan','money','other']} }, required:['text'] } } },
  { type:'function', function:{ name:'travel_compatibility',
    description:'Explain or run the travel compatibility engine, which matches people on the six behaviours groups argue about rather than on age.',
    parameters:{ type:'object', properties:{} } } },
  { type:'function', function:{ name:'open_feature',
    description:'Open any RoamWise screen by name. Use when the traveller asks for something the app already does.',
    parameters:{ type:'object', properties:{ feature:{type:'string', enum:['stays','partners','experiences','green','booking','sos','events','compat','listing','money','nearme','beacon','arrival'] } }, required:['feature'] } } },
  { type:'function', function:{ name:'emergency_help',
    description:'Bring up the stranded-traveller page. Use immediately if someone says they are stuck, unsafe, missed the last bus, or in trouble.',
    parameters:{ type:'object', properties:{} } } },

  { type:'function', function:{ name:'set_destination',
    description:'Set the active trip destination in the app.',
    parameters:{ type:'object', properties:{ place:{type:'string', description:'City or region, e.g. "Rishikesh"'} }, required:['place'] } } },
  { type:'function', function:{ name:'road_time',
    description:'Real road time and road distance by car between two places in India, from Mappls live routing. Use this first whenever both places are known, and say "(road time: © MAPPLS)" when you quote it. If it fails, use estimate_travel_time.',
    parameters:{ type:'object', properties:{ from:{type:'string', description:'Start city or town, e.g. "Delhi"'}, to:{type:'string', description:'Destination, e.g. "Kausani"'} }, required:['from','to'] } } },
  { type:'function', function:{ name:'estimate_travel_time',
    description:'Honest India road travel time for a distance, accounting for terrain (Himalayan roads are ~3x slower than plains). Use when road_time is unavailable, before claiming any journey duration.',
    parameters:{ type:'object', properties:{ km:{type:'number'}, place:{type:'string'} }, required:['km','place'] } } },
  { type:'function', function:{ name:'check_cycle_safety',
    description:'Check whether Cycle Mode is safe at a place in a given month (blocks Himalayan terrain, peak monsoon, desert summer).',
    parameters:{ type:'object', properties:{ place:{type:'string'}, month:{type:'number', description:'1-12'} }, required:['place'] } } },
  { type:'function', function:{ name:'calculate_budget',
    description:'Split a trip budget into stay/food/transport/activities for a number of days and style.',
    parameters:{ type:'object', properties:{ total:{type:'number'}, days:{type:'number'}, style:{type:'string', enum:['backpacker','mid','comfort']} }, required:['total','days'] } } },
  { type:'function', function:{ name:'settle_group_money',
    description:'Run the settle engine over the current trip group and return who owes whom.',
    parameters:{ type:'object', properties:{}, } } },
  { type:'function', function:{ name:'find_nearby',
    description:'Find food, sights and things to do near a place.',
    parameters:{ type:'object', properties:{ place:{type:'string'} }, required:['place'] } } },
  { type:'function', function:{ name:'show_map',
    description:'Open the day-by-day trip map for a destination.',
    parameters:{ type:'object', properties:{ place:{type:'string'} }, required:['place'] } } },
  { type:'function', function:{ name:'parse_ticket',
    description:'Extract PNR, train, stations, date and status from a pasted booking SMS.',
    parameters:{ type:'object', properties:{ text:{type:'string'} }, required:['text'] } } },
  { type:'function', function:{ name:'destination_facts',
    description:'Look up RoamWise’s own curated facts for a destination — best months to visit, typical daily cost in INR, signature food, hidden gems, and ground-truth local advice a local would know. Call this BEFORE answering any factual question about a SPECIFIC place (best time to go, what to eat, hidden spots, rough daily budget) instead of relying on your own memory, so you never invent a fact RoamWise already has curated and verified.',
    parameters:{ type:'object', properties:{ place:{type:'string', description:'City or destination name, e.g. "Goa"'} }, required:['place'] } } },
  { type:'function', function:{ name:'finish',
    description:'Call when the objective is complete. Provide the final answer for the user.',
    parameters:{ type:'object', properties:{ answer:{type:'string'} }, required:['answer'] } } }
];

/* --- the tool belt: real functions, each returns a plain JSON-able result --- */
var RW_AGENT_IMPL = {
  set_destination: function(a){
    if(!a.place) return {ok:false, error:'place is required'};
    try{ var d=el('destInput'); if(d) d.value=a.place; }catch(e){ /* best-effort, ignore */ }
    window._agentDest=a.place;
    return {ok:true, destination:a.place, terrain:rwTerrainOf(a.place), ground_truth:rwGroundTruth(a.place)||'normal roads'};
  },
  road_time: function(a){
    if(!a.from || !a.to) return {ok:false, error:'from and to are required'};
    if(typeof rwRoadTimeLive!=='function') return {ok:false, error:'road times unavailable; use estimate_travel_time'};
    return rwRoadTimeLive(a.from, a.to).then(function(r){
      return r.ok ? {ok:true, from:r.from, to:r.to, duration:r.text, road_km:r.km, source:'Mappls live routing', attribution:'Road time: © MAPPLS (mappls.world)', caution:'Hill roads can close for snow or landslides.'}
                  : {ok:false, error:r.message||'road time unavailable; use estimate_travel_time'};
    });
  },
  estimate_travel_time: function(a){
    if(typeof a.km!=='number' || a.km<=0) return {ok:false, error:'km must be a positive number'};
    var r=rwRoadTime(a.km, a.place||'');
    return {ok:true, km:a.km, duration:r.label, terrain:r.terrain, caution:r.note};
  },
  check_cycle_safety: function(a){
    if(!a.place) return {ok:false, error:'place is required'};
    var m=(typeof a.month==='number')? a.month-1 : undefined;
    var c=rwCycleSafety(a.place, m);
    return {ok:true, safe:c.ok, terrain:c.terrain,
      warnings:c.warnings.map(function(w){ return (w.lvl==='stop'?'BLOCK: ':'WARN: ')+w.t+' \u2014 '+w.d; })};
  },
  calculate_budget: function(a){
    var total=+a.total, days=+a.days;
    if(!total||!days) return {ok:false, error:'total and days are required'};
    var style=a.style||'mid';
    var w={backpacker:{stay:.30,food:.25,transport:.30,acts:.15},
           mid:{stay:.38,food:.25,transport:.22,acts:.15},
           comfort:{stay:.45,food:.24,transport:.18,acts:.13}}[style]||{stay:.38,food:.25,transport:.22,acts:.15};
    var r=function(x){ return Math.round(total*x); };
    return {ok:true, currency:'INR', per_day:Math.round(total/days), style:style,
      breakdown:{stay:r(w.stay), food:r(w.food), transport:r(w.transport), activities:r(w.acts)}};
  },
  settle_group_money: function(){
    try{
      var k=(typeof chatKittyState==='function')? chatKittyState() : null;
      if(!k) return {ok:false, error:'no active trip group \u2014 the user needs to open a trip chat first'};
      if(!k.tx.length) return {ok:true, settled:true, message:'All square \u2014 nobody owes anybody.', total:k.total};
      return {ok:true, settled:false, total:k.total, per_head:k.perHead,
        transfers:k.tx.map(function(t){ return {from:(k.names[t.from]||'someone'), to:(k.names[t.to]||'someone'), amount:t.amount}; })};
    }catch(e){ return {ok:false, error:'could not read the group kitty'}; }
  },
  find_nearby: function(a){
    if(!a.place) return {ok:false, error:'place is required'};
    try{ openNearMe(); setTimeout(function(){ var i=el('nearManualInp'); if(i){ i.value=a.place; rwNearMeManualGo(); } }, 300); }catch(e){ /* best-effort, ignore */ }
    return {ok:true, opened:'near_me', searching:a.place, note:'Results are rendering in the app for the user to see.'};
  },
  show_map: function(a){
    if(!a.place) return {ok:false, error:'place is required'};
    try{ openTripMap(a.place, null); }catch(e){ return {ok:false, error:'map failed to open'}; }
    return {ok:true, opened:'trip_map', place:a.place};
  },
  parse_ticket: function(a){
    var r=rwParsePNR(a.text||'');
    if(!r.found) return {ok:false, error:'no ticket details found in that text'};
    return {ok:true, ticket:r};
  },
  destination_facts: function(a){
    if(!a.place) return {ok:false, error:'place is required'};
    var hit = (typeof cpDbFind==='function') ? cpDbFind(String(a.place)) : null;
    if(!hit) return {ok:true, found:false, place:a.place,
      note:'RoamWise has no curated entry for "'+a.place+'" — say that plainly rather than inventing specifics; general, non-specific guidance is fine.'};
    var MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return {ok:true, found:true, name:hit.name, country:hit.country, region:hit.region,
      best_months:(hit.bestM||[]).map(function(m){ return MONTHS[m-1]||m; }),
      daily_cost_inr: hit.cost||null,
      signature_food: hit.food||[],
      hidden_gems: hit.gems||[],
      local_tip: hit.local||'',
      visa: hit.visa||null};
  },
  prepare_roamwise_checkout:function(a){
    if(!a||!['shop','stay','package'].includes(a.kind)||!(/^[a-z0-9-]{1,80}$/).test(String(a.id||'')))return {ok:false,error:'invalid_catalogue_reference'};
    return {ok:true,action:'review_catalogue_offer',kind:a.kind,id:a.id,requiresServerQuote:true,requiresUserApproval:true,paymentConfirmed:false};
  },
  open_roamwise_checkout: function(a){
    var pages={shop:'/shop/',stays:'/',packages:'/packages/',treks:'/treks/',pro:'/',music:'/music/store/'};
    var target=pages[a&&a.category];
    if(!target)return {ok:false,error:'unsupported category'};
    if(typeof window==='undefined'||!window.location)return {ok:false,error:'browser unavailable'};
    // Navigation only. All pricing, authentication, Cashfree/UPI and verification remain in existing checkout flows.
    window.location.assign(target);
    return {ok:true,action:'navigating_to_official_checkout',category:a.category,bookingConfirmed:false,paymentConfirmed:false};
  },
  finish: function(a){ return {ok:true, done:true, answer:a.answer||''}; }
};

/* --- the loop --- */
var RW_AGENT_MAX_STEPS = 6;
function rwAgentRun(objective, onTrace, onDone){
  var trace=[], msgs=[
    {role:'system', content:
      'You are Ailon Tusk, an autonomous travel agent operating the RoamWise app. '
      +'Work in steps: pick ONE tool at a time, read its result, then decide the next step. '
      +'CRITICAL: never state a travel duration without calling estimate_travel_time first \u2014 '
      +'Indian mountain roads are far slower than distance suggests. '
      +'CRITICAL: never state a best-time-to-visit, typical daily cost, signature food or hidden-gem claim about a '
      +'SPECIFIC place without calling destination_facts first \u2014 if it comes back found:false, say plainly that '
      +'RoamWise has no curated entry for that place rather than inventing specifics. '
      +'If a tool returns ok:false, read the error and try a different approach rather than repeating it. '
      +'YOU CAN RUN THE WHOLE PRODUCT, not just answer questions. Where to stay \u2192 search_stays and quote real prices. '
      +'Price a stay or split it between a group \u2192 quote_stay. A verified partner that books by WhatsApp \u2192 ask dates and group size, then enquire_stay (never invent its price). '
      +'They pick one \u2192 open_booking. Local operators \u2192 find_partners, and be honest about which are verified '
      +'versus merely researched. Anything they want to send to friends or a property \u2192 share_to_whatsapp. '
      +'Who they travel well with \u2192 travel_compatibility. Any screen they ask for \u2192 open_feature rather than '
      +'describing it. '
      +'One-to-one booking with a host → ask dates and guests, call mountain_conditions for the place and date, then request_direct_booking; '
      +'"host confirmed/declined" → update_direct_booking. Monthly stays or workations → quote_long_stay. '
      +'Peace, yoga, meditation, reading, writing or research trips → quiet_stays. '
      +'IF SOMEONE SAYS THEY ARE STUCK, UNSAFE, OR HAVE MISSED THE LAST TRANSPORT: call emergency_help FIRST, talk after. '
      +'NEVER invent a price, a room, a partner or an availability. If a tool returns nothing, say so plainly \u2014 '
      +'being useless is recoverable, being wrong about a booking is not. '
      +'When the objective is met, call finish with a short, warm answer for the traveller.'},
    {role:'user', content:objective}
  ];
  var step=0;
  function record(kind, data){ trace.push({step:step, kind:kind, data:data}); if(onTrace) onTrace(trace); }
  record('objective', objective);

  function tick(){
    if(step>=RW_AGENT_MAX_STEPS){
      record('halt','step ceiling reached');
      if(onDone) onDone({ok:false, reason:'max_steps', trace:trace});
      return;
    }
    step++;
    rwAgentCall(msgs, function(err, reply){
      if(err || !reply){ record('error', err||'no reply'); if(onDone) onDone({ok:false, reason:'llm_error', trace:trace}); return; }
      var calls=reply.tool_calls||[];
      if(!calls.length){
        record('answer', reply.content||'');
        if(onDone) onDone({ok:true, answer:reply.content||'', trace:trace});
        return;
      }
      msgs.push({role:'assistant', content:reply.content||null, tool_calls:calls});
      var finished=null;
      // A tool may answer at once or with a Promise (road_time asks the Worker); results keep the call order.
      var outs=calls.map(function(c){
        var name=(c.function&&c.function.name)||'', args={};
        try{ args=JSON.parse((c.function&&c.function.arguments)||'{}'); }catch(e){ /* parse best-effort, ignore malformed/missing data */ }
        record('action', {tool:name, args:args});
        var impl=RW_AGENT_IMPL[name];
        var out = impl ? (function(){ try{ return impl(args); }catch(e){ return {ok:false, error:String(e&&e.message||e)}; } })()
                       : {ok:false, error:'unknown tool "'+name+'"'};
        return Promise.resolve(out).catch(function(e){ return {ok:false, error:String(e&&e.message||e)}; }).then(function(o){ return {c:c, name:name, out:o}; });
      });
      Promise.all(outs).then(function(done){
        done.forEach(function(d){
          record('observation', d.out);
          if(d.name==='finish' && d.out.ok) finished=d.out.answer;
          msgs.push({role:'tool', tool_call_id:d.c.id, name:d.name, content:JSON.stringify(d.out)});
        });
        if(finished!=null){ if(onDone) onDone({ok:true, answer:finished, trace:trace}); return; }
        tick();
      });
    });
  }
  tick();
}

/* ---- platform tools (rw-v94): Tusk can now run the whole product ---- */
RW_AGENT_IMPL.search_stays = function(a){
  var list=(typeof rwRoomsLive==='function'?rwRoomsLive():[]).filter(function(r){
    var priceOk=!a.maxPrice || (isFinite(+r.price)&&+r.price>0&&+r.price<=a.maxPrice);
    return (!a.zone || String(r.zone).toLowerCase()===String(a.zone).toLowerCase()) && priceOk; });
  if(!list.length) return { ok:true, found:0, note:'No listed rooms there yet. Offer to plan the trip anyway.' };
  return { ok:true, found:list.length, rooms:list.slice(0,6).map(function(r){
    return { id:r.id, property:r.property, room:r.room, price:r.price,
             sleeps:r.maxGuests, includes:(r.inc||[]).join(', '), cancel:r.cancel,
             paymentReady:r.bookable===true&&r.paymentEnabled===true,
             nextStep:(r.bookable===true&&r.paymentEnabled===true?'continue_booking':'request_rate_and_availability') }; }) };
};
RW_AGENT_IMPL.find_partners = function(a){
  var list=(typeof rwPartnersFor==='function') ? rwPartnersFor(a.zone, a.cat) : [];
  if(!list.length) return { ok:true, found:0, note:'No verified partners there yet \u2014 say so honestly.' };
  return { ok:true, found:list.length, partners:list.slice(0,6).map(function(p){
    return { id:p.id, name:p.name, area:p.area, rating:p.rating, reviews:p.reviews,
             status:p.verified, why:p._why, hook:p.hook }; }) };
};
RW_AGENT_IMPL.quote_stay = function(a){
  var room=(typeof rwRoomsLive==='function'?rwRoomsLive():[]).filter(function(r){ return r.id===a.roomId; })[0];
  if(!room) return { ok:false, error:'That room is not listed with a price. Use search_stays first.' };
  if(typeof rwStayQuote!=='function') return { ok:false, error:'quote engine unavailable' };
  var partner=(window.RW_PARTNERS||[]).filter(function(p){ return p.id===room.partnerId; })[0]||{};
  var q=rwStayQuote({ rate:room.price, nights:a.nights, rooms:a.rooms||1, policy:room.policy||null, gstRegistered:partner.gstVerified===true });
  if(!q.ok) return { ok:false, error:'No valid price for that room.' };
  var people=Math.max(1, Math.min(50, Math.round(+a.people||1)));
  return { ok:true, property:room.property, room:room.room, nights:q.nights, rooms:q.rooms,
    total:q.total, gst:q.gst, totalWithTax:q.totalWithTax, advance:q.advance, balanceAtProperty:q.balance,
    people:people, perPerson:Math.ceil(q.totalWithTax/people),
    note:'Final total and taxes are confirmed by the property before payment.' };
};
RW_AGENT_IMPL.enquire_stay = function(a){
  var p=(typeof rwLivePartners==='function'?rwLivePartners():[]).filter(function(x){ return x.id===a.partnerId; })[0];
  if(!p) return { ok:false, error:'That is not a verified, bookable partner. Use find_partners first.' };
  if(!/^20\d\d-\d\d-\d\d$/.test(String(a.checkIn||''))) return { ok:false, error:'checkIn must be YYYY-MM-DD' };
  var r=typeof rwStayEnquiryFor==='function'?rwStayEnquiryFor(p,{ checkIn:a.checkIn, nights:a.nights, guests:a.guests, rooms:a.rooms, budget:a.budget, note:a.note }):{ ok:false, error:'unavailable' };
  if(!r.ok) return r;
  try{ window.open(r.url,'_blank','noopener'); }catch(e){ /* popup blocked: link is still returned */ }
  return { ok:true, code:r.code, opened:true, link:r.url, note:'WhatsApp is open with the enquiry. The hotel confirms availability and price; nothing is booked or paid yet.' };
};
RW_AGENT_IMPL.open_booking = function(a){
  try{ if(typeof openRoomBook==='function'){ openRoomBook(a.roomId); return { ok:true, opened:a.roomId }; } }catch(e){ /* best-effort, ignore */ }
  return { ok:false, error:'Could not open that room' };
};
RW_AGENT_IMPL.my_bookings = function(){
  try{
    var last=JSON.parse(lsGet('rw_last_booking')||'null');
    if(!last) return { ok:true, count:0, note:'No bookings on this device yet.' };
    return { ok:true, count:1, booking:{ ref:last.ref, property:last.property, room:last.room,
      checkIn:last.checkIn, checkOut:last.checkOut, amount:last.amount, status:last.status } };
  }catch(e){ return { ok:true, count:0 }; }
};
RW_AGENT_IMPL.share_to_whatsapp = function(a){
  var t=String(a.text||''); if(!t) return { ok:false, error:'nothing to share' };
  try{ rwWhatsShare(t); return { ok:true, shared:true, kind:a.kind||'other' }; }
  catch(e){ return { ok:false, error:'could not open WhatsApp' }; }
};
RW_AGENT_IMPL.travel_compatibility = function(){
  var mine=(typeof rwCompatMine==='function')? rwCompatMine():{};
  var done=Object.keys(mine).length>0;
  try{ if(typeof openCompat==='function') openCompat(); }catch(e){ /* best-effort, ignore */ }
  return { ok:true, profileSet:done,
    axes:(window.RW_AXES||[]).map(function(x){ return x.label; }),
    note: done ? 'Their profile is set; explain who they match with and why.'
               : 'They have not set a travel style yet \u2014 the six-slider quiz is now open.' };
};
RW_AGENT_IMPL.open_feature = function(a){
  var map={ stays:'openStays', partners:'openPartners', experiences:'openExperiences',
    green:'openGreen', booking:'openBooking', sos:'openSOS', events:'openEvents',
    compat:'openCompat', listing:'openListing', money:'openMoneyLayer',
    nearme:'openNearMe', beacon:'openBeacon', arrival:'openArrival' };
  var fn=map[a.feature];
  try{ if(fn && typeof window[fn]==='function'){ window[fn](); return { ok:true, opened:a.feature }; } }catch(e){ /* best-effort, ignore */ }
  return { ok:false, error:'no such screen' };
};
RW_AGENT_IMPL.emergency_help = function(){
  try{ if(typeof openSOS==='function'){ openSOS(); return { ok:true, opened:true,
    note:'The offline help page is open. Emergency numbers are 112, 108, and 1363 for tourists.' }; } }catch(e){ /* best-effort, ignore */ }
  return { ok:true, note:'Emergency numbers in India: 112 all emergencies, 108 ambulance, 1363 tourist helpline.' };
};

/* one place for every WhatsApp share in the app */
function rwWhatsShare(text){
  var t=String(text||'');
  try{
    if(navigator.share){ navigator.share({ text:t }); return true; }
  }catch(e){ /* share best-effort, ignore */ }
  window.open('https://wa.me/?text='+encodeURIComponent(t), '_blank', 'noopener');
  return true;
}
/* format a booking the way a property owner or a friend wants to read it */
function rwBookingText(b){
  if(!b) return '';
  return '*RoamWise booking* \u2014 '+b.ref+'\n\n'
    +'\ud83c\udfe1 '+b.property+'\n\ud83d\udecf\ufe0f '+b.room+'\n'
    +'\ud83d\udcc5 '+b.checkIn+' \u2192 '+b.checkOut+' ('+b.nights+' night'+(b.nights>1?'s':'')+')\n'
    +'\ud83d\udc65 '+b.guests+' guest'+(b.guests>1?'s':'')+'\n'
    +'\ud83d\udcb0 \u20b9'+Number(b.amount||0).toLocaleString('en-IN')+' \u2014 '
    +(b.payMode==='upi'?'paid by UPI':'paying at the property')+'\n\n'
    +'Planned with RoamWise \u00b7 roamwise.co.in';
}

/* Tool-calling request. Only OpenAI-compatible providers support this, so we
   pick one that does and fall back to plain chat if none is configured.

   PROVIDER INDEPENDENCE + TIMEOUT (quality fix): this used to try exactly one
   provider with no request timeout at all — unlike js/copilot/ai-providers.js's
   aiRequest(), which both aborts after 15s and (via aiCallAny) falls through
   every other armed provider before giving up. A single stalled connection to
   the chosen tool-calling provider used to hang the whole agent loop
   indefinitely (the "Tusk is thinking…" spinner never resolves, and the
   step-ceiling in rwAgentRun only counts completed steps, not elapsed time —
   it can't rescue a call that never returns). Now this mirrors that same
   proven pattern: abort any single attempt after 20s (a little more headroom
   than plain chat's 15s, since a tool-schema request is a larger payload for
   the provider to parse), and on a timeout or an auth/quota-shaped failure,
   try the NEXT configured tool-calling provider before giving up — exactly
   the "one provider failing must never take the answer down" rule
   aiCallAny's own header comment already states for the rest of the app. */
function rwAgentCall(messages, cb){
  var provs=['sarvam','groq','openrouter','mistral'].filter(function(p){ return lsGet('rwKey_'+p); });
  if(!provs.length){ cb('no tool-calling provider configured'); return; }
  var bases={groq:'https://api.groq.com/openai/v1', openrouter:'https://openrouter.ai/api/v1', mistral:'https://api.mistral.ai/v1',
             sarvam:'https://api.sarvam.ai/v1'};
  var i=0;
  (function attempt(lastErr){
    if(i>=provs.length){ cb(lastErr||'All tool-calling providers failed'); return; }
    var prov=provs[i++];
    var model=(AI_MODELS[prov]||['llama-3.3-70b-versatile'])[0];
    var ctrl = ('AbortController' in window)? new AbortController() : null;
    var tmr = ctrl? setTimeout(function(){ ctrl.abort(); }, 20000) : null;
    fetch(bases[prov]+'/chat/completions', {
      method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+lsGet('rwKey_'+prov)},
      body:JSON.stringify({model:model, messages:messages, tools:RW_AGENT_TOOLS, tool_choice:'auto', max_tokens:900}),
      signal: ctrl? ctrl.signal : undefined
    }).then(function(r){ return r.json().then(function(d){ return {status:r.status, data:d}; }); })
      .then(function(res){
        clearTimeout(tmr);
        var d=res.data, m=d&&d.choices&&d.choices[0]&&d.choices[0].message;
        if(!m){
          var em=(d&&d.error&&d.error.message)||'no message';
          if(res.status===401||res.status===403||/quota|billing|rate.?limit/i.test(String(em))){ attempt(em); return; }
          cb(em); return;
        }
        cb(null, m);
      }).catch(function(e){
        clearTimeout(tmr);
        if(e && e.name==='AbortError'){ attempt('Timed out after 20s — check your connection'); return; }
        attempt(String(e&&e.message||e));
      });
  })(null);
}

/* --- the visible reasoning trace (useful UX AND the thing to film for a demo) --- */
function openAgent(){
  try{ tabGo('home'); }catch(e){ /* best-effort nav helper, ignore */ }
  var sec=el('agentSection');
  if(!sec){ sec=document.createElement('section'); sec.id='agentSection'; sec.className='xsec v v-home';
    var host=el('copilotHero'); if(host&&host.parentNode) host.parentNode.insertBefore(sec,host.nextSibling); else document.body.appendChild(sec); }
  rwOpenSection(sec.id);
  sec.innerHTML='<div class="xsec-head"><h2 class="xsec-title">\ud83e\udde0 Tusk <em>Agent</em></h2>'
    +'<button class="tact" onclick="rwCloseSection(\'agentSection\')">\u2715</button></div>'
    +'<p class="xsec-sub">Give Tusk an objective and watch it work \u2014 it picks tools, reads the results, and corrects itself. Every step is shown.</p>'
    +'<div style="background:var(--bg2,#12151F);border:1px solid var(--b1,rgba(255,255,255,.07));border-radius:16px;padding:15px;margin-bottom:12px">'
    +'<input id="agentObj" placeholder="e.g. Plan 3 days in Spiti under 20k and check if cycling works" style="width:100%;background:var(--bg3,#1A1A20);border:1px solid var(--b2,#2A2A36);border-radius:10px;padding:12px;color:var(--t1);font:inherit">'
    +'<button class="tact rw-cine-btn" style="width:100%;margin-top:10px;font-weight:800;padding:12px" onclick="rwAgentGo()">Run agent</button>'
    +'<div style="font-size:10.5px;color:var(--t3);margin-top:8px">Needs an AI key with tool-calling (Groq, OpenRouter or Mistral). Max '+RW_AGENT_MAX_STEPS+' steps.</div></div>'
    +'<div id="agentTrace"></div>';
}
function rwAgentGo(){
  var obj=(el('agentObj')&&el('agentObj').value||'').trim();
  if(!obj){ showToast('Give the agent an objective'); return; }
  var host=el('agentTrace');
  host.innerHTML='<div class="rw-cine-load"><div class="rw-cine-orb"></div><div style="font-size:13px;color:var(--t2);margin-top:12px">Tusk is thinking\u2026</div></div>';
  rwAgentRun(obj, function(tr){ rwAgentRenderTrace(tr, host); },
    function(res){
      rwAgentRenderTrace(res.trace, host);
      if(res.ok){host.insertAdjacentHTML('beforeend', rwTuskAgentResultHTML(res.answer||''));
        var seen=new Set();(res.trace||[]).filter(t=>t.kind==='observation').forEach(function(t){var x=t.data;if(!x||x.action!=='review_catalogue_offer'||x.ok!==true||!['shop','stay','package'].includes(x.kind)||!(/^[a-z0-9-]{1,80}$/).test(x.id)||seen.has(x.kind+':'+x.id)||seen.size>=3)return;seen.add(x.kind+':'+x.id);var button=document.createElement('button');button.type='button';button.textContent='Review '+x.kind+' offer in Ailon';button.className='tact';button.setAttribute('data-tusk-open',x.kind);button.setAttribute('data-tusk-id',x.id);host.appendChild(button);});
      }
      else host.insertAdjacentHTML('beforeend',
        '<div style="border:1px solid #E05B5B;background:rgba(224,91,91,.08);border-radius:12px;padding:14px;margin-top:10px">'
        +'<b style="color:#E05B5B;font-size:13px">Stopped: '+esc2(res.reason)+'</b>'
        +'<div style="font-size:12px;color:var(--t2);margin-top:4px">'
        +(res.reason==='llm_error'?'Add an AI key with tool-calling support in Settings.':'The agent hit its step limit without finishing \u2014 try a narrower objective.')
        +'</div></div>');
    });
}
function rwAgentRenderTrace(trace, host){
  var ic={objective:'\ud83c\udfaf', action:'\u2699\ufe0f', observation:'\ud83d\udc41\ufe0f', answer:'\ud83d\udcac', error:'\u26a0\ufe0f', halt:'\u23f9\ufe0f'};
  host.innerHTML=trace.map(function(t){
    var body = (t.kind==='action')
      ? '<b>'+esc2(t.data.tool)+'</b>(<span style="color:var(--t3)">'+esc2(JSON.stringify(t.data.args).slice(0,90))+'</span>)'
      : (t.kind==='observation')
        ? '<span style="color:'+(t.data&&t.data.ok===false?'#E05B5B':'#4ADE80')+'">'+esc2(JSON.stringify(t.data).slice(0,220))+'</span>'
        : esc2(String(t.data).slice(0,240));
    return '<div class="rw-cine-row" style="animation-delay:'+(Math.min(t.step,8)*0.05)+'s">'
      +'<span style="flex:0 0 22px;font-size:14px">'+(ic[t.kind]||'\u2022')+'</span>'
      +'<span style="flex:1;font-size:12px;font-family:ui-monospace,monospace;line-height:1.5;word-break:break-word">'+body+'</span>'
      +'<span style="flex:0 0 auto;font-size:10px;color:var(--t3)">'+t.step+'</span></div>';
  }).join('');
}

RW_AGENT_IMPL.trip_desk=function(a){if(typeof RWTripDesk==='undefined')return {ok:false,error:'Trip desk unavailable'};if(a.open&&typeof rwOpenTripDesk==='function')rwOpenTripDesk();return {ok:true,trip:RWTripDesk.summary()};};

/* RoamWise violet/blue/gold compact-first agent result. Escapes all model text. */
function rwTuskAgentResultHTML(answer){
  var raw=String(answer||'').slice(0,12000), lines=raw.split(/\n+/).map(function(x){return x.trim();}).filter(Boolean);
  var summary=(lines[0]||'Completed').slice(0,220);
  var cards=lines.slice(1,5).map(function(line){
    return '<article style="flex:0 0 min(78vw,240px);scroll-snap-align:start;background:#1C1C38;border:1px solid rgba(115,87,246,.35);border-radius:18px;padding:14px;min-height:90px;color:#F8F7FF;white-space:normal">'
      +esc2(line.slice(0,240))+'</article>';
  }).join('');
  return '<section aria-label="Ailon Tusk answer" style="margin-top:12px;padding:18px;background:#111226;color:#F8F7FF;border:1px solid #7357F6;border-radius:18px">'
    +'<div style="font-size:12px;font-weight:700;letter-spacing:.05em;color:#D9AA55">AILON TUSK · ROAMWISE</div>'
    +'<p style="font-size:15px;line-height:1.5;margin:10px 0">'+esc2(summary)+'</p>'
    +(cards?'<div aria-label="Suggested results" style="display:flex;gap:10px;overflow-x:auto;scroll-snap-type:x mandatory;padding:4px 0 12px">'+cards+'</div>':'')
    +(raw.length>summary.length?'<details style="margin-top:10px"><summary style="cursor:pointer;color:#B9A7FF;min-height:36px">Show full answer</summary><div style="white-space:pre-wrap;overflow-wrap:anywhere;font-size:13px;line-height:1.6;margin-top:10px">'+esc2(raw)+'</div></details>':'')
    +'<div style="font-size:11px;color:#C8C4DF;margin-top:10px">Prices, availability and payment status require checkout verification.</div></section>';
}
