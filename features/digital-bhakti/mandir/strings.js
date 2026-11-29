/* Immersive mandir copy, English + Hindi. Keys are read by mandir/ui.js via data-m attributes. */
(function (root) {
  'use strict';
  var en = {
    kicker: 'IMMERSIVE MANDIR · 3D · VR · VOICE', title: 'Step inside the mandir',
    intro: 'Stand before the sanctum, ring the ghanta, offer flowers, circle the aarti thali with your finger, and let Panditji guide a pooja or tell a katha — on your phone, laptop or VR headset.',
    enter: 'Enter the mandir', enter_note: 'Loads about 200 KB of 3-D graphics once. Sound starts only after you tap.',
    choose: 'Choose a mandir', loading: 'Opening the mandir…', ready: 'Drag to look around. Tap the bell, the deity or the thali — or say "ghanti", "aarti", "phool".',
    no3d: 'This device could not start 3-D graphics. Pooja and katha below still work with voice, sound and text.',
    bell: 'Ring bell', shankh: 'Blow shankh', flowers: 'Offer flowers', aarti: 'Start aarti', aarti_stop: 'Stop aarti', drone: 'Tanpura drone',
    listen: 'Voice commands', listen_on: 'Listening… say "ghanti", "aarti", "katha", "ruko"', listen_off: 'Voice commands are off', listen_denied: 'Microphone permission was not given.',
    listen_note: 'Voice commands use your browser’s speech recognition, which may send audio to the browser maker. RoamWise receives nothing.',
    gyro: 'Look by moving phone', cardboard: 'Phone VR viewer', vr: 'Enter VR headset', vr_none: 'No VR headset found — use the phone VR viewer or drag to look around.',
    voice: 'Panditji’s voice', online: 'Allow online voices (sent to your device’s voice provider)', mute: 'Mute all sound',
    pooja_h: 'Pooja on demand', pooja_note: 'A guided manas (mental) pooja: each upachara is offered in the heart while the mandir shows it. One common order; family traditions differ.',
    deity: 'Deity', depth: 'Depth', pancha: 'Panchopachara · 5 offerings (free)', shodasha: 'Shodashopachara · 16 offerings', japa: 'Japa count', name: 'Your name (optional)', intent: 'Intention (optional)',
    start: 'Begin pooja', stop: 'Stop', next: 'Next step', katha_h: 'Katha on demand', katha_lib: 'Story', katha_play: 'Play katha',
    katha_ai: 'Compose a new katha with AI', katha_ai_btn: 'Compose & play', katha_ai_note: 'For signed-in accounts with the Katha programme or above. Uses your monthly managed-AI allowance. AI-composed — may contain errors; read the original text for study.',
    katha_preview: 'Free preview: first part. The full library is included with the ₹100 Katha programme and above.',
    shodasha_lock: 'The 16-offering pooja is included with the ₹30 Aarti programme and above. The 5-offering pooja is free.',
    ai_lock: 'Sign in and unlock the ₹100 Katha programme to compose new kathas.', composing: 'Panditji is composing the katha…', ai_label: 'AI-composed retelling',
    minutes: 'About {n} min', step: 'Step {i} of {n}', done: 'Pooja complete. Carry the calm with you.',
    boundary: 'Procedural 3-D evocations of temple styles, not replicas or live footage; no temple affiliation. Sound is synthesised on your device. Offerings are symbolic; no physical ritual, priest or prasad is provided.',
    deity_hanuman: 'Shri Hanuman', deity_shiva: 'Lord Shiva', deity_rama: 'Lord Rama', deity_devi: 'Maa Durga', deity_ganesha: 'Shri Ganesha', deity_vishnu: 'Shri Hari (Vishnu)', yatra: 'Prepared for your {place} yatra.', yatra_official: 'For real puja and darshan use only the official site:', visit: 'Plan a real visit ↗',
    look_h: 'Mandir Vision', tod: 'Time', utsav: 'Utsav', weather: 'Weather', auto: 'Auto (now)', credit: 'Textures & backdrop learned from:',
    tod_dawn: 'Dawn', tod_day: 'Day', tod_dusk: 'Sandhya', tod_night: 'Night', utsav_none: 'Everyday', utsav_diwali: 'Diwali', utsav_navratri: 'Navratri', utsav_shivratri: 'Mahashivratri',
    weather_clear: 'Clear', weather_snow: 'Snow', weather_mist: 'Mist'
  };
  var hi = {
    kicker: 'इमर्सिव मंदिर · 3D · VR · आवाज़', title: 'मंदिर के भीतर आइए',
    intro: 'गर्भगृह के सामने खड़े होइए, घंटा बजाइए, फूल चढ़ाइए, उँगली से आरती की थाली घुमाइए, और पंडित जी से पूजा या कथा सुनिए — फ़ोन, लैपटॉप या VR हेडसेट पर।',
    enter: 'मंदिर में प्रवेश करें', enter_note: 'लगभग 200 KB 3-D ग्राफ़िक्स एक बार लोड होंगे। आवाज़ आपके टैप करने के बाद ही शुरू होगी।',
    choose: 'मंदिर चुनें', loading: 'मंदिर खुल रहा है…', ready: 'चारों ओर देखने के लिए खींचें। घंटा, मूर्ति या थाली पर टैप करें — या बोलें "घंटी", "आरती", "फूल"।',
    no3d: 'इस डिवाइस पर 3-D ग्राफ़िक्स शुरू नहीं हो सके। नीचे पूजा और कथा आवाज़, ध्वनि और पाठ के साथ चलती रहेगी।',
    bell: 'घंटा बजाएँ', shankh: 'शंख बजाएँ', flowers: 'फूल चढ़ाएँ', aarti: 'आरती शुरू करें', aarti_stop: 'आरती रोकें', drone: 'तानपुरा स्वर',
    listen: 'आवाज़ से आदेश', listen_on: 'सुन रहे हैं… बोलें "घंटी", "आरती", "कथा", "रुको"', listen_off: 'आवाज़ से आदेश बंद है', listen_denied: 'माइक्रोफ़ोन की अनुमति नहीं मिली।',
    listen_note: 'आवाज़ से आदेश आपके ब्राउज़र की स्पीच-पहचान से चलते हैं, जो आवाज़ ब्राउज़र कंपनी को भेज सकती है। RoamWise को कुछ नहीं मिलता।',
    gyro: 'फ़ोन घुमाकर देखें', cardboard: 'फ़ोन VR व्यूअर', vr: 'VR हेडसेट में प्रवेश', vr_none: 'VR हेडसेट नहीं मिला — फ़ोन VR व्यूअर या खींचकर देखें।',
    voice: 'पंडित जी की आवाज़', online: 'ऑनलाइन आवाज़ों की अनुमति (डिवाइस की आवाज़-सेवा को भेजी जाती हैं)', mute: 'सारी ध्वनि बंद',
    pooja_h: 'मनचाही पूजा', pooja_note: 'मार्गदर्शित मानस पूजा: हर उपचार मन से अर्पित होता है और मंदिर उसे दिखाता है। एक प्रचलित क्रम; पारिवारिक परंपराएँ भिन्न हो सकती हैं।',
    deity: 'देवता', depth: 'विधि', pancha: 'पंचोपचार · 5 उपचार (निःशुल्क)', shodasha: 'षोडशोपचार · 16 उपचार', japa: 'जप संख्या', name: 'आपका नाम (वैकल्पिक)', intent: 'संकल्प (वैकल्पिक)',
    start: 'पूजा आरंभ करें', stop: 'रोकें', next: 'अगला चरण', katha_h: 'मनचाही कथा', katha_lib: 'कथा', katha_play: 'कथा सुनें',
    katha_ai: 'AI से नई कथा बनवाएँ', katha_ai_btn: 'बनाएँ और सुनें', katha_ai_note: 'साइन-इन खातों के लिए, ₹100 कथा क्रम या उससे ऊपर के साथ। आपके मासिक AI भत्ते का उपयोग होता है। AI द्वारा रचित — त्रुटि हो सकती है; अध्ययन के लिए मूल ग्रंथ पढ़ें।',
    katha_preview: 'निःशुल्क झलक: पहला भाग। पूरा संग्रह ₹100 कथा क्रम और उससे ऊपर में शामिल है।',
    shodasha_lock: '16 उपचारों वाली पूजा ₹30 आरती क्रम और उससे ऊपर में शामिल है। 5 उपचारों वाली पूजा निःशुल्क है।',
    ai_lock: 'नई कथाएँ बनवाने के लिए साइन इन करें और ₹100 कथा क्रम लें।', composing: 'पंडित जी कथा रच रहे हैं…', ai_label: 'AI द्वारा रचित पुनर्कथन',
    minutes: 'लगभग {n} मिनट', step: 'चरण {i} / {n}', done: 'पूजा पूर्ण हुई। यह शांति अपने साथ रखें।',
    boundary: 'मंदिर-शैलियों की प्रक्रियात्मक 3-D झलक, प्रतिकृति या लाइव दृश्य नहीं; किसी मंदिर से संबद्ध नहीं। ध्वनि आपके डिवाइस पर बनती है। अर्पण प्रतीकात्मक है; कोई भौतिक पूजा, पुरोहित या प्रसाद नहीं दिया जाता।',
    deity_hanuman: 'श्री हनुमान', deity_shiva: 'भगवान शिव', deity_rama: 'प्रभु श्री राम', deity_devi: 'माँ दुर्गा', deity_ganesha: 'श्री गणेश', deity_vishnu: 'श्री हरि (विष्णु)', yatra: 'आपकी {place} यात्रा के लिए तैयार।', yatra_official: 'असली पूजा और दर्शन के लिए केवल आधिकारिक साइट:', visit: 'असली यात्रा की योजना ↗',
    look_h: 'मंदिर दृश्य', tod: 'समय', utsav: 'उत्सव', weather: 'मौसम', auto: 'स्वतः (अभी)', credit: 'बनावट और पृष्ठभूमि इन चित्रों से सीखी गई:',
    tod_dawn: 'भोर', tod_day: 'दिन', tod_dusk: 'संध्या', tod_night: 'रात', utsav_none: 'सामान्य दिन', utsav_diwali: 'दीपावली', utsav_navratri: 'नवरात्रि', utsav_shivratri: 'महाशिवरात्रि',
    weather_clear: 'साफ़', weather_snow: 'बर्फ़', weather_mist: 'कोहरा'
  };
  root.RWMandir = root.RWMandir || {};
  root.RWMandir.strings = { en: en, hi: hi };
  root.RWMandir.t = function (key, lang, vars) {
    var s = ((lang === 'hi' ? hi : en)[key]) || en[key] || key;
    Object.keys(vars || {}).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); }); return s;
  };
})(typeof window !== 'undefined' ? window : globalThis);
