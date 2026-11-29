/* Weather source switch: RoamWise is a commercial site, and Open-Meteo's free API is for non-commercial
   use only. Every forecast request the site makes to api.open-meteo.com/v1/forecast is sent instead to
   the RoamWise Worker (GET /live/forecast), which answers in the same shape from MET Norway data
   (CC BY 4.0, commercial use allowed), cached for 3 hours per ~11 km area. Existing code keeps working
   without edits. Loaded before every other script. If the Worker cannot answer, the caller sees a
   failed request, exactly as when Open-Meteo was unreachable. */
(function (W) {
  'use strict';
  if (!W.fetch || W.__rwWeatherShim) return;
  W.__rwWeatherShim = true;
  var API = (W.RW_API_BASE || 'https://roamwise-api.founder-f53.workers.dev').replace(/\/+$/, '');
  var FROM = /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?/;
  var orig = W.fetch.bind(W);
  function swap(url) { return FROM.test(url) ? API + '/live/forecast?' + url.split('?').slice(1).join('?') : null; }
  W.fetch = function (input, init) {
    try {
      var url = typeof input === 'string' ? input : input && input.url ? input.url : String(input || '');
      var to = swap(url);
      if (to) { var opts = Object.assign({}, init || {}); delete opts.credentials; return orig(to, opts); }
    } catch (e) { /* fall through to the original request */ }
    return orig(input, init);
  };
  W.RWWeatherShim = { swap: swap, credit: 'Weather: MET Norway (CC BY 4.0)' };
})(window);
