/* Ailon Tusk x Village Atlas: Tusk answers village questions from the same data as the Village Corner, with no
   AI call and nothing invented. "how to reach Khati village", "Munsiyari homestay", "villages for remote work in
   Kumaon", "less visited villages in Garhwal". Same-name villages get a "which one?" instead of a guess. It also
   gives the AI path a short, factual village context (ground) so free-form answers stay grounded.
   Hooked from rwTuskPreAnswer (js/copilot/user-memory.js) and rwAtlasGroundGuide (js/copilot/atlas-grounding.js). */
(function (root) {
  'use strict';
  var index = null, loading = null, all = null;
  var STOP = /^(mana|pang|dob|saur|jakh|kot|bara|chhota|bada|gaon|gaun|naya|purana|thal|dhar|sera|pali|kanda|bhal|bagh|ghat|devi|ram|tal|dang|top|sim|gori|kali|soni|rani|raja|kala|tola|hill|view|road|camp)$/i;
  var VILLAGE = /\bvillages?\b|\bgaon\b|\bgaun\b|गाँव|गांव|\bhamlets?\b/i;
  var CUE = /\bvillages?\b|\bgaon\b|गाँव|गांव|homestay|how (?:do i |to )?(?:reach|get to)|best time|weather|climate|attractions?|things to do|culture|workation|remote work|wedding|\btrek|permit|cost|kaise pahunch|kab jaye/i;
  var REG = [[/kumaon|kumaun|कुमाऊँ|कुमाऊं/i, ['kumaon']], [/garhwal|गढ़वाल/i, ['garhwal']], [/uttarakhand|उत्तराखंड|उत्तराखण्ड/i, ['kumaon', 'garhwal']], [/himachal|हिमाचल|\bhp\b/i, ['himachal']],
    [/ladakh|लद्दाख/i, ['ladakh']], [/north ?-?east|पूर्वोत्तर|sikkim|arunachal|meghalaya|nagaland|manipur|mizoram|tripura|assam/i, ['northeast']]];
  var STATES = ['Sikkim', 'Arunachal Pradesh', 'Meghalaya', 'Nagaland', 'Manipur', 'Mizoram', 'Tripura', 'Assam'];
  var PUR = [[/remote work|workation|\bwfh\b|work from|digital nomad|wifi|internet/i, 'remote-work'], [/wedding|shaadi|shadi|vivah|विवाह|शादी/i, 'wedding'], [/\btrek|hike|hiking|ट्रेक/i, 'trek'],
    [/hidden|offbeat|unexplored|less[- ]visited|untouched|lesser[- ]known|secret|अनछुए|कम देखे/i, 'less-visited']];
  function A() { return root.RWVillageAtlas; }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  function build(list) {
    var ix = {}; list.forEach(function (v) { if (v.n.length < 3 || STOP.test(v.n)) return; var k = norm(v.n); (ix[k] = ix[k] || []).push(v); if (v.hi) (ix[v.hi] = ix[v.hi] || []).push(v); });
    all = list; index = ix; return ix;
  }
  function load() {
    if (index) return Promise.resolve(index);
    if (!loading) loading = A() ? A().region('all').then(build, function () { loading = null; return null; }) : Promise.resolve(null);
    return loading;
  }
  function preload() { var n = root.navigator && root.navigator.connection; if (n && (n.saveData || /2g/.test(n.effectiveType || ''))) return; load(); }
  /* Longest atlas village name in the text, as whole words. min length 5 unless "village" is said. */
  function findNames(text, explicit) {
    if (!index) return null; var q = ' ' + norm(text).replace(/[^a-z0-9ऀ-ॿ]+/g, ' ') + ' ', best = null;
    Object.keys(index).forEach(function (k) {
      if (k.length < (explicit ? 3 : 5) || (best && k.length <= best.length)) return;
      if (q.indexOf(' ' + k + ' ') >= 0) best = k;
    });
    return best ? { key: best, list: index[best] } : null;
  }
  function wants(text) {
    var regs = [], pur = null, st = null;
    REG.forEach(function (r) { if (r[0].test(text)) r[1].forEach(function (x) { if (regs.indexOf(x) < 0) regs.push(x); }); });
    PUR.forEach(function (p) { if (!pur && p[0].test(text)) pur = p[1]; });
    STATES.forEach(function (s) { if (!st && new RegExp(s.split(' ')[0], 'i').test(text)) st = s; });
    return { regs: regs, pur: pur, st: st };
  }
  /* intent(text) → {type:'list', ...} | {type:'village'} | null (sync pre-check; names need the index). */
  function intent(text) {
    var s = String(text || ''); if (!s || s.length > 220) return null;
    if (/\b\d+\s*(?:days?|nights?|din)\b|\bitinerary for\b|\bplan (?:a|my) trip\b/i.test(s)) return null;
    var w = wants(s);
    if (VILLAGE.test(s) && (w.regs.length || w.pur) && !findNames(s, false)) return { type: 'list', regs: w.regs.length ? w.regs : ['kumaon', 'garhwal'], pur: w.pur, st: w.st };
    if (!CUE.test(s)) return null;
    return { type: 'village', explicit: VILLAGE.test(s) };
  }
  function openLink(v, label) { var id = /^[a-z0-9-]{3,24}$/i.test(v.id) ? v.id : ''; return '<a href="/?village=' + id + '" onclick="if(window.RWVillageCorner){RWVillageCorner.open(\'' + id + '\');return false}">' + esc(label) + '</a>'; }
  function where(v, L) { return [v.d, v.st || A().t(v.r, null, L)].filter(Boolean).join(', ') + ' · ' + Number(v.e || 0).toLocaleString('en-IN') + ' m'; }
  function stays(v, L) {
    var P = root.RWVillagePartners, near = P ? P.near(v) : [];
    if (!near.length) return '<b>🏡 Stay</b>: no RoamWise partner stay is listed near ' + esc(v.n) + ' yet. Own one? <a href="' + esc(A().hostLink(v)) + '"><b>List your homestay free →</b></a>';
    return '<b>🏡 ' + esc(A().t('stayT', null, L)) + '</b><br>' + near.slice(0, 3).map(function (x) {
      var id = /^[a-z0-9_-]{2,60}$/i.test(x.p.id) ? x.p.id : '';
      return '• <b>' + esc(x.p.name) + '</b> (' + esc(P.tier(x.p) || 'RoamWise') + ', ' + esc(x.here ? A().t('stayHere', null, L) : A().t('stayNear', { k: x.km, z: x.zone || x.p.zone || '' }, L)) + ') '
        + (id ? '<a href="/stays/" onclick="if(typeof rwListOpen===\'function\'){rwListOpen(\'' + id + '\');return false}">' + esc(A().t('book', null, L)) + ' →</a>' : '');
    }).join('<br>');
  }
  function village(v, L) {
    var P = root.RWVillagePlan, G = root.RWRegionGuide, a = A(), pur = P.purposes(v)[0], plan = P.plan(v, pur, L), g = G ? G.guide(v, L) : null, out = [];
    out.push('<b>🏔 ' + esc(v.n) + (v.hi ? ' · ' + esc(v.hi) : '') + '</b> · ' + esc(where(v, L)) + '<br><small>' + v.tags.map(function (k) { return esc(a.t(k, null, L)); }).join(' · ') + '</small>');
    out.push('<b>🚆 ' + esc(a.t('reach', null, L)) + '</b><br>' + plan.arrive.map(function (x) { return '• ' + esc(x); }).join('<br>'));
    out.push('<b>🗓 ' + esc(a.t('best', null, L)) + '</b>: ' + esc(plan.season.best) + ' · <b>' + esc(a.t('avoid', null, L)) + '</b>: ' + esc(plan.season.avoid));
    if (v.cl) { var wet = v.cl.p.indexOf(Math.max.apply(null, v.cl.p)); out.push('<b>🌡 ' + esc(a.t('climate', null, L)) + '</b>: ' + Math.min.apply(null, v.cl.tn) + '°C coldest-month low, ' + Math.max.apply(null, v.cl.tx) + '°C warmest-month high, wettest month ' + 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ')[wet] + ' (~' + v.cl.p[wet] + ' mm). <small>TerraClimate 1991–2020 normals.</small>'); }
    if (v.near && v.near.length) out.push('<b>⛰️ ' + esc(a.t('top', null, L)) + '</b>: ' + v.near.slice(0, 5).map(function (n) { return esc(n[1]) + ' (' + esc(n[0]) + ', ~' + Math.round(n[2]) + ' km)'; }).join(', '));
    out.push('<b>🧭 ' + esc(plan.title) + '</b><br>' + plan.days.map(function (d) { return esc(a.t('d', { n: d.day }, L) + ' · ' + d.title); }).join('<br>'));
    if (g && g.cost && g.cost.length) out.push('<b>₹ ' + esc(a.t('cost', null, L)) + '</b> <small>(' + esc(a.t('costsrc', { d: g.costChecked }, L)) + ')</small><br>' + g.cost.slice(0, 2).map(function (x) { return '• ' + esc(x); }).join('<br>'));
    if (g && g.permit) out.push('<b>📜 ' + esc(a.t('permits', null, L)) + '</b>: ' + esc(g.permit));
    out.push(stays(v, L));
    out.push('👉 ' + openLink(v, a.t('open', null, L)) + ' · <a href="' + esc(a.hostLink(v)) + '">' + esc(a.t('hostShort', null, L)) + '</a><br><small>' + esc(a.t('basis', null, L)) + '</small>');
    return out.join('<br><br>');
  }
  function which(list, L) {
    return 'There is more than one <b>' + esc(list[0].n) + '</b> in the RoamWise Village Atlas. Which one do you mean?<br>' + list.slice(0, 6).map(function (v) { return '• ' + openLink(v, v.n + ' · ' + where(v, L)); }).join('<br>');
  }
  function listAnswer(it, L) {
    return Promise.all(it.regs.map(function (r) { return A().region(r); })).then(function (lists) {
      var pool = [].concat.apply([], lists).filter(function (v) { return (!it.pur || v.tags.indexOf(it.pur) >= 0) && (!it.st || v.st === it.st); });
      pool.sort(function (a, b) { return (b.known ? 1 : 0) - (a.known ? 1 : 0) || b.s - a.s; });
      if (!pool.length) return 'I found no matching villages in the RoamWise Village Atlas for that. Try another region or purpose in the <a href="/#rwVillageCorner">Village Corner</a>.';
      var head = (it.pur ? A().t(it.pur, null, L) + ' · ' : '') + it.regs.map(function (r) { return A().t(r, null, L); }).join(' + ');
      return '<b>🏡 ' + esc(head) + '</b>: ' + pool.length.toLocaleString('en-IN') + ' villages in the RoamWise Village Atlas. A few to start with:<br>'
        + pool.slice(0, 6).map(function (v) { return '• ' + openLink(v, v.n) + ' · ' + esc(where(v, L)) + (root.RWVillagePartners && root.RWVillagePartners.near(v, { max: 25 }).length ? ' · 🏡 partner stay nearby' : ''); }).join('<br>')
        + '<br><br>Tap a village for how to reach, climate, attractions, costs and a ready itinerary. <a href="/#rwVillageCorner">Browse all in Village Corner →</a><br><small>' + esc(A().t('basis', null, L)) + '</small>';
    });
  }
  function lang(text) { return /[ऀ-ॿ]/.test(String(text || '')) ? 'hi' : (A() ? A().lang() : 'en'); }
  /* Synchronous answer for tests and for the hook once the index is loaded: html string, a Promise, or null. */
  function answer(text) {
    var it = intent(text), L = lang(text); if (!it || !A() || !root.RWVillagePlan) return null;
    if (it.type === 'list') return listAnswer(it, L);
    if (!index) { preload(); return null; }
    var f = findNames(text, it.explicit); if (!f) return null;
    if (f.list.length === 1 && root.RWVillageTaste) root.RWVillageTaste.record('village', f.list[0]);
    return f.list.length > 1 ? which(f.list, L) : village(f.list[0], L);
  }
  /* copilotSend pre-answer hook (via rwTuskPreAnswer). true = handled. */
  function reply(bubble, intents, text) {
    var a; try { a = answer(text); } catch (e) { a = null; }
    if (!a) return false;
    intents.smalltalk = 'village'; intents._noGenericActions = true;
    Promise.resolve(a).then(function (html) { if (typeof root.cpFinish === 'function') root.cpFinish(bubble, html, intents, text); else bubble.innerHTML = html; });
    return true;
  }
  /* AI grounding: adds the village's computed facts to the guide context, only for a unique name match. */
  function ground(dest, base) {
    if (!dest || !A()) return base;
    var wait = new Promise(function (r) { root.setTimeout(r, 1200); });
    return Promise.all([base, Promise.race([load(), wait])]).then(function (res) {
      var g = res[0], f = findNames(dest, true); if (!f || f.list.length !== 1) return g;
      var v = f.list[0], plan = root.RWVillagePlan.plan(v, root.RWVillagePlan.purposes(v)[0], 'en');
      var ctx = 'RoamWise Village Atlas (computed from GeoNames open data; straight-line distances; RoamWise has not visited every village): ' + v.n + ', ' + where(v, 'en') + '. '
        + plan.arrive.join('. ') + '. Best ' + plan.season.best + '; avoid ' + plan.season.avoid + '. '
        + (v.near && v.near.length ? 'Mapped nearby: ' + v.near.slice(0, 5).map(function (n) { return n[1] + ' (' + n[0] + ', ~' + Math.round(n[2]) + ' km)'; }).join(', ') + '. ' : '')
        + (v.cl ? 'Climate normals: lows to ' + Math.min.apply(null, v.cl.tn) + '°C, highs to ' + Math.max.apply(null, v.cl.tx) + '°C. ' : '')
        + 'Do not invent hotels, prices or road conditions.';
      return Object.assign({}, g || {}, { _rwAtlasContext: ((g && g._rwAtlasContext ? g._rwAtlasContext + ' ' : '') + ctx).slice(0, 1800) });
    });
  }
  var api = { intent: intent, answer: answer, reply: reply, ground: ground, load: load, preload: preload, _build: build };
  root.RWVillageTusk = api;
  if (root.addEventListener) root.addEventListener('load', function () { root.setTimeout(function () { (root.requestIdleCallback || function (f) { f(); })(preload); }, 8000); });
})(typeof window !== 'undefined' ? window : globalThis);
