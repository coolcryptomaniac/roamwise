/* Regional guide for Village Corner: culture, permits and cost ranges — per region/state, NOT per village.
   Culture lines are long-established, widely documented traditions; the app labels them "regional".
   Cost lines quote RoamWise's own sourced research (project docs, Oct–Nov 2026) and say where there is none.
   Update a line here and every village in that region updates; date-stamp cost changes in COST_CHECKED. */
(function (root) {
  'use strict';
  var COST_CHECKED = '2026-11';
  var UTTARAKHAND_COST = {
    en: ['Homestay rooms in these hills are commonly about ₹1,000–3,000 a night (RoamWise owner and partner quotes for Almora and Lansdowne).',
      'Month-long workation stays we found listed at about ₹16,000–50,000 (Rishikesh, Kasar Devi and Almora examples).',
      'Shared jeep or sumo seats on hill routes cost about ₹100–300 (e.g. Kathgodam–Almora, Kotdwar–Lansdowne).'],
    hi: ['इन पहाड़ों में होमस्टे कमरे आम तौर पर लगभग ₹1,000–3,000 प्रति रात (अल्मोड़ा और लैंसडाउन के मालिकों/साझेदारों के भाव)।',
      'महीने भर के वर्केशन ठहराव हमें लगभग ₹16,000–50,000 में मिले (ऋषिकेश, कसार देवी, अल्मोड़ा के उदाहरण)।',
      'पहाड़ी रास्तों पर साझा जीप/सूमो सीट लगभग ₹100–300 (जैसे काठगोदाम–अल्मोड़ा, कोटद्वार–लैंसडाउन)।']
  };
  var G = {
    kumaon: {
      culture: { en: ['Language: Kumaoni (Hindi widely spoken).', 'Festivals: Uttarayani/Ghughutiya at Makar Sankranti, Phool Dei in spring, Harela in July, the Nanda Devi fairs of Almora and Nainital in late summer, and Kumaon’s sung Baithki and Khadi Holi.',
        'Food: madua roti, bhatt ki churkani, aloo ke gutke, and Almora’s bal mithai and singori.', 'Crafts: Aipan floor and wall art; Almora copperware.',
        'Courtesy: remove shoes in homes and shrines; ask before photographing people; many villages honour Golu Devta and local devtas.'],
        hi: ['भाषा: कुमाऊँनी (हिंदी भी आम)।', 'त्योहार: मकर संक्रांति पर उत्तरायणी/घुघुतिया, बसंत में फूलदेई, जुलाई में हरेला, अल्मोड़ा-नैनीताल का नंदा देवी मेला और कुमाऊँ की बैठकी व खड़ी होली।',
        'भोजन: मडुवे की रोटी, भट्ट की चुड़कानी, आलू के गुटके, अल्मोड़ा की बाल मिठाई और सिंगौड़ी।', 'शिल्प: ऐपण कला; अल्मोड़ा के ताँबे के बर्तन।',
        'शिष्टाचार: घर और मंदिर में जूते उतारें; लोगों की फ़ोटो से पहले पूछें; कई गाँवों में गोलू देवता और स्थानीय देवताओं की मान्यता है।'] },
      permits: { en: 'Villages near the Tibet border (for example the Vyas valley above Dharchula) need an Inner Line Permit from the local SDM office.', hi: 'तिब्बत सीमा के पास के गाँवों (जैसे धारचूला के ऊपर व्यास घाटी) के लिए स्थानीय SDM कार्यालय से इनर लाइन परमिट चाहिए।' },
      cost: UTTARAKHAND_COST
    },
    garhwal: {
      culture: { en: ['Language: Garhwali (Hindi widely spoken).', 'Festivals: Phool Dei in spring, the winter Pandav Nritya dance-dramas, Uttarkashi’s Magh Mela in January, and the Nanda Devi Raj Jat pilgrimage held about every twelve years.',
        'Food: kafuli, phaanu, chainsoo, jhangora kheer and arsa.', 'Music and crafts: dhol-damau and Jagar songs; ringaal bamboo weaving and hand-spun wool.',
        'Courtesy: remove shoes in homes and shrines; ask before photographing people; respect village devta processions.'],
        hi: ['भाषा: गढ़वाली (हिंदी भी आम)।', 'त्योहार: बसंत में फूलदेई, सर्दियों का पांडव नृत्य, जनवरी में उत्तरकाशी का माघ मेला, और लगभग बारह वर्ष में होने वाली नंदा देवी राजजात।',
        'भोजन: काफुली, फाणु, चैंसू, झंगोरे की खीर और अरसा।', 'संगीत और शिल्प: ढोल-दमाऊ और जागर; रिंगाल की बुनाई और ऊनी काम।',
        'शिष्टाचार: घर और मंदिर में जूते उतारें; फ़ोटो से पहले पूछें; गाँव के देवता की डोली यात्रा का सम्मान करें।'] },
      permits: { en: 'Border valleys such as Niti and Nelong need permits from the district administration; check before you go.', hi: 'नीति और नेलंग जैसी सीमा घाटियों के लिए ज़िला प्रशासन से अनुमति चाहिए; जाने से पहले जाँचें।' },
      cost: UTTARAKHAND_COST
    },
    himachal: {
      culture: { en: ['Languages: Hindi and Pahari dialects such as Kangri, Mandeali and Kullvi; Kinnauri and Bhoti in the high valleys.', 'Festivals: Kullu Dussehra in October, Mandi Shivratri, Chamba’s Minjar in late summer, Rampur’s Lavi fair in November, and Losar in Lahaul, Spiti and Kinnaur.',
        'Food: siddu, the festive dham, madra, babru; thukpa and momos in Spiti and Kinnaur.', 'Crafts: Kullu shawls, Kinnauri caps, Chamba rumal embroidery.',
        'Courtesy: in Buddhist areas walk clockwise around stupas and ask before photographing monks; temples may restrict leather.'],
        hi: ['भाषा: हिंदी और काँगड़ी, मंडयाली, कुल्लवी जैसी पहाड़ी बोलियाँ; ऊँची घाटियों में किन्नौरी और भोटी।', 'त्योहार: अक्टूबर में कुल्लू दशहरा, मंडी शिवरात्रि, चंबा का मिंजर, नवंबर में रामपुर का लवी मेला, और लाहौल-स्पीति-किन्नौर में लोसर।',
        'भोजन: सिड्डू, धाम, मदरा, बबरू; स्पीति-किन्नौर में थुकपा और मोमो।', 'शिल्प: कुल्लू शॉल, किन्नौरी टोपी, चंबा रुमाल।',
        'शिष्टाचार: बौद्ध क्षेत्रों में स्तूप की परिक्रमा घड़ी की दिशा में करें और भिक्षुओं की फ़ोटो से पहले पूछें।'] },
      permits: { en: 'Foreign nationals need a protected-area permit for parts of Kinnaur and Spiti near the border.', hi: 'सीमा के पास किन्नौर और स्पीति के कुछ हिस्सों के लिए विदेशी नागरिकों को संरक्षित-क्षेत्र परमिट चाहिए।' },
      cost: { en: ['Workation stays we found listed at about ₹34,500–45,900 a month (Jibhi and Tirthan examples).', 'Nightly room rates vary widely by valley and season — ask hosts directly.'],
        hi: ['वर्केशन ठहराव हमें लगभग ₹34,500–45,900 प्रति माह में मिले (जीभी और तीर्थन के उदाहरण)।', 'रात के कमरे का किराया घाटी और मौसम के हिसाब से बहुत बदलता है — मेज़बान से सीधे पूछें।'] }
    },
    ladakh: {
      culture: { en: ['Language: Ladakhi; Buddhist monasteries (gompas) shape village life.', 'Festivals: monastery festivals such as Hemis in early summer, and Losar in winter.',
        'Food: thukpa, skyu, momos and butter tea.', 'Courtesy: walk clockwise around stupas and mani walls; ask before photographing monks and people.',
        'Altitude: spend about two quiet days in Leh before going higher.'],
        hi: ['भाषा: लद्दाखी; बौद्ध गोंपा गाँव के जीवन का केंद्र हैं।', 'त्योहार: गर्मियों की शुरुआत में हेमिस जैसे मठ उत्सव, और सर्दियों में लोसर।',
        'भोजन: थुकपा, स्क्यू, मोमो और बटर टी।', 'शिष्टाचार: स्तूप और मणि दीवार की परिक्रमा घड़ी की दिशा में; भिक्षुओं और लोगों की फ़ोटो से पहले पूछें।',
        'ऊँचाई: और ऊपर जाने से पहले लेह में लगभग दो दिन आराम करें।'] },
      permits: { en: 'Some areas near the border need permits; check the official Ladakh permit portal before travel.', hi: 'सीमा के पास कुछ क्षेत्रों के लिए परमिट चाहिए; यात्रा से पहले लद्दाख का आधिकारिक परमिट पोर्टल देखें।' },
      cost: null
    }
  };
  var NE = {
    'Sikkim': { en: ['People: Nepali, Bhutia and Lepcha communities.', 'Festivals: Losar, Saga Dawa, Pang Lhabsol, Dasain and Tihar.', 'Food: momos, thukpa, gundruk, sel roti, chhurpi.'],
      hi: ['समुदाय: नेपाली, भूटिया और लेप्चा।', 'त्योहार: लोसर, सागा दावा, पांग ल्हाबसोल, दशैं और तिहार।', 'भोजन: मोमो, थुकपा, गुंद्रुक, सेल रोटी, छुरपी।'],
      permit: { en: 'Permits are needed for some areas such as North Sikkim; check with Sikkim Tourism.', hi: 'उत्तर सिक्किम जैसे कुछ क्षेत्रों के लिए परमिट चाहिए; सिक्किम पर्यटन से जाँचें।' } },
    'Arunachal Pradesh': { en: ['Home to many tribes, including the Monpa, Apatani, Adi and Nyishi.', 'Festivals: Losar in Tawang, Dree of the Apatani in July, Solung of the Adi in September, Nyokum of the Nyishi in February.', 'Food: rice, bamboo shoot dishes and apong rice beer.'],
      hi: ['मोनपा, अपातानी, आदी और न्यीशी सहित कई जनजातियाँ।', 'त्योहार: तवांग में लोसर, जुलाई में अपातानी का द्री, सितंबर में आदी का सोलुंग, फ़रवरी में न्यीशी का न्योकुम।', 'भोजन: चावल, बाँस के अंकुर के व्यंजन और अपोंग।'],
      permit: { en: 'Indian visitors need an Inner Line Permit; foreign nationals need a Protected Area Permit.', hi: 'भारतीय पर्यटकों को इनर लाइन परमिट, विदेशी नागरिकों को संरक्षित क्षेत्र परमिट चाहिए।' } },
    'Meghalaya': { en: ['People: Khasi, Garo and Jaintia; Khasi and Jaintia societies are matrilineal.', 'Festivals: Shad Suk Mynsiem in spring, Behdienkhlam in July, Wangala in November.', 'Food: jadoh, doh khlieh, tungrymbai.'],
      hi: ['समुदाय: खासी, गारो और जयंतिया; खासी और जयंतिया समाज मातृवंशीय हैं।', 'त्योहार: बसंत में शाद सुक म्यनसियम, जुलाई में बेहदीनखलम, नवंबर में वांगला।', 'भोजन: जादोह, दोह ख्लिएह, तुंगरिम्बाई।'], permit: null },
    'Nagaland': { en: ['Home to many Naga tribes, each with its own language and festivals.', 'The Hornbill Festival runs 1–10 December at Kisama near Kohima; Sekrenyi of the Angami is in February.', 'Food: smoked pork, bamboo shoot, axone.'],
      hi: ['कई नागा जनजातियाँ, हर एक की अपनी भाषा और त्योहार।', 'हॉर्नबिल महोत्सव 1–10 दिसंबर को कोहिमा के पास किसामा में; अंगामी का सेक्रेन्यी फ़रवरी में।', 'भोजन: स्मोक्ड पोर्क, बाँस का अंकुर, अखुनी।'],
      permit: { en: 'Indian visitors need an Inner Line Permit.', hi: 'भारतीय पर्यटकों को इनर लाइन परमिट चाहिए।' } },
    'Manipur': { en: ['People: Meitei in the valley and many hill communities.', 'Festivals: Yaoshang in spring and Lai Haraoba; Manipuri classical dance.', 'Food: eromba, chak-hao kheer.'],
      hi: ['समुदाय: घाटी में मैतेई और कई पहाड़ी समुदाय।', 'त्योहार: बसंत में याओशांग और लाई हराओबा; मणिपुरी नृत्य।', 'भोजन: एरोम्बा, चक-हाओ खीर।'],
      permit: { en: 'Indian visitors need an Inner Line Permit. Check current travel advisories before planning.', hi: 'भारतीय पर्यटकों को इनर लाइन परमिट चाहिए। योजना से पहले ताज़ा यात्रा परामर्श देखें।' } },
    'Mizoram': { en: ['People: Mizo communities; strong church and community life.', 'Festival: Chapchar Kut in March; the bamboo dance Cheraw.', 'Food: bai, smoked meats, rice.'],
      hi: ['समुदाय: मिज़ो; चर्च और सामुदायिक जीवन मज़बूत।', 'त्योहार: मार्च में चापचार कुट; बाँस नृत्य चेराव।', 'भोजन: बाई, स्मोक्ड मांस, चावल।'],
      permit: { en: 'Indian visitors need an Inner Line Permit.', hi: 'भारतीय पर्यटकों को इनर लाइन परमिट चाहिए।' } }
  };
  var NO_COST = { en: ['RoamWise has not researched prices here yet — ask hosts directly, and avoid paying a full advance to unverified listings.'],
    hi: ['RoamWise ने यहाँ के भाव अभी नहीं जुटाए हैं — मेज़बान से सीधे पूछें, और बिना सत्यापन वाली लिस्टिंग को पूरा अग्रिम न दें।'] };
  /* guide(village, lang) → {culture[], permit|null, cost[], costChecked, regional:true} */
  function guide(v, lang) {
    var L = lang === 'hi' ? 'hi' : 'en', g;
    if (v.r === 'northeast') {
      var s = NE[v.st] || null;
      return { culture: s ? s[L] : [], permit: s && s.permit ? s.permit[L] : null, cost: NO_COST[L], costChecked: COST_CHECKED, regional: true, area: v.st || 'North East' };
    }
    g = G[v.r] || null; if (!g) return { culture: [], permit: null, cost: NO_COST[L], costChecked: COST_CHECKED, regional: true, area: v.r };
    return { culture: g.culture[L], permit: g.permits ? g.permits[L] : null, cost: g.cost ? g.cost[L] : NO_COST[L], costChecked: COST_CHECKED, regional: true,
      area: { kumaon: 'Kumaon', garhwal: 'Garhwal', himachal: 'Himachal Pradesh', ladakh: 'Ladakh' }[v.r] };
  }
  var api = { guide: guide, COST_CHECKED: COST_CHECKED, NE_STATES: Object.keys(NE) };
  root.RWRegionGuide = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
