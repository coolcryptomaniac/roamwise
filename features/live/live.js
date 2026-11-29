/* Live conditions for any place (RWLive): weather now + 5 days (MET Norway), official disaster alerts
   (NDMA SACHET), nearby earthquakes (USGS), RoamWise road and temple advisories, and live traffic for
   paid plans (TomTom, metered per plan by the Worker). One request to the RoamWise Worker per place,
   remembered for 10 minutes on this device. Used by the village popup; RWLive.attach(el, place) works
   anywhere. planNotes() turns the forecast into day-by-day itinerary warnings with a plan B. */
(function (W) {
  'use strict';
  var D = W.document, API = (W.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, ''), memo = {};
  var ICON = { 0: '☀️', 1: '🌤️', 2: '⛅', 3: '☁️', 45: '🌫️', 61: '🌦️', 63: '🌧️', 65: '🌧️', 68: '🌨️', 71: '🌨️', 73: '❄️', 75: '❄️', 80: '🌦️', 81: '🌧️', 82: '⛈️', 85: '🌨️', 95: '⛈️' };
  var FLAG = { storm: '⛈️ Thunderstorm', 'heavy-rain': '🌧️ Heavy rain', rain: '🌦️ Rain likely', snow: '❄️ Snow', wind: '💨 Strong wind', cold: '🥶 Below −5°C', heat: '🥵 Very hot' };
  var PLAN_B = { storm: 'stay off ridges and exposed viewpoints in the afternoon', 'heavy-rain': 'skip long drives and trails; landslides are possible on hill roads', rain: 'keep walks short and carry rain gear', snow: 'check the road is open before driving up; chains or a 4x4 may be needed', wind: 'avoid exposed ridges and camping', cold: 'pack proper winter layers; water pipes may freeze', heat: 'start early and rest in the afternoon' };
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function q(place, traffic) {
    var p = ['lat=' + Number(place.la).toFixed(3), 'lon=' + Number(place.lo).toFixed(3)];
    ['name', 'district', 'state'].forEach(function (k) { if (place[k]) p.push(k + '=' + encodeURIComponent(String(place[k]).slice(0, 60))); });
    if (traffic) p.push('traffic=1');
    return API + '/live?' + p.join('&');
  }
  function token() {
    try { var u = W.firebase && W.firebase.auth && W.firebase.auth().currentUser; return u ? u.getIdToken() : Promise.resolve(''); } catch (e) { return Promise.resolve(''); }
  }
  function get(place, opts) {
    opts = opts || {};
    var key = Number(place.la).toFixed(1) + ',' + Number(place.lo).toFixed(1);
    if (!opts.traffic && memo[key] && Date.now() - memo[key].t < 600000) return Promise.resolve(memo[key].d);
    return (opts.traffic ? token() : Promise.resolve('')).then(function (t) {
      return fetch(q(place, opts.traffic), t ? { headers: { authorization: 'Bearer ' + t } } : {});
    }).then(function (r) { if (!r.ok) throw new Error('live ' + r.status); return r.json(); }).then(function (d) { if (!opts.traffic) memo[key] = { t: Date.now(), d: d }; return d; });
  }
  function dayName(iso) { try { return new Date(iso + 'T12:00:00').toLocaleDateString(D.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'short' }); } catch (e) { return iso; } }
  /* Itinerary day i (0 = the first day of the trip, starting today) -> warning + plan B, from the forecast. */
  function planNotes(data, startOffset) {
    var days = (data && data.weather && data.weather.days) || [], out = [];
    days.forEach(function (d, i) {
      var n = i - (startOffset || 0); if (n < 0 || !d.flags || !d.flags.length) return;
      out.push({ day: n + 1, date: d.date, flags: d.flags, text: d.flags.map(function (f) { return FLAG[f]; }).join(' · '), planB: d.flags.map(function (f) { return PLAN_B[f]; }).filter(Boolean).join('; ') });
    });
    return out;
  }
  function trafficBlock(box, place) {
    var b = el('button', 'rw-live-tbtn', '🚗 Check live traffic'); b.type = 'button';
    b.addEventListener('click', function () {
      b.disabled = true; b.textContent = 'Checking traffic…';
      get(place, { traffic: true }).then(function (d) {
        var t = d.traffic || {}, out = el('div', 'rw-live-traffic');
        if (t.status === 'ok') {
          if (!t.incidents.length) out.append(el('p', '', '✅ No reported incidents within ~15 km right now.'));
          t.incidents.forEach(function (i) { out.append(el('p', '', '• ' + i.kind + (i.road ? ' on ' + i.road : '') + (i.from ? ': ' + i.from + (i.to ? ' → ' + i.to : '') : '') + (i.delayMin ? ' (+' + i.delayMin + ' min)' : ''))); });
          out.append(el('small', '', 'Traffic: TomTom · ' + t.left + ' checks left today on your plan'));
        } else if (t.status === 'signin') out.append(el('p', '', 'Sign in with a paid plan to see live traffic.'));
        else if (t.status === 'upgrade' || t.status === 'limit') {
          out.append(el('p', '', t.status === 'upgrade' ? 'Live traffic is included with paid plans: more checks on higher plans.' : "You've used today's traffic checks on your plan. Higher plans get more."));
          var up = el('button', 'rw-live-up', 'See plans →'); up.type = 'button'; up.addEventListener('click', function () { if (typeof W.openPay === 'function') W.openPay(); }); out.append(up);
        } else out.append(el('p', '', t.status === 'off' ? 'Live traffic is coming soon.' : 'Traffic is busy right now. Try again in a few minutes.'));
        b.replaceWith(out);
      }).catch(function () { b.disabled = false; b.textContent = '🚗 Check live traffic'; });
    });
    box.append(b);
  }
  function card(data, place) {
    var box = el('div', 'rw-live'), w = data.weather, head = el('div', 'rw-live-head');
    head.append(el('span', 'rw-live-dot'), el('b', '', 'Live now'), el('small', '', 'updated ' + new Date(data.at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })));
    box.append(head);
    if (w && w.now) {
      var now = el('div', 'rw-live-now');
      now.append(el('span', 'rw-live-ico', ICON[w.now.code] || '⛅'), el('strong', '', Math.round(w.now.temp) + '°C'), el('span', '', w.now.label + (w.now.feels != null && Math.abs(w.now.feels - w.now.temp) >= 2 ? ' · feels ' + Math.round(w.now.feels) + '°' : '') + (w.now.wind >= 8 ? ' · windy' : '')));
      box.append(now);
      var row = el('div', 'rw-live-days');
      w.days.forEach(function (d) {
        var c = el('div', 'rw-live-day' + (d.flags.length ? ' is-flag' : ''));
        c.append(el('small', '', dayName(d.date)), el('span', '', ICON[d.code] || '⛅'), el('b', '', Math.round(d.tmax) + '°'), el('small', '', Math.round(d.tmin) + '°'), el('i', '', d.rain >= 1 ? Math.round(d.rain) + ' mm' : d.pop != null && d.pop >= 30 ? d.pop + '%' : ''));
        c.title = d.label + (d.flags.length ? ': ' + d.flags.map(function (f) { return FLAG[f]; }).join(', ') : '');
        row.append(c);
      });
      box.append(row);
    } else box.append(el('p', 'rw-live-note', 'Weather is unavailable right now.'));
    var al = data.alerts || {}, alerts = el('div', 'rw-live-alerts');
    (al.sachet || []).forEach(function (a) { var p = el('a', 'rw-live-alert', '⚠️ ' + a.title); p.href = a.link; p.target = '_blank'; p.rel = 'noopener noreferrer'; p.append(el('small', '', ' · ' + a.agency + ', official alert')); alerts.append(p); });
    (al.quakes || []).forEach(function (x) { var p = el('a', 'rw-live-alert is-quake', '🌐 Earthquake M' + x.mag + ', ~' + x.km + ' km away: ' + x.place); p.href = x.url; p.target = '_blank'; p.rel = 'noopener noreferrer'; alerts.append(p); });
    (data.roads || []).forEach(function (r) { var p = el(r.sourceUrl ? 'a' : 'p', 'rw-live-alert is-road', '🚧 ' + r.title + (r.until ? ' (until ' + r.until + ')' : '')); if (r.sourceUrl) { p.href = r.sourceUrl; p.target = '_blank'; p.rel = 'noopener noreferrer'; } alerts.append(p); });
    if (!alerts.children.length) alerts.append(el('p', 'rw-live-ok', '✅ No official alerts or RoamWise road advisories for this area right now.'));
    box.append(alerts);
    trafficBlock(box, place);
    box.append(el('p', 'rw-live-src', 'Weather: MET Norway (CC BY 4.0) · Alerts: NDMA SACHET, USGS · Roads: RoamWise advisories. Conditions change fast in the hills: confirm locally before you set off.'));
    return box;
  }
  function attach(host, place, onData) {
    var slot = el('div', 'rw-live rw-live-loading', 'Checking live weather and alerts…'); host.append(slot);
    return get(place).then(function (d) { var c = card(d, place); slot.replaceWith(c); if (onData) onData(d, c); return d; })
      .catch(function () { slot.textContent = 'Live conditions are unavailable right now.'; slot.className = 'rw-live rw-live-note'; return null; });
  }
  W.RWLive = { get: get, card: card, attach: attach, planNotes: planNotes, FLAG: FLAG, PLAN_B: PLAN_B };
})(window);
