// @ts-nocheck
(function(){
  'use strict';
  var authUnsubscribe=null;
  var providers=[['Electric bus','NueGo','https://www.nuego.in/','Check route, dates and vehicle with NueGo.'],['Electric taxi','Evera','https://www.everacabs.com/','Check service area and vehicle availability.'],['Flight','Google Flights','https://www.google.com/travel/flights','Compare flights on the provider site.'],['Train','IRCTC','https://www.irctc.co.in/nget/train-search','Check schedules, fares and seat availability.'],['Bus','redBus','https://www.redbus.in/','Compare operators; electric vehicles are not guaranteed.'],['Taxi','Uber','https://m.uber.com/','Check local service and vehicle options.'],['Taxi','Ola','https://www.olacabs.com/','Check local service and vehicle options.']];
  function esc(s){return String(s||'').replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c];});}
  function field(label,name,type,d){return '<label>'+label+'<input name="'+name+'" type="'+type+'" value="'+esc(d[name])+'" '+(type==='number'?'min="1" max="10000000"':'maxlength="100"')+'></label>';}
  window.rwOpenTripDesk=function(){
    if(authUnsubscribe){authUnsubscribe();authUnsubscribe=null;}
    rwPageOpen('tripdesk',render);
    try{var auth=firebase.auth(),uid=auth.currentUser&&auth.currentUser.uid;authUnsubscribe=auth.onAuthStateChanged(function(u){var next=u&&u.uid;if(next===uid)return;uid=next;var body=document.getElementById('rwPageBody');if(body&&body.querySelector('.trip-desk'))render(body);});}catch(e){}
  };
  function render(body){
    var d=RWTripDesk.load(),s=RWTripDesk.summary();
    body.innerHTML='<section class="trip-desk"><header><span class="td-eyebrow">AILON TUSK · YOUR TRIP DESK</span><h1>More holiday. Less juggling.</h1><p>Keep the journey together, from your first idea to the last mile.</p></header><div class="td-layout"><div><form id="td-form" class="td-panel"><h2>When are you free?</h2><div class="td-fields">'+field('Leaving from','origin','text',d)+field('Where to? (optional)','destination','text',d)+field('Free from','start','date',d)+field('Free until','end','date',d)+field('Total budget · ₹','budget','number',d)+'</div><label class="td-check"><input type="checkbox" name="electric" '+(d.electric?'checked':'')+'> Prefer electric buses and taxis</label><label class="td-check"><input type="checkbox" name="remember" '+(d.remember?'checked':'')+'> Remember this trip on this device</label><p class="td-muted">Account-scoped when signed in. No calendar access or automatic purchases. On a shared device, leave remembering off and clear before leaving.</p><button type="submit">Save my preferences</button> <button type="button" id="td-plan">Plan with Tusk</button><p id="td-status" role="status"></p></form>'+comparison(s)+'<section class="td-panel"><h2>Find your way there</h2><p>Provider discovery links, not live fares or booking APIs. Route details are not sent automatically. Confirm availability and final price with the provider.</p><div class="td-providers">'+providers.map(function(p){return '<a href="'+p[2]+'" target="_blank" rel="noopener noreferrer"><small>'+p[0]+'</small><strong>'+p[1]+' ↗</strong><span>'+p[3]+'</span></a>';}).join('')+'</div></section></div><aside class="td-panel td-summary"><h2>Your trip, at a glance</h2><p><b>'+esc(d.origin||'Origin')+' → '+esc(d.destination||'Destination')+'</b></p><p>'+esc(d.start||'Choose dates')+' '+esc(d.end? '– '+d.end:'')+'</p><h3>Confirmed for this trip</h3><div id="td-confirmed">Refresh booking history to see confirmed reservations.</div><p id="td-server-pending"></p><h3>Reservations &amp; booking history</h3><div id="td-bookings" aria-live="polite">Loading booking history…</div><a href="/partner/index.html">Manage direct stay bookings and payments ↗</a><h3>Pending inquiries · '+s.pending.length+'</h3>'+rows(s.pending)+'<h3>Shortlist · '+s.shortlist.length+'</h3>'+rows(s.shortlist)+'<h3>Trip checklist</h3><p class="td-muted">Tick arrangements you made elsewhere. These are your notes, not verified bookings.</p>'+['stay','transport','itinerary','guide'].map(function(k){return '<label class="td-check"><input type="checkbox" data-td-arranged="'+k+'" '+((d.arranged||[]).indexOf(k)>=0?'checked':'')+'> '+esc(k.charAt(0).toUpperCase()+k.slice(1))+' arranged by me</label>';}).join('')+'<p id="td-missing">'+s.missing.map(esc).join(' · ')+'</p><p class="td-muted">Review each arrangement above. Shortlisted and pending items still need confirmation.</p><button id="td-stays">Explore Stay &amp; Do</button><button id="td-download">Download trip summary</button><button id="td-share">Share summary on WhatsApp</button><a href="mailto:support@roamwise.co.in?subject=Trip%20booking%20support">Contact booking support</a><p class="td-muted">WhatsApp sharing opens a draft for you to send. Instagram, LinkedIn and IVR support are not connected here.</p><button id="td-clear" class="td-quiet">Clear this trip from this device</button></aside></div></section>';
    loadBookings(body.querySelector('#td-bookings'),body);
    var form=body.querySelector('#td-form'),status=body.querySelector('#td-status');
    function save(){var f=new FormData(form),start=String(f.get('start')||''),end=String(f.get('end')||'');if((start||end)&&!RWTripDesk.validDates(start,end)){status.textContent='Choose a valid start and end date, with the end on or after the start.';return false;}if(!form.reportValidity())return false;var ok=RWTripDesk.save({origin:String(f.get('origin')).trim(),destination:String(f.get('destination')).trim(),start:start,end:end,budget:String(f.get('budget')),electric:f.has('electric'),remember:f.has('remember')});status.textContent=ok?'Saved.':'Saved for this session; device storage is unavailable.';return true;}
    form.onsubmit=function(e){e.preventDefault();if(save()){var message=status.textContent;render(body);body.querySelector('#td-status').textContent=message;}};
    body.querySelector('#td-plan').onclick=function(){if(!save())return;var v=RWTripDesk.load();if(!v.origin||!v.start||!v.end){status.textContent='Add your origin and free dates so Tusk can plan around them.';return;}var input=document.getElementById('heroInput');if(input&&typeof copilotSend==='function'){input.value=RWTripDesk.prompt();window.rwTripAiFor=input.value;window.rwTripAi=RWTripDesk.aiPrompt?RWTripDesk.aiPrompt():null;rwPageClose();copilotSend(true);}else status.textContent='Tusk is unavailable. Your preferences are saved.';};
    body.querySelector('#td-stays').onclick=openListing;
    body.querySelectorAll('[data-td-view]').forEach(function(b){b.onclick=function(){if(typeof rwListOpen==='function')rwListOpen(b.dataset.tdView);};});
    body.querySelectorAll('[data-td-arranged]').forEach(function(box){box.onchange=function(){
      RWTripDesk.save({arranged:Array.from(body.querySelectorAll('[data-td-arranged]:checked')).map(function(x){return x.dataset.tdArranged;})});
      body.querySelector('#td-missing').textContent=RWTripDesk.summary().missing.join(' · ')||'All arrangements tracked. Review details before travelling.';
    };});
    body.querySelector('#td-share').onclick=function(){if(save())rwWhatsShare(RWTripDesk.summaryText());};
    body.querySelector('#td-download').onclick=function(){
      if(!save())return;
      try{var url=URL.createObjectURL(new Blob([RWTripDesk.summaryText()],{type:'text/plain;charset=utf-8'}));var a=document.createElement('a');a.href=url;a.download='roamwise-trip-summary.txt';document.body.appendChild(a);a.click();a.remove();setTimeout(function(){URL.revokeObjectURL(url);},1000);status.textContent='Trip summary downloaded. Keep this private; it contains your travel plans.';}
      catch(e){status.textContent='Download unavailable. You can share the summary instead.';}
    };
    body.querySelector('#td-clear').onclick=function(){RWTripDesk.clear();render(body);};
    body.querySelectorAll('[data-td-remove]').forEach(function(b){b.onclick=function(){RWTripDesk.remove(b.dataset.tdRemove);render(body);};});
  }
  function comparison(s){
    if(typeof rwListingAll!=='function'||!s.shortlist.length)return '';
    var all=rwListingAll(),saved=s.shortlist.slice(-3).map(function(item){return all.find(function(p){return 'stay:'+p.id===item.id;});}).filter(Boolean);
    if(!saved.length)return '';
    return '<section class="td-panel"><h2>Your stay comparison</h2><p class="td-muted">Your latest three saved stays. Listed rates are indicative; confirm dates and final total with the property.</p><div class="td-providers">'+saved.map(function(p){return '<article class="td-compare"><h3>'+esc(p.name)+'</h3><p>'+esc(p.area||p.zone||'Location on listing')+'</p><b>'+(!p.enquiryOnly&&Number(p.price)>0?'From ₹'+Number(p.price).toLocaleString('en-IN')+' / night':'Ask for a dated quote')+'</b><p>'+esc(p.enquiryOnly?'Inquiry booking':'Check booking options on listing')+'</p><button data-td-view="'+esc(p.id)+'">View stay</button></article>';}).join('')+'</div></section>';
  }
  function loadBookings(target,body){
    if(typeof RWTripBookings==='undefined'){target.textContent='Booking history is unavailable.';return;}
    var owner=RWTripDesk.owner();
    RWTripBookings.refresh().then(function(h){
      if(!target.isConnected||RWTripDesk.owner()!==owner)return;
      if(h.state!=='ready'){target.textContent=h.state==='signed-out'?'Sign in to view your direct stay history.':'Booking history could not load. Try again or manage your direct stays.';return;}
      var ids=RWTripDesk.load().bookingIds||[];
      target.innerHTML=h.rows.length?'<p class="td-muted">Up to 50 direct stays. Attach the reservations that belong to this trip. External bookings are not synced.</p><ul>'+h.rows.map(function(b){return '<li><b>'+esc(b.property)+'</b><br>'+esc(b.checkIn)+' – '+esc(b.checkOut)+' · '+esc(b.status)+'<button data-td-booking="'+esc(b.id)+'">'+(ids.indexOf(b.id)>=0?'Detach from trip':'Attach to trip')+'</button></li>';}).join('')+'</ul>':'<p>No direct stay bookings found.</p>';
      body.querySelectorAll('[data-td-booking]').forEach(function(button){button.onclick=function(){var id=button.dataset.tdBooking;if(ids.indexOf(id)>=0)RWTripDesk.detachBooking(id);else RWTripDesk.attachBooking(id);render(body);};});
      var s=RWTripDesk.summary();body.querySelector('#td-server-pending').textContent='Attached requests awaiting confirmation: '+s.pending.filter(function(b){return b.status==='requested';}).length;body.querySelector('#td-confirmed').textContent=s.confirmed.length?s.confirmed.map(function(b){return b.property+' · '+b.checkIn+' to '+b.checkOut;}).join('; '):'No confirmed reservations attached to this trip.';
      body.querySelector('#td-missing').textContent=s.missing.join(' · ')||'All arrangements tracked. Review details before travelling.';
    });
  }
  function rows(items){return items.length?'<ul>'+items.map(function(x){return '<li>'+esc(x.title)+' <button class="td-quiet" data-td-remove="'+esc(x.id)+'" aria-label="Remove '+esc(x.title)+'">Remove</button></li>';}).join('')+'</ul>':'<p class="td-muted">Nothing tracked yet.</p>';}
  window.rwTripShortlist=function(id){var p=rwListingAll().find(function(x){return x.id===id;});if(p){RWTripDesk.add({id:'stay:'+p.id,title:p.name,kind:'stay'});rwOpenTripDesk();}};
})();
