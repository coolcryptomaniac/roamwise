"""Village Corner page languages: English, Hindi, Kumaoni (kfy) and Garhwali (gbm).

Pages are written in English (for search engines); every sentence carries a key and its arguments, and
/villages/lang.js swaps in the chosen language in the browser. Kumaoni follows the polite Almora standard and
Garhwali the Srinagariya standard (features/i18n/PAHARI-GUIDE.md), with words checked against
data/lexicon/kumaoni.json (CC BY 4.0) and data/lexicon/garhwali.json (MIT). These are drafts for native review:
the founder (a native Kumaoni speaker) corrects lines here, and the page shows a "suggest a better word" link.

Template rules: {x} is replaced by argument x. An argument named x with a companion x_hi uses the Devanagari
form outside English. Arguments ending in _m are lists of month codes (Jan..Dec) shown in the page language."""

LANGS = [('en', 'English'), ('hi', 'हिन्दी'), ('kfy', 'कुमाऊँनी'), ('gbm', 'गढ़वळि')]

# Gregorian months, the ones travellers book by (Kumaoni/Garhwali speakers also name the solar months, Pus to Mangsir).
MONTHS = {
    'hi': ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलाई', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
    'kfy': ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलै', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
    'gbm': ['जनवरी', 'फरवरी', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलै', 'अगस्त', 'सितंबर', 'अक्टूबर', 'नवंबर', 'दिसंबर'],
}

S = {
    'hi': ['जन', 'फ़र', 'मार्च', 'अप्रै', 'मई', 'जून', 'जुला', 'अग', 'सित', 'अक्टू', 'नव', 'दिस'],
    # Kumaoni and Garhwali speakers name the solar months (Pus, Magh ... Mangsir); the Gregorian month is the
    # one travellers book by, so both are shown: Jan = Pus/Magh boundary, shown by its common name.
    'kfy': ['जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलै', 'अगस्त', 'सितम्बर', 'अक्टूबर', 'नवम्बर', 'दिसम्बर'],
    'gbm': ['जन', 'फर', 'मार्च', 'अप्रैल', 'मई', 'जून', 'जुलै', 'अगस्त', 'सितम्बर', 'अक्टूबर', 'नवम्बर', 'दिसम्बर'],
}

S = {
    # chrome
    'corner': {'en': 'Village Corner', 'hi': 'गाँव कॉर्नर', 'kfy': 'गौं कूण', 'gbm': 'गौं कु कूण'},
    'lang_label': {'en': 'Read in', 'hi': 'पढ़ें', 'kfy': 'पढ़ौ', 'gbm': 'पढ़ा'},
    'lang_draft': {'en': '', 'hi': '', 'kfy': 'कुमाऊँनी अनुवाद: नै छ, भल शब्द बताओ', 'gbm': 'गढ़वळि अनुवाद: नयो च, बढ़िया शब्द बतावा'},
    'listen': {'en': 'Listen', 'hi': 'सुनें', 'kfy': 'सुणौ', 'gbm': 'सुणा'},
    'listen_note': {'en': 'AI voice. Kumaoni: RoamWise voice trained on recordings by Sourab Singh Bora (CC BY 4.0). Garhwali: Svara-TTS Garhwali (Apache-2.0).',
                    'hi': 'AI आवाज़। कुमाऊँनी: सौरभ सिंह बोरा की रिकॉर्डिंग पर सिखाई गई RoamWise आवाज़ (CC BY 4.0)। गढ़वाली: Svara-TTS गढ़वाली (Apache-2.0)।',
                    'kfy': 'AI आवाज़। सौरभ सिंह बोरा ज्यूकि रिकॉर्डिंग ल सिखाई RoamWise कि कुमाऊँनी आवाज़ (CC BY 4.0)।',
                    'gbm': 'AI आवाज़: Svara-TTS गढ़वळि (Apache-2.0), RoamWise का गौं-लेख पढ़दी।'},
    'm': {'en': 'm', 'hi': 'मी', 'kfy': 'मी', 'gbm': 'मी'},
    'hero_sub': {'en': '{place} · {e} m', 'hi': '{place} · {e} मी', 'kfy': '{place} · {e} मी', 'gbm': '{place} · {e} मी'},
    'photo': {'en': 'Photo: {credit}, {lic}, via Wikimedia Commons', 'hi': 'फ़ोटो: {credit}, {lic}, विकिमीडिया कॉमन्स से',
              'kfy': 'फोटो: {credit}, {lic}, विकिमीडिया कॉमन्स बटि', 'gbm': 'फोटो: {credit}, {lic}, विकिमीडिया कॉमन्स बिटि'},
    # facts
    'f_elev': {'en': 'Elevation', 'hi': 'ऊँचाई', 'kfy': 'ऊँचाइ', 'gbm': 'ऊंचै'},
    'f_town': {'en': 'Nearest town', 'hi': 'नज़दीकी शहर', 'kfy': 'नजीकौ बजार', 'gbm': 'नजीकु बजार'},
    'f_rail': {'en': 'Railhead', 'hi': 'रेलवे स्टेशन', 'kfy': 'रेल टेसन', 'gbm': 'रेल टेसन'},
    'f_air': {'en': 'Airport', 'hi': 'हवाई अड्डा', 'kfy': 'हवाई अड्ड', 'gbm': 'हवाई अड्डा'},
    'f_hotels': {'en': 'Mapped hotels within 10 km', 'hi': '10 किमी के भीतर दर्ज होटल', 'kfy': '10 किमी भितेर होटल', 'gbm': '10 किमी भितर होटल'},
    'km': {'en': '{x} km', 'hi': '{x} किमी', 'kfy': '{x} किमी', 'gbm': '{x} किमी'},
    'f_pop': {'en': 'Population ({y})', 'hi': 'जनसंख्या ({y})', 'kfy': 'मैंस ({y})', 'gbm': 'मनिख ({y})'},
    'h_more': {'en': 'Read more about {name}', 'hi': '{name} के बारे में और पढ़ें', 'kfy': '{name} क बार में और पढ़ौ', 'gbm': '{name} का बारा मा और पढ़ा'},
    'wiki_en': {'en': 'Wikipedia (English)', 'hi': 'विकिपीडिया (अंग्रेज़ी)', 'kfy': 'विकिपीडिया (अंग्रेजी)', 'gbm': 'विकिपीडिया (अंग्रेजी)'},
    'wiki_hi': {'en': 'Wikipedia (Hindi)', 'hi': 'विकिपीडिया (हिन्दी)', 'kfy': 'विकिपीडिया (हिन्दी)', 'gbm': 'विकिपीडिया (हिन्दी)'},
    'wikidata': {'en': 'Open facts on Wikidata', 'hi': 'विकिडेटा पर खुली जानकारी', 'kfy': 'विकिडेटा में खुलि जाणकारी', 'gbm': 'विकिडेटा मा खुली जाणकारी'},
    'note_h': {'en': 'RoamWise note', 'hi': 'RoamWise की टिप्पणी', 'kfy': 'RoamWise कि बात', 'gbm': 'RoamWise कि बात'},
    # best for
    'h_best': {'en': 'What {name} is best for', 'hi': '{name} किसके लिए सबसे अच्छा है', 'kfy': '{name} कै लिजी सबन है भल छ', 'gbm': '{name} कै खुणि सबसे बढ़िया च'},
    'b_remote': {'en': 'Remote work and long stays', 'hi': 'रिमोट काम और लंबा ठहराव', 'kfy': 'घर बटि काम और लम्ब बखत रूण', 'gbm': 'घौर बिटि काम अर लम्बु रौण'},
    'b_wedding': {'en': 'Destination weddings and events', 'hi': 'डेस्टिनेशन शादी और आयोजन', 'kfy': 'ब्या और काज-कारज', 'gbm': 'ब्यो अर काज-कारज'},
    'b_trek': {'en': 'Trekking and mountain base', 'hi': 'ट्रेकिंग और पहाड़ों का बेस', 'kfy': 'ट्रेकिंग और डान-कान', 'gbm': 'ट्रेकिंग अर डांडा-कांठा'},
    'b_temple': {'en': 'Temples and pilgrimage', 'hi': 'मंदिर और तीर्थ', 'kfy': 'मंदिर, थान और तीर्थ', 'gbm': 'मंदिर अर जात्रा'},
    'b_nature': {'en': 'Forest, lakes and birding walks', 'hi': 'जंगल, झील और पक्षी दर्शन', 'kfy': 'बण, ताल और चड़-प्वथ देखण', 'gbm': 'बौण, ताल अर पंछी देखण'},
    'b_snow': {'en': 'Snow and winter escapes', 'hi': 'बर्फ़ और सर्दियों की सैर', 'kfy': 'ह्यो और ह्यूनैकि घुमाइ', 'gbm': 'ह्यूं अर ह्यूंद कि घुमक्कड़ी'},
    'b_offbeat': {'en': 'Offbeat, slow travel', 'hi': 'अनछुई, धीमी यात्रा', 'kfy': 'अलग बाट, धीरे-धीरे घुमण', 'gbm': 'अलग बाटु, धीरु-धीरु घुमण'},
    'b_summer': {'en': 'Summer escape from the plains', 'hi': 'मैदानों की गर्मी से राहत', 'kfy': 'देसैकि गरम है बचाव', 'gbm': 'देसा कि गर्मी बिटि बचाव'},
    'r_rw_full': {'en': '{e} m, {km} km from {town} by straight line, {n} comfortable months a year',
                  'hi': '{e} मी, {town} से सीधी रेखा में {km} किमी, साल में {n} आरामदायक महीने',
                  'kfy': '{e} मी, {town} बटि सिद्ध {km} किमी, सालभरि में {n} भल मैण',
                  'gbm': '{e} मी, {town} बिटि सीधु {km} किमी, साल मा {n} बढ़िया मैना'},
    'r_rw_town': {'en': '{e} m, {km} km from {town} by straight line', 'hi': '{e} मी, {town} से सीधी रेखा में {km} किमी',
                  'kfy': '{e} मी, {town} बटि सिद्ध {km} किमी', 'gbm': '{e} मी, {town} बिटि सीधु {km} किमी'},
    'r_e': {'en': '{e} m', 'hi': '{e} मी', 'kfy': '{e} मी', 'gbm': '{e} मी'},
    'r_e_elev': {'en': '{e} m elevation', 'hi': '{e} मी ऊँचाई', 'kfy': '{e} मी ऊँचाइ', 'gbm': '{e} मी ऊंचै'},
    'r_wd': {'en': '{rail} railhead about {km} km away', 'hi': '{rail} रेलवे स्टेशन लगभग {km} किमी दूर',
             'kfy': '{rail} रेल टेसन करीब {km} किमी दूर', 'gbm': '{rail} रेल टेसन करीब {km} किमी दूर'},
    'r_wd_lake': {'en': '{rail} railhead about {km} km away, with a lake or spring nearby', 'hi': '{rail} रेलवे स्टेशन लगभग {km} किमी दूर, पास में झील या धारा',
                  'kfy': '{rail} रेल टेसन करीब {km} किमी दूर, नजीक ताल या धार', 'gbm': '{rail} रेल टेसन करीब {km} किमी दूर, नजीक ताल या धारु'},
    'r_wd_none': {'en': 'Access is limited', 'hi': 'पहुँच सीमित है', 'kfy': 'पुजण मुस्किल छ', 'gbm': 'पौंछण मुस्किल च'},
    'r_tk': {'en': '{names} within 15 km', 'hi': '15 किमी के भीतर {names}', 'kfy': '15 किमी भितेर {names}', 'gbm': '15 किमी भितर {names}'},
    'r_tp': {'en': '{temple} about {km} km away', 'hi': '{temple} लगभग {km} किमी दूर', 'kfy': '{temple} करीब {km} किमी दूर', 'gbm': '{temple} करीब {km} किमी दूर'},
    'r_nat': {'en': '{names} nearby', 'hi': 'पास में {names}', 'kfy': 'नजीक {names}', 'gbm': 'नजीक {names}'},
    'r_snow': {'en': 'Nights below 0°C in {months_m}', 'hi': '{months_m} में रातें 0°C से नीचे', 'kfy': '{months_m} में रात 0°C है तलि', 'gbm': '{months_m} मा रात 0°C से तौळ'},
    'r_off': {'en': 'No mapped hotel within 10 km; {km} km to the nearest town', 'hi': '10 किमी में कोई दर्ज होटल नहीं; नज़दीकी शहर {km} किमी',
              'kfy': '10 किमी भितेर क्वे होटल न्हाँ; नजीकौ बजार {km} किमी', 'gbm': '10 किमी भितर क्वी होटल नी; नजीकु बजार {km} किमी'},
    'r_off0': {'en': 'Far from towns', 'hi': 'शहरों से दूर', 'kfy': 'बजार है दूर', 'gbm': 'बजार से दूर'},
    'r_sum': {'en': 'May-June highs around {t}°C', 'hi': 'मई-जून में अधिकतम लगभग {t}°C', 'kfy': 'मई-जून में दिनैकि गरम करीब {t}°C', 'gbm': 'मई-जून मा दिन कु तापमान करीब {t}°C'},
    'thin': {'en': 'Few features are mapped around this village, so these scores may undersell it. Local knowledge welcome.',
             'hi': 'इस गाँव के आसपास कम चीज़ें नक्शे पर हैं, इसलिए ये अंक इसे कम आँक सकते हैं। स्थानीय जानकारी का स्वागत है।',
             'kfy': 'यो गौंक आसपास नक्श में कम चीज छन, यैलि यो नंबर कम लागि सकनी। गौं वालनैकि जाणकारी भलि लागलि।',
             'gbm': 'ये गौं का आसपास नक्सा मा कम चीज छन, इलै यू नंबर कम ह्वे सकदन। गौं वळौं कि जाणकारी बढ़िया लगलि।'},
    'score': {'en': '{s}/100 · estimate', 'hi': '{s}/100 · अनुमान', 'kfy': '{s}/100 · अंदाज', 'gbm': '{s}/100 · अंदाज'},
    # business
    'h_business': {'en': 'Tourism and business potential', 'hi': 'पर्यटन और कारोबार की संभावना', 'kfy': 'घुमाइ और रोजगारैकि संभावना', 'gbm': 'घुमक्कड़ी अर रोजगार कि संभावना'},
    'lv_High': {'en': 'High', 'hi': 'ज़्यादा', 'kfy': 'भौत', 'gbm': 'भौत'},
    'lv_Medium': {'en': 'Medium', 'hi': 'मध्यम', 'kfy': 'ठीक-ठाक', 'gbm': 'ठीक-ठाक'},
    'lv_Low': {'en': 'Low', 'hi': 'कम', 'kfy': 'कम', 'gbm': 'कम'},
    'bz_homestay': {'en': 'Homestay opportunity', 'hi': 'होमस्टे का मौका', 'kfy': 'होमस्टे खोलणौ मौक', 'gbm': 'होमस्टे खोलण कु मौका'},
    'bz_cafe': {'en': 'Workation cafe or co-living', 'hi': 'वर्केशन कैफ़े या को-लिविंग', 'kfy': 'काम करणी कैफे या संग रूणी घर', 'gbm': 'काम करण वळु कैफे या दगड़ा रौण वळु घौर'},
    'bz_guides': {'en': 'Guides, porters and trek outfitting', 'hi': 'गाइड, पोर्टर और ट्रेक का सामान', 'kfy': 'गाइड, भारी और ट्रेकौ सामान', 'gbm': 'गाइड, भारी अर ट्रेक कु सामान'},
    'bz_venue': {'en': 'Event lawn or small venue', 'hi': 'आयोजन का लॉन या छोटी जगह', 'kfy': 'काजै लिजी चौक या नानि जाग', 'gbm': 'काज खुणि चौक या छ्वटि जगा'},
    'bz_pilgrim': {'en': 'Pilgrim stays and prasad shops', 'hi': 'तीर्थयात्री ठहराव और प्रसाद की दुकानें', 'kfy': 'जात्रीनाक लिजी रूणौ और परसादैकि दुकान', 'gbm': 'जात्र्यूं खुणि रौण अर परसाद कि दुकान'},
    'z_hs': {'en': '{h} mapped hotels within 10 km against {a} nearby attractions', 'hi': '10 किमी में {h} दर्ज होटल, आसपास {a} आकर्षण',
             'kfy': '10 किमी भितेर {h} होटल, नजीक {a} देखणलाक जाग', 'gbm': '10 किमी भितर {h} होटल, नजीक {a} देखण लैक जगा'},
    'z_hs_gap': {'en': '{h} mapped hotels within 10 km against {a} nearby attractions; few beds for the attractions around it',
                 'hi': '10 किमी में {h} दर्ज होटल, आसपास {a} आकर्षण; आकर्षणों के हिसाब से ठहरने की जगह कम',
                 'kfy': '10 किमी भितेर {h} होटल, नजीक {a} देखणलाक जाग; रूणै जाग कम छ', 'gbm': '10 किमी भितर {h} होटल, नजीक {a} देखण लैक जगा; रौण कि जगा कम च'},
    'z_cafe_y': {'en': 'Comfortable altitude and a town within reach', 'hi': 'आरामदायक ऊँचाई और पास में शहर', 'kfy': 'भलि ऊँचाइ और नजीक बजार', 'gbm': 'बढ़िया ऊंचै अर नजीक बजार'},
    'z_cafe_n': {'en': 'Too remote or extreme for regular remote workers', 'hi': 'रोज़ाना रिमोट काम के लिए बहुत दूर या कठिन', 'kfy': 'रोजौ काम करणी लिजी भौत दूर या कठिन', 'gbm': 'रोज कु काम करण वळौं खुणि भौत दूर या दोखिलु'},
    'z_guide_y': {'en': 'Base for high trails and passes', 'hi': 'ऊँचे रास्तों और दर्रों का बेस', 'kfy': 'उच्च बाट और धुरनैकि शुरुआत', 'gbm': 'ऊंचा बाटौं अर धारौं कि शुरुआत'},
    'z_guide_n': {'en': 'Gentle day walks rather than treks', 'hi': 'ट्रेक नहीं, हल्की दिन की सैर', 'kfy': 'ट्रेक न, दिनैकि हलकि हिटाइ', 'gbm': 'ट्रेक ना, दिन कि हळकि हिटाई'},
    'z_venue_y': {'en': 'Reachable for guests and suppliers', 'hi': 'मेहमानों और सामान वालों के लिए पहुँच में', 'kfy': 'पौण और सामान वालनाक लिजी पुजण सजिल', 'gbm': 'पौणौं अर सामान वळौं खुणि पौंछण सजिलु'},
    'z_venue_n': {'en': 'Guests and suppliers would struggle to reach it', 'hi': 'मेहमानों और सामान वालों को पहुँचने में दिक़्क़त', 'kfy': 'पौण और सामान वालन कैं पुजण में दिक्कत', 'gbm': 'पौणौं अर सामान वळौं तैं पौंछण मा दिक्कत'},
    'z_temples': {'en': '{n} temples within 8 km', 'hi': '8 किमी में {n} मंदिर', 'kfy': '8 किमी भितेर {n} मंदिर', 'gbm': '8 किमी भितर {n} मंदिर'},
    'h_crafts': {'en': 'Regional products to feature', 'hi': 'इलाके के ख़ास उत्पाद', 'kfy': 'इलाकैकि खास चीज', 'gbm': 'इलाका कि खास चीज'},
    'craft_kumaon': {'en': 'Aipan folk art; Kumaoni woollens; Bal mithai and singori sweets; Hill millets (mandua, jhangora)',
                     'hi': 'ऐपण लोक कला; कुमाऊँनी ऊनी कपड़े; बाल मिठाई और सिंगोड़ी; पहाड़ी मोटे अनाज (मंडुआ, झंगोरा)',
                     'kfy': 'ऐपण; कुमाऊँनी ऊनि लत्त; बाल मिठाइ और सिंगौड़ि; पहाड़ि अनाज (मडुवा, झुंगर)',
                     'gbm': 'ऐपण; ऊनी कपड़ा; बाल मिठै अर सिंगौड़ि; पहाड़ि अनाज (कोदु, झंगोरु)'},
    'craft_garhwal': {'en': 'Garhwali woollens and ringal (hill bamboo) craft; Hill millets (mandua, jhangora); Pahadi rajma and herbs',
                      'hi': 'गढ़वाली ऊनी कपड़े और रिंगाल शिल्प; पहाड़ी मोटे अनाज (मंडुआ, झंगोरा); पहाड़ी राजमा और जड़ी-बूटी',
                      'kfy': 'गढ़वाली ऊनि लत्त और रिंगालौ काम; पहाड़ि अनाज (मडुवा, झुंगर); पहाड़ि रैंस और जड़ि-बुटि',
                      'gbm': 'गढ़वळि ऊनी कपड़ा अर रिंगाळ कु काम; पहाड़ि अनाज (कोदु, झंगोरु); पहाड़ि राजमा अर जड़ि-बुटि'},
    'craft_himachal': {'en': 'Kullu shawls and caps; Apple and stone-fruit produce; Himachali dham cuisine', 'hi': 'कुल्लू शॉल और टोपी; सेब और गुठली वाले फल; हिमाचली धाम',
                       'kfy': 'कुल्लू शाल और टोपि; स्याव और फल; हिमाचली धाम', 'gbm': 'कुल्लू शाल अर टोपि; स्यौ अर फल; हिमाचली धाम'},
    'craft_northeast': {'en': 'Bamboo and cane craft; Handloom textiles; Tea and organic spices', 'hi': 'बाँस और बेंत शिल्प; हथकरघा कपड़े; चाय और जैविक मसाले',
                        'kfy': 'बांस और बेंतौ काम; हाथैल बुणी लत्त; चहा और मसाल', 'gbm': 'बांस अर बेंत कु काम; हाथ से बुण्यां कपड़ा; चा अर मसाला'},
    'craft_ladakh': {'en': 'Pashmina wool; Apricot produce; Thangka painting', 'hi': 'पश्मीना ऊन; खुबानी; थंगका चित्रकला', 'kfy': 'पश्मीना ऊन; खुमानि; थंगका चित्र', 'gbm': 'पश्मीना ऊन; खुमानि; थंगका चित्र'},
    # months
    'h_when': {'en': 'When to go', 'hi': 'कब जाएँ', 'kfy': 'कब जाण', 'gbm': 'कब जाण'},
    'when_legend': {'en': 'Green: comfortable. Yellow: cold, hot or wet. Red: heavy rain or very cold. Typical daily low–high in °C and monthly rain.',
                    'hi': 'हरा: आरामदायक। पीला: ठंडा, गर्म या गीला। लाल: भारी बारिश या कड़ाके की ठंड। रोज़ का न्यूनतम–अधिकतम °C और महीने की बारिश।',
                    'kfy': 'हरी: भल मौसम। पिंगली: जाड़, गरम या बरसात। लाल: भारी बरसात या कड़ जाड़। रोजौ तलि–मलि °C और मैणैकि बरसात।',
                    'gbm': 'हर्यूं: बढ़िया मौसम। पिंगळु: जाड़, गरम या बरखा। लाल: भारी बरखा या कड़ु जाड़। रोज कु तौळ–मथि °C अर मैना कि बरखा।'},
    # reach
    'h_reach': {'en': 'How to reach {name}', 'hi': '{name} कैसे पहुँचें', 'kfy': '{name} कसिक पुजण', 'gbm': '{name} कनक्वे पौंछण'},
    'reach': {'en': '{label}: {place}, {km} km straight line, about {rkm} km and {h} h by road',
              'hi': '{label}: {place}, सीधी रेखा में {km} किमी, सड़क से लगभग {rkm} किमी और {h} घंटे',
              'kfy': '{label}: {place}, सिद्ध {km} किमी, सड़क बटि करीब {rkm} किमी और {h} घंट',
              'gbm': '{label}: {place}, सीधु {km} किमी, सड़क बिटि करीब {rkm} किमी अर {h} घंटा'},
    'h_around': {'en': 'Around {name}', 'hi': '{name} के आसपास', 'kfy': '{name} क आसपास', 'gbm': '{name} का आसपास'},
    'k_temple': {'en': 'temple', 'hi': 'मंदिर', 'kfy': 'मंदिर', 'gbm': 'मंदिर'},
    'k_peak': {'en': 'peak', 'hi': 'चोटी', 'kfy': 'धुर', 'gbm': 'कांठु'},
    'k_mountain': {'en': 'mountain', 'hi': 'पहाड़', 'kfy': 'डान', 'gbm': 'डांडु'},
    'k_pass': {'en': 'pass', 'hi': 'दर्रा', 'kfy': 'धुर बाट', 'gbm': 'खाळ'},
    'k_glacier': {'en': 'glacier', 'hi': 'हिमनद', 'kfy': 'ग्लेशियर', 'gbm': 'ग्लेशियर'},
    'k_forest': {'en': 'forest', 'hi': 'जंगल', 'kfy': 'बण', 'gbm': 'बौण'},
    'k_lake': {'en': 'lake', 'hi': 'झील', 'kfy': 'ताल', 'gbm': 'ताल'},
    'k_spring': {'en': 'spring', 'hi': 'धारा', 'kfy': 'धार', 'gbm': 'धारु'},
    'k_waterfall': {'en': 'waterfall', 'hi': 'झरना', 'kfy': 'छीड़', 'gbm': 'छ्वाड़ु'},
    'k_valley': {'en': 'valley', 'hi': 'घाटी', 'kfy': 'घाटि', 'gbm': 'घाटि'},
    'k_cave': {'en': 'cave', 'hi': 'गुफा', 'kfy': 'गुफ', 'gbm': 'उड्यार'},
    # stays and actions
    'h_stay': {'en': 'Stay with RoamWise', 'hi': 'RoamWise के साथ ठहरें', 'kfy': 'RoamWise दगै रौ', 'gbm': 'RoamWise दगड़ि रावा'},
    'stay_partner': {'en': 'RoamWise partner homestay in {name}.', 'hi': '{name} में RoamWise साझेदार होमस्टे।', 'kfy': '{name} में RoamWise क साथी होमस्टे।', 'gbm': '{name} मा RoamWise कु साथी होमस्टे।'},
    'stay_h': {'en': 'RoamWise stays in {place}', 'hi': '{place} में RoamWise ठहराव', 'kfy': '{place} में RoamWise क रूणै जाग', 'gbm': '{place} मा RoamWise कि रौण कि जगा'},
    'stay_p': {'en': 'About {km} km away (straight line). See hand-picked stays →', 'hi': 'लगभग {km} किमी दूर (सीधी रेखा)। चुने हुए ठहराव देखें →',
               'kfy': 'करीब {km} किमी दूर (सिद्ध)। छाँटी जाग देखौ →', 'gbm': 'करीब {km} किमी दूर (सीधु)। छंट्यां जगा देखा →'},
    'cta_plan': {'en': 'Plan a trip to {name} with Ailon Tusk', 'hi': 'Ailon Tusk के साथ {name} की यात्रा बनाएँ', 'kfy': 'Ailon Tusk दगै {name} जाणौ प्लान बणौ', 'gbm': 'Ailon Tusk दगड़ि {name} जाण कु प्लान बणा'},
    'cta_share': {'en': 'Share on WhatsApp', 'hi': 'WhatsApp पर भेजें', 'kfy': 'WhatsApp में भेजौ', 'gbm': 'WhatsApp मा भेजा'},
    'cta_list': {'en': 'Own a homestay here? List it free', 'hi': 'यहाँ होमस्टे है? मुफ़्त में जोड़ें', 'kfy': 'यां होमस्टे छ? फ्री में जोड़ौ', 'gbm': 'यख होमस्टे च? फ्री मा जोड़ा'},
    'h_near': {'en': 'Villages near {name}', 'hi': '{name} के पास के गाँव', 'kfy': '{name} क नजीकाक गौं', 'gbm': '{name} का नजीक का गौं'},
    # treks
    'h_treks': {'en': 'Treks from {name}', 'hi': '{name} से ट्रेक', 'kfy': '{name} बटि ट्रेक', 'gbm': '{name} बिटि ट्रेक'},
    'trek_meta': {'en': 'Up to {max} m · {days} days · {months}', 'hi': '{max} मी तक · {days} दिन · {months}', 'kfy': '{max} मी तक · {days} दिन · {months}', 'gbm': '{max} मी तक · {days} दिन · {months}'},
    'trek_permit': {'en': 'Permit: {p}', 'hi': 'परमिट: {p}', 'kfy': 'परमिट: {p}', 'gbm': 'परमिट: {p}'},
    'd_very-easy': {'en': 'Very easy', 'hi': 'बहुत आसान', 'kfy': 'भौत सजिल', 'gbm': 'भौत सजिलु'},
    'd_easy': {'en': 'Easy', 'hi': 'आसान', 'kfy': 'सजिल', 'gbm': 'सजिलु'},
    'd_moderate': {'en': 'Moderate', 'hi': 'मध्यम', 'kfy': 'ठीक-ठाक', 'gbm': 'ठीक-ठाक'},
    'd_hard': {'en': 'Hard', 'hi': 'कठिन', 'kfy': 'कठिन', 'gbm': 'कठिन'},
    'd_difficult': {'en': 'Difficult', 'hi': 'बहुत कठिन', 'kfy': 'भौत कठिन', 'gbm': 'दोखिलु'},
    'd_very-hard': {'en': 'Very hard', 'hi': 'अत्यंत कठिन', 'kfy': 'भौतै कठिन', 'gbm': 'भौत दोखिलु'},
    'd_impossible': {'en': 'Impossible (closed or sacred)', 'hi': 'असंभव (बंद या पवित्र)', 'kfy': 'नि है सकन (बंद या पवित्र)', 'gbm': 'नि ह्वे सकद (बंद या पवित्र)'},
    'c_high': {'en': 'High crowd', 'hi': 'ज़्यादा भीड़', 'kfy': 'भौत भीड़', 'gbm': 'भौत भीड़'},
    'c_medium': {'en': 'Medium crowd', 'hi': 'मध्यम भीड़', 'kfy': 'ठीक-ठाक भीड़', 'gbm': 'ठीक-ठाक भीड़'},
    'c_low': {'en': 'Low crowd', 'hi': 'कम भीड़', 'kfy': 'कम मैंस', 'gbm': 'कम मनिख'},
    'c_none': {'en': 'Almost no one goes', 'hi': 'लगभग कोई नहीं जाता', 'kfy': 'क्वे नि जान जस', 'gbm': 'क्वी नि जांद जनु'},
    'treks_title': {'en': 'Himalayan treks by difficulty and crowd', 'hi': 'हिमालयी ट्रेक: कठिनाई और भीड़ के हिसाब से', 'kfy': 'हिमालैक ट्रेक: कठिनाइ और भीड़ैक हिसाबल', 'gbm': 'हिमालै का ट्रेक: कठिनै अर भीड़ का हिसाब से'},
    'treks_intro': {'en': 'Every route rated on a seven-step difficulty scale and a four-step crowd scale, with the villages you start from. RoamWise ratings: check permits and conditions locally.',
                    'hi': 'हर रास्ता सात स्तर की कठिनाई और चार स्तर की भीड़ पर आँका गया है, शुरुआती गाँवों के साथ। ये RoamWise के आकलन हैं: परमिट और हालात स्थानीय स्तर पर जाँचें।',
                    'kfy': 'हर बाट कैं सात दर्जैकि कठिनाइ और चार दर्जैकि भीड़ में नापी रौ, शुरू हुणी गौंनाक दगै। यो RoamWise क अंदाज छन: परमिट और हालत वांई पुछौ।',
                    'gbm': 'हर बाटु तैं सात दर्जा कि कठिनै अर चार दर्जा कि भीड़ मा नापे ग्यूं, शुरू होण वळा गौंऊं दगड़ि। यू RoamWise का अंदाज छन: परमिट अर हालत उखी पूछा।'},
    'f_all': {'en': 'All', 'hi': 'सभी', 'kfy': 'सब', 'gbm': 'सब'},
    'start_at': {'en': 'Starts at', 'hi': 'शुरुआत:', 'kfy': 'शुरू हुंछ:', 'gbm': 'शुरू होंद:'},
    'mon': {'en': '{x_m}', 'hi': '{x_m}', 'kfy': '{x_m}', 'gbm': '{x_m}'},
    'route_villages': {'en': 'Villages on or near the route', 'hi': 'रास्ते पर या पास के गाँव', 'kfy': 'बाट में या नजीकाक गौं', 'gbm': 'बाटा मा या नजीक का गौं'},
    'trek_base': {'en': 'Trek base', 'hi': 'ट्रेक बेस', 'kfy': 'ट्रेकैकि शुरुआत', 'gbm': 'ट्रेक कि शुरुआत'},
    # region and hub
    'region_h': {'en': '{label} villages', 'hi': '{label} के गाँव', 'kfy': '{label} क गौं', 'gbm': '{label} का गौं'},
    'region_p': {'en': 'Explore {n} villages in {label} for remote work, weddings, treks and offbeat stays, with weather, how to reach and homestay potential.',
                 'hi': '{label} के {n} गाँव देखें: रिमोट काम, शादी, ट्रेक और अनछुए ठहराव के लिए, मौसम, पहुँचने का रास्ता और होमस्टे की संभावना के साथ।',
                 'kfy': '{label} क {n} गौं देखौ: घर बटि काम, ब्या, ट्रेक और अलग रूणै लिजी, मौसम, पुजणौ बाट और होमस्टे दगै।',
                 'gbm': '{label} का {n} गौं देखा: घौर बिटि काम, ब्यो, ट्रेक अर अलग रौण खुणि, मौसम, पौंछण कु बाटु अर होमस्टे दगड़ि।'},
    'all_villages': {'en': 'All villages', 'hi': 'सभी गाँव', 'kfy': 'सब गौं', 'gbm': 'सब गौं'},
    't_village': {'en': 'Village', 'hi': 'गाँव', 'kfy': 'गौं', 'gbm': 'गौं'},
    't_district': {'en': 'District', 'hi': 'ज़िला', 'kfy': 'जिल्ल', 'gbm': 'जिला'},
    't_good': {'en': 'Good for', 'hi': 'किसके लिए अच्छा', 'kfy': 'कै लिजी भल', 'gbm': 'कै खुणि बढ़िया'},
    'p_remote-work': {'en': 'Remote work', 'hi': 'रिमोट काम', 'kfy': 'घर बटि काम', 'gbm': 'घौर बिटि काम'},
    'p_wedding': {'en': 'Weddings', 'hi': 'शादी', 'kfy': 'ब्या', 'gbm': 'ब्यो'},
    'p_trek': {'en': 'Trekking base', 'hi': 'ट्रेकिंग बेस', 'kfy': 'ट्रेकैकि शुरुआत', 'gbm': 'ट्रेक कि शुरुआत'},
    'p_less-visited': {'en': 'Offbeat', 'hi': 'अनछुए', 'kfy': 'अलग बाट', 'gbm': 'अलग बाटु'},
    'p_temple': {'en': 'Temples', 'hi': 'मंदिर', 'kfy': 'मंदिर', 'gbm': 'मंदिर'},
    'p_snow': {'en': 'Snow', 'hi': 'बर्फ़', 'kfy': 'ह्यो', 'gbm': 'ह्यूं'},
    'hub_h': {'en': 'Village Corner', 'hi': 'गाँव कॉर्नर', 'kfy': 'गौं कूण', 'gbm': 'गौं कु कूण'},
    'hub_p': {'en': 'RoamWise Village Corner: {n} villages across Kumaon, Garhwal, Himachal, North East India and Ladakh, with what each is best for, weather by month, how to reach, and homestay and business potential.',
              'hi': 'RoamWise गाँव कॉर्नर: कुमाऊँ, गढ़वाल, हिमाचल, पूर्वोत्तर भारत और लद्दाख के {n} गाँव, हर गाँव किसके लिए अच्छा है, महीने का मौसम, कैसे पहुँचें, और होमस्टे व कारोबार की संभावना।',
              'kfy': 'RoamWise गौं कूण: कुमाऊँ, गढ़वाल, हिमाचल, पूरबौत्तर और लद्दाखाक {n} गौं, हर गौं कै लिजी भल छ, मैणौ मौसम, कसिक पुजण, और होमस्टे और रोजगारैकि संभावना।',
              'gbm': 'RoamWise गौं कु कूण: कुमौं, गढ़वाळ, हिमाचल, पूरबोत्तर अर लद्दाख का {n} गौं, हर गौं कै खुणि बढ़िया च, मैना कु मौसम, कनक्वे पौंछण, अर होमस्टे अर रोजगार कि संभावना।'},
    'regions': {'en': 'Regions', 'hi': 'इलाके', 'kfy': 'इलाक', 'gbm': 'इलाका'},
    'n_villages': {'en': '{n} villages', 'hi': '{n} गाँव', 'kfy': '{n} गौं', 'gbm': '{n} गौं'},
    'hs_h': {'en': 'Homestay opportunity villages', 'hi': 'होमस्टे के मौके वाले गाँव', 'kfy': 'होमस्टैक मौक वाल गौं', 'gbm': 'होमस्टे का मौका वळा गौं'},
    'hs_p': {'en': 'Many nearby attractions, few mapped places to stay. A good start for a new homestay or a RoamWise partner.',
             'hi': 'आसपास कई आकर्षण, ठहरने की जगहें कम। नए होमस्टे या RoamWise साझेदार के लिए अच्छी शुरुआत।',
             'kfy': 'नजीक भौत देखणलाक जाग, रूणै जाग कम। नई होमस्टे या RoamWise साथी लिजी भलि शुरुआत।',
             'gbm': 'नजीक भौत देखण लैक जगा, रौण कि जगा कम। नयु होमस्टे या RoamWise साथी खुणि बढ़िया शुरुआत।'},
    'imp_h': {'en': 'Trek-route villages', 'hi': 'ट्रेक रास्तों के गाँव', 'kfy': 'ट्रेकाक बाटाक गौं', 'gbm': 'ट्रेक का बाटौं का गौं'},
    'imp_p': {'en': 'The villages where famous Himalayan treks begin. Each guide shows the routes from there, rated by difficulty and crowd.',
              'hi': 'वे गाँव जहाँ से मशहूर हिमालयी ट्रेक शुरू होते हैं। हर गाइड में वहाँ से रास्ते, कठिनाई और भीड़ के साथ।',
              'kfy': 'उ गौं जां बटि नामी हिमालैक ट्रेक शुरू हुनी। हर गाइड में वां बटि बाट, कठिनाइ और भीड़ दगै।',
              'gbm': 'वू गौं जख बिटि नामी हिमालै का ट्रेक शुरू होंदन। हर गाइड मा उख बिटि बाटा, कठिनै अर भीड़ दगड़ि।'},
    'all_treks': {'en': 'All treks by difficulty and crowd →', 'hi': 'सभी ट्रेक, कठिनाई और भीड़ के साथ →', 'kfy': 'सब ट्रेक, कठिनाइ और भीड़ दगै →', 'gbm': 'सब ट्रेक, कठिनै अर भीड़ दगड़ि →'},
    'search_ph': {'en': 'Search a village or district, e.g. Munsiyari, Kullu, Ziro', 'hi': 'गाँव या ज़िला खोजें, जैसे मुनस्यारी, कुल्लू, ज़ीरो',
                  'kfy': 'गौं या जिल्ल खोजौ, जस मुनस्यारि, कुल्लू, जीरो', 'gbm': 'गौं या जिला खोजा, जन मुनस्यारि, कुल्लू, जीरो'},
    'foot': {'en': 'Village facts are computed from open data: places from GeoNames (CC BY 4.0), nearby features from OpenStreetMap (ODbL), climate normals from TerraClimate 1991-2020 (CC0), photos from Wikimedia Commons with the credit shown. Distances are straight-line; road distance and time are RoamWise estimates for hill roads. RoamWise has not visited every village: check access, stays and permits locally.',
             'hi': 'गाँव की जानकारी खुले आँकड़ों से निकाली गई है: जगहें GeoNames (CC BY 4.0) से, आसपास की चीज़ें OpenStreetMap (ODbL) से, मौसम TerraClimate 1991-2020 (CC0) से, फ़ोटो विकिमीडिया कॉमन्स से। दूरी सीधी रेखा में है; सड़क की दूरी और समय RoamWise का अनुमान है। RoamWise हर गाँव नहीं गया है: पहुँच, ठहराव और परमिट वहीं जाँचें।',
             'kfy': 'गौंकि जाणकारी खुलि आँकड़न बटि निकाई गे: जाग GeoNames (CC BY 4.0) बटि, आसपासैकि चीज OpenStreetMap (ODbL) बटि, मौसम TerraClimate 1991-2020 (CC0) बटि, फोटो विकिमीडिया कॉमन्स बटि। दूरी सिद्ध नापी छ; सड़कैकि दूरी और बखत RoamWise क अंदाज छ। RoamWise हर गौं नि गो: बाट, रूणौ और परमिट वांई पुछौ।',
             'gbm': 'गौं कि जाणकारी खुला आँकड़ौं बिटि निकाळे गे: जगा GeoNames (CC BY 4.0) बिटि, आसपास कि चीज OpenStreetMap (ODbL) बिटि, मौसम TerraClimate 1991-2020 (CC0) बिटि, फोटो विकिमीडिया कॉमन्स बिटि। दूरी सीधी नापीं च; सड़क कि दूरी अर बगत RoamWise कु अंदाज च। RoamWise हर गौं नि ग्याई: बाटु, रौण अर परमिट उखी पूछा।'},
    'foot_cta': {'en': 'Are you from this village or run a homestay here? List it on RoamWise or write to support@roamwise.co.in to correct anything.',
                 'hi': 'क्या आप इस गाँव से हैं या यहाँ होमस्टे चलाते हैं? RoamWise पर जोड़ें या कुछ ठीक करने के लिए support@roamwise.co.in पर लिखें।',
                 'kfy': 'तुम यो गौंक छा या यां होमस्टे चलौंछा? RoamWise में जोड़ौ, या के ठीक करण हो त support@roamwise.co.in में लेखौ।',
                 'gbm': 'तुम ये गौं का छवा या यख होमस्टे चलांदा? RoamWise मा जोड़ा, या कुछ ठीक कन ह्वा त support@roamwise.co.in मा लेखा।'},
    # spoken village summary (for the Listen button; kept under 300 characters)
    'say': {'en': '{name} is a village in {district} at {e} metres. It is best for {best}.',
            'hi': '{name}, {district} का एक गाँव है, {e} मीटर की ऊँचाई पर। यह {best} के लिए सबसे अच्छा है।',
            'kfy': '{name}, {district} जिल्लक एक गौं छ, {e} मीटर ऊँचाइ में। यो {best} लिजी सबन है भल छ।',
            'gbm': '{name}, {district} जिला कु एक गौं च, {e} मीटर ऊंचै मा। यू {best} खुणि सबसे बढ़िया च।'},
    'say_months': {'en': 'Best months: {months_m}.', 'hi': 'सबसे अच्छे महीने: {months_m}।', 'kfy': 'जाणौ भल मैण: {months_m}।', 'gbm': 'जाण का बढ़िया मैना: {months_m}।'},
    'say_trek': {'en': 'The {trek} trek starts here.', 'hi': '{trek} ट्रेक यहीं से शुरू होता है।', 'kfy': '{trek} ट्रेक यां बटि शुरू हूं।', 'gbm': '{trek} ट्रेक यखि बिटि शुरू होंद।'},
}

# Devanagari names of districts and states, so Hindi/Kumaoni/Garhwali pages (and the voice) do not read Latin.
PLACE_HI = {'Almora': 'अल्मोड़ा', 'Bageshwar': 'बागेश्वर', 'Champawat': 'चंपावत', 'Nainital': 'नैनीताल', 'Pithoragarh': 'पिथौरागढ़',
            'Chamoli': 'चमोली', 'Dehradun': 'देहरादून', 'Pauri Garhwal': 'पौड़ी गढ़वाल', 'Rudraprayag': 'रुद्रप्रयाग', 'Tehri Garhwal': 'टिहरी गढ़वाल',
            'Uttarkashi': 'उत्तरकाशी', 'Uttarakhand': 'उत्तराखंड', 'Bilaspur': 'बिलासपुर', 'Chamba': 'चंबा', 'Kangra': 'कांगड़ा', 'Kinnaur': 'किन्नौर',
            'Kulu': 'कुल्लू', 'Lahul and Spiti': 'लाहौल-स्पीति', 'Mandi': 'मंडी', 'Shimla': 'शिमला', 'Sirmaur': 'सिरमौर', 'Solan': 'सोलन',
            'Himachal Pradesh': 'हिमाचल प्रदेश', 'Leh': 'लेह', 'Kargil': 'कारगिल', 'Ladakh': 'लद्दाख', 'Gangtok': 'गंगटोक', 'Mangan': 'मंगन',
            'Gyalshing': 'ग्यालशिंग', 'Namchi': 'नामची', 'Sikkim': 'सिक्किम', 'Tawang': 'तवांग', 'West Kameng': 'पश्चिम कामेंग', 'Kohima': 'कोहिमा',
            'Arunachal Pradesh': 'अरुणाचल प्रदेश', 'Nagaland': 'नागालैंड', 'Meghalaya': 'मेघालय', 'Manipur': 'मणिपुर', 'Mizoram': 'मिज़ोरम',
            'East Khasi Hills': 'पूर्वी खासी हिल्स', 'Mamit': 'मामित', 'Lower Dibang Valley': 'निचली दिबांग घाटी', 'Upper Siang': 'ऊपरी सियांग', 'Upper Subansiri': 'ऊपरी सुबनसिरी', 'Lower Subansiri': 'निचली सुबनसिरी', 'Shi Yomi': 'शि योमी'}


# Devanagari names for well-known and trek-base villages that GeoNames lists only in Latin script.
HI_NAMES = {
    'kumaon': {'Ramgarh': 'रामगढ़', 'Namik': 'नामिक', 'Milam': 'मिलम', 'Martoli': 'मर्तोली', 'Lohakhet': 'लोहाखेत', 'Lohaghat': 'लोहाघाट',
               'Lilam': 'लीलम', 'Kuti': 'कुटी', 'Khati': 'खाती', 'Kapkot': 'कपकोट', 'Binsar': 'बिनसर', 'Mukteshwar': 'मुक्तेश्वर',
               'Munsiyari': 'मुनस्यारी', 'Pangot': 'पंगोट', 'Gunji': 'गुंजी', 'Jalna': 'जलना', 'Dhanachuli': 'धानाचूली', 'Ratgaon': 'रतगाँव',
               'Didihat': 'डीडीहाट', 'Kausani': 'कौसानी', 'Jageshwar': 'जागेश्वर', 'Chaukori': 'चौकोड़ी', 'Sattal': 'सातताल',
               'Shitlakhet': 'शीतलाखेत', 'Bageshwar': 'बागेश्वर', 'Loharkhet': 'लोहारखेत', 'Dhakuri': 'धाकुड़ी'},
    'garhwal': {'Ukhimath': 'ऊखीमठ', 'Ransi': 'रांसी', 'Osla': 'ओसला', 'Mana': 'माणा', 'Malari': 'मलारी', 'Lansdowne': 'लैंसडाउन',
                'Kharsali': 'खरसाली', 'Kanol': 'कनोल', 'Harsil': 'हर्षिल', 'Gwaldam': 'ग्वालदम', 'Gaurikund': 'गौरीकुंड', 'Gangi': 'गंगी',
                'Dhanaulti': 'धनौल्टी', 'Saur': 'सौड़', 'Sari': 'सारी', 'Khirsu': 'खिर्सू', 'Ghangaria': 'घांघरिया', 'Auli': 'औली',
                'Govindghat': 'गोविंदघाट', 'Lata': 'लाता', 'Chopta': 'चोपता', 'Wan': 'वाण', 'Ghes': 'घेस', 'Kanda': 'कांडा', 'Ratgoan': 'रतगाँव',
                'Niti': 'नीती', 'Dharali': 'धराली', 'Mukhba': 'मुखबा', 'Raithal': 'रैथल', 'Kalap': 'कलाप', 'Triyuginarayan': 'त्रियुगीनारायण',
                'Gangotri': 'गंगोत्री', 'Kanatal': 'कानाताल', 'Agoda': 'अगोड़ा', 'Jakhol': 'जखोल', 'Sankri': 'सांकरी', 'Lohajung': 'लोहाजंग'},
    'himachal': {'Tabo': 'ताबो', 'Shoja': 'शोजा', 'Sangla': 'सांगला', 'Pulga': 'पुलगा', 'Pangi': 'पांगी', 'Nako': 'नाको', 'Nagar': 'नग्गर',
                 'Malana': 'मलाणा', 'Kugti': 'कुगती', 'Kibar': 'किब्बर', 'Kalpa': 'कल्पा', 'Chitkal': 'छितकुल', 'Brahmaur': 'भरमौर',
                 'Bir Khas': 'बीर', 'Bashist': 'वशिष्ठ', 'Barshaini': 'बरशैणी', 'Jaon': 'जाओं', 'Kalga': 'कलगा', 'Barot': 'बरोट',
                 'Thangi': 'थंगी', 'Supainu': 'सुपैणू', 'Mahun': 'महून', 'Kasol': 'कसोल', 'Jibhi': 'जीभी', 'Gushaini': 'गुशैणी',
                 'Langza': 'लांग्ज़ा', 'Komic': 'कोमिक', 'Dhankar': 'धनकर', 'Rakchham': 'रकछम', 'Kaza': 'काज़ा', 'Sethan': 'सेठन'},
    'northeast': {'Ziro': 'ज़ीरो', 'Lachung': 'लाचुंग', 'Lachen': 'लाचेन', 'Khonoma': 'खोनोमा', 'Hong': 'होंग', 'Dirang': 'दिरांग',
                  'Pelling': 'पेलिंग', 'Mechuka': 'मेचुका', 'Reiek': 'रियेक', 'Viswema': 'विस्वेमा', 'Yuksom': 'युकसोम',
                  'Mawlynnong': 'मावलिननॉन्ग', 'Tawang': 'तवांग'},
    'ladakh': {'Turtok': 'तुरतुक', 'Panamik': 'पनामिक', 'Lamayuru': 'लामायुरु', 'Hemis': 'हेमिस', 'Hanle': 'हानले', 'Diskit': 'दिस्कित',
               'Hunder': 'हुंडर', 'Alchi': 'अल्ची', 'Likir': 'लिकिर', 'Sumur': 'सुमुर', 'Korzok': 'कोरज़ोक'},
}

_ONES = ('शून्य एक दो तीन चार पाँच छह सात आठ नौ दस ग्यारह बारह तेरह चौदह पंद्रह सोलह सत्रह अठारह उन्नीस बीस इक्कीस बाईस तेईस चौबीस पच्चीस '
         'छब्बीस सत्ताईस अट्ठाईस उनतीस तीस इकतीस बत्तीस तैंतीस चौंतीस पैंतीस छत्तीस सैंतीस अड़तीस उनतालीस चालीस इकतालीस बयालीस तैंतालीस '
         'चवालीस पैंतालीस छियालीस सैंतालीस अड़तालीस उनचास पचास इक्यावन बावन तिरपन चौवन पचपन छप्पन सत्तावन अट्ठावन उनसठ साठ इकसठ बासठ '
         'तिरसठ चौंसठ पैंसठ छियासठ सड़सठ अड़सठ उनहत्तर सत्तर इकहत्तर बहत्तर तिहत्तर चौहत्तर पचहत्तर छिहत्तर सतहत्तर अठहत्तर उनासी अस्सी '
         'इक्यासी बयासी तिरासी चौरासी पचासी छियासी सत्तासी अट्ठासी नवासी नब्बे इक्यानवे बानवे तिरानवे चौरानवे पचानवे छियानवे सत्तानवे '
         'अट्ठानवे निन्यानवे').split()


def num_words(n):
    """Hindi number words (Kumaoni and Garhwali speakers use the same), for the voice: TTS models read no digits."""
    n = int(n)
    if n < 100: return _ONES[n]
    out = []
    for size, word in ((100000, 'लाख'), (1000, 'हज़ार'), (100, 'सौ')):
        if n >= size:
            out.append(num_words(n // size) + ' ' + word); n %= size
    if n: out.append(_ONES[n])
    return ' '.join(out)


def place_hi(*parts):
    names = [x for x in parts if x]
    return ', '.join(PLACE_HI.get(x, x) for x in names) if all(x in PLACE_HI for x in names) else ''


KEY_OF_BEST = {'Remote work and long stays': 'b_remote', 'Destination weddings and events': 'b_wedding', 'Trekking and mountain base': 'b_trek',
               'Temples and pilgrimage': 'b_temple', 'Forest, lakes and birding walks': 'b_nature', 'Snow and winter escapes': 'b_snow',
               'Offbeat, slow travel': 'b_offbeat', 'Summer escape from the plains': 'b_summer'}
KEY_OF_BIZ = {'Homestay opportunity': 'bz_homestay', 'Workation cafe or co-living': 'bz_cafe', 'Guides, porters and trek outfitting': 'bz_guides',
              'Event lawn or small venue': 'bz_venue', 'Pilgrim stays and prasad shops': 'bz_pilgrim'}
MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']


def fill(lang, key, args=None):
    """Render one string in one language (same rules as lang.js)."""
    args = args or {}
    tpl = S[key].get(lang) or S[key]['en']
    out = tpl
    for k, v in args.items():
        if k.endswith('_hi'):
            continue
        if k.endswith('_m'):
            names = MONTHS.get(lang)
            v = ', '.join(names[MON.index(x)] if names and x in MON else x for x in v)
        elif lang != 'en' and args.get(k + '_hi'):
            v = args[k + '_hi']
        out = out.replace('{' + k + '}', str(v))
    return out


def client_js():
    """The browser half: dictionaries (non-English) plus the language switcher, as /villages/lang.js."""
    import json
    table = {lang: {k: v[lang] for k, v in S.items() if v.get(lang)} for lang, _ in LANGS if lang != 'en'}
    return ('/* Generated by tools/village-atlas/build_village_pages.py from village_i18n.py: do not edit here. */\n'
            '(function(){var T=' + json.dumps(table, ensure_ascii=False, separators=(',', ':')) + ',M=' + json.dumps(MONTHS, ensure_ascii=False, separators=(',', ':'))
            + ',MON=' + json.dumps(MON) + ',L=' + json.dumps(LANGS, ensure_ascii=False, separators=(',', ':')) + ';\n' + LANG_JS + '})();\n')


LANG_JS = r"""
var KEY='rw-village-lang',cache=new WeakMap();
function fill(lang,key,a){var t=(T[lang]||{})[key];if(!t)return null;
 Object.keys(a).forEach(function(k){if(/_hi$/.test(k))return;var v=a[k];
  if(/_m$/.test(k)){v=(v||[]).map(function(x){var i=MON.indexOf(x);return i>=0&&M[lang]?M[lang][i]:x}).join(', ')}
  else if(a[k+'_hi'])v=a[k+'_hi'];
  t=t.split('{'+k+'}').join(String(v))});return t}
function apply(lang){
 document.documentElement.lang=lang==='en'?'en':lang;document.documentElement.dataset.lang=lang;
 document.querySelectorAll('[data-t]').forEach(function(el){
  if(!cache.has(el))cache.set(el,el.textContent);
  var a={};try{a=JSON.parse(el.getAttribute('data-a')||'{}')}catch(e){}
  var out=lang==='en'?null:fill(lang,el.getAttribute('data-t'),a);
  el.textContent=out==null?cache.get(el):out});
 document.querySelectorAll('[data-tp]').forEach(function(el){
  if(!el.dataset.en)el.dataset.en=el.getAttribute('placeholder')||'';
  var out=lang==='en'?null:fill(lang,el.getAttribute('data-tp'),{});el.setAttribute('placeholder',out==null?el.dataset.en:out)});
 document.querySelectorAll('.langbar button').forEach(function(b){b.setAttribute('aria-pressed',String(b.dataset.l===lang))});
 var d=document.getElementById('lang-draft');if(d){var s=lang==='en'?'':fill(lang,'lang_draft',{})||'';d.hidden=!s;d.querySelector('span').textContent=s}
 var say=document.getElementById('say');if(say)say.hidden=!(say.dataset[lang]);
 var ln=document.getElementById('say-note');if(ln&&say){var hasA=!!say.dataset['audio'+lang.charAt(0).toUpperCase()+lang.slice(1)];ln.hidden=!hasA}
 try{localStorage.setItem(KEY,lang)}catch(e){}}
var cur=null;
function speak(){var b=document.getElementById('say'),lang=document.documentElement.dataset.lang||'en',txt=b&&b.dataset[lang];if(!txt)return;
 b.classList.add('on');var done=function(){b.classList.remove('on')};
 if(cur){cur.pause();cur=null;done();return}
 var file=b.dataset['audio'+lang.charAt(0).toUpperCase()+lang.slice(1)];
 if(file){cur=new Audio(file);cur.onended=cur.onerror=function(){cur=null;done()};cur.play().catch(function(){cur=null;done()});return}
 if((lang==='kfy'||lang==='gbm')&&window.RWPahariVoice){window.RWPahariVoice.speak(txt,lang).then(done,done);return}
 try{var u=new SpeechSynthesisUtterance(txt);u.lang=lang==='en'?'en-IN':'hi-IN';u.rate=.92;u.onend=done;u.onerror=done;speechSynthesis.cancel();speechSynthesis.speak(u)}catch(e){done()}}
function init(){var bar=document.querySelector('.langbar');if(!bar)return;
 L.forEach(function(x){var b=document.createElement('button');b.type='button';b.dataset.l=x[0];b.textContent=x[1];b.onclick=function(){apply(x[0])};bar.append(b)});
 var say=document.getElementById('say');if(say)say.onclick=speak;
 var q=(location.search.match(/[?&]lang=(en|hi|kfy|gbm)\b/)||[])[1],saved=null;try{saved=localStorage.getItem(KEY)}catch(e){}
 apply(q||saved||'en')}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init);else init();
"""
