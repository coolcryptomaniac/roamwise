/* Personal taste profile (RWVillageTaste): learns, ON THIS DEVICE, what a traveller likes from what they do on
   RoamWise (villages opened, purpose and region filters tapped, the travel styles Ailon Tusk already
   remembers) and ranks villages "For you". Same privacy rules as Tusk's memory (js/copilot/user-memory.js):
   it is stored inside that same record, so "pause learning", "forget my style" / "forget everything"
   and the off-by-default "Sync to my account" all cover it. Scores fade by about 3% a day, so the profile
   follows the traveller's current interests. Only tags, regions and village ids are kept: no text. */
(function (W) {
  'use strict';
  var OWN_KEY = 'rw_vtaste_v1', HALF = 0.97, MAX_SEEN = 40;
  var VIBE_TAG = { adventure: 'trek', trekking: 'trek', trek: 'trek', spiritual: 'temple', pilgrimage: 'temple', temple: 'temple', nature: 'less-visited', peaceful: 'less-visited', offbeat: 'less-visited', quiet: 'less-visited',
    workation: 'remote-work', work: 'remote-work', 'remote-work': 'remote-work', wedding: 'wedding', honeymoon: 'wedding', snow: 'snow', mountains: 'snow' };
  var DISCOVER_TAG = { spiritual: 'temple', himalayan: 'snow', nature: 'less-visited', wellness: 'remote-work', folk: 'less-visited', culture: 'less-visited' };
  function on() { try { return typeof W.rwUmOn === 'function' ? W.rwUmOn() : localStorage.getItem('rw_um_off') !== '1'; } catch (e) { return false; } }
  function blank() { return { v: 1, t: 0, n: 0, tags: {}, regions: {}, districts: {}, seen: {} }; }
  function load() {
    try {
      if (typeof W.rwUmLoad === 'function') { var m = W.rwUmLoad(); return m.taste && m.taste.v === 1 ? m.taste : blank(); }
      var o = JSON.parse(localStorage.getItem(OWN_KEY) || 'null'); return o && o.v === 1 ? o : blank();
    } catch (e) { return blank(); }
  }
  function save(t) {
    try {
      if (typeof W.rwUmLoad === 'function' && typeof W.rwUmSave === 'function') {
        var m = W.rwUmLoad(); m.taste = t; W.rwUmSave(m); if (typeof W.rwUmSyncSoon === 'function') W.rwUmSyncSoon();
      } else localStorage.setItem(OWN_KEY, JSON.stringify(t));
    } catch (e) { /* storage blocked: best effort */ }
  }
  function decay(t, now) {
    var days = t.t ? Math.max(0, (now - t.t) / 864e5) : 0, f = Math.pow(HALF, days);
    if (f < 0.999) ['tags', 'regions', 'districts'].forEach(function (k) { Object.keys(t[k]).forEach(function (x) { t[k][x] = Math.round(t[k][x] * f * 100) / 100; if (t[k][x] < 0.05) delete t[k][x]; }); });
    t.t = now;
  }
  function cap(o, n) { var ks = Object.keys(o); if (ks.length <= n) return; ks.sort(function (a, b) { return o[b] - o[a]; }).slice(n).forEach(function (k) { delete o[k]; }); }
  function bump(o, k, by) { if (k) o[k] = Math.round(((o[k] || 0) + by) * 100) / 100; }
  /* record('village', v) | record('purpose', 'trek') | record('region', 'garhwal') */
  function record(kind, x, now) {
    if (!on() || !x) return false;
    var t = load(); now = now || Date.now(); decay(t, now); t.n++;
    if (kind === 'village') {
      (x.tags || []).forEach(function (g) { bump(t.tags, g, 1); });
      bump(t.regions, x.r, 1); bump(t.districts, x.d, 0.6);
      t.seen[x.id] = now; var ids = Object.keys(t.seen); if (ids.length > MAX_SEEN) ids.sort(function (a, b) { return t.seen[a] - t.seen[b]; }).slice(0, ids.length - MAX_SEEN).forEach(function (k) { delete t.seen[k]; });
    } else if (kind === 'purpose' && x !== 'all') bump(t.tags, x, 2);
    else if (kind === 'region' && x !== 'all' && x !== 'foryou') bump(t.regions, x, 1.5);
    cap(t.tags, 12); cap(t.regions, 6); cap(t.districts, 12);
    save(t); return true;
  }
  /* Styles Tusk already learned from chat ("adventure", "spiritual"...) count as light signals. */
  function withTusk(t) {
    var out = { tags: Object.assign({}, t.tags), regions: t.regions, districts: t.districts, seen: t.seen };
    try { var m = typeof W.rwUmLoad === 'function' ? W.rwUmLoad() : null; Object.keys((m && m.vibes) || {}).forEach(function (v) { var g = VIBE_TAG[String(v).toLowerCase()]; if (g) bump(out.tags, g, Math.min(3, m.vibes[v]) * 0.5); }); } catch (e) { /* none */ }
    /* Discover swipes (js/ui/discover-taste.js, its own on-device profile) add light village hints. */
    try { if (W.RWTaste && typeof W.RWTaste.top === 'function') W.RWTaste.top(4).forEach(function (g) { var to = DISCOVER_TAG[g]; if (to) bump(out.tags, to, 0.5); }); } catch (e) { /* none */ }
    return out;
  }
  function ready() { var t = load(); return on() && t.n >= 3 && Object.keys(t.tags).length > 0; }
  /* rank(villages, n): affinity to liked tags/regions/districts + a small quality prior; recently opened
     villages step back; at most 3 per district so the row stays varied. */
  function rank(list, n, now) {
    var t = withTusk(load()); now = now || Date.now();
    var maxTag = Math.max.apply(null, [1].concat(Object.keys(t.tags).map(function (k) { return t.tags[k]; })));
    var maxReg = Math.max.apply(null, [1].concat(Object.keys(t.regions).map(function (k) { return t.regions[k]; })));
    var scored = list.map(function (v) {
      var s = 0; (v.tags || []).forEach(function (g) { s += (t.tags[g] || 0) / maxTag; });
      s += 0.8 * (t.regions[v.r] || 0) / maxReg + 0.4 * Math.min(1, (t.districts[v.d] || 0) / 2) + 0.25 * Math.min(1, (v.s || 0) / 10);
      if (t.seen[v.id] && now - t.seen[v.id] < 3 * 864e5) s -= 1.5;
      return { v: v, s: s };
    }).sort(function (a, b) { return b.s - a.s; });
    var per = {}, out = [];
    for (var i = 0; i < scored.length && out.length < (n || 40); i++) { var d = scored[i].v.d || '?'; if ((per[d] = (per[d] || 0) + 1) <= 3) out.push(scored[i].v); }
    return out;
  }
  function why(v) {
    var t = withTusk(load()), top = (v.tags || []).filter(function (g) { return t.tags[g]; }).sort(function (a, b) { return t.tags[b] - t.tags[a]; })[0];
    return top || (t.regions[v.r] ? v.r : '');
  }
  function summary() {
    var t = load(), tags = Object.keys(t.tags).sort(function (a, b) { return t.tags[b] - t.tags[a]; }).slice(0, 3), regs = Object.keys(t.regions).sort(function (a, b) { return t.regions[b] - t.regions[a]; }).slice(0, 2);
    return { tags: tags, regions: regs, signals: t.n };
  }
  W.RWVillageTaste = { record: record, ready: ready, rank: rank, why: why, summary: summary, load: load, VIBE_TAG: VIBE_TAG };
})(window);
