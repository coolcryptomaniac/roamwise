// @ts-nocheck
/* Shared between Settings and Creator Studio. User must deliberately enable
 * email alerts. GPS is a one-time coarse reading, never watched or stored locally. */
(function(){
  'use strict';
  var api='https://roamwise-api.founder-f53.workers.dev';
  function mount(){
    var host=document.getElementById('rwTripAlertMount') || document.querySelector('#settingsOverlay .modal-body');
    if(!host || document.getElementById('rwTripAlertForm'))return;
    var box=document.createElement('section');box.className=host.id==='rwTripAlertMount'?'cs-panel':'key-section';
    box.innerHTML='<h3>Travel safety emails</h3><p>Get source-linked weather or travel disruption updates for a trip in India. Alerts are limited and may be delayed; always check local official guidance. Not a marketing list.</p>'
      +'<form id="rwTripAlertForm" style="display:grid;gap:10px">'
      +'<label>Destination <input name="destination" required maxlength="60" placeholder="Munsiyari"></label>'
      +'<label>District <input name="district" required maxlength="60" placeholder="Pithoragarh"></label>'
      +'<label>State <input name="state" required maxlength="60" placeholder="Uttarakhand"></label>'
      +'<label>Trip start <input name="start" type="date" required></label><label>Trip end <input name="end" type="date" required></label>'
      +'<button type="button" id="rwTripGeo">Look up approximate destination for forecasts (optional)</button>'
      +'<output id="rwTripGeoStatus">No forecast location selected.</output>'
      +'<button type="button" id="rwTripHere">Use rough current location for the next 24 hours (optional)</button>'
      +'<button type="button" id="rwTripClear">Clear current location</button><output id="rwTripHereStatus">Not shared.</output>'
      +'<label><input name="consent" type="checkbox" required> Email me relevant safety updates at my verified account email. Keep my trip until it ends. Optional current location is rounded to around 11 km and expires in 24 hours. Stop any time.</label>'
      +'<button type="submit">Save and enable alerts</button><button type="button" id="rwTripStop">Stop alerts and remove saved trip</button><button type="button" id="rwTripRefresh">Load saved trip</button>'
      +'<p role="status" aria-live="polite" id="rwTripStatus"></p></form>';
    host.appendChild(box);
    var form=box.querySelector('form'),status=box.querySelector('#rwTripStatus'), geoStatus=box.querySelector('#rwTripGeoStatus'),hereStatus=box.querySelector('#rwTripHereStatus');
    var destinationCell=null,currentCell=null,authGeneration=0;
    function user(){try{return firebase.auth().currentUser;}catch(_){return null;}}
    var busy=false;
    function lock(on){busy=on;form.querySelectorAll('button,input').forEach(function(e){e.disabled=on;});}
    function fail(e){status.textContent=e&&e.message||'Unable to save right now.';}
    async function call(method,data){
      var u=user();if(!u || !u.emailVerified)throw new Error('Sign in and verify your email first.');
      var uid=u.uid;
      var token=await u.getIdToken();
      if(!user()||user().uid!==uid)throw new Error('Account changed. Try again.');
      var r=await fetch(api+'/travel-alerts/settings',{method:method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},cache:'no-store',body:data?JSON.stringify(data):undefined});
      var j=await r.json();
      if(!user()||user().uid!==uid)throw new Error('Account changed. Try again.');
      if(!r.ok)throw new Error(j.error==='invalid_subscription'?'Enter a valid trip within 90 days, then confirm your consent.':'Travel alerts are unavailable right now.');
      return j.subscription;
    }
    function clean(){
      form.reset();destinationCell=null;currentCell=null;
      geoStatus.textContent='No forecast location selected.';hereStatus.textContent='Not shared.';
    }
    function fill(s){
      clean();if(!s)return;
      ['destination','district','state','start','end'].forEach(function(k){form.elements[k].value=s[k]||'';});
      form.elements.consent.checked=true;
      destinationCell=s.destinationCell||null;
      geoStatus.textContent=destinationCell?'Saved approximate forecast area.':'No forecast location selected.';
      hereStatus.textContent=s.currentShared?'A previous rough location is active for up to 24 hours. Saving again clears it unless shared again.':'Not shared.';
    }
    function rounded(lat,lon){if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>85||Math.abs(lon)>180)return null;return {lat:Math.round(lat*10)/10,lon:Math.round(lon*10)/10};}
    ['destination','district','state'].forEach(function(k){form.elements[k].addEventListener('input',function(){destinationCell=null;geoStatus.textContent='Destination changed; look up again if wanted.';});});
    box.querySelector('#rwTripGeo').addEventListener('click',async function(){
      if(busy)return;
      var q=[form.elements.destination.value,form.elements.district.value,form.elements.state.value,'India'].join(', ');
      if(!form.elements.destination.value.trim()||!form.elements.district.value.trim()||!form.elements.state.value.trim()){status.textContent='Enter destination, district and state first.';return;}
      var gen=authGeneration;lock(true);destinationCell=null;
      try{var res=await fetch(api+'/geo?q='+encodeURIComponent(q));var rows=await res.json();if(gen!==authGeneration)return;var row=rows[0];if(!row||!res.ok)throw new Error('Place lookup failed. You can still subscribe to official district notices.');
        var c=rounded(Number(row.lat),Number(row.lon));if(!c)throw new Error('No usable forecast area.');
        // Explicit lookup button and displayed match, followed by explicit Save consent.
        destinationCell=c;geoStatus.textContent='Approximate forecast area: '+String(row.display_name||q)+' (rounded). Check the match before saving.';
      }catch(e){if(gen===authGeneration)fail(e);}finally{lock(false);}
    });
    box.querySelector('#rwTripHere').addEventListener('click',function(){
      if(busy)return;if(!navigator.geolocation){status.textContent='Location is unavailable on this device.';return;}
      var gen=authGeneration;lock(true);navigator.geolocation.getCurrentPosition(function(p){
        if(gen===authGeneration){currentCell=rounded(p.coords.latitude,p.coords.longitude);hereStatus.textContent=currentCell?'Rough area selected. Save to share for 24 hours.':'Location unavailable.';}
        lock(false);
      },function(){if(gen===authGeneration){currentCell=null;hereStatus.textContent='Location not shared.';}lock(false);},{enableHighAccuracy:false,timeout:10000,maximumAge:0});
    });
    box.querySelector('#rwTripClear').addEventListener('click',function(){currentCell=null;hereStatus.textContent='Location will be cleared when you save. To remove all saved information now, stop alerts.';});
    form.addEventListener('submit',async function(e){
      e.preventDefault();if(busy)return;
      var body={consent:form.elements.consent.checked,consentVersion:'travel-email-v1',destinationCell:destinationCell,currentCell:currentCell,shareCurrent:!!currentCell};
      ['destination','district','state','start','end'].forEach(function(k){body[k]=form.elements[k].value;});
      lock(true);try{await call('POST',body);status.textContent='Preference saved. Automatic delivery depends on the safety alert service being enabled.';currentCell=null;hereStatus.textContent=body.shareCurrent?'Rough location saved for 24 hours.':'Not shared.';}catch(e){fail(e);}finally{lock(false);}
    });
    box.querySelector('#rwTripStop').addEventListener('click',async function(){if(busy)return;lock(true);try{await call('DELETE');clean();status.textContent='Stopped. Saved trip and current location removed.';}catch(e){fail(e);}finally{lock(false);}});
    box.querySelector('#rwTripRefresh').addEventListener('click',async function(){if(busy)return;lock(true);try{var s=await call('GET');fill(s);status.textContent=s?'Saved preference loaded.':'No trip alert subscription.';}catch(e){fail(e);}finally{lock(false);}});
    try{firebase.auth().onAuthStateChanged(function(){authGeneration++;clean();status.textContent='Sign in with a verified email, then load or save your trip.';});}catch(_){}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount);else mount();
})();
