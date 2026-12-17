/* Village Atlas core: data loading (itinerary-library/villages, mirrored to R2), photos, the labelled
   illustration and the shared English/Hindi strings. Used by the Village Corner rail (corner.js), the
   village popup (popup.js) and Ailon Tusk's village answers (tusk.js). No UI of its own. */
(function (W) {
  'use strict';
  var D = W.document, REGIONS = ['kumaon', 'garhwal', 'himachal', 'northeast', 'ladakh'];
  var cache = {}, manifestP = null, photosP = null, photos = null;
  var T = {
    en: { kicker: 'VILLAGE CORNER · STAY · WORK · WED · TREK', title: '{n} Himalayan villages to discover', all: 'All', 'remote-work': 'Remote work', wedding: 'Weddings', trek: 'Trekking',
      'less-visited': 'Less-visited', search: 'Search a village or district', kumaon: 'Kumaon', garhwal: 'Garhwal', himachal: 'Himachal', northeast: 'North East', ladakh: 'Ladakh',
      plan: 'Plan with Ailon', tusk: 'Ask Ailon Tusk', map: 'Map ↗', guide: 'Full guide ↗', all: 'Explore all villages →', elev: '{e} m', best: 'Best time', avoid: 'Avoid', verify: 'Verify before you book',
      illus: 'Illustration: no licensed photo of this village yet.', photo: 'Photo', snow: 'Snow line', temple: 'Temple nearby', none: 'No villages match. Try another filter.',
      count: '{m} of {t} villages', d: 'Day {n}', reach: 'How to reach', top: 'Attractions', climate: 'Climate', culture: 'Culture', permits: 'Permits', cost: 'Cost guide',
      plans: 'Itineraries', away: 'taken ~{k} km away', clsrc: 'Monthly normals 1991–2020 from TerraClimate (~4 km grid): a ridge-top or valley-floor village can differ by a few degrees.',
      noclimate: 'Monthly climate data arrives with the next atlas refresh.', hi: 'High', lo: 'Low', rain: 'Rain', months: 'JFMAMJJASOND',
      noattr: 'No named peaks, passes, lakes or temples are mapped within 20 km yet. Your host will know the local walks.',
      tap: 'Tap to open', close: 'Close', enlarge: 'Tap photo to enlarge', costsrc: 'Regional, RoamWise research {d}', culturesrc: 'Regional: {a}',
      hostT: 'Run a homestay in {n}?', hostB: 'List it free: register online, sign the RoamWise MOU and start receiving guest enquiries.', hostGo: 'List my homestay →',
      hostShort: 'List your homestay free', stayT: 'Stay with a RoamWise partner', stayBadge: 'Partner stay nearby', stayNear: '~{k} km away (from {z})', stayHere: 'In this village', book: 'View & book',
      curated: 'Homestays our team noted here', unverified: 'not yet verified by RoamWise', alt: 'Altitude', rail: 'Railhead', airport: 'Airport', town: 'Town', snowy: 'Snow likely in winter',
      foryou: '✨ For you', because: 'Because you like {x}', basis: 'Built from open map data (GeoNames); distances are straight-line. RoamWise has not visited every village.', open: 'Open in Village Corner' },
    hi: { kicker: 'गाँव कोना · रहना · काम · विवाह · ट्रेक', title: 'खोजने के लिए {n} हिमालयी गाँव', all: 'सभी', 'remote-work': 'रिमोट वर्क', wedding: 'विवाह', trek: 'ट्रेकिंग',
      'less-visited': 'कम देखे गए', search: 'गाँव या ज़िला खोजें', kumaon: 'कुमाऊँ', garhwal: 'गढ़वाल', himachal: 'हिमाचल', northeast: 'पूर्वोत्तर', ladakh: 'लद्दाख',
      plan: 'Ailon से योजना', tusk: 'Ailon Tusk से पूछें', map: 'नक्शा ↗', guide: 'पूरी जानकारी ↗', all: 'सभी गाँव देखें →', elev: '{e} मी', best: 'सबसे अच्छा समय', avoid: 'बचें', verify: 'बुकिंग से पहले जाँचें',
      illus: 'चित्रण: इस गाँव की लाइसेंस-युक्त फ़ोटो अभी नहीं है।', photo: 'फ़ोटो', snow: 'बर्फ़ीला क्षेत्र', temple: 'पास में मंदिर', none: 'कोई गाँव नहीं मिला। दूसरा फ़िल्टर चुनें।',
      count: '{t} में से {m} गाँव', d: 'दिन {n}', reach: 'कैसे पहुँचें', top: 'आकर्षण', climate: 'मौसम', culture: 'संस्कृति', permits: 'परमिट', cost: 'ख़र्च',
      plans: 'यात्रा योजनाएँ', away: 'लगभग {k} km दूर ली गई', clsrc: 'TerraClimate (~4 km ग्रिड) के 1991–2020 मासिक औसत: धार या घाटी के गाँव में कुछ डिग्री का अंतर हो सकता है।',
      noclimate: 'मासिक मौसम आँकड़े अगले अपडेट में आएँगे।', hi: 'अधिकतम', lo: 'न्यूनतम', rain: 'वर्षा', months: 'जफमअमजजअसअनद',
      noattr: '20 km के भीतर कोई नामित चोटी, दर्रा, झील या मंदिर अभी नक्शे पर नहीं। स्थानीय रास्ते आपके मेज़बान जानते होंगे।',
      tap: 'खोलने के लिए छुएँ', close: 'बंद करें', enlarge: 'बड़ा देखने के लिए फ़ोटो छुएँ', costsrc: 'क्षेत्रीय, RoamWise शोध {d}', culturesrc: 'क्षेत्रीय: {a}',
      hostT: '{n} में होमस्टे चलाते हैं?', hostB: 'निःशुल्क जोड़ें: ऑनलाइन पंजीकरण करें, RoamWise MOU पर हस्ताक्षर करें और मेहमानों की पूछताछ पाएँ।', hostGo: 'मेरा होमस्टे जोड़ें →',
      hostShort: 'अपना होमस्टे निःशुल्क जोड़ें', stayT: 'RoamWise पार्टनर के साथ ठहरें', stayBadge: 'पास में पार्टनर स्टे', stayNear: 'लगभग {k} km दूर ({z} से)', stayHere: 'इसी गाँव में', book: 'देखें और बुक करें',
      curated: 'हमारी टीम द्वारा दर्ज होमस्टे', unverified: 'RoamWise द्वारा अभी सत्यापित नहीं', alt: 'ऊँचाई', rail: 'रेलवे', airport: 'हवाई अड्डा', town: 'कस्बा', snowy: 'सर्दी में बर्फ़ संभव',
      foryou: '✨ आपके लिए', because: 'क्योंकि आपको {x} पसंद है', basis: 'खुले नक्शा आँकड़ों (GeoNames) से बना; दूरियाँ सीधी रेखा में हैं। RoamWise हर गाँव नहीं गया है।', open: 'गाँव कोने में खोलें' }
  };
  function lang() { try { return (typeof W.rwLang === 'function' ? W.rwLang() : D.documentElement.lang || 'en').indexOf('hi') === 0 ? 'hi' : 'en'; } catch (e) { return 'en'; } }
  function t(k, v, L) { var s = (T[L || lang()][k] || T.en[k] || k); Object.keys(v || {}).forEach(function (x) { s = s.split('{' + x + '}').join(v[x]); }); return s; }
  function el(tag, cls, text) { var e = D.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function base() {
    if (W.RW_ATLAS_BASE) return W.RW_ATLAS_BASE; var l = W.location;
    return /^https?:$/.test(l.protocol) && /(^|\.)roamwise\.(co\.in|tech)$|\.pages\.dev$|^127\.0\.0\.1$|^localhost$/.test(l.hostname) ? l.origin + '/itinerary-library/villages/' : 'https://roamwise.co.in/itinerary-library/villages/';
  }
  function getJSON(name) { return fetch(base() + name, { credentials: 'omit' }).then(function (r) { if (!r.ok) throw new Error(name + ' ' + r.status); return r.json(); }); }
  function manifest() { if (!manifestP) manifestP = getJSON('manifest.json').then(function (m) { if (m.schema !== 1) throw new Error('atlas schema'); return m; }); return manifestP; }
  function loadPhotos() {
    if (!photosP) photosP = manifest().then(function (m) { return m.photos ? getJSON(m.photos) : null; }).then(function (p) { photos = p; return p; }, function () { return null; });
    return photosP;
  }
  function region(key) {
    if (key === 'all') return Promise.all(REGIONS.map(region)).then(function (lists) { return [].concat.apply([], lists); });
    if (!cache[key]) cache[key] = getJSON(key + '.json').then(function (d) {
      if (d.schema !== 1 || !Array.isArray(d.villages)) throw new Error('atlas schema');
      return d.villages.slice().sort(function (a, b) { return (b.known ? 1 : 0) - (a.known ? 1 : 0) || b.s - a.s; });
    });
    return cache[key];
  }
  function byId(id) { return region('all').then(function (all) { for (var i = 0; i < all.length; i++) if (all[i].id === id) return all[i]; return null; }); }
  function photosOf(v) {
    var list = (v.photo ? [v.photo] : []).concat((photos && photos.photos && photos.photos[v.id]) || []);
    return list.map(function (p) {
      var src = p.r2 && W.RW_MEDIA_BASE ? W.RW_MEDIA_BASE.replace(/\/?$/, '/') + p.r2 : p.t || p.url;
      return /^https:\/\//.test(src || '') ? { src: src, credit: (p.a || p.credit || '') + ' · ' + (p.l || p.licence || ''), page: p.p || '', km: p.km } : null;
    }).filter(Boolean).slice(0, 10);
  }
  /* A labelled illustration from the village's own numbers: ridges rise with elevation, snow above 2,200 m. */
  function seed(s) { var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return function () { h = Math.imul(h ^ (h >>> 15), 2246822507); h ^= h >>> 13; return ((h >>> 0) % 1000) / 1000; }; }
  function scene(v, w, h) {
    var r = seed(v.id), u = String(v.id).replace(/[^a-z0-9]/gi, ''), sky = { northeast: ['#1d4d5f', '#f2c48d'], ladakh: ['#2a5fa8', '#e9d7b9'], himachal: ['#30558c', '#f3b98a'], garhwal: ['#27466e', '#f0a978'], kumaon: ['#3a3f78', '#f4b07b'] }[v.r] || ['#2b3a67', '#f2a37a'];
    var layers = '', cols = ['#2c3f5c', '#24344b', '#1b293a', '#132030'], snow = (v.e || 0) >= 2200;
    for (var L = 0; L < 4; L++) {
      var y0 = h * (0.42 + L * 0.13), amp = h * (0.18 - L * 0.03) * Math.min(1.4, (v.e || 1500) / 2000), d = 'M0 ' + h + ' L0 ' + y0.toFixed(1), x = 0;
      while (x < w) { x += w / (6 + L * 3) * (0.6 + r()); d += ' L' + x.toFixed(1) + ' ' + (y0 - amp * r()).toFixed(1); }
      d += ' L' + w + ' ' + h + ' Z'; layers += '<path class="L' + L + '" d="' + d + '" fill="' + cols[L] + '"/>';
      if (L === 0 && snow) layers += '<clipPath id="c' + u + '"><rect width="' + w + '" height="' + (y0 - amp * 0.35).toFixed(1) + '"/></clipPath><path d="' + d + '" fill="#fff" opacity=".55" clip-path="url(#c' + u + ')"/>';
    }
    var houses = ''; for (var i = 0; i < 5; i++) { var hx = w * (0.18 + r() * 0.64), hy = h * (0.8 + r() * 0.1); houses += '<rect x="' + hx.toFixed(1) + '" y="' + hy.toFixed(1) + '" width="' + (w * 0.025).toFixed(1) + '" height="' + (h * 0.03).toFixed(1) + '" fill="#e8c38a" opacity=".85"/>'; }
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="s' + u + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="' + sky[0] + '"/><stop offset="1" stop-color="' + sky[1] + '"/></linearGradient></defs><rect width="' + w + '" height="' + h + '" fill="url(#s' + u + ')"/><circle cx="' + (w * (0.2 + r() * 0.6)).toFixed(1) + '" cy="' + (h * 0.22).toFixed(1) + '" r="' + (h * 0.06).toFixed(1) + '" fill="#fff3d0" opacity=".8"/>' + layers + houses + '</svg>';
  }
  function svgURI(v, w, h) { return 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(scene(v, w, h)) + '")'; }
  /* The partner sign-up page, pre-filled with the village so the host does not retype it. */
  function hostLink(v) {
    var q = 'source=village&village=' + encodeURIComponent(v.id) + '&place=' + encodeURIComponent(v.n) + (v.d ? '&district=' + encodeURIComponent(v.d) : '');
    return '/partner/join/?' + q;
  }
  function mapLink(v) { return 'https://www.openstreetmap.org/?mlat=' + v.la + '&mlon=' + v.lo + '#map=14/' + v.la + '/' + v.lo; }
  function plan(v) {
    var i = D.getElementById('destInput');
    if (i) { i.value = v.n + ', ' + (v.d ? v.d + ', ' : '') + 'India'; i.dispatchEvent(new Event('input', { bubbles: true })); }
    if (typeof W.tabGo === 'function') W.tabGo('plan');
    if (typeof W.runSearch === 'function') W.runSearch();
  }
  W.RWVillageAtlas = { REGIONS: REGIONS, T: T, lang: lang, t: t, el: el, base: base, getJSON: getJSON, manifest: manifest, loadPhotos: loadPhotos, region: region, byId: byId,
    photosOf: photosOf, scene: scene, svgURI: svgURI, hostLink: hostLink, mapLink: mapLink, plan: plan };
})(window);
