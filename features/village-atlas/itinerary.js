/* Village itineraries for remote work, destination weddings and treks — built ONLY from the village's
   atlas facts (elevation, nearest railhead/airport/town, mapped peaks/passes/lakes/temples nearby).
   No invented hotels, prices, roads or timings. Every plan ends with a "verify before booking" list,
   because RoamWise has not visited each village. Pure + deterministic; unit-tested in Node. */
(function (root) {
  'use strict';
  var KIND_HI = { peak: 'चोटी', mountain: 'पर्वत', pass: 'दर्रा', glacier: 'हिमनद', lake: 'झील', waterfall: 'झरना', temple: 'मंदिर', spring: 'जलस्रोत', cave: 'गुफा', monument: 'स्मारक', valley: 'घाटी', forest: 'वन' };
  function km(x) { return x == null ? '?' : Math.round(x) + ' km'; }
  function season(v) {
    var e = v.e || 0, hi = v.r === 'northeast';
    if (v.r === 'ladakh') return { best: 'June–September', avoid: 'October–May: extreme cold, passes may close', hiBest: 'जून–सितंबर', hiAvoid: 'अक्टूबर–मई: भीषण ठंड, दर्रे बंद हो सकते हैं' };
    if (e >= 2600) return { best: 'May–June and late September–October', avoid: 'December–March: heavy snow likely; July–August: monsoon landslides', hiBest: 'मई–जून और सितंबर के अंत से अक्टूबर', hiAvoid: 'दिसंबर–मार्च: भारी बर्फ़ संभव; जुलाई–अगस्त: मानसून में भूस्खलन' };
    if (hi) return { best: 'October–April', avoid: 'June–September: heavy monsoon rain', hiBest: 'अक्टूबर–अप्रैल', hiAvoid: 'जून–सितंबर: भारी मानसूनी बारिश' };
    return { best: 'March–June and late September–November', avoid: 'July–August: monsoon landslides on hill roads', hiBest: 'मार्च–जून और सितंबर के अंत से नवंबर', hiAvoid: 'जुलाई–अगस्त: पहाड़ी सड़कों पर भूस्खलन' };
  }
  function acclimatise(v) { return (v.e || 0) >= 2700; }
  function nearOf(v, kinds) { return (v.near || []).filter(function (n) { return kinds.indexOf(n[0]) >= 0; }); }
  function arrive(v, hi) {
    var a = [];
    if (v.air) a.push(hi ? 'नज़दीकी हवाई अड्डा: ' + v.air[0] + ' (~' + km(v.air[1]) + ' सीधी दूरी)' : 'Nearest airport: ' + v.air[0] + ' (~' + km(v.air[1]) + ' straight-line)');
    if (v.rail) a.push(hi ? 'नज़दीकी रेलवे स्टेशन: ' + v.rail[0] + ' (~' + km(v.rail[1]) + ')' : 'Nearest railhead: ' + v.rail[0] + ' (~' + km(v.rail[1]) + ')');
    if (v.town) a.push(hi ? 'नज़दीकी कस्बा (ATM, दवा, ईंधन): ' + v.town[0] + ' (~' + km(v.town[1]) + ')' : 'Nearest town for ATM, pharmacy, fuel: ' + v.town[0] + ' (~' + km(v.town[1]) + ')');
    return a;
  }
  function day(n, title, items) { return { day: n, title: title, items: items }; }
  var VERIFY = {
    'remote-work': ['Mobile signal and broadband at the exact homestay (ask for a speed test screenshot)', 'Power backup (inverter/solar) and a proper desk and chair',
      'Monthly rate in writing, including meals and laundry', 'Nearest clinic and the road status in monsoon'],
    'remote-workHi': ['ठीक उसी होमस्टे पर मोबाइल नेटवर्क और ब्रॉडबैंड (स्पीड-टेस्ट का स्क्रीनशॉट माँगें)', 'पावर बैकअप (इन्वर्टर/सोलर) और ठीक-ठाक मेज़-कुर्सी',
      'भोजन और कपड़े धुलाई सहित मासिक दर लिखित में', 'नज़दीकी क्लिनिक और मानसून में सड़क की स्थिति'],
    wedding: ['Venue capacity, rooms and parking for guests', 'Permission from the gram panchayat and, in forest areas, the forest department',
      'Tent, power, water and waste plan; noise and fire rules', 'Road access for guests’ vehicles and a weather back-up date'],
    weddingHi: ['मेहमानों के लिए स्थान की क्षमता, कमरे और पार्किंग', 'ग्राम पंचायत और वन क्षेत्र में वन विभाग की अनुमति',
      'टेंट, बिजली, पानी और कचरे की योजना; शोर और आग के नियम', 'मेहमानों की गाड़ियों के लिए सड़क और मौसम के लिए वैकल्पिक तिथि'],
    trek: ['Hire a registered local guide; check forest/protected-area permits', 'Current trail and snow status from the local forest office',
      'Emergency plan: nearest road head, clinic and phone coverage', 'Leave your route with your host before setting out'],
    trekHi: ['पंजीकृत स्थानीय गाइड लें; वन/संरक्षित क्षेत्र की अनुमति देखें', 'स्थानीय वन कार्यालय से रास्ते और बर्फ़ की ताज़ा स्थिति',
      'आपात योजना: नज़दीकी सड़क, क्लिनिक और फ़ोन नेटवर्क', 'निकलने से पहले अपना रास्ता मेज़बान को बताकर जाएँ']
  };
  /* plan(village, purpose, lang) → {title, days[], arrive[], season, verify[], basis} */
  function plan(v, purpose, lang) {
    var hi = lang === 'hi', name = v.n, s = season(v), days = [], acc = acclimatise(v);
    var sights = nearOf(v, ['peak', 'pass', 'glacier', 'lake', 'waterfall', 'mountain', 'valley', 'spring', 'cave']);
    var temples = nearOf(v, ['temple', 'monument']);
    function sightLine(x) { return x[1] + ' (' + (hi ? KIND_HI[x[0]] || x[0] : x[0]) + ', ~' + km(x[2]) + ')'; }
    if (purpose === 'remote-work') {
      days.push(day(1, hi ? 'पहुँचना और बसना' : 'Arrive and settle in', [hi ? name + ' पहुँचें; ' + (v.rail ? v.rail[0] + ' से आगे सड़क मार्ग' : 'सड़क मार्ग') : 'Reach ' + name + (v.rail ? ' by road onward from ' + v.rail[0] : ' by road'), hi ? 'होमस्टे में नेटवर्क और बिजली ख़ुद जाँचें' : 'Test the signal and power at your homestay yourself']));
      if (acc) days.push(day(2, hi ? 'आराम और ऊँचाई के अनुकूल होना' : 'Rest and acclimatise', [hi ? (v.e + ' मीटर पर पहला दिन हल्का रखें') : 'Keep the first full day light at ' + v.e + ' m']));
      days.push(day(days.length + 1, hi ? 'काम का दिनचर्या-सप्ताह' : 'Work-week rhythm', [hi ? 'सुबह गहरा काम, दोपहर बाद गाँव की सैर' : 'Deep work in the morning, village walk after lunch'].concat(
        temples.slice(0, 1).map(function (t) { return hi ? 'शाम: ' + sightLine(t) : 'Evening: ' + sightLine(t); }))));
      days.push(day(days.length + 1, hi ? 'सप्ताहांत' : 'Weekend', sights.slice(0, 2).map(function (x) { return (hi ? 'दिन की सैर: ' : 'Day outing: ') + sightLine(x); }).concat(
        v.town ? [(hi ? 'ज़रूरी सामान: ' : 'Supplies run: ') + v.town[0]] : [])));
    } else if (purpose === 'wedding') {
      days.push(day(1, hi ? 'मेहमानों का आगमन' : 'Guests arrive', [hi ? 'मेहमान ' + (v.rail ? v.rail[0] : v.town ? v.town[0] : 'नज़दीकी स्टेशन') + ' से साझा गाड़ियों में' : 'Guests travel in shared vehicles from ' + (v.rail ? v.rail[0] : v.town ? v.town[0] : 'the nearest railhead'), hi ? 'शाम: स्वागत और स्थानीय भोजन' : 'Evening: welcome and local food']));
      days.push(day(2, hi ? 'हल्दी, मेहँदी और गाँव' : 'Haldi, mehendi and the village', [hi ? 'सुबह की रस्में खुले आँगन में' : 'Morning rituals in an open courtyard'].concat(
        sights.slice(0, 1).map(function (x) { return (hi ? 'दोपहर: फ़ोटो के लिए ' : 'Afternoon photos at ') + sightLine(x); }))));
      days.push(day(3, hi ? 'विवाह' : 'Wedding day', [hi ? 'फेरे दिन के उजाले में (पहाड़ों में शाम जल्दी ठंडी होती है)' : 'Pheras in daylight — hill evenings turn cold early'].concat(
        temples.slice(0, 1).map(function (t) { return (hi ? 'आशीर्वाद: ' : 'Blessings at ') + sightLine(t); }))));
      days.push(day(4, hi ? 'विदाई' : 'Departure', [hi ? 'दोपहर से पहले निकलें ताकि पहाड़ी सड़क रोशनी में पार हो' : 'Leave before noon so hill roads are driven in daylight']));
    } else {
      days.push(day(1, hi ? 'सड़क-शीर्ष तक' : 'To the road head', [hi ? name + ' पहुँचें और स्थानीय गाइड से मिलें' : 'Reach ' + name + ' and meet your local guide']));
      if (acc) days.push(day(2, hi ? 'अनुकूलन सैर' : 'Acclimatisation walk', [hi ? 'छोटी चढ़ाई, फिर नीचे सोएँ' : 'Short climb, sleep lower — you are at ' + v.e + ' m']));
      (sights.length ? sights.slice(0, 3) : [[hi ? 'आसपास की धार' : 'ridge', hi ? 'गाँव के ऊपर की धार' : 'the ridge above the village', null]]).forEach(function (x) {
        days.push(day(days.length + 1, (hi ? 'दिन की चढ़ाई: ' : 'Day hike: ') + x[1], [x[2] != null ? (hi ? 'सीधी दूरी ~' + km(x[2]) + ' — असली रास्ता लंबा होगा' : '~' + km(x[2]) + ' straight-line — the trail will be longer') : (hi ? 'गाइड के साथ रास्ता तय करें' : 'Agree the route with your guide')]));
      });
      days.push(day(days.length + 1, hi ? 'वापसी' : 'Return', [hi ? 'सुबह जल्दी उतरें; दोपहर बाद मौसम बदलता है' : 'Descend early; mountain weather turns after noon']));
    }
    var titles = { 'remote-work': hi ? 'वर्केशन: ' : 'Workation: ', wedding: hi ? 'डेस्टिनेशन वेडिंग: ' : 'Destination wedding: ', trek: hi ? 'ट्रेक: ' : 'Trek: ' };
    return {
      title: (titles[purpose] || titles.trek) + name, purpose: purpose, days: days, arrive: arrive(v, hi),
      season: hi ? { best: s.hiBest, avoid: s.hiAvoid } : { best: s.best, avoid: s.avoid },
      verify: VERIFY[(purpose === 'remote-work' || purpose === 'wedding' ? purpose : 'trek') + (hi ? 'Hi' : '')],
      basis: hi ? 'यह योजना खुले नक्शा-डेटा (GeoNames) की ऊँचाई और आसपास के स्थानों से बनी है; दूरियाँ सीधी रेखा में हैं। RoamWise ने हर गाँव का दौरा नहीं किया है।'
        : 'Built from open map data (GeoNames): elevation and nearby mapped places; distances are straight-line. RoamWise has not visited every village.'
    };
  }
  function purposes(v) { var p = []; if (v.tags.indexOf('remote-work') >= 0) p.push('remote-work'); if (v.tags.indexOf('wedding') >= 0) p.push('wedding'); p.push('trek'); return p; }
  var api = { plan: plan, purposes: purposes, season: season, KIND_HI: KIND_HI };
  root.RWVillagePlan = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
