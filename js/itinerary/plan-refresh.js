// @ts-nocheck
/* ==================== ITINERARY: REFRESH WHEN DATES CHANGE ====================
   Issue Tracker (Febin, 26 Nov): "changing travel dates does not refresh the
   generated itinerary". Results and the day-by-day plan were built once from
   the Month and Duration chosen at search time; changing either afterwards
   left the old plan on screen with no hint that it was out of date.

   Now, once a search has produced results:
   - Pro users: results re-run automatically for the new month/duration, and
     any itinerary that was open is rebuilt for the same destination.
   - Free users: a clear banner says the results are for the old dates, with an
     "Update results" button. Re-running a search counts as a normal search, so
     it stays a tap the user chooses (this file never touches the free quota).
   Loads after js/itinerary/result-cards.js (runSearch/renderCards) and
   js/itinerary/build.js (buildItin/itinBuilt). */
(function(){
  var W = window, D = document;
  var last = null;      /* {month, dur} the visible results were built for */
  var reopen = [];      /* destination names whose itinerary should be rebuilt */

  function val(id){ var e = D.getElementById(id); return e ? String(e.value || '') : ''; }
  function durLabel(){ var e = D.getElementById('dur'); return e && e.selectedIndex >= 0 ? e.options[e.selectedIndex].text : ''; }
  function hasResults(){ var r = D.getElementById('results'); return !!(r && r.querySelector('.live-bar')); }
  function pro(){ try{ return typeof isPro !== 'undefined' && !!isPro; }catch(e){ return false; } }

  /* Names of destinations whose itinerary tab was already built. */
  function openItineraries(){
    var names = [];
    try{
      Object.keys(W.itinBuilt || {}).forEach(function(T){
        if(!W.itinBuilt[T]) return;
        var b = D.querySelector('#results button[onclick^="buildItin(\'' + T + '\'"]');
        var m = b && /buildItin\('[^']*','((?:\\'|[^'])*)'/.exec(b.getAttribute('onclick') || '');
        if(m) names.push(m[1].replace(/\\'/g, "'"));
      });
    }catch(e){ /* best-effort: worst case we just refresh the results */ }
    return names;
  }

  function rebuildOpen(){
    var names = reopen; reopen = [];
    names.forEach(function(name){
      var btns = D.querySelectorAll('#results button[onclick^="buildItin("]');
      for(var i = 0; i < btns.length; i++){
        var oc = btns[i].getAttribute('onclick') || '';
        if(oc.indexOf("'" + name.replace(/'/g, "\\'") + "'") > -1){ btns[i].click(); break; }
      }
    });
  }

  function clearBanner(){ var b = D.getElementById('rwDatesChanged'); if(b) b.remove(); }

  function showBanner(){
    var out = D.getElementById('results'); if(!out) return;
    var b = D.getElementById('rwDatesChanged');
    if(!b){
      b = D.createElement('div'); b.id = 'rwDatesChanged'; b.setAttribute('role', 'status');
      b.style.cssText = 'margin:0 0 12px;padding:12px 14px;border-radius:12px;border:1px solid var(--gold,#E8BA6C);background:rgba(232,186,108,.08);font-size:12.5px;line-height:1.55;color:var(--t1)';
      out.insertBefore(b, out.firstChild);
    }
    b.innerHTML = '<b>Your dates changed.</b> These results are still for <b>' + (last ? last.month : '') + '</b>'
      + (last && last.durText ? ' · ' + last.durText : '') + '. '
      + '<button type="button" class="tact" style="margin-left:6px;font-weight:800" onclick="rwPlanRefreshNow()">Update results</button>';
  }

  W.rwPlanRefreshNow = function(){
    clearBanner();
    reopen = openItineraries();
    if(typeof W.runSearch === 'function') W.runSearch();
  };

  function onChange(){
    if(!hasResults() || !last) return;
    if(val('month') === last.month && val('dur') === last.dur){ clearBanner(); return; }
    if(!val('month')) return; /* runSearch would only toast "select a month" */
    if(pro()){
      reopen = openItineraries();
      try{ showToast('Dates changed — updating your plan'); }catch(e){ /* toast optional */ }
      W.runSearch();
    } else {
      showBanner();
    }
  }

  /* Remember what each rendered result set was built for, and rebuild any
     itinerary the user had open once the new cards are on screen. */
  if(typeof W.renderCards === 'function' && !W.renderCards._rwDates){
    var orig = W.renderCards;
    W.renderCards = function(results, month){
      var r = orig.apply(this, arguments);
      last = { month: month || val('month'), dur: val('dur'), durText: durLabel() };
      clearBanner();
      if(reopen.length) setTimeout(rebuildOpen, 60);
      return r;
    };
    W.renderCards._rwDates = true;
  }

  ['month', 'dur'].forEach(function(id){
    var e = D.getElementById(id); if(e) e.addEventListener('change', onChange);
  });
})();
