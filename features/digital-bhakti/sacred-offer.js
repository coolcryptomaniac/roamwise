/* Sacred travel → Digital Bhakti offer engine (pure, shared by the planner, Ailon Tusk and /bhakti/).
   Data: itinerary-library/data/sacred-temples.json (mirrored to R2 with the itinerary library).
   match(text) finds famous Hindu temples a trip touches; offer() turns one into an honest, priced
   RoamWise Digital Bhakti suggestion using the live catalogue prices (features/digital-bhakti/catalog.js).
   It never claims to be the temple's own puja, and always points to the temple's official site for real puja. */
(function (root) {
  'use strict';
  var INTENT = /\b(temple|mandir|darshan|pilgrim\w*|yatra|dham|jyotirling\w*|spiritual|religious|devotion\w*|puja|pooja|aarti|bhakti|tirth|teerth|shrine)\b|मंदिर|दर्शन|यात्रा|धाम|तीर्थ|पूजा|आरती|भक्ति|ज्योतिर्लिंग/i;
  // What we suggest per deity. Programme ids come from catalog.js; prices are read live from it.
  var PLAN = {
    shiva: { product: 'bhakti_parthiv', en: 'Parthiv Shiva pooja with 108 nama-japa and Shiva aarti', hi: 'पार्थिव शिव पूजा, 108 नाम-जप और शिव आरती' },
    hanuman: { product: 'bhakti_paath', en: 'complete Hanuman Chalisa paath and aarti', hi: 'संपूर्ण हनुमान चालीसा पाठ और आरती' },
    rama: { product: 'bhakti_mantra', en: 'Shri Ram mantra japa with your sankalp', hi: 'आपके संकल्प के साथ श्री राम मंत्र-जप' },
    devi: { product: null, en: 'guided manas pooja for Maa Durga', hi: 'माँ दुर्गा की मार्गदर्शित मानस पूजा' },
    ganesha: { product: null, en: 'guided manas pooja for Shri Ganesha', hi: 'श्री गणेश की मार्गदर्शित मानस पूजा' },
    vishnu: { product: null, en: 'guided manas pooja for Shri Hari', hi: 'श्री हरि की मार्गदर्शित मानस पूजा' }
  };
  var data = null, loading = null;
  function norm(s) { return String(s || '').toLowerCase().replace(/[‐-―]/g, '-'); }
  function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
  function hit(text, place) {
    var p = norm(place);
    if (/[ऀ-ॿ]/.test(p)) return text.indexOf(p) >= 0; // Devanagari has no \b word boundary
    return new RegExp('(^|[^a-z])' + esc(p) + '($|[^a-z])').test(text);
  }
  function validate(d) {
    if (!d || d.version !== 1 || !Array.isArray(d.temples)) throw new Error('sacred map: bad file');
    d.temples.forEach(function (t) {
      if (!/^[a-z0-9-]{2,40}$/.test(t.id) || !PLAN[t.deity] || !Array.isArray(t.places) || !t.places.length) throw new Error('sacred map: bad temple ' + t.id);
      if (t.official && !/^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/[^\s"<>]*)?$/i.test(t.official.url)) throw new Error('sacred map: bad official link ' + t.id);
    });
    return d;
  }
  /* match(text, {intent, max}) → temples, most specific first. City-level entries need spiritual intent. */
  function match(text, opts) {
    var o = opts || {}, s = norm(text).slice(0, 4000), intent = o.intent === true || INTENT.test(s), out = [];
    if (!data || !s) return out;
    data.temples.forEach(function (t) {
      if (t.strength === 'city' && !intent) return;
      var best = 0; t.places.forEach(function (p) { if (hit(s, p)) best = Math.max(best, p.length); });
      if (best) out.push({ t: t, score: best + (t.strength === 'pilgrimage' ? 100 : 0) });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    var seen = {}; // one offer per mandir+deity, so "Kedarnath + Badrinath" gives two, not duplicates
    return out.filter(function (x) { var k = x.t.deity + x.t.mandir; if (seen[k]) return false; seen[k] = true; return true; }).slice(0, o.max || 2).map(function (x) { return x.t; });
  }
  /* The web site serves /bhakti/; inside an app wrapper (file://, capacitor://, localhost) link to the live site. */
  function siteBase() {
    var l = root.location; if (!l) return 'https://roamwise.co.in/';
    return /^https?:$/.test(l.protocol) && /(^|\.)roamwise\.(co\.in|tech)$|\.pages\.dev$|^127\.0\.0\.1$/.test(l.hostname) ? l.origin + '/' : 'https://roamwise.co.in/';
  }
  function product(id) { var B = root.RWBhakti; return id && B && B.product ? B.product(id) : null; }
  /* offer(temple, lang) → plain data for any renderer (no HTML). */
  function offer(t, lang) {
    var hi = lang === 'hi', plan = PLAN[t.deity], p = product(plan.product), entry = product('bhakti_aarti');
    var q = new URLSearchParams({ mandir: t.mandir, deity: t.deity, for: t.id }); if (p) q.set('product', p.id);
    return {
      id: t.id, deity: t.deity, mandir: t.mandir,
      title: hi ? t.hi + ' यात्रा के लिए डिजिटल भक्ति' : 'Digital Bhakti for your ' + t.en + ' yatra',
      body: (hi ? 'RoamWise के 3-D/VR मंदिर में ' + plan.hi + ' — हिंदी/अंग्रेज़ी आवाज़, घंटा, आरती और फूल। '
        : 'In RoamWise’s 3-D/VR mandir: ' + plan.en + ', with Hindi/English voice, bell, aarti and flowers. '),
      price: p ? (hi ? '₹' + p.price + ' एक बार · 5-उपचार पूजा निःशुल्क' : '₹' + p.price + ' one-time · 5-offering pooja free')
        : (hi ? '5-उपचार पूजा निःशुल्क · 16-उपचार पूजा ₹' + (entry ? entry.price : 30) + ' से' : '5-offering pooja free · 16-offering pooja from ₹' + (entry ? entry.price : 30)),
      href: new URL('bhakti/?' + q.toString() + '#mandir', siteBase()).href,
      disclaimer: hi ? 'RoamWise की डिजिटल सामग्री — ' + t.hi + ' या उसके ट्रस्ट से संबद्ध नहीं। असली पूजा/दर्शन केवल आधिकारिक साइट पर बुक करें।'
        : 'RoamWise digital content — not affiliated with ' + t.en + ' or its trust. Book real puja or darshan only on the official site.',
      official: t.official || null
    };
  }
  function load(url, fetcher) {
    if (data) return Promise.resolve(data);
    if (loading) return loading;
    var f = fetcher || (root.fetch && root.fetch.bind(root));
    if (!f) return Promise.reject(new Error('no fetch'));
    var src = url || (root.document ? new URL('itinerary-library/data/sacred-temples.json', siteBase()).href : '/itinerary-library/data/sacred-temples.json');
    loading = f(src, { cache: 'force-cache', credentials: 'omit' })
      .then(function (r) { if (!r.ok) throw new Error('sacred map ' + r.status); return r.json(); })
      .then(function (d) { data = validate(d); return data; }, function (e) { loading = null; throw e; });
    return loading;
  }
  var api = { load: load, use: function (d) { data = validate(d); return api; }, match: match, offer: offer, find: function (id) { return data && data.temples.find(function (t) { return t.id === id; }) || null; },
    INTENT: INTENT, PLAN: PLAN, get ready() { return !!data; } };
  root.RWSacredOffer = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
