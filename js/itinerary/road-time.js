/* Live road time (Mappls, via the RoamWise Worker) for itineraries, the trip PDF and Ailon Tusk.
   - The Mappls secret key never reaches the browser: the Worker calls Mappls.
   - Answers are kept in memory for this page only (Mappls lets an answer be kept just as long as its
     Cache-Control allows, and the Worker already caches within that); nothing goes to localStorage.
   - Every road time shown carries "© MAPPLS" linked to mappls.world (their attribution rule).
   Falls back silently: when the Worker or Mappls is unavailable, the old terrain estimate (rwRoadTime) stays. */
var RW_ROAD_API = 'https://roamwise-api.founder-f53.workers.dev/road/times';
var RW_ROAD_MEMO = {};

function rwRoadTimeLive(from, to){
  from = String(from || '').trim(); to = String(to || '').trim();
  if (from.length < 2 || to.length < 2 || from.toLowerCase() === to.toLowerCase() || /^india$/i.test(from))
    return Promise.resolve({ ok:false, error:'no_origin' });
  var key = from.toLowerCase() + '>' + to.toLowerCase();
  if (RW_ROAD_MEMO[key]) return RW_ROAD_MEMO[key];
  var p = fetch(RW_ROAD_API + '?from=' + encodeURIComponent(from) + '&to=' + encodeURIComponent(to))
    .then(function(r){ return r.json(); })
    .then(function(d){
      var t = d && d.ok && d.times && d.times[0];
      if (!t) return { ok:false, error:(d && d.error) || 'unavailable', message:d && d.message };
      return { ok:true, from:d.from.name, to:(d.to && d.to.name) || to, text:t.text, minutes:t.minutes, km:t.km,
               credit:(d.credit && d.credit.text) || '\u00a9 MAPPLS', creditUrl:(d.credit && d.credit.url) || 'https://mappls.world' };
    })
    .catch(function(){ return { ok:false, error:'offline' }; });
  RW_ROAD_MEMO[key] = p;
  p.then(function(r){ if (!r.ok) delete RW_ROAD_MEMO[key]; });
  return p;
}

function rwRoadEsc(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){ return { '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]; }); }

/* A card under the itinerary: "Delhi → Kausani: 9 h 14 min by road (426.7 km) · © MAPPLS". Filled in after render. */
function rwRoadCardHTML(dest){
  var originEl = /** @type {HTMLInputElement|null} */ (document.getElementById('origin'));
  var origin = (originEl && originEl.value || '').trim();
  if (!origin || /^india$/i.test(origin)) return '';
  var id = 'rwRoad' + Math.random().toString(36).slice(2, 8);
  setTimeout(function(){
    rwRoadTimeLive(origin, dest).then(function(r){
      var box = document.getElementById(id);
      if (!box) return;
      if (!r.ok){ box.remove(); return; }
      if (window._lastItin && window._lastItin.name === dest) window._lastItin.road = r;
      box.innerHTML = '\ud83d\ude97 <b>' + rwRoadEsc(r.from) + ' \u2192 ' + rwRoadEsc(r.to) + ':</b> ' + rwRoadEsc(r.text) + ' by road (' + rwRoadEsc(r.km) + ' km). '
        + '<span style="opacity:.8">Live road time; hill roads can close, so check before you leave.</span> '
        + '<a href="' + rwRoadEsc(r.creditUrl) + '" target="_blank" rel="noopener" style="font-weight:800;color:inherit">' + rwRoadEsc(r.credit) + '</a>';
    });
  }, 0);
  return '<div id="' + id + '" class="rw-road" style="margin-top:12px;padding:10px 12px;border:1px solid rgba(232,186,108,.35);border-radius:12px;font-size:13px;line-height:1.5">'
       + '\ud83d\ude97 Checking the road time from ' + rwRoadEsc(origin) + '\u2026</div>';
}
